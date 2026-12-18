import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailyBudgetView, findSubscriptions, fixedMonthly, guessMonthlyIncome, spendable } from '../src/lib/dailyBudget';
import { guessCategory, parseBankSms } from '../src/lib/upiSms';
import type { RecurringBill, Transaction } from '../src/types';

let n = 0;
const tx = (at: Date, paise: number, over: Partial<Transaction> = {}): Transaction => ({
  id: `t${n++}`, shop_id: 's', customer_id: null, type: 'expense', amount_paise: paise, note: 'x', source: 'text', confirmed_at: at.toISOString(), book: 'self', category: 'Other', ...over,
});
const at = (d: number, h = 10, m = 11) => new Date(2026, m, d, h); // December 2026 (31 days)
const S = { income_paise: 3100000, save_paise: 0, set_at: '' }; // ₹31,000 -> ₹1,000 a day

test('daily budget: the example — coffee, Swiggy, cab', () => {
  const v = dailyBudgetView(S, [], [tx(at(1, 9), 20000, { note: 'Coffee' }), tx(at(1, 13), 45000, { note: 'Swiggy' }), tx(at(1, 19), 30000, { note: 'Cab' })], at(1, 21));
  assert.equal(v.base_paise, 100000);
  assert.equal(v.budget_today_paise, 100000);
  assert.deepEqual(v.today_items.map((i) => i.left_after_paise), [80000, 35000, 5000]);
  assert.equal(v.left_today_paise, 5000);
  assert.equal(v.yesterday, null);
});

test('daily budget: saved money moves to tomorrow, overspending cuts it', () => {
  const t = [tx(at(1), 60000), tx(at(2), 150000)];
  const d2 = dailyBudgetView(S, [], t, at(2, 22));
  assert.equal(d2.budget_today_paise, 140000); // 1000 + 400 saved yesterday
  assert.equal(d2.yesterday?.saved_paise, 40000);
  const d3 = dailyBudgetView(S, [], t, at(3, 8));
  assert.equal(d3.budget_today_paise, 90000); // overspent 100 on day 2
  assert.equal(d3.yesterday?.saved_paise, -10000);
  assert.equal(d3.streak, 0);
  assert.equal(d3.left_month_paise, 3100000 - 210000);
});

test('daily budget: fixed bills and savings come out first; bill payments do not count as daily spending', () => {
  const bills: RecurringBill[] = [
    { id: 'rb1', title: 'Rent', amount_paise: 1000000, category: 'Ghar ka saman', frequency: 'monthly', next_due: '2026-12-05', last_paid_at: null, active: true },
    { id: 'rb2', title: 'LIC', amount_paise: 1200000, category: 'EMI/Loan', frequency: 'yearly', next_due: '2027-03-01', last_paid_at: null, active: true },
  ];
  assert.equal(fixedMonthly(bills), 1100000);
  assert.equal(spendable({ income_paise: 5000000, save_paise: 800000, set_at: '' }, bills), 3100000);
  const v = dailyBudgetView({ income_paise: 5000000, save_paise: 800000, set_at: '' }, bills, [tx(at(5), 1000000, { bill_id: 'rb1' }), tx(at(5), 5000)], at(5, 12));
  assert.equal(v.spent_today_paise, 5000);
  assert.equal(v.budget_today_paise, 500000);
  // Shop entries and income never count.
  const w = dailyBudgetView(S, [], [tx(at(1), 9999, { book: undefined }), tx(at(1), 9999, { type: 'income' })], at(1));
  assert.equal(w.spent_today_paise, 0);
});

test('streak counts days within budget up to yesterday', () => {
  const v = dailyBudgetView(S, [], [tx(at(1), 50000), tx(at(2), 120000), tx(at(3), 90000), tx(at(4), 100000)], at(5));
  assert.equal(v.streak, 4);
});

test('set up mid-month: counts from that day with that share of the money', () => {
  const v = dailyBudgetView({ ...S, set_at: at(12, 9).toISOString() }, [], [tx(at(3), 500000), tx(at(12), 30000)], at(12, 20));
  assert.equal(v.budget_today_paise, 100000);
  assert.equal(v.spent_today_paise, 30000);
  assert.equal(v.yesterday, null);
  assert.equal(v.streak, 0);
  assert.equal(v.days_left, 20);
  assert.equal(v.left_month_paise, 2000000 - 30000);
});

test('income guess uses this month, else last month', () => {
  const inc = (d: Date, p: number) => tx(d, p, { type: 'income', category: 'Salary' });
  assert.equal(guessMonthlyIncome([inc(new Date(2026, 10, 1), 4000000)], at(3)), 4000000);
  assert.equal(guessMonthlyIncome([inc(new Date(2026, 10, 1), 4000000), inc(at(1), 5000000)], at(3)), 5000000);
});

test('subscription finder: same amount once a month, not daily chai', () => {
  const t = [
    tx(new Date(2026, 9, 5), 19900, { note: 'Netflix' }),
    tx(new Date(2026, 10, 5), 19900, { note: 'Netflix' }),
    tx(new Date(2026, 11, 5), 19900, { note: 'Netflix' }),
    ...[1, 2, 3, 4].map((d) => tx(new Date(2026, 11, d), 2000, { note: 'Chai' })),
    ...[1, 2].map((d) => tx(new Date(2026, 10, d), 2000, { note: 'Chai' })),
  ];
  const h = findSubscriptions(t, [], at(10));
  assert.deepEqual(h.map((x) => [x.title, x.amount_paise, x.months, x.next_due]), [['Netflix', 19900, 3, '2027-01-05']]);
  const bills: RecurringBill[] = [{ id: 'b', title: 'netflix', amount_paise: 19900, category: 'Subscription', frequency: 'monthly', next_due: '2027-01-05', last_paid_at: null, active: true }];
  assert.equal(findSubscriptions(t, bills, at(10)).length, 0);
});

test('bank SMS: debit, credit, skips OTP / requests, de-duplicates', () => {
  const sms = `Rs.450.00 debited from A/c XX1234 on 12-12-26 to VPA swiggy@icici. UPI Ref No 634512345678.

Sent Rs.200.00
From HDFC Bank A/C *1234
To STARBUCKS COFFEE
On 12/12/26
Ref 634512345679

INR 300.00 debited from A/c no. XX1234 on 12-Dec-26. Info: UPI/P2M/634512345670/UBER INDIA. Avl bal INR 5,000.00

Rs 50,000.00 credited to A/c XX1234 on 01-12-26 by NEFT - ACME PVT LTD SALARY. Avl Bal Rs 60,000

Your OTP for txn of Rs 500 is 123456

Rahul has requested money of Rs 300 from you on Google Pay

Rs.450.00 debited from A/c XX1234 on 12-12-26 to VPA swiggy@icici. UPI Ref No 634512345678.`;
  const r = parseBankSms(sms);
  assert.deepEqual(
    r.map((x) => [x.kind, x.amount_paise, x.merchant, x.date, x.category]),
    [
      ['debit', 45000, 'Swiggy', '2026-12-12', 'Khana-peena'],
      ['debit', 20000, 'Starbucks Coffee', '2026-12-12', 'Khana-peena'],
      ['debit', 30000, 'Uber India', '2026-12-12', 'Petrol/Travel'],
      ['credit', 5000000, 'Acme PVT LTD Salary', '2026-12-01', 'Salary'],
    ],
  );
  assert.equal(r[0].ref, '634512345678');
  assert.equal(guessCategory('Netflix'), 'Subscription');
  assert.equal(guessCategory('Jio prepaid'), 'Phone/Internet');
  assert.equal(parseBankSms('hello').length, 0);
});
