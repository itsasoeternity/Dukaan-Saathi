/**
 * Reports for Saathi Tools: the weekly shop health score.
 */
import type { Bill, Customer, Product, ReminderLog, Transaction } from '../types';
import { computeBill } from './gst';
import { addDays, dayKey } from './tools';

/* ------------------------------ health score ------------------------------ */

export interface HealthPart {
  id: 'old_dues' | 'reminders' | 'entries' | 'stock' | 'bills';
  /** 0..max */
  score: number;
  max: number;
  good: boolean;
  tip: [string, string, string];
}

export interface Health {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D';
  parts: HealthPart[];
  /** the most useful thing to do this week */
  tip: [string, string, string];
  /** days in a row (up to today) with at least one entry or bill */
  streak: number;
}

const biz = (t: Transaction) => t.book !== 'self';

/**
 * A simple, explainable weekly score out of 100:
 * old udhaar (30), reminders sent (20), daily entries (20), stock checked (15), bills made (15).
 */
export function shopHealth(input: {
  customers: Customer[];
  transactions: Transaction[];
  reminders: ReminderLog[];
  catalog: Product[];
  bills: Bill[];
  today?: string;
}): Health {
  const today = input.today ?? dayKey();
  const weekAgo = addDays(today, -6);
  const tx = input.transactions.filter(biz);

  // balances
  const bal = new Map<string, number>();
  const lastCredit = new Map<string, string>();
  for (const t of tx) {
    if (!t.customer_id) continue;
    const d = t.type === 'credit' ? t.amount_paise : t.type === 'payment' ? -t.amount_paise : 0;
    bal.set(t.customer_id, (bal.get(t.customer_id) ?? 0) + d);
    if (t.type === 'credit') {
      const day = t.confirmed_at.slice(0, 10);
      if (!lastCredit.has(t.customer_id) || day < (lastCredit.get(t.customer_id) as string)) lastCredit.set(t.customer_id, day);
    }
  }
  let due = 0;
  let oldDue = 0;
  let oldCount = 0;
  for (const [id, b] of bal) {
    if (b <= 0) continue;
    due += b;
    const first = lastCredit.get(id);
    if (first && first <= addDays(today, -30)) {
      oldDue += b;
      oldCount += 1;
    }
  }
  const oldShare = due > 0 ? oldDue / due : 0;
  const oldScore = Math.round(30 * (1 - Math.min(1, oldShare)));

  const remWeek = input.reminders.filter((r) => (r.link_opened_at ?? '').slice(0, 10) >= weekAgo).length;
  const needRem = Math.max(1, oldCount);
  const remScore = due === 0 ? 20 : Math.round(20 * Math.min(1, remWeek / needRem));

  const activeDays = new Set<string>();
  for (const t of tx) {
    const d = t.confirmed_at.slice(0, 10);
    if (d >= weekAgo && d <= today) activeDays.add(d);
  }
  for (const b of input.bills) {
    const d = b.date.slice(0, 10);
    if (!b.cancelled && d >= weekAgo && d <= today) activeDays.add(d);
  }
  const entryScore = Math.round((20 * Math.min(7, activeDays.size)) / 7);

  const counted = input.catalog.filter((p) => typeof p.qty === 'number' || p.stock_status !== 'unknown').length;
  const stockScore = input.catalog.length === 0 ? 8 : Math.round((15 * counted) / input.catalog.length);

  const billsWeek = input.bills.filter((b) => !b.cancelled && b.date.slice(0, 10) >= weekAgo).length;
  const billScore = Math.round(15 * Math.min(1, billsWeek / 7));

  const parts: HealthPart[] = [
    {
      id: 'old_dues',
      score: oldScore,
      max: 30,
      good: oldScore >= 22,
      tip: [
        `${oldCount} grahak ka udhaar 30 din se purana hai — is hafte unhe reminder bhejein.`,
        `${oldCount} customer(s) owe for 30+ days — send them a reminder this week.`,
        `${oldCount} ग्राहकों का उधार 30 दिन से पुराना है — इस हफ़्ते उन्हें रिमाइंडर भेजें।`,
      ],
    },
    {
      id: 'reminders',
      score: remScore,
      max: 20,
      good: remScore >= 15,
      tip: ['Is hafte kam reminder gaye. Roz 2-3 grahakon ko yaad dilayein.', 'Few reminders went out this week. Remind 2-3 customers a day.', 'इस हफ़्ते कम रिमाइंडर गए। रोज़ 2-3 ग्राहकों को याद दिलाएँ।'],
    },
    {
      id: 'entries',
      score: entryScore,
      max: 20,
      good: entryScore >= 15,
      tip: ['Roz ki entry karein — bolkar entry 5 second ki hai.', 'Make entries every day — a voice entry takes 5 seconds.', 'रोज़ एंट्री करें — बोलकर एंट्री 5 सेकंड की है।'],
    },
    {
      id: 'stock',
      score: stockScore,
      max: 15,
      good: stockScore >= 11,
      tip: ['Stock ki ginti adhoori hai. Shelf photo lein ya ginti daalein.', 'Stock count is incomplete. Take a shelf photo or add counts.', 'स्टॉक की गिनती अधूरी है। शेल्फ़ फ़ोटो लें या गिनती डालें।'],
    },
    {
      id: 'bills',
      score: billScore,
      max: 15,
      good: billScore >= 11,
      tip: ['Har bikri ka bill banayein — stock apne aap ghatega aur report sahi aayegi.', 'Make a bill for every sale — stock updates itself and reports stay right.', 'हर बिक्री का बिल बनाएँ — स्टॉक अपने आप घटेगा और रिपोर्ट सही आएगी।'],
    },
  ];
  const score = parts.reduce((s, p) => s + p.score, 0);
  const worst = [...parts].sort((a, b) => a.score / a.max - b.score / b.max)[0];
  const tip: [string, string, string] = worst.good
    ? ['Shandaar! Sab kuch theek chal raha hai. Aise hi chalate rahein.', 'Great! Everything is on track. Keep it up.', 'शानदार! सब कुछ ठीक चल रहा है। ऐसे ही चलाते रहें।']
    : worst.tip;

  let streak = 0;
  const all = new Set<string>([...tx.map((t) => t.confirmed_at.slice(0, 10)), ...input.bills.filter((b) => !b.cancelled).map((b) => b.date.slice(0, 10))]);
  let d = today;
  while (all.has(d) && streak < 366) {
    streak += 1;
    d = addDays(d, -1);
  }

  return { score, grade: score >= 80 ? 'A' : score >= 60 ? 'B' : score >= 40 ? 'C' : 'D', parts, tip, streak };
}
