/**
 * The number a shopkeeper judges the app on: "Saathi ne is mahine ₹X wapas dilaya".
 * Money counts only if it came within 7 days of a reminder sent from the app (see lib/recovery).
 */
import React, { useMemo } from 'react';
import { BellRing, HandCoins, Mic } from 'lucide-react';
import type { Language, ReminderLog, Transaction } from '../../types';
import { pick } from '../../lib/i18n';
import { formatPaise } from '../../lib/money';
import { parseAccuracy, pct, recoveryStats, RECOVERY_WINDOW_DAYS } from '../../lib/recovery';

export const RecoveryCard: React.FC<{
  language: Language;
  transactions: Transaction[];
  reminders: ReminderLog[];
  onOpenReminders: () => void;
  now?: Date;
}> = ({ language, transactions, reminders, onOpenReminders, now }) => {
  const L = (h: string, e: string, hi: string) => pick(language, h, e, hi);
  const { rec, acc } = useMemo(() => {
    const today = now ?? new Date();
    const from = new Date(today.getFullYear(), today.getMonth(), 1);
    const to = new Date(today.getFullYear(), today.getMonth() + 1, 1);
    return { rec: recoveryStats(transactions, reminders, from, to), acc: parseAccuracy(transactions, from) };
  }, [transactions, reminders, now]);

  const month = (now ?? new Date()).toLocaleDateString(language === 'hindi' ? 'hi-IN' : 'en-IN', { month: 'long' });
  const voicePct = pct(acc.voice.ok, acc.voice.total);
  const textPct = pct(acc.text.ok, acc.text.total);

  return (
    <section className="rounded-3xl ds-soft p-4 sm:p-5 shadow-[var(--shadow-card)]" aria-label={L('Saathi ne kitna wapas dilaya', 'Money Saathi recovered', 'साथी ने कितना वापस दिलाया')}>
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-xl bg-brand text-white shadow-sm flex items-center justify-center shrink-0">
          <HandCoins className="w-5 h-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-brand-800">{L(`${month} mein Saathi ne wapas dilaya`, `Recovered by Saathi in ${month}`, `${month} में साथी ने वापस दिलाया`)}</p>
          <p className="text-3xl font-black text-ink tabular-nums tracking-tight">{formatPaise(rec.via_reminder_paise)}</p>
          <p className="text-[11px] text-muted mt-0.5">
            {rec.via_reminder_customers > 0
              ? L(
                  `${rec.via_reminder_customers} grahak ne reminder ke ${RECOVERY_WINDOW_DAYS} din ke andar paisa diya • is mahine kul ${formatPaise(rec.recovered_paise)} wapas aaya`,
                  `${rec.via_reminder_customers} customers paid within ${RECOVERY_WINDOW_DAYS} days of a reminder • ${formatPaise(rec.recovered_paise)} came back in total this month`,
                  `${rec.via_reminder_customers} ग्राहकों ने रिमाइंडर के ${RECOVERY_WINDOW_DAYS} दिन के अंदर पैसा दिया • इस महीने कुल ${formatPaise(rec.recovered_paise)} वापस आया`,
                )
              : rec.reminders_sent > 0
                ? L(
                    `${rec.reminders_sent} reminder bheje. Jo paisa ${RECOVERY_WINDOW_DAYS} din mein aayega, yahan judega.`,
                    `${rec.reminders_sent} reminders sent. Money paid within ${RECOVERY_WINDOW_DAYS} days shows here.`,
                    `${rec.reminders_sent} रिमाइंडर भेजे। जो पैसा ${RECOVERY_WINDOW_DAYS} दिन में आएगा, यहाँ जुड़ेगा।`,
                  )
                : L(
                    `Jinka baaki hai unhe UPI link wala reminder bhejiye. ${RECOVERY_WINDOW_DAYS} din mein jo paisa aayega, yahan dikhega.`,
                    `Send UPI-link reminders to customers who owe you. Money paid within ${RECOVERY_WINDOW_DAYS} days shows here.`,
                    `जिनका बाकी है उन्हें UPI लिंक वाला रिमाइंडर भेजिए। ${RECOVERY_WINDOW_DAYS} दिन में जो पैसा आएगा, यहाँ दिखेगा।`,
                  )}
          </p>
          {rec.rewards_paise > 0 && (
            <p className="text-[11px] text-amber-800 mt-1">
              🎁 {L(`Jaldi chukane walon ko ${formatPaise(rec.rewards_paise)} inaam diya`, `${formatPaise(rec.rewards_paise)} given as early-payer rewards`, `जल्दी चुकाने वालों को ${formatPaise(rec.rewards_paise)} इनाम दिया`)}
            </p>
          )}
          {(voicePct !== null || textPct !== null) && (
            <p className="text-[11px] text-muted mt-1 flex items-center gap-1">
              <Mic className="w-3 h-3 shrink-0" />
              {[
                voicePct !== null && L(`Voice: ${acc.voice.ok}/${acc.voice.total} entry bina sudhaare sahi (${voicePct}%)`, `Voice: ${acc.voice.ok}/${acc.voice.total} entries right without a fix (${voicePct}%)`, `वॉइस: ${acc.voice.ok}/${acc.voice.total} एंट्री बिना सुधारे सही (${voicePct}%)`),
                textPct !== null && L(`Likha hua: ${textPct}%`, `Typed: ${textPct}%`, `लिखा हुआ: ${textPct}%`),
              ]
                .filter(Boolean)
                .join(' • ')}
            </p>
          )}
        </div>
        <button onClick={onOpenReminders} className="shrink-0 hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-xs font-black">
          <BellRing className="w-3.5 h-3.5" /> {L('Reminder bhejein', 'Send reminders', 'रिमाइंडर भेजें')}
        </button>
      </div>
      <button onClick={onOpenReminders} className="sm:hidden mt-3 w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-xs font-black">
        <BellRing className="w-3.5 h-3.5" /> {L('Reminder bhejein', 'Send reminders', 'रिमाइंडर भेजें')}
      </button>
    </section>
  );
};
