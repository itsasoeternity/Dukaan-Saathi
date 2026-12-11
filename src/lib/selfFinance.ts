/**
 * Self (personal) money maths. Only transactions with book === 'self' are used here, and nothing here
 * ever feeds the shop's numbers. Amounts are integer paise.
 *
 * Lena-dena sign convention (per personal contact):
 *   credit  = "maine diya" (I gave / paid back to them)    -> balance goes up
 *   payment = "maine liya" (I received back / borrowed)     -> balance goes down
 *   balance > 0: they owe me (lena hai); balance < 0: I owe them (dena hai)
 */
import type { Language, RecurringBill, SavingsGoal, Transaction } from '../types';
import { categoryLabel } from './categoryLabels';
import { localeOf, pick } from './i18n';

export const isSelf = (t: { book?: string }) => t.book === 'self';

export function monthKeyOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number);
  return monthKeyOf(new Date(y, m - 1 + delta, 1));
}

export function monthLabel(key: string, lang: Language = 'hinglish'): string {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(localeOf(lang), { month: 'long', year: 'numeric' });
}

export interface SelfMonth {
  month: string;
  expense_paise: number;
  income_paise: number;
  savings_paise: number; // income - expense (can be negative)
  by_category: Array<{ category: string; paise: number }>;
  count: number;
}

export function selfMonthSummary(transactions: Transaction[], month: string): SelfMonth {
  let expense = 0;
  let income = 0;
  let count = 0;
  const cats = new Map<string, number>();
  for (const t of transactions) {
    if (!isSelf(t) || monthKeyOf(new Date(t.confirmed_at)) !== month) continue;
    if (t.type === 'expense') {
      expense += t.amount_paise;
      cats.set(t.category || 'Other', (cats.get(t.category || 'Other') ?? 0) + t.amount_paise);
      count++;
    } else if (t.type === 'income') {
      income += t.amount_paise;
      count++;
    }
  }
  return {
    month,
    expense_paise: expense,
    income_paise: income,
    savings_paise: income - expense,
    by_category: [...cats.entries()].map(([category, paise]) => ({ category, paise })).sort((a, b) => b.paise - a.paise),
    count,
  };
}

/** Last n months (oldest first) for the trend chart. */
export function selfTrend(transactions: Transaction[], months: number, now = new Date()) {
  const current = monthKeyOf(now);
  return Array.from({ length: months }, (_, i) => {
    const key = shiftMonth(current, i - (months - 1));
    const s = selfMonthSummary(transactions, key);
    const [y, m] = key.split('-').map(Number);
    return { month: key, label: new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short' }), expense: s.expense_paise, income: s.income_paise };
  });
}

/** Lena-dena balance per personal contact (see sign convention above). */
export function contactBalances(transactions: Transaction[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of transactions) {
    if (!isSelf(t) || !t.customer_id || (t.type !== 'credit' && t.type !== 'payment')) continue;
    m.set(t.customer_id, (m.get(t.customer_id) ?? 0) + (t.type === 'credit' ? t.amount_paise : -t.amount_paise));
  }
  return m;
}

export function lenaDenaTotals(balances: Map<string, number>) {
  let lena = 0;
  let dena = 0;
  balances.forEach((b) => {
    if (b > 0) lena += b;
    else dena += -b;
  });
  return { lena_paise: lena, dena_paise: dena };
}

/* --------------------------------- bills --------------------------------- */

function parseDay(d: string): Date {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day);
}

function fmtDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Next due date after paying. Keeps the day of month; clamps 31st to the month's last day. */
export function advanceDue(due: string, frequency: RecurringBill['frequency']): string {
  if (frequency === 'once') return due;
  const months = frequency === 'monthly' ? 1 : frequency === 'quarterly' ? 3 : 12;
  const d = parseDay(due);
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d.getDate(), lastDay));
  return fmtDay(target);
}

export type BillState = 'overdue' | 'today' | 'soon' | 'later' | 'done';

export function billState(bill: RecurringBill, today = new Date()): { state: BillState; days: number } {
  if (!bill.active) return { state: 'done', days: 0 };
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.round((parseDay(bill.next_due).getTime() - t.getTime()) / 86_400_000);
  if (days < 0) return { state: 'overdue', days };
  if (days === 0) return { state: 'today', days };
  if (days <= 7) return { state: 'soon', days };
  return { state: 'later', days };
}

/** Bills that need attention now (overdue, today, or within 7 days). */
export function dueBills(bills: RecurringBill[], today = new Date()) {
  return bills
    .map((b) => ({ bill: b, ...billState(b, today) }))
    .filter((x) => x.state === 'overdue' || x.state === 'today' || x.state === 'soon')
    .sort((a, b) => a.days - b.days);
}

/* -------------------------------- budgets -------------------------------- */

export function budgetRows(budgets: Record<string, number>, month: SelfMonth) {
  const spent = new Map(month.by_category.map((c) => [c.category, c.paise]));
  return Object.entries(budgets)
    .filter(([, limit]) => limit > 0)
    .map(([category, limit]) => {
      const used = spent.get(category) ?? 0;
      const pct = Math.round((used * 100) / limit);
      return { category, limit_paise: limit, spent_paise: used, left_paise: limit - used, pct, state: pct >= 100 ? 'over' : pct >= 80 ? 'near' : 'ok' } as const;
    })
    .sort((a, b) => b.pct - a.pct);
}

export function goalProgress(goal: SavingsGoal, today = new Date()) {
  const pct = goal.target_paise > 0 ? Math.min(100, Math.round((goal.saved_paise * 100) / goal.target_paise)) : 0;
  let perMonth: number | null = null;
  if (goal.deadline && goal.saved_paise < goal.target_paise) {
    const end = parseDay(goal.deadline);
    const months = Math.max(1, (end.getFullYear() - today.getFullYear()) * 12 + end.getMonth() - today.getMonth());
    perMonth = Math.ceil((goal.target_paise - goal.saved_paise) / months / 100) * 100;
  }
  return { pct, left_paise: Math.max(0, goal.target_paise - goal.saved_paise), per_month_paise: perMonth };
}

/* -------------------------------- insights ------------------------------- */

const rs = (p: number) => `₹${Math.round(p / 100).toLocaleString('en-IN')}`;

/** Plain-language tips from the owner's own data. No AI needed. */
export function selfInsights(transactions: Transaction[], budgets: Record<string, number>, bills: RecurringBill[], now = new Date(), lang: Language = 'hinglish'): string[] {
  const L = (h: string, e: string, hi: string) => pick(lang, h, e, hi);
  const C = (c: string) => categoryLabel(c, lang);
  const tips: string[] = [];
  const cur = selfMonthSummary(transactions, monthKeyOf(now));
  const prev = selfMonthSummary(transactions, shiftMonth(monthKeyOf(now), -1));
  const dayOfMonth = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();

  for (const r of budgetRows(budgets, cur)) {
    if (r.state === 'over')
      tips.push(
        L(
          `${r.category} ka budget ${rs(r.limit_paise)} paar ho gaya (${rs(r.spent_paise)} kharcha).`,
          `${C(r.category)} budget of ${rs(r.limit_paise)} crossed (${rs(r.spent_paise)} spent).`,
          `${C(r.category)} का बजट ${rs(r.limit_paise)} पार हो गया (${rs(r.spent_paise)} ख़र्चा)।`,
        ),
      );
    else if (r.state === 'near')
      tips.push(
        L(
          `${r.category} ka ${r.pct}% budget ${dayOfMonth} din mein khatam — dhyaan rakhein.`,
          `${r.pct}% of the ${C(r.category)} budget used in ${dayOfMonth} days — go slow.`,
          `${C(r.category)} का ${r.pct}% बजट ${dayOfMonth} दिन में ख़त्म — ध्यान रखें।`,
        ),
      );
  }
  for (const c of cur.by_category.slice(0, 3)) {
    const before = prev.by_category.find((p) => p.category === c.category)?.paise ?? 0;
    if (before > 0 && c.paise > before * 1.3 && c.paise - before >= 50000) {
      const up = Math.round(((c.paise - before) * 100) / before);
      tips.push(
        L(
          `${c.category} par is mahine ${rs(c.paise)}, pichle poore mahine se ${up}% zyada.`,
          `${rs(c.paise)} on ${C(c.category)} this month, ${up}% more than all of last month.`,
          `${C(c.category)} पर इस महीने ${rs(c.paise)}, पिछले पूरे महीने से ${up}% ज़्यादा।`,
        ),
      );
    }
  }
  if (cur.expense_paise > 0 && dayOfMonth >= 5) {
    const projected = Math.round((cur.expense_paise / dayOfMonth) * daysInMonth);
    if (cur.income_paise > 0 && projected > cur.income_paise) {
      tips.push(
        L(
          `Isi raftaar se mahine ka kharcha ~${rs(projected)} hoga, jo aamdani ${rs(cur.income_paise)} se zyada hai.`,
          `At this pace the month's spending will be ~${rs(projected)}, more than your income of ${rs(cur.income_paise)}.`,
          `इसी रफ़्तार से महीने का ख़र्चा ~${rs(projected)} होगा, जो आमदनी ${rs(cur.income_paise)} से ज़्यादा है।`,
        ),
      );
    }
  }
  const due = dueBills(bills, now);
  const overdue = due.filter((d) => d.state === 'overdue');
  if (overdue.length) {
    const names = overdue.map((d) => d.bill.title).join(', ');
    tips.push(L(`${overdue.length} bill ki date nikal gayi: ${names}.`, `${overdue.length} bill(s) past due: ${names}.`, `${overdue.length} बिल की तारीख़ निकल गई: ${names}।`));
  }
  if (cur.income_paise > 0 && cur.savings_paise > 0) {
    const pct = Math.round((cur.savings_paise * 100) / cur.income_paise);
    tips.push(
      L(
        `Is mahine ab tak ${rs(cur.savings_paise)} bache (${pct}% aamdani ka).`,
        `Saved ${rs(cur.savings_paise)} so far this month (${pct}% of income).`,
        `इस महीने अब तक ${rs(cur.savings_paise)} बचे (आमदनी का ${pct}%)।`,
      ),
    );
  }
  return tips.slice(0, 5);
}
