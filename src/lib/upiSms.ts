/**
 * Reads bank / UPI SMS that the person pastes or shares into the app and turns them into expense or
 * income entries. Runs on the phone only; the SMS text is never sent anywhere.
 *
 * Handles the common Indian formats, e.g.
 *   "Rs.450.00 debited from A/c XX1234 on 12-12-26 to VPA swiggy@icici. UPI Ref No 634512345678"
 *   "Sent Rs.200.00 From HDFC Bank A/C *1234 To STARBUCKS On 12/12/26 Ref 634512345678"
 *   "INR 300.00 debited from A/c no. XX1234 on 12-Dec-26. Info: UPI/P2M/634512345678/UBER INDIA"
 *   "Rs 50,000.00 credited to A/c XX1234 on 01-12-26 by NEFT - ACME PVT LTD SALARY"
 */

export interface SmsTxn {
  kind: 'debit' | 'credit';
  amount_paise: number;
  merchant: string;
  /** UPI / bank reference, used to skip SMS that were already added */
  ref: string | null;
  /** YYYY-MM-DD when the SMS has a date */
  date: string | null;
  /** best-guess category (personal categories) */
  category: string;
  /** a key that is the same for the same SMS pasted twice */
  key: string;
  raw: string;
}

const SKIP = /\b(otp|one time password|requested|request money|collect request|will be debited|is due|due on|due date|autopay mandate|e-mandate|declined|failed|reversed?)\b/i;
const DEBIT = /\b(debited|debit|sent|paid|spent|withdrawn|transferred|purchase|dr\.?)\b/i;
const CREDIT = /\b(credited|credit|received|deposited|cr\.?)\b/i;
const AMOUNT = /(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/gi;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function amountOf(s: string): number | null {
  for (const m of s.matchAll(AMOUNT)) {
    const before = s.slice(Math.max(0, (m.index ?? 0) - 14), m.index).toLowerCase();
    if (/(bal|balance|limit|avl|available)/.test(before)) continue;
    const v = Number(m[1].replace(/,/g, ''));
    if (Number.isFinite(v) && v > 0) return Math.round(v * 100);
  }
  return null;
}

function dateOf(s: string): string | null {
  const m = s.match(/\b(\d{1,2})[-/. ]([A-Za-z]{3}|\d{1,2})[-/. ,]+(\d{2,4})\b/);
  if (!m) return null;
  const d = Number(m[1]);
  const mon = /\d/.test(m[2]) ? Number(m[2]) : MONTHS.indexOf(m[2].toLowerCase()) + 1;
  let y = Number(m[3]);
  if (y < 100) y += 2000;
  if (!d || d > 31 || !mon || mon > 12 || y < 2000 || y > 2100) return null;
  return `${y}-${String(mon).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function refOf(s: string): string | null {
  const m = s.match(/(?:ref(?:erence)?|rrn|txn|utr|upi)[\s.:#a-z]*?(\d{9,16})/i) ?? s.match(/\b(\d{12})\b/);
  return m ? m[1] : null;
}

export function tidy(name: string): string {
  let n = name.trim();
  if (n.includes('@')) n = n.split('@')[0];
  n = n.replace(/^(?:neft|imps|rtgs|upi)\b[\s-]*(?:cr\b[\s-]*)?/i, '');
  n = n.replace(/[._-]+/g, ' ').replace(/\d{4,}/g, '').replace(/\s+/g, ' ').trim();
  if (!n) return '';
  if (n.length > 28) n = n.slice(0, 28).trim();
  return n
    .split(' ')
    .map((w) => (w.length <= 3 && w === w.toUpperCase() ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ');
}

function merchantOf(s: string, kind: SmsTxn['kind']): string {
  const info = s.match(/(?:info|upi)[:\s]*(?:upi\/)?(?:p2[mpa]|dr|cr)?\/?\d{6,}\/([^/\n.]+)/i);
  if (info) return tidy(info[1]);
  const stop = String.raw`(?=\s+(?:on|ref\w*|upi|via|from|using|avl|bal|a\/?c|thru|through|is|has|for)\b|[.(,;\n]|$)`;
  const words = kind === 'debit' ? String.raw`(?:trf to|transfer to|paid to|to vpa|to|at|towards)` : String.raw`(?:from vpa|from|by)`;
  const re = new RegExp(String.raw`\b${words}\s+(?:vpa\s+|a\/?c\s+)?([A-Za-z0-9@&'._\- ]{2,40}?)${stop}`, 'i');
  const m = s.match(re);
  if (m) {
    const n = tidy(m[1]);
    // "to your A/c", "from HDFC Bank A/C" are the person's own account, not the other party
    if (n && !/^(your|you|a c|ac|hdfc bank|sbi|icici bank|axis bank|kotak|bank)$/i.test(n)) return n;
  }
  const neft = s.match(/(?:neft|imps|rtgs)[\s-]*(?:cr)?[\s-]*(?:[a-z0-9]+[\s-]+)?([A-Za-z][A-Za-z &.]{2,30})/i);
  if (neft) return tidy(neft[1]);
  return '';
}

const CATS: Array<[RegExp, string]> = [
  [/netflix|spotify|hotstar|prime ?video|youtube|sony ?liv|zee5|jiocinema|apple|google ?play|audible|gaana|wynk/i, 'Subscription'],
  [/swiggy|zomato|starbucks|cafe|coffee|chai|tea|restaurant|dhaba|domino|pizza|mcdonald|kfc|burger|bakery|food|eats|haldiram|biryani|juice/i, 'Khana-peena'],
  [/blinkit|zepto|instamart|big ?basket|dmart|grocer|kirana|mart|jiomart|amazon|flipkart|meesho|store|supermarket/i, 'Ghar ka saman'],
  [/uber|ola|rapido|irctc|redbus|petrol|fuel|hpcl|bpcl|iocl|indian ?oil|shell|metro|fastag|makemytrip|goibibo|indigo|air ?india|parking|cab|auto/i, 'Petrol/Travel'],
  [/jio|airtel|vodafone|\bvi\b|bsnl|recharge|broadband|fiber|fibernet|act /i, 'Phone/Internet'],
  [/electric|bescom|msedcl|tata ?power|adani|torrent|indane|bharat ?gas|hp ?gas|gas|water|jal/i, 'Bijli/Gas/Paani'],
  [/pharma|medical|chemist|apollo|1mg|netmeds|hospital|clinic|doctor|lab|diagnos/i, 'Dawai/Doctor'],
  [/myntra|ajio|zara|h ?& ?m|trends|max fashion|pantaloons|lifestyle|westside|nykaa/i, 'Kapde'],
  [/school|college|tuition|coaching|fees|byju|unacademy|book/i, 'Bachche/Padhai'],
  [/emi|loan|bajaj ?fin|lic|insurance|policy/i, 'EMI/Loan'],
];

export function guessCategory(merchant: string, raw = ''): string {
  const s = `${merchant} ${raw}`;
  for (const [re, cat] of CATS) if (re.test(s)) return cat;
  return 'Other';
}

/** One SMS -> entry, or null when it is not a completed money movement. */
export function parseOneSms(raw: string): SmsTxn | null {
  const s = raw.replace(/\s+/g, ' ').trim();
  if (!s || SKIP.test(s)) return null;
  const amount = amountOf(s);
  if (!amount) return null;
  const d = s.search(DEBIT);
  const c = s.search(CREDIT);
  if (d < 0 && c < 0) return null;
  const kind: SmsTxn['kind'] = d >= 0 && (c < 0 || d < c) ? 'debit' : 'credit';
  const merchant = merchantOf(s, kind);
  const date = dateOf(s);
  const ref = refOf(s);
  const category = kind === 'credit' ? (/salary|sal\b|payroll/i.test(s) ? 'Salary' : 'Other') : guessCategory(merchant, s);
  return { kind, amount_paise: amount, merchant, ref, date, category, key: ref ? `ref:${ref}` : `${date ?? ''}|${kind}|${amount}|${merchant.toLowerCase()}`, raw: s };
}

/** Any amount of pasted text: one SMS per blank-line block, or per line when each line is its own SMS. */
export function parseBankSms(text: string): SmsTxn[] {
  const blocks = text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const pieces: string[] = [];
  for (const b of blocks) {
    const lines = b.split('\n').map((l) => l.trim()).filter(Boolean);
    const each = lines.length > 1 && lines.filter((l) => amountOf(l) && (DEBIT.test(l) || CREDIT.test(l))).length >= 2;
    if (each) pieces.push(...lines);
    else pieces.push(b);
  }
  const seen = new Set<string>();
  const out: SmsTxn[] = [];
  for (const p of pieces) {
    const t = parseOneSms(p);
    if (!t || seen.has(t.key)) continue;
    seen.add(t.key);
    out.push(t);
  }
  return out;
}

const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, '');
/** A debit to a merchant that is saved as a recurring bill (Netflix, Jio...) pays that bill. */
export function billFor(bills: Array<{ id: string; title: string; active: boolean }>, merchant: string): string | null {
  const m = norm(merchant);
  if (m.length < 4) return null;
  const b = bills.find((x) => x.active && norm(x.title).length >= 4 && (norm(x.title).includes(m) || m.includes(norm(x.title))));
  return b ? b.id : null;
}
