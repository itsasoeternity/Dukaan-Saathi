/**
 * "Raat ki report": the day's numbers and, more importantly, what to do tomorrow.
 * Pure function over the shop's data, used by the app (Home card, share on WhatsApp) and by the server
 * (9 pm WhatsApp message). Days are counted in Indian time whatever the server's clock zone is.
 */
import type { Customer, Language, Product, Transaction } from '../types';
import { computeBalances, isBusiness } from './ledger.js';
import { oldestUnpaidDays } from './bharosa.js';
import { DEFAULT_MIN_QTY, isCounted } from './stockIntel.js';
import { expiryTime } from './businessKpi.js';

const DAY = 86_400_000;
const IST_OFFSET = 330 * 60_000;

/** Midnight (India time) of the day containing `now`, as a Date. */
export function istDayStart(now = new Date()): Date {
  const ist = new Date(now.getTime() + IST_OFFSET);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - IST_OFFSET);
}

const rs = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
const pick = (lang: Language, h: string, e: string, hi: string) => (lang === 'english' ? e : lang === 'hindi' ? hi : h);

export interface ReportInput {
  shopName: string;
  customers: Pick<Customer, 'id' | 'name'>[];
  transactions: Transaction[];
  catalog: Product[];
}

export interface DailyReport {
  sales_paise: number;
  credit_paise: number;
  recovered_paise: number;
  expenses_paise: number;
  pending_paise: number;
  entries: number;
  /** Customers to ask tomorrow, oldest due first. */
  collect: Array<{ id: string; name: string; balance_paise: number; days: number }>;
  /** Counted items at or below their alert level, emptiest first. */
  lowStock: Array<{ id: string; name: string; qty: number; unit: string }>;
  expiring: Array<{ id: string; name: string; days: number }>;
  /** Short lines of what happened today. */
  lines: string[];
  /** What to do tomorrow. */
  actions: string[];
  /** Full message with WhatsApp formatting (*bold*, new lines). */
  text: string;
  /** Same in one line (WhatsApp template parameters cannot have new lines). */
  oneLine: string;
}

export function buildDailyReport(input: ReportInput, lang: Language = 'hinglish', now = new Date()): DailyReport {
  const from = istDayStart(now).getTime();
  const to = from + DAY;
  let sales = 0;
  let credit = 0;
  let recovered = 0;
  let expenses = 0;
  let entries = 0;
  for (const t of input.transactions) {
    if (!isBusiness(t)) continue;
    const at = new Date(t.confirmed_at).getTime();
    if (at < from || at >= to) continue;
    entries++;
    if (t.type === 'sale') sales += t.amount_paise;
    else if (t.type === 'credit') credit += t.amount_paise;
    else if (t.type === 'payment') recovered += t.amount_paise;
    else if (t.type === 'expense') expenses += t.amount_paise;
  }

  const balances = computeBalances(input.transactions);
  let pending = 0;
  const byCustomer = new Map<string, Transaction[]>();
  for (const t of input.transactions) {
    if (!t.customer_id || !isBusiness(t)) continue;
    const list = byCustomer.get(t.customer_id) ?? [];
    list.push(t);
    byCustomer.set(t.customer_id, list);
  }
  const collect: DailyReport['collect'] = [];
  for (const c of input.customers) {
    const b = balances.get(c.id)?.balance ?? 0;
    if (b <= 0) continue;
    pending += b;
    const days = oldestUnpaidDays(byCustomer.get(c.id) ?? [], now) ?? 0;
    collect.push({ id: c.id, name: c.name, balance_paise: b, days });
  }
  collect.sort((a, b) => b.days - a.days || b.balance_paise - a.balance_paise);

  const lowStock = input.catalog
    .filter((p) => isCounted(p) && p.qty <= (p.min_qty ?? DEFAULT_MIN_QTY))
    .map((p) => ({ id: p.id, name: p.name, qty: p.qty as number, unit: p.unit }))
    .sort((a, b) => a.qty - b.qty);

  const expiring = input.catalog
    .filter((p) => p.expiry_date && (!isCounted(p) || p.qty > 0))
    .map((p) => ({ p, t: expiryTime(p.expiry_date!) }))
    .filter((x): x is { p: Product; t: number } => x.t !== null && x.t - now.getTime() <= 30 * DAY)
    .map(({ p, t }) => ({ id: p.id, name: p.name, days: Math.floor((t - now.getTime()) / DAY) }))
    .sort((a, b) => a.days - b.days);

  const L = (h: string, e: string, hi: string) => pick(lang, h, e, hi);
  const lines: string[] = [];
  if (!entries) lines.push(L('Aaj koi entry nahi hui.', 'No entries today.', 'आज कोई एंट्री नहीं हुई।'));
  else {
    lines.push(L(`Aaj ${rs(sales)} ki bikri hui.`, `Sales today: ${rs(sales)}.`, `आज ${rs(sales)} की बिक्री हुई।`));
    if (credit) lines.push(L(`${rs(credit)} udhaar diya.`, `Credit given: ${rs(credit)}.`, `${rs(credit)} उधार दिया।`));
    if (recovered) lines.push(L(`${rs(recovered)} vasooli hui.`, `Collected: ${rs(recovered)}.`, `${rs(recovered)} वसूली हुई।`));
    if (expenses) lines.push(L(`${rs(expenses)} kharcha hua.`, `Expenses: ${rs(expenses)}.`, `${rs(expenses)} ख़र्च हुआ।`));
  }
  if (pending) lines.push(L(`Kul baaki udhaar: ${rs(pending)}.`, `Total credit outstanding: ${rs(pending)}.`, `कुल बाकी उधार: ${rs(pending)}।`));
  const old = collect.filter((c) => c.days >= 15).slice(0, 2);
  for (const c of old) lines.push(L(`${c.name} ka ${rs(c.balance_paise)} ${c.days} din se baaki hai.`, `${c.name} owes ${rs(c.balance_paise)} for ${c.days} days.`, `${c.name} का ${rs(c.balance_paise)} ${c.days} दिन से बाकी है।`));
  for (const s of lowStock.slice(0, 2)) {
    lines.push(
      s.qty <= 0
        ? L(`${s.name} khatam ho gaya.`, `${s.name} is out of stock.`, `${s.name} ख़त्म हो गया।`)
        : L(`${s.name} sirf ${s.qty} ${s.unit} bacha.`, `Only ${s.qty} ${s.unit} of ${s.name} left.`, `${s.name} सिर्फ़ ${s.qty} ${s.unit} बचा।`),
    );
  }

  const actions: string[] = [];
  const ask = (old.length ? old : collect.slice(0, 1)).map((c) => c.name);
  if (ask.length) actions.push(L(`Kal ${ask.join(' aur ')} se paisa maangiye.`, `Tomorrow, ask ${ask.join(' and ')} for payment.`, `कल ${ask.join(' और ')} से पैसा माँगिए।`));
  const order = lowStock.slice(0, 3).map((s) => s.name);
  if (order.length) actions.push(L(`${order.join(', ')} mangwa lijiye.`, `Reorder ${order.join(', ')}.`, `${order.join(', ')} मँगवा लीजिए।`));
  const exp = expiring[0];
  if (exp)
    actions.push(
      exp.days < 0
        ? L(`${exp.name} expire ho chuka hai, shelf se hata dein.`, `${exp.name} has expired; take it off the shelf.`, `${exp.name} एक्सपायर हो चुका है, शेल्फ़ से हटा दें।`)
        : L(`${exp.name} ${exp.days} din mein expire hoga, discount par nikaal dein.`, `${exp.name} expires in ${exp.days} days; sell it at a discount.`, `${exp.name} ${exp.days} दिन में एक्सपायर होगा, डिस्काउंट पर निकाल दें।`),
    );
  if (!actions.length) actions.push(L('Sab theek hai. Kal bhi aise hi entry karte rahiye!', 'All good. Keep recording entries tomorrow!', 'सब ठीक है। कल भी ऐसे ही एंट्री करते रहिए!'));

  const title = L(`📒 ${input.shopName} — aaj ki report`, `📒 ${input.shopName} — today's report`, `📒 ${input.shopName} — आज की रिपोर्ट`);
  const todo = L('Kal ke liye', 'For tomorrow', 'कल के लिए');
  const text = `*${title}*\n\n${lines.join('\n')}\n\n*${todo}:*\n${actions.map((a) => `👉 ${a}`).join('\n')}`;
  const oneLine = `${lines.join(' ')} ${todo}: ${actions.join(' ')}`.replace(/\s+/g, ' ').trim().slice(0, 1000);

  return { sales_paise: sales, credit_paise: credit, recovered_paise: recovered, expenses_paise: expenses, pending_paise: pending, entries, collect, lowStock, expiring, lines, actions, text, oneLine };
}
