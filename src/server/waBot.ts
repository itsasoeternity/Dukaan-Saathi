/**
 * "WhatsApp Saathi": the owner runs the khata from their own WhatsApp, without opening the app.
 *
 *  - The owner links their WhatsApp once: the app shows a code, they send "JODO <code>" to the shop bot number.
 *  - Then a message or voice note like "Gupta ji 2 kilo cheeni, 3 Maggi udhaar" becomes a khata entry.
 *    The bot answers with the new balance and how much stock is left.
 *  - Entries wait in a small inbox on the server; the app picks them up (like QR joins) and writes them into the
 *    khata, so the app's own data stays the one source of truth and nothing is overwritten by a sync.
 *  - Every night at 9 pm (Vercel cron) the owner gets the day's report and tomorrow's to-do list.
 *
 * Needs (Vercel → Settings → Environment Variables):
 *   WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID  Meta WhatsApp Cloud API (same as campaigns)
 *   WHATSAPP_APP_SECRET                       to check that webhook calls really come from Meta
 *   WHATSAPP_VERIFY_TOKEN                     any random text; also typed in Meta's webhook settings
 *   WHATSAPP_BOT_NUMBER                       the bot's number, shown to shops (e.g. 919876543210)
 *   WHATSAPP_REPORT_TEMPLATE (optional)       approved template with one {{1}} for the 9 pm report
 *                                             (needed when the owner has not messaged the bot in 24 hours)
 *   CRON_SECRET                               Vercel sends it to the cron endpoint
 * Privacy: logs never contain phone numbers, names, amounts or message text.
 */
import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { AuthedRequest, requireRole } from './auth.js';
import { requireAccess } from './accounts.js';
import { getStore } from './store.js';
import { computeAccess } from '../lib/access.js';
import { trialDays, type ShopData, type ShopRecord } from './types.js';
import { parseBotMessage, type BotItem } from '../lib/botParse.js';
import { computeBalances } from '../lib/ledger.js';
import { buildDailyReport, istDayStart } from '../lib/dailyReport.js';
import type { Customer, Language, Product, Transaction } from '../types/index.js';

const graph = () => process.env.WHATSAPP_GRAPH_URL || 'https://graph.facebook.com/v21.0';
const CODE_MINUTES = 15;
const WINDOW_MS = 24 * 3600_000;
const MAX_INBOX = 200;

export interface WaInboxEntry {
  id: string;
  created_at: string;
  kind: 'credit' | 'payment' | 'sale' | 'expense';
  /** Existing customer id, or "new:<name>" for a customer the owner asked to create. */
  customer_id: string | null;
  customer_name: string;
  amount_paise: number;
  note: string;
  items: BotItem[];
  category?: string;
  book?: 'business' | 'self';
  /** What the owner sent (or what the voice note said). */
  text: string;
}

interface WaLink {
  phone: string;
  linked_at: string;
  report: boolean;
  last_in_at?: string;
  last_report_on?: string;
}

/** A half-finished entry waiting for the owner's answer ("which Gupta?", "how much?"). */
interface Pending {
  draft: Omit<WaInboxEntry, 'id' | 'created_at'>;
  ask: 'customer' | 'amount';
  candidates: Array<{ id: string; name: string }>;
  exp: number;
}

function log(event: string, fields: Record<string, string | number | boolean> = {}) {
  console.log(JSON.stringify({ at: new Date().toISOString(), event, ...fields }));
}

export function waBotEnabled(): boolean {
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_APP_SECRET);
}
const botNumber = () => (process.env.WHATSAPP_BOT_NUMBER || '').replace(/\D/g, '');

/* ------------------------------ small KV helpers ------------------------------ */

async function kvGet<T>(key: string): Promise<T | null> {
  const raw = await (await getStore()).getKv(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}
async function kvSet(key: string, value: unknown) {
  await (await getStore()).setKv(key, value === null ? '' : JSON.stringify(value));
}
const K = {
  owner: (phone: string) => `wa_owner:${phone}`,
  link: (shopId: string) => `wa_shop:${shopId}`,
  code: (code: string) => `wa_code:${code}`,
  inbox: (shopId: string) => `wa_inbox:${shopId}`,
  pending: (shopId: string) => `wa_pending:${shopId}`,
  msg: (id: string) => `wa_msg:${id}`,
};

export async function readInbox(shopId: string): Promise<WaInboxEntry[]> {
  return (await kvGet<WaInboxEntry[]>(K.inbox(shopId))) ?? [];
}

/* ------------------------------ WhatsApp API ------------------------------ */

async function sendText(to: string, body: string) {
  const r = await fetch(`${graph()}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { preview_url: false, body: body.slice(0, 4000) } }),
  }).catch(() => null);
  if (!r?.ok) log('wa_send_failed', { status: r?.status ?? 0 });
  return Boolean(r?.ok);
}

async function sendTemplate(to: string, template: string, lang: string, param: string) {
  const r = await fetch(`${graph()}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: { name: template, language: { code: lang }, components: [{ type: 'body', parameters: [{ type: 'text', text: param }] }] },
    }),
  }).catch(() => null);
  if (!r?.ok) log('wa_template_failed', { status: r?.status ?? 0 });
  return Boolean(r?.ok);
}

async function downloadMedia(id: string): Promise<{ base64: string; mime: string } | null> {
  const auth = { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` };
  const meta = await fetch(`${graph()}/${encodeURIComponent(id)}`, { headers: auth }).catch(() => null);
  if (!meta?.ok) return null;
  const j = (await meta.json().catch(() => null)) as { url?: string; mime_type?: string; file_size?: number } | null;
  if (!j?.url || (j.file_size ?? 0) > 3_000_000) return null;
  const file = await fetch(j.url, { headers: auth }).catch(() => null);
  if (!file?.ok) return null;
  const buf = Buffer.from(await file.arrayBuffer());
  return { base64: buf.toString('base64'), mime: (j.mime_type || 'audio/ogg').split(';')[0] };
}

/** Meta signs every webhook call with the app secret. */
export function validSignature(raw: Buffer | undefined, header: unknown, secret = process.env.WHATSAPP_APP_SECRET): boolean {
  if (!secret || !raw || typeof header !== 'string' || !header.startsWith('sha256=')) return false;
  const want = Buffer.from(`sha256=${crypto.createHmac('sha256', secret).update(raw).digest('hex')}`);
  const got = Buffer.from(header);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

/* ------------------------------ the shop's numbers ------------------------------ */

const rs = (paise: number) => `₹${(Math.round(paise) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const pick = (lang: Language, h: string, e: string, hi: string) => (lang === 'english' ? e : lang === 'hindi' ? hi : h);

/** Entries still in the inbox as transactions, so replies and the report include them. */
function inboxAsTx(inbox: WaInboxEntry[]): Transaction[] {
  return inbox.map((e) => ({
    id: e.id,
    shop_id: '',
    customer_id: e.customer_id,
    type: e.kind,
    amount_paise: e.amount_paise,
    note: e.note,
    source: 'text',
    confirmed_at: e.created_at,
    items: e.items,
    ...(e.book === 'self' ? { book: 'self' as const } : {}),
  }));
}

interface View {
  data: ShopData;
  customers: Array<Pick<Customer, 'id' | 'name'>>;
  transactions: Transaction[];
  catalog: Product[];
  lang: Language;
}

async function shopView(shopId: string, inbox: WaInboxEntry[]): Promise<View | null> {
  const data = await (await getStore()).getData(shopId);
  if (!data) return null;
  const newOnes = new Map<string, string>();
  for (const e of inbox) if (e.customer_id?.startsWith('new:')) newOnes.set(e.customer_id, e.customer_name);
  const customers = [...data.customers.map((c) => ({ id: c.id, name: c.name })), ...[...newOnes].map(([id, name]) => ({ id, name }))];
  // Stock still to come off for entries the app has not picked up yet.
  const taken = new Map<string, number>();
  for (const e of inbox) for (const it of e.items) taken.set(it.product_id, (taken.get(it.product_id) ?? 0) + it.qty);
  const catalog = (data.catalog ?? []).map((p) => (typeof p.qty === 'number' && taken.has(p.id) ? { ...p, qty: Math.max(0, p.qty - taken.get(p.id)!) } : p));
  return { data, customers, transactions: [...data.transactions, ...inboxAsTx(inbox)], catalog, lang: data.profile.language ?? 'hinglish' };
}

function helpText(lang: Language) {
  return pick(
    lang,
    `🙏 *Dukaan Saathi WhatsApp*\nAise likhiye ya bolkar (voice note) bhejiye:\n• Sharma ji 500 udhaar\n• Gupta ji 2 kilo cheeni, 3 Maggi udhaar\n• Sunita ne 300 diye\n• aaj 2000 bikri\n• 200 bijli ka kharcha\n• Sharma ji ka baaki?\n• *report* — aaj ka hisaab\n• *stock* — kam maal\n• *baaki* — kis kis ka udhaar\n• *naya Ramesh* — naya grahak\n• *undo* — aakhri entry hatayein`,
    `🙏 *Dukaan Saathi WhatsApp*\nType or send a voice note:\n• Sharma ji 500 udhaar\n• Gupta ji 2 kg sugar, 3 Maggi udhaar\n• Sunita paid 300\n• sales today 2000\n• 200 electricity expense\n• Sharma ji balance?\n• *report* — today's summary\n• *stock* — low stock\n• *baaki* — who owes\n• *naya Ramesh* — new customer\n• *undo* — remove the last entry`,
    `🙏 *दुकान साथी व्हाट्सऐप*\nऐसे लिखिए या बोलकर भेजिए:\n• शर्मा जी 500 उधार\n• गुप्ता जी 2 किलो चीनी, 3 मैगी उधार\n• सुनीता ने 300 दिए\n• आज 2000 बिक्री\n• 200 बिजली का ख़र्च\n• शर्मा जी का बाकी?\n• *report* — आज का हिसाब\n• *stock* — कम माल\n• *baaki* — किस किस का उधार\n• *naya Ramesh* — नया ग्राहक\n• *undo* — आख़िरी एंट्री हटाएँ`,
  );
}

async function addToInbox(shopId: string, draft: Omit<WaInboxEntry, 'id' | 'created_at'>): Promise<WaInboxEntry> {
  const entry: WaInboxEntry = { ...draft, id: `wa_${crypto.randomBytes(6).toString('hex')}`, created_at: new Date().toISOString() };
  const inbox = await readInbox(shopId);
  await kvSet(K.inbox(shopId), [...inbox, entry].slice(-MAX_INBOX));
  return entry;
}

/** Reply after an entry is saved: the new balance, the items and any stock running low. */
async function savedReply(shopId: string, entry: WaInboxEntry): Promise<string> {
  const view = await shopView(shopId, await readInbox(shopId));
  const lang = view?.lang ?? 'hinglish';
  const L = (h: string, e: string, hi: string) => pick(lang, h, e, hi);
  const lines: string[] = [];
  const who = entry.customer_name;
  if (entry.kind === 'credit') lines.push(L(`✅ ${who}: ${rs(entry.amount_paise)} udhaar likha.`, `✅ ${who}: ${rs(entry.amount_paise)} credit added.`, `✅ ${who}: ${rs(entry.amount_paise)} उधार लिखा।`));
  else if (entry.kind === 'payment') lines.push(L(`✅ ${who}: ${rs(entry.amount_paise)} jama hua.`, `✅ ${who}: ${rs(entry.amount_paise)} payment received.`, `✅ ${who}: ${rs(entry.amount_paise)} जमा हुआ।`));
  else if (entry.kind === 'sale') lines.push(L(`✅ ${rs(entry.amount_paise)} ki bikri likhi.`, `✅ Sale of ${rs(entry.amount_paise)} recorded.`, `✅ ${rs(entry.amount_paise)} की बिक्री लिखी।`));
  else lines.push(L(`✅ ${rs(entry.amount_paise)} kharcha likha (${entry.category ?? 'Other'}).`, `✅ Expense of ${rs(entry.amount_paise)} recorded (${entry.category ?? 'Other'}).`, `✅ ${rs(entry.amount_paise)} ख़र्च लिखा (${entry.category ?? 'Other'})।`));
  if (entry.items.length) lines.push(`🛒 ${entry.items.map((it) => `${it.name} ×${it.qty}${it.rate_paise ? ` @${rs(it.rate_paise)}` : ''}`).join(', ')}`);
  if (view && entry.customer_id) {
    const bal = computeBalances(view.transactions).get(entry.customer_id)?.balance ?? 0;
    lines.push(bal >= 0 ? L(`📒 Naya baaki: *${rs(bal)}*`, `📒 New balance: *${rs(bal)}*`, `📒 नया बाकी: *${rs(bal)}*`) : L(`📒 Advance: *${rs(-bal)}*`, `📒 Advance: *${rs(-bal)}*`, `📒 एडवांस: *${rs(-bal)}*`));
  }
  if (view) {
    for (const it of entry.items) {
      const p = view.catalog.find((x) => x.id === it.product_id);
      if (!p || typeof p.qty !== 'number') continue;
      if (p.qty <= 0) lines.push(L(`⛔ ${p.name} khatam ho gaya!`, `⛔ ${p.name} is now out of stock!`, `⛔ ${p.name} ख़त्म हो गया!`));
      else if (p.qty <= (p.min_qty ?? 5)) lines.push(L(`⚠️ ${p.name} sirf ${p.qty} ${p.unit} bacha.`, `⚠️ Only ${p.qty} ${p.unit} of ${p.name} left.`, `⚠️ ${p.name} सिर्फ़ ${p.qty} ${p.unit} बचा।`));
    }
  }
  lines.push(L('Galat hai? *undo* likhein.', 'Wrong? Send *undo*.', 'ग़लत है? *undo* लिखें।'));
  return lines.join('\n');
}

/** Finish a draft: queue it, or ask what is missing. */
async function finishDraft(shopId: string, draft: Omit<WaInboxEntry, 'id' | 'created_at'>, view: View): Promise<string> {
  const L = (h: string, e: string, hi: string) => pick(view.lang, h, e, hi);
  if (!(draft.amount_paise > 0)) {
    await kvSet(K.pending(shopId), { draft, ask: 'amount', candidates: [], exp: Date.now() + 10 * 60_000 } satisfies Pending);
    return L('Kitne rupaye? Sirf rashi likhiye (jaise 450).', 'How much? Just send the amount (e.g. 450).', 'कितने रुपये? सिर्फ़ राशि लिखिए (जैसे 450)।');
  }
  await kvSet(K.pending(shopId), null);
  const entry = await addToInbox(shopId, draft);
  return savedReply(shopId, entry);
}

/* ------------------------------ one message ------------------------------ */

export async function handleOwnerMessage(shop: ShopRecord, text: string, heard?: string): Promise<string> {
  const inbox = await readInbox(shop.id);
  const view = await shopView(shop.id, inbox);
  if (!view) return 'App mein ek baar login karke data save kijiye, phir yahan likhiye.';
  const lang = view.lang;
  const L = (h: string, e: string, hi: string) => pick(lang, h, e, hi);
  const prefix = heard ? `🎤 "${heard}"\n` : '';
  const t = text.trim();
  const low = t.toLowerCase();

  // Answer to a question the bot asked.
  const pending = await kvGet<Pending>(K.pending(shop.id));
  if (pending && pending.exp > Date.now()) {
    if (pending.ask === 'customer') {
      const n = Number(low);
      if (Number.isInteger(n) && n >= 1 && n <= pending.candidates.length) {
        const c = pending.candidates[n - 1];
        return prefix + (await finishDraft(shop.id, { ...pending.draft, customer_id: c.id, customer_name: c.name }, view));
      }
      if (/^(naya|new|नया)\b/.test(low)) {
        const name = t.replace(/^(naya|new|नया)\s*(grahak|customer|ग्राहक)?\s*/i, '').trim() || pending.draft.customer_name;
        return prefix + (await finishDraft(shop.id, { ...pending.draft, customer_id: `new:${name}`, customer_name: name }, view));
      }
    }
    if (pending.ask === 'amount') {
      const v = Number(low.replace(/[₹,\s]|rs\.?|rupay[ea]?|rupees?/g, ''));
      if (Number.isFinite(v) && v > 0 && v < 10_000_000) return prefix + (await finishDraft(shop.id, { ...pending.draft, amount_paise: Math.round(v * 100) }, view));
    }
    if (/^(cancel|radd|nahi|no|रद्द)$/.test(low)) {
      await kvSet(K.pending(shop.id), null);
      return L('Theek hai, chhod diya.', 'OK, cancelled.', 'ठीक है, छोड़ दिया।');
    }
    await kvSet(K.pending(shop.id), null);
  }

  if (/^(help|madad|menu|hi|hello|namaste|start|मदद|नमस्ते)$/.test(low)) return helpText(lang);

  if (/^(undo|galat|wapas|delete|हटाओ)$/.test(low)) {
    const last = inbox[inbox.length - 1];
    if (!last) return L('Hatane ko koi nayi entry nahi. App mein jo entry aa chuki hai, use app se delete karein.', 'No new entry to remove. Entries already in the app can be deleted there.', 'हटाने को कोई नई एंट्री नहीं। ऐप में आ चुकी एंट्री ऐप से डिलीट करें।');
    await kvSet(K.inbox(shop.id), inbox.slice(0, -1));
    return L(`↩️ Hata diya: ${last.customer_name ? `${last.customer_name} ` : ''}${rs(last.amount_paise)}.`, `↩️ Removed: ${last.customer_name ? `${last.customer_name} ` : ''}${rs(last.amount_paise)}.`, `↩️ हटा दिया: ${last.customer_name ? `${last.customer_name} ` : ''}${rs(last.amount_paise)}।`);
  }

  if (/^(report|hisaab|hisab|aaj|summary|रिपोर्ट|हिसाब)$/.test(low)) {
    return buildDailyReport({ shopName: view.data.profile.name || shop.name, customers: view.customers, transactions: view.transactions, catalog: view.catalog }, lang).text;
  }

  if (/^(stock|maal|माल|स्टॉक)$/.test(low)) {
    const low5 = view.catalog.filter((p) => typeof p.qty === 'number' && p.qty <= (p.min_qty ?? 5)).sort((a, b) => (a.qty ?? 0) - (b.qty ?? 0));
    if (!low5.length) return L('👍 Koi maal kam nahi hai (jin items ki ginti daali hai).', '👍 Nothing is running low (among counted items).', '👍 कोई माल कम नहीं है (जिन आइटम की गिनती डाली है)।');
    return `${L('*Kam maal:*', '*Low stock:*', '*कम माल:*')}\n${low5.slice(0, 15).map((p) => `${(p.qty ?? 0) <= 0 ? '⛔' : '⚠️'} ${p.name}: ${p.qty} ${p.unit}`).join('\n')}`;
  }

  if (/^(baaki|baki|udhaar list|due|बाकी)$/.test(low)) {
    const bal = computeBalances(view.transactions);
    const top = view.customers.map((c) => ({ c, b: bal.get(c.id)?.balance ?? 0 })).filter((x) => x.b > 0).sort((a, b) => b.b - a.b);
    if (!top.length) return L('🎉 Kisi ka udhaar baaki nahi.', '🎉 Nobody owes you anything.', '🎉 किसी का उधार बाकी नहीं।');
    const total = top.reduce((s, x) => s + x.b, 0);
    return `${L(`*Kul baaki: ${rs(total)}*`, `*Total due: ${rs(total)}*`, `*कुल बाकी: ${rs(total)}*`)}\n${top.slice(0, 10).map((x, i) => `${i + 1}. ${x.c.name}: ${rs(x.b)}`).join('\n')}`;
  }

  const newCust = /^(naya|new|नया)\s+(grahak\s+|customer\s+|ग्राहक\s+)?(.{2,60})$/i.exec(t);
  if (newCust && !/\d/.test(newCust[3])) {
    const name = newCust[3].trim();
    await kvSet(K.pending(shop.id), null);
    const exists = view.customers.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (exists) return L(`${exists.name} pehle se khata mein hain.`, `${exists.name} is already in your khata.`, `${exists.name} पहले से खाते में हैं।`);
    return L(`👍 Ab "${name} 500 udhaar" jaisa likhiye, naya khata ban jayega.`, `👍 Now send something like "${name} 500 udhaar" and the account is created.`, `👍 अब "${name} 500 उधार" जैसा लिखिए, नया खाता बन जाएगा।`);
  }

  const p = parseBotMessage(t, view.customers, view.catalog);
  const L2 = prefix;

  if (p.intent === 'query_balance') {
    if (!p.customer_id) return L2 + L(`"${p.customer_name}" naam ka grahak nahi mila.`, `No customer named "${p.customer_name}".`, `"${p.customer_name}" नाम का ग्राहक नहीं मिला।`);
    const b = computeBalances(view.transactions).get(p.customer_id)?.balance ?? 0;
    return L2 + L(`📒 ${p.customer_name} ka baaki: *${rs(b)}*`, `📒 ${p.customer_name} owes *${rs(b)}*`, `📒 ${p.customer_name} का बाकी: *${rs(b)}*`);
  }
  if (p.intent === 'list_overdue' || p.intent === 'summary') return L2 + (await handleOwnerMessage(shop, 'baaki'));

  const kind: WaInboxEntry['kind'] | null =
    p.intent === 'add_credit' ? 'credit' : p.intent === 'add_payment' ? 'payment' : p.intent === 'add_sale' ? 'sale' : p.intent === 'add_expense' ? 'expense' : null;
  if (!kind) {
    return L2 + L('🤔 Samajh nahi aaya. Aise likhiye: "Sharma ji 500 udhaar" ya "Sunita ne 300 diye". *help* likhkar aur dekhein.', '🤔 Did not get that. Try "Sharma ji 500 udhaar" or "Sunita paid 300". Send *help* for more.', '🤔 समझ नहीं आया। ऐसे लिखिए: "शर्मा जी 500 उधार" या "सुनीता ने 300 दिए"। *help* लिखकर और देखें।');
  }

  const unknownNote = p.unknown_items.length ? ` (${p.unknown_items.join(', ')})` : '';
  const draft: Omit<WaInboxEntry, 'id' | 'created_at'> = {
    kind,
    customer_id: kind === 'credit' || kind === 'payment' ? p.customer_id : null,
    customer_name: kind === 'credit' || kind === 'payment' ? p.customer_name : '',
    amount_paise: p.amount_paise ?? 0,
    note: (p.note || (kind === 'credit' ? 'WhatsApp se udhaar' : kind === 'payment' ? 'WhatsApp se jama' : kind === 'sale' ? 'WhatsApp se bikri' : 'WhatsApp se kharcha')) + unknownNote,
    items: kind === 'credit' || kind === 'sale' ? p.items : [],
    text: (heard ?? t).slice(0, 300),
    ...(kind === 'expense' ? { category: p.expense_category ?? 'Other', book: p.expense_book ?? 'business' } : {}),
  };

  if ((kind === 'credit' || kind === 'payment') && !draft.customer_id) {
    const candidates = p.candidate_ids
      .map((id) => view.customers.find((c) => c.id === id))
      .filter((c): c is { id: string; name: string } => Boolean(c))
      .slice(0, 4);
    await kvSet(K.pending(shop.id), { draft, ask: 'customer', candidates, exp: Date.now() + 10 * 60_000 } satisfies Pending);
    const list = candidates.map((c, i) => `${i + 1}. ${c.name}`).join('\n');
    return (
      L2 +
      L(
        `"${p.customer_name}" naam ka grahak nahi mila.${list ? `\nInme se koi? Number likhiye:\n${list}` : ''}\nYa *naya* likhiye — "${p.customer_name}" ka naya khata ban jayega.`,
        `No customer named "${p.customer_name}".${list ? `\nOne of these? Send the number:\n${list}` : ''}\nOr send *naya* to create "${p.customer_name}".`,
        `"${p.customer_name}" नाम का ग्राहक नहीं मिला।${list ? `\nइनमें से कोई? नंबर लिखिए:\n${list}` : ''}\nया *naya* लिखिए — "${p.customer_name}" का नया खाता बन जाएगा।`,
      )
    );
  }
  let reply = await finishDraft(shop.id, draft, view);
  if (p.unknown_items.length) reply += `\n${L(`ℹ️ Catalog mein nahi mila: ${p.unknown_items.join(', ')}`, `ℹ️ Not in catalog: ${p.unknown_items.join(', ')}`, `ℹ️ कैटलॉग में नहीं मिला: ${p.unknown_items.join(', ')}`)}`;
  return L2 + reply;
}

/* ------------------------------ routes ------------------------------ */

type Transcribe = (audioBase64: string, mime: string) => Promise<string | null>;

async function shopAllowed(shop: ShopRecord) {
  return shop.status === 'active' && computeAccess(shop, new Date(), trialDays()).allowed;
}

export function registerWaBotRoutes(app: Express, transcribe: Transcribe) {
  const shopRole = requireRole('shop');

  /* Meta checks the webhook once when it is set up. */
  app.get('/api/whatsapp/webhook', (req: Request, res: Response) => {
    // Spaces or quotes pasted around the value in Vercel are a common slip: ignore them.
    const clean = (v: unknown) => String(v ?? '').trim().replace(/^["']+|["']+$/g, '').trim();
    const token = clean(process.env.WHATSAPP_VERIFY_TOKEN);
    const q = req.query as Record<string, unknown>;
    const hub = (q.hub && typeof q.hub === 'object' ? q.hub : {}) as Record<string, unknown>;
    const mode = clean(q['hub.mode'] ?? hub.mode);
    const given = clean(q['hub.verify_token'] ?? hub.verify_token);
    const challenge = String(q['hub.challenge'] ?? hub.challenge ?? '');
    if (!token) return res.status(403).type('text/plain').send('WHATSAPP_VERIFY_TOKEN is not set on the server. Add it in Vercel and redeploy.');
    if (mode !== 'subscribe') return res.status(400).type('text/plain').send('Webhook OK. Meta adds hub.mode=subscribe when it checks it.');
    if (given !== token) return res.status(403).type('text/plain').send('Verify token does not match WHATSAPP_VERIFY_TOKEN.');
    return res.status(200).type('text/plain').send(challenge);
  });

  app.post('/api/whatsapp/webhook', async (req: Request, res: Response) => {
    if (!waBotEnabled() || !validSignature((req as Request & { rawBody?: Buffer }).rawBody, req.headers['x-hub-signature-256'])) return res.sendStatus(401);
    const messages: Array<{ from: string; id: string; type: string; text?: { body?: string }; audio?: { id?: string } }> = [];
    for (const e of (req.body?.entry ?? []) as Array<{ changes?: Array<{ value?: { messages?: typeof messages } }> }>) {
      for (const c of e.changes ?? []) messages.push(...(c.value?.messages ?? []));
    }
    for (const m of messages.slice(0, 10)) {
      try {
        await handleIncoming(m, transcribe);
      } catch (err) {
        log('wa_bot_error', { kind: err instanceof Error ? err.name : 'unknown' });
      }
    }
    return res.sendStatus(200);
  });

  app.get('/api/shop/whatsapp', shopRole, async (req: AuthedRequest, res: Response) => {
    const link = await kvGet<WaLink>(K.link(req.session!.sub));
    res.json({ enabled: waBotEnabled(), bot_number: botNumber(), link: link ? { phone: link.phone, linked_at: link.linked_at, report: link.report } : null, report_template: Boolean(process.env.WHATSAPP_REPORT_TEMPLATE) });
  });

  app.post('/api/shop/whatsapp/code', shopRole, requireAccess, async (req: AuthedRequest, res: Response) => {
    if (!waBotEnabled() || !botNumber()) return res.status(400).json({ error: 'WhatsApp bot abhi set nahi hai. Admin se baat karein.' });
    const code = String(crypto.randomInt(100000, 1000000));
    const exp = Date.now() + CODE_MINUTES * 60_000;
    await kvSet(K.code(code), { shop: req.session!.sub, exp });
    res.json({ code, expires_at: new Date(exp).toISOString(), bot_number: botNumber(), url: `https://wa.me/${botNumber()}?text=${encodeURIComponent(`JODO ${code}`)}` });
  });

  app.post('/api/shop/whatsapp/report', shopRole, requireAccess, async (req: AuthedRequest, res: Response) => {
    const link = await kvGet<WaLink>(K.link(req.session!.sub));
    if (!link) return res.status(400).json({ error: 'Pehle WhatsApp number jodiye' });
    await kvSet(K.link(req.session!.sub), { ...link, report: Boolean(req.body?.on) });
    res.json({ ok: true });
  });

  app.post('/api/shop/whatsapp/unlink', shopRole, async (req: AuthedRequest, res: Response) => {
    const link = await kvGet<WaLink>(K.link(req.session!.sub));
    if (link) await kvSet(K.owner(link.phone), null);
    await kvSet(K.link(req.session!.sub), null);
    res.json({ ok: true });
  });

  /* The app picks up entries made on WhatsApp. Claim = only one of the owner's devices writes each one. */
  app.get('/api/shop/wa-inbox', shopRole, async (req: AuthedRequest, res: Response) => {
    res.json({ entries: await readInbox(req.session!.sub) });
  });
  app.post('/api/shop/wa-inbox/:id/claim', shopRole, requireAccess, async (req: AuthedRequest, res: Response) => {
    const inbox = await readInbox(req.session!.sub);
    const entry = inbox.find((e) => e.id === req.params.id);
    if (!entry) return res.status(409).json({ error: 'already taken' });
    await kvSet(K.inbox(req.session!.sub), inbox.filter((e) => e.id !== entry.id));
    res.json({ entry });
  });

  /* 9 pm India time (15:30 UTC), from Vercel cron. */
  app.get('/api/cron/daily-report', async (req: Request, res: Response) => {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.sendStatus(401);
    if (!waBotEnabled()) return res.json({ sent: 0, reason: 'whatsapp off' });
    const result = await sendDailyReports();
    log('daily_report_run', result);
    res.json(result);
  });
}

export async function sendDailyReports(now = new Date()) {
  const store = await getStore();
  const today = istDayStart(now).toISOString().slice(0, 10);
  let sent = 0;
  let skipped = 0;
  for (const shop of await store.listShops()) {
    const link = await kvGet<WaLink>(K.link(shop.id));
    if (!link?.report || link.last_report_on === today || !(await shopAllowed(shop))) {
      skipped++;
      continue;
    }
    const view = await shopView(shop.id, await readInbox(shop.id));
    if (!view) continue;
    const r = buildDailyReport({ shopName: view.data.profile.name || shop.name, customers: view.customers, transactions: view.transactions, catalog: view.catalog }, view.lang, now);
    const inWindow = link.last_in_at && now.getTime() - new Date(link.last_in_at).getTime() < WINDOW_MS;
    const template = process.env.WHATSAPP_REPORT_TEMPLATE;
    const ok = inWindow
      ? await sendText(link.phone, r.text)
      : template
        ? await sendTemplate(link.phone, template, process.env.WHATSAPP_REPORT_LANG || 'hi', r.oneLine)
        : false;
    if (ok) {
      sent++;
      await kvSet(K.link(shop.id), { ...link, last_report_on: today });
    } else skipped++;
  }
  return { sent, skipped };
}

async function handleIncoming(m: { from: string; id: string; type: string; text?: { body?: string }; audio?: { id?: string } }, transcribe: Transcribe) {
  const store = await getStore();
  const from = String(m.from || '').replace(/\D/g, '');
  if (!from || !m.id) return;
  // Meta retries webhooks: handle each message once.
  if (await store.getKv(K.msg(m.id))) return;
  await store.setKv(K.msg(m.id), '1');

  const body = m.type === 'text' ? String(m.text?.body ?? '').slice(0, 500) : '';
  const link = /^\s*(jodo|link|जोड़ो)\s+(\d{6})\s*$/i.exec(body);
  if (link) {
    const c = await kvGet<{ shop: string; exp: number }>(K.code(link[2]));
    if (!c || c.exp < Date.now()) {
      await sendText(from, 'Code galat hai ya purana ho gaya. App mein Settings → WhatsApp Saathi se naya code lijiye.');
      return;
    }
    await kvSet(K.code(link[2]), null);
    const old = await kvGet<WaLink>(K.link(c.shop));
    if (old && old.phone !== from) await kvSet(K.owner(old.phone), null);
    const prevShop = await store.getKv(K.owner(from));
    if (prevShop && prevShop !== c.shop) await kvSet(K.link(prevShop), null);
    await store.setKv(K.owner(from), c.shop);
    await kvSet(K.link(c.shop), { phone: from, linked_at: new Date().toISOString(), report: true, last_in_at: new Date().toISOString() } satisfies WaLink);
    const data = await store.getData(c.shop);
    await sendText(from, `✅ Number jud gaya!\n\n${helpText(data?.profile.language ?? 'hinglish')}`);
    return;
  }

  const shopId = await store.getKv(K.owner(from));
  if (!shopId) {
    await sendText(from, '🙏 Namaste! Yeh Dukaan Saathi ka number hai.\nApni dukaan jodne ke liye app mein Settings → *WhatsApp Saathi* kholiye aur wahan diya code yahan bhejiye.');
    return;
  }
  const shop = await store.getShop(shopId);
  if (!shop) return;
  const l = await kvGet<WaLink>(K.link(shopId));
  if (l) await kvSet(K.link(shopId), { ...l, last_in_at: new Date().toISOString() });
  if (!(await shopAllowed(shop))) {
    await sendText(from, '🔒 WhatsApp Saathi Premium mein hai. App kholkar Premium lijiye — khata app mein free chalta rahega.');
    return;
  }

  let text = body;
  let heard: string | undefined;
  if (m.type === 'audio' && m.audio?.id) {
    const media = await downloadMedia(m.audio.id);
    const said = media ? await transcribe(media.base64, media.mime) : null;
    if (!said) {
      await sendText(from, 'Voice note samajh nahi aaya. Dobara bolkar ya likhkar bhejiye.');
      return;
    }
    text = said.slice(0, 500);
    heard = text;
  }
  if (!text) {
    await sendText(from, 'Abhi sirf text aur voice note samajh aata hai. *help* likhiye.');
    return;
  }
  const reply = await handleOwnerMessage(shop, text, heard);
  await sendText(from, reply);
}
