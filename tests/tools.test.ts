import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  chhuttaBalances,
  claimTotals,
  depositBalances,
  emiSchedule,
  emiStatus,
  gallaDiff,
  itemsOut,
  jobBalance,
  memberStatus,
  nextJobNumber,
  normalizeTools,
  salarySlip,
  savingsKishtsDue,
  subBalance,
  subMonth,
  subQtyOn,
  type EmiPlan,
  type RepairJob,
  type SavingsScheme,
  type Staff,
  type Subscription,
} from '../src/lib/tools';
import { gstr1, gstr1Csv, shopHealth } from '../src/lib/toolsReports';
import type { Bill } from '../src/types';

const C = '2026-01-01T00:00:00.000Z';

test('date helpers cross month ends', () => {
  assert.equal(addDays('2026-01-30', 3), '2026-02-02');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('emi schedule: last kisht is the remainder; overdue counts only past kishts', () => {
  const plan: EmiPlan = { id: 'e', customer_id: null, customer_name: 'Ramesh', total_paise: 250000, kisht_paise: 100000, every_days: 7, start: '2026-01-01', paid: [], created_at: C };
  const s = emiSchedule(plan);
  assert.deepEqual(s.map((x) => [x.due, x.paise]), [['2026-01-01', 100000], ['2026-01-08', 100000], ['2026-01-15', 50000]]);
  const st = emiStatus({ ...plan, paid: [{ date: '2026-01-01', paise: 100000 }] }, '2026-01-09');
  assert.equal(st.overdue_paise, 100000);
  assert.equal(st.kishts_paid, 1);
  assert.equal(st.next_due, '2026-01-08');
  const done = emiStatus({ ...plan, paid: [{ date: '2026-01-02', paise: 250000 }] }, '2026-03-01');
  assert.equal(done.done, true);
  assert.equal(done.overdue_paise, 0);
});

test('savings: monthly kishts due and payout with bonus', () => {
  const sc: SavingsScheme = { id: 's', name: 'Diwali', kisht_paise: 50000, every: 'month', start: '2026-01-10', maturity: '2026-10-10', bonus_pct: 10, members: [], created_at: C };
  assert.equal(savingsKishtsDue(sc, '2026-01-09'), 0);
  assert.equal(savingsKishtsDue(sc, '2026-01-10'), 1);
  assert.equal(savingsKishtsDue(sc, '2026-03-09'), 2);
  assert.equal(savingsKishtsDue(sc, '2027-01-01'), 10);
  const m = memberStatus(sc, { id: 'm', name: 'Sita', deposits: [{ date: '2026-01-10', paise: 50000 }] }, '2026-02-15');
  assert.equal(m.behind_paise, 50000);
  assert.equal(m.payout_paise, 55000);
});

test('galla, claims, deposits and chhutta balances', () => {
  assert.equal(
    gallaDiff({ id: 'g', date: '2026-01-01', opening_paise: 100000, cash_bills_paise: 500000, cash_collections_paise: 20000, cash_expenses_paise: 30000, taken_out_paise: 100000, actual_paise: 489000, note: '', created_at: C }),
    -1000,
  );
  const ct = claimTotals(
    [
      { id: '1', party: 'HUL', kind: 'scheme', detail: '', amount_paise: 1000, date: '2026-01-01', due: '2026-01-05', status: 'pending', created_at: C },
      { id: '2', party: 'HUL', kind: 'damage', detail: '', amount_paise: 500, date: '2026-01-01', status: 'pending', created_at: C },
      { id: '3', party: 'ITC', kind: 'other', detail: '', amount_paise: 700, date: '2026-01-01', status: 'received', received_paise: 600, created_at: C },
    ],
    '2026-01-10',
  );
  assert.equal(ct.pending_paise, 1500);
  assert.equal(ct.overdue_count, 1);
  assert.equal(ct.received_paise, 600);
  assert.deepEqual(ct.by_party, [{ party: 'HUL', paise: 1500 }]);

  const dep = [
    { id: 'a', customer_name: 'Raju ', item: 'Crate', qty: 3, deposit_paise: 30000, date: '2026-01-01', created_at: C },
    { id: 'b', customer_name: 'raju', item: 'crate', qty: -1, deposit_paise: -10000, date: '2026-01-03', created_at: C },
    { id: 'c', customer_name: 'Mohan', item: 'Bottle', qty: 2, deposit_paise: 0, date: '2026-01-02', created_at: C },
    { id: 'd', customer_name: 'Mohan', item: 'Bottle', qty: -2, deposit_paise: 0, date: '2026-01-04', created_at: C },
  ];
  const bal = depositBalances(dep);
  assert.equal(bal.length, 1);
  assert.equal(bal[0].qty_out, 2);
  assert.equal(bal[0].deposit_held_paise, 20000);
  assert.equal(bal[0].last_date, '2026-01-03');
  assert.deepEqual(itemsOut(dep), [{ item: 'Crate', qty: 2 }]);

  const ch = chhuttaBalances([
    { id: '1', customer_name: 'Asha', paise: 500, note: '', date: '2026-01-01', created_at: C },
    { id: '2', customer_name: 'asha', paise: -200, note: '', date: '2026-01-02', created_at: C },
    { id: '3', customer_name: 'Babu', paise: 300, note: '', date: '2026-01-02', settled: true, created_at: C },
  ]);
  assert.deepEqual(ch, [{ customer_name: 'Asha', paise: 300 }]);
});

test('daily delivery: off days, skips, stop and monthly bill', () => {
  // 2026-01-04 is a Sunday.
  const s: Subscription = { id: 's', customer_name: 'Gupta ji', item: 'Doodh', unit: 'L', qty: 1, rate_paise: 6000, start: '2026-01-01', changes: { '2026-01-02': 0, '2026-01-03': 2 }, off_days: [0], paid: [{ date: '2026-01-05', paise: 10000 }], created_at: C };
  assert.equal(subQtyOn(s, '2025-12-31'), 0);
  assert.equal(subQtyOn(s, '2026-01-02'), 0);
  assert.equal(subQtyOn(s, '2026-01-03'), 2);
  assert.equal(subQtyOn(s, '2026-01-04'), 0);
  const m = subMonth(s, '2026-01', '2026-01-05');
  assert.equal(m.qty, 4); // 1 + 0 + 2 + 0 + 1
  assert.equal(m.amount_paise, 24000);
  assert.equal(subBalance(s, '2026-01-05'), 14000);
  assert.equal(subQtyOn({ ...s, stopped_at: '2026-01-05' }, '2026-01-05'), 0);
});

test('repair job numbers and balance', () => {
  const j: RepairJob = { id: 'j', number: 7, customer_name: 'A', item: 'Phone', problem: '', estimate_paise: 120000, advance_paise: 20000, promised: '2026-01-02', status: 'received', created_at: C };
  assert.equal(nextJobNumber([]), 1);
  assert.equal(nextJobNumber([j, { ...j, number: 3 }]), 8);
  assert.equal(jobBalance(j), 100000);
  assert.equal(jobBalance({ ...j, final_paise: 15000 }), 0);
});

test('salary slip: unmarked days count as present, half days, advances', () => {
  const s: Staff = {
    id: 's', name: 'Raju', monthly_salary_paise: 3100000, attendance: { '2026-01-02': 'A', '2026-01-03': 'H' },
    advances: [{ date: '2026-01-05', paise: 200000 }, { date: '2025-12-30', paise: 99900 }], salary_paid: {}, active: true, created_at: '2025-11-01T00:00:00.000Z',
  };
  const slip = salarySlip(s, '2026-01', '2026-01-31');
  assert.equal(slip.present, 29);
  assert.equal(slip.half, 1);
  assert.equal(slip.absent, 1);
  assert.equal(slip.paid_days, 29.5);
  assert.equal(slip.earned_paise, 2950000);
  assert.equal(slip.payable_paise, 2750000);
  // Joined mid-month and month still running.
  const mid = salarySlip({ ...s, attendance: {}, advances: [], created_at: '2026-01-21T09:00:00.000Z' }, '2026-01', '2026-01-25');
  assert.equal(mid.present, 5);
});

test('normalizeTools fills missing lists', () => {
  const t = normalizeTools({ jobs: [] } as never);
  assert.deepEqual(t.staff, []);
  assert.deepEqual(normalizeTools(null).emis, []);
});

const bill = (over: Partial<Bill>): Bill => ({
  id: 'b', shop_id: 's', number: 'INV-1', kind: 'tax_invoice', date: '2026-01-05T10:00:00.000Z', customer_id: null, customer_name: '',
  items: [{ name: 'Soap', qty: 2, unit: 'pc', rate_paise: 10000, gst_rate: 18 }], prices_include_gst: false,
  taxable_paise: 0, cgst_paise: 0, sgst_paise: 0, round_off_paise: 0, total_paise: 0, payment_mode: 'cash', ...over,
});

test('gstr1: B2B vs B2C, skips cancelled, other months and estimates', () => {
  const g = gstr1(
    [
      bill({}),
      bill({ id: 'b2', number: 'INV-2', customer_gstin: '07abcde1234f1z5', customer_name: 'Sharma Traders' }),
      bill({ id: 'b3', number: 'INV-3', cancelled: true }),
      bill({ id: 'b4', number: 'INV-4', date: '2026-02-01T10:00:00.000Z' }),
      bill({ id: 'b5', number: 'EST-1', kind: 'bill' }),
    ],
    '2026-01',
  );
  assert.equal(g.totals.invoices, 2);
  assert.equal(g.rows.filter((r) => r.section === 'B2B').length, 1);
  assert.equal(g.rows.find((r) => r.section === 'B2B')!.gstin, '07ABCDE1234F1Z5');
  assert.deepEqual(g.b2c_by_rate, [{ rate: 18, taxable_paise: 20000, cgst_paise: 1800, sgst_paise: 1800 }]);
  assert.equal(g.totals.taxable_paise, 40000);
  const csv = gstr1Csv(g);
  assert.match(csv, /INV-2/);
  assert.ok(!csv.includes('INV-3'));
});

test('shop health score is 0..100 with a tip', () => {
  const h = shopHealth({ customers: [], transactions: [], reminders: [], catalog: [], bills: [], today: '2026-01-10' });
  assert.ok(h.score >= 0 && h.score <= 100);
  assert.equal(h.parts.length, 5);
  assert.equal(h.tip.length, 3);
});
