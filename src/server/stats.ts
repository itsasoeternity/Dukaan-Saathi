import { addDays, isBusiness, pendingAsOf, startOfDay, summarizeRange } from '../lib/ledger.js';
import type { ShopData, ShopStats } from './types';

/** Compute the aggregate numbers the admin may see. Pure, so it can be tested. */
export function computeShopStats(data: ShopData, now = new Date()): ShopStats {
  const to = addDays(startOfDay(now), 1);
  const from = addDays(to, -30);
  // The owner's own (Self book) expenses are private and never part of shop stats.
  const business = data.transactions.filter(isBusiness);
  const month = summarizeRange(business, from, to);
  const times = [
    ...business.map((t) => t.confirmed_at),
    ...data.reminders.map((r) => r.link_opened_at),
    ...data.scans.map((s) => s.created_at),
  ].sort();
  return {
    customers: data.customers.length,
    customers_with_phone: data.customers.filter((c) => c.phone && c.consent_given_at).length,
    transactions: business.length,
    pending_paise: pendingAsOf(business, new Date(8.64e15)),
    sales_30d_paise: month.sales_paise,
    credit_30d_paise: month.credit_given_paise,
    recovered_30d_paise: month.recovered_paise,
    voice_entries: business.filter((t) => t.source === 'voice').length,
    reminders_opened: data.reminders.length,
    shelf_scans: data.scans.length,
    products_low_or_out: data.catalog.filter((p) => p.stock_status === 'low' || p.stock_status === 'out').length,
    bills_30d: (data.bills ?? []).filter((b) => !b.cancelled && new Date(b.date).getTime() >= from.getTime()).length,
    last_activity_at: times.length ? times[times.length - 1] : null,
  };
}

const LIMITS: Record<string, number> = { customers: 5000, transactions: 100000, reminders: 20000, catalog: 2000, scans: 50, reorder: 2000 };
const OPTIONAL_LIMITS: Record<string, number> = { bills: 50000, campaigns: 500, orders: 5000 };

/** Basic shape and size checks on data uploaded by a shop. Returns an error message or null. */
export function validateShopData(d: unknown): string | null {
  if (!d || typeof d !== 'object') return 'data must be an object';
  const x = d as Record<string, unknown>;
  if (!x.profile || typeof x.profile !== 'object') return 'profile missing';
  for (const [k, max] of Object.entries(LIMITS)) {
    if (!Array.isArray(x[k])) return `${k} must be an array`;
    if ((x[k] as unknown[]).length > max) return `too many ${k}`;
  }
  if (x.self !== undefined) {
    const self = x.self as Record<string, unknown>;
    if (!self || typeof self !== 'object') return 'self must be an object';
    for (const k of ['contacts', 'bills', 'goals']) {
      if (self[k] !== undefined && (!Array.isArray(self[k]) || (self[k] as unknown[]).length > 2000)) return `bad self.${k}`;
    }
  }
  for (const [k, max] of Object.entries(OPTIONAL_LIMITS)) {
    if (x[k] === undefined) continue;
    if (!Array.isArray(x[k])) return `${k} must be an array`;
    if ((x[k] as unknown[]).length > max) return `too many ${k}`;
  }
  for (const t of x.transactions as Array<Record<string, unknown>>) {
    if (!Number.isInteger(t.amount_paise) || (t.amount_paise as number) <= 0) return 'amount_paise must be a positive integer';
    if (!['credit', 'payment', 'sale', 'expense', 'income'].includes(t.type as string)) return 'bad transaction type';
  }
  return null;
}
