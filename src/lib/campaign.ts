/**
 * Campaign templates with CRM-style variables, recipient rules and contact import.
 *
 * Variables are written in curly brackets and filled per customer:
 *   {naam} {dukaan} {baaki} {pay_link} {owner} {aaj}
 *
 * Who may get what:
 *  - 'offer' (promotion): only customers who said yes to offers AND whose phone was saved with consent.
 *    Every offer ends with a STOP line.
 *  - 'info' (shop news: timings, holiday, delivery) and 'due' (udhaar reminder): customers whose phone
 *    was saved with consent. 'due' goes only to customers with money pending.
 */
import type { Customer } from '../types';
import { formatPaise } from './money';

export type CampaignKind = 'offer' | 'info' | 'due';

export const VARIABLES: Array<{ key: string; label: string; sample: string }> = [
  { key: 'naam', label: 'Grahak ka naam', sample: 'Ramesh ji' },
  { key: 'dukaan', label: 'Dukaan ka naam', sample: 'Sharma Kirana' },
  { key: 'baaki', label: 'Baaki rashi', sample: '₹1,250' },
  { key: 'pay_link', label: 'UPI pay link', sample: 'https://…/p/…' },
  { key: 'owner', label: 'Aapka naam', sample: 'Sharma' },
  { key: 'aaj', label: 'Aaj ki tareekh', sample: '6 Dec' },
];

export interface TemplatePreset {
  title: string;
  kind: CampaignKind;
  message: string;
}

export const TEMPLATE_PRESETS: TemplatePreset[] = [
  { title: 'Tyohar offer', kind: 'offer', message: '🪔 Namaste {naam}!\n\n*{dukaan}* ki taraf se tyohar ki shubhkamnayein. Is hafte mithai aur dry fruits par *10% chhoot*.\n\nAaj hi aayein ya isi number par order bhejein 🙏' },
  { title: 'Naya stock aaya', kind: 'offer', message: '📦 {naam}, *{dukaan}* mein naya stock aa gaya hai!\n\nTaza atta, daal, tel aur masale.\n\nOrder ke liye isi number par list bhejein 🙏' },
  { title: 'Home delivery', kind: 'offer', message: '🛵 {naam}, ab *{dukaan}* se ghar baithe saman mangaiye!\n\nIs number par apni list bhejein, ghar par delivery.' },
  { title: 'Udhaar yaad dilana', kind: 'due', message: 'Namaste {naam} 🙏\n\n*{dukaan}* mein aapka *{baaki}* baaki hai.\n\nUPI se yahan pay karein: {pay_link}\n\nDhanyavaad — {owner}' },
  { title: 'Dukaan band rahegi', kind: 'info', message: 'Namaste {naam} 🙏\n\n*{dukaan}* kal band rahegi. Parson se roz ki tarah khuli rahegi.\n\n— {owner}' },
  { title: 'Shukriya', kind: 'info', message: 'Namaste {naam} 🙏\n\n*{dukaan}* se saman lene ke liye dil se shukriya. Kuch bhi chahiye ho to isi number par likh dijiye.\n\n— {owner}' },
  { title: 'Narm yaad', kind: 'due', message: 'Namaste {naam} 🙏\n\nBas yaad dilana tha — *{dukaan}* mein *{baaki}* baaki hai. Jab suvidha ho tab de dijiye.\n\n{pay_link}' },
  { title: 'Naya samay', kind: 'info', message: 'Namaste {naam}!\n\n*{dukaan}* ab subah 7 se raat 10 baje tak khuli rahegi.\n\n— {owner}' },
];

export const STOP_LINE = '_Offers ke message band karne ke liye "STOP" likhein._';

/** Fills {variables}. Unknown names stay as written so the owner can see the typo in the preview. */
export function renderTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{([a-z_]+)\}/gi, (whole, key: string) => {
    const v = vars[key.toLowerCase()];
    return v === undefined ? whole : v;
  });
}

/** Variable names used in a template, in order of first use. */
export function templateVariables(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\{([a-z_]+)\}/gi)) {
    const k = m[1].toLowerCase();
    if (!out.includes(k)) out.push(k);
  }
  return out;
}

export interface MessageContext {
  shopName: string;
  owner: string;
  balancePaise: number;
  payLink: string;
  today?: Date;
}

export function customerVars(c: Pick<Customer, 'name'>, ctx: MessageContext): Record<string, string> {
  const d = ctx.today ?? new Date();
  return {
    naam: c.name.trim(),
    dukaan: ctx.shopName.trim(),
    baaki: formatPaise(Math.max(0, ctx.balancePaise)),
    pay_link: ctx.payLink,
    owner: ctx.owner.trim() || ctx.shopName.trim(),
    aaj: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
  };
}

/** The final text for one customer. Offers always carry the STOP line. */
export function messageFor(template: string, kind: CampaignKind, c: Pick<Customer, 'name'>, ctx: MessageContext): string {
  const body = renderTemplate(template, customerVars(c, ctx)).trim();
  return kind === 'offer' ? `${body}\n\n${STOP_LINE}` : body;
}

/** Why a customer can't get this kind of message, or null when they can. */
export function blockedReason(c: Customer, kind: CampaignKind, balancePaise: number): string | null {
  if (!c.phone || !c.consent_given_at) return 'Number sehmati se save nahi';
  if (kind === 'offer' && !c.marketing_opt_in) return 'Offers ke liye haan nahi kahi';
  if (kind === 'due' && balancePaise <= 0) return 'Kuch baaki nahi';
  return null;
}

/** 10-digit Indian mobile from any common way of writing it, else null. */
export function indianMobile(raw: string): string | null {
  const d = raw.replace(/\D/g, '');
  const ten = d.length === 10 ? d : d.length === 12 && d.startsWith('91') ? d.slice(2) : d.length === 11 && d.startsWith('0') ? d.slice(1) : '';
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}

export interface ImportedContact {
  name: string;
  phone: string;
}

/** Contacts from a .vcf file (phone "Share contacts" / Google Contacts export). One mobile per contact. */
export function parseVcf(text: string): ImportedContact[] {
  const out: ImportedContact[] = [];
  for (const card of text.split(/BEGIN:VCARD/i).slice(1)) {
    const lines = card.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
    const fn = lines.find((l) => /^FN[;:]/i.test(l));
    const n = lines.find((l) => /^N[;:]/i.test(l));
    let name = fn ? fn.slice(fn.indexOf(':') + 1).trim() : '';
    if (!name && n) name = n.slice(n.indexOf(':') + 1).split(';').filter(Boolean).reverse().join(' ').trim();
    const phone = lines
      .filter((l) => /^(item\d+\.)?TEL[;:]/i.test(l))
      .map((l) => indianMobile(l.slice(l.indexOf(':') + 1)))
      .find(Boolean);
    if (name && phone) out.push({ name: name.slice(0, 60), phone });
  }
  return dedupe(out);
}

/** Contacts from a CSV with a name column and a phone column (header optional). */
export function parseContactsCsv(text: string): ImportedContact[] {
  const rows = text.split(/\r?\n/).map((r) => r.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, ''))).filter((r) => r.some(Boolean));
  if (!rows.length) return [];
  const head = rows[0].map((h) => h.toLowerCase());
  let ni = head.findIndex((h) => /name|naam/.test(h));
  let pi = head.findIndex((h) => /phone|mobile|number|tel/.test(h));
  const hasHeader = ni >= 0 || pi >= 0;
  if (!hasHeader) {
    pi = rows[0].findIndex((c) => indianMobile(c));
    ni = rows[0].findIndex((c, i) => i !== pi && c && !indianMobile(c));
  }
  const out: ImportedContact[] = [];
  for (const r of rows.slice(hasHeader ? 1 : 0)) {
    const phone = pi >= 0 ? indianMobile(r[pi] ?? '') : null;
    const name = ni >= 0 ? (r[ni] ?? '').trim() : '';
    if (phone && name) out.push({ name: name.slice(0, 60), phone });
  }
  return dedupe(out);
}

function dedupe(list: ImportedContact[]): ImportedContact[] {
  const seen = new Set<string>();
  return list.filter((c) => (seen.has(c.phone) ? false : (seen.add(c.phone), true)));
}

/**
 * WhatsApp Cloud API templates use numbered slots ({{1}}, {{2}}...). Turns our named variables into
 * that form and gives the order, so the same message can be approved on Meta and filled per customer.
 */
export function toMetaTemplate(text: string): { body: string; order: string[] } {
  const order = templateVariables(text);
  const body = text.replace(/\{([a-z_]+)\}/gi, (_w, k: string) => `{{${order.indexOf(k.toLowerCase()) + 1}}}`);
  return { body, order };
}

export type CampaignStatus = 'draft' | 'running' | 'done' | 'empty';

/** Draft = nobody sent yet, running = some sent, done = everyone sent, empty = nobody can get it. */
export function campaignStatus(sent: number, total: number): CampaignStatus {
  if (total <= 0) return 'empty';
  if (sent <= 0) return 'draft';
  return sent >= total ? 'done' : 'running';
}

/** Report for one campaign as CSV: name, number, status. Only for the shop owner's own download. */
export function campaignReportCsv(rows: Array<{ name: string; phone: string; sent: boolean }>): string {
  const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  // A leading =, +, - or @ would run as a formula in Excel.
  const safe = (v: string) => cell(/^[=+\-@]/.test(v) ? `'${v}` : v);
  return ['Naam,Number,Status', ...rows.map((r) => [safe(r.name), r.phone, r.sent ? 'Bheja' : 'Baaki'].join(','))].join('\n');
}
