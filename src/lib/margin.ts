import type { Product } from '../types';

/** Selling rate per unit: bill rate, else MRP. */
export function sellPaise(p: Pick<Product, 'price_paise' | 'mrp_paise'>): number | undefined {
  return p.price_paise ?? p.mrp_paise;
}

/** Margin in percent of the selling rate, when both khareed and bechne ka rate are known. */
export function marginPct(p: Pick<Product, 'price_paise' | 'mrp_paise' | 'cost_paise'>): number | null {
  const sell = sellPaise(p);
  if (!sell || !p.cost_paise || p.cost_paise <= 0) return null;
  return Math.round(((sell - p.cost_paise) * 100) / sell);
}
