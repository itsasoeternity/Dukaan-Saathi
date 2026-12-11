/** Recurring bills and EMIs: rent, bijli, school fees, LIC, recharge. "Pay kiya" records the expense and moves the date. */
import React, { useState } from 'react';
import { CalendarClock, Plus, Trash2, Pencil } from 'lucide-react';
import type { RecurringBill } from '../../types';
import type { SelfProps } from './selfTypes';
import { card, inputCls } from './selfTypes';
import { billState } from '../../lib/selfFinance';
import { formatPaise, paiseToUpiAmount, parseRupeeInput } from '../../lib/money';
import { SELF_CATEGORIES } from '../khata/ExpenseBook';
import { localeOf, useL, useLang, type Translate } from '../../lib/i18n';
import { categoryLabel } from '../../lib/categoryLabels';

const freqFor = (L: Translate): Record<RecurringBill['frequency'], string> => ({
  monthly: L('Har mahine', 'Monthly', 'हर महीने'),
  quarterly: L('Har 3 mahine', 'Every 3 months', 'हर 3 महीने'),
  yearly: L('Har saal', 'Yearly', 'हर साल'),
  once: L('Ek baar', 'Once', 'एक बार'),
});
const presetsFor = (L: Translate): Array<[string, string]> => [
  [L('Ghar ka kiraya', 'House rent', 'घर का किराया'), 'Ghar ka saman'],
  [L('Bijli bill', 'Electricity bill', 'बिजली बिल'), 'Bijli/Gas/Paani'],
  [L('Gas cylinder', 'Gas cylinder', 'गैस सिलेंडर'), 'Bijli/Gas/Paani'],
  [L('Mobile recharge', 'Mobile recharge', 'मोबाइल रिचार्ज'), 'Phone/Internet'],
  [L('School fees', 'School fees', 'स्कूल फ़ीस'), 'Bachche/Padhai'],
  [L('Bike/Ghar EMI', 'Bike/home EMI', 'बाइक/घर EMI'), 'EMI/Loan'],
  [L('LIC / Insurance', 'LIC / insurance', 'LIC / बीमा'), 'EMI/Loan'],
];

const today = () => new Date().toISOString().slice(0, 10);

export const SelfBills: React.FC<SelfProps> = ({ self, actions }) => {
  const L = useL();
  const lang = useLang();
  const FREQ = freqFor(L);
  const PRESETS = presetsFor(L);
  const [form, setForm] = useState<{ id?: string; title: string; amount: string; category: string; frequency: RecurringBill['frequency']; next_due: string } | null>(null);
  const bills = [...self.bills].sort((a, b) => Number(b.active) - Number(a.active) || a.next_due.localeCompare(b.next_due));
  const monthlyTotal = self.bills
    .filter((b) => b.active)
    .reduce((a, b) => a + (b.frequency === 'monthly' ? b.amount_paise : b.frequency === 'quarterly' ? b.amount_paise / 3 : b.frequency === 'yearly' ? b.amount_paise / 12 : 0), 0);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const paise = parseRupeeInput(form.amount);
    if (!form.title.trim() || !paise) return;
    actions.saveBill({ id: form.id, title: form.title.trim(), amount_paise: paise, category: form.category, frequency: form.frequency, next_due: form.next_due });
    setForm(null);
  };

  return (
    <div className="space-y-4">
      <div className={`${card} flex items-center justify-between gap-3`}>
        <div>
          <p className="text-xs text-muted font-semibold">{L('Har mahine ke fixed kharche (lagbhag)', 'Fixed monthly costs (approx.)', 'हर महीने के फ़िक्स्ड ख़र्चे (लगभग)')}</p>
          <p className="text-xl font-black text-brand-900">{formatPaise(Math.round(monthlyTotal))}</p>
        </div>
        <button onClick={() => setForm({ title: '', amount: '', category: 'Ghar ka saman', frequency: 'monthly', next_due: today() })} className="px-4 py-2.5 rounded-xl bg-brand-900 text-white text-xs font-bold flex items-center gap-1">
          <Plus className="w-4 h-4" /> {L('Bill jodein', 'Add bill', 'बिल जोड़ें')}
        </button>
      </div>

      {form && (
        <form onSubmit={save} className={`${card} space-y-2 text-xs`}>
          {!form.id && (
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map(([t, c]) => (
                <button key={t} type="button" onClick={() => setForm({ ...form, title: t, category: c })} className="px-2.5 py-1 rounded-full bg-canvas border border-line-strong font-bold">
                  {t}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <input autoFocus value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={L('Naam (jaise Bijli bill)', 'Name (e.g. Electricity bill)', 'नाम (जैसे बिजली बिल)')} className={`${inputCls} col-span-2`} />
            <input inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder={`₹ ${L('Rashi', 'Amount', 'राशि')}`} className={inputCls} />
            <input type="date" value={form.next_due} onChange={(e) => setForm({ ...form, next_due: e.target.value })} className={inputCls} aria-label={L('Agli due date', 'Next due date', 'अगली देय तारीख़')} />
            <select value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value as RecurringBill['frequency'] })} className={`${inputCls} bg-white`}>
              {Object.entries(FREQ).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={`${inputCls} bg-white`}>
              {SELF_CATEGORIES.map((c) => (
                <option key={c} value={c}>{categoryLabel(c, lang)}</option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <button type="submit" className="flex-1 py-2.5 rounded-xl bg-brand-900 text-white font-bold">{L('Save', 'Save', 'सेव करें')}</button>
            <button type="button" onClick={() => setForm(null)} className="px-4 py-2.5 rounded-xl bg-gray-100 font-bold">{L('Cancel', 'Cancel', 'रद्द करें')}</button>
          </div>
        </form>
      )}

      <div className={`${card} space-y-2`}>
        {bills.length === 0 && (
          <p className="text-xs text-gray-400 italic text-center py-6 flex flex-col items-center gap-2">
            <CalendarClock className="w-6 h-6" /> {L('Koi bill nahi. Rent, bijli, EMI jodein — date aane par Home par dikhenge.', 'No bills. Add rent, electricity, EMI — they show on Home when due.', 'कोई बिल नहीं। किराया, बिजली, EMI जोड़ें — तारीख़ आने पर होम पर दिखेंगे।')}
          </p>
        )}
        {bills.map((b) => {
          const s = billState(b);
          const tone =
            s.state === 'overdue' ? 'text-rose-600' : s.state === 'today' ? 'text-amber-700' : s.state === 'soon' ? 'text-amber-600' : 'text-muted';
          return (
            <div key={b.id} className={`p-3 rounded-2xl border text-xs flex items-center justify-between gap-2 ${b.active ? 'bg-gray-50 border-gray-100' : 'bg-white border-dashed border-gray-200 opacity-60'}`}>
              <div className="min-w-0">
                <p className="font-bold text-ink truncate">{b.title} • {formatPaise(b.amount_paise)}</p>
                <p className={`text-[10px] font-bold ${tone}`}>
                  {!b.active
                    ? L('Pay ho gaya', 'Paid', 'चुका दिया')
                    : s.state === 'overdue'
                      ? L(`${-s.days} din pehle due tha`, `${-s.days} days overdue`, `${-s.days} दिन पहले देय था`)
                      : s.state === 'today'
                        ? L('Aaj due', 'Due today', 'आज देय')
                        : `${L('Due', 'Due', 'देय')} ${new Date(b.next_due).toLocaleDateString(localeOf(lang), { day: 'numeric', month: 'short' })} (${s.days} ${L('din', 'days', 'दिन')})`}{' '}
                  • {FREQ[b.frequency]}
                </p>
                {b.last_paid_at && <p className="text-[10px] text-gray-400">{L('Pichli baar pay', 'Last paid', 'पिछली बार चुकाया')}: {new Date(b.last_paid_at).toLocaleDateString(localeOf(lang))}</p>}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {b.active && (
                  <button
                    onClick={() => {
                      const v = prompt(L(`${b.title}: kitna pay kiya? (kharche mein likha jayega)`, `${b.title}: how much did you pay? (added to expenses)`, `${b.title}: कितना चुकाया? (ख़र्चे में लिखा जाएगा)`), paiseToUpiAmount(b.amount_paise));
                      const p = v ? parseRupeeInput(v) : null;
                      if (p) actions.payBill(b.id, p);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-wa text-brand-900 font-bold"
                  >
                    {L('Pay kiya', 'Paid', 'चुका दिया')}
                  </button>
                )}
                <button
                  onClick={() => setForm({ id: b.id, title: b.title, amount: paiseToUpiAmount(b.amount_paise), category: b.category, frequency: b.frequency, next_due: b.next_due })}
                  className="p-1.5 text-gray-400 hover:text-brand"
                  aria-label={L('Bill badlein', 'Edit bill', 'बिल बदलें')}
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => confirm(L('Bill hatayein?', 'Delete this bill?', 'बिल हटाएँ?')) && actions.deleteBill(b.id)} className="p-1.5 text-gray-400 hover:text-rose-600" aria-label={L('Bill hatayein', 'Delete bill', 'बिल हटाएँ')}>
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
