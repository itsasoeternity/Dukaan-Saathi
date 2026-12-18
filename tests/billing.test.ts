import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amountInWords, computeBill, isValidGstin } from '../src/lib/gst';
import { buildCampaignMessage, buildReminderMessage, parsePayToken, payToken, payUrl, renderCustomTemplate } from '../src/lib/reminders';
import { computeBalances, summarizeRange, LedgerTx } from '../src/lib/ledger';
import { parseKhataText } from '../src/lib/khataParser';
import { monthlyTable } from '../src/lib/excel';
import { computeShopStats } from '../src/server/stats';
import { initialCustomers, initialProducts, initialShopProfile, initialTransactions } from '../src/utils/seedData';
import type { Transaction } from '../src/types';

const items = [
  { name: 'Atta 10kg', qty: 1, unit: 'bag', rate_paise: 46000, gst_rate: 5 },
  { name: 'Surf 1kg', qty: 2, unit: 'pkt', rate_paise: 14000, gst_rate: 18 },
];

test('GST: prices including GST — total equals what the customer pays, tax split CGST/SGST', () => {
  const b = computeBill(items, 'regular', true);
  assert.equal(b.kind, 'tax_invoice');
  assert.equal(b.total_paise, 74000);
  assert.equal(b.taxable_paise + b.cgst_paise + b.sgst_paise + b.round_off_paise, b.total_paise);
  assert.equal(b.lines[0].taxable_paise, 43810); // 460 / 1.05
  assert.equal(b.by_rate.reduce((a, r) => a + r.cgst_paise + r.sgst_paise, 0), b.cgst_paise + b.sgst_paise);
  for (const r of b.by_rate) assert.ok(Math.abs(r.cgst_paise - r.sgst_paise) <= 1);
});

test('GST: prices excluding GST — tax added on top, rounded to the rupee', () => {
  const b = computeBill(items, 'regular', false);
  assert.equal(b.taxable_paise, 74000);
  assert.equal(b.cgst_paise + b.sgst_paise, 2300 + 5040);
  assert.equal(b.total_paise % 100, 0);
  assert.equal(b.total_paise, 81300); // 740 + 73.40 tax = 813.40 -> 813
  assert.equal(b.round_off_paise, -40);
});

test('composition and no-GST shops never charge tax', () => {
  for (const scheme of ['composition', 'none'] as const) {
    const b = computeBill(items, scheme, false);
    assert.equal(b.cgst_paise + b.sgst_paise, 0);
    assert.equal(b.total_paise, 74000);
  }
  assert.equal(computeBill(items, 'composition', true).kind, 'bill_of_supply');
  assert.equal(computeBill(items, 'none', true).kind, 'bill');
});

test('amount in words and GSTIN check', () => {
  assert.equal(amountInWords(74000), 'Rupees Seven Hundred Forty Only');
  assert.equal(amountInWords(12345678900), 'Rupees Twelve Crore Thirty Four Lakh Fifty Six Thousand Seven Hundred Eighty Nine Only');
  assert.equal(amountInWords(125050), 'Rupees One Thousand Two Hundred Fifty and Fifty Paise Only');
  assert.equal(isValidGstin('07ABCDE1234F1Z5'), true);
  assert.equal(isValidGstin('07ABCDE1234F1X5'), false);
  assert.equal(isValidGstin('hello'), false);
});

test('pay link: https link carries only UPI id, shop name and amount; junk rejected', () => {
  const t = payToken('gupta@okaxis', 'Gupta Kirana & Store', 130000);
  assert.deepEqual(parsePayToken(t), { pa: 'gupta@okaxis', pn: 'Gupta Kirana & Store', am: 130000 });
  assert.equal(parsePayToken('nonsense-token'), null);
  assert.equal(parsePayToken(payToken('not-a-upi', 'x', 100)), null);
  const msg = buildReminderMessage({ amountPaise: 130000, shopName: 'Gupta Kirana', upiId: 'gupta@okaxis', language: 'hinglish', tone: 'polite', origin: 'https://app.test' });
  assert.ok(msg.includes(payUrl('https://app.test', 'gupta@okaxis', 'Gupta Kirana', 130000)));
  assert.ok(!msg.includes('upi://'));
  assert.ok(msg.includes('*₹1,300*'));
  assert.ok(msg.split('\n').length >= 5, 'message is laid out on separate lines');
});

test('custom template: fills only amount, shop and link; adds the link if missing', () => {
  const vars = { amount: '₹500', shop: 'Gupta Kirana', link: 'https://app.test/p/x' };
  assert.equal(renderCustomTemplate('{dukaan}: {rashi} baaki. {pay_link}', vars), '*Gupta Kirana*: *₹500* baaki. https://app.test/p/x');
  assert.ok(renderCustomTemplate('Namaste {naam} ji, {rashi}', vars).endsWith('https://app.test/p/x'));
  assert.ok(renderCustomTemplate('Namaste {naam} ji', vars).includes('{naam}'), 'unknown placeholders are not filled with personal data');
});

test('campaign messages always carry an opt-out line', () => {
  const m = buildCampaignMessage('Diwali offer at {dukaan}!', 'Gupta Kirana');
  assert.ok(m.startsWith('Diwali offer at Gupta Kirana!'));
  assert.ok(/STOP/.test(m));
});

test('voice/text expenses: shop vs self, with a category', () => {
  const c = [{ id: 'a', name: 'Sharma Ji' }];
  const cases: Array<[string, 'business' | 'self', string, number]> = [
    ['aaj 200 ka petrol kharcha', 'self', 'Petrol/Travel', 20000],
    ['ghar ka 500 sabzi kharcha', 'self', 'Ghar ka saman', 50000],
    ['dukaan ka kiraya 8000 kharcha', 'business', 'Kiraya (rent)', 800000],
    ['bijli ka 1200 kharcha', 'business', 'Bijli', 120000],
  ];
  for (const [text, book, cat, paise] of cases) {
    const p = parseKhataText(text, c);
    assert.equal(p.intent, 'add_expense', text);
    assert.equal(p.expense_book, book, text);
    assert.equal(p.expense_category, cat, text);
    assert.equal(p.amount_paise, paise, text);
  }
});

const day = (d: number) => new Date(Date.UTC(2026, 10, d, 10)).toISOString();
const selfLog: LedgerTx[] = [
  { id: '1', customer_id: 'c', type: 'credit', amount_paise: 50000, confirmed_at: day(2) },
  { id: '2', customer_id: null, type: 'sale', amount_paise: 100000, confirmed_at: day(2) },
  { id: '3', customer_id: null, type: 'expense', amount_paise: 30000, confirmed_at: day(3), category: 'Bijli' },
  { id: '4', customer_id: null, type: 'expense', amount_paise: 99900, confirmed_at: day(3), book: 'self', category: 'Kapde' },
];

test('Self book never counts in shop numbers', () => {
  const s = summarizeRange(selfLog, new Date(Date.UTC(2026, 10, 1)), new Date(Date.UTC(2026, 10, 30)));
  assert.equal(s.expenses_paise, 30000);
  assert.equal(s.sales_paise, 100000);
  assert.equal(s.recovered_paise, 0);
  assert.equal(s.transaction_count, 3);
  assert.equal(computeBalances(selfLog).get('c')?.balance, 50000);
  const stats = computeShopStats({
    profile: initialShopProfile, customers: initialCustomers, catalog: initialProducts, reminders: [], scans: [], reorder: [],
    transactions: [...initialTransactions, ...(selfLog as Transaction[]).map((t) => ({ ...t, shop_id: 's', note: '', source: 'manual' as const }))],
  });
  assert.equal(stats.transactions, initialTransactions.length + 3);
});

test('Excel monthly table matches the log, Self kept in its own column', () => {
  const rows = monthlyTable(selfLog as Transaction[], 1, new Date(Date.UTC(2026, 10, 20)));
  assert.equal(rows.length, 1);
  assert.deepEqual(
    { sales: rows[0].sales, credit: rows[0].credit, expenses: rows[0].expenses, self: rows[0].self },
    { sales: 100000, credit: 50000, expenses: 30000, self: 99900 },
  );
});
