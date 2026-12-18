/**
 * "Aaj ka budget": the month's spending money split per day. Each expense shows what is left;
 * at night it says how much was saved or overspent, and that moves into tomorrow's budget.
 */
import React, { useMemo, useState } from 'react';
import { Flame, MessageSquareText, Moon, Settings2, Sun, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import type { SelfProps } from './selfTypes';
import { card, inputCls } from './selfTypes';
import { dailyBudgetView, fixedMonthly, guessMonthlyIncome, spendable } from '../../lib/dailyBudget';
import { formatPaise, paiseToUpiAmount, parseRupeeInput } from '../../lib/money';
import { localeOf, useL, useLang } from '../../lib/i18n';
import { categoryLabel } from '../../lib/categoryLabels';
import { UpiImport } from './UpiImport';

const SHARE_KEY = 'ds_shared_sms';

/** Text shared into the app from the SMS app (Android "Share" -> Dukaan Saathi), read once. */
function takeSharedText(): string {
  try {
    const t = sessionStorage.getItem(SHARE_KEY) ?? '';
    if (t) sessionStorage.removeItem(SHARE_KEY);
    return t;
  } catch {
    return '';
  }
}

export const DailyBudgetCard: React.FC<SelfProps> = (props) => {
  const { self, actions, transactions } = props;
  const L = useL();
  const lang = useLang();
  const [editing, setEditing] = useState(false);
  const [shared] = useState(takeSharedText);
  const [importing, setImporting] = useState(Boolean(shared));
  const [toast, setToast] = useState<string | null>(null);
  const now = new Date();
  const hour = now.getHours();
  const settings = self.daily;
  const v = useMemo(() => (settings ? dailyBudgetView(settings, self.bills, transactions, new Date()) : null), [settings, self.bills, transactions]);

  const importSheet = importing && (
    <UpiImport
      self={self}
      actions={actions}
      addTransaction={props.addTransaction}
      initialText={shared}
      onClose={() => setImporting(false)}
      onDone={(n) => {
        setImporting(false);
        setToast(n ? L(`${n} entry jud gayi ✓`, `${n} entries added ✓`, `${n} एंट्री जुड़ गईं ✓`) : null);
        window.setTimeout(() => setToast(null), 3000);
      }}
    />
  );

  if (!settings || editing) {
    return (
      <>
        <BudgetSetup {...props} onDone={() => setEditing(false)} canCancel={Boolean(settings)} />
        {importSheet}
      </>
    );
  }
  if (!v) return null;

  const night = hour >= 20;
  const over = v.left_today_paise < 0;
  const pctUsed = v.budget_today_paise > 0 ? Math.min(100, Math.round((v.spent_today_paise / v.budget_today_paise) * 100)) : 100;
  const time = (iso: string) => new Date(iso).toLocaleTimeString(localeOf(lang), { hour: 'numeric', minute: '2-digit' });

  return (
    <section className="ds-hero-self rounded-3xl p-4 sm:p-5 text-white" aria-label={L('Aaj ka budget', "Today's budget", 'आज का बजट')}>
      <div className="relative">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-200 flex items-center gap-1.5">
            {night ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            {night ? L('Aaj ka hisaab', "Today's result", 'आज का हिसाब') : hour < 12 ? L('Suprabhat! Aaj ka budget', "Good morning! Today's budget", 'सुप्रभात! आज का बजट') : L('Aaj ka budget', "Today's budget", 'आज का बजट')}
          </p>
          <button onClick={() => setEditing(true)} className="p-1.5 -m-1.5 rounded-lg text-indigo-200 hover:text-white" aria-label={L('Budget badlein', 'Change budget', 'बजट बदलें')}>
            <Settings2 className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-2 flex items-end justify-between gap-3 flex-wrap">
          <div>
            <p className={`text-4xl font-black tabular-nums ${over ? 'text-rose-200' : ''}`}>
              {over ? '−' : ''}{formatPaise(Math.abs(v.left_today_paise))}
            </p>
            <p className="text-xs text-indigo-100">
              {over
                ? L('aaj budget se zyada kharch hua', 'over today’s budget', 'आज बजट से ज़्यादा ख़र्च हुआ')
                : v.spent_today_paise
                  ? `${L('bacha hai', 'left', 'बचा है')} · ${formatPaise(v.budget_today_paise)} ${L('mein se', 'of', 'में से')}`
                  : L('aaj kharch kar sakte hain', 'you can spend today', 'आज ख़र्च कर सकते हैं')}
            </p>
          </div>
          {v.streak > 1 && (
            <span className="text-xs font-bold bg-white/15 rounded-full px-2.5 py-1 flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-amber-300" /> {v.streak} {L('din budget mein', 'days on budget', 'दिन बजट में')}
            </span>
          )}
        </div>

        <div className="h-2 rounded-full bg-white/15 overflow-hidden mt-3">
          <div className={`h-full rounded-full ${over ? 'bg-rose-400' : pctUsed > 80 ? 'bg-amber-300' : 'bg-emerald-300'}`} style={{ width: `${pctUsed}%` }} />
        </div>

        {night && (
          <p className={`mt-3 text-sm font-bold rounded-2xl px-3 py-2 ${over ? 'bg-rose-500/25' : 'bg-emerald-400/20'}`}>
            {over
              ? L(`Aaj ${formatPaise(-v.left_today_paise)} zyada kharch hua — kal ka budget utna kam rahega.`, `You spent ${formatPaise(-v.left_today_paise)} extra today — tomorrow's budget will be lower.`, `आज ${formatPaise(-v.left_today_paise)} ज़्यादा ख़र्च हुआ — कल का बजट उतना कम रहेगा।`)
              : L(`Shabaash! Aaj ${formatPaise(v.left_today_paise)} bache — kal ke budget mein jud jayenge.`, `Well done! You saved ${formatPaise(v.left_today_paise)} today — it moves to tomorrow's budget.`, `शाबाश! आज ${formatPaise(v.left_today_paise)} बचे — कल के बजट में जुड़ जाएँगे।`)}
          </p>
        )}
        {!night && v.yesterday && (
          <p className="mt-3 text-xs text-indigo-100 flex items-center gap-1.5">
            {v.yesterday.saved_paise >= 0 ? <TrendingUp className="w-3.5 h-3.5 text-emerald-300" /> : <TrendingDown className="w-3.5 h-3.5 text-rose-300" />}
            {v.yesterday.saved_paise >= 0
              ? L(`Kal ${formatPaise(v.yesterday.saved_paise)} bache the — aaj ke budget mein jud gaye.`, `Yesterday you saved ${formatPaise(v.yesterday.saved_paise)} — added to today.`, `कल ${formatPaise(v.yesterday.saved_paise)} बचे थे — आज के बजट में जुड़ गए।`)
              : L(`Kal ${formatPaise(-v.yesterday.saved_paise)} zyada kharch hua tha — aaj ka budget utna kam hai.`, `Yesterday you spent ${formatPaise(-v.yesterday.saved_paise)} extra — today's budget is lower.`, `कल ${formatPaise(-v.yesterday.saved_paise)} ज़्यादा ख़र्च हुआ था — आज का बजट उतना कम है।`)}
          </p>
        )}

        {v.today_items.length > 0 && (
          <ul className="mt-3 rounded-2xl bg-white/10 divide-y divide-white/10 text-xs">
            {v.today_items.slice(-6).map((it) => (
              <li key={it.id} className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0 truncate">
                  <span className="font-bold">{it.note || categoryLabel(it.category, lang)}</span>
                  <span className="text-indigo-200"> · {time(it.time)}</span>
                </span>
                <span className="shrink-0 tabular-nums">
                  −{formatPaise(it.amount_paise)} <span className={`font-bold ${it.left_after_paise < 0 ? 'text-rose-200' : 'text-emerald-200'}`}>→ {it.left_after_paise < 0 ? '−' : ''}{formatPaise(Math.abs(it.left_after_paise))}</span>
                </span>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-3 flex items-center justify-between gap-2 flex-wrap text-[11px] text-indigo-100">
          <span>
            {L('Mahine mein bacha', 'Left this month', 'महीने में बचा')}: <b className="text-white">{formatPaise(v.left_month_paise)}</b> · {v.days_left} {L('din', 'days', 'दिन')}
          </span>
          <button onClick={() => setImporting(true)} className="px-3 py-1.5 rounded-xl bg-white text-indigo-900 font-bold flex items-center gap-1.5">
            <MessageSquareText className="w-3.5 h-3.5" /> {L('UPI SMS se jodein', 'Add from UPI SMS', 'UPI SMS से जोड़ें')}
          </button>
        </div>
        {toast && <p className="mt-2 text-xs font-bold text-emerald-200" role="status">{toast}</p>}
      </div>
      {importSheet}
    </section>
  );
};

const BudgetSetup: React.FC<SelfProps & { onDone: () => void; canCancel: boolean }> = ({ self, actions, transactions, onDone, canCancel }) => {
  const L = useL();
  const [income, setIncome] = useState(() => {
    const p = self.daily?.income_paise ?? guessMonthlyIncome(transactions);
    return p ? paiseToUpiAmount(p) : '';
  });
  const [save, setSave] = useState(() => (self.daily?.save_paise ? paiseToUpiAmount(self.daily.save_paise) : ''));
  const inc = parseRupeeInput(income) ?? 0;
  const sav = parseRupeeInput(save) ?? 0;
  const fixed = fixedMonthly(self.bills);
  const days = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
  const total = spendable({ income_paise: inc, save_paise: sav, set_at: '' }, self.bills);
  const perDay = Math.round(total / days);

  return (
    <section className={`${card} !border-indigo-100 space-y-3`} aria-label={L('Roz ka budget', 'Daily budget', 'रोज़ का बजट')}>
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 grid place-items-center shrink-0">
          <Wallet className="w-5 h-5" />
        </span>
        <div>
          <h3 className="text-sm font-extrabold text-ink">{L('Roz ka budget', 'Daily budget', 'रोज़ का बजट')}</h3>
          <p className="text-xs text-muted">
            {L(
              'Mahine ki kamai ko din mein baant dete hain. Har kharche ke baad dikhega kitna bacha; jo bachega wo kal ke budget mein judega.',
              'We split your monthly income into days. After every expense you see what is left; whatever you save moves to tomorrow.',
              'महीने की कमाई को दिनों में बाँट देते हैं। हर ख़र्चे के बाद दिखेगा कितना बचा; जो बचेगा वो कल के बजट में जुड़ेगा।',
            )}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <label className="space-y-1">
          <span className="font-bold text-ink">{L('Mahine ki kamai ₹', 'Monthly income ₹', 'महीने की कमाई ₹')}</span>
          <input inputMode="decimal" value={income} onChange={(e) => setIncome(e.target.value)} placeholder="50000" className={inputCls} />
        </label>
        <label className="space-y-1">
          <span className="font-bold text-ink">{L('Har mahine bachana ₹', 'Save every month ₹', 'हर महीने बचाना ₹')}</span>
          <input inputMode="decimal" value={save} onChange={(e) => setSave(e.target.value)} placeholder="0" className={inputCls} />
        </label>
      </div>
      <div className="rounded-2xl bg-indigo-50/60 p-3 text-xs space-y-1">
        <div className="flex justify-between"><span>{L('Kamai', 'Income', 'कमाई')}</span><b>{formatPaise(inc)}</b></div>
        <div className="flex justify-between text-muted"><span>− {L('Fixed bills (rent, EMI, recharge)', 'Fixed bills (rent, EMI, recharge)', 'फ़िक्स्ड बिल (किराया, EMI, रिचार्ज)')}</span><span>{formatPaise(fixed)}</span></div>
        <div className="flex justify-between text-muted"><span>− {L('Bachat', 'Savings', 'बचत')}</span><span>{formatPaise(sav)}</span></div>
        <div className="flex justify-between pt-1 border-t border-indigo-100 text-sm">
          <span className="font-bold">{L('Roz ka budget', 'Per day', 'रोज़ का बजट')}</span>
          <b className="text-indigo-700">{formatPaise(perDay)}</b>
        </div>
      </div>
      {fixed === 0 && <p className="text-[11px] text-muted">{L('Tip: Bills tab mein rent, EMI, Netflix jaise fixed kharche jod dein — wo roz ke budget se pehle hi alag ho jayenge.', 'Tip: add rent, EMI, Netflix etc. in the Bills tab — they are kept out of the daily budget.', 'टिप: बिल टैब में किराया, EMI जैसे फ़िक्स्ड ख़र्चे जोड़ दें।')}</p>}
      <div className="flex gap-2">
        <button
          disabled={!inc || perDay <= 0}
          onClick={() => {
            actions.setDaily({ income_paise: inc, save_paise: sav });
            onDone();
          }}
          className="flex-1 py-2.5 rounded-xl bg-indigo-700 text-white text-sm font-bold disabled:opacity-40"
        >
          {L('Budget shuru karein', 'Start budget', 'बजट शुरू करें')}
        </button>
        {canCancel && (
          <>
            <button onClick={onDone} className="px-4 py-2.5 rounded-xl bg-gray-100 text-xs font-bold">{L('Cancel', 'Cancel', 'रद्द करें')}</button>
            <button
              onClick={() => {
                if (confirm(L('Roz ka budget band karein?', 'Turn off the daily budget?', 'रोज़ का बजट बंद करें?'))) {
                  actions.setDaily(null);
                  onDone();
                }
              }}
              className="px-3 py-2.5 rounded-xl text-rose-600 text-xs font-bold"
            >
              {L('Band', 'Off', 'बंद')}
            </button>
          </>
        )}
      </div>
    </section>
  );
};
