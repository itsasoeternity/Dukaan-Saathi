import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dedupePayments, parseUpiNotification } from '../src/lib/upiNotify';

const t = Date.parse('2026-12-14T10:30:00Z');
const gpay = 'com.google.android.apps.nbu.paisa.user';
const pp = 'com.phonepe.app';
const paytm = 'net.one97.paytm';
const p = (pkg: string, title: string, text = '') => parseUpiNotification({ pkg, title, text, time: t });

test('UPI notifications: payments out', () => {
  const a = p(gpay, '₹250 paid to Swiggy', 'Payment successful');
  assert.equal(a?.kind, 'debit');
  assert.equal(a?.amount_paise, 25000);
  assert.equal(a?.merchant, 'Swiggy');
  assert.equal(a?.category, 'Khana-peena');
  assert.equal(a?.app, 'Google Pay');

  const b = p(pp, 'Paid ₹1,200 to Uber India', 'Paid successfully from SBI account');
  assert.equal(b?.kind, 'debit');
  assert.equal(b?.amount_paise, 120000);
  assert.equal(b?.merchant, 'Uber India');
  assert.equal(b?.category, 'Petrol/Travel');

  const c = p(paytm, 'Payment Successful', 'Rs.49.50 paid to Ramesh Kirana Store');
  assert.equal(c?.amount_paise, 4950);
  assert.equal(c?.merchant, 'Ramesh Kirana Store');
});

test('UPI notifications: money in', () => {
  const a = p(gpay, 'Rahul Sharma paid you ₹500', 'Tap to see details');
  assert.equal(a?.kind, 'credit');
  assert.equal(a?.merchant, 'Rahul Sharma');
  const b = p(pp, 'Received ₹2,000 from Amit', 'Money added to your SBI account');
  assert.equal(b?.kind, 'credit');
  assert.equal(b?.amount_paise, 200000);
  assert.equal(b?.merchant, 'Amit');
});

test('UPI notifications: ignores offers, requests, failures and other apps', () => {
  assert.equal(p(gpay, 'Rahul requested ₹500', 'Tap to pay'), null);
  assert.equal(p(pp, 'Get ₹100 cashback', 'on your next recharge'), null);
  assert.equal(p(paytm, 'Payment failed', '₹250 to Swiggy could not be completed'), null);
  assert.equal(p(gpay, 'Your electricity bill is due', '₹1,240 due on 20 Dec'), null);
  assert.equal(p('com.whatsapp', '₹250 paid to Swiggy'), null);
  assert.equal(p(gpay, 'Payment successful', 'Tap to view'), null);
});

test('UPI notifications: the same payment shown twice is added once', () => {
  const a = parseUpiNotification({ pkg: gpay, title: '₹250 paid to Swiggy', text: '', time: t })!;
  const b = parseUpiNotification({ pkg: gpay, title: '₹250 paid to Swiggy', text: 'Payment successful', time: t + 40_000 })!;
  const c = parseUpiNotification({ pkg: gpay, title: '₹250 paid to Swiggy', text: '', time: t + 3_600_000 })!;
  assert.equal(dedupePayments([a, b, c], new Set()).length, 2);
  assert.equal(dedupePayments([b], new Set([a.key])).length, 0);
});
