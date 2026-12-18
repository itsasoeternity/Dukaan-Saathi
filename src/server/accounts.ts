/**
 * Login, per-shop data sync and the admin (vendor management) API.
 *
 * Privacy rule from the spec: the admin manages vendor ACCOUNTS (name, owner, plan, status, password)
 * and sees shop-level totals, but never a shop's customer names, phone numbers or per-customer balances.
 * Only the shop itself can read its khata.
 */
import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  AuthedRequest,
  clearSessionCookie,
  getSession,
  hashPassword,
  isAdminLogin,
  loginRateLimited,
  passwordProblem,
  requireRole,
  resetLoginAttempts,
  setSessionCookie,
  signSession,
  verifyPassword,
} from './auth.js';
import { computeShopStats, validateShopData } from './stats.js';
import { parseStatementToken } from '../lib/statement.js';
import { computeBalances } from '../lib/ledger.js';
import { isValidUpiId } from '../lib/reminders.js';
import { getStore } from './store.js';
import { PaymentRequest, publicShop, ShopData, ShopPlan, ShopRecord, ShopStats, trialDays } from './types.js';
import { accountKind, AccountKind, BillingConfig, cleanUtr, computeAccess, DEFAULT_PRICES, extendPremium, PLAN_MONTHS, PremiumPlan, priceFor } from '../lib/access.js';

const BILLING_KV = 'billing_settings';
type BillingSettings = Partial<Pick<BillingConfig, 'monthly_inr' | 'yearly_inr' | 'personal_monthly_inr' | 'personal_yearly_inr' | 'upi_id' | 'upi_name' | 'support_whatsapp' | 'offer_note'>>;

/**
 * Prices and payment details for the "go premium" screen. The admin sets them in the admin panel
 * (saved in the database); env vars (PREMIUM_UPI_ID, SUPPORT_WHATSAPP, PREMIUM_PRICE_*) are the fallback.
 */
export async function billingConfig(): Promise<BillingConfig> {
  const price = (v: unknown, d: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : d;
  };
  let saved: BillingSettings = {};
  try {
    saved = JSON.parse((await (await getStore()).getKv(BILLING_KV)) ?? '{}') as BillingSettings;
  } catch {
    saved = {};
  }
  return {
    trial_days: trialDays(),
    monthly_inr: price(saved.monthly_inr, price(process.env.PREMIUM_PRICE_MONTHLY, DEFAULT_PRICES.monthly_inr)),
    yearly_inr: price(saved.yearly_inr, price(process.env.PREMIUM_PRICE_YEARLY, DEFAULT_PRICES.yearly_inr)),
    personal_monthly_inr: price(saved.personal_monthly_inr, price(process.env.PERSONAL_PRICE_MONTHLY, DEFAULT_PRICES.personal_monthly_inr)),
    personal_yearly_inr: price(saved.personal_yearly_inr, price(process.env.PERSONAL_PRICE_YEARLY, DEFAULT_PRICES.personal_yearly_inr)),
    upi_id: (saved.upi_id || process.env.PREMIUM_UPI_ID || '').trim().slice(0, 100),
    upi_name: (saved.upi_name || process.env.PREMIUM_UPI_NAME || 'Dukaan Saathi').trim().slice(0, 60),
    support_whatsapp: (saved.support_whatsapp || process.env.SUPPORT_WHATSAPP || '').replace(/\D/g, '').slice(-10),
    offer_note: String(saved.offer_note ?? process.env.PREMIUM_OFFER_NOTE ?? '').trim().slice(0, 200),
  };
}

export const PREMIUM_REQUIRED = 'PREMIUM_REQUIRED';

/** The shop's synced data as the app gets it. Admin may have changed the name / owner / UPI: the account record wins. */
async function shopDataFor(store: Awaited<ReturnType<typeof getStore>>, shop: ShopRecord) {
  const data = await store.getData(shop.id);
  if (data) data.profile = { ...data.profile, id: shop.id, name: shop.name, owner: shop.owner, upi_id: shop.upi_id || data.profile.upi_id };
  return data;
}

/**
 * For shop sessions: refuse when the trial is over and there is no premium (402), or the shop is disabled (403).
 * Admin sessions pass. Use after requireRole('shop') or requireLogin.
 */
export async function requireAccess(req: Request, res: Response, next: NextFunction) {
  const s = (req as AuthedRequest).session ?? getSession(req);
  if (!s) return res.status(401).json({ error: 'Login required' });
  if (s.role === 'admin') return next();
  const shop = await (await getStore()).getShop(s.sub);
  if (!shop || shop.status === 'suspended') return res.status(403).json({ error: 'Account band hai' });
  const access = computeAccess(shop, new Date(), trialDays());
  if (!access.allowed) {
    return res.status(402).json({ error: 'Free trial khatam. Aage chalane ke liye Premium lein.', code: PREMIUM_REQUIRED, access });
  }
  next();
}

/** True when the logged-in shop may use the app right now (trial or premium). Admin: always. */
export async function hasPremium(req: Request): Promise<boolean> {
  const s = (req as AuthedRequest).session ?? getSession(req);
  if (!s) return false;
  if (s.role === 'admin') return true;
  const shop = await (await getStore()).getShop(s.sub);
  return Boolean(shop && shop.status === 'active' && computeAccess(shop, new Date(), trialDays()).allowed);
}

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

function clean(v: unknown, max = 120): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function newShopId() {
  return `shop_${crypto.randomBytes(8).toString('hex')}`;
}

function log(event: string, fields: Record<string, string | number | boolean | null> = {}) {
  console.log(JSON.stringify({ t: new Date().toISOString(), event, ...fields }));
}

async function createShopAccount(input: {
  email: string;
  password: string;
  name: string;
  owner: string;
  phone?: string;
  plan?: ShopPlan;
  kind?: AccountKind;
}): Promise<{ shop?: ShopRecord; error?: string; status?: number }> {
  const email = input.email.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { error: 'Sahi email daaliye', status: 400 };
  const pw = passwordProblem(input.password);
  if (pw) return { error: pw, status: 400 };
  const kind: AccountKind = input.kind === 'personal' ? 'personal' : 'shop';
  // Personal accounts have no shop: their name is the person's own.
  const name = input.name || (kind === 'personal' ? input.owner : '');
  if (!name) return { error: kind === 'personal' ? 'Apna naam zaroori hai' : 'Dukaan ka naam zaroori hai', status: 400 };
  if (email === process.env.ADMIN_EMAIL?.trim().toLowerCase()) return { error: 'Yeh email admin ke liye hai', status: 409 };
  const store = await getStore();
  if (await store.getShopByEmail(email)) return { error: 'Is email se account pehle se hai', status: 409 };
  const now = new Date().toISOString();
  const shop: ShopRecord = {
    id: newShopId(),
    email,
    password_hash: hashPassword(input.password),
    name,
    owner: input.owner,
    phone: (input.phone ?? '').replace(/\D/g, '').slice(-10),
    upi_id: '',
    status: 'active',
    plan: input.plan ?? 'free',
    admin_notes: '',
    created_at: now,
    updated_at: now,
    last_sync_at: null,
    stats: null,
    trial_ends_at: new Date(Date.now() + trialDays() * 86_400_000).toISOString(),
    premium_until: null,
    kind,
  };
  await store.createShop(shop);
  return { shop };
}

export function registerAccountRoutes(app: Express) {
  /* ------------------------------- auth ------------------------------- */

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    const email = clean(req.body?.email, 254).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const key = `${req.ip}|${email}`;
    if (loginRateLimited(key)) return res.status(429).json({ error: 'Bahut baar galat password. 15 minute baad koshish karein.' });

    if (isAdminLogin(email, password)) {
      resetLoginAttempts(key);
      setSessionCookie(res, signSession({ role: 'admin', sub: 'admin' }));
      log('login', { role: 'admin' });
      return res.json({ role: 'admin' });
    }

    const store = await getStore();
    const shop = await store.getShopByEmail(email);
    if (!shop || !verifyPassword(password, shop.password_hash)) {
      return res.status(401).json({ error: 'Email ya password galat hai' });
    }
    if (shop.status === 'suspended') return res.status(403).json({ error: 'Yeh account admin ne band kiya hai. Support se baat karein.' });
    resetLoginAttempts(key);
    setSessionCookie(res, signSession({ role: 'shop', sub: shop.id }));
    log('login', { role: 'shop' });
    // The app needs the khata right after login: send it now instead of in a second request.
    const data = req.body?.include_data === true ? await shopDataFor(store, shop) : undefined;
    return res.json({ role: 'shop', shop: publicShop(shop), ...(data !== undefined ? { data } : {}) });
  });

  app.post('/api/auth/signup', async (req: Request, res: Response) => {
    if (process.env.ALLOW_SIGNUP === 'false') return res.status(403).json({ error: 'Naya account sirf admin bana sakta hai' });
    if (loginRateLimited(`signup|${req.ip}`)) return res.status(429).json({ error: 'Thodi der baad koshish karein' });
    const result = await createShopAccount({
      email: clean(req.body?.email, 254),
      password: typeof req.body?.password === 'string' ? req.body.password : '',
      name: clean(req.body?.shopName),
      owner: clean(req.body?.ownerName),
      kind: req.body?.kind === 'personal' ? 'personal' : 'shop',
    });
    if (!result.shop) return res.status(result.status ?? 400).json({ error: result.error });
    setSessionCookie(res, signSession({ role: 'shop', sub: result.shop.id }));
    log('signup', {});
    return res.json({ role: 'shop', shop: publicShop(result.shop) });
  });

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', async (req: Request, res: Response) => {
    const s = getSession(req);
    if (!s) return res.json({ role: null, signupAllowed: process.env.ALLOW_SIGNUP !== 'false' });
    if (s.role === 'admin') return res.json({ role: 'admin' });
    const shop = await (await getStore()).getShop(s.sub);
    if (!shop || shop.status === 'suspended') {
      clearSessionCookie(res);
      return res.json({ role: null, signupAllowed: process.env.ALLOW_SIGNUP !== 'false' });
    }
    return res.json({ role: 'shop', shop: publicShop(shop) });
  });

  /* --------------------------- shop's own data --------------------------- */

  app.get('/api/shop/data', requireRole('shop'), async (req: AuthedRequest, res: Response) => {
    const store = await getStore();
    const shop = await store.getShop(req.session!.sub);
    if (!shop || shop.status === 'suspended') return res.status(403).json({ error: 'Account band hai' });
    const data = await shopDataFor(store, shop);
    return res.json({ shop: publicShop(shop), data, updated_at: shop.last_sync_at });
  });

  app.put('/api/shop/data', requireRole('shop'), requireAccess, async (req: AuthedRequest, res: Response) => {
    const problem = validateShopData(req.body?.data);
    if (problem) return res.status(400).json({ error: problem });
    const store = await getStore();
    const shop = await store.getShop(req.session!.sub);
    if (!shop || shop.status === 'suspended') return res.status(403).json({ error: 'Account band hai' });

    const data = req.body.data as ShopData;
    // Every record belongs to this shop, whatever the client sent.
    data.profile.id = shop.id;
    for (const list of [data.customers, data.transactions, data.reminders, data.catalog, data.scans, data.bills ?? []] as Array<Array<{ shop_id: string }>>) {
      for (const item of list) item.shop_id = shop.id;
    }
    const now = new Date().toISOString();
    await store.saveData(shop.id, data, {
      name: clean(data.profile.name) || shop.name,
      owner: clean(data.profile.owner),
      upi_id: clean(data.profile.upi_id, 260),
      stats: computeShopStats(data),
      last_sync_at: now,
      updated_at: now,
    });
    return res.json({ ok: true, saved_at: now });
  });

  app.post('/api/shop/password', requireRole('shop'), async (req: AuthedRequest, res: Response) => {
    const store = await getStore();
    const shop = await store.getShop(req.session!.sub);
    if (!shop || !verifyPassword(String(req.body?.current ?? ''), shop.password_hash)) {
      return res.status(401).json({ error: 'Purana password galat hai' });
    }
    const pw = passwordProblem(req.body?.next);
    if (pw) return res.status(400).json({ error: pw });
    await store.updateShop(shop.id, { password_hash: hashPassword(req.body.next), updated_at: new Date().toISOString() });
    return res.json({ ok: true });
  });

  /* ------------------------ customer statement link ------------------------ */

  // Public, read-only: one customer sees their own entries and balance. No login, no phone numbers.
  const statementHits = new Map<string, { n: number; until: number }>();
  app.get('/api/statement/:token', async (req: Request, res: Response) => {
    const now = Date.now();
    const hit = statementHits.get(req.ip ?? '');
    if (hit && hit.until > now && ++hit.n > 120) return res.status(429).json({ error: 'Thodi der baad dekhein' });
    if (!hit || hit.until <= now) statementHits.set(req.ip ?? '', { n: 1, until: now + 15 * 60_000 });

    const parsed = parseStatementToken(req.params.token);
    const notFound = () => res.status(404).json({ error: 'Yeh link band hai ya galat hai. Dukaan se naya link maangein.' });
    if (!parsed) return notFound();
    const store = await getStore();
    const shop = await store.getShop(parsed.shopId);
    if (!shop || shop.status === 'suspended') return notFound();
    const data = await store.getData(shop.id);
    const customer = data?.customers.find((c) => c.id === parsed.customerId);
    const key = customer?.statement_key;
    if (!data || !customer || !key || key.length !== parsed.key.length ||
        !crypto.timingSafeEqual(Buffer.from(key), Buffer.from(parsed.key))) {
      return notFound();
    }
    const txs = data.transactions
      .filter((t) => t.customer_id === customer.id && t.type !== 'sale')
      .sort((a, b) => b.confirmed_at.localeCompare(a.confirmed_at));
    const balance = computeBalances(txs, [customer.id]).get(customer.id)?.balance ?? 0;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    return res.json({
      shop: { name: shop.name, upi_id: data.profile.upi_id || shop.upi_id },
      customer: { name: customer.name },
      balance_paise: balance,
      entries: txs.slice(0, 300).map((t) => ({ type: t.type, amount_paise: t.amount_paise, note: t.note, date: t.confirmed_at })),
      total_entries: txs.length,
      generated_at: new Date().toISOString(),
    });
  });

  /* ----------------------------- public bill link ----------------------------- */

  // Read-only copy of one bill, for the customer (shared by the owner on WhatsApp). No phone numbers.
  app.get('/api/bill/:token', async (req: Request, res: Response) => {
    const parsed = parseStatementToken(req.params.token);
    const notFound = () => res.status(404).json({ error: 'Yeh bill link band hai ya galat hai.' });
    if (!parsed) return notFound();
    const store = await getStore();
    const shop = await store.getShop(parsed.shopId);
    if (!shop || shop.status === 'suspended') return notFound();
    const data = await store.getData(shop.id);
    const bill = data?.bills?.find((b) => b.id === parsed.customerId);
    const key = bill?.share_key;
    if (!data || !bill || bill.cancelled || !key || key.length !== parsed.key.length ||
        !crypto.timingSafeEqual(Buffer.from(key), Buffer.from(parsed.key))) {
      return notFound();
    }
    const { share_key: _k, shop_id: _s, customer_id: _c, ...publicBill } = bill;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    return res.json({
      shop: {
        name: shop.name,
        address: data.profile.address ?? '',
        phone: data.profile.owner_phone || shop.phone,
        upi_id: data.profile.upi_id || shop.upi_id,
        gst: data.profile.gst ?? null,
      },
      bill: publicBill,
    });
  });

  /* ------------------------------ premium / billing ------------------------------ */

  // Works for locked shops too: this is how they see the price and report a payment.
  // Public: the support WhatsApp number, for "forgot password" on the login screen.
  app.get('/api/support', async (_req: Request, res: Response) => {
    res.json({ whatsapp: (await billingConfig()).support_whatsapp || '' });
  });

  app.get('/api/billing', requireRole('shop'), async (req: AuthedRequest, res: Response) => {
    const store = await getStore();
    const shop = await store.getShop(req.session!.sub);
    if (!shop || shop.status === 'suspended') return res.status(403).json({ error: 'Account band hai' });
    const payments = (await store.listPayments(shop.id)).slice(0, 20);
    res.json({ access: publicShop(shop).access, config: await billingConfig(), payments });
  });

  /**
   * The user picks what the account is for. Personal -> shop is refused while a (cheaper) personal premium
   * is running: the shop plan costs more, so that change goes through support / admin.
   */
  app.post('/api/shop/kind', requireRole('shop'), async (req: AuthedRequest, res: Response) => {
    const store = await getStore();
    const shop = await store.getShop(req.session!.sub);
    if (!shop || shop.status === 'suspended') return res.status(403).json({ error: 'Account band hai' });
    const kind: AccountKind = req.body?.kind === 'personal' ? 'personal' : 'shop';
    const access = computeAccess(shop, new Date(), trialDays());
    if (kind === 'shop' && accountKind(shop) === 'personal' && access.state === 'premium') {
      return res.status(409).json({ error: 'Aapka Personal plan chal raha hai. Dukaan wala plan lene ke liye support se baat karein.' });
    }
    const name = clean(req.body?.shopName);
    const updated = await store.updateShop(shop.id, { kind, ...(kind === 'shop' && name ? { name } : {}), updated_at: new Date().toISOString() });
    log('account_kind', { kind });
    res.json({ shop: updated ? publicShop(updated) : null });
  });

  app.post('/api/billing/request', requireRole('shop'), async (req: AuthedRequest, res: Response) => {
    const store = await getStore();
    const shop = await store.getShop(req.session!.sub);
    if (!shop || shop.status === 'suspended') return res.status(403).json({ error: 'Account band hai' });
    const plan: PremiumPlan = req.body?.plan === 'monthly' ? 'monthly' : 'yearly';
    const utr = cleanUtr(req.body?.utr);
    if (!utr) return res.status(400).json({ error: 'UPI reference number (UTR) sahi daaliye — 12 ank, payment app ki history mein milta hai.' });
    const mine = await store.listPayments(shop.id);
    if (mine.filter((p) => p.status === 'pending').length >= 3) return res.status(429).json({ error: 'Pehle wali payment check ho rahi hai. Thodi der rukiye.' });
    const all = await store.listPayments();
    if (all.some((p) => p.utr === utr && p.status !== 'rejected')) return res.status(409).json({ error: 'Yeh UTR pehle hi bheja ja chuka hai.' });
    const cfg = await billingConfig();
    const p: PaymentRequest = {
      id: `pay_${crypto.randomBytes(8).toString('hex')}`,
      shop_id: shop.id,
      plan,
      kind: accountKind(shop),
      amount_inr: priceFor(cfg, accountKind(shop), plan),
      utr,
      note: clean(req.body?.note, 200),
      status: 'pending',
      created_at: new Date().toISOString(),
      decided_at: null,
      admin_reply: '',
    };
    await store.addPayment(p);
    log('payment_reported', { plan });
    res.json({ payment: p });
  });

  /* -------------------------------- admin -------------------------------- */

  const admin = requireRole('admin');

  app.get('/api/admin/overview', admin, async (_req: Request, res: Response) => {
    const store = await getStore();
    const shops = await store.listShops();
    const sum = (f: (s: ShopStats) => number) => shops.reduce((a, s) => a + (s.stats ? f(s.stats) : 0), 0);
    const weekAgo = Date.now() - 7 * 86_400_000;
    const now = new Date();
    const access = shops.map((s) => computeAccess(s, now, trialDays()));
    const payments = await store.listPayments();
    res.json({
      storage: store.kind,
      storage_persistent: store.persistent,
      shops_total: shops.length,
      shops_active: shops.filter((s) => s.status === 'active').length,
      shops_suspended: shops.filter((s) => s.status === 'suspended').length,
      shops_active_7d: shops.filter((s) => s.stats?.last_activity_at && new Date(s.stats.last_activity_at).getTime() >= weekAgo).length,
      plans: { free: shops.filter((s) => s.plan === 'free').length, basic: shops.filter((s) => s.plan === 'basic').length, pro: shops.filter((s) => s.plan === 'pro').length },
      access: {
        trial: access.filter((a) => a.state === 'trial').length,
        premium: access.filter((a) => a.state === 'premium').length,
        expired: access.filter((a) => a.state === 'expired').length,
        suspended: access.filter((a) => a.state === 'suspended').length,
        trial_ending_24h: access.filter((a) => a.state === 'trial' && new Date(a.trial_ends_at).getTime() - Date.now() < 86_400_000).length,
      },
      payments_pending: payments.filter((p) => p.status === 'pending').length,
      revenue_approved_inr: payments.filter((p) => p.status === 'approved').reduce((a, p) => a + p.amount_inr, 0),
      revenue_30d_inr: payments
        .filter((p) => p.status === 'approved' && p.decided_at && Date.now() - new Date(p.decided_at).getTime() < 30 * 86_400_000)
        .reduce((a, p) => a + p.amount_inr, 0),
      products_total: sum((s) => s.products ?? 0),
      bills_30d_total: sum((s) => s.bills_30d ?? 0),
      signups_7d: shops.filter((s) => new Date(s.created_at).getTime() >= weekAgo).length,
      by_business: shops.reduce<Record<string, number>>((m, s) => {
        const k = s.stats?.business_type ?? 'unknown';
        m[k] = (m[k] ?? 0) + 1;
        return m;
      }, {}),
      customers_total: sum((s) => s.customers),
      transactions_total: sum((s) => s.transactions),
      voice_entries_total: sum((s) => s.voice_entries),
      reminders_opened_total: sum((s) => s.reminders_opened),
      shelf_scans_total: sum((s) => s.shelf_scans),
      pending_paise_total: sum((s) => s.pending_paise),
      sales_30d_paise_total: sum((s) => s.sales_30d_paise),
      recovered_30d_paise_total: sum((s) => s.recovered_30d_paise),
      recovered_via_reminder_30d_paise_total: sum((s) => s.recovered_via_reminder_30d_paise ?? 0),
      voice_checked_30d_total: sum((s) => s.voice_checked_30d ?? 0),
      voice_ok_30d_total: sum((s) => s.voice_ok_30d ?? 0),
      text_checked_30d_total: sum((s) => s.text_checked_30d ?? 0),
      text_ok_30d_total: sum((s) => s.text_ok_30d ?? 0),
    });
  });

  app.get('/api/admin/shops', admin, async (_req: Request, res: Response) => {
    const shops = await (await getStore()).listShops();
    const now = new Date();
    res.json({ shops: shops.map((s) => publicShop(s, now)) });
  });

  app.post('/api/admin/shops', admin, async (req: Request, res: Response) => {
    const plan = ['free', 'basic', 'pro'].includes(req.body?.plan) ? (req.body.plan as ShopPlan) : 'free';
    const result = await createShopAccount({
      email: clean(req.body?.email, 254),
      password: typeof req.body?.password === 'string' ? req.body.password : '',
      name: clean(req.body?.name),
      owner: clean(req.body?.owner),
      phone: clean(req.body?.phone, 20),
      plan,
      kind: req.body?.kind === 'personal' ? 'personal' : 'shop',
    });
    if (!result.shop) return res.status(result.status ?? 400).json({ error: result.error });
    log('admin_create_shop', {});
    res.json({ shop: publicShop(result.shop) });
  });

  app.patch('/api/admin/shops/:id', admin, async (req: Request, res: Response) => {
    const store = await getStore();
    const shop = await store.getShop(req.params.id);
    if (!shop) return res.status(404).json({ error: 'Vendor nahi mila' });
    const b = req.body ?? {};
    const patch: Partial<ShopRecord> = { updated_at: new Date().toISOString() };
    if (typeof b.name === 'string' && b.name.trim()) patch.name = clean(b.name);
    if (typeof b.owner === 'string') patch.owner = clean(b.owner);
    if (typeof b.phone === 'string') patch.phone = b.phone.replace(/\D/g, '').slice(-10);
    if (typeof b.upi_id === 'string') patch.upi_id = clean(b.upi_id, 260);
    if (typeof b.admin_notes === 'string') patch.admin_notes = clean(b.admin_notes, 1000);
    if (b.status === 'active' || b.status === 'suspended') patch.status = b.status;
    if (['free', 'basic', 'pro'].includes(b.plan)) patch.plan = b.plan;
    if (b.kind === 'shop' || b.kind === 'personal') patch.kind = b.kind;
    if (typeof b.email === 'string' && b.email.trim().toLowerCase() !== shop.email) {
      const email = b.email.trim().toLowerCase();
      if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Sahi email daaliye' });
      if (await store.getShopByEmail(email)) return res.status(409).json({ error: 'Is email se account pehle se hai' });
      patch.email = email;
    }
    const updated = await store.updateShop(shop.id, patch);
    log('admin_update_shop', {});
    res.json({ shop: updated ? publicShop(updated) : null });
  });


  /** Everything the admin may see about one shop: account, access, shop-level numbers and payments. */
  app.get('/api/admin/shops/:id', admin, async (req: Request, res: Response) => {
    const store = await getStore();
    const shop = await store.getShop(req.params.id);
    if (!shop) return res.status(404).json({ error: 'Vendor nahi mila' });
    const data = await store.getData(shop.id);
    // Recompute from the latest data so new fields show even for shops that have not synced since.
    const stats = data ? computeShopStats(data) : shop.stats;
    const joins = await store.listJoins(shop.id);
    res.json({
      shop: { ...publicShop(shop), stats },
      profile: data
        ? {
            business_type: data.profile.business_type ?? 'kirana',
            language: data.profile.language,
            address: data.profile.address ?? '',
            owner_phone: data.profile.owner_phone ?? '',
            gstin: data.profile.gst?.gstin ?? '',
            gst_scheme: data.profile.gst?.scheme ?? 'none',
            created_at: data.profile.created_at ?? null,
          }
        : null,
      pending_joins: joins.length,
      payments: await store.listPayments(shop.id),
    });
  });

  /** Grant / extend premium by hand (cash, bank transfer, offer...). months: 1, 3, 6, 12 or "lifetime". */
  app.post('/api/admin/shops/:id/premium', admin, async (req: Request, res: Response) => {
    const store = await getStore();
    const shop = await store.getShop(req.params.id);
    if (!shop) return res.status(404).json({ error: 'Vendor nahi mila' });
    const m = req.body?.months;
    const months = m === 'lifetime' ? 'lifetime' : [1, 3, 6, 12, 24].includes(Number(m)) ? Number(m) : null;
    if (!months) return res.status(400).json({ error: 'months: 1, 3, 6, 12, 24 ya lifetime' });
    const updated = await store.updateShop(shop.id, {
      premium_until: extendPremium(shop.premium_until, months),
      plan: 'pro',
      status: 'active',
      updated_at: new Date().toISOString(),
    });
    log('admin_grant_premium', { months: String(months) });
    res.json({ shop: updated ? publicShop(updated) : null });
  });

  /** Lock premium again (it ends now). */
  app.delete('/api/admin/shops/:id/premium', admin, async (req: Request, res: Response) => {
    const store = await getStore();
    if (!(await store.getShop(req.params.id))) return res.status(404).json({ error: 'Vendor nahi mila' });
    const now = new Date().toISOString();
    const updated = await store.updateShop(req.params.id, { premium_until: null, plan: 'free', updated_at: now });
    log('admin_revoke_premium', {});
    res.json({ shop: updated ? publicShop(updated) : null });
  });

  /** Set the free trial to end `days` from now (0 = end it now). */
  app.post('/api/admin/shops/:id/trial', admin, async (req: Request, res: Response) => {
    const store = await getStore();
    if (!(await store.getShop(req.params.id))) return res.status(404).json({ error: 'Vendor nahi mila' });
    const days = Number(req.body?.days);
    if (!Number.isFinite(days) || days < 0 || days > 90) return res.status(400).json({ error: 'days 0 se 90 tak' });
    const updated = await store.updateShop(req.params.id, {
      trial_ends_at: new Date(Date.now() + days * 86_400_000).toISOString(),
      updated_at: new Date().toISOString(),
    });
    log('admin_set_trial', { days });
    res.json({ shop: updated ? publicShop(updated) : null });
  });

  /** Where premium payments go and the prices (set from the admin panel). */
  app.put('/api/admin/billing-settings', admin, async (req: Request, res: Response) => {
    const b = req.body ?? {};
    const upi = clean(b.upi_id, 100);
    if (upi && !isValidUpiId(upi)) return res.status(400).json({ error: 'UPI ID sahi nahi (jaise naam@okaxis)' });
    const phone = String(b.support_whatsapp ?? '').replace(/\D/g, '').slice(-10);
    if (phone && !/^[6-9]\d{9}$/.test(phone)) return res.status(400).json({ error: 'WhatsApp number 10 ank ka ho' });
    const m = Math.round(Number(b.monthly_inr));
    const y = Math.round(Number(b.yearly_inr));
    const pm = Math.round(Number(b.personal_monthly_inr ?? DEFAULT_PRICES.personal_monthly_inr));
    const py = Math.round(Number(b.personal_yearly_inr ?? DEFAULT_PRICES.personal_yearly_inr));
    if (!(m >= 1 && m <= 100000) || !(y >= 1 && y <= 1000000) || !(pm >= 1 && pm <= 100000) || !(py >= 1 && py <= 1000000)) return res.status(400).json({ error: 'Price sahi daaliye' });
    const settings: BillingSettings = { upi_id: upi, upi_name: clean(b.upi_name, 60), support_whatsapp: phone, monthly_inr: m, yearly_inr: y, personal_monthly_inr: pm, personal_yearly_inr: py, offer_note: clean(b.offer_note, 200) };
    await (await getStore()).setKv(BILLING_KV, JSON.stringify(settings));
    log('admin_billing_settings', {});
    res.json({ config: await billingConfig() });
  });

  app.get('/api/admin/payments', admin, async (_req: Request, res: Response) => {
    const store = await getStore();
    const [payments, shops] = await Promise.all([store.listPayments(), store.listShops()]);
    const byId = new Map(shops.map((s) => [s.id, s]));
    res.json({
      payments: payments.map((p) => ({ ...p, shop_name: byId.get(p.shop_id)?.name ?? '(deleted)', shop_email: byId.get(p.shop_id)?.email ?? '' })),
      config: await billingConfig(),
    });
  });

  /** Approve (unlocks premium for the plan's months) or reject a reported payment. */
  app.post('/api/admin/payments/:id', admin, async (req: Request, res: Response) => {
    const store = await getStore();
    const p = await store.getPayment(req.params.id);
    if (!p) return res.status(404).json({ error: 'Payment nahi mili' });
    if (p.status !== 'pending') return res.status(409).json({ error: 'Is payment par faisla ho chuka hai' });
    const action = req.body?.action;
    if (action !== 'approve' && action !== 'reject') return res.status(400).json({ error: 'action: approve ya reject' });
    const now = new Date().toISOString();
    if (action === 'approve') {
      const shop = await store.getShop(p.shop_id);
      if (!shop) return res.status(404).json({ error: 'Vendor nahi mila' });
      await store.updateShop(shop.id, { premium_until: extendPremium(shop.premium_until, PLAN_MONTHS[p.plan]), plan: 'pro', status: 'active', updated_at: now });
    }
    const updated = await store.updatePayment(p.id, {
      status: action === 'approve' ? 'approved' : 'rejected',
      decided_at: now,
      admin_reply: clean(req.body?.reply, 200),
    });
    log('admin_payment', { action });
    res.json({ payment: updated });
  });

  app.post('/api/admin/shops/:id/password', admin, async (req: Request, res: Response) => {
    const pw = passwordProblem(req.body?.password);
    if (pw) return res.status(400).json({ error: pw });
    const store = await getStore();
    if (!(await store.getShop(req.params.id))) return res.status(404).json({ error: 'Vendor nahi mila' });
    await store.updateShop(req.params.id, { password_hash: hashPassword(req.body.password), updated_at: new Date().toISOString() });
    log('admin_reset_password', {});
    res.json({ ok: true });
  });

  app.delete('/api/admin/shops/:id', admin, async (req: Request, res: Response) => {
    const store = await getStore();
    if (!(await store.getShop(req.params.id))) return res.status(404).json({ error: 'Vendor nahi mila' });
    await store.deleteShop(req.params.id);
    log('admin_delete_shop', {});
    res.json({ ok: true });
  });
}
