/**
 * Self-join khata: each shop has a QR code / NFC tag that opens /j/<token>.
 * The customer fills their name, mobile and (optional) email, agrees to the khata terms, and the shop
 * gets a request. The owner taps "Accept", which creates the customer, and only types the amount.
 *
 * The token holds the shop id and a random key kept in the shop's profile (profile.join_key).
 * Making a new QR changes the key, so old printed codes stop working.
 * Requests are stored apart from the shop's synced data so a customer can never overwrite the khata.
 */
import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { AuthedRequest, requireRole, secret } from './auth.js';
import { pushToShop } from './push.js';
import { makeStatementToken, newStatementKey, parseStatementToken } from '../lib/statement.js';
import { getStore } from './store.js';
import type { JoinRequest } from './types.js';
import { requireAccess } from './accounts.js';

export const JOIN_SLOT = 'join';
const MAX_PENDING = 100;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

function mobile(raw: unknown): string | null {
  const d = String(raw ?? '').replace(/\D/g, '');
  const ten = d.length === 12 && d.startsWith('91') ? d.slice(2) : d.length === 11 && d.startsWith('0') ? d.slice(1) : d;
  return /^[6-9]\d{9}$/.test(ten) && !looksFake(ten) ? ten : null;
}

/** Numbers people type to skip a form: 9999999999, 9898989898, 9000000000, 9876543210... */
export function looksFake(ten: string): boolean {
  if (new Set(ten).size <= 2) return true;
  if (/(\d)\1{6,}/.test(ten)) return true;
  return ['9876543210', '9123456789', '9012345678', '8765432109', '7654321098', '6789012345'].includes(ten);
}

/* ------------------------- WhatsApp code (optional) ------------------------- */
// With WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_OTP_TEMPLATE (an approved "authentication"
// template on Meta) the customer must type a 6-digit code sent to that number on WhatsApp. That proves the
// number is real and on WhatsApp. The code is not stored: the server signs (number, code, expiry) and checks
// the signature, so it works across serverless instances.
export const otpEnabled = () =>
  Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_OTP_TEMPLATE);

export function otpSignature(shopId: string, phone: string, code: string, exp: number): string {
  return crypto.createHmac('sha256', secret()).update(`otp|${shopId}|${phone}|${code}|${exp}`).digest('base64url');
}

export function otpValid(shopId: string, phone: string, code: unknown, exp: unknown, sig: unknown, now = Date.now()): boolean {
  const e = Number(exp);
  if (typeof code !== 'string' || !/^\d{6}$/.test(code) || typeof sig !== 'string' || !Number.isFinite(e) || e < now) return false;
  const want = Buffer.from(otpSignature(shopId, phone, code, e));
  const got = Buffer.from(sig);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

async function sendOtp(phone: string, code: string): Promise<string | null> {
  const r = await fetch(`https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: `91${phone}`,
      type: 'template',
      template: {
        name: process.env.WHATSAPP_OTP_TEMPLATE,
        language: { code: process.env.WHATSAPP_OTP_LANG || 'en' },
        components: [
          { type: 'body', parameters: [{ type: 'text', text: code }] },
          { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
        ],
      },
    }),
  }).catch(() => null);
  if (!r) return 'WhatsApp se code nahi bhej paye. Thodi der baad koshish karein.';
  if (r.ok) return null;
  const j = (await r.json().catch(() => null)) as { error?: { code?: number } } | null;
  // 131026 / 131030 etc.: the number cannot receive WhatsApp messages
  if (j?.error?.code && [131026, 131030, 131009, 100].includes(j.error.code)) return 'Is number par WhatsApp nahi mila. Sahi WhatsApp number likhein.';
  return 'WhatsApp se code nahi bhej paye. Thodi der baad koshish karein.';
}

/** Looks up the shop for a join token, or null when the token is wrong or turned off. */
async function shopForToken(token: string) {
  const parsed = parseStatementToken(token);
  if (!parsed || parsed.customerId !== JOIN_SLOT) return null;
  const store = await getStore();
  const shop = await store.getShop(parsed.shopId);
  if (!shop || shop.status === 'suspended') return null;
  const data = await store.getData(shop.id);
  if (!data) return null;
  // QRs made by the admin use a key kept on the server; older QRs printed from the shop app use profile.join_key.
  const keys = [await store.getKv(ADMIN_JOIN_KEY(shop.id)), data.profile.join_key].filter((k): k is string => typeof k === 'string' && k.length > 0);
  const ok = keys.some((key) => key.length === parsed.key.length && crypto.timingSafeEqual(Buffer.from(key), Buffer.from(parsed.key)));
  return ok ? { store, shop, data } : null;
}

const ADMIN_JOIN_KEY = (shopId: string) => `join_admin_key:${shopId}`;

/** The shop's self-join link, made by the admin. `renew` makes a new one (the old admin QR stops working). */
export async function adminJoinUrl(origin: string, shopId: string, renew = false): Promise<string> {
  const store = await getStore();
  let key = renew ? null : await store.getKv(ADMIN_JOIN_KEY(shopId));
  if (!key) {
    key = newStatementKey();
    await store.setKv(ADMIN_JOIN_KEY(shopId), key);
  }
  return `${origin.replace(/\/$/, '')}/j/${makeStatementToken(shopId, JOIN_SLOT, key)}`;
}

export function registerJoinRoutes(app: Express) {
  // Admin only: the khata QR for a shop. Shops no longer make QRs themselves.
  app.post('/api/admin/shops/:id/join-qr', requireRole('admin'), async (req: AuthedRequest, res: Response) => {
    const store = await getStore();
    const shop = await store.getShop(String(req.params.id));
    if (!shop) return res.status(404).json({ error: 'Shop nahi mili' });
    const origin = process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
    res.json({ url: await adminJoinUrl(origin, shop.id, req.body?.renew === true), shop_name: shop.name });
  });

  const hits = new Map<string, { n: number; until: number }>();
  const limited = (req: Request, max: number) => {
    const now = Date.now();
    const k = req.ip ?? '';
    const h = hits.get(k);
    if (h && h.until > now) return ++h.n > max;
    hits.set(k, { n: 1, until: now + 15 * 60_000 });
    if (hits.size > 5000) for (const [key, v] of hits) if (v.until <= now) hits.delete(key);
    return false;
  };
  const gone = (res: Response) => res.status(404).json({ error: 'Yeh QR band hai ya galat hai. Dukaan se naya QR maangein.' });

  // Public: shop name for the form.
  app.get('/api/join/:token', async (req: Request, res: Response) => {
    if (limited(req, 120)) return res.status(429).json({ error: 'Thodi der baad koshish karein' });
    const found = await shopForToken(req.params.token);
    if (!found) return gone(res);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    return res.json({ shop: { name: found.shop.name, address: found.data.profile.address ?? '' }, otp_required: otpEnabled() });
  });

  // Public: send a 6-digit WhatsApp code to the number (only when WhatsApp OTP is set up).
  const otpHits = new Map<string, { n: number; until: number }>();
  app.post('/api/join/:token/otp', async (req: Request, res: Response) => {
    if (!otpEnabled()) return res.status(400).json({ error: 'Code ki zaroorat nahi' });
    if (limited(req, 30)) return res.status(429).json({ error: 'Thodi der baad koshish karein' });
    const found = await shopForToken(req.params.token);
    if (!found) return gone(res);
    const phone = mobile(req.body?.phone);
    if (!phone) return res.status(400).json({ error: 'Sahi 10 ankon ka mobile number likhein' });
    const now = Date.now();
    const h = otpHits.get(phone);
    if (h && h.until > now && ++h.n > 3) return res.status(429).json({ error: 'Is number par bahut code bheje. 15 minute baad koshish karein.' });
    if (!h || h.until <= now) otpHits.set(phone, { n: 1, until: now + 15 * 60_000 });
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    const exp = now + 10 * 60_000;
    const problem = await sendOtp(phone, code);
    if (problem) return res.status(400).json({ error: problem });
    return res.json({ ok: true, exp, sig: otpSignature(found.shop.id, phone, code, exp) });
  });

  // Public: customer sends their details.
  app.post('/api/join/:token', async (req: Request, res: Response) => {
    if (limited(req, 20)) return res.status(429).json({ error: 'Bahut baar bheja. Thodi der baad koshish karein.' });
    const found = await shopForToken(req.params.token);
    if (!found) return gone(res);
    const name = clean(req.body?.name, 60);
    const phone = mobile(req.body?.phone);
    const email = clean(req.body?.email, 120).toLowerCase();
    const note = clean(req.body?.note, 120);
    const rupees = Number(req.body?.amount ?? 0);
    if (name.length < 2) return res.status(400).json({ error: 'Apna naam likhein' });
    if (!phone) return res.status(400).json({ error: 'Sahi 10 ankon ka mobile number likhein (6, 7, 8 ya 9 se shuru)' });
    if (email && !EMAIL_RE.test(email)) return res.status(400).json({ error: 'Email sahi nahi hai' });
    if (req.body?.consent !== true) return res.status(400).json({ error: 'Khata ke liye sehmati zaroori hai' });
    if (!Number.isFinite(rupees) || rupees < 0 || rupees > 200000) return res.status(400).json({ error: 'Rashi sahi likhein' });
    const verified = otpEnabled() ? otpValid(found.shop.id, phone, req.body?.code, req.body?.exp, req.body?.sig) : false;
    if (otpEnabled() && !verified) return res.status(400).json({ error: 'WhatsApp par aaya 6 ankon ka code sahi likhein' });

    const { store, shop, data } = found;
    const pending = await store.listJoins(shop.id);
    if (pending.length >= MAX_PENDING) return res.status(429).json({ error: 'Dukaan ke paas bahut requests hain. Dukaan par batayein.' });
    const ownerPhone = /^[6-9]\d{9}$/.test(data.profile.owner_phone ?? '') ? data.profile.owner_phone : '';
    if (pending.some((j) => j.phone === phone)) return res.json({ ok: true, already: true, shop: shop.name, owner_phone: ownerPhone });
    const existing = data.customers.some((c) => c.phone === phone);

    const j: JoinRequest = {
      id: `join_${crypto.randomBytes(8).toString('hex')}`,
      shop_id: shop.id,
      name,
      phone,
      email,
      consent: true,
      marketing_opt_in: req.body?.marketing === true,
      amount_paise: rupees > 0 ? Math.round(rupees * 100) : null,
      note,
      created_at: new Date().toISOString(),
      ...(verified ? { whatsapp_verified: true } : {}),
    };
    await store.addJoin(j);
    // Wake the owner's phone. Await it: on serverless the function may stop once the reply is sent.
    const pushed = await pushToShop(shop.id, `${req.protocol}://${req.get('host') ?? 'localhost'}`);
    console.log(JSON.stringify({ t: j.created_at, event: 'join_request', shop: shop.id, existing, pushed }));
    return res.json({ ok: true, shop: shop.name, existing, verified, owner_phone: ownerPhone });
  });

  const shopRole = requireRole('shop');

  // Owner: pending requests.
  app.get('/api/shop/joins', shopRole, async (req: AuthedRequest, res: Response) => {
    const store = await getStore();
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ joins: await store.listJoins(req.session!.sub) });
  });

  // Owner: take one request into the khata. Only one device gets it, so two open phones don't both add it.
  app.post('/api/shop/joins/:id/claim', shopRole, requireAccess, async (req: AuthedRequest, res: Response) => {
    const j = await (await getStore()).claimJoin(req.session!.sub, String(req.params.id));
    return j ? res.json({ join: j }) : res.status(409).json({ error: 'Pehle hi le liya' });
  });

  // Owner's service worker: what just happened, for the phone notification text.
  app.get('/api/shop/joins/recent', shopRole, async (req: AuthedRequest, res: Response) => {
    const since = new Date(Date.now() - 10 * 60_000).toISOString();
    res.setHeader('Cache-Control', 'no-store');
    const list = await (await getStore()).recentJoins(req.session!.sub, since);
    return res.json({ joins: list.map(({ name, phone, amount_paise, created_at, id }) => ({ id, name, phone, amount_paise, created_at })) });
  });

  // Owner: remove requests (after accepting into the khata, or to dismiss).
  app.post('/api/shop/joins/done', shopRole, async (req: AuthedRequest, res: Response) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((x: unknown) => typeof x === 'string').slice(0, 200) : [];
    const store = await getStore();
    await store.deleteJoins(req.session!.sub, ids);
    return res.json({ ok: true });
  });
}
