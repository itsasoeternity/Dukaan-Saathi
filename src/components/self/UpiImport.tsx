/**
 * Paste (or share from the SMS app) bank / UPI messages -> expense and income entries.
 * Everything is read on the phone; SMS text is not sent to any server.
 */
import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ClipboardPaste, MessageSquareText, X } from 'lucide-react';
import type { SelfProps } from './selfTypes';
import { inputCls } from './selfTypes';
import { billFor, parseBankSms, type SmsTxn } from '../../lib/upiSms';
import { formatPaise } from '../../lib/money';
import { INCOME_CATEGORIES, SELF_CATEGORIES } from '../khata/ExpenseBook';
import { localeOf, useL, useLang } from '../../lib/i18n';
import { categoryLabel } from '../../lib/categoryLabels';
import { localDay } from '../../lib/dailyBudget';

type Row = SmsTxn & { pick: boolean; dup: boolean; bill_id: string | null };

export const UpiImport: React.FC<Pick<SelfProps, 'self' | 'actions' | 'addTransaction'> & { initialText?: string; onClose: () => void; onDone: (n: number) => void }> = (p) => {
  const L = useL();
  const lang = useLang();
  const [text, setText] = useState(p.initialText ?? '');
  const [rows, setRows] = useState<Row[] | null>(null);
  const known = useMemo(() => new Set(p.self.upi_refs ?? []), [p.self.upi_refs]);

  const read = (t: string) => {
    const found = parseBankSms(t).map((x) => ({ ...x, pick: !known.has(x.key), dup: known.has(x.key), bill_id: x.kind === 'debit' ? billFor(p.self.bills, x.merchant) : null }));
    setRows(found);
  };
  React.useEffect(() => {
    if (p.initialText) read(p.initialText);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const paste = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (t) {
        setText(t);
        read(t);
      }
    } catch {
      // clipboard blocked: the person can long-press and paste
    }
  };

  const set = (i: number, patch: Partial<Row>) => setRows((r) => r && r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const chosen = rows?.filter((r) => r.pick) ?? [];
  const spend = chosen.filter((r) => r.kind === 'debit').reduce((a, r) => a + r.amount_paise, 0);

  const save = () => {
    const today = localDay(new Date());
    for (const r of chosen) {
      if (r.bill_id) {
        // Counted inside fixed bills, not the daily budget; also moves the bill's due date.
        p.actions.payBill(r.bill_id, r.amount_paise);
        continue;
      }
      // SMS of today keep the current time (so they show in today's budget); older ones go at noon of that day.
      const at = !r.date || r.date === today ? new Date().toISOString() : new Date(`${r.date}T12:00:00`).toISOString();
      p.addTransaction({
        customer_id: null,
        type: r.kind === 'debit' ? 'expense' : 'income',
        amount_paise: r.amount_paise,
        note: r.merchant || (r.kind === 'debit' ? 'UPI' : L('UPI se aaya', 'UPI received', 'UPI से आया')),
        source: 'text',
        book: 'self',
        category: r.category,
        confirmed_at: at,
      });
    }
    p.actions.addUpiRefs(chosen.map((r) => r.key));
    p.onDone(chosen.length);
  };

  // Portal: above the bottom bar (z-40), below consent / login dialogs (z-50).
  return createPortal(
    <div className="fixed inset-0 z-[45] bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label={L('UPI SMS se kharcha jodein', 'Add spending from UPI SMS', 'UPI SMS से ख़र्चा जोड़ें')}>
      <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[92vh] overflow-y-auto p-4 sm:p-5 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-ink flex items-center gap-1.5">
              <MessageSquareText className="w-5 h-5 text-indigo-600" /> {L('UPI / bank SMS se jodein', 'Add from UPI / bank SMS', 'UPI / बैंक SMS से जोड़ें')}
            </h3>
            <p className="text-xs text-muted mt-0.5">
              {L(
                'SMS app mein bank ke message copy karke yahan paste karein — ek saath kai SMS bhi. Sab isi phone par padha jaata hai.',
                'Copy bank messages from your SMS app and paste them here — many at once is fine. Everything is read on this phone only.',
                'SMS ऐप में बैंक के मैसेज कॉपी करके यहाँ पेस्ट करें — एक साथ कई भी। सब इसी फ़ोन पर पढ़ा जाता है।',
              )}
            </p>
          </div>
          <button onClick={p.onClose} className="p-1.5 rounded-lg text-muted hover:bg-gray-100" aria-label={L('Band karein', 'Close', 'बंद करें')}>
            <X className="w-5 h-5" />
          </button>
        </div>

        {!rows || rows.length === 0 ? (
          <>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={7}
              className={`${inputCls} !text-sm`}
              placeholder={L('Jaise: Rs.450.00 debited from A/c XX1234 to VPA swiggy@icici. UPI Ref 634512345678', 'e.g. Rs.450.00 debited from A/c XX1234 to VPA swiggy@icici. UPI Ref 634512345678', 'जैसे: Rs.450.00 debited from A/c XX1234 to VPA swiggy@icici')}
            />
            {rows && rows.length === 0 && (
              <p className="text-xs text-rose-600 font-semibold">{L('Isme koi poora hua UPI/bank len-den nahi mila. OTP ya request wale SMS nahi jude jaate.', 'No completed UPI/bank payment found. OTP and request messages are skipped.', 'इसमें कोई पूरा हुआ लेन-देन नहीं मिला।')}</p>
            )}
            <div className="flex gap-2">
              <button onClick={paste} className="px-3 py-2.5 rounded-xl bg-indigo-50 text-indigo-900 text-xs font-bold flex items-center gap-1.5 shrink-0">
                <ClipboardPaste className="w-4 h-4" /> {L('Paste', 'Paste', 'पेस्ट')}
              </button>
              <button onClick={() => read(text)} disabled={!text.trim()} className="flex-1 py-2.5 rounded-xl bg-indigo-700 text-white text-sm font-bold disabled:opacity-40">
                {L('SMS padho', 'Read SMS', 'SMS पढ़ो')}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-xs font-semibold text-muted">
              {rows.length} {L('len-den mile', 'payments found', 'लेन-देन मिले')} · {chosen.length} {L('chune', 'selected', 'चुने')}
            </p>
            <div className="space-y-2">
              {rows.map((r, i) => (
                <div key={r.key} className={`p-3 rounded-2xl border text-xs ${r.pick ? 'border-indigo-200 bg-indigo-50/40' : 'border-gray-100 bg-gray-50 opacity-70'}`}>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input type="checkbox" checked={r.pick} onChange={(e) => set(i, { pick: e.target.checked })} className="mt-1 w-4 h-4 accent-indigo-600" />
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-bold text-ink truncate">{r.merchant || (r.kind === 'debit' ? 'UPI' : L('Paisa aaya', 'Money received', 'पैसा आया'))}</span>
                        <span className={`font-black tabular-nums shrink-0 ${r.kind === 'debit' ? 'text-rose-600' : 'text-emerald-700'}`}>
                          {r.kind === 'debit' ? '−' : '+'}{formatPaise(r.amount_paise)}
                        </span>
                      </span>
                      <span className="block text-[11px] text-muted">
                        {r.date ? new Date(`${r.date}T12:00:00`).toLocaleDateString(localeOf(lang), { day: 'numeric', month: 'short' }) : L('Aaj', 'Today', 'आज')}
                        {r.bill_id && <span className="ml-1.5 font-bold text-indigo-700">· {L('bill pay', 'bill paid', 'बिल भुगतान')}: {p.self.bills.find((b) => b.id === r.bill_id)?.title}</span>}
                        {r.dup && <span className="ml-1.5 font-bold text-amber-700">· {L('pehle se juda hai', 'already added', 'पहले से जुड़ा है')}</span>}
                      </span>
                    </span>
                  </label>
                  {r.pick && (
                    <div className="mt-2 grid grid-cols-2 gap-2 pl-6">
                      <input value={r.merchant} onChange={(e) => set(i, { merchant: e.target.value })} className={inputCls} aria-label={L('Kahan', 'Where', 'कहाँ')} placeholder={L('Kahan / kisko', 'Where / to whom', 'कहाँ / किसको')} />
                      <select value={r.category} onChange={(e) => set(i, { category: e.target.value })} className={`${inputCls} bg-white`} aria-label={L('Category', 'Category', 'श्रेणी')}>
                        {(r.kind === 'debit' ? SELF_CATEGORIES : INCOME_CATEGORIES).map((c) => (
                          <option key={c} value={c}>{categoryLabel(c, lang)}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="flex gap-2 sticky bottom-0 bg-white pt-2">
              <button onClick={() => setRows(null)} className="px-4 py-2.5 rounded-xl bg-gray-100 text-xs font-bold">{L('Wapas', 'Back', 'वापस')}</button>
              <button onClick={save} disabled={!chosen.length} className="flex-1 py-2.5 rounded-xl bg-indigo-700 text-white text-sm font-bold disabled:opacity-40">
                {chosen.length} {L('entry jodein', 'add entries', 'एंट्री जोड़ें')}{spend ? ` · −${formatPaise(spend)}` : ''}
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
};
