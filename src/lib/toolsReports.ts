/**
 * Reports for Saathi Tools: GSTR-1 style month summary (CSV for the accountant) and the weekly shop health score.
 */
import type { Bill, Customer, Product, ReminderLog, Transaction } from '../types';
import { computeBill } from './gst';
import { addDays, dayKey } from './tools';

/* -------------------------------- GSTR-1 -------------------------------- */

export interface Gstr1Row {
  section: 'B2B' | 'B2C';
  gstin: string;
  invoice: string;
  date: string;
  customer: string;
  rate: number;
  taxable_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  total_paise: number;
}

export interface Gstr1 {
  month: string;
  rows: Gstr1Row[];
  /** B2C summed per rate (what GSTR-1 table 7 needs) */
  b2c_by_rate: Array<{ rate: number; taxable_paise: number; cgst_paise: number; sgst_paise: number }>;
  totals: { invoices: number; taxable_paise: number; cgst_paise: number; sgst_paise: number; total_paise: number };
}

/** Tax invoices of one month ('YYYY-MM'), not cancelled. Intra-state supply (CGST + SGST). */
export function gstr1(bills: Bill[], month: string): Gstr1 {
  const rows: Gstr1Row[] = [];
  const b2c = new Map<number, { taxable_paise: number; cgst_paise: number; sgst_paise: number }>();
  let invoices = 0;
  const totals = { taxable_paise: 0, cgst_paise: 0, sgst_paise: 0, total_paise: 0 };
  for (const b of bills) {
    if (b.cancelled || b.kind !== 'tax_invoice' || !b.date.startsWith(month)) continue;
    invoices += 1;
    const calc = computeBill(b.items, 'regular', b.prices_include_gst);
    const gstin = (b.customer_gstin ?? '').trim().toUpperCase();
    for (const r of calc.by_rate) {
      const row: Gstr1Row = {
        section: gstin ? 'B2B' : 'B2C',
        gstin,
        invoice: b.number,
        date: b.date.slice(0, 10),
        customer: b.customer_name || '',
        rate: r.rate,
        taxable_paise: r.taxable_paise,
        cgst_paise: r.cgst_paise,
        sgst_paise: r.sgst_paise,
        total_paise: r.taxable_paise + r.cgst_paise + r.sgst_paise,
      };
      rows.push(row);
      if (!gstin) {
        const x = b2c.get(r.rate) ?? { taxable_paise: 0, cgst_paise: 0, sgst_paise: 0 };
        x.taxable_paise += r.taxable_paise;
        x.cgst_paise += r.cgst_paise;
        x.sgst_paise += r.sgst_paise;
        b2c.set(r.rate, x);
      }
      totals.taxable_paise += r.taxable_paise;
      totals.cgst_paise += r.cgst_paise;
      totals.sgst_paise += r.sgst_paise;
      totals.total_paise += row.total_paise;
    }
  }
  return {
    month,
    rows,
    b2c_by_rate: [...b2c.entries()].sort((a, b) => a[0] - b[0]).map(([rate, x]) => ({ rate, ...x })),
    totals: { invoices, ...totals },
  };
}

const rupees = (p: number) => (p / 100).toFixed(2);
const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV the accountant can open in Excel or import into Tally / the GST offline tool. */
export function gstr1Csv(g: Gstr1): string {
  const head = ['Section', 'GSTIN', 'Invoice No', 'Invoice Date', 'Customer', 'Rate %', 'Taxable Value', 'CGST', 'SGST', 'Invoice Value'];
  const lines = [head.join(',')];
  for (const r of g.rows) {
    lines.push([r.section, r.gstin, r.invoice, r.date, r.customer, r.rate, rupees(r.taxable_paise), rupees(r.cgst_paise), rupees(r.sgst_paise), rupees(r.total_paise)].map(csvCell).join(','));
  }
  lines.push('');
  lines.push('B2C summary,,,,,Rate %,Taxable Value,CGST,SGST,');
  for (const r of g.b2c_by_rate) lines.push(['B2C', '', '', '', '', r.rate, rupees(r.taxable_paise), rupees(r.cgst_paise), rupees(r.sgst_paise), ''].join(','));
  lines.push(['TOTAL', '', `${g.totals.invoices} invoices`, '', '', '', rupees(g.totals.taxable_paise), rupees(g.totals.cgst_paise), rupees(g.totals.sgst_paise), rupees(g.totals.total_paise)].join(','));
  return lines.join('\n');
}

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
