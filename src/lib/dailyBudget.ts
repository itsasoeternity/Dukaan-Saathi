/**
 * Roz ka budget (personal): the month's spending money split into days.
 * Money left today is added to tomorrow's budget; spending more today makes tomorrow's smaller.
 *
 *   spendable  = monthly income - fixed bills (rent, EMI, recharge...) - what you want to save
 *   allowance(d) = spendable * d / days in month       (rounded; cumulative, so no paise get lost)
 *   (set up mid-month: counted from that day, with that share of the month's money)
 *   today's budget = allowance(today) - everything spent before today this month
 *
 * Only day-to-day spending counts: personal expenses that did not come from a recurring bill
 * (bill payments carry bill_id and are already inside "fixed bills").
 */
import type { RecurringBill, Transaction } from '../types';

export interface DailyBudgetSettings {
  /** monthly income (salary etc.), paise */
  income_paise: number;
  /** what the person wants to keep aside every month, paise */
  save_paise: number;
  set_at: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Fixed bills per month (quarterly / yearly spread over months; one-time bills left out). */
export function fixedMonthly(bills: RecurringBill[]): number {
  return Math.round(
    bills
      .filter((b) => b.active)
      .reduce((a, b) => a + (b.frequency === 'monthly' ? b.amount_paise : b.frequency === 'quarterly' ? b.amount_paise / 3 : b.frequency === 'yearly' ? b.amount_paise / 12 : 0), 0),
  );
}

export function spendable(s: DailyBudgetSettings, bills: RecurringBill[]): number {
  return Math.max(0, s.income_paise - fixedMonthly(bills) - Math.max(0, s.save_paise));
}

/** Day-to-day spending: personal expenses that are not recurring-bill payments. */
export const isDailySpend = (t: Transaction) => t.book === 'self' && t.type === 'expense' && !t.bill_id;

export interface DayResult {
  day: string;
  budget_paise: number;
  spent_paise: number;
  /** budget - spent: + saved, - overspent */
  saved_paise: number;
}

export interface DailyBudgetView {
  month: string;
  days_in_month: number;
  day_of_month: number;
  spendable_paise: number;
  /** a normal day's share (spendable / days) */
  base_paise: number;
  budget_today_paise: number;
  spent_today_paise: number;
  left_today_paise: number;
  /** how much of the budget is left after each of today's expenses, oldest first */
  today_items: Array<{ id: string; note: string; category: string; amount_paise: number; time: string; left_after_paise: number }>;
  yesterday: DayResult | null;
  spent_month_paise: number;
  left_month_paise: number;
  days_left: number;
  /** days in a row (ending yesterday) spent within the day's budget */
  streak: number;
}

export function dailyBudgetView(s: DailyBudgetSettings, bills: RecurringBill[], transactions: Transaction[], now = new Date()): DailyBudgetView {
  const y = now.getFullYear();
  const m = now.getMonth();
  const days = new Date(y, m + 1, 0).getDate();
  const dom = now.getDate();
  const month = `${y}-${pad(m + 1)}`;
  // Set up during this month: count from that day, with that part of the month's money.
  const setAt = s.set_at ? new Date(s.set_at) : null;
  const start = setAt && setAt.getFullYear() === y && setAt.getMonth() === m && setAt.getDate() <= dom ? setAt.getDate() : 1;
  const period = days - start + 1;
  const total = Math.round((spendable(s, bills) * period) / days);
  const allowance = (d: number) => Math.round((total * (d - start + 1)) / period);

  const perDay = new Array<number>(days + 1).fill(0);
  const todayTx: Transaction[] = [];
  for (const t of transactions) {
    if (!isDailySpend(t)) continue;
    const d = new Date(t.confirmed_at);
    if (d.getFullYear() !== y || d.getMonth() !== m || d.getDate() > dom || d.getDate() < start) continue;
    perDay[d.getDate()] += t.amount_paise;
    if (d.getDate() === dom) todayTx.push(t);
  }
  const spentBefore = (d: number) => perDay.slice(start, d).reduce((a, b) => a + b, 0);
  const budgetOn = (d: number) => allowance(d) - spentBefore(d);

  const budgetToday = budgetOn(dom);
  const spentToday = perDay[dom];
  let left = budgetToday;
  const items = todayTx
    .sort((a, b) => a.confirmed_at.localeCompare(b.confirmed_at))
    .map((t) => {
      left -= t.amount_paise;
      return { id: t.id, note: t.note, category: t.category || 'Other', amount_paise: t.amount_paise, time: t.confirmed_at, left_after_paise: left };
    });

  let yesterday: DayResult | null = null;
  if (dom > start) {
    const b = budgetOn(dom - 1);
    yesterday = { day: `${month}-${pad(dom - 1)}`, budget_paise: b, spent_paise: perDay[dom - 1], saved_paise: b - perDay[dom - 1] };
  }

  let streak = 0;
  for (let d = dom - 1; d >= start; d--) {
    if (perDay[d] <= budgetOn(d)) streak++;
    else break;
  }

  const spentMonth = spentBefore(dom + 1);
  return {
    month,
    days_in_month: days,
    day_of_month: dom,
    spendable_paise: total,
    base_paise: Math.round(total / period),
    budget_today_paise: budgetToday,
    spent_today_paise: spentToday,
    left_today_paise: budgetToday - spentToday,
    today_items: items,
    yesterday,
    spent_month_paise: spentMonth,
    left_month_paise: total - spentMonth,
    days_left: days - dom + 1,
    streak,
  };
}

/** Income the person most likely gets in a month: this month's income entries, else last month's. */
export function guessMonthlyIncome(transactions: Transaction[], now = new Date()): number {
  const sumFor = (yy: number, mm: number) =>
    transactions
      .filter((t) => t.book === 'self' && t.type === 'income')
      .filter((t) => {
        const d = new Date(t.confirmed_at);
        return d.getFullYear() === yy && d.getMonth() === mm;
      })
      .reduce((a, t) => a + t.amount_paise, 0);
  const cur = sumFor(now.getFullYear(), now.getMonth());
  if (cur > 0) return cur;
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return sumFor(prev.getFullYear(), prev.getMonth());
}

/* ---------------------------- subscription finder ---------------------------- */

export interface SubscriptionHint {
  title: string;
  amount_paise: number;
  category: string;
  months: number;
  /** next expected date (a month after the last payment), YYYY-MM-DD */
  next_due: string;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9ऀ-ॿ]+/g, ' ').trim();

/**
 * Payments that come back every month for about the same amount (Netflix, Spotify, gym, recharge...)
 * and are not yet saved as a recurring bill.
 */
export function findSubscriptions(transactions: Transaction[], bills: RecurringBill[], now = new Date()): SubscriptionHint[] {
  const from = new Date(now.getFullYear(), now.getMonth() - 4, 1).getTime();
  const known = new Set(bills.filter((b) => b.active).map((b) => norm(b.title)));
  const groups = new Map<string, Transaction[]>();
  for (const t of transactions) {
    if (!isDailySpend(t) || new Date(t.confirmed_at).getTime() < from) continue;
    const k = norm(t.note);
    if (!k || k.length < 3) continue;
    const g = groups.get(k) ?? [];
    g.push(t);
    groups.set(k, g);
  }
  const out: SubscriptionHint[] = [];
  for (const [k, list] of groups) {
    if (known.has(k)) continue;
    const months = new Set(list.map((t) => t.confirmed_at.slice(0, 7)));
    if (months.size < 2) continue;
    const amounts = list.map((t) => t.amount_paise);
    const lo = Math.min(...amounts);
    const hi = Math.max(...amounts);
    if (hi > lo * 1.15) continue;
    // About one payment per month, not a daily habit like chai.
    if (list.length > months.size + 1) continue;
    const last = list.reduce((a, b) => (a.confirmed_at > b.confirmed_at ? a : b));
    const d = new Date(last.confirmed_at);
    out.push({
      title: last.note,
      amount_paise: last.amount_paise,
      category: last.category || 'Other',
      months: months.size,
      next_due: localDay(new Date(d.getFullYear(), d.getMonth() + 1, Math.min(d.getDate(), 28))),
    });
  }
  return out.sort((a, b) => b.amount_paise - a.amount_paise);
}
