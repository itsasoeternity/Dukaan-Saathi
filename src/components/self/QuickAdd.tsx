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
import { useL, useLang } from '../../lib/i18n';
import { categoryLabel } from '../../lib/categoryLabels';


export const QuickAdd: React.FC<Pick<SelfProps, 'self' | 'actions' | 'addTransaction'>> = ({ self, actions, addTransaction }) => {
  const L = useL();
  const lang = useLang();
  const KIND_LABEL: Record<string, string> = {
    expense: L('Kharcha', 'Expense', 'ख़र्चा'),
    income: L('Aamdani', 'Income', 'आमदनी'),
    diya: L('Maine diya (lena hai)', 'I gave (to get back)', 'मैंने दिया (लेना है)'),
    liya: L('Maine liya / wapas mila', 'I took / got back', 'मैंने लिया / वापस मिला'),
  };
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
        setDone(L('Awaaz samajh nahi aayi — likh kar daaliye.', 'Could not understand — please type it.', 'आवाज़ समझ नहीं आई — लिखकर डालिए।'));
      }
      return;
    }
    try {
      await startRecording();
    } catch {
      setDone(L('Microphone ki permission nahi mili.', 'Microphone permission was denied.', 'माइक्रोफ़ोन की अनुमति नहीं मिली।'));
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
        note: draft.kind === 'diya' ? L('Maine diya', 'I gave', 'मैंने दिया') : L('Maine liya / wapas mila', 'I took / got back', 'मैंने लिया / वापस मिला'),
        source: 'text',
        book: 'self',
      });
    }
    setDone(`✅ ${formatPaise(paise)} ${KIND_LABEL[draft.kind]} ${L('likh diya', 'saved', 'लिख दिया')}.`);
    setDraft(null);
    setText('');
  };

  const cats = draft?.kind === 'income' ? INCOME_CATEGORIES : SELF_CATEGORIES;
  const input = 'p-2 rounded-lg border border-line-strong text-xs bg-white';

  return (
    <div className="ds-hero p-4 rounded-3xl space-y-3">
      <p className="text-xs text-emerald-100">{L('Bolo ya likho — "500 sabzi", "salary 30000 aayi", "Ramesh ko 1000 diye"', 'Speak or type — "500 vegetables", "salary 30000 received", "gave Ramesh 1000"', 'बोलो या लिखो — "500 सब्ज़ी", "सैलरी 30000 आई", "रमेश को 1000 दिए"')}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          parse(text);
        }}
        className="flex gap-2"
      >
        <input
          value={isRecording ? speechTranscript || L('Sun raha hoon...', 'Listening...', 'सुन रहा हूँ...') : text}
          onChange={(e) => setText(e.target.value)}
          placeholder={L('Kya likhna hai?', 'What to note?', 'क्या लिखना है?')}
          className="flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl bg-white text-ink text-sm focus:outline-none"
          readOnly={isRecording}
        />
        <button
          type="button"
          onClick={mic}
          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${isRecording ? 'bg-rose-500 animate-pulse' : 'bg-wa text-brand-900'}`}
          aria-label={isRecording ? L('Ruko', 'Stop', 'रुको') : L('Bolkar likho', 'Speak to add', 'बोलकर लिखो')}
        >
          {isRecording ? <StopCircle className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>
        {isRecording ? (
          <button type="button" onClick={cancelRecording} className="w-11 h-11 rounded-full bg-white/15 flex items-center justify-center shrink-0" aria-label={L('Cancel', 'Cancel', 'रद्द करें')}>
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button type="submit" className="w-11 h-11 rounded-full bg-white/15 flex items-center justify-center shrink-0" aria-label={L('Aage', 'Next', 'आगे')}>
            <Send className="w-5 h-5" />
          </button>
        )}
      </form>

      {draft && (
        <div className="bg-white text-ink rounded-2xl p-3 space-y-2 text-xs">
          <p className="font-extrabold text-brand-900">{L('Sahi hai?', 'Is this right?', 'सही है?')}</p>
          <div className="grid grid-cols-2 gap-2">
            <select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as SelfQuick['kind'] })} className={input}>
              {Object.entries(KIND_LABEL).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <input inputMode="decimal" value={draft.amountInput} onChange={(e) => setDraft({ ...draft, amountInput: e.target.value })} placeholder="₹" className={`${input} font-black`} aria-label={L('Rashi', 'Amount', 'राशि')} />
            {draft.kind === 'expense' || draft.kind === 'income' ? (
              <>
                <select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} className={input}>
                  {(cats.includes(draft.category) ? cats : [draft.category, ...cats]).map((c) => (
                    <option key={c} value={c}>{categoryLabel(c, lang)}</option>
                  ))}
                </select>
                <input value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} placeholder={L('Note', 'Note', 'नोट')} className={input} />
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
                  <option value="">+ {L('Naya', 'New', 'नया')}: {draft.contact_name || '...'}</option>
                  {self.contacts.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                {!draft.contact_id && (
                  <input value={draft.contact_name} onChange={(e) => setDraft({ ...draft, contact_name: e.target.value })} placeholder={L('Naam', 'Name', 'नाम')} className={input} />
                )}
              </>
            )}
          </div>
          <div className="flex gap-2">
            <button onClick={save} disabled={!parseRupeeInput(draft.amountInput)} className="flex-1 py-2 rounded-xl bg-wa text-brand-900 font-extrabold flex items-center justify-center gap-1 disabled:opacity-40">
              <Check className="w-4 h-4" /> {L('Haan, sahi hai', 'Yes, save it', 'हाँ, सही है')}
            </button>
            <button onClick={() => setDraft(null)} className="px-3 rounded-xl bg-gray-100 font-bold" aria-label={L('Cancel', 'Cancel', 'रद्द करें')}>
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
      {done && <p className="text-xs font-bold text-emerald-100">{done}</p>}
    </div>
  );
};
