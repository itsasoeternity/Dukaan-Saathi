import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';

// Test-only settings, set before the app module is loaded.
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-test-'));
process.env.DATA_DIR = dataDir;
process.env.ADMIN_EMAIL = 'admin@example.test';
process.env.ADMIN_PASSWORD = 'admin-test-password';
process.env.SESSION_SECRET = 'test-secret-test-secret-1234';
delete process.env.DATABASE_URL;
delete process.env.GEMINI_API_KEY;

const { hashPassword, verifyPassword, signSession, readSession } = await import('../src/server/auth');
const { computeShopStats } = await import('../src/server/stats');
const { app } = await import('../src/server/app');
const { initialCustomers, initialTransactions, initialProducts, initialShopProfile } = await import('../src/utils/seedData');

let server: Server;
let base = '';

before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
});
after(() => {
  server.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

async function call(method: string, url: string, body?: unknown, cookie?: string) {
  const res = await fetch(base + url, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.get('set-cookie');
  return { status: res.status, json: (await res.json()) as Record<string, any>, cookie: setCookie ? setCookie.split(';')[0] : undefined };
}

test('passwords are hashed and verified', () => {
  const h = hashPassword('secret-pass');
  assert.ok(!h.includes('secret-pass'));
  assert.equal(verifyPassword('secret-pass', h), true);
  assert.equal(verifyPassword('wrong-pass', h), false);
});

test('tampered sessions are rejected', () => {
  const token = signSession({ role: 'shop', sub: 'shop_1' });
  assert.equal(readSession(token)?.sub, 'shop_1');
  const [payload, sig] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ role: 'admin', sub: 'admin', exp: 9e9 })).toString('base64url');
  assert.equal(readSession(`${forged}.${sig}`), null);
  assert.equal(readSession(`${payload}.x${sig.slice(1)}`), null);
});

test('admin stats contain no customer names or phone numbers', () => {
  const stats = computeShopStats({
    profile: initialShopProfile,
    customers: initialCustomers,
    transactions: initialTransactions,
    reminders: [],
    catalog: initialProducts,
    scans: [],
    reorder: [],
  });
  const text = JSON.stringify(stats);
  for (const c of initialCustomers) {
    assert.ok(!text.includes(c.name), c.name);
    if (c.phone) assert.ok(!text.includes(c.phone), c.phone);
  }
  assert.equal(stats.customers, initialCustomers.length);
});

test('end to end: admin creates a vendor, vendor syncs, admin sees totals only, vendors are isolated', async () => {
  const bad = await call('POST', '/api/auth/login', { email: 'admin@example.test', password: 'nope' });
  assert.equal(bad.status, 401);

  const admin = await call('POST', '/api/auth/login', { email: 'admin@example.test', password: 'admin-test-password' });
  assert.equal(admin.json.role, 'admin');

  const created = await call('POST', '/api/admin/shops', { email: 'v1@example.test', password: 'vendor-pass-1', name: 'Shop One', owner: 'A' }, admin.cookie);
  assert.equal(created.status, 200);
  assert.equal(created.json.shop.password_hash, undefined);

  const v1 = await call('POST', '/api/auth/login', { email: 'v1@example.test', password: 'vendor-pass-1' });
  assert.equal(v1.json.role, 'shop');
  const v2 = await call('POST', '/api/auth/signup', { email: 'v2@example.test', password: 'vendor-pass-2', shopName: 'Shop Two', ownerName: 'B' });
  assert.equal(v2.json.role, 'shop');

  const data = {
    profile: { ...initialShopProfile, name: 'Shop One' },
    customers: initialCustomers,
    transactions: initialTransactions,
    reminders: [],
    catalog: initialProducts,
    scans: [],
    reorder: [],
  };
  assert.equal((await call('PUT', '/api/shop/data', { data }, v1.cookie)).status, 200);

  // v1 gets its own data back; v2 gets nothing of v1's
  const back1 = await call('GET', '/api/shop/data', undefined, v1.cookie);
  assert.equal(back1.json.data.customers.length, initialCustomers.length);
  const back2 = await call('GET', '/api/shop/data', undefined, v2.cookie);
  assert.equal(back2.json.data, null);

  // vendors cannot use admin routes
  assert.equal((await call('GET', '/api/admin/shops', undefined, v1.cookie)).status, 401);

  // admin sees totals but no customer names or phones
  const list = await call('GET', '/api/admin/shops', undefined, admin.cookie);
  const listText = JSON.stringify(list.json);
  assert.ok(listText.includes('Shop One'));
  for (const c of initialCustomers) assert.ok(!listText.includes(c.name), `admin list leaked ${c.name}`);
  const overview = await call('GET', '/api/admin/overview', undefined, admin.cookie);
  assert.equal(overview.json.shops_total, 2);
  assert.equal(overview.json.customers_total, initialCustomers.length);

  // suspend blocks login and sync
  const id = created.json.shop.id;
  await call('PATCH', `/api/admin/shops/${id}`, { status: 'suspended' }, admin.cookie);
  assert.equal((await call('POST', '/api/auth/login', { email: 'v1@example.test', password: 'vendor-pass-1' })).status, 403);
  assert.equal((await call('PUT', '/api/shop/data', { data }, v1.cookie)).status, 403);

  // password reset and delete
  await call('PATCH', `/api/admin/shops/${id}`, { status: 'active' }, admin.cookie);
  await call('POST', `/api/admin/shops/${id}/password`, { password: 'new-pass-123' }, admin.cookie);
  assert.equal((await call('POST', '/api/auth/login', { email: 'v1@example.test', password: 'new-pass-123' })).status, 200);
  await call('DELETE', `/api/admin/shops/${id}`, undefined, admin.cookie);
  assert.equal((await call('POST', '/api/auth/login', { email: 'v1@example.test', password: 'new-pass-123' })).status, 401);
});

test('AI endpoints need a login; shelf photo without an AI key returns an error, not fake results', async () => {
  assert.equal((await call('POST', '/api/gemini/parse-khata', { text: 'Sharma ji ko 500' })).status, 401);
  const v = await call('POST', '/api/auth/signup', { email: 'v3@example.test', password: 'vendor-pass-3', shopName: 'Shop Three', ownerName: 'C' });
  const shelf = await call('POST', '/api/gemini/analyze-shelf', { imageBase64: 'abc' }, v.cookie);
  assert.equal(shelf.status, 503);
  assert.equal(shelf.json.products, undefined);
});

test('statement link: shows one customer their entries and balance, no phone; wrong or removed key -> 404', async () => {
  const { makeStatementToken } = await import('../src/lib/statement');
  const v = await call('POST', '/api/auth/signup', { email: 'v4@example.test', password: 'vendor-pass-4', shopName: 'Shop Four', ownerName: 'D' });
  const shopId = v.json.shop.id;
  const key = 'a'.repeat(36);
  const customers = initialCustomers.map((c) => (c.id === 'c-1' ? { ...c, statement_key: key } : c));
  const data = { profile: { ...initialShopProfile, name: 'Shop Four' }, customers, transactions: initialTransactions, reminders: [], catalog: [], scans: [], reorder: [] };
  assert.equal((await call('PUT', '/api/shop/data', { data }, v.cookie)).status, 200);

  const ok = await call('GET', `/api/statement/${makeStatementToken(shopId, 'c-1', key)}`);
  assert.equal(ok.status, 200);
  assert.equal(ok.json.customer.name, initialCustomers[0].name);
  assert.equal(ok.json.shop.name, 'Shop Four');
  assert.ok(ok.json.entries.length > 0);
  const text = JSON.stringify(ok.json);
  for (const c of initialCustomers) {
    if (c.phone) assert.ok(!text.includes(c.phone), 'phone leaked');
    if (c.id !== 'c-1') assert.ok(!text.includes(c.name), `other customer leaked: ${c.name}`);
  }

  assert.equal((await call('GET', `/api/statement/${makeStatementToken(shopId, 'c-1', 'b'.repeat(36))}`)).status, 404);
  assert.equal((await call('GET', `/api/statement/${makeStatementToken(shopId, 'c-2', key)}`)).status, 404); // no link for c-2
  // turning the link off
  const off = { ...data, customers: customers.map((c) => ({ ...c, statement_key: null })) };
  await call('PUT', '/api/shop/data', { data: off }, v.cookie);
  assert.equal((await call('GET', `/api/statement/${makeStatementToken(shopId, 'c-1', key)}`)).status, 404);
});

test('bill link: shows one bill without ids or phone; cancelled or wrong key -> 404', async () => {
  const { makeStatementToken } = await import('../src/lib/statement');
  const v = await call('POST', '/api/auth/signup', { email: 'v5@example.test', password: 'vendor-pass-5', shopName: 'Shop Five', ownerName: 'E' });
  const shopId = v.json.shop.id;
  const key = 'c'.repeat(36);
  const bill = {
    id: 'bill-1', shop_id: shopId, number: 'B-0001', kind: 'bill', date: new Date().toISOString(), customer_id: 'c-1',
    customer_name: 'Sharma Ji', items: [{ name: 'Atta', qty: 1, unit: 'bag', rate_paise: 46000, gst_rate: 0 }],
    prices_include_gst: true, taxable_paise: 46000, cgst_paise: 0, sgst_paise: 0, round_off_paise: 0, total_paise: 46000,
    payment_mode: 'udhaar', share_key: key,
  };
  const data = { profile: { ...initialShopProfile, name: 'Shop Five' }, customers: initialCustomers, transactions: [], reminders: [], catalog: [], scans: [], reorder: [], bills: [bill] };
  assert.equal((await call('PUT', '/api/shop/data', { data }, v.cookie)).status, 200);
  const ok = await call('GET', `/api/bill/${makeStatementToken(shopId, 'bill-1', key)}`);
  assert.equal(ok.status, 200);
  assert.equal(ok.json.bill.number, 'B-0001');
  assert.equal(ok.json.bill.share_key, undefined);
  assert.equal(ok.json.bill.customer_id, undefined);
  for (const c of initialCustomers) if (c.phone) assert.ok(!JSON.stringify(ok.json).includes(c.phone));
  assert.equal((await call('GET', `/api/bill/${makeStatementToken(shopId, 'bill-1', 'd'.repeat(36))}`)).status, 404);
  await call('PUT', '/api/shop/data', { data: { ...data, bills: [{ ...bill, cancelled: true }] } }, v.cookie);
  assert.equal((await call('GET', `/api/bill/${makeStatementToken(shopId, 'bill-1', key)}`)).status, 404);
});

test('join QR: customer sends details, owner sees them, wrong or renewed key -> 404, owner clears them', async () => {
  const { makeStatementToken } = await import('../src/lib/statement');
  const owner = await call('POST', '/api/auth/signup', { email: 'join@example.test', password: 'vendor-pass-9', shopName: 'Join Shop', ownerName: 'J' });
  const shopId = owner.json.shop.id as string;
  const key = 'a'.repeat(36);
  const base = { profile: { ...initialShopProfile, id: shopId, name: 'Join Shop', join_key: key }, customers: [], transactions: [], reminders: [], catalog: [], scans: [], reorder: [] };
  assert.equal((await call('PUT', '/api/shop/data', { data: base }, owner.cookie)).status, 200);
  const token = makeStatementToken(shopId, 'join', key);

  assert.equal((await call('GET', `/api/join/${token}`)).json.shop.name, 'Join Shop');
  assert.equal((await call('GET', `/api/join/${makeStatementToken(shopId, 'join', 'b'.repeat(36))}`)).status, 404);
  // a customer statement token for the same shop is not a join token
  assert.equal((await call('GET', `/api/join/${makeStatementToken(shopId, 'cust_1', key)}`)).status, 404);

  assert.equal((await call('POST', `/api/join/${token}`, { name: 'Ravi', phone: '98123 45670' })).status, 400, 'consent required');
  assert.equal((await call('POST', `/api/join/${token}`, { name: 'Ravi', phone: '12345', consent: true })).status, 400, 'bad phone');
  const ok = await call('POST', `/api/join/${token}`, { name: 'Ravi', phone: '+91 98123 45670', email: 'ravi@example.test', consent: true, marketing: true, amount: 250 });
  assert.equal(ok.status, 200);
  const again = await call('POST', `/api/join/${token}`, { name: 'Ravi', phone: '9812345670', consent: true });
  assert.equal(again.json.already, true);

  assert.equal((await call('GET', '/api/shop/joins')).status, 401);
  const list = await call('GET', '/api/shop/joins', undefined, owner.cookie);
  assert.equal(list.json.joins.length, 1);
  const j = list.json.joins[0];
  assert.equal(j.phone, '9812345670');
  assert.equal(j.amount_paise, 25000);
  assert.equal(j.marketing_opt_in, true);

  // another shop can't see them
  const other = await call('POST', '/api/auth/signup', { email: 'join2@example.test', password: 'vendor-pass-8', shopName: 'Other', ownerName: 'O' });
  assert.equal((await call('GET', '/api/shop/joins', undefined, other.cookie)).json.joins.length, 0);
  await call('POST', '/api/shop/joins/done', { ids: [j.id] }, other.cookie);
  assert.equal((await call('GET', '/api/shop/joins', undefined, owner.cookie)).json.joins.length, 1);

  // admin-made QR works too; vendor can't make one; renew kills the old admin link
  assert.ok([401, 403].includes((await call('POST', `/api/admin/shops/${shopId}/join-qr`, {}, owner.cookie)).status));
  const adm = await call('POST', '/api/auth/login', { email: 'admin@example.test', password: 'admin-test-password' });
  const q1 = await call('POST', `/api/admin/shops/${shopId}/join-qr`, {}, adm.cookie);
  assert.equal(q1.status, 200);
  const t1 = String(q1.json.url).split('/').pop()!;
  assert.equal((await call('GET', `/api/join/${t1}`)).json.shop.name, 'Join Shop');
  const q2 = await call('POST', `/api/admin/shops/${shopId}/join-qr`, { renew: true }, adm.cookie);
  assert.notEqual(q2.json.url, q1.json.url);
  assert.equal((await call('GET', `/api/join/${t1}`)).status, 404);
  assert.equal((await call('GET', `/api/join/${token}`)).status, 200, 'old printed vendor QR still works');

  // login can carry the shop data in one round trip
  const li = await call('POST', '/api/auth/login', { email: 'join@example.test', password: 'vendor-pass-9', include_data: true });
  assert.equal(li.json.data.profile.name, 'Join Shop');

  // fake-looking numbers are refused
  assert.equal((await call('POST', `/api/join/${token}`, { name: 'X', phone: '9999999999', consent: true })).status, 400);
  assert.equal((await call('POST', `/api/join/${token}`, { name: 'X', phone: '9876543210', consent: true })).status, 400);

  // only one device can take a request; another shop can't
  assert.equal((await call('POST', `/api/shop/joins/${j.id}/claim`, {}, other.cookie)).status, 409);
  const claim = await call('POST', `/api/shop/joins/${j.id}/claim`, {}, owner.cookie);
  assert.equal(claim.json.join.name, 'Ravi');
  assert.equal((await call('POST', `/api/shop/joins/${j.id}/claim`, {}, owner.cookie)).status, 409);
  assert.equal((await call('GET', '/api/shop/joins', undefined, owner.cookie)).json.joins.length, 0);
  // still visible for the phone notification text
  assert.equal((await call('GET', '/api/shop/joins/recent', undefined, owner.cookie)).json.joins[0].name, 'Ravi');
  assert.equal((await call('GET', '/api/shop/joins/recent', undefined, other.cookie)).json.joins.length, 0);

  // push: only real browser push services are accepted
  const pushKey = await call('GET', '/api/push/key');
  assert.match(pushKey.json.key, /^[A-Za-z0-9_-]{80,90}$/);
  const keys = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) };
  assert.equal((await call('POST', '/api/shop/push/subscribe', { subscription: { endpoint: 'http://169.254.169.254/x', keys } }, owner.cookie)).status, 400);
  assert.equal((await call('POST', '/api/shop/push/subscribe', { subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys } }, owner.cookie)).status, 200);

  // new QR: the old one stops
  await call('PUT', '/api/shop/data', { data: { ...base, profile: { ...base.profile, join_key: 'c'.repeat(36) } } }, owner.cookie);
  assert.equal((await call('GET', `/api/join/${token}`)).status, 404);
});

test('VAPID JWT is a valid ES256 signature and OTP signatures check number, code and expiry', async () => {
  const crypto = await import('node:crypto');
  const { vapidJwt } = await import('../src/server/push');
  const { otpSignature, otpValid, looksFake } = await import('../src/server/join');
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const keys = { publicKey: ecdh.getPublicKey().toString('base64url'), privateKey: ecdh.getPrivateKey().toString('base64url') };
  const jwt = vapidJwt('https://fcm.googleapis.com', keys, 'https://example.test');
  const [h, b, sig] = jwt.split('.');
  const pub = ecdh.getPublicKey();
  const key = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') }, format: 'jwk' });
  assert.ok(crypto.verify('sha256', Buffer.from(`${h}.${b}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
  assert.equal(JSON.parse(Buffer.from(b, 'base64url').toString()).aud, 'https://fcm.googleapis.com');

  const exp = Date.now() + 60_000;
  const s = otpSignature('shop_1', '9812345670', '123456', exp);
  assert.equal(otpValid('shop_1', '9812345670', '123456', exp, s), true);
  assert.equal(otpValid('shop_1', '9812345670', '123457', exp, s), false);
  assert.equal(otpValid('shop_1', '9812345671', '123456', exp, s), false);
  assert.equal(otpValid('shop_2', '9812345670', '123456', exp, s), false);
  assert.equal(otpValid('shop_1', '9812345670', '123456', exp, s, exp + 1), false);
  assert.equal(looksFake('9999999999'), true);
  assert.equal(looksFake('9898989898'), true);
  assert.equal(looksFake('9000000001'), true);
  assert.equal(looksFake('9812345670'), false);
});

test('paid app: 2-day trial, then locked until a UTR payment approved by admin unlocks premium', async () => {
  const admin = await call('POST', '/api/auth/login', { email: 'admin@example.test', password: 'admin-test-password' });
  const v = await call('POST', '/api/auth/signup', { email: 'paid@example.test', password: 'vendor-pass-9', shopName: 'Paid Shop', ownerName: 'P' });
  assert.equal(v.json.shop.access.state, 'trial');
  assert.equal(v.json.shop.access.days_left, 2);
  const id = v.json.shop.id;
  const data = { profile: { ...initialShopProfile, name: 'Paid Shop', business_type: 'medical' }, customers: [], transactions: [], reminders: [], catalog: initialProducts, scans: [], reorder: [] };
  assert.equal((await call('PUT', '/api/shop/data', { data }, v.cookie)).status, 200);

  // Trial over: the app is locked. Data can still be read (kept safe), but nothing new saves and no AI runs.
  await call('POST', `/api/admin/shops/${id}/trial`, { days: 0 }, admin.cookie);
  const me = await call('GET', '/api/auth/me', undefined, v.cookie);
  assert.equal(me.json.shop.access.state, 'expired');
  assert.equal(me.json.shop.access.allowed, false);
  assert.equal((await call('GET', '/api/shop/data', undefined, v.cookie)).status, 200);
  const put = await call('PUT', '/api/shop/data', { data }, v.cookie);
  assert.equal(put.status, 402);
  assert.equal(put.json.code, 'PREMIUM_REQUIRED');
  assert.equal((await call('POST', '/api/gemini/parse-khata', { text: 'Sharma ji ko 500 udhaar', customers: [] }, v.cookie)).status, 402);
  assert.equal((await call('POST', '/api/gemini/parse-khata', { audioBase64: 'AAAA', customers: [] }, v.cookie)).status, 402);
  assert.equal((await call('POST', '/api/gemini/analyze-shelf', { imageBase64: 'AAAA' }, v.cookie)).status, 402);

  // The shop sees prices and reports a payment; bad or duplicate UTRs are refused.
  const billing = await call('GET', '/api/billing', undefined, v.cookie);
  assert.equal(billing.json.config.trial_days, 2);
  assert.ok(billing.json.config.yearly_inr > billing.json.config.monthly_inr);
  assert.equal((await call('POST', '/api/billing/request', { plan: 'yearly', utr: '12' }, v.cookie)).status, 400);
  const req = await call('POST', '/api/billing/request', { plan: 'yearly', utr: '4123 4567 8901' }, v.cookie);
  assert.equal(req.status, 200);
  assert.equal(req.json.payment.utr, '412345678901');
  assert.equal((await call('POST', '/api/billing/request', { plan: 'yearly', utr: '412345678901' }, v.cookie)).status, 409);
  // Only the admin can approve.
  assert.equal((await call('POST', `/api/admin/payments/${req.json.payment.id}`, { action: 'approve' }, v.cookie)).status, 401);

  const pays = await call('GET', '/api/admin/payments', undefined, admin.cookie);
  assert.equal(pays.json.payments[0].shop_name, 'Paid Shop');
  const ok = await call('POST', `/api/admin/payments/${req.json.payment.id}`, { action: 'approve' }, admin.cookie);
  assert.equal(ok.json.payment.status, 'approved');
  assert.equal((await call('POST', `/api/admin/payments/${req.json.payment.id}`, { action: 'approve' }, admin.cookie)).status, 409);
  const after = await call('GET', '/api/auth/me', undefined, v.cookie);
  assert.equal(after.json.shop.access.state, 'premium');
  assert.ok(after.json.shop.access.days_left >= 364);
  assert.equal((await call('PUT', '/api/shop/data', { data }, v.cookie)).status, 200);

  // Admin detail view: business numbers, no customer data; revenue in the overview.
  const detail = await call('GET', `/api/admin/shops/${id}`, undefined, admin.cookie);
  assert.equal(detail.json.profile.business_type, 'medical');
  assert.equal(detail.json.shop.stats.products, initialProducts.length);
  assert.equal(detail.json.payments.length, 1);
  const ov = await call('GET', '/api/admin/overview', undefined, admin.cookie);
  assert.ok(ov.json.revenue_approved_inr > 0);
  assert.ok(ov.json.access.premium >= 1);

  // Admin locks premium again, then unlocks by hand; disable blocks login.
  await call('DELETE', `/api/admin/shops/${id}/premium`, undefined, admin.cookie);
  assert.equal((await call('PUT', '/api/shop/data', { data }, v.cookie)).status, 402);
  assert.equal((await call('POST', '/api/gemini/analyze-shelf', { imageBase64: 'AAAA' }, v.cookie)).status, 402);
  const granted = await call('POST', `/api/admin/shops/${id}/premium`, { months: 'lifetime' }, admin.cookie);
  assert.equal(granted.json.shop.access.state, 'premium');
  assert.equal((await call('POST', `/api/admin/shops/${id}/premium`, { months: 5 }, admin.cookie)).status, 400);
  await call('PATCH', `/api/admin/shops/${id}`, { status: 'suspended' }, admin.cookie);
  assert.equal((await call('POST', '/api/auth/login', { email: 'paid@example.test', password: 'vendor-pass-9' })).status, 403);
});

test('admin sets the premium UPI ID, help number and prices from the panel; shops see them', async () => {
  const admin = await call('POST', '/api/auth/login', { email: 'admin@example.test', password: 'admin-test-password' });
  const v = await call('POST', '/api/auth/signup', { email: 'upi@example.test', password: 'vendor-pass-7', shopName: 'UPI Shop', ownerName: 'U' });
  assert.equal((await call('GET', '/api/billing', undefined, v.cookie)).json.config.upi_id, '');
  const bad = await call('PUT', '/api/admin/billing-settings', { upi_id: 'not a upi', upi_name: 'X', support_whatsapp: '', monthly_inr: 299, yearly_inr: 2499 }, admin.cookie);
  assert.equal(bad.status, 400);
  assert.equal((await call('PUT', '/api/admin/billing-settings', { upi_id: 'owner@okaxis', upi_name: 'DS', support_whatsapp: '9000012345', monthly_inr: 0, yearly_inr: 1 }, admin.cookie)).status, 400);
  assert.equal((await call('PUT', '/api/admin/billing-settings', { upi_id: 'owner@okaxis' }, v.cookie)).status, 401);
  const ok = await call('PUT', '/api/admin/billing-settings', { upi_id: 'owner@okaxis', upi_name: 'DS', support_whatsapp: '+91 90000 12345', monthly_inr: 199, yearly_inr: 1999 }, admin.cookie);
  assert.equal(ok.status, 200);
  const cfg = (await call('GET', '/api/billing', undefined, v.cookie)).json.config;
  assert.equal(cfg.upi_id, 'owner@okaxis');
  assert.equal(cfg.support_whatsapp, '9000012345');
  assert.equal(cfg.monthly_inr, 199);
  const req = await call('POST', '/api/billing/request', { plan: 'monthly', utr: '512345678901' }, v.cookie);
  assert.equal(req.json.payment.amount_inr, 199);
});

test('personal accounts: signup without a shop name, personal price, switch to a shop account', async () => {
  const admin = await call('POST', '/api/auth/login', { email: 'admin@example.test', password: 'admin-test-password' });
  const p = await call('POST', '/api/auth/signup', { email: 'me@example.test', password: 'personal-pass-1', shopName: '', ownerName: 'Sharma ji', kind: 'personal' });
  assert.equal(p.status, 200);
  assert.equal(p.json.shop.kind, 'personal');
  assert.equal(p.json.shop.name, 'Sharma ji');
  assert.equal((await call('POST', '/api/auth/signup', { email: 'x@example.test', password: 'personal-pass-1', shopName: '', ownerName: '', kind: 'personal' })).status, 400);
  // Accounts made without a kind stay shop accounts.
  const s = await call('POST', '/api/admin/shops', { email: 'shopkind@example.test', password: 'vendor-pass-1', name: 'Kind Shop', owner: 'K' }, admin.cookie);
  assert.equal(s.json.shop.kind, 'shop');

  const billing = await call('GET', '/api/billing', undefined, p.cookie);
  assert.equal(billing.json.config.personal_monthly_inr, 99);
  const pay = await call('POST', '/api/billing/request', { plan: 'monthly', utr: '7731 9902 4410' }, p.cookie);
  assert.equal(pay.status, 200);
  assert.equal(pay.json.payment.amount_inr, 99);
  assert.equal(pay.json.payment.kind, 'personal');

  // Approved personal premium: moving to the (dearer) shop plan goes through support.
  await call('POST', `/api/admin/payments/${pay.json.payment.id}`, { action: 'approve' }, admin.cookie);
  assert.equal((await call('POST', '/api/shop/kind', { kind: 'shop', shopName: 'Sharma Store' }, p.cookie)).status, 409);
  // The admin can change it.
  const patched = await call('PATCH', `/api/admin/shops/${p.json.shop.id}`, { kind: 'shop' }, admin.cookie);
  assert.equal(patched.json.shop.kind, 'shop');

  // During the trial the user can switch themselves.
  await call('POST', '/api/admin/shops', { email: 'me2@example.test', password: 'personal-pass-2', name: '', owner: 'Verma ji', kind: 'personal' }, admin.cookie);
  const q = await call('POST', '/api/auth/login', { email: 'me2@example.test', password: 'personal-pass-2' });
  assert.equal(q.json.shop.kind, 'personal');
  const sw = await call('POST', '/api/shop/kind', { kind: 'shop', shopName: 'Verma Kirana' }, q.cookie);
  assert.equal(sw.status, 200);
  assert.equal(sw.json.shop.kind, 'shop');
  assert.equal(sw.json.shop.name, 'Verma Kirana');
});
