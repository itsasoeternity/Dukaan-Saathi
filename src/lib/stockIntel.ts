/**
 * Stock intelligence: counts on hand, how fast each item sells (from the shop's own bills), how many days
 * of stock are left, what to reorder and how much, the money locked in stock, and expiry returns.
 *
 * Counting is optional per item: `qty` undefined means the owner only marks Khatam / Kam / OK (or uses the
 * shelf photo). Once an item has a count, bills reduce it automatically and the status follows the count.
 */
import type { BillItem, Bill, Product, StockStatus, Transaction } from '../types';
import { expiryTime } from './businessKpi.js';

const DAY = 86_400_000;
const nameKey = (s: string) => `n:${s.toLowerCase().trim()}`;

/** Alert level used when the owner has not set one. */
export const DEFAULT_MIN_QTY = 5;

export function isCounted(p: Product): p is Product & { qty: number } {
  return typeof p.qty === 'number' && Number.isFinite(p.qty);
}

export function statusFromQty(qty: number, min = DEFAULT_MIN_QTY): StockStatus {
  if (qty <= 0) return 'out';
  if (qty <= min) return 'low';
  return 'ok';
}

/** Apply a count to a product and keep its status in line with it. */
export function withQty(p: Product, qty: number, at = new Date().toISOString()): Product {
  const q = Math.max(0, Math.round(qty * 1000) / 1000);
  return { ...p, qty: q, stock_status: statusFromQty(q, p.min_qty ?? DEFAULT_MIN_QTY), status_updated_at: at };
}

/** Find the catalog item a bill line refers to (by id, then by exact name or alias). */
export function matchLine(catalog: Product[], line: Pick<BillItem, 'product_id' | 'name'>): Product | undefined {
  if (line.product_id) {
    const p = catalog.find((c) => c.id === line.product_id);
    if (p) return p;
  }
  const n = line.name.toLowerCase().trim();
  return catalog.find((c) => c.name.toLowerCase().trim() === n || c.aliases.some((a) => a.toLowerCase() === n));
}

/**
 * Take billed quantities off counted items (sign = 1), or put them back when a bill is cancelled (sign = -1).
 * Items without a count are left alone.
 */
export function applyBillToStock(catalog: Product[], items: Pick<BillItem, 'product_id' | 'name' | 'qty'>[], sign: 1 | -1, at = new Date().toISOString()): Product[] {
  const delta = new Map<string, number>();
  for (const it of items) {
    const p = matchLine(catalog, it);
    if (!p || !isCounted(p) || !(it.qty > 0)) continue;
    delta.set(p.id, (delta.get(p.id) ?? 0) + it.qty * sign);
  }
  if (!delta.size) return catalog;
  return catalog.map((p) => (delta.has(p.id) && isCounted(p) ? withQty(p, p.qty - delta.get(p.id)!, at) : p));
}

/**
 * Goods received. Adds to the count (starting one if the item had none), updates the purchase rate and keeps
 * the nearest expiry, because older stock is sold first.
 */
export function receiveStock(p: Product, input: { qty: number; cost_paise?: number; expiry_date?: string }, at = new Date().toISOString()): Product {
  const had = isCounted(p) ? p.qty : 0;
  let expiry = p.expiry_date;
  if (input.expiry_date) {
    const a = had > 0 && p.expiry_date ? expiryTime(p.expiry_date) : null;
    const b = expiryTime(input.expiry_date);
    expiry = a !== null && b !== null && a < b ? p.expiry_date : input.expiry_date;
  }
  return {
    ...withQty(p, had + input.qty, at),
    cost_paise: input.cost_paise && input.cost_paise > 0 ? input.cost_paise : p.cost_paise,
    expiry_date: expiry,
    last_in_at: at,
  };
}

/** Units sold per catalog item in the last `days` days (bills only; cancelled bills ignored). */
/** Anything that sold items: a bill, or a khata entry with products on it. */
export type SaleItems = { date: string; cancelled?: boolean; items: Pick<BillItem, 'product_id' | 'name' | 'qty'>[] };

/** Khata entries with products, as sales (so "sold in 30 days", speed and reorder include them). */
export function khataSales(transactions: Pick<Transaction, 'type' | 'confirmed_at' | 'items' | 'bill_id'>[]): SaleItems[] {
  return transactions
    .filter((t) => (t.type === 'credit' || t.type === 'sale') && !t.bill_id && t.items?.length)
    .map((t) => ({ date: t.confirmed_at, items: t.items! }));
}

export function unitsSold(bills: SaleItems[], catalog: Product[], now = new Date(), days = 30): Map<string, number> {
  const since = now.getTime() - days * DAY;
  const out = new Map<string, number>();
  for (const b of bills) {
    if (b.cancelled) continue;
    const t = new Date(b.date).getTime();
    if (t < since || t > now.getTime()) continue;
    for (const it of b.items) {
      const p = matchLine(catalog, it);
      const key = p ? p.id : nameKey(it.name);
      out.set(key, (out.get(key) ?? 0) + it.qty);
    }
  }
  return out;
}

export type Movement = 'fast' | 'steady' | 'slow' | 'dead' | 'nodata';

export interface ItemInsight {
  product: Product;
  sold30: number;
  perDay: number;
  /** Days the counted stock will last at the current speed; null when not counted or not selling. */
  daysLeft: number | null;
  movement: Movement;
  /** Suggested order size: two weeks of sales minus what is on hand (or the item's usual order size). */
  suggest: number;
  /** Stock value at purchase rate (or selling rate when the purchase rate is unknown). */
  value_paise: number | null;
}

/** Days of cover the reorder suggestion aims for. */
export const COVER_DAYS = 14;

export function stockInsights(catalog: Product[], bills: SaleItems[], now = new Date()): ItemInsight[] {
  const live = bills.filter((b) => !b.cancelled);
  const hasSales = live.length > 0;
  const s30 = unitsSold(live, catalog, now, 30);
  const s60 = unitsSold(live, catalog, now, 60);
  const selling = catalog.map((p) => s30.get(p.id) ?? 0).filter((n) => n > 0).sort((a, b) => b - a);
  // Top fifth of sellers by units (at least the best one) are the fast movers (the "A" items).
  const fastCut = selling.length ? selling[Math.max(0, Math.ceil(selling.length * 0.2) - 1)] : Infinity;
  return catalog.map((p) => {
    const sold30 = s30.get(p.id) ?? 0;
    const sold60 = s60.get(p.id) ?? 0;
    const perDay = sold30 / 30;
    const movement: Movement = !hasSales ? 'nodata' : sold30 >= fastCut && sold30 > 0 ? 'fast' : sold30 > 0 ? 'steady' : sold60 > 0 ? 'slow' : 'dead';
    const counted = isCounted(p);
    const daysLeft = counted && perDay > 0 ? Math.floor(p.qty / perDay) : null;
    const need = Math.ceil(perDay * COVER_DAYS - (counted ? p.qty : 0));
    const suggest = perDay > 0 ? Math.max(0, need) : Math.max(1, p.low_stock_threshold || 1);
    const rate = p.cost_paise ?? p.price_paise ?? p.mrp_paise;
    const value_paise = counted && rate ? Math.round(p.qty * rate) : null;
    return { product: p, sold30, perDay, daysLeft, movement, suggest, value_paise };
  });
}

/** Money locked in counted stock. `atCost` is false when some items only had a selling price. */
export function stockValue(catalog: Product[]) {
  let value = 0;
  let saleValue = 0;
  let counted = 0;
  let atCost = true;
  for (const p of catalog) {
    if (!isCounted(p)) continue;
    counted++;
    const sale = p.price_paise ?? p.mrp_paise;
    if (p.cost_paise) value += p.qty * p.cost_paise;
    else if (sale) {
      value += p.qty * sale;
      atCost = false;
    }
    if (sale) saleValue += p.qty * sale;
  }
  return { value_paise: Math.round(value), sale_value_paise: Math.round(saleValue), counted, total: catalog.length, atCost };
}

/** Sell-through for counted items over the last `days`: sold / (sold + on hand). */
export function sellThrough(catalog: Product[], bills: SaleItems[], now = new Date(), days = 30): { pct: number | null; counted: number } {
  const sold = unitsSold(bills, catalog, now, days);
  let s = 0;
  let onHand = 0;
  let counted = 0;
  for (const p of catalog) {
    if (!isCounted(p)) continue;
    counted++;
    s += sold.get(p.id) ?? 0;
    onHand += p.qty;
  }
  return { pct: s + onHand > 0 ? Math.round((s * 100) / (s + onHand)) : null, counted };
}

/** Value of stock that has expired or expires within `days` (counted items only). */
export function expiryAtRisk(catalog: Product[], now = new Date(), days = 60) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  let paise = 0;
  for (const p of catalog) {
    if (!p.expiry_date || !isCounted(p)) continue;
    const t = expiryTime(p.expiry_date);
    if (t === null || t > today + days * DAY) continue;
    const rate = p.cost_paise ?? p.price_paise ?? p.mrp_paise ?? 0;
    paise += p.qty * rate;
  }
  return Math.round(paise);
}

export function findByBarcode(catalog: Product[], code: string): Product | undefined {
  const c = code.trim();
  return c ? catalog.find((p) => p.barcode === c) : undefined;
}

/** Plain-text rate list for WhatsApp (items with a price, grouped by category). */
export function rateListText(shopName: string, catalog: Product[], title: string, footer: string, fmt: (paise: number) => string): string {
  const priced = catalog.filter((p) => p.price_paise || p.mrp_paise);
  const byCat = new Map<string, Product[]>();
  for (const p of priced) {
    const k = p.category || '';
    byCat.set(k, [...(byCat.get(k) ?? []), p]);
  }
  const lines = [`*${shopName} — ${title}*`, ''];
  for (const [cat, list] of [...byCat.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (cat) lines.push(`_${cat}_`);
    for (const p of list.sort((a, b) => a.name.localeCompare(b.name))) {
      const rate = p.price_paise ?? p.mrp_paise!;
      const mrp = p.mrp_paise && p.price_paise && p.mrp_paise > p.price_paise ? ` ~${fmt(p.mrp_paise)}~` : '';
      lines.push(`• ${p.name} — ${fmt(rate)}${mrp}${p.unit ? ` / ${p.unit}` : ''}`);
    }
    lines.push('');
  }
  lines.push(footer);
  return lines.join('\n');
}

/* ------------------------------ low-stock alerts ------------------------------ */

export interface StockAlert {
  id: string;
  product_id: string;
  name: string;
  qty: number;
  unit: string;
  /** true when the item ran out (0 left). */
  out: boolean;
  at: string;
  seen?: boolean;
}

/**
 * Which counted items need a fresh "running low" alert.
 * An item alerts when its count is at or below its alert level (default 5), and again every time it drops
 * to a lower whole number (5, 4, 3, 2, 1, 0 = out). `levels` remembers the last whole number seen per item;
 * once the item is restocked above its alert level the memory is cleared, so the next drop alerts again.
 */
export function checkStockAlerts(
  catalog: Product[],
  levels: Record<string, number>,
): { due: Array<{ product: Product; qty: number; out: boolean }>; levels: Record<string, number> } {
  const next: Record<string, number> = {};
  const due: Array<{ product: Product; qty: number; out: boolean }> = [];
  for (const p of catalog) {
    if (!isCounted(p)) continue;
    const limit = p.min_qty ?? DEFAULT_MIN_QTY;
    if (p.qty > limit) continue;
    const level = Math.max(0, Math.floor(p.qty));
    const prev = levels[p.id];
    if (prev === undefined || level < prev) due.push({ product: p, qty: p.qty, out: p.qty <= 0 });
    next[p.id] = level;
  }
  return { due, levels: next };
}

/* ------------------------------ supplier hisaab ------------------------------ */

/** What the shop still owes each supplier (from received orders with a bill amount). */
export function supplierDues(orders: Array<Pick<import('../types').PurchaseOrder, 'supplier_name' | 'supplier_phone' | 'amount_paise' | 'paid_paise' | 'received_at'>>) {
  const map = new Map<string, { supplier: string; phone: string; due_paise: number; billed_paise: number; oldest: string | null }>();
  for (const o of orders) {
    if (!o.amount_paise) continue;
    const due = o.amount_paise - (o.paid_paise ?? 0);
    const e = map.get(o.supplier_name) ?? { supplier: o.supplier_name, phone: o.supplier_phone, due_paise: 0, billed_paise: 0, oldest: null };
    e.billed_paise += o.amount_paise;
    if (due > 0) {
      e.due_paise += due;
      if (o.received_at && (!e.oldest || o.received_at < e.oldest)) e.oldest = o.received_at;
    }
    map.set(o.supplier_name, e);
  }
  return [...map.values()].sort((a, b) => b.due_paise - a.due_paise);
}

/**
 * Discount to clear stock before it expires: deeper as the date comes closer, never below the purchase rate
 * when it is known. Expired stock is not sold (null = return it to the supplier).
 */
export function expiryDiscount(p: Pick<Product, 'price_paise' | 'mrp_paise' | 'cost_paise'>, daysLeft: number): { pct: number; price_paise: number | null } | null {
  if (daysLeft < 0) return null;
  let pct = daysLeft <= 15 ? 25 : daysLeft <= 30 ? 15 : daysLeft <= 60 ? 10 : 0;
  if (!pct) return { pct: 0, price_paise: null };
  const rate = p.price_paise ?? p.mrp_paise;
  if (!rate) return { pct, price_paise: null };
  if (p.cost_paise && p.cost_paise < rate) {
    // Keep at least the purchase price: cap the discount there.
    const maxPct = Math.floor(((rate - p.cost_paise) * 100) / rate);
    pct = Math.max(0, Math.min(pct, maxPct));
  }
  return { pct, price_paise: Math.round((rate * (100 - pct)) / 100) };
}
