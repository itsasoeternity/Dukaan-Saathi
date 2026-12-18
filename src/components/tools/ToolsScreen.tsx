/** Saathi Tools: dukaan ki sehat (health score) + udhaar kisht, tyohaar bachat, galla milao. */
import React, { useMemo, useState } from 'react';
import { Banknote, CalendarClock, Flame, PiggyBank, ScrollText, Wallet } from 'lucide-react';
import type { Bill, Product, ReminderLog } from '../../types';
import { shopHealth } from '../../lib/toolsReports';
import { emiStatus, gallaDiff } from '../../lib/tools';
import { useT, type ToolProps } from './kit';
import { BachatTool, GallaTool, KishtTool } from './MoneyTools';

type ToolId = 'kisht' | 'bachat' | 'galla';

export interface ToolsScreenProps extends ToolProps {
  bills: Bill[];
  catalog: Product[];
  reminders: ReminderLog[];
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
    default: break;
  }

  const lateEmis = t.emis.filter((e) => emiStatus(e).overdue_paise > 0).length;
  const lastGalla = [...t.galla].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const sections: Array<{ title: string; items: Array<{ id: ToolId; icon: React.ComponentType<{ className?: string }>; title: string; text: string; badge?: string; tone: string }> }> = [
    {
      title: L('Sirf Dukaan Saathi mein', 'Only in Dukaan Saathi', 'सिर्फ़ दुकान साथी में'),
      items: [
        { id: 'kisht', icon: CalendarClock, title: L('Udhaar kisht (EMI)', 'Udhaar in instalments', 'उधार किश्त'), text: L('Bada udhaar hafte/mahine ki kisht mein — late hone par yaad dilao', 'Split big dues into weekly/monthly instalments, with late alerts', 'बड़ा उधार किश्तों में'), badge: lateEmis ? `${lateEmis} ${L('late', 'late', 'लेट')}` : t.emis.length ? String(t.emis.length) : undefined, tone: 'bg-brand-50 text-brand' },
        { id: 'bachat', icon: PiggyBank, title: L('Tyohaar bachat yojana', 'Festival savings club', 'त्योहार बचत योजना'), text: L('Grahak har mahine jama kare, Diwali par aapki dukaan se hi saaman le', 'Customers save monthly and spend it at your shop at Diwali', 'हर महीने जमा, दिवाली पर सामान'), badge: t.savings.length ? String(t.savings.length) : undefined, tone: 'bg-amber-50 text-amber-600' },
        { id: 'galla', icon: Wallet, title: L('Galla milao', 'Cash drawer tally', 'गल्ला मिलाओ'), text: L('Shaam ko galle ka cash vs hisaab — kitna kam ya zyada', 'Evening cash count vs what the books say', 'शाम को गल्ले का मिलान'), badge: lastGalla ? (gallaDiff(lastGalla) === 0 ? '✓' : `${gallaDiff(lastGalla) > 0 ? '+' : '−'}`) : undefined, tone: 'bg-sky-50 text-sky-600' },
      ],
    },
  ];

  const gradeColor = health.score >= 75 ? 'text-brand-100' : health.score >= 50 ? 'text-amber-200' : 'text-rose-200';
  return (
    <div className="space-y-5 pb-6">
      <div>
        <h1 className="text-xl md:text-2xl font-extrabold text-ink">{L('Saathi Tools', 'Saathi Tools', 'साथी टूल्स')}</h1>
        <p className="text-sm text-muted">{L('Dukaan ki sehat aur 3 khaas tools', 'Shop health and 3 special tools', 'दुकान की सेहत और 3 ख़ास टूल्स')}</p>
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
          <div className="grid gap-2.5 grid-cols-1 md:grid-cols-3">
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
