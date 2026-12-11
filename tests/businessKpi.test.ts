import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clientStats, deadStock, expiryStats, expiryTime, grossProfit, lapsedClients, orderStats, topItem } from '../src/lib/businessKpi';
import { businessUi } from '../src/lib/businessUi';
import { BUSINESS_TYPES } from '../src/lib/business';
import { amountInWordsHindi, HINDI_NUMBER_WORDS } from '../src/lib/gst';
import type { Bill, Product, Transaction } from '../src/types';

const day = (d: number) => new Date(2026, 11, d, 12).toISOString();
const bill = (over: Partial<Bill>): Bill => ({
  id: Math.random().toString(36), shop_id: 's', number: 'B-1', kind: 'bill', date: day(5), customer_id: null, customer_name: '',
  items: [], prices_include_gst: false, taxable_paise: 0, cgst_paise: 0, sgst_paise: 0, round_off_paise: 0, total_paise: 0, payment_mode: 'cash', ...over,
});
const tx = (over: Partial<Transaction>): Transaction => ({ id: Math.random().toString(36), shop_id: 's', customer_id: null, type: 'sale', amount_paise: 0, note: '', source: 'manual', confirmed_at: day(5), ...over } as Transaction);
const prod = (over: Partial<Product>): Product => ({ id: 'p', shop_id: 's', name: 'X', aliases: [], category: '', low_stock_threshold: 1, unit: 'pc', supplier_name: '', supplier_phone: '', stock_status: 'unknown', ...over });
const week = { from: new Date(2026, 11, 1), to: new Date(2026, 11, 8) };

test('every business type has exactly four KPIs and its own wording', () => {
  for (const b of BUSINESS_TYPES) {
    const ui = businessUi(b.id);
    assert.equal(ui.kpis.length, 4, b.id);
    assert.equal(new Set(ui.kpis).size, 4, b.id);
    assert.ok(ui.actions.length >= 4, b.id);
  }
  assert.ok(businessUi('medical').kpis.includes('expiry'));
  assert.ok(businessUi('beauty').kpis.includes('repeat'));
  assert.ok(businessUi('food').kpis.includes('orders'));
  assert.notDeepEqual(businessUi('medical').kpis, businessUi('kirana').kpis);
});

test('orders count bills and counter sales without double counting bill entries', () => {
  const bills = [bill({ total_paise: 30000 }), bill({ total_paise: 10000, cancelled: true }), bill({ total_paise: 20000, date: day(20) })];
  const txs = [tx({ amount_paise: 30000, bill_id: bills[0].id }), tx({ amount_paise: 6000 })];
  assert.deepEqual(orderStats(bills, txs, week), { count: 2, value_paise: 36000, avg_paise: 18000 });
});

test('top item and gross margin come from bill lines', () => {
  const catalog = [prod({ id: 'tea', name: 'Chai', cost_paise: 500 }), prod({ id: 'sam', name: 'Samosa' })];
  const bills = [
    bill({ items: [{ product_id: 'tea', name: 'Chai', qty: 10, unit: 'cup', rate_paise: 1000, gst_rate: 0 }, { name: 'Samosa', qty: 3, unit: 'pc', rate_paise: 2000, gst_rate: 0 }] }),
  ];
  assert.deepEqual(topItem(bills, week), { name: 'Chai', qty: 10, unit: 'cup' });
  const g = grossProfit(bills, catalog, week);
  assert.equal(g.profit_paise, 5000);
  assert.equal(g.margin_pct, 50);
  assert.equal(g.coverage_pct, 63); // 10000 of 16000 had a cost price
  assert.equal(grossProfit([], catalog, week).profit_paise, null);
});

test('clients, repeat visits and lapsed clients', () => {
  const bills = [bill({ customer_id: 'a', date: day(2) }), bill({ customer_id: 'a', date: day(6) }), bill({ customer_id: 'b' }), bill({})];
  const c = clientStats(bills, [], week);
  assert.deepEqual(c, { clients: 3, known: 2, repeat: 1, repeat_pct: 50 });
  const lapsed = lapsedClients([bill({ customer_id: 'old', date: day(1) }), bill({ customer_id: 'new', date: new Date(2027, 0, 20).toISOString() })], [], new Date(2027, 1, 1));
  assert.deepEqual(lapsed, ['old']);
});

test('expiry: month dates last till month end; expired vs soon', () => {
  assert.equal(new Date(expiryTime('2027-02')!).getDate(), 28);
  assert.equal(expiryTime('2027-13'), null);
  const now = new Date(2026, 11, 7);
  const s = expiryStats([prod({ id: 'a', expiry_date: '2026-11' }), prod({ id: 'b', expiry_date: '2027-01' }), prod({ id: 'c', expiry_date: '2028-01' }), prod({ id: 'd' })], now);
  assert.deepEqual([s.expired.map((p) => p.id), s.soon.map((p) => p.id), s.tracked], [['a'], ['b'], 3]);
});

test('dead stock needs bills before it says anything', () => {
  const catalog = [prod({ id: 'a', name: 'Kurti' }), prod({ id: 'b', name: 'Saree' })];
  assert.equal(deadStock([], catalog).ready, false);
  const d = deadStock([bill({ date: new Date().toISOString(), items: [{ name: 'Kurti', qty: 1, unit: 'pc', rate_paise: 100, gst_rate: 0 }] })], catalog);
  assert.deepEqual([d.ready, d.items.map((p) => p.id)], [true, ['b']]);
});

test('Hindi amount in words', () => {
  assert.equal(HINDI_NUMBER_WORDS.length, 100);
  assert.equal(HINDI_NUMBER_WORDS[99], 'निन्यानबे');
  assert.equal(amountInWordsHindi(15000), 'एक सौ पचास रुपये मात्र');
  assert.equal(amountInWordsHindi(12345650), 'एक लाख तेईस हज़ार चार सौ छप्पन रुपये और पचास पैसे मात्र');
  assert.equal(amountInWordsHindi(0), 'शून्य रुपये मात्र');
});
