/** Recurring bills and EMIs: rent, bijli, school fees, LIC, recharge. "Pay kiya" records the expense and moves the date. */
import React, { useState } from 'react';
import { CalendarClock, Plus, Trash2, Pencil } from 'lucide-react';
import type { RecurringBill } from '../../types';
import type { SelfProps } from './selfTypes';
import { card, inputCls } from './selfTypes';
import { billState } from '../../lib/selfFinance';
import { formatPaise, paiseToUpiAmount, parseRupeeInput } from '../../lib/money';
import { SELF_CATEGORIES } from '../khata/ExpenseBook';

const FREQ: Record<RecurringBill['frequency'], string> = { monthly: 'Har mahine', quarterly: 'Har 3 mahine', yearly: 'Har saal', once: 'Ek baar' };
const PRESETS: Array<[string, string]> = [
  ['Ghar ka kiraya', 'Ghar ka saman'],
  ['Bijli bill', 'Bijli/Gas/Paani'],
  ['Gas cylinder', 'Bijli/Gas/Paani'],
  ['Mobile recharge', 'Phone/Internet'],
  ['School fees', 'Bachche/Padhai'],
  ['Bike/Ghar EMI', 'EMI/Loan'],
  ['LIC / Insurance', 'EMI/Loan'],
];

const today = () => new Date().toISOString().slice(0, 10);

export const SelfBills: React.FC<SelfProps> = ({ self, actions }) => {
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
          <p className="text-xs text-[#5F7A6E] font-semibold">Har mahine ke fixed kharche (lagbhag)</p>
          <p className="text-xl font-black text-[#0B3D2E]">{formatPaise(Math.round(monthlyTotal))}</p>
        </div>
        <button onClick={() => setForm({ title: '', amount: '', category: 'Ghar ka saman', frequency: 'monthly', next_due: today() })} className="px-4 py-2.5 rounded-xl bg-[#0B3D2E] text-white text-xs font-bold flex items-center gap-1">
          <Plus className="w-4 h-4" /> Bill jodein
        </button>
      </div>

      {form && (
        <form onSubmit={save} className={`${card} space-y-2 text-xs`}>
          {!form.id && (
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map(([t, c]) => (
                <button key={t} type="button" onClick={() => setForm({ ...form, title: t, category: c })} className="px-2.5 py-1 rounded-full bg-[#F2F8F5] border border-emerald-200 font-bold">
                  {t}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <input autoFocus value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Naam (jaise Bijli bill)" className={`${inputCls} col-span-2`} />
            <input inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="₹ Rashi" className={inputCls} />
            <input type="date" value={form.next_due} onChange={(e) => setForm({ ...form, next_due: e.target.value })} className={inputCls} aria-label="Agli due date" />
            <select value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value as RecurringBill['frequency'] })} className={`${inputCls} bg-white`}>
              {Object.entries(FREQ).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={`${inputCls} bg-white`}>
              {SELF_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <button type="submit" className="flex-1 py-2.5 rounded-xl bg-[#0B3D2E] text-white font-bold">Save</button>
            <button type="button" onClick={() => setForm(null)} className="px-4 py-2.5 rounded-xl bg-gray-100 font-bold">Cancel</button>
          </div>
        </form>
      )}

      <div className={`${card} space-y-2`}>
        {bills.length === 0 && (
          <p className="text-xs text-gray-400 italic text-center py-6 flex flex-col items-center gap-2">
            <CalendarClock className="w-6 h-6" /> Koi bill nahi. Rent, bijli, EMI jodein — date aane par Home par dikhenge.
          </p>
        )}
        {bills.map((b) => {
          const s = billState(b);
          const tone =
            s.state === 'overdue' ? 'text-rose-600' : s.state === 'today' ? 'text-amber-700' : s.state === 'soon' ? 'text-amber-600' : 'text-[#5F7A6E]';
          return (
            <div key={b.id} className={`p-3 rounded-2xl border text-xs flex items-center justify-between gap-2 ${b.active ? 'bg-gray-50 border-gray-100' : 'bg-white border-dashed border-gray-200 opacity-60'}`}>
              <div className="min-w-0">
                <p className="font-bold text-[#123D31] truncate">{b.title} • {formatPaise(b.amount_paise)}</p>
                <p className={`text-[10px] font-bold ${tone}`}>
                  {!b.active
                    ? 'Pay ho gaya'
                    : s.state === 'overdue'
                      ? `${-s.days} din pehle due tha`
                      : s.state === 'today'
                        ? 'Aaj due'
                        : `Due ${new Date(b.next_due).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} (${s.days} din)`}{' '}
                  • {FREQ[b.frequency]}
                </p>
                {b.last_paid_at && <p className="text-[10px] text-gray-400">Pichli baar pay: {new Date(b.last_paid_at).toLocaleDateString('en-IN')}</p>}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {b.active && (
                  <button
                    onClick={() => {
                      const v = prompt(`${b.title}: kitna pay kiya? (kharche mein likha jayega)`, paiseToUpiAmount(b.amount_paise));
                      const p = v ? parseRupeeInput(v) : null;
                      if (p) actions.payBill(b.id, p);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#25D366] text-[#0B3D2E] font-bold"
                  >
                    Pay kiya
                  </button>
                )}
                <button
                  onClick={() => setForm({ id: b.id, title: b.title, amount: paiseToUpiAmount(b.amount_paise), category: b.category, frequency: b.frequency, next_due: b.next_due })}
                  className="p-1.5 text-gray-400 hover:text-[#1F7A5C]"
                  aria-label="Bill badlein"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => confirm('Bill hatayein?') && actions.deleteBill(b.id)} className="p-1.5 text-gray-400 hover:text-rose-600" aria-label="Bill hatayein">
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
