/**
 * Payments read from UPI app notifications (Google Pay, PhonePe, Paytm, BHIM...) in the Android app.
 *
 * The Android app (folder android-app/) has a notification listener that keeps only notifications of
 * UPI apps that mention an amount, and hands them to the page through the "UpiNotify" plugin.
 * This file turns them into personal expense / income entries. Nothing here runs in a normal browser.
 */
import { guessCategory, tidy } from './upiSms';

export interface RawUpiNotification {
  /** Android package of the app that showed it */
  pkg: string;
  title: string;
  text: string;
  /** epoch ms when it was shown */
  time: number;
}

export interface UpiPayment {
  kind: 'debit' | 'credit';
  amount_paise: number;
  merchant: string;
  category: string;
  /** ISO time of the notification */
  at: string;
  /** same for the same payment, so a notification shown twice is added once */
  key: string;
  app: string;
}

export const UPI_APPS: Record<string, string> = {
  'com.google.android.apps.nbu.paisa.user': 'Google Pay',
  'com.phonepe.app': 'PhonePe',
  'net.one97.paytm': 'Paytm',
  'in.org.npci.upiapp': 'BHIM',
  'com.dreamplug.androidapp': 'CRED',
  'in.amazon.mShop.android.shopping': 'Amazon Pay',
  'com.mobikwik_new': 'MobiKwik',
};

// Offers, requests, reminders and failures are not money that moved.
const SKIP =
  /\b(request(?:ed|ing|s)?|collect|cashback|reward|scratch|offer|win|won|upto|up to|get ₹|flat ₹|failed|failure|declined|pending|processing|reminder|due|expir\w*|bill is|recharge now|pay now|try again|refund initiated|autopay set|mandate)\b/i;
const AMOUNT = /(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i;
const CREDIT = /\b(paid you|sent you|received|credited|added to your|money in)\b/i;
const DEBIT = /\b(paid|sent|debited|payment (?:of|to|successful|done)|transferred|spent)\b/i;

function merchantOf(s: string, kind: UpiPayment['kind']): string {
  const stop = String.raw`(?=\s+(?:on|via|using|from|in|is|has|for|successfully|successful|with|upi|ref\w*)\b|[.!,;(\n|]|$)`;
  if (kind === 'credit') {
    const who = s.match(/^([A-Za-z][A-Za-z .'&]{1,40}?)\s+(?:paid|sent) you\b/i);
    if (who) return tidy(who[1]);
    const from = s.match(new RegExp(String.raw`\bfrom\s+([A-Za-z0-9@&'._\- ]{2,40}?)${stop}`, 'i'));
    return from ? tidy(from[1]) : '';
  }
  const to = s.match(new RegExp(String.raw`\bto\s+([A-Za-z0-9@&'._\- ]{2,40}?)${stop}`, 'i'));
  if (!to) return '';
  const n = tidy(to[1]);
  return /^(your|you|bank|account|a c)$/i.test(n) ? '' : n;
}

/** One notification -> payment, or null when it is not a finished payment. */
export function parseUpiNotification(n: RawUpiNotification): UpiPayment | null {
  const app = UPI_APPS[n.pkg];
  if (!app) return null;
  const s = `${n.title ?? ''}. ${n.text ?? ''}`.replace(/\s+/g, ' ').trim();
  if (SKIP.test(s)) return null;
  const m = s.match(AMOUNT);
  if (!m) return null;
  const amount = Math.round(Number(m[1].replace(/,/g, '')) * 100);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const kind: UpiPayment['kind'] | null = CREDIT.test(s) ? 'credit' : DEBIT.test(s) ? 'debit' : null;
  if (!kind) return null;
  // Title alone often carries the name ("Rahul paid you ₹500"); try it first, then the whole text.
  const merchant = merchantOf(n.title ?? '', kind) || merchantOf(n.text ?? '', kind) || merchantOf(s, kind);
  const category = kind === 'credit' ? (/salary|payroll/i.test(s) ? 'Salary' : 'Other') : guessCategory(merchant, s);
  const minute = Math.floor(n.time / 60000);
  return {
    kind,
    amount_paise: amount,
    merchant,
    category,
    at: new Date(n.time).toISOString(),
    key: `n:${kind}:${amount}:${merchant.toLowerCase()}:${minute}`,
    app,
  };
}

/** Same payment shown twice within two minutes (apps update their notification) counts once. */
export function dedupePayments(list: UpiPayment[], known: Set<string>): UpiPayment[] {
  const out: UpiPayment[] = [];
  const seen = new Set(known);
  for (const p of list) {
    const minute = Number(p.key.split(':').pop());
    const base = p.key.slice(0, p.key.lastIndexOf(':'));
    if ([minute - 1, minute, minute + 1].some((x) => seen.has(`${base}:${x}`))) continue;
    seen.add(p.key);
    out.push(p);
  }
  return out;
}

/* ------------------------- bridge to the Android app ------------------------- */

interface UpiNotifyPlugin {
  status(): Promise<{ enabled: boolean }>;
  openSettings(): Promise<void>;
  drain(): Promise<{ items: RawUpiNotification[] }>;
}

type CapacitorGlobal = { isNativePlatform?: () => boolean; isPluginAvailable?: (name: string) => boolean; Plugins?: { UpiNotify?: UpiNotifyPlugin } };

/** The plugin when the page runs inside the Dukaan Saathi Android app, else null. */
export function upiNotifyPlugin(): UpiNotifyPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  // The "lite" Android build has no notification access (see android-app/README.md).
  if (cap.isPluginAvailable && !cap.isPluginAvailable('UpiNotify')) return null;
  return cap.Plugins?.UpiNotify ?? null;
}
