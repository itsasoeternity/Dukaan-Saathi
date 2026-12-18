/**
 * "Naye khate" activity: customers who opened a khata by scanning the shop's QR / NFC.
 * They are already in the khata (with the amount they entered); here the owner sees who, and can jump to them.
 */
import React from 'react';
import { X, UserPlus, Phone, QrCode, ShieldCheck, ChevronRight, Bell } from 'lucide-react';
import type { JoinEvent } from '../../hooks/useJoins';
import { formatRelativeDate } from '../../utils/formatters';
import { formatPaise } from '../../lib/money';
import { useL, useLang } from '../../lib/i18n';
import { PushToggle } from './PushToggle';

export const JoinActivity: React.FC<{
  events: JoinEvent[];
  enabled: boolean;
  onOpenCustomer: (customerId: string) => void;
  onOpenQr?: () => void;
  onClose: () => void;
  /** Other alerts shown above the QR list (stock alerts). */
  top?: React.ReactNode;
  /** false = hide the QR section (demo). */
  showJoins?: boolean;
}> = ({ events, enabled, onOpenCustomer, onOpenQr, onClose, top, showJoins = true }) => {
  const L = useL();
  const lang = useLang();
  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={L('Notification', 'Notifications', 'सूचनाएँ')}
        className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[88vh] overflow-y-auto text-sm shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-[var(--ds-ink)] flex items-center gap-2">
            {top ? <Bell className="w-5 h-5 text-[var(--ds-brand)]" /> : <UserPlus className="w-5 h-5 text-[var(--ds-brand)]" />} {top ? L('Notification', 'Notifications', 'सूचनाएँ') : L('QR se naye khate', 'New accounts via QR', 'QR से नए खाते')}
          </h3>
          <button onClick={onClose} aria-label={L('Band karein', 'Close', 'बंद करें')} className="ds-icon-btn">
            <X className="w-5 h-5" />
          </button>
        </div>

        {top}
        {top && showJoins && <h4 className="text-xs font-black uppercase tracking-wide text-[var(--ds-muted)] pt-2 border-t border-[var(--ds-line)]">{L('QR se naye khate', 'New accounts via QR', 'QR से नए खाते')}</h4>}
        {showJoins && enabled && <PushToggle />}

        {!showJoins ? null : events.length === 0 ? (
          <div className="text-center py-8 space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-[var(--ds-brand-soft)] text-[var(--ds-brand)] mx-auto flex items-center justify-center">
              <QrCode className="w-7 h-7" />
            </div>
            <p className="font-bold text-[var(--ds-ink)]">{L('Abhi koi naya khata nahi', 'No new accounts yet', 'अभी कोई नया खाता नहीं')}</p>
            <p className="text-xs text-[var(--ds-muted)] max-w-xs mx-auto">
              {L('Jab grahak dukaan ka QR scan karke naam-number bharega, khata yahan apne aap ban jayega.', 'When a customer scans the shop QR and fills their name and number, the account appears here automatically.', 'जब ग्राहक दुकान का QR स्कैन करके नाम-नंबर भरेगा, खाता यहाँ अपने आप बन जाएगा।')}
            </p>
            {onOpenQr && (
              <button onClick={onOpenQr} className="ds-btn ds-btn-primary">
                <QrCode className="w-4 h-4" /> {L('Dukaan ka QR', 'Shop QR', 'दुकान का QR')}
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-[var(--ds-line)] -mx-1">
            {events.map((e) => (
              <li key={e.id}>
                <button onClick={() => onOpenCustomer(e.customer_id)} className="w-full flex items-center gap-3 px-1 py-3 text-left hover:bg-[var(--ds-surface-2)] rounded-xl">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${e.seen ? 'bg-transparent' : 'bg-[var(--ds-brand)]'}`} />
                  <span className="flex-1 min-w-0">
                    <span className="font-bold text-[var(--ds-ink)] flex items-center gap-1.5">
                      {e.name}
                      {e.verified && <ShieldCheck className="w-3.5 h-3.5 text-[var(--ds-brand)]" aria-label={L('WhatsApp se pakka', 'WhatsApp verified', 'व्हाट्सऐप से पक्का')} />}
                    </span>
                    <span className="text-xs text-[var(--ds-muted)] flex items-center gap-1">
                      <Phone className="w-3 h-3" /> {e.phone} · {formatRelativeDate(e.at, lang)}
                      {e.existing ? L(' · purana grahak', ' · existing customer', ' · पुराना ग्राहक') : ''}
                    </span>
                  </span>
                  {e.amount_paise ? <span className="font-black text-rose-600 tabular-nums">{formatPaise(e.amount_paise)}</span> : <span className="text-xs text-[var(--ds-muted)]">{L('Rashi nahi', 'No amount', 'राशि नहीं')}</span>}
                  <ChevronRight className="w-4 h-4 text-[var(--ds-muted)]" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
