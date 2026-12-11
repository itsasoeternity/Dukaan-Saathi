/** "Aaj ki report" on Home: the day in a few lines and what to do tomorrow. Shares to WhatsApp in one tap. */
import React, { useMemo, useState } from 'react';
import { Moon, Send, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import type { Customer, Product, ShopProfile, Transaction } from '../../types';
import { buildDailyReport } from '../../lib/dailyReport';
import { createWhatsAppShareUrl, createWhatsAppUrl } from '../../lib/reminders';
import { useL } from '../../lib/i18n';

export const DailyReportCard: React.FC<{
  profile: ShopProfile;
  customers: Customer[];
  transactions: Transaction[];
  catalog: Product[];
  /** The 9 pm WhatsApp report is on for this shop. */
  autoOn?: boolean;
  onSetupAuto?: () => void;
}> = ({ profile, customers, transactions, catalog, autoOn, onSetupAuto }) => {
  const L = useL();
  const [open, setOpen] = useState(false);
  const report = useMemo(
    () => buildDailyReport({ shopName: profile.name || 'Dukaan', customers, transactions, catalog }, profile.language),
    [profile.name, profile.language, customers, transactions, catalog],
  );
  const share = (profile.owner_phone && createWhatsAppUrl(profile.owner_phone, report.text)) || createWhatsAppShareUrl(report.text);
  const shown = open ? report.lines : report.lines.slice(0, 3);

  return (
    <section className="rounded-3xl overflow-hidden ds-night">
      <div className="p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-100 flex items-center gap-1.5">
              <Moon className="w-3.5 h-3.5" /> {L('Aaj ki report', "Today's report", 'आज की रिपोर्ट')}
            </p>
            <h3 className="text-lg font-black mt-0.5">{L('Din ka hisaab + kal ka kaam', 'The day + what to do tomorrow', 'दिन का हिसाब + कल का काम')}</h3>
          </div>
          <a href={share} target="_blank" rel="noreferrer" className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-wa text-brand-900 text-xs font-black hover:brightness-95">
            <Send className="w-3.5 h-3.5" /> WhatsApp
          </a>
        </div>
        <ul className="space-y-1 text-sm text-white/90">
          {shown.map((l) => (
            <li key={l}>• {l}</li>
          ))}
        </ul>
        {report.lines.length > 3 && (
          <button onClick={() => setOpen((v) => !v)} className="text-[11px] font-bold text-brand-100 flex items-center gap-1">
            {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {open ? L('Kam dikhayein', 'Show less', 'कम दिखाएँ') : L(`${report.lines.length - 3} aur`, `${report.lines.length - 3} more`, `${report.lines.length - 3} और`)}
          </button>
        )}
        <div className="rounded-2xl bg-white/10 p-3 space-y-1.5">
          <p className="text-[11px] font-black uppercase tracking-wide text-wa flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5" /> {L('Kal ke liye', 'For tomorrow', 'कल के लिए')}
          </p>
          {report.actions.map((a) => (
            <p key={a} className="text-sm font-bold">👉 {a}</p>
          ))}
        </div>
        {onSetupAuto && (
          <button onClick={onSetupAuto} className="text-[11px] font-bold text-brand-100 underline decoration-dotted">
            {autoOn
              ? L('✓ Roz raat 9 baje WhatsApp par aati hai', '✓ Sent to your WhatsApp every night at 9', '✓ रोज़ रात 9 बजे व्हाट्सऐप पर आती है')
              : L('Roz raat 9 baje apne aap WhatsApp par paayein →', 'Get it on WhatsApp every night at 9 →', 'रोज़ रात 9 बजे अपने आप व्हाट्सऐप पर पाएँ →')}
          </button>
        )}
      </div>
    </section>
  );
};
