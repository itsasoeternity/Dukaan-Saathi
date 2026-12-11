import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAccuracy, recoveryStats } from '../src/lib/recovery';

const at = (d: string) => `2026-12-${d}T10:00:00.000Z`;
const from = new Date('2026-12-01T00:00:00Z');
const to = new Date('2027-01-01T00:00:00Z');

test('payments within 7 days of a reminder count, capped at what the reminder asked for', () => {
  const txs = [
    { customer_id: 'a', type: 'payment', amount_paise: 50000, confirmed_at: at('05') }, // reminder on 03 for 30000
    { customer_id: 'b', type: 'payment', amount_paise: 10000, confirmed_at: at('20') }, // reminder on 05: too old
    { customer_id: 'c', type: 'payment', amount_paise: 7000, confirmed_at: at('10') }, // no reminder
    { customer_id: 'a', type: 'payment', amount_paise: 2000, confirmed_at: at('06'), reward: true }, // reward, not money in
    { customer_id: 'a', type: 'payment', amount_paise: 9000, confirmed_at: at('07'), book: 'self' }, // owner's own book
  ];
  const reminders = [
    { customer_id: 'a', amount_paise: 30000, link_opened_at: at('03') },
    { customer_id: 'b', amount_paise: 10000, link_opened_at: at('05') },
  ];
  const s = recoveryStats(txs, reminders, from, to);
  assert.equal(s.recovered_paise, 67000);
  assert.equal(s.via_reminder_paise, 30000);
  assert.equal(s.via_reminder_customers, 1);
  assert.equal(s.reminders_sent, 2);
  assert.equal(s.rewards_paise, 2000);
});

test('a payment before the reminder does not count', () => {
  const s = recoveryStats(
    [{ customer_id: 'a', type: 'payment', amount_paise: 5000, confirmed_at: at('02') }],
    [{ customer_id: 'a', amount_paise: 5000, link_opened_at: at('03') }],
    from,
    to,
  );
  assert.equal(s.via_reminder_paise, 0);
});

test('accuracy counts only measured voice/typed entries', () => {
  const a = parseAccuracy([
    { customer_id: 'a', type: 'credit', amount_paise: 1, confirmed_at: at('02'), source: 'voice', parse_fixed: [] },
    { customer_id: 'a', type: 'credit', amount_paise: 1, confirmed_at: at('02'), source: 'voice', parse_fixed: ['customer'] },
    { customer_id: 'a', type: 'credit', amount_paise: 1, confirmed_at: at('02'), source: 'text', parse_fixed: [] },
    { customer_id: 'a', type: 'credit', amount_paise: 1, confirmed_at: at('02'), source: 'manual' },
    { customer_id: 'a', type: 'credit', amount_paise: 1, confirmed_at: at('02'), source: 'voice' },
  ]);
  assert.deepEqual(a, { voice: { ok: 1, total: 2 }, text: { ok: 1, total: 1 } });
});
