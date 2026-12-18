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
export interface ToolsData {
  emis: EmiPlan[];
  savings: SavingsScheme[];
  galla: GallaClose[];
}

export const EMPTY_TOOLS: ToolsData = {
  emis: [],
  savings: [],
  galla: [],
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
