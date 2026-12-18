import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  emiSchedule,
  emiStatus,
  gallaDiff,
  memberStatus,
  normalizeTools,
  savingsKishtsDue,
  type EmiPlan,
  type SavingsScheme,
} from '../src/lib/tools';
import { shopHealth } from '../src/lib/toolsReports';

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

test('galla: actual minus expected cash', () => {
  assert.equal(
    gallaDiff({ id: 'g', date: '2026-01-01', opening_paise: 100000, cash_bills_paise: 500000, cash_collections_paise: 20000, cash_expenses_paise: 30000, taken_out_paise: 100000, actual_paise: 489000, note: '', created_at: C }),
    -1000,
  );
});

test('normalizeTools fills missing lists', () => {
  const t = normalizeTools({ emis: [], staff: [{}] } as never);
  assert.deepEqual(Object.keys(t).sort(), ['emis', 'galla', 'savings']);
  assert.deepEqual(normalizeTools(null).emis, []);
});

test('shop health score is 0..100 with a tip', () => {
  const h = shopHealth({ customers: [], transactions: [], reminders: [], catalog: [], bills: [], today: '2026-01-10' });
  assert.ok(h.score >= 0 && h.score <= 100);
  assert.equal(h.parts.length, 5);
  assert.equal(h.tip.length, 3);
});
