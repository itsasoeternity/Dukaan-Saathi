/**
 * Bharosa score (0-100): how reliably a customer pays back udhaar.
 * Looks at three things a shopkeeper would: how much of the udhaar came back, how old the oldest unpaid
 * udhaar is (first-in-first-out), and whether they paid anything recently.
 */
import type { Transaction } from '../types';

export type BharosaBadge = 'Bharosemand' | 'Theek' | 'Naya' | 'Dhyaan do';

export interface BharosaResult {
  score: number;
  badge: BharosaBadge;
  color: string;
  /** Percent of all udhaar ever given that has been paid back (0-100). */
  repaymentRatio: number;
  /** Days since the oldest still-unpaid udhaar, null when nothing is pending. */
  oldestDueDays: number | null;
  /** Days since the last payment, null when never paid. */
  lastPaymentDays: number | null;
  /** One short reason line for the shopkeeper (Hinglish; use bharosaText for other languages). */
  reason: string;
  /** Which reason applies, so the line can be shown in any language. */
  kind: 'clear' | 'none' | 'fresh' | 'paid' | 'mixed';
}

/** Badge and reason in the chosen language. */
export function bharosaText(r: Pick<BharosaResult, 'badge' | 'kind' | 'repaymentRatio' | 'oldestDueDays'>, lang: 'hinglish' | 'english' | 'hindi') {
  const L = (h: string, e: string, hi: string) => (lang === 'english' ? e : lang === 'hindi' ? hi : h);
  const badge = {
    Bharosemand: L('Bharosemand', 'Reliable', 'भरोसेमंद'),
    Theek: L('Theek', 'Okay', 'ठीक'),
    Naya: L('Naya', 'New', 'नया'),
    'Dhyaan do': L('Dhyaan do', 'Watch', 'ध्यान दें'),
  }[r.badge];
  const d = r.oldestDueDays ?? 0;
  const reason = {
    clear: L('Kabhi udhaar baaki nahi', 'Never had dues', 'कभी उधार बाकी नहीं'),
    none: L('Abhi koi hisaab nahi', 'No records yet', 'अभी कोई हिसाब नहीं'),
    fresh: L(`Pehla udhaar ${d} din purana — abhi parakhna jaldi hai`, `First credit is ${d} days old — too early to judge`, `पहला उधार ${d} दिन पुराना — अभी परखना जल्दी है`),
    paid: L('Sab chuka diya', 'All paid up', 'सब चुका दिया'),
    mixed: L(`${r.repaymentRatio}% chukaya • sabse purana baaki ${d} din`, `${r.repaymentRatio}% repaid • oldest due ${d} days`, `${r.repaymentRatio}% चुकाया • सबसे पुराना बाकी ${d} दिन`),
  }[r.kind];
  return { badge, reason };
}

/** Score at or above this counts as a good payer; below it the customer needs attention. */
export const GOOD_SCORE = 60;

const DAY = 86_400_000;

const COLORS: Record<BharosaBadge, string> = {
  Bharosemand: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  Theek: 'text-amber-700 bg-amber-50 border-amber-200',
  Naya: 'text-sky-700 bg-sky-50 border-sky-200',
  'Dhyaan do': 'text-rose-700 bg-rose-50 border-rose-200',
};

/** Age in days of the oldest udhaar not yet covered by payments (payments settle the oldest udhaar first). */
export function oldestUnpaidDays(txs: Transaction[], now = new Date()): number | null {
  const sorted = [...txs].sort((a, b) => a.confirmed_at.localeCompare(b.confirmed_at));
  const open: Array<{ at: string; left: number }> = [];
  let advance = 0;
  for (const t of sorted) {
    if (t.type === 'credit') {
      let left = t.amount_paise;
      const use = Math.min(advance, left);
      advance -= use;
      left -= use;
      if (left > 0) open.push({ at: t.confirmed_at, left });
    } else if (t.type === 'payment') {
      let pay = t.amount_paise;
      while (pay > 0 && open.length) {
        const use = Math.min(pay, open[0].left);
        open[0].left -= use;
        pay -= use;
        if (open[0].left === 0) open.shift();
      }
      advance += pay;
    }
  }
  if (!open.length) return null;
  return Math.max(0, Math.floor((now.getTime() - new Date(open[0].at).getTime()) / DAY));
}

export function bharosaScore(transactions: Transaction[], now = new Date()): BharosaResult {
  const txs = transactions.filter((t) => (t.type === 'credit' || t.type === 'payment') && (t.book ?? 'business') === 'business');
  const credit = txs.filter((t) => t.type === 'credit').reduce((s, t) => s + t.amount_paise, 0);
  const paid = txs.filter((t) => t.type === 'payment').reduce((s, t) => s + t.amount_paise, 0);
  const payments = txs.filter((t) => t.type === 'payment').map((t) => t.confirmed_at).sort();
  const lastPaymentDays = payments.length
    ? Math.max(0, Math.floor((now.getTime() - new Date(payments[payments.length - 1]).getTime()) / DAY))
    : null;
  const oldestDueDays = oldestUnpaidDays(txs, now);
  const ratio = credit > 0 ? Math.min(1, paid / credit) : 1;
  const repaymentRatio = Math.round(ratio * 100);

  const make = (score: number, badge: BharosaBadge, reason: string, kind: BharosaResult['kind']): BharosaResult => ({
    kind,
    score: Math.max(5, Math.min(99, Math.round(score))),
    badge,
    color: COLORS[badge],
    repaymentRatio,
    oldestDueDays,
    lastPaymentDays,
    reason,
  });

  if (credit === 0) return make(txs.length ? 95 : 70, txs.length ? 'Bharosemand' : 'Naya', txs.length ? 'Kabhi udhaar baaki nahi' : 'Abhi koi hisaab nahi', txs.length ? 'clear' : 'none');

  // First udhaar still fresh and no repayment history yet: too early to judge.
  if (!payments.length && oldestDueDays !== null && oldestDueDays <= 7) {
    return make(GOOD_SCORE, 'Naya', `Pehla udhaar ${oldestDueDays} din purana — abhi parakhna jaldi hai`, 'fresh');
  }

  let score = 25 + ratio * 40;
  if (oldestDueDays === null) score += 30;
  else if (oldestDueDays <= 7) score += 24;
  else if (oldestDueDays <= 15) score += 16;
  else if (oldestDueDays <= 30) score += 8;
  else if (oldestDueDays <= 60) score -= 2;
  else score -= 12;
  if (lastPaymentDays !== null && lastPaymentDays <= 30) score += 5;
  if (payments.length >= 3) score += 4;

  const s = Math.max(5, Math.min(99, Math.round(score)));
  const reason =
    oldestDueDays === null
      ? 'Sab chuka diya'
      : `${repaymentRatio}% chukaya • sabse purana baaki ${oldestDueDays} din`;
  const kind = oldestDueDays === null ? 'paid' : 'mixed';
  if (s >= 80) return make(s, 'Bharosemand', reason, kind);
  if (s >= GOOD_SCORE) return make(s, 'Theek', reason, kind);
  return make(s, 'Dhyaan do', reason, kind);
}

export interface ScoredCustomer {
  id: string;
  score: number;
  balance: number;
  badge?: string;
}

/**
 * Splits customers for the Insights screen: good payers (score >= 60, best first; new customers not judged yet are left out) and customers who need
 * attention (score below 60 and money pending, lowest score first; a bigger balance comes first on a tie).
 */
export function splitPayers<T extends ScoredCustomer>(list: T[]): { top: T[]; slow: T[] } {
  const top = list.filter((c) => c.score >= GOOD_SCORE && c.badge !== 'Naya').sort((a, b) => b.score - a.score || a.balance - b.balance);
  const slow = list
    .filter((c) => c.score < GOOD_SCORE && c.balance > 0)
    .sort((a, b) => a.score - b.score || b.balance - a.balance);
  return { top, slow };
}
