import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanUtr, computeAccess, extendPremium, LIFETIME } from '../src/lib/access';

const now = new Date('2026-12-07T12:00:00Z');
const created = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * 3_600_000).toISOString();

test('2-day trial from signup, then locked; premium and suspension win', () => {
  assert.equal(computeAccess({ status: 'active', created_at: created(1) }, now).state, 'trial');
  assert.equal(computeAccess({ status: 'active', created_at: created(1) }, now).days_left, 2);
  assert.equal(computeAccess({ status: 'active', created_at: created(47) }, now).days_left, 1);
  const expired = computeAccess({ status: 'active', created_at: created(49) }, now);
  assert.equal(expired.state, 'expired');
  assert.equal(expired.allowed, false);
  assert.equal(computeAccess({ status: 'active', created_at: created(500), premium_until: '2027-01-07T12:00:00Z' }, now).state, 'premium');
  assert.equal(computeAccess({ status: 'active', created_at: created(500), premium_until: '2026-12-01T00:00:00Z' }, now).state, 'expired');
  assert.equal(computeAccess({ status: 'suspended', created_at: created(1), premium_until: LIFETIME }, now).allowed, false);
  assert.equal(computeAccess({ status: 'active', created_at: created(500), premium_until: LIFETIME }, now).days_left, null);
  // An explicit trial end (set by the admin) overrides the default.
  assert.equal(computeAccess({ status: 'active', created_at: created(500), trial_ends_at: '2026-12-10T00:00:00Z' }, now).state, 'trial');
});

test('renewals add to the remaining premium; lifetime stays lifetime', () => {
  assert.equal(extendPremium(null, 1, now).slice(0, 10), '2027-01-07');
  assert.equal(extendPremium('2027-02-01T00:00:00.000Z', 12, now).slice(0, 10), '2028-02-01');
  assert.equal(extendPremium('2026-01-01T00:00:00.000Z', 1, now).slice(0, 10), '2027-01-07');
  assert.equal(extendPremium(LIFETIME, 1, now), LIFETIME);
  assert.equal(extendPremium(null, 'lifetime', now), LIFETIME);
});

test('UTR cleanup', () => {
  assert.equal(cleanUtr(' 4123 4567 8901 '), '412345678901');
  assert.equal(cleanUtr('t2412abc99'), 'T2412ABC99');
  assert.equal(cleanUtr('123'), null);
  assert.equal(cleanUtr('12-34-56-78-90'), null);
});
