/** Personal lena-dena with friends and relatives: who owes me, whom I owe, with full history. */
import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Plus, Search, Send, Trash2, X, UserPlus } from 'lucide-react';
import type { SelfProps } from './selfTypes';
import { card, inputCls } from './selfTypes';
import { contactBalances, lenaDenaTotals } from '../../lib/selfFinance';
import { formatPaise, parseRupeeInput } from '../../lib/money';
import { createWhatsAppShareUrl, createWhatsAppUrl } from '../../lib/reminders';
import { formatRelativeDate } from '../../utils/formatters';

export const LenaDena: React.FC<SelfProps> = ({ transactions, self, actions, addTransaction, deleteTransaction, profile }) => {
  const balances = useMemo(() => contactBalances(transactions), [transactions]);
  const totals = lenaDenaTotals(balances);
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [entry, setEntry] = useState<{ type: 'credit' | 'payment'; amount: string; note: string } | null>(null);

  const list = self.contacts
    .filter((c) => !query || c.name.toLowerCase().includes(query.toLowerCase()))
    .map((c) => ({ c, bal: balances.get(c.id) ?? 0 }))
    .sort((a, b) => Math.abs(b.bal) - Math.abs(a.bal));
  const open = self.contacts.find((c) => c.id === openId) ?? null;
  const openBal = open ? balances.get(open.id) ?? 0 : 0;
  const history = open
    ? transactions.filter((t) => t.book === 'self' && t.customer_id === open.id).sort((a, b) => b.confirmed_at.localeCompare(a.confirmed_at))
    : [];

  const saveEntry = () => {
    if (!open || !entry) return;
    const paise = parseRupeeInput(entry.amount);
    if (!paise || paise <= 0) return;
    addTransaction({
      customer_id: open.id,
      type: entry.type,
      amount_paise: paise,
      note: entry.note.trim() || (entry.type === 'credit' ? 'Maine diya' : 'Maine liya / wapas mila'),
      source: 'manual',
      book: 'self',
    });
    setEntry(null);
  };

  const remind = () => {
    if (!open || openBal <= 0) return;
    const text = `Namaste ${open.name} 🙏\n\nYaad dila raha/rahi hoon — mere *${formatPaise(openBal)}* aapke paas baaki hain.\n\nSuvidha ho to lauta dena.\nDhanyavaad!${profile.owner ? `\n— ${profile.owner}` : ''}`;
    window.open((open.phone && createWhatsAppUrl(open.phone, text)) || createWhatsAppShareUrl(text), '_blank', 'noopener');
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className={`${card} !p-4`}>
          <p className="text-xs text-[#5F7A6E] font-semibold">Mujhe lena hai</p>
          <p className="text-xl font-black text-emerald-700">{formatPaise(totals.lena_paise)}</p>
        </div>
        <div className={`${card} !p-4`}>
          <p className="text-xs text-[#5F7A6E] font-semibold">Mujhe dena hai</p>
          <p className="text-xl font-black text-rose-600">{formatPaise(totals.dena_paise)}</p>
        </div>
      </div>

      <div className={card}>
        <div className="flex gap-2 mb-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Naam dhoondhein" className={`${inputCls} pl-9`} />
          </div>
          <button onClick={() => setAdding(true)} className="px-3 rounded-xl bg-[#0B3D2E] text-white text-xs font-bold flex items-center gap-1">
            <UserPlus className="w-4 h-4" /> Naya
          </button>
        </div>
        {adding && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              const c = actions.addContact({ name, phone, note: '' });
              setName('');
              setPhone('');
              setAdding(false);
              setOpenId(c.id);
            }}
            className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3 p-3 rounded-2xl bg-[#F2F8F5]"
          >
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Naam (jaise Ramesh bhaiya)" className={inputCls} />
            <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Mobile (optional)" className={inputCls} />
            <div className="flex gap-2">
              <button type="submit" className="flex-1 rounded-xl bg-[#0B3D2E] text-white text-xs font-bold">Jodein</button>
              <button type="button" onClick={() => setAdding(false)} className="px-3 rounded-xl bg-white text-xs font-bold">Cancel</button>
            </div>
          </form>
        )}
        {list.length === 0 && <p className="text-xs text-gray-400 italic text-center py-6">Kisi ko paise diye ya liye? Unka naam jodein.</p>}
        <div className="space-y-2">
          {list.map(({ c, bal }) => (
            <button key={c.id} onClick={() => setOpenId(c.id)} className="w-full flex items-center justify-between gap-2 p-3 rounded-2xl bg-gray-50 border border-gray-100 hover:bg-emerald-50/50 text-left text-xs">
              <span className="font-bold text-[#123D31] truncate">{c.name}</span>
              <span className={`font-black shrink-0 ${bal > 0 ? 'text-emerald-700' : bal < 0 ? 'text-rose-600' : 'text-gray-400'}`}>
                {bal > 0 ? `Lena ${formatPaise(bal)}` : bal < 0 ? `Dena ${formatPaise(-bal)}` : 'Hisaab barabar'}
              </span>
            </button>
          ))}
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="bg-[#0B3D2E] text-white p-4 flex items-center justify-between">
              <div>
                <h3 className="font-extrabold">{open.name}</h3>
                <p className={`text-xs font-bold ${openBal > 0 ? 'text-[#25D366]' : openBal < 0 ? 'text-rose-200' : 'text-emerald-200'}`}>
                  {openBal > 0 ? `Inse lena hai ${formatPaise(openBal)}` : openBal < 0 ? `Inko dena hai ${formatPaise(-openBal)}` : 'Hisaab barabar'}
                </p>
              </div>
              <button onClick={() => { setOpenId(null); setEntry(null); }} className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center" aria-label="Band karein">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <button onClick={() => setEntry({ type: 'credit', amount: '', note: '' })} className="py-2.5 rounded-xl bg-rose-600 text-white font-bold flex items-center justify-center gap-1">
                  <ArrowUpRight className="w-4 h-4" /> Maine diya
                </button>
                <button onClick={() => setEntry({ type: 'payment', amount: '', note: '' })} className="py-2.5 rounded-xl bg-[#25D366] text-[#0B3D2E] font-bold flex items-center justify-center gap-1">
                  <ArrowDownLeft className="w-4 h-4" /> Maine liya / mila
                </button>
              </div>
              {entry && (
                <div className="p-3 rounded-2xl bg-[#F2F8F5] space-y-2 text-xs">
                  <p className="font-bold">{entry.type === 'credit' ? 'Maine diya (ya wapas lautaya)' : 'Maine liya (ya wapas mila)'}</p>
                  <input autoFocus inputMode="decimal" value={entry.amount} onChange={(e) => setEntry({ ...entry, amount: e.target.value })} placeholder="₹ Rashi" className={`${inputCls} text-base font-black`} />
                  <input value={entry.note} onChange={(e) => setEntry({ ...entry, note: e.target.value })} placeholder="Note (optional)" className={inputCls} />
                  <button onClick={saveEntry} disabled={!parseRupeeInput(entry.amount)} className="w-full py-2 rounded-xl bg-[#0B3D2E] text-white font-bold disabled:opacity-40 flex items-center justify-center gap-1">
                    <Plus className="w-4 h-4" /> Save
                  </button>
                </div>
              )}
              {openBal > 0 && (
                <button onClick={remind} className="w-full py-2 rounded-xl border border-emerald-200 text-xs font-bold text-[#0B3D2E] flex items-center justify-center gap-1">
                  <Send className="w-4 h-4" /> WhatsApp par yaad dilayein
                </button>
              )}
              <div className="space-y-1.5">
                {history.length === 0 && <p className="text-xs text-gray-400 italic text-center py-3">Abhi koi entry nahi.</p>}
                {history.map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-gray-50 border border-gray-100 text-xs">
                    <div>
                      <p className="font-bold">{t.note}</p>
                      <p className="text-[10px] text-gray-500">{formatRelativeDate(t.confirmed_at)} • {new Date(t.confirmed_at).toLocaleDateString('en-IN')}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className={`font-black ${t.type === 'credit' ? 'text-rose-600' : 'text-emerald-700'}`}>
                        {t.type === 'credit' ? '−' : '+'}{formatPaise(t.amount_paise)}
                      </span>
                      <button onClick={() => confirm('Entry delete karein?') && deleteTransaction(t.id)} className="p-1 text-gray-300 hover:text-rose-600" aria-label="Entry delete karein">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <button
                onClick={() => {
                  if (confirm(`${open.name} aur unki saari entries delete karein?`)) {
                    actions.deleteContact(open.id);
                    setOpenId(null);
                  }
                }}
                className="text-xs font-bold text-rose-600 hover:underline"
              >
                Naam aur entries delete karein
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
