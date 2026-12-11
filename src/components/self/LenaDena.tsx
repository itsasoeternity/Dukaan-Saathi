/** Personal lena-dena with friends and relatives: who owes me, whom I owe, with full history. */
import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Plus, Search, Send, Trash2, X, UserPlus } from 'lucide-react';
import type { SelfProps } from './selfTypes';
import { card, inputCls } from './selfTypes';
import { contactBalances, lenaDenaTotals } from '../../lib/selfFinance';
import { formatPaise, parseRupeeInput } from '../../lib/money';
import { createWhatsAppShareUrl, createWhatsAppUrl } from '../../lib/reminders';
import { formatRelativeDate } from '../../utils/formatters';
import { localeOf, useL, useLang } from '../../lib/i18n';

export const LenaDena: React.FC<SelfProps> = ({ transactions, self, actions, addTransaction, deleteTransaction, profile }) => {
  const L = useL();
  const lang = useLang();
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
      note: entry.note.trim() || (entry.type === 'credit' ? L('Maine diya', 'I gave', 'मैंने दिया') : L('Maine liya / wapas mila', 'I took / got back', 'मैंने लिया / वापस मिला')),
      source: 'manual',
      book: 'self',
    });
    setEntry(null);
  };

  const remind = () => {
    if (!open || openBal <= 0) return;
    const sign = profile.owner ? `\n— ${profile.owner}` : '';
    const amt = formatPaise(openBal);
    const text = L(
      `Namaste ${open.name} 🙏\n\nYaad dila raha/rahi hoon — mere *${amt}* aapke paas baaki hain.\n\nSuvidha ho to lauta dena.\nDhanyavaad!${sign}`,
      `Hello ${open.name} 🙏\n\nA gentle reminder — *${amt}* of mine is still with you.\n\nPlease return it when convenient.\nThank you!${sign}`,
      `नमस्ते ${open.name} 🙏\n\nयाद दिला रहा/रही हूँ — मेरे *${amt}* आपके पास बाकी हैं।\n\nसुविधा हो तो लौटा देना।\nधन्यवाद!${sign}`,
    );
    window.open((open.phone && createWhatsAppUrl(open.phone, text)) || createWhatsAppShareUrl(text), '_blank', 'noopener');
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className={`${card} !p-4`}>
          <p className="text-xs text-muted font-semibold">{L('Mujhe lena hai', 'I will get', 'मुझे लेना है')}</p>
          <p className="text-xl font-black text-emerald-700">{formatPaise(totals.lena_paise)}</p>
        </div>
        <div className={`${card} !p-4`}>
          <p className="text-xs text-muted font-semibold">{L('Mujhe dena hai', 'I have to give', 'मुझे देना है')}</p>
          <p className="text-xl font-black text-rose-600">{formatPaise(totals.dena_paise)}</p>
        </div>
      </div>

      <div className={card}>
        <div className="flex gap-2 mb-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={L('Naam dhoondhein', 'Search name', 'नाम खोजें')} className={`${inputCls} pl-9`} />
          </div>
          <button onClick={() => setAdding(true)} className="px-3 rounded-xl bg-brand-900 text-white text-xs font-bold flex items-center gap-1">
            <UserPlus className="w-4 h-4" /> {L('Naya', 'New', 'नया')}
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
            className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3 p-3 rounded-2xl bg-canvas"
          >
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={L('Naam (jaise Ramesh bhaiya)', 'Name (e.g. Ramesh)', 'नाम (जैसे रमेश भैया)')} className={inputCls} />
            <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={L('Mobile (optional)', 'Mobile (optional)', 'मोबाइल (वैकल्पिक)')} className={inputCls} />
            <div className="flex gap-2">
              <button type="submit" className="flex-1 rounded-xl bg-brand-900 text-white text-xs font-bold">{L('Jodein', 'Add', 'जोड़ें')}</button>
              <button type="button" onClick={() => setAdding(false)} className="px-3 rounded-xl bg-white text-xs font-bold">{L('Cancel', 'Cancel', 'रद्द करें')}</button>
            </div>
          </form>
        )}
        {list.length === 0 && <p className="text-xs text-gray-400 italic text-center py-6">{L('Kisi ko paise diye ya liye? Unka naam jodein.', 'Lent or borrowed money? Add their name.', 'किसी को पैसे दिए या लिए? उनका नाम जोड़ें।')}</p>}
        <div className="space-y-2">
          {list.map(({ c, bal }) => (
            <button key={c.id} onClick={() => setOpenId(c.id)} className="w-full flex items-center justify-between gap-2 p-3 rounded-2xl bg-gray-50 border border-gray-100 hover:bg-emerald-50/50 text-left text-xs">
              <span className="font-bold text-ink truncate">{c.name}</span>
              <span className={`font-black shrink-0 ${bal > 0 ? 'text-emerald-700' : bal < 0 ? 'text-rose-600' : 'text-gray-400'}`}>
                {bal > 0 ? `${L('Lena', 'To get', 'लेना')} ${formatPaise(bal)}` : bal < 0 ? `${L('Dena', 'To give', 'देना')} ${formatPaise(-bal)}` : L('Hisaab barabar', 'Settled', 'हिसाब बराबर')}
              </span>
            </button>
          ))}
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="bg-brand-900 text-white p-4 flex items-center justify-between">
              <div>
                <h3 className="font-extrabold">{open.name}</h3>
                <p className={`text-xs font-bold ${openBal > 0 ? 'text-wa' : openBal < 0 ? 'text-rose-200' : 'text-emerald-200'}`}>
                  {openBal > 0 ? `${L('Inse lena hai', 'Owes you', 'इनसे लेना है')} ${formatPaise(openBal)}` : openBal < 0 ? `${L('Inko dena hai', 'You owe', 'इनको देना है')} ${formatPaise(-openBal)}` : L('Hisaab barabar', 'Settled', 'हिसाब बराबर')}
                </p>
              </div>
              <button onClick={() => { setOpenId(null); setEntry(null); }} className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center" aria-label={L('Band karein', 'Close', 'बंद करें')}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <button onClick={() => setEntry({ type: 'credit', amount: '', note: '' })} className="py-2.5 rounded-xl bg-rose-600 text-white font-bold flex items-center justify-center gap-1">
                  <ArrowUpRight className="w-4 h-4" /> {L('Maine diya', 'I gave', 'मैंने दिया')}
                </button>
                <button onClick={() => setEntry({ type: 'payment', amount: '', note: '' })} className="py-2.5 rounded-xl bg-wa text-brand-900 font-bold flex items-center justify-center gap-1">
                  <ArrowDownLeft className="w-4 h-4" /> {L('Maine liya / mila', 'I took / got', 'मैंने लिया / मिला')}
                </button>
              </div>
              {entry && (
                <div className="p-3 rounded-2xl bg-canvas space-y-2 text-xs">
                  <p className="font-bold">{entry.type === 'credit' ? L('Maine diya (ya wapas lautaya)', 'I gave (or paid back)', 'मैंने दिया (या वापस लौटाया)') : L('Maine liya (ya wapas mila)', 'I took (or got back)', 'मैंने लिया (या वापस मिला)')}</p>
                  <input autoFocus inputMode="decimal" value={entry.amount} onChange={(e) => setEntry({ ...entry, amount: e.target.value })} placeholder={`₹ ${L('Rashi', 'Amount', 'राशि')}`} className={`${inputCls} text-base font-black`} />
                  <input value={entry.note} onChange={(e) => setEntry({ ...entry, note: e.target.value })} placeholder={L('Note (optional)', 'Note (optional)', 'नोट (वैकल्पिक)')} className={inputCls} />
                  <button onClick={saveEntry} disabled={!parseRupeeInput(entry.amount)} className="w-full py-2 rounded-xl bg-brand-900 text-white font-bold disabled:opacity-40 flex items-center justify-center gap-1">
                    <Plus className="w-4 h-4" /> {L('Save', 'Save', 'सेव करें')}
                  </button>
                </div>
              )}
              {openBal > 0 && (
                <button onClick={remind} className="w-full py-2 rounded-xl border border-line-strong text-xs font-bold text-brand-900 flex items-center justify-center gap-1">
                  <Send className="w-4 h-4" /> {L('WhatsApp par yaad dilayein', 'Remind on WhatsApp', 'WhatsApp पर याद दिलाएँ')}
                </button>
              )}
              <div className="space-y-1.5">
                {history.length === 0 && <p className="text-xs text-gray-400 italic text-center py-3">{L('Abhi koi entry nahi.', 'No entries yet.', 'अभी कोई एंट्री नहीं।')}</p>}
                {history.map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-gray-50 border border-gray-100 text-xs">
                    <div>
                      <p className="font-bold">{t.note}</p>
                      <p className="text-[10px] text-gray-500">{formatRelativeDate(t.confirmed_at, lang)} • {new Date(t.confirmed_at).toLocaleDateString(localeOf(lang))}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className={`font-black ${t.type === 'credit' ? 'text-rose-600' : 'text-emerald-700'}`}>
                        {t.type === 'credit' ? '−' : '+'}{formatPaise(t.amount_paise)}
                      </span>
                      <button onClick={() => confirm(L('Entry delete karein?', 'Delete this entry?', 'एंट्री हटाएँ?')) && deleteTransaction(t.id)} className="p-1 text-gray-300 hover:text-rose-600" aria-label={L('Entry delete karein', 'Delete entry', 'एंट्री हटाएँ')}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <button
                onClick={() => {
                  if (confirm(L(`${open.name} aur unki saari entries delete karein?`, `Delete ${open.name} and all their entries?`, `${open.name} और उनकी सारी एंट्री हटाएँ?`))) {
                    actions.deleteContact(open.id);
                    setOpenId(null);
                  }
                }}
                className="text-xs font-bold text-rose-600 hover:underline"
              >
                {L('Naam aur entries delete karein', 'Delete name and entries', 'नाम और एंट्री हटाएँ')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
