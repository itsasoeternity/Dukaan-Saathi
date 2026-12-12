/**
 * Saathi Tools: small modules that sit next to the khata. All data lives in one `tools` object that syncs with
 * the rest of the shop's data. Amounts are integer paise; dates are 'YYYY-MM-DD' (local day) unless noted.
 * Everything here is pure (no React, no storage) so it can be tested.
 */

/* --------------------------------- types --------------------------------- */

export interface Money {
  date: string;
  paise: number;
  note?: string;
}

/** Udhaar kisht: a big due split into equal instalments. */
export interface EmiPlan {
  id: string;
  customer_id: string | null;
  customer_name: string;
  phone?: string;
  total_paise: number;
  kisht_paise: number;
  /** days between instalments (7 = weekly, 30 = monthly) */
  every_days: number;
  start: string;
  paid: Money[];
  closed?: boolean;
  created_at: string;
}

/** Tyohaar bachat yojana: customers deposit a fixed amount every week/month and buy goods at maturity. */
export interface SavingsMember {
  id: string;
  name: string;
  phone?: string;
  deposits: Money[];
  /** goods taken at maturity (closes the member) */
  redeemed_at?: string;
}
export interface SavingsScheme {
  id: string;
  name: string;
  kisht_paise: number;
  every: 'week' | 'month';
  start: string;
  maturity: string;
  /** shop's bonus on the total, in percent (e.g. 1 kisht free ≈ 8% on 12 months) */
  bonus_pct: number;
  members: SavingsMember[];
  created_at: string;
}

/** Galla milao: one day's cash close. */
export interface GallaClose {
  id: string;
  date: string;
  opening_paise: number;
  cash_bills_paise: number;
  cash_collections_paise: number;
  cash_expenses_paise: number;
  /** taken home / deposited in bank / given to supplier from the galla */
  taken_out_paise: number;
  actual_paise: number;
  note: string;
  created_at: string;
}

/** Scheme & claim tracker: money a company or distributor owes the shop. */
export type ClaimKind = 'scheme' | 'display' | 'credit_note' | 'damage' | 'expiry' | 'other';
export interface Claim {
  id: string;
  party: string;
  kind: ClaimKind;
  detail: string;
  amount_paise: number;
  date: string;
  /** remind from this date */
  due?: string;
  status: 'pending' | 'received' | 'rejected';
  received_paise?: number;
  received_at?: string;
  created_at: string;
}

/** Bottles, crates, cylinders, dabbe given out with a deposit. */
export interface DepositEntry {
  id: string;
  customer_name: string;
  phone?: string;
  item: string;
  /** + given to customer, - returned by customer */
  qty: number;
  /** deposit taken (+) or refunded (-) with this entry */
  deposit_paise: number;
  date: string;
  created_at: string;
}

/** Chhutta khata: small change the shop owes a customer (+) or the customer owes the shop (-). */
export interface ChhuttaEntry {
  id: string;
  customer_name: string;
  paise: number;
  note: string;
  date: string;
  settled?: boolean;
  created_at: string;
}

/** Rozana delivery (milk, newspaper, tiffin, water). */
export interface Subscription {
  id: string;
  customer_name: string;
  phone?: string;
  item: string;
  unit: string;
  qty: number;
  rate_paise: number;
  start: string;
  /** day -> quantity for that day (0 = skipped) */
  changes: Record<string, number>;
  /** day of week skipped every week, 0 = Sunday */
  off_days: number[];
  paid: Money[];
  stopped_at?: string;
  created_at: string;
}

/** Repair job card. */
export type JobStatus = 'received' | 'working' | 'ready' | 'delivered';
export interface RepairJob {
  id: string;
  number: number;
  customer_name: string;
  phone?: string;
  item: string;
  problem: string;
  estimate_paise: number;
  advance_paise: number;
  promised: string;
  status: JobStatus;
  final_paise?: number;
  delivered_at?: string;
  created_at: string;
}

/** Staff: attendance, advances and the month's salary. */
export type Presence = 'P' | 'A' | 'H';
export interface Staff {
  id: string;
  name: string;
  phone?: string;
  monthly_salary_paise: number;
  /** day -> P (present) / A (absent) / H (half day) */
  attendance: Record<string, Presence>;
  advances: Money[];
  /** month 'YYYY-MM' -> paid */
  salary_paid: Record<string, number>;
  active: boolean;
  created_at: string;
}

/** A note about a customer (typed or spoken). */
export interface CustomerNote {
  id: string;
  customer_id: string | null;
  customer_name: string;
  text: string;
  created_at: string;
}

export interface ToolsData {
  emis: EmiPlan[];
  savings: SavingsScheme[];
  galla: GallaClose[];
  claims: Claim[];
  deposits: DepositEntry[];
  chhutta: ChhuttaEntry[];
  subs: Subscription[];
  jobs: RepairJob[];
  staff: Staff[];
  notes: CustomerNote[];
}

export const EMPTY_TOOLS: ToolsData = {
  emis: [],
  savings: [],
  galla: [],
  claims: [],
  deposits: [],
  chhutta: [],
  subs: [],
  jobs: [],
  staff: [],
  notes: [],
};

/** Fill missing lists (older saved data, or a new module added later). */
export function normalizeTools(t: Partial<ToolsData> | null | undefined): ToolsData {
  const out = { ...EMPTY_TOOLS };
  if (!t || typeof t !== 'object') return out;
  for (const k of Object.keys(EMPTY_TOOLS) as Array<keyof ToolsData>) {
    if (Array.isArray(t[k])) (out as Record<string, unknown>)[k] = t[k];
  }
  return out;
}

/* --------------------------------- dates --------------------------------- */

const DAY = 86_400_000;

export function dayKey(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export function parseDay(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(s: string, n: number): string {
  const d = parseDay(s);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / DAY);
}

export function daysInMonth(ym: string): number {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

const sum = (xs: Money[]) => xs.reduce((s, x) => s + x.paise, 0);

/* ---------------------------------- EMI ---------------------------------- */

export interface EmiStatus {
  paid_paise: number;
  left_paise: number;
  kishts_total: number;
  kishts_paid: number;
  /** amount that should have been paid by today */
  due_till_today_paise: number;
  /** behind schedule by this much (0 = on time) */
  overdue_paise: number;
  next_due: string | null;
  next_amount_paise: number;
  done: boolean;
}

/** Due dates of every instalment. The last one is smaller when the total does not divide evenly. */
export function emiSchedule(p: Pick<EmiPlan, 'total_paise' | 'kisht_paise' | 'every_days' | 'start'>): Array<{ n: number; due: string; paise: number }> {
  const out: Array<{ n: number; due: string; paise: number }> = [];
  if (p.kisht_paise <= 0 || p.total_paise <= 0) return out;
  let left = p.total_paise;
  let n = 1;
  while (left > 0 && n <= 520) {
    const paise = Math.min(p.kisht_paise, left);
    out.push({ n, due: addDays(p.start, (n - 1) * Math.max(1, p.every_days)), paise });
    left -= paise;
    n += 1;
  }
  return out;
}

export function emiStatus(p: EmiPlan, today = dayKey()): EmiStatus {
  const sched = emiSchedule(p);
  const paid = Math.min(sum(p.paid), p.total_paise);
  const dueTill = sched.filter((s) => s.due <= today).reduce((s, x) => s + x.paise, 0);
  let acc = 0;
  let kishtsPaid = 0;
  let next: { due: string; paise: number } | null = null;
  for (const s of sched) {
    if (acc + s.paise <= paid) {
      acc += s.paise;
      kishtsPaid += 1;
    } else {
      next = { due: s.due, paise: acc + s.paise - paid };
      break;
    }
  }
  const done = paid >= p.total_paise || Boolean(p.closed);
  return {
    paid_paise: paid,
    left_paise: Math.max(0, p.total_paise - paid),
    kishts_total: sched.length,
    kishts_paid: kishtsPaid,
    due_till_today_paise: dueTill,
    overdue_paise: done ? 0 : Math.max(0, dueTill - paid),
    next_due: done ? null : next?.due ?? null,
    next_amount_paise: done ? 0 : next?.paise ?? 0,
    done,
  };
}

/* -------------------------------- savings -------------------------------- */

/** How many instalments a member should have paid by `today`. */
export function savingsKishtsDue(s: Pick<SavingsScheme, 'start' | 'every' | 'maturity'>, today = dayKey()): number {
  const end = today < s.maturity ? today : s.maturity;
  if (end < s.start) return 0;
  if (s.every === 'week') return Math.floor(daysBetween(s.start, end) / 7) + 1;
  const a = parseDay(s.start);
  const b = parseDay(end);
  let months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) months -= 1;
  return Math.max(0, months) + 1;
}

/** Total instalments in the whole scheme. */
export function savingsKishtsTotal(s: Pick<SavingsScheme, 'start' | 'every' | 'maturity'>): number {
  return savingsKishtsDue(s, s.maturity);
}

export interface MemberStatus {
  deposited_paise: number;
  expected_paise: number;
  behind_paise: number;
  /** deposits plus the shop's bonus, what the member can take at maturity */
  payout_paise: number;
}

export function memberStatus(s: SavingsScheme, m: SavingsMember, today = dayKey()): MemberStatus {
  const deposited = sum(m.deposits);
  const expected = savingsKishtsDue(s, today) * s.kisht_paise;
  return {
    deposited_paise: deposited,
    expected_paise: expected,
    behind_paise: Math.max(0, expected - deposited),
    payout_paise: deposited + Math.round((deposited * Math.max(0, s.bonus_pct)) / 100),
  };
}

export function schemeTotals(s: SavingsScheme, today = dayKey()) {
  let deposited = 0;
  let payout = 0;
  let behind = 0;
  let behindCount = 0;
  for (const m of s.members) {
    const st = memberStatus(s, m, today);
    deposited += st.deposited_paise;
    if (!m.redeemed_at) payout += st.payout_paise;
    if (!m.redeemed_at && st.behind_paise > 0) {
      behind += st.behind_paise;
      behindCount += 1;
    }
  }
  return { members: s.members.length, deposited_paise: deposited, payout_paise: payout, behind_paise: behind, behind_count: behindCount, matured: today >= s.maturity };
}

/* --------------------------------- galla --------------------------------- */

export function gallaExpected(g: Pick<GallaClose, 'opening_paise' | 'cash_bills_paise' | 'cash_collections_paise' | 'cash_expenses_paise' | 'taken_out_paise'>): number {
  return g.opening_paise + g.cash_bills_paise + g.cash_collections_paise - g.cash_expenses_paise - g.taken_out_paise;
}

/** actual - expected: + extra cash in the galla, - cash missing. */
export function gallaDiff(g: GallaClose): number {
  return g.actual_paise - gallaExpected(g);
}

/* --------------------------------- claims -------------------------------- */

export function claimTotals(claims: Claim[], today = dayKey()) {
  const pending = claims.filter((c) => c.status === 'pending');
  const byParty = new Map<string, number>();
  for (const c of pending) byParty.set(c.party, (byParty.get(c.party) ?? 0) + c.amount_paise);
  return {
    pending_paise: pending.reduce((s, c) => s + c.amount_paise, 0),
    pending_count: pending.length,
    overdue_count: pending.filter((c) => c.due && c.due <= today).length,
    received_paise: claims.filter((c) => c.status === 'received').reduce((s, c) => s + (c.received_paise ?? c.amount_paise), 0),
    by_party: [...byParty.entries()].map(([party, paise]) => ({ party, paise })).sort((a, b) => b.paise - a.paise),
  };
}

/* -------------------------------- deposits ------------------------------- */

export interface DepositBalance {
  customer_name: string;
  item: string;
  qty_out: number;
  deposit_held_paise: number;
  last_date: string;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Per customer and item: how many are still out and how much deposit the shop holds. */
export function depositBalances(entries: DepositEntry[]): DepositBalance[] {
  const map = new Map<string, DepositBalance>();
  for (const e of entries) {
    const key = `${norm(e.customer_name)}|${norm(e.item)}`;
    const b = map.get(key) ?? { customer_name: e.customer_name.trim(), item: e.item.trim(), qty_out: 0, deposit_held_paise: 0, last_date: e.date };
    b.qty_out += e.qty;
    b.deposit_held_paise += e.deposit_paise;
    if (e.date > b.last_date) b.last_date = e.date;
    map.set(key, b);
  }
  return [...map.values()].filter((b) => b.qty_out !== 0 || b.deposit_held_paise !== 0).sort((a, b) => b.qty_out - a.qty_out);
}

/** Item -> total still out with customers. */
export function itemsOut(entries: DepositEntry[]): Array<{ item: string; qty: number }> {
  const map = new Map<string, { item: string; qty: number }>();
  for (const e of entries) {
    const k = norm(e.item);
    const x = map.get(k) ?? { item: e.item.trim(), qty: 0 };
    x.qty += e.qty;
    map.set(k, x);
  }
  return [...map.values()].filter((x) => x.qty !== 0).sort((a, b) => b.qty - a.qty);
}

/* -------------------------------- chhutta -------------------------------- */

/** Customer -> open balance (+ shop owes customer, - customer owes shop). */
export function chhuttaBalances(entries: ChhuttaEntry[]): Array<{ customer_name: string; paise: number }> {
  const map = new Map<string, { customer_name: string; paise: number }>();
  for (const e of entries) {
    if (e.settled) continue;
    const k = norm(e.customer_name);
    const x = map.get(k) ?? { customer_name: e.customer_name.trim(), paise: 0 };
    x.paise += e.paise;
    map.set(k, x);
  }
  return [...map.values()].filter((x) => x.paise !== 0).sort((a, b) => Math.abs(b.paise) - Math.abs(a.paise));
}

/* ------------------------------ subscriptions ----------------------------- */

/** Quantity delivered on one day (0 before start, after stop, on weekly off days, or when skipped). */
export function subQtyOn(s: Subscription, day: string): number {
  if (day < s.start) return 0;
  if (s.stopped_at && day >= s.stopped_at) return 0;
  if (day in s.changes) return Math.max(0, s.changes[day]);
  if (s.off_days.includes(parseDay(day).getDay())) return 0;
  return s.qty;
}

export interface SubMonth {
  month: string;
  days: Array<{ day: string; qty: number }>;
  qty: number;
  amount_paise: number;
}

/** One month's delivery and bill. `upTo` limits it to days that have happened (default: today). */
export function subMonth(s: Subscription, month: string, upTo = dayKey()): SubMonth {
  const n = daysInMonth(month);
  const days: Array<{ day: string; qty: number }> = [];
  let qty = 0;
  for (let i = 1; i <= n; i++) {
    const day = `${month}-${String(i).padStart(2, '0')}`;
    const q = day <= upTo ? subQtyOn(s, day) : 0;
    days.push({ day, qty: q });
    qty += q;
  }
  return { month, days, qty, amount_paise: Math.round(qty * s.rate_paise) };
}

/** Everything billed from the start up to today, minus payments. */
export function subBalance(s: Subscription, today = dayKey()): number {
  let total = 0;
  let d = s.start;
  let guard = 0;
  while (d <= today && guard < 3700) {
    total += subQtyOn(s, d) * s.rate_paise;
    d = addDays(d, 1);
    guard += 1;
  }
  return Math.round(total) - sum(s.paid);
}

/* ------------------------------- repair jobs ------------------------------ */

export function nextJobNumber(jobs: RepairJob[]): number {
  return jobs.reduce((m, j) => Math.max(m, j.number), 0) + 1;
}

export function jobBalance(j: RepairJob): number {
  return Math.max(0, (j.final_paise ?? j.estimate_paise) - j.advance_paise);
}

/* ---------------------------------- staff --------------------------------- */

export interface SalarySlip {
  month: string;
  present: number;
  half: number;
  absent: number;
  /** days counted for pay (present + half/2) */
  paid_days: number;
  per_day_paise: number;
  earned_paise: number;
  advances_paise: number;
  payable_paise: number;
  paid_paise: number;
}

/**
 * Month's salary. Per day = monthly salary / days in month. Days with no mark count as present
 * (most shops only mark the absences), up to today.
 */
export function salarySlip(s: Staff, month: string, today = dayKey()): SalarySlip {
  const n = daysInMonth(month);
  let present = 0;
  let half = 0;
  let absent = 0;
  const joined = s.created_at.slice(0, 10);
  for (let i = 1; i <= n; i++) {
    const day = `${month}-${String(i).padStart(2, '0')}`;
    if (day > today || day < joined) continue;
    const mark = s.attendance[day];
    if (mark === 'A') absent += 1;
    else if (mark === 'H') half += 1;
    else present += 1;
  }
  const perDay = Math.round(s.monthly_salary_paise / n);
  const paidDays = present + half / 2;
  const earned = Math.round((s.monthly_salary_paise * paidDays) / n);
  const advances = s.advances.filter((a) => a.date.startsWith(month)).reduce((t, a) => t + a.paise, 0);
  return {
    month,
    present,
    half,
    absent,
    paid_days: paidDays,
    per_day_paise: perDay,
    earned_paise: earned,
    advances_paise: advances,
    payable_paise: earned - advances,
    paid_paise: s.salary_paid[month] ?? 0,
  };
}
