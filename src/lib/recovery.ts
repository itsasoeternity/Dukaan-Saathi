/**
 * "Saathi ne ₹X wapas dilaya": money that came back after the app nudged a customer.
 *
 * A payment counts as recovered by Saathi when the same customer was sent a reminder in the
 * 7 days before it. Each reminder can be credited at most with the amount it asked for, so one
 * reminder for ₹500 never claims a ₹5,000 payment. Reward (discount) payments are not money in.
 *
 * Also measures how often voice / typed entries were saved without the owner fixing anything
 * on the "Sahi hai?" card, so the accuracy figure comes from real use, not a lab test.
 */

export const RECOVERY_WINDOW_DAYS = 7;

export interface RecoveryTx {
  customer_id: string | null;
  type: string;
  amount_paise: number;
  confirmed_at: string;
  book?: string;
  reward?: boolean;
  source?: string;
  parse_fixed?: string[];
}

export interface RecoveryReminder {
  customer_id: string;
  amount_paise: number;
  link_opened_at: string;
}

export interface RecoveryStats {
  /** All payments received in the period (money in), reward discounts excluded. */
  recovered_paise: number;
  /** Part of that which came within 7 days of a reminder. */
  via_reminder_paise: number;
  /** Customers who paid after a reminder. */
  via_reminder_customers: number;
  reminders_sent: number;
  /** Discounts given to early payers in the period. */
  rewards_paise: number;
}

const DAY = 86_400_000;
const ms = (iso: string) => new Date(iso).getTime();

export function recoveryStats(txs: RecoveryTx[], reminders: RecoveryReminder[], from: Date, to: Date): RecoveryStats {
  const f = from.getTime();
  const t = to.getTime();
  const inRange = (x: number) => x >= f && x < t;
  const business = txs.filter((x) => x.book !== 'self');
  const payments = business
    .filter((x) => x.type === 'payment' && x.customer_id && inRange(ms(x.confirmed_at)))
    .sort((a, b) => ms(a.confirmed_at) - ms(b.confirmed_at));

  // Reminders per customer, oldest first, with how much of each is still "unclaimed".
  const byCustomer = new Map<string, { at: number; left: number }[]>();
  for (const r of [...reminders].sort((a, b) => ms(a.link_opened_at) - ms(b.link_opened_at))) {
    if (!r.customer_id) continue;
    const list = byCustomer.get(r.customer_id) ?? [];
    list.push({ at: ms(r.link_opened_at), left: Math.max(0, r.amount_paise) });
    byCustomer.set(r.customer_id, list);
  }

  let recovered = 0;
  let via = 0;
  let rewards = 0;
  const payers = new Set<string>();
  for (const p of payments) {
    if (p.reward) {
      rewards += p.amount_paise;
      continue;
    }
    recovered += p.amount_paise;
    const at = ms(p.confirmed_at);
    let need = p.amount_paise;
    // Newest reminder in the window first.
    const open = (byCustomer.get(p.customer_id!) ?? []).filter((r) => r.at <= at && at - r.at <= RECOVERY_WINDOW_DAYS * DAY && r.left > 0).reverse();
    for (const r of open) {
      if (need <= 0) break;
      const take = Math.min(need, r.left);
      r.left -= take;
      need -= take;
      via += take;
      payers.add(p.customer_id!);
    }
  }

  return {
    recovered_paise: recovered,
    via_reminder_paise: via,
    via_reminder_customers: payers.size,
    reminders_sent: reminders.filter((r) => inRange(ms(r.link_opened_at))).length,
    rewards_paise: rewards,
  };
}

export interface AccuracyStats {
  voice: { ok: number; total: number };
  text: { ok: number; total: number };
}

/** Entries saved from the "Sahi hai?" card: how many needed no fix. Only entries measured since tracking began. */
export function parseAccuracy(txs: RecoveryTx[], from?: Date): AccuracyStats {
  const out: AccuracyStats = { voice: { ok: 0, total: 0 }, text: { ok: 0, total: 0 } };
  for (const x of txs) {
    if (!Array.isArray(x.parse_fixed)) continue;
    if (from && ms(x.confirmed_at) < from.getTime()) continue;
    const k = x.source === 'voice' ? 'voice' : x.source === 'text' ? 'text' : null;
    if (!k) continue;
    out[k].total += 1;
    if (x.parse_fixed.length === 0) out[k].ok += 1;
  }
  return out;
}

export const pct = (ok: number, total: number) => (total ? Math.round((ok / total) * 100) : null);
