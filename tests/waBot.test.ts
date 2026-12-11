import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';

// A fake WhatsApp (Meta Graph API) that records what the bot sends.
const sent: Array<{ to: string; type: string; text?: string }> = [];
const graph = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    try {
      const j = JSON.parse(body || '{}');
      sent.push({ to: j.to, type: j.type, text: j.text?.body ?? j.template?.components?.[0]?.parameters?.[0]?.text });
    } catch {
      // ignore
    }
    res.setHeader('Content-Type', 'application/json');
    res.end('{"messages":[{"id":"x"}]}');
  });
});
await new Promise<void>((r) => graph.listen(0, r));
const gaddr = graph.address();

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-wa-'));
Object.assign(process.env, {
  DATA_DIR: dataDir,
  SESSION_SECRET: 'test-secret-test-secret-1234',
  ADMIN_EMAIL: 'admin@example.test',
  ADMIN_PASSWORD: 'admin-test-password',
  WHATSAPP_TOKEN: 'tok',
  WHATSAPP_PHONE_NUMBER_ID: '123',
  WHATSAPP_APP_SECRET: 'app-secret',
  WHATSAPP_VERIFY_TOKEN: 'verify-me',
  WHATSAPP_BOT_NUMBER: '919000000001',
  WHATSAPP_GRAPH_URL: `http://127.0.0.1:${typeof gaddr === 'object' && gaddr ? gaddr.port : 0}`,
  CRON_SECRET: 'cron-secret',
});
delete process.env.DATABASE_URL;
delete process.env.GEMINI_API_KEY;

const { app } = await import('../src/server/app');
const { initialCustomers, initialProducts, initialShopProfile } = await import('../src/utils/seedData');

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
  graph.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

async function call(method: string, url: string, body?: unknown, cookie?: string, headers: Record<string, string> = {}) {
  const raw = body === undefined ? undefined : JSON.stringify(body);
  const res = await fetch(base + url, { method, headers: { ...(raw ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: raw });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, json, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
}

const OWNER = '919812345678';
let msgN = 0;
async function whatsapp(text: string, secret = 'app-secret') {
  const payload = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: OWNER, id: `m${++msgN}`, type: 'text', text: { body: text } }] } }] }] });
  const sig = `sha256=${crypto.createHmac('sha256', secret).update(payload).digest('hex')}`;
  const before = sent.length;
  const res = await fetch(`${base}/api/whatsapp/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig }, body: payload });
  return { status: res.status, reply: sent.slice(before).map((s) => s.text).join('\n') };
}

test('WhatsApp Saathi: link with a code, entries with items, unknown customer, undo, report, inbox, cron', async () => {
  // Meta's one-time webhook check
  assert.equal((await call('GET', '/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=42')).json, 42);
  assert.equal((await call('GET', '/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42')).status, 403);

  const v = await call('POST', '/api/auth/signup', { email: 'wa@example.test', password: 'vendor-pass-9', shopName: 'WA Shop', ownerName: 'W' });
  const catalog = initialProducts.map((p) => (p.id === 'maggi-70g' ? { ...p, qty: 6 } : p));
  const data = { profile: { ...initialShopProfile, name: 'WA Shop' }, customers: initialCustomers, transactions: [], reminders: [], catalog, scans: [], reorder: [] };
  assert.equal((await call('PUT', '/api/shop/data', { data }, v.cookie)).status, 200);

  // Not linked yet: the bot explains how to link; forged calls are refused.
  assert.match((await whatsapp('Sharma ji 500 udhaar')).reply, /Settings/);
  assert.equal((await whatsapp('hi', 'wrong-secret')).status, 401);

  const st = await call('GET', '/api/shop/whatsapp', undefined, v.cookie);
  assert.equal(st.json.enabled, true);
  assert.equal(st.json.link, null);
  const code = await call('POST', '/api/shop/whatsapp/code', {}, v.cookie);
  assert.match(code.json.code, /^\d{6}$/);
  assert.match(code.json.url, /wa\.me\/919000000001/);
  assert.match((await whatsapp('JODO 000000')).reply, /galat/i);
  assert.match((await whatsapp(`JODO ${code.json.code}`)).reply, /jud gaya/);
  assert.equal((await call('GET', '/api/shop/whatsapp', undefined, v.cookie)).json.link.phone, OWNER);

  // Entry with catalog items: amount from rates, new balance and stock warning in the reply.
  const r1 = await whatsapp('Sharma ji 2 maggi udhaar');
  assert.match(r1.reply, /udhaar likha/);
  assert.match(r1.reply, /Naya baaki/);
  assert.match(r1.reply, /Maggi.*4/);
  let inbox = (await call('GET', '/api/shop/wa-inbox', undefined, v.cookie)).json.entries;
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].customer_id, 'c-1');
  assert.equal(inbox[0].items[0].qty, 2);
  assert.equal(inbox[0].amount_paise, 2 * (initialProducts.find((p) => p.id === 'maggi-70g')!.price_paise ?? initialProducts.find((p) => p.id === 'maggi-70g')!.mrp_paise!));

  // Unknown customer: the bot asks; "naya" creates the account.
  assert.match((await whatsapp('Gupta ji 300 udhaar')).reply, /nahi mila/);
  assert.match((await whatsapp('naya')).reply, /Gupta ji: ₹300 udhaar likha/);
  // Missing amount: the bot asks how much.
  assert.match((await whatsapp('Sunita Verma ne diye')).reply, /Kitne rupaye/);
  assert.match((await whatsapp('250')).reply, /jama hua/);
  inbox = (await call('GET', '/api/shop/wa-inbox', undefined, v.cookie)).json.entries;
  assert.equal(inbox.length, 3);
  assert.equal(inbox[1].customer_id, 'new:Gupta ji');

  // Undo removes the last entry not yet in the app.
  assert.match((await whatsapp('undo')).reply, /Hata diya/);
  assert.equal((await call('GET', '/api/shop/wa-inbox', undefined, v.cookie)).json.entries.length, 2);

  // Report and stock commands.
  assert.match((await whatsapp('report')).reply, /aaj ki report/);
  assert.match((await whatsapp('stock')).reply, /Maggi/);
  assert.match((await whatsapp('help')).reply, /udhaar/);

  // The app claims entries once.
  const first = inbox[0].id;
  assert.equal((await call('POST', `/api/shop/wa-inbox/${first}/claim`, {}, v.cookie)).json.entry.id, first);
  assert.equal((await call('POST', `/api/shop/wa-inbox/${first}/claim`, {}, v.cookie)).status, 409);

  // 9 pm report: only with the cron secret; sent once a day.
  assert.equal((await call('GET', '/api/cron/daily-report')).status, 401);
  const run = await call('GET', '/api/cron/daily-report', undefined, undefined, { Authorization: 'Bearer cron-secret' });
  assert.equal(run.json.sent, 1);
  assert.equal((await call('GET', '/api/cron/daily-report', undefined, undefined, { Authorization: 'Bearer cron-secret' })).json.sent, 0);

  // Report switch and unlink.
  assert.equal((await call('POST', '/api/shop/whatsapp/report', { on: false }, v.cookie)).status, 200);
  assert.equal((await call('GET', '/api/shop/whatsapp', undefined, v.cookie)).json.link.report, false);
  await call('POST', '/api/shop/whatsapp/unlink', {}, v.cookie);
  assert.match((await whatsapp('report')).reply, /Settings/);
});

test('Testimonials need consent, can be withdrawn; admin sees recovery and voice accuracy numbers', async () => {
  const v = await call('POST', '/api/auth/signup', { email: 'quote@example.test', password: 'vendor-pass-7', shopName: 'Quote Shop', ownerName: 'Q' });
  const day = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
  const tx = (id: string, type: string, amount: number, at: string, extra: Record<string, unknown> = {}) => ({
    id, shop_id: 's', customer_id: 'c-1', type, amount_paise: amount, note: '', source: 'text', confirmed_at: at, created_at: at, ...extra,
  });
  const data = {
    profile: { ...initialShopProfile, name: 'Quote Shop' },
    customers: initialCustomers,
    transactions: [
      tx('t1', 'credit', 100000, day(20)),
      tx('t2', 'payment', 30000, day(2), { source: 'voice', parse_fixed: [] }),
      tx('t3', 'credit', 5000, day(1), { source: 'voice', parse_fixed: ['amount'] }),
    ],
    reminders: [{ id: 'r1', shop_id: 's', customer_id: 'c-1', channel: 'whatsapp', text: 'x', amount_paise: 20000, tone: 'polite', link_opened_at: day(4) }],
    catalog: [], scans: [], reorder: [],
  };
  assert.equal((await call('PUT', '/api/shop/data', { data }, v.cookie)).status, 200);

  // No consent, no save.
  assert.equal((await call('POST', '/api/shop/testimonial', { quote: 'Reminder se paisa jaldi aaya', display_name: 'Q, Quote Shop' }, v.cookie)).status, 400);
  const ok = await call('POST', '/api/shop/testimonial', { quote: 'Reminder se paisa jaldi aaya', display_name: 'Q, Quote Shop', city: 'Delhi', recovered_paise: 20000, consent: true }, v.cookie);
  assert.equal(ok.status, 200);

  const admin = await call('POST', '/api/auth/login', { email: 'admin@example.test', password: 'admin-test-password' });
  const list = await call('GET', '/api/admin/testimonials', undefined, admin.cookie);
  assert.equal(list.json.testimonials.length, 1);
  assert.equal(list.json.testimonials[0].quote, 'Reminder se paisa jaldi aaya');
  // Shops cannot read the admin list.
  assert.ok([401, 403].includes((await call('GET', '/api/admin/testimonials', undefined, v.cookie)).status));

  // The overview counts only the reminder-backed part (capped at the reminder's ₹200) and accuracy 1/2.
  const ov = await call('GET', '/api/admin/overview', undefined, admin.cookie);
  assert.ok(ov.json.recovered_via_reminder_30d_paise_total >= 20000);
  assert.ok(ov.json.voice_checked_30d_total >= 2);

  // Withdraw deletes it.
  assert.equal((await call('DELETE', '/api/shop/testimonial', undefined, v.cookie)).status, 200);
  assert.equal((await call('GET', '/api/admin/testimonials', undefined, admin.cookie)).json.testimonials.length, 0);
});
