import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bharosaScore, oldestUnpaidDays, splitPayers, GOOD_SCORE } from '../src/lib/bharosa';
import { festivalAdvice, planFestival, upcomingFestivals } from '../src/lib/festivals';
import type { Product, Transaction } from '../src/types';

const now = new Date(2026, 11, 5, 12);
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const tx = (type: Transaction['type'], rupees: number, daysAgo: number): Transaction => ({
  id: Math.random().toString(36), shop_id: 's', customer_id: 'c', type, amount_paise: rupees * 100, note: '',
  source: 'manual', confirmed_at: ago(daysAgo),
});

test('oldest unpaid udhaar uses first-in-first-out', () => {
  const txs = [tx('credit', 500, 40), tx('credit', 300, 10), tx('payment', 500, 5)];
  assert.equal(oldestUnpaidDays(txs, now), 10);
  assert.equal(oldestUnpaidDays([tx('credit', 500, 40), tx('payment', 500, 1)], now), null);
});

test('customer who paid everything is a good payer', () => {
  const r = bharosaScore([tx('credit', 1000, 30), tx('payment', 1000, 20)], now);
  assert.ok(r.score >= 80, `score ${r.score}`);
  assert.equal(r.badge, 'Bharosemand');
});

test('old udhaar with no payment needs attention', () => {
  const r = bharosaScore([tx('credit', 4652, 70)], now);
  assert.ok(r.score < GOOD_SCORE, `score ${r.score}`);
  assert.equal(r.badge, 'Dhyaan do');
});

test('fresh first udhaar is not judged yet', () => {
  const r = bharosaScore([tx('credit', 200, 2)], now);
  assert.equal(r.badge, 'Naya');
});

test('partial payer with very old dues scores lower than a recent one', () => {
  const old = bharosaScore([tx('credit', 1000, 90), tx('payment', 300, 60)], now);
  const recent = bharosaScore([tx('credit', 1000, 12), tx('payment', 300, 3)], now);
  assert.ok(old.score < recent.score);
});

test('split: top only >= 60 (no new customers), slow < 60 ascending', () => {
  const list = [
    { id: 'a', score: 95, balance: 0 },
    { id: 'b', score: 40, balance: 500 },
    { id: 'c', score: 20, balance: 100 },
    { id: 'd', score: 30, balance: 900 },
    { id: 'e', score: 60, balance: 50, badge: 'Naya' },
    { id: 'f', score: 61, balance: 50 },
    { id: 'g', score: 20, balance: 800 },
  ];
  const { top, slow } = splitPayers(list);
  assert.deepEqual(top.map((c) => c.id), ['a', 'f']);
  assert.deepEqual(slow.map((c) => c.id), ['g', 'c', 'd', 'b']);
});

test('festival planner picks the nearest festival first', () => {
  const up = upcomingFestivals(now);
  assert.equal(up[0].id, 'christmas');
  assert.equal(up[0].daysLeft, 20);
  // Holi in March is still listed later on
  assert.ok(upcomingFestivals(new Date(2027, 1, 20)).some((f) => f.id === 'holi'));
});

test('festival items rank by demand x margin and boost low shelf items', () => {
  const plain = planFestival('diwali', []);
  assert.equal(plain[0].name.startsWith('Diye'), true);
  const catalog = [{ id: 'p1', shop_id: 's', name: 'Fortune Sugar', aliases: ['cheeni'], category: 'Staples', low_stock_threshold: 10, unit: 'kg', supplier_name: 'Raju', supplier_phone: '', stock_status: 'out' } as Product];
  const plan = planFestival('diwali', catalog);
  const sugar = plan.find((i) => i.product?.id === 'p1');
  assert.ok(sugar);
  assert.ok(sugar!.tags.includes('Shelf khaali'));
  assert.equal(sugar!.qty, 17);
  const advice = festivalAdvice(upcomingFestivals(new Date(2026, 9, 1)).find((f) => f.id === 'diwali')!, plan, new Date(2026, 9, 1));
  assert.match(advice, /Diwali 38 din mein hai/);
  assert.match(advice, /24 Oct tak/);
});
