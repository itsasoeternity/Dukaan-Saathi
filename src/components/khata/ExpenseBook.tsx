/**
 * Expense book, used twice:
 *  - Self: the owner's own daily expenses (ghar, khana, dawai...). Never counted in the shop's numbers.
 *  - Business: shop expenses (kiraya, bijli, staff...), shown next to sales on the dashboard.
 */
import React, { useMemo, useState } from 'react';
import { Plus, Trash2, ChevronLeft, ChevronRight, Wallet } from 'lucide-react';
import type { Book, Transaction } from '../../types';
import type { NewTransaction } from '../../hooks/useLedger';
import { formatPaise, parseRupeeInput } from '../../lib/money';

export const SELF_CATEGORIES = ['Ghar ka saman', 'Khana-peena', 'Bijli/Gas/Paani', 'Phone/Internet', 'Bachche/Padhai', 'Dawai/Doctor', 'Petrol/Travel', 'Kapde', 'Tyohar/Gift', 'EMI/Loan', 'Other'];
export const INCOME_CATEGORIES = ['Salary', 'Business se', 'Kiraya mila', 'Bonus', 'Byaj', 'Gift mila', 'Other'];
export const BUSINESS_CATEGORIES = ['Kiraya (rent)', 'Bijli', 'Staff salary', 'Bhada/Transport', 'Packing saman', 'Repair', 'Chai-paani', 'Other'];

const BAR_COLORS = ['#1F7A5C', '#25D366', '#F5A623', '#E4572E', '#4F46E5', '#0EA5E9', '#A855F7', '#64748B', '#DB2777', '#84CC16', '#94A3B8'];

interface Props {
  book: Book;
  /** expense (default) or income (Self only) */
  kind?: 'expense' | 'income';
  transactions: Transaction[];
  onAdd: (tx: NewTransaction) => unknown;
  onDelete: (id: string) => void;
}

function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export const ExpenseBook: React.FC<Props> = ({ book, kind = 'expense', transactions, onAdd, onDelete }) => {
  const income = kind === 'income';
  const categories = income ? INCOME_CATEGORIES : book === 'self' ? SELF_CATEGORIES : BUSINESS_CATEGORIES;
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(categories[0]);
  const [note, setNote] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [error, setError] = useState<string | null>(null);

  const expenses = useMemo(
    () =>
      transactions
        .filter((t) => t.type === kind && (book === 'self' ? t.book === 'self' : t.book !== 'self'))
        .sort((a, b) => b.confirmed_at.localeCompare(a.confirmed_at)),
    [transactions, book],
  );
  const inMonth = expenses.filter((t) => monthKey(new Date(t.confirmed_at)) === month);
  const total = inMonth.reduce((a, t) => a + t.amount_paise, 0);
  const prevMonthKey = (() => {
    const [y, m] = month.split('-').map(Number);
    return monthKey(new Date(y, m - 2, 1));
  })();
  const prevTotal = expenses.filter((t) => monthKey(new Date(t.confirmed_at)) === prevMonthKey).reduce((a, t) => a + t.amount_paise, 0);
  const byCategory = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of inMonth) m.set(t.category || 'Other', (m.get(t.category || 'Other') ?? 0) + t.amount_paise);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [inMonth]);
  const byDay = useMemo(() => {
    const m = new Map<string, Transaction[]>();
    for (const t of inMonth) {
      const k = new Date(t.confirmed_at).toDateString();
      m.set(k, [...(m.get(k) ?? []), t]);
    }
    return [...m.entries()];
  }, [inMonth]);

  const shiftMonth = (delta: number) => {
    const [y, m] = month.split('-').map(Number);
    setMonth(monthKey(new Date(y, m - 1 + delta, 1)));
  };
  const monthLabel = (() => {
    const [y, m] = month.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  })();

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const paise = parseRupeeInput(amount);
    if (!paise || paise <= 0) return setError('Rashi daaliye');
    setError(null);
    const now = new Date();
    const d = new Date(`${date}T${now.toTimeString().slice(0, 8)}`);
    onAdd({
      customer_id: null,
      type: kind,
      amount_paise: paise,
      note: note.trim() || category,
      source: 'manual',
      book,
      category,
      confirmed_at: (Number.isNaN(d.getTime()) ? now : d).toISOString(),
    });
    setAmount('');
    setNote('');
    setMonth(monthKey(Number.isNaN(d.getTime()) ? now : d));
  };

  const input = 'w-full p-2.5 rounded-xl border border-emerald-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#25D366]';

  return (
    <div className="space-y-4">
      {book === 'self' && !income && (
        <p className="text-[11px] text-[#5F7A6E] bg-white border border-emerald-100 rounded-2xl p-3">
          🔒 Yeh aapka <b>apna kharcha</b> hai — dukaan ki bikri, udhaar, reports aur admin totals mein kabhi nahi gina jata.
        </p>
      )}

      {/* Add */}
      <form onSubmit={add} className="bg-white p-4 rounded-3xl border border-emerald-100 shadow-xs space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="₹ Rashi" className={`${input} text-base font-black`} aria-label="Rashi" />
          <input type="date" value={date} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDate(e.target.value)} className={input} aria-label="Tareekh" />
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" className={`${input} col-span-2`} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${category === c ? 'bg-[#0B3D2E] text-white border-[#0B3D2E]' : 'bg-gray-50 text-gray-700 border-gray-200'}`}
            >
              {c}
            </button>
          ))}
        </div>
        {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
        <button type="submit" className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#0B3D2E] text-white text-xs font-bold flex items-center justify-center gap-1.5">
          <Plus className="w-4 h-4" /> {income ? 'Aamdani jodein' : 'Kharcha jodein'}
        </button>
      </form>

      {/* Month summary */}
      <div className="bg-white p-4 rounded-3xl border border-emerald-100 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <button onClick={() => shiftMonth(-1)} className="p-1.5 rounded-lg hover:bg-gray-100" aria-label="Pichla mahina">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="text-center">
            <p className="text-xs font-bold text-[#5F7A6E]">{monthLabel}</p>
            <p className="text-2xl font-black text-[#0B3D2E]">{formatPaise(total)}</p>
            <p className="text-[10px] text-gray-500">
              {inMonth.length} {income ? 'entries' : 'kharche'} • pichle mahine {formatPaise(prevTotal)}
              {prevTotal > 0 && total > 0 ? ` (${total >= prevTotal ? '+' : '−'}${Math.round(Math.abs(total - prevTotal) * 100 / prevTotal)}%)` : ''}
            </p>
          </div>
          <button onClick={() => shiftMonth(1)} disabled={month >= monthKey(new Date())} className="p-1.5 rounded-lg hover:bg-gray-100 disabled:opacity-30" aria-label="Agla mahina">
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        {byCategory.length > 0 && (
          <div className="space-y-1.5">
            {byCategory.map(([cat, amt], i) => (
              <div key={cat} className="text-xs">
                <div className="flex justify-between">
                  <span className="font-semibold text-[#123D31]">{cat}</span>
                  <span className="font-bold">
                    {formatPaise(amt)} <span className="text-gray-400 font-normal">({Math.round((amt * 100) / total)}%)</span>
                  </span>
                </div>
                <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${(amt * 100) / byCategory[0][1]}%`, background: BAR_COLORS[i % BAR_COLORS.length] }} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Entries by day */}
      <div className="bg-white p-4 rounded-3xl border border-emerald-100 shadow-xs space-y-3">
        {byDay.length === 0 && (
          <p className="text-xs text-gray-400 italic text-center py-6 flex flex-col items-center gap-2">
            <Wallet className="w-6 h-6" /> Is mahine {income ? 'koi aamdani' : 'koi kharcha'} nahi likha.
          </p>
        )}
        {byDay.map(([day, list]) => (
          <div key={day}>
            <div className="flex justify-between text-[11px] font-bold text-[#5F7A6E] mb-1">
              <span>{new Date(day).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
              <span>{formatPaise(list.reduce((a, t) => a + t.amount_paise, 0))}</span>
            </div>
            <div className="space-y-1">
              {list.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-gray-50 border border-gray-100 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-[#123D31] truncate">{t.note}</p>
                    <p className="text-[10px] text-gray-500">{t.category}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className={`font-black ${income ? 'text-emerald-700' : 'text-rose-600'}`}>{income ? '+' : '−'}{formatPaise(t.amount_paise)}</span>
                    <button
                      onClick={() => confirm('Yeh entry delete karein?') && onDelete(t.id)}
                      className="p-1 rounded-lg text-gray-300 hover:text-rose-600 hover:bg-rose-50"
                      aria-label="Kharcha delete karein"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
