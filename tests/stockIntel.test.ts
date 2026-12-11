import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBillToStock,
  checkStockAlerts,
  khataSales,
  expiryAtRisk,
  findByBarcode,
  rateListText,
  receiveStock,
  sellThrough,
  statusFromQty,
  stockInsights,
  stockValue,
  withQty,
} from '../src/lib/stockIntel';
import { daysToCollect } from '../src/lib/businessKpi';
import { selfInsights } from '../src/lib/selfFinance';
import type { Bill, BillItem, Product, Transaction } from '../src/types';

const NOW = new Date(2026, 11, 20, 12);
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
const prod = (over: Partial<Product>): Product => ({
  id: 'p', shop_id: 's', name: 'X', aliases: [], category: '', low_stock_threshold: 1, unit: 'pc', supplier_name: '', supplier_phone: '', stock_status: 'unknown', ...over,
});
const line = (name: string, qty: number, product_id?: string): BillItem => ({ name, qty, product_id, unit: 'pc', rate_paise: 1000, gst_rate: 0 });
const bill = (items: BillItem[], at: string, cancelled = false): Bill =>
  ({ id: Math.random().toString(36), shop_id: 's', number: 'B', kind: 'bill', date: at, customer_id: null, customer_name: '', items, prices_include_gst: false, taxable_paise: 0, cgst_paise: 0, sgst_paise: 0, round_off_paise: 0, total_paise: 0, payment_mode: 'cash', cancelled } as Bill);

test('status follows the count and the alert level', () => {
  assert.equal(statusFromQty(0), 'out');
  assert.equal(statusFromQty(5), 'low');
  assert.equal(statusFromQty(6), 'ok');
  assert.equal(statusFromQty(8, 10), 'low');
  assert.equal(withQty(prod({}), -3).qty, 0);
});

test('bills reduce counted stock and cancelling puts it back; uncounted items are untouched', () => {
  const cat = [prod({ id: 'a', name: 'Crocin', aliases: ['crocin 500'], qty: 10 }), prod({ id: 'b', name: 'Dolo', qty: undefined })];
  const after = applyBillToStock(cat, [line('crocin 500', 3), line('Crocin', 2, 'a'), line('Dolo', 4)], 1);
  assert.equal(after[0].qty, 5);
  assert.equal(after[0].stock_status, 'low');
  assert.equal(after[1].qty, undefined);
  const back = applyBillToStock(after, [line('Crocin', 5, 'a')], -1);
  assert.equal(back[0].qty, 10);
  assert.equal(back[0].stock_status, 'ok');
  assert.equal(applyBillToStock(cat, [line('Unknown', 1)], 1), cat);
});

test('stock in adds to the count, updates the cost and keeps the nearer expiry', () => {
  const p = prod({ qty: 4, cost_paise: 500, expiry_date: '2027-03' });
  const r = receiveStock(p, { qty: 20, cost_paise: 550, expiry_date: '2028-01' });
  assert.equal(r.qty, 24);
  assert.equal(r.cost_paise, 550);
  assert.equal(r.expiry_date, '2027-03');
  assert.ok(r.last_in_at);
  // Nothing left of the old batch: the new batch's expiry wins.
  assert.equal(receiveStock(prod({ qty: 0, expiry_date: '2027-03' }), { qty: 5, expiry_date: '2028-01' }).expiry_date, '2028-01');
  // Starts a count for an uncounted item, keeps old cost when none given.
  const u = receiveStock(prod({ cost_paise: 900 }), { qty: 7 });
  assert.equal(u.qty, 7);
  assert.equal(u.cost_paise, 900);
});

test('insights: movement classes, days left and suggested order', () => {
  const cat = [
    prod({ id: 'fast', name: 'Fast', qty: 15 }),
    prod({ id: 'steady', name: 'Steady', qty: 50 }),
    prod({ id: 'slow', name: 'Slow', qty: 9 }),
    prod({ id: 'dead', name: 'Dead', qty: 3, cost_paise: 2000 }),
  ];
  const bills = [
    bill([line('Fast', 60, 'fast'), line('Steady', 3, 'steady')], daysAgo(5)),
    bill([line('Slow', 2, 'slow')], daysAgo(45)),
    bill([line('Fast', 999, 'fast')], daysAgo(2), true),
  ];
  const by = new Map(stockInsights(cat, bills, NOW).map((i) => [i.product.id, i]));
  assert.equal(by.get('fast')!.movement, 'fast');
  assert.equal(by.get('fast')!.sold30, 60);
  assert.equal(by.get('fast')!.daysLeft, 7); // 15 / (60/30)
  assert.equal(by.get('fast')!.suggest, 13); // 2/day * 14 - 15
  assert.equal(by.get('steady')!.movement, 'steady');
  assert.equal(by.get('steady')!.suggest, 0);
  assert.equal(by.get('slow')!.movement, 'slow');
  assert.equal(by.get('dead')!.movement, 'dead');
  assert.equal(by.get('dead')!.value_paise, 6000);
  assert.equal(stockInsights(cat, [], NOW)[0].movement, 'nodata');
});

test('stock value, sell-through and expiry risk use counted items only', () => {
  const cat = [
    prod({ id: 'a', qty: 10, cost_paise: 100, price_paise: 150 }),
    prod({ id: 'b', qty: 2, price_paise: 500, expiry_date: '2026-12' }),
    prod({ id: 'c', price_paise: 999 }),
  ];
  const v = stockValue(cat);
  assert.equal(v.value_paise, 2000);
  assert.equal(v.sale_value_paise, 2500);
  assert.equal(v.counted, 2);
  assert.equal(v.atCost, false);
  const st = sellThrough(cat, [bill([line('X', 8, 'a')], daysAgo(3))], NOW);
  assert.equal(st.pct, 40); // 8 / (8 + 12)
  assert.equal(expiryAtRisk(cat, NOW), 1000);
});

test('barcode lookup and WhatsApp rate list', () => {
  const cat = [prod({ id: 'a', name: 'Atta', barcode: '8901', price_paise: 4000, mrp_paise: 4500, unit: 'kg', category: 'Grocery' }), prod({ id: 'b', name: 'Free' })];
  assert.equal(findByBarcode(cat, ' 8901 ')?.id, 'a');
  assert.equal(findByBarcode(cat, ''), undefined);
  const t = rateListText('Shiv Store', cat, 'Rate list', 'Order on WhatsApp', (p) => `₹${p / 100}`);
  assert.match(t, /Shiv Store — Rate list/);
  assert.match(t, /• Atta — ₹40 ~₹45~ \/ kg/);
  assert.doesNotMatch(t, /Free/);
});

test('days to collect (DSO) from the last 90 days of credit', () => {
  const tx = (amount: number, d: number): Transaction => ({ id: String(d), shop_id: 's', customer_id: 'c', type: 'credit', amount_paise: amount, note: '', source: 'manual', confirmed_at: daysAgo(d) } as Transaction);
  assert.equal(daysToCollect(30_000, [tx(90_000, 10), tx(50_000, 200)], NOW), 30);
  assert.equal(daysToCollect(0, [], NOW), 0);
  assert.equal(daysToCollect(5_000, [], NOW), null);
});

test('personal money tips follow the chosen language', () => {
  const t = (type: 'expense' | 'income', amount: number): Transaction =>
    ({ id: Math.random().toString(36), shop_id: 's', customer_id: null, type, amount_paise: amount, note: '', source: 'manual', book: 'self', category: 'Khana-peena', confirmed_at: daysAgo(1) } as Transaction);
  const log = [t('income', 1_000_000), t('expense', 400_000)];
  const en = selfInsights(log, { 'Khana-peena': 300_000 }, [], NOW, 'english');
  assert.ok(en.some((s) => s.includes('Food & drinks budget')), en.join(' | '));
  const hi = selfInsights(log, { 'Khana-peena': 300_000 }, [], NOW, 'hindi');
  assert.ok(hi.some((s) => s.includes('खाना-पीना')), hi.join(' | '));
  const hg = selfInsights(log, { 'Khana-peena': 300_000 }, [], NOW);
  assert.ok(hg.some((s) => s.includes('Khana-peena ka budget')));
});

test('low-stock alerts fire at 5 and again at every lower level down to 0', () => {
  let levels: Record<string, number> = {};
  const seen: number[] = [];
  for (const q of [8, 6, 5, 5, 4, 3, 2, 1, 0, 0]) {
    const r = checkStockAlerts([prod({ id: 'a', qty: q })], levels);
    levels = r.levels;
    for (const d of r.due) seen.push(d.qty);
  }
  assert.deepEqual(seen, [5, 4, 3, 2, 1, 0]);
  const last = checkStockAlerts([prod({ id: 'a', qty: 0 })], { a: 1 });
  assert.equal(last.due[0].out, true);
});

test('alerts re-arm after restock and respect min_qty; uncounted items never alert', () => {
  let r = checkStockAlerts([prod({ id: 'a', qty: 3 })], {});
  assert.equal(r.due.length, 1);
  r = checkStockAlerts([prod({ id: 'a', qty: 20 })], r.levels);
  assert.equal(r.due.length, 0);
  assert.equal(r.levels.a, undefined);
  r = checkStockAlerts([prod({ id: 'a', qty: 5 })], r.levels);
  assert.equal(r.due.length, 1);
  assert.equal(checkStockAlerts([prod({ id: 'b', qty: 8, min_qty: 10 })], {}).due.length, 1);
  assert.equal(checkStockAlerts([prod({ id: 'c', qty: undefined })], {}).due.length, 0);
});

test('khata entries with products count as sales and reduce stock', () => {
  const p = prod({ id: 'atta', name: 'Atta 5kg', qty: 10 });
  const tx = { type: 'credit' as const, confirmed_at: daysAgo(1), items: [{ product_id: 'atta', name: 'Atta 5kg', qty: 3, unit: 'pc', rate_paise: 25000 }] };
  const sales = khataSales([tx, { type: 'payment', confirmed_at: daysAgo(1) }, { ...tx, bill_id: 'b1' }]);
  assert.equal(sales.length, 1);
  const ins = stockInsights([p], sales, NOW);
  assert.equal(ins[0].sold30, 3);
  const after = applyBillToStock([p], tx.items, 1);
  assert.equal(after[0].qty, 7);
  assert.equal(applyBillToStock(after, tx.items, -1)[0].qty, 10);
});
