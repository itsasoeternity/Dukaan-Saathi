/** Saathi Tools: dukaan ki sehat (health score) + chhote-chhote kaam ke modules ek jagah. */
import React, { useMemo, useState } from 'react';
import { Banknote, CalendarClock, Coins, FileSpreadsheet, Flame, HandCoins, NotebookPen, PiggyBank, Recycle, ScrollText, Truck, Users, Wallet, Wrench } from 'lucide-react';
import type { Bill, Product, ReminderLog } from '../../types';
import { shopHealth } from '../../lib/toolsReports';
import { emiStatus, gallaDiff } from '../../lib/tools';
import { useT, type ToolProps } from './kit';
import { BachatTool, ClaimsTool, GallaTool, KishtTool } from './MoneyTools';
import { ChhuttaTool, DeliveryTool, DepositTool } from './DailyTools';
import { GstTool, NotesTool, RepairTool, StaffTool } from './BizTools';

type ToolId = 'kisht' | 'bachat' | 'galla' | 'claims' | 'deposit' | 'chhutta' | 'delivery' | 'repair' | 'staff' | 'notes' | 'gst';

export interface ToolsScreenProps extends ToolProps {
  bills: Bill[];
  catalog: Product[];
  reminders: ReminderLog[];
  suppliers: string[];
}

export const ToolsScreen: React.FC<ToolsScreenProps> = (p) => {
  const L = useT(p.lang);
  const [open, setOpen] = useState<ToolId | null>(null);
  const t = p.api.tools;
  const health = useMemo(
    () => shopHealth({ customers: p.customers, transactions: p.transactions, reminders: p.reminders, catalog: p.catalog, bills: p.bills }),
    [p.customers, p.transactions, p.reminders, p.catalog, p.bills],
  );

  const partLabel: Record<string, [string, string, string]> = {
    old_dues: ['Purana udhaar', 'Old dues', 'पुराना उधार'],
    reminders: ['Reminder bheje', 'Reminders sent', 'रिमाइंडर भेजे'],
    entries: ['Roz ki entry', 'Daily entries', 'रोज़ की एंट्री'],
    stock: ['Stock ka hisaab', 'Stock tracking', 'स्टॉक का हिसाब'],
    bills: ['Bill banaye', 'Bills made', 'बिल बनाए'],
  };
  const gradeText = { A: L('Bahut badhiya', 'Excellent', 'बहुत बढ़िया'), B: L('Achha hai', 'Good', 'अच्छा है'), C: L('Theek-thaak', 'Okay', 'ठीक-ठाक'), D: L('Dhyan dein', 'Needs care', 'ध्यान दें') }[health.grade];
  const back = () => setOpen(null);
  const base = { api: p.api, lang: p.lang, profile: p.profile, customers: p.customers, transactions: p.transactions, addTransaction: p.addTransaction, onBack: back };
  switch (open) {
    case 'kisht': return <KishtTool {...base} />;
    case 'bachat': return <BachatTool {...base} />;
    case 'galla': return <GallaTool {...base} bills={p.bills} />;
    case 'claims': return <ClaimsTool {...base} suppliers={p.suppliers} />;
    case 'deposit': return <DepositTool {...base} />;
    case 'chhutta': return <ChhuttaTool {...base} />;
    case 'delivery': return <DeliveryTool {...base} />;
    case 'repair': return <RepairTool {...base} />;
    case 'staff': return <StaffTool {...base} />;
    case 'notes': return <NotesTool {...base} />;
    case 'gst': return <GstTool {...base} bills={p.bills} />;
    default: break;
  }

  const lateEmis = t.emis.filter((e) => emiStatus(e).overdue_paise > 0).length;
  const lastGalla = [...t.galla].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const sections: Array<{ title: string; items: Array<{ id: ToolId; icon: React.ComponentType<{ className?: string }>; title: string; text: string; badge?: string; tone: string }> }> = [
    {
      title: L('Paisa', 'Money', 'पैसा'),
      items: [
        { id: 'kisht', icon: CalendarClock, title: L('Udhaar kisht (EMI)', 'Udhaar in instalments', 'उधार किश्त'), text: L('Bada udhaar hafte/mahine ki kisht mein', 'Split big dues into weekly/monthly EMIs', 'बड़ा उधार किश्तों में'), badge: lateEmis ? `${lateEmis} ${L('late', 'late', 'लेट')}` : t.emis.length ? String(t.emis.length) : undefined, tone: 'bg-brand-50 text-brand' },
        { id: 'bachat', icon: PiggyBank, title: L('Tyohaar bachat yojana', 'Festival savings club', 'त्योहार बचत योजना'), text: L('Grahak har mahine jama kare, Diwali par saaman le', 'Customers save monthly, redeem at Diwali', 'हर महीने जमा, दिवाली पर सामान'), badge: t.savings.length ? String(t.savings.length) : undefined, tone: 'bg-amber-50 text-amber-600' },
        { id: 'galla', icon: Wallet, title: L('Galla milao', 'Cash drawer tally', 'गल्ला मिलाओ'), text: L('Shaam ko galle ka cash vs hisaab', 'Evening cash count vs expected', 'शाम को गल्ले का मिलान'), badge: lastGalla ? (gallaDiff(lastGalla) === 0 ? '✓' : `${gallaDiff(lastGalla) > 0 ? '+' : '−'}`) : undefined, tone: 'bg-sky-50 text-sky-600' },
        { id: 'chhutta', icon: Coins, title: L('Chhutta khata', 'Small change', 'छुट्टा खाता'), text: L('₹2-₹10 baad mein dena/lena', 'Tiny change owed either way', '₹2–₹10 का हिसाब'), tone: 'bg-violet-50 text-violet-600' },
      ],
    },
    {
      title: L('Roz ka hisaab', 'Daily', 'रोज़ का हिसाब'),
      items: [
        { id: 'delivery', icon: Truck, title: L('Rozana delivery khata', 'Daily delivery (milk/paper)', 'रोज़ाना डिलीवरी'), text: L('Doodh, akhbaar, tiffin — mahine ka bill', 'Milk, paper, tiffin — monthly bill', 'दूध, अख़बार — महीने का बिल'), badge: t.subs.filter((s) => !s.stopped_at).length ? String(t.subs.filter((s) => !s.stopped_at).length) : undefined, tone: 'bg-brand-50 text-brand' },
        { id: 'deposit', icon: Recycle, title: L('Bottle / crate hisaab', 'Bottles & crates', 'बोतल / क्रेट हिसाब'), text: L('Kisne kitni bottle-crate wapas nahi ki', 'Who still has your bottles & crates', 'किसके पास कितनी बोतल'), tone: 'bg-teal-50 text-teal-600' },
        { id: 'claims', icon: HandCoins, title: L('Scheme / claim tracker', 'Scheme & claim tracker', 'स्कीम / क्लेम ट्रैकर'), text: L('Company se kitna paisa/maal lena baaki', 'Money/goods due from companies', 'कंपनी से बाकी'), badge: t.claims.filter((c) => c.status === 'pending').length ? String(t.claims.filter((c) => c.status === 'pending').length) : undefined, tone: 'bg-rose-50 text-rose-600' },
      ],
    },
    {
      title: L('Dhandha', 'Business', 'धंधा'),
      items: [
        { id: 'repair', icon: Wrench, title: L('Repair job card', 'Repair job cards', 'रिपेयर जॉब कार्ड'), text: L('Mobile/TV/cycle — tayyar hone par WhatsApp', 'Mobile/TV/cycle — WhatsApp when ready', 'तैयार होने पर WhatsApp'), badge: t.jobs.filter((j) => j.status !== 'delivered').length ? String(t.jobs.filter((j) => j.status !== 'delivered').length) : undefined, tone: 'bg-orange-50 text-orange-600' },
        { id: 'staff', icon: Users, title: L('Staff haaziri + salary', 'Staff attendance & salary', 'स्टाफ़ हाज़िरी + सैलरी'), text: L('Chhutti, advance, salary slip', 'Absences, advances, salary slip', 'छुट्टी, एडवांस, स्लिप'), badge: t.staff.filter((s) => s.active).length ? String(t.staff.filter((s) => s.active).length) : undefined, tone: 'bg-indigo-50 text-indigo-600' },
        { id: 'notes', icon: NotebookPen, title: L('Grahak ki baatein', 'Customer notes', 'ग्राहक की बातें'), text: L('Bolkar yaad rakhein — "5 tareekh ko deta hai"', 'Remember details, by voice', 'बोलकर याद रखें'), tone: 'bg-pink-50 text-pink-600' },
        { id: 'gst', icon: FileSpreadsheet, title: L('GST report (GSTR-1)', 'GST report (GSTR-1)', 'GST रिपोर्ट'), text: L('CA ke liye Excel ek tap mein', 'One-tap Excel for your CA', 'CA के लिए Excel'), tone: 'bg-emerald-50 text-emerald-700' },
      ],
    },
  ];

  const gradeColor = health.score >= 75 ? 'text-brand-100' : health.score >= 50 ? 'text-amber-200' : 'text-rose-200';
  return (
    <div className="space-y-5 pb-6">
      <div>
        <h1 className="text-xl md:text-2xl font-extrabold text-ink">{L('Saathi Tools', 'Saathi Tools', 'साथी टूल्स')}</h1>
        <p className="text-sm text-muted">{L('Dukaan ke chhote-bade kaam, sab ek jagah', 'Handy tools for everyday shop work', 'दुकान के छोटे-बड़े काम')}</p>
      </div>

      {/* Dukaan ki sehat */}
      <section className="ds-night rounded-3xl p-5 md:p-6 text-white" aria-label={L('Dukaan ki sehat', 'Shop health', 'दुकान की सेहत')}>
        <div className="relative flex flex-col sm:flex-row sm:items-center gap-5">
          <div className="flex items-center gap-4">
            <div
              className="w-24 h-24 rounded-full grid place-items-center shrink-0"
              style={{ background: `conic-gradient(currentColor ${health.score * 3.6}deg, rgba(255,255,255,.15) 0)` }}
              role="img"
              aria-label={`${health.score}/100`}
            >
              <div className="w-[80px] h-[80px] rounded-full bg-[#0b2a22] grid place-items-center">
                <span className={`text-3xl font-extrabold tabular-nums ${gradeColor}`}>{health.score}</span>
              </div>
            </div>
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-wider text-brand-100/80 font-bold">{L('Dukaan ki sehat', 'Shop health score', 'दुकान की सेहत')}</p>
              <p className="text-lg font-extrabold">{L('Grade', 'Grade', 'ग्रेड')} {health.grade} · {gradeText}</p>
              {health.streak > 1 && (
                <p className="text-xs text-amber-200 flex items-center gap-1 mt-0.5">
                  <Flame className="w-3.5 h-3.5" /> {health.streak} {L('din lagataar entry', 'day entry streak', 'दिन लगातार एंट्री')}
                </p>
              )}
            </div>
          </div>
          <div className="flex-1 min-w-0 space-y-2">
            {health.parts.map((part) => (
              <div key={part.id}>
                <div className="flex justify-between text-xs">
                  <span className="text-white/85 truncate">{L(...partLabel[part.id])}</span>
                  <span className="tabular-nums text-white/70">{part.score}/{part.max}</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/15 overflow-hidden mt-1">
                  <div className="h-full rounded-full bg-brand-100" style={{ width: `${(part.score / part.max) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
        <p className="relative mt-4 text-sm bg-white/10 rounded-2xl px-3.5 py-2.5 flex gap-2">
          <ScrollText className="w-4 h-4 shrink-0 mt-0.5 text-amber-200" />
          <span>{L(health.tip[0], health.tip[1], health.tip[2])}</span>
        </p>
      </section>

      {sections.map((s) => (
        <section key={s.title}>
          <h2 className="text-xs font-bold uppercase tracking-wider text-muted mb-2.5">{s.title}</h2>
          <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
            {s.items.map((it) => {
              const Icon = it.icon;
              return (
                <button key={it.id} onClick={() => setOpen(it.id)} className="ds-card p-3.5 text-left flex items-start gap-3 hover:border-brand/40 hover:-translate-y-0.5 transition">
                  <span className={`w-11 h-11 rounded-2xl grid place-items-center shrink-0 ${it.tone}`}>
                    <Icon className="w-5 h-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="font-bold text-ink truncate">{it.title}</span>
                      {it.badge && <span className="ml-auto shrink-0 text-[11px] font-bold px-2 py-0.5 rounded-full bg-brand-900 text-white">{it.badge}</span>}
                    </span>
                    <span className="block text-xs text-muted mt-0.5 line-clamp-2">{it.text}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <p className="text-xs text-muted flex items-center gap-1.5">
        <Banknote className="w-3.5 h-3.5" /> {L('Sab data aapke khate ke saath surakshit sync hota hai.', 'Everything syncs safely with your account.', 'सब डेटा सुरक्षित सिंक होता है।')}
      </p>
    </div>
  );
};
