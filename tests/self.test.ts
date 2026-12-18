import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceDue,
  billState,
  budgetRows,
  contactBalances,
  dueBills,
  goalProgress,
  lenaDenaTotals,
  selfInsights,
  selfMonthSummary,
  selfTrend,
} from '../src/lib/selfFinance';
import { parseSelfQuick } from '../src/lib/selfParse';
import { summarizeRange, computeBalances } from '../src/lib/ledger';
import type { RecurringBill, Transaction } from '../src/types';

const tx = (id: string, type: Transaction['type'], rupees: number, when: Date, extra: Partial<Transaction> = {}): Transaction => ({
  id, shop_id: 's', customer_id: null, type, amount_paise: rupees * 100, note: '', source: 'manual',
  confirmed_at: when.toISOString(), book: 'self', ...extra,
});
const nov = (d: number) => new Date(2026, 10, d, 12);
const oct = (d: number) => new Date(2026, 9, d, 12);

const log: Transaction[] = [
  tx('1', 'income', 30000, nov(1), { category: 'Salary' }),
  tx('2', 'expense', 500, nov(2), { category: 'Ghar ka saman' }),
  tx('3', 'expense', 3000, nov(3), { category: 'Khana-peena' }),
  tx('4', 'expense', 1000, oct(10), { category: 'Khana-peena' }),
  tx('5', 'credit', 1000, nov(4), { customer_id: 'p1' }), // I gave Ramesh 1000
  tx('6', 'payment', 400, nov(9), { customer_id: 'p1' }), // got 400 back
  tx('7', 'payment', 700, nov(5), { customer_id: 'p2' }), // borrowed 700 from Sunita
  // shop entries must never leak into Self numbers
  tx('8', 'expense', 9999, nov(3), { book: undefined, category: 'Bijli' }),
  tx('9', 'sale', 5000, nov(3), { book: undefined }),
];

test('month summary: income, expense, savings and categories from Self entries only', () => {
  const s = selfMonthSummary(log, '2026-11');
  assert.equal(s.income_paise, 3_000_000);
  assert.equal(s.expense_paise, 350_000);
  assert.equal(s.savings_paise, 2_650_000);
  assert.deepEqual(s.by_category.map((c) => c.category), ['Khana-peena', 'Ghar ka saman']);
  const trend = selfTrend(log, 2, nov(20));
  assert.deepEqual(trend.map((t) => t.expense), [100_000, 350_000]);
});

test('Self entries never reach the shop numbers (and vice versa)', () => {
  const shop = summarizeRange(log, new Date(2026, 10, 1), new Date(2026, 11, 1));
  assert.equal(shop.expenses_paise, 999_900);
  assert.equal(shop.sales_paise, 500_000);
  assert.equal(shop.credit_given_paise, 0); // Self lena-dena is not shop udhaar
  assert.equal(computeBalances(log).size, 0);
});

test('lena-dena: who owes me, whom I owe', () => {
  const b = contactBalances(log);
  assert.equal(b.get('p1'), 60_000); // lena hai 600
  assert.equal(b.get('p2'), -70_000); // dena hai 700
  assert.deepEqual(lenaDenaTotals(b), { lena_paise: 60_000, dena_paise: 70_000 });
});

test('bills: next due date keeps the day, clamps month ends; states', () => {
  assert.equal(advanceDue('2026-01-31', 'monthly'), '2026-02-28');
  assert.equal(advanceDue('2026-11-05', 'monthly'), '2026-12-05');
  assert.equal(advanceDue('2026-11-05', 'quarterly'), '2027-02-05');
  assert.equal(advanceDue('2026-11-05', 'yearly'), '2027-11-05');
  const bill = (due: string, active = true): RecurringBill => ({ id: due, title: due, amount_paise: 100, category: 'Other', frequency: 'monthly', next_due: due, last_paid_at: null, active });
  const today = new Date(2026, 10, 10);
  assert.equal(billState(bill('2026-11-08'), today).state, 'overdue');
  assert.equal(billState(bill('2026-11-10'), today).state, 'today');
  assert.equal(billState(bill('2026-11-15'), today).state, 'soon');
  assert.equal(billState(bill('2026-12-01'), today).state, 'later');
  assert.equal(billState(bill('2026-11-08', false), today).state, 'done');
  assert.deepEqual(dueBills([bill('2026-12-01'), bill('2026-11-15'), bill('2026-11-08')], today).map((d) => d.bill.id), ['2026-11-08', '2026-11-15']);
});

test('budgets and goals', () => {
  const rows = budgetRows({ 'Khana-peena': 300_000, 'Ghar ka saman': 500_000, Kapde: 0 }, selfMonthSummary(log, '2026-11'));
  assert.equal(rows[0].category, 'Khana-peena');
  assert.equal(rows[0].state, 'over');
  assert.equal(rows[1].pct, 10);
  assert.equal(rows.length, 2);
  const g = goalProgress({ id: 'g', title: 'Bike', target_paise: 6_000_000, saved_paise: 1_500_000, deadline: '2027-05-01', created_at: '' }, new Date(2026, 10, 1));
  assert.equal(g.pct, 25);
  assert.equal(g.per_month_paise, 750_000); // 45,000 over 6 months
});

test('insights mention budget overrun and overdue bills', () => {
  const bills: RecurringBill[] = [{ id: 'r', title: 'Bijli', amount_paise: 1, category: 'Bijli/Gas/Paani', frequency: 'monthly', next_due: '2026-11-01', last_paid_at: null, active: true }];
  const tips = selfInsights(log, { 'Khana-peena': 300_000 }, bills, nov(10));
  assert.ok(tips.some((t) => t.includes('Khana-peena') && t.includes('paar')), tips.join(' | '));
  assert.ok(tips.some((t) => t.includes('Bijli')), tips.join(' | '));
});

test('quick entry understands expenses, income and lena-dena', () => {
  const contacts = [{ id: 'p1', name: 'Ramesh Bhaiya' }];
  const cases: Array<[string, string, number | null, string?]> = [
    ['500 sabzi', 'expense', 50_000, 'Ghar ka saman'],
    ['petrol 300', 'expense', 30_000, 'Petrol/Travel'],
    ['bijli bill 1200 bhara', 'expense', 120_000, 'Bijli/Gas/Paani'],
    ['paanch sau khana', 'expense', 50_000, 'Khana-peena'],
    ['salary 30000 aayi', 'income', 3_000_000, 'Salary'],
    ['Ramesh ko 1000 diye', 'diya', 100_000],
    ['Ramesh se 500 liye', 'liya', 50_000],
    ['Ramesh ne 1000 lautaye', 'liya', 100_000],
  ];
  for (const [text, kind, paise, cat] of cases) {
    const r = parseSelfQuick(text, contacts);
    assert.equal(r.kind, kind, text);
    assert.equal(r.amount_paise, paise, text);
    if (cat) assert.equal(r.category, cat, text);
  }
  assert.equal(parseSelfQuick('Ramesh ko 1000 diye', contacts).contact_id, 'p1');
  const unknownPerson = parseSelfQuick('Mohan ko 200 diye', contacts);
  assert.equal(unknownPerson.contact_id, null);
  assert.equal(unknownPerson.contact_name, 'Mohan');
});
