/**
 * Payment reminder templates.
 * DPDP rule from the spec: a reminder contains ONLY the amount, the shop name and the UPI link.
 * No customer name, phone number, item list or overdue history goes into the message.
 * Templates are deterministic (no AI call) so this rule can be tested and costs nothing per send.
 */
import { formatPaise, paiseToUpiAmount } from './money.js';

export type ReminderLanguage = 'hindi' | 'english' | 'hinglish';
export type ReminderToneKind = 'polite' | 'friendly' | 'firm';

export function createUpiUri(upiId: string, shopName: string, amountPaise: number, note = 'Udhaar payment'): string {
  const enc = (v: string) => encodeURIComponent(v).replace(/%40/g, '@');
  return (
    `upi://pay?pa=${enc(upiId.trim())}&pn=${enc(shopName.trim())}` +
    `&am=${paiseToUpiAmount(amountPaise)}&cu=INR&tn=${enc(note)}`
  );
}

/** A UPI ID looks like name@bank. */
export function isValidUpiId(upiId: string): boolean {
  return /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/.test(upiId.trim());
}

/**
 * Clickable pay link. WhatsApp does not make upi:// links clickable, so messages carry an https link to the
 * app's /p page, which shows a UPI button and QR. The token only holds the UPI id, shop name and amount.
 */
export function payToken(upiId: string, shopName: string, amountPaise: number): string {
  const json = JSON.stringify({ pa: upiId.trim(), pn: shopName.trim().slice(0, 60), am: amountPaise });
  const b64 = typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(json))) : Buffer.from(json, 'utf8').toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function parsePayToken(token: string): { pa: string; pn: string; am: number } | null {
  if (!/^[A-Za-z0-9_-]{8,600}$/.test(token)) return null;
  try {
    const b64 = token.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((token.length + 3) % 4);
    const json = typeof atob === 'function' ? decodeURIComponent(escape(atob(b64))) : Buffer.from(b64, 'base64').toString('utf8');
    const d = JSON.parse(json) as { pa?: unknown; pn?: unknown; am?: unknown };
    if (typeof d.pa !== 'string' || !isValidUpiId(d.pa) || typeof d.pn !== 'string') return null;
    if (!Number.isInteger(d.am) || (d.am as number) <= 0 || (d.am as number) > 1e10) return null;
    return { pa: d.pa, pn: d.pn, am: d.am as number };
  } catch {
    return null;
  }
}

export function payUrl(origin: string, upiId: string, shopName: string, amountPaise: number): string {
  return `${origin.replace(/\/$/, '')}/p/${payToken(upiId, shopName, amountPaise)}`;
}

/*
 * Reminder layouts: short lines, bold amount (WhatsApp *bold*), the link on its own line.
 * Only the amount, the shop name and the pay link go into a reminder (spec, DPDP section).
 */
const TEMPLATES: Record<ReminderLanguage, Record<ReminderToneKind, (a: string, shop: string, link: string) => string>> = {
  hinglish: {
    polite: (a, shop, link) => `🙏 Namaste ji,\n\n*${shop}* mein aapka *${a}* baaki hai.\n\nSuvidha ho to UPI se pay kar dijiye 👇\n${link}\n\nDhanyavaad!`,
    friendly: (a, shop, link) => `Namaste ji! 😊\n\n*${shop}* ka *${a}* ka hisaab baaki hai.\n\nTime mile to UPI se clear kar dena 👇\n${link}\n\nShukriya!`,
    firm: (a, shop, link) => `Namaste ji,\n\n*${shop}* mein aapka *${a}* kaafi samay se baaki hai.\n\nKripya aaj hi UPI se payment karein 👇\n${link}\n\nDhanyavaad.`,
  },
  hindi: {
    polite: (a, shop, link) => `🙏 नमस्ते जी,\n\n*${shop}* में आपका *${a}* बाकी है।\n\nसुविधा हो तो UPI से भुगतान कर दीजिए 👇\n${link}\n\nधन्यवाद!`,
    friendly: (a, shop, link) => `नमस्ते जी! 😊\n\n*${shop}* का *${a}* का हिसाब बाकी है।\n\nसमय मिले तो UPI से चुका दीजिए 👇\n${link}\n\nशुक्रिया!`,
    firm: (a, shop, link) => `नमस्ते जी,\n\n*${shop}* में आपका *${a}* काफ़ी समय से बाकी है।\n\nकृपया आज ही UPI से भुगतान करें 👇\n${link}\n\nधन्यवाद।`,
  },
  english: {
    polite: (a, shop, link) => `🙏 Hello,\n\nA gentle reminder: *${a}* is due at *${shop}*.\n\nYou can pay by UPI here 👇\n${link}\n\nThank you!`,
    friendly: (a, shop, link) => `Hi! 😊\n\nYour balance of *${a}* at *${shop}* is pending.\n\nPay by UPI whenever convenient 👇\n${link}\n\nThanks!`,
    firm: (a, shop, link) => `Hello,\n\n*${a}* has been due at *${shop}* for some time.\n\nPlease pay today by UPI 👇\n${link}\n\nThank you.`,
  },
};

/** Placeholders an owner can use in their own reminder template. */
export const TEMPLATE_PLACEHOLDERS = ['{rashi}', '{dukaan}', '{pay_link}'] as const;

/**
 * Fill the owner's own template. Only {rashi}, {dukaan} and {pay_link} are filled (no customer name or
 * phone, same rule as the built-in reminders). If the template has no {pay_link}, the link is added at the end.
 */
export function renderCustomTemplate(template: string, vars: { amount: string; shop: string; link: string }): string {
  let out = template
    .replace(/\{rashi\}/gi, `*${vars.amount}*`)
    .replace(/\{dukaan\}/gi, `*${vars.shop}*`)
    .replace(/\{pay_link\}/gi, vars.link);
  if (!/\{pay_link\}/i.test(template)) out = `${out.trim()}\n\n${vars.link}`;
  return out.trim();
}

export function buildReminderMessage(params: {
  amountPaise: number;
  shopName: string;
  upiId: string;
  language: ReminderLanguage;
  tone: ReminderToneKind;
  /** App origin (https://...) for a clickable pay link; without it the raw upi:// link is used. */
  origin?: string;
  /** Owner's own template (used instead of the built-in one when set). */
  customTemplate?: string | null;
}): string {
  // No UPI ID saved yet: the pay-link line is left out instead of sending a broken link.
  const hasUpi = isValidUpiId(params.upiId || '');
  const NO_LINK = '\u0000';
  const link = !hasUpi
    ? NO_LINK
    : params.origin
      ? payUrl(params.origin, params.upiId, params.shopName, params.amountPaise)
      : createUpiUri(params.upiId, params.shopName, params.amountPaise);
  const amount = formatPaise(params.amountPaise);
  const text =
    params.customTemplate && params.customTemplate.trim()
      ? renderCustomTemplate(params.customTemplate, { amount, shop: params.shopName.trim(), link })
      : TEMPLATES[params.language][params.tone](amount, params.shopName.trim(), link);
  if (hasUpi) return text;
  return text
    .split('\n')
    .filter((line) => !line.includes(NO_LINK))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/* ------------------------------ promotions ------------------------------ */

export const CAMPAIGN_PRESETS: Array<{ title: string; message: string }> = [
  { title: 'Tyohar offer', message: '🪔 *{dukaan}* ki taraf se tyohar ki shubhkamnayein!\n\nIs hafte sabhi mithai aur dry fruits par *10% chhoot*.\n\nAaj hi aayein ya WhatsApp par order bhejein 🙏' },
  { title: 'Naya stock aaya', message: '📦 *{dukaan}* mein naya stock aa gaya hai!\n\nTaza atta, daal, tel aur masale.\n\nOrder ke liye isi number par message karein 🙏' },
  { title: 'Home delivery', message: '🛵 Ab *{dukaan}* se ghar baithe saman mangaiye!\n\nIs number par apni list bhejein, ghar par delivery.\n\nDhanyavaad 🙏' },
  { title: 'Weekend sale', message: '🎉 *Weekend Sale* — *{dukaan}*\n\nShanivar-Ravivar ko chuninda saman par khaas daam.\n\nZaroor aayein!' },
];

/** Promotion text: {dukaan} filled, plus an opt-out line (customers must be able to say no). */
export function buildCampaignMessage(message: string, shopName: string): string {
  const body = message.replace(/\{dukaan\}/gi, shopName.trim()).trim();
  return `${body}\n\n_Offers ke message band karne ke liye "STOP" likhein._`;
}

/** wa.me link with prefilled text. Returns null when the phone number is not a valid Indian mobile. */
export function createWhatsAppUrl(phone: string, text: string): string | null {
  const digits = phone.replace(/\D/g, '');
  let e164: string | null = null;
  if (digits.length === 10 && /^[6-9]/.test(digits)) e164 = `91${digits}`;
  else if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) e164 = digits;
  else if (digits.length === 11 && digits.startsWith('0') && /^[6-9]/.test(digits.slice(1))) e164 = `91${digits.slice(1)}`;
  if (!e164) return null;
  return `https://wa.me/${e164}?text=${encodeURIComponent(text)}`;
}

/** wa.me link without a recipient: WhatsApp asks the owner to pick the chat (e.g. sharing to self). */
export function createWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/**
 * Receipt after a confirmed entry. Sent only to customers who agreed to receive receipts, and only
 * when the owner taps send. Like reminders it carries no customer name or phone number: just the
 * entry, the new balance, the shop name, and (if the owner shares it) the customer's statement link.
 */
export function buildReceiptMessage(params: {
  type: 'credit' | 'payment';
  amountPaise: number;
  balancePaise: number;
  shopName: string;
  language: ReminderLanguage;
  date?: Date;
  statementUrl?: string | null;
}): string {
  const amount = formatPaise(params.amountPaise);
  const balance = formatPaise(Math.max(0, params.balancePaise));
  const date = (params.date ?? new Date()).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const shop = params.shopName.trim();
  const link = params.statementUrl;
  if (params.language === 'hindi') {
    const what = params.type === 'credit' ? `${amount} उधार लिखा गया` : `${amount} जमा हुए, धन्यवाद`;
    return `🧾 ${shop}\n${date}: ${what}।\nकुल बाकी: ${balance}${link ? `\nपूरा खाता: ${link}` : ''}`;
  }
  if (params.language === 'english') {
    const what = params.type === 'credit' ? `${amount} added to your credit` : `${amount} received, thank you`;
    return `🧾 ${shop}\n${date}: ${what}.\nBalance due: ${balance}${link ? `\nFull statement: ${link}` : ''}`;
  }
  const what = params.type === 'credit' ? `${amount} udhaar likha gaya` : `${amount} jama hue, shukriya`;
  return `🧾 ${shop}\n${date}: ${what}.\nKul baaki: ${balance}${link ? `\nPoora khata: ${link}` : ''}`;
}

/** Message that shares a customer's own statement link (with their consent). */
export function buildStatementMessage(params: { shopName: string; url: string; language: ReminderLanguage }): string {
  const shop = params.shopName.trim();
  if (params.language === 'hindi') return `नमस्ते जी 🙏 ${shop} में आपका पूरा खाता (सभी एंट्री और बाकी) यहाँ देखें: ${params.url}`;
  if (params.language === 'english') return `Hello 🙏 See your full account at ${shop} (all entries and balance): ${params.url}`;
  return `Namaste ji 🙏 ${shop} mein aapka poora khata (saari entries aur baaki) yahan dekhein: ${params.url}`;
}

/** Message that goes with a bill on WhatsApp (the PDF is attached separately, or the link opens the bill). */
export function buildBillMessage(params: {
  shopName: string;
  billNumber: string;
  date: Date;
  totalPaise: number;
  paymentMode: 'cash' | 'upi' | 'udhaar';
  url?: string | null;
  language: ReminderLanguage;
}): string {
  const total = formatPaise(params.totalPaise);
  const date = params.date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const shop = params.shopName.trim();
  const pay = params.paymentMode === 'udhaar' ? 'Udhaar (khate mein)' : params.paymentMode === 'upi' ? 'UPI' : 'Cash';
  if (params.language === 'hindi') {
    return [`🧾 *${shop}*`, `बिल नं. ${params.billNumber} • ${date}`, `कुल: *${total}*`, `भुगतान: ${pay}`, params.url ? `\nबिल देखें: ${params.url}` : '', '\nधन्यवाद! 🙏']
      .filter(Boolean)
      .join('\n');
  }
  if (params.language === 'english') {
    return [`🧾 *${shop}*`, `Bill No. ${params.billNumber} • ${date}`, `Total: *${total}*`, `Payment: ${pay}`, params.url ? `\nView bill: ${params.url}` : '', '\nThank you! 🙏']
      .filter(Boolean)
      .join('\n');
  }
  return [`🧾 *${shop}*`, `Bill No. ${params.billNumber} • ${date}`, `Total: *${total}*`, `Payment: ${pay}`, params.url ? `\nBill dekhein: ${params.url}` : '', '\nDhanyavaad! 🙏']
    .filter(Boolean)
    .join('\n');
}
