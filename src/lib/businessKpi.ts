/**
 * Dashboard numbers that depend on the kind of business. Everything comes from the shop's own entries,
 * bills and items; nothing is estimated or made up. When data is missing (no cost prices, no expiry dates)
 * the result says so (null / coverage) and the dashboard shows a hint instead of a number.
 */
import type { Bill, Product, Transaction } from '../types';
import { isBusiness } from './ledger.js';

export interface Range {
  from: Date;
  to: Date; // exclusive
}

const inRange = (iso: string, r: Range) => {
  const t = new Date(iso).getTime();
  return t >= r.from.getTime() && t < r.to.getTime();
};

const liveBills = (bills: Bill[], r: Range) => bills.filter((b) => !b.cancelled && inRange(b.date, r));

/** Bills plus counter-sale entries that did not come from a bill (each is one order / visit / job). */
export function orderStats(bills: Bill[], transactions: Transaction[], r: Range) {
  const list = liveBills(bills, r);
  const counter = transactions.filter((t) => t.type === 'sale' && !t.bill_id && isBusiness(t) && inRange(t.confirmed_at, r));
  const count = list.length + counter.length;
  const value = list.reduce((a, b) => a + b.total_paise, 0) + counter.reduce((a, t) => a + t.amount_paise, 0);
  return { count, value_paise: value, avg_paise: count ? Math.round(value / count) : 0 };
}

/** Best seller by quantity on bills in the range. */
export function topItem(bills: Bill[], r: Range): { name: string; qty: number; unit: string } | null {
  const by = new Map<string, { name: string; qty: number; unit: string }>();
  for (const b of liveBills(bills, r)) {
    for (const it of b.items) {
      const key = (it.product_id || it.name).toLowerCase().trim();
      if (!key) continue;
      const cur = by.get(key) ?? { name: it.name, qty: 0, unit: it.unit };
      cur.qty += it.qty;
      by.set(key, cur);
    }
  }
  let best: { name: string; qty: number; unit: string } | null = null;
  for (const v of by.values()) if (!best || v.qty > best.qty) best = v;
  return best;
}

/**
 * Distinct customers served in the range. Bills to walk-in customers each count as one visit, so the
 * number is a lower bound for walk-ins. `repeat` = khata customers with 2 or more visits.
 */
export function clientStats(bills: Bill[], transactions: Transaction[], r: Range) {
  const visits = new Map<string, Set<string>>(); // customer -> distinct days
  let walkIns = 0;
  const add = (id: string, iso: string) => {
    const s = visits.get(id) ?? new Set<string>();
    s.add(iso.slice(0, 10));
    visits.set(id, s);
  };
  for (const b of liveBills(bills, r)) {
    if (b.customer_id) add(b.customer_id, b.date);
    else walkIns++;
  }
  for (const t of transactions) {
    if (!t.customer_id || t.bill_id || !isBusiness(t) || t.type === 'payment' || !inRange(t.confirmed_at, r)) continue;
    add(t.customer_id, t.confirmed_at);
  }
  const known = visits.size;
  const repeat = [...visits.values()].filter((d) => d.size >= 2).length;
  return { clients: known + walkIns, known, repeat, repeat_pct: known ? Math.round((repeat * 100) / known) : null };
}

/** Net price per unit without GST (bills can be typed GST-inclusive). */
const netRate = (b: Bill, rate: number, gst: number) => (b.prices_include_gst && gst ? rate / (1 + gst / 100) : rate);

/**
 * Gross margin on billed items whose cost price is known. `coverage` is the share of billed value that
 * had a cost price, so the owner knows how complete the number is.
 */
export function grossProfit(bills: Bill[], catalog: Product[], r: Range) {
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const byName = new Map(catalog.map((p) => [p.name.toLowerCase(), p]));
  let profit = 0;
  let covered = 0;
  let total = 0;
  for (const b of liveBills(bills, r)) {
    for (const it of b.items) {
      const p = (it.product_id && byId.get(it.product_id)) || byName.get(it.name.toLowerCase());
      const net = netRate(b, it.rate_paise, it.gst_rate) * it.qty;
      total += net;
      if (p?.cost_paise) {
        const costNet = netRate(b, p.cost_paise, p.gst_rate ?? 0) * it.qty;
        profit += net - costNet;
        covered += net;
      }
    }
  }
  return {
    profit_paise: covered ? Math.round(profit) : null,
    margin_pct: covered ? Math.round((profit * 100) / covered) : null,
    coverage_pct: total ? Math.round((covered * 100) / total) : 0,
  };
}

/** Items in the catalog not billed in the last `days` days (only items older than that window). */
export function deadStock(bills: Bill[], catalog: Product[], now = new Date(), days = 60) {
  const since = new Date(now.getTime() - days * 86_400_000);
  const sold = new Set<string>();
  for (const b of bills) {
    if (b.cancelled || new Date(b.date) < since) continue;
    for (const it of b.items) {
      if (it.product_id) sold.add(it.product_id);
      sold.add(`n:${it.name.toLowerCase()}`);
    }
  }
  const anyBills = bills.some((b) => !b.cancelled);
  if (!anyBills) return { count: 0, items: [] as Product[], ready: false };
  const items = catalog.filter((p) => !sold.has(p.id) && !sold.has(`n:${p.name.toLowerCase()}`));
  return { count: items.length, items, ready: true };
}

/** Expired items and items expiring within `days` (only items with an expiry date). */
export function expiryStats(catalog: Product[], now = new Date(), days = 60) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const limit = today + days * 86_400_000;
  const withDate = catalog.filter((p) => p.expiry_date);
  const expired: Product[] = [];
  const soon: Product[] = [];
  for (const p of withDate) {
    const t = expiryTime(p.expiry_date!);
    if (t === null) continue;
    if (t < today) expired.push(p);
    else if (t <= limit) soon.push(p);
  }
  const byDate = (a: Product, b: Product) => (expiryTime(a.expiry_date!) ?? 0) - (expiryTime(b.expiry_date!) ?? 0);
  return { expired: expired.sort(byDate), soon: soon.sort(byDate), tracked: withDate.length };
}

/** "2027-03" (month, as printed on strips: valid till the end of that month) or "2027-03-15". */
export function expiryTime(v: string): number | null {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(v.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  if (mo < 0 || mo > 11) return null;
  // Month-only dates are good until the last day of the month.
  const d = m[3] ? new Date(y, mo, Number(m[3])) : new Date(y, mo + 1, 0);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

/** Customers who came before but not in the last `days` days (win-back list for salons and similar). */
export function lapsedClients(bills: Bill[], transactions: Transaction[], now = new Date(), days = 45) {
  const last = new Map<string, number>();
  const see = (id: string | null, iso: string) => {
    if (!id) return;
    const t = new Date(iso).getTime();
    if (t > (last.get(id) ?? 0)) last.set(id, t);
  };
  for (const b of bills) if (!b.cancelled) see(b.customer_id, b.date);
  for (const t of transactions) if (isBusiness(t) && t.type !== 'payment') see(t.customer_id, t.confirmed_at);
  const cutoff = now.getTime() - days * 86_400_000;
  return [...last.entries()].filter(([, t]) => t < cutoff).map(([id]) => id);
}

/**
 * Days sales outstanding: how many days of credit sales are still unpaid. Total due divided by the average
 * credit given per day over the last `days` days. Lower is better (money comes back faster).
 */
export function daysToCollect(totalDue_paise: number, transactions: Transaction[], now = new Date(), days = 90): number | null {
  const since = now.getTime() - days * 86_400_000;
  let credit = 0;
  for (const t of transactions) {
    if (t.type !== 'credit' || !isBusiness(t)) continue;
    const at = new Date(t.confirmed_at).getTime();
    if (at >= since && at <= now.getTime()) credit += t.amount_paise;
  }
  if (credit <= 0 || totalDue_paise <= 0) return totalDue_paise <= 0 ? 0 : null;
  return Math.round(totalDue_paise / (credit / days));
}
