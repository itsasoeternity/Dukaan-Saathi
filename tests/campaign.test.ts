import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockedReason, messageFor, parseContactsCsv, parseVcf, renderTemplate, STOP_LINE, templateVariables, toMetaTemplate, indianMobile, campaignStatus, campaignReportCsv } from '../src/lib/campaign';
import { mergeDetections } from '../src/lib/shelf';
import type { Customer } from '../src/types';

const cust = (over: Partial<Customer> = {}): Customer => ({
  id: 'c1', shop_id: 's', name: 'Ramesh', phone: '9876543210', consent_given_at: '2026-01-01', note: '', created_at: '2026-01-01', avatar_color: '', ...over,
} as Customer);

test('renderTemplate fills variables and keeps unknown ones visible', () => {
  assert.equal(renderTemplate('Hi {naam}, {Dukaan} {oops}', { naam: 'Ravi', dukaan: 'Sharma' }), 'Hi Ravi, Sharma {oops}');
  assert.deepEqual(templateVariables('{naam} {baaki} {naam} {pay_link}'), ['naam', 'baaki', 'pay_link']);
});

test('messageFor adds the STOP line only to offers', () => {
  const ctx = { shopName: 'Sharma Kirana', owner: '', balancePaise: 125000, payLink: 'L' };
  const offer = messageFor('Namaste {naam}, {dukaan}', 'offer', cust(), ctx);
  assert.ok(offer.startsWith('Namaste Ramesh, Sharma Kirana'));
  assert.ok(offer.endsWith(STOP_LINE));
  const due = messageFor('{naam}: {baaki} — {owner}', 'due', cust(), ctx);
  assert.match(due, /Ramesh: ₹1,250(\.00)? — Sharma Kirana/);
  assert.ok(!due.includes('STOP'));
});

test('blockedReason enforces consent, offer opt-in and dues', () => {
  assert.ok(blockedReason(cust({ consent_given_at: null }), 'info', 0));
  assert.ok(blockedReason(cust({ phone: '' }), 'due', 500));
  assert.ok(blockedReason(cust(), 'offer', 0));
  assert.equal(blockedReason(cust({ marketing_opt_in: true }), 'offer', 0), null);
  assert.ok(blockedReason(cust(), 'due', 0));
  assert.equal(blockedReason(cust(), 'due', 100), null);
  assert.equal(blockedReason(cust(), 'info', 0), null);
});

test('contacts: VCF and CSV import keep valid Indian mobiles, once each', () => {
  const vcf = 'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Ravi Kumar\r\nTEL;TYPE=CELL:+91 98765-43210\r\nEND:VCARD\r\nBEGIN:VCARD\r\nN:Verma;Sunita;;;\r\nitem1.TEL:09812345678\r\nEND:VCARD\r\nBEGIN:VCARD\r\nFN:Landline\r\nTEL:0112345678\r\nEND:VCARD\r\nBEGIN:VCARD\r\nFN:Dup\r\nTEL:9876543210\r\nEND:VCARD';
  assert.deepEqual(parseVcf(vcf), [
    { name: 'Ravi Kumar', phone: '9876543210' },
    { name: 'Sunita Verma', phone: '9812345678' },
  ]);
  assert.deepEqual(parseContactsCsv('Name,Mobile\n"Asha",919988776655\nBad,123\n'), [{ name: 'Asha', phone: '9988776655' }]);
  assert.deepEqual(parseContactsCsv('9988776655,Asha\n'), [{ name: 'Asha', phone: '9988776655' }]);
  assert.equal(indianMobile('5123456789'), null);
});

test('toMetaTemplate numbers variables in first-use order', () => {
  const m = toMetaTemplate('Hi {naam}, {baaki} baaki. {naam} ji, pay: {pay_link}');
  assert.equal(m.body, 'Hi {{1}}, {{2}} baaki. {{1}} ji, pay: {{3}}');
  assert.deepEqual(m.order, ['naam', 'baaki', 'pay_link']);
});

test('mergeDetections combines several shelf photos: best status wins, counts photos', () => {
  const merged = mergeDetections([
    [{ name: 'Tata Salt', status: 'low', confidence: 0.7 } as any, { name: 'Maggi', status: 'out', confidence: 0.9 } as any],
    [{ name: 'tata salt', status: 'ok', confidence: 0.8 } as any],
  ]);
  const salt = merged.find((d: any) => /salt/i.test(d.name)) as any;
  assert.equal(merged.length, 2);
  assert.equal(salt.status, 'ok');
  assert.equal(salt.confidence, 0.8);
});

test('campaign status and report CSV', () => {
  assert.equal(campaignStatus(0, 0), 'empty');
  assert.equal(campaignStatus(0, 5), 'draft');
  assert.equal(campaignStatus(2, 5), 'running');
  assert.equal(campaignStatus(5, 5), 'done');
  const csv = campaignReportCsv([
    { name: 'Ramesh, ji', phone: '9876543210', sent: true },
    { name: '=HYPERLINK("x")', phone: '9876543211', sent: false },
  ]);
  const lines = csv.split('\n');
  assert.equal(lines[0], 'Naam,Number,Status');
  assert.equal(lines[1], '"Ramesh, ji",9876543210,Bheja');
  assert.ok(lines[2].startsWith(`"'=HYPERLINK`));
  assert.ok(lines[2].endsWith(',Baaki'));
});
