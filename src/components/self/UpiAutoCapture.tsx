/**
 * Inside the Android app only: payments made with Google Pay / PhonePe / Paytm / BHIM are read from
 * their notifications and added to the personal book on their own.
 *  - useUpiAutoCapture: picks up new payments when the app opens, comes back to the front, and every 30 s.
 *  - UpiAutoSetupCard: asks once for "Notification access" (Android settings) and shows whether it is on.
 * In a normal browser both do nothing.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BellRing, CheckCircle2, X } from 'lucide-react';
import type { SelfProps } from './selfTypes';
import { billFor } from '../../lib/upiSms';
import { dedupePayments, parseUpiNotification, upiNotifyPlugin, type UpiPayment } from '../../lib/upiNotify';
import { formatPaise } from '../../lib/money';
import { useL } from '../../lib/i18n';

type Deps = Pick<SelfProps, 'self' | 'actions' | 'addTransaction'>;

export function useUpiAutoCapture(p: Deps, enabled: boolean): { added: UpiPayment[]; clear: () => void } {
  const [added, setAdded] = useState<UpiPayment[]>([]);
  const ref = useRef(p);
  ref.current = p;
  const busy = useRef(false);

  const pull = useCallback(async () => {
    const plugin = upiNotifyPlugin();
    if (!plugin || busy.current) return;
    busy.current = true;
    try {
      const { items } = await plugin.drain();
      if (!items?.length) return;
      const { self, actions, addTransaction } = ref.current;
      const parsed = items.map(parseUpiNotification).filter((x): x is UpiPayment => !!x);
      const fresh = dedupePayments(parsed, new Set(self.upi_refs ?? []));
      for (const r of fresh) {
        const bill = r.kind === 'debit' ? billFor(self.bills, r.merchant) : null;
        if (bill) {
          actions.payBill(bill, r.amount_paise);
          continue;
        }
        addTransaction({
          customer_id: null,
          type: r.kind === 'debit' ? 'expense' : 'income',
          amount_paise: r.amount_paise,
          note: r.merchant || r.app,
          source: 'text',
          book: 'self',
          category: r.category,
          confirmed_at: r.at,
        });
      }
      if (fresh.length) {
        actions.addUpiRefs(fresh.map((r) => r.key));
        setAdded((a) => [...fresh, ...a].slice(0, 5));
      }
    } catch {
      // plugin missing in an older app build: nothing to do
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    if (!enabled || !upiNotifyPlugin()) return;
    pull();
    const onShow = () => document.visibilityState === 'visible' && pull();
    document.addEventListener('visibilitychange', onShow);
    const t = setInterval(() => document.visibilityState === 'visible' && pull(), 30_000);
    return () => {
      document.removeEventListener('visibilitychange', onShow);
      clearInterval(t);
    };
  }, [enabled, pull]);

  const clear = useCallback(() => setAdded([]), []);
  return { added, clear };
}

/** "₹250 Swiggy — apne aap juda" note at the top (the undo note sits at the bottom). */
export const UpiAutoToast: React.FC<{ added: UpiPayment[]; onClose: () => void }> = ({ added, onClose }) => {
  const L = useL();
  useEffect(() => {
    if (!added.length) return;
    const t = setTimeout(onClose, 6000);
    return () => clearTimeout(t);
  }, [added, onClose]);
  if (!added.length) return null;
  return (
    <div className="fixed left-3 right-3 top-3 lg:left-auto lg:right-6 lg:w-96 z-[44] bg-ink text-white rounded-2xl shadow-lg p-3 flex items-start gap-2.5 text-xs" role="status">
      <CheckCircle2 className="w-5 h-5 text-wa shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="font-bold">{L(`${added.length} payment apne aap jude`, `${added.length} payments added automatically`, `${added.length} पेमेंट अपने आप जुड़े`)}</p>
        {added.slice(0, 3).map((r) => (
          <p key={r.key} className="text-white/80 truncate">
            {r.kind === 'debit' ? '−' : '+'}
            {formatPaise(r.amount_paise)} • {r.merchant || r.app}
          </p>
        ))}
      </div>
      <button onClick={onClose} aria-label={L('Band karein', 'Close', 'बंद करें')} className="text-white/70">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};

/** Turn on reading of UPI notifications. Shows only inside the Android app. */
export const UpiAutoSetupCard: React.FC = () => {
  const L = useL();
  const plugin = upiNotifyPlugin();
  const [on, setOn] = useState<boolean | null>(null);

  useEffect(() => {
    if (!plugin) return;
    const check = () => plugin.status().then((r) => setOn(r.enabled)).catch(() => setOn(false));
    check();
    const onShow = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [plugin]);

  if (!plugin || on === null) return null;
  if (on)
    return (
      <p className="text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-2xl px-3 py-2 flex items-center gap-1.5">
        <CheckCircle2 className="w-4 h-4" /> {L('UPI payment apne aap jud rahe hain (GPay, PhonePe, Paytm)', 'UPI payments are added automatically (GPay, PhonePe, Paytm)', 'UPI पेमेंट अपने आप जुड़ रहे हैं')}
      </p>
    );
  return (
    <div className="rounded-3xl border-2 border-indigo-200 bg-indigo-50 p-4 space-y-2">
      <p className="text-sm font-extrabold text-indigo-950 flex items-center gap-1.5">
        <BellRing className="w-5 h-5" /> {L('Har UPI payment apne aap jodein', 'Add every UPI payment automatically', 'हर UPI पेमेंट अपने आप जोड़ें')}
      </p>
      <p className="text-xs text-indigo-900">
        {L(
          'GPay, PhonePe, Paytm se jo bhi pay karenge, wo yahan khud aa jayega. Sirf UPI apps ke payment wale notification padhe jayenge — WhatsApp ya SMS nahi.',
          'Whatever you pay with GPay, PhonePe or Paytm shows up here by itself. Only payment notifications of UPI apps are read — not WhatsApp or SMS.',
          'GPay, PhonePe, Paytm से जो भी पे करेंगे, वह यहाँ ख़ुद आ जाएगा। सिर्फ़ UPI ऐप के पेमेंट नोटिफ़िकेशन पढ़े जाएँगे।',
        )}
      </p>
      <ol className="text-[11px] text-indigo-900 list-decimal pl-4 space-y-0.5">
        <li>{L('Neeche button dabayein', 'Tap the button below', 'नीचे बटन दबाएँ')}</li>
        <li>{L('"Dukaan Saathi" ke aage switch ON karein', 'Turn on the switch next to "Dukaan Saathi"', '"Dukaan Saathi" के आगे स्विच ON करें')}</li>
        <li>{L('Wapas aa jaayein — bas', 'Come back — done', 'वापस आ जाएँ — बस')}</li>
      </ol>
      <button onClick={() => plugin.openSettings()} className="w-full py-3 rounded-xl bg-indigo-600 text-white text-sm font-black">
        {L('Chalu karein', 'Turn on', 'चालू करें')}
      </button>
    </div>
  );
};
