/**
 * One box to note anything in the Self space, by typing or speaking:
 * "500 sabzi", "salary 30000 aayi", "Ramesh ko 1000 diye". A small card asks "Sahi hai?" before saving.
 */
import React, { useState } from 'react';
import { Mic, Send, Check, X, StopCircle } from 'lucide-react';
import type { SelfProps } from './selfTypes';
import { parseSelfQuick, SelfQuick } from '../../lib/selfParse';
import { formatPaise, paiseToUpiAmount, parseRupeeInput } from '../../lib/money';
import { useAudioRecorder } from '../../hooks/useAudioRecorder';
import { INCOME_CATEGORIES, SELF_CATEGORIES } from '../khata/ExpenseBook';

const KIND_LABEL: Record<string, string> = { expense: 'Kharcha', income: 'Aamdani', diya: 'Maine diya (lena hai)', liya: 'Maine liya / wapas mila' };

export const QuickAdd: React.FC<Pick<SelfProps, 'self' | 'actions' | 'addTransaction'>> = ({ self, actions, addTransaction }) => {
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<(SelfQuick & { amountInput: string }) | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const { isRecording, speechTranscript, startRecording, stopRecording, cancelRecording } = useAudioRecorder();

  const parse = (value: string) => {
    const t = value.trim();
    if (!t) return;
    const p = parseSelfQuick(t, self.contacts);
    setDraft({ ...p, kind: p.kind === 'unknown' ? 'expense' : p.kind, amountInput: p.amount_paise ? paiseToUpiAmount(p.amount_paise) : '' });
    setDone(null);
  };

  const mic = async () => {
    if (isRecording) {
      const r = await stopRecording().catch(() => null);
      const t = r?.transcript || speechTranscript;
      if (t) {
        setText(t);
        parse(t);
      } else {
        setDone('Awaaz samajh nahi aayi — likh kar daaliye.');
      }
      return;
    }
    try {
      await startRecording();
    } catch {
      setDone('Microphone ki permission nahi mili.');
    }
  };

  const save = () => {
    if (!draft) return;
    const paise = parseRupeeInput(draft.amountInput);
    if (!paise || paise <= 0) return;
    if (draft.kind === 'expense' || draft.kind === 'income') {
      addTransaction({
        customer_id: null,
        type: draft.kind,
        amount_paise: paise,
        note: draft.note || draft.category,
        source: 'text',
        book: 'self',
        category: draft.category,
      });
    } else {
      const name = draft.contact_name.trim();
      if (!name) return;
      const contactId = draft.contact_id ?? actions.addContact({ name, phone: '', note: '' }).id;
      addTransaction({
        customer_id: contactId,
        type: draft.kind === 'diya' ? 'credit' : 'payment',
        amount_paise: paise,
        note: draft.kind === 'diya' ? 'Maine diya' : 'Maine liya / wapas mila',
        source: 'text',
        book: 'self',
      });
    }
    setDone(`✅ ${formatPaise(paise)} ${KIND_LABEL[draft.kind]} likh diya.`);
    setDraft(null);
    setText('');
  };

  const cats = draft?.kind === 'income' ? INCOME_CATEGORIES : SELF_CATEGORIES;
  const input = 'p-2 rounded-lg border border-emerald-200 text-xs bg-white';

  return (
    <div className="bg-gradient-to-br from-[#0B3D2E] to-[#1F7A5C] text-white p-4 rounded-3xl shadow-md space-y-3">
      <p className="text-xs text-emerald-100">Bolo ya likho — "500 sabzi", "salary 30000 aayi", "Ramesh ko 1000 diye"</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          parse(text);
        }}
        className="flex gap-2"
      >
        <input
          value={isRecording ? speechTranscript || 'Sun raha hoon...' : text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Kya likhna hai?"
          className="flex-1 px-3.5 py-2.5 rounded-2xl bg-white text-[#123D31] text-sm focus:outline-none"
          readOnly={isRecording}
        />
        <button
          type="button"
          onClick={mic}
          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${isRecording ? 'bg-rose-500 animate-pulse' : 'bg-[#25D366] text-[#0B3D2E]'}`}
          aria-label={isRecording ? 'Ruko' : 'Bolkar likho'}
        >
          {isRecording ? <StopCircle className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>
        {isRecording ? (
          <button type="button" onClick={cancelRecording} className="w-11 h-11 rounded-full bg-white/15 flex items-center justify-center shrink-0" aria-label="Cancel">
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button type="submit" className="w-11 h-11 rounded-full bg-white/15 flex items-center justify-center shrink-0" aria-label="Aage">
            <Send className="w-5 h-5" />
          </button>
        )}
      </form>

      {draft && (
        <div className="bg-white text-[#123D31] rounded-2xl p-3 space-y-2 text-xs">
          <p className="font-extrabold text-[#0B3D2E]">Sahi hai?</p>
          <div className="grid grid-cols-2 gap-2">
            <select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as SelfQuick['kind'] })} className={input}>
              {Object.entries(KIND_LABEL).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <input inputMode="decimal" value={draft.amountInput} onChange={(e) => setDraft({ ...draft, amountInput: e.target.value })} placeholder="₹" className={`${input} font-black`} aria-label="Rashi" />
            {draft.kind === 'expense' || draft.kind === 'income' ? (
              <>
                <select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} className={input}>
                  {(cats.includes(draft.category) ? cats : [draft.category, ...cats]).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <input value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} placeholder="Note" className={input} />
              </>
            ) : (
              <>
                <select
                  value={draft.contact_id ?? ''}
                  onChange={(e) => {
                    const c = self.contacts.find((x) => x.id === e.target.value);
                    setDraft({ ...draft, contact_id: c?.id ?? null, contact_name: c?.name ?? draft.contact_name });
                  }}
                  className={input}
                >
                  <option value="">+ Naya: {draft.contact_name || '...'}</option>
                  {self.contacts.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                {!draft.contact_id && (
                  <input value={draft.contact_name} onChange={(e) => setDraft({ ...draft, contact_name: e.target.value })} placeholder="Naam" className={input} />
                )}
              </>
            )}
          </div>
          <div className="flex gap-2">
            <button onClick={save} disabled={!parseRupeeInput(draft.amountInput)} className="flex-1 py-2 rounded-xl bg-[#25D366] text-[#0B3D2E] font-extrabold flex items-center justify-center gap-1 disabled:opacity-40">
              <Check className="w-4 h-4" /> Haan, sahi hai
            </button>
            <button onClick={() => setDraft(null)} className="px-3 rounded-xl bg-gray-100 font-bold" aria-label="Cancel">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
      {done && <p className="text-xs font-bold text-emerald-100">{done}</p>}
    </div>
  );
};
