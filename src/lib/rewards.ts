/**
 * "Jaldi chukao, inaam pao": customers who pay their udhaar back within N days earn a small reward
 * (a % of what they paid on time), which they can use against a later udhaar.
 * Worked out from the khata itself (payments settle the oldest udhaar first), so nothing extra is stored
 * except the reward entries the owner makes when the customer uses their points.
 */
import type { Transaction } from '../types';

export interface RewardSettings {
  on: boolean;
  /** Reward in percent of the amount paid on time (1–5). */
  pct: number;
  /** Paid within this many days of the udhaar = on time. */
  days: number;
}

export const DEFAULT_REWARDS: RewardSettings = { on: false, pct: 2, days: 7 };
const DAY = 86_400_000;

export interface RewardState {
  earned_paise: number;
  used_paise: number;
  /** Available to use now. */
  points_paise: number;
}

export function rewardState(txs: Transaction[], s: RewardSettings | undefined): RewardState {
  if (!s?.on || !(s.pct > 0)) return { earned_paise: 0, used_paise: 0, points_paise: 0 };
  const sorted = txs.filter((t) => t.type === 'credit' || t.type === 'payment').sort((a, b) => a.confirmed_at.localeCompare(b.confirmed_at));
  const open: Array<{ at: number; left: number }> = [];
  let earned = 0;
  let used = 0;
  for (const t of sorted) {
    const at = new Date(t.confirmed_at).getTime();
    if (t.type === 'credit') {
      open.push({ at, left: t.amount_paise });
      continue;
    }
    if (t.reward) used += t.amount_paise;
    let pay = t.amount_paise;
    while (pay > 0 && open.length) {
      const use = Math.min(pay, open[0].left);
      if (!t.reward && at - open[0].at <= s.days * DAY) earned += (use * s.pct) / 100;
      open[0].left -= use;
      pay -= use;
      if (open[0].left === 0) open.shift();
    }
  }
  const e = Math.floor(earned / 100) * 100; // whole rupees
  return { earned_paise: e, used_paise: used, points_paise: Math.max(0, e - used) };
}
