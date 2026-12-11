/** Low-stock alerts: the pop-up toast and the list shown in the bell panel. */
import React, { useEffect, useState } from 'react';
import { PackageX, AlertTriangle, X, BellRing } from 'lucide-react';
import type { StockAlert } from '../../lib/stockIntel';
import { formatRelativeDate } from '../../utils/formatters';
import { useL, useLang } from '../../lib/i18n';
import { askNotifyPermission } from '../../hooks/useStockAlerts';

const qtyText = (a: StockAlert) => `${Math.round(a.qty * 1000) / 1000} ${a.unit}`;

export function useAlertText() {
  const L = useL();
  return {
    title: (a: StockAlert) =>
      a.out ? L(`⛔ ${a.name} khatam ho gaya`, `⛔ ${a.name} is out of stock`, `⛔ ${a.name} ख़त्म हो गया`) : L(`⚠️ ${a.name}: sirf ${qtyText(a)} bacha`, `⚠️ ${a.name}: only ${qtyText(a)} left`, `⚠️ ${a.name}: सिर्फ़ ${qtyText(a)} बचा`),
    body: (a: StockAlert) =>
      a.out ? L('Jaldi mangwa lijiye, grahak khaali haath na jaaye.', 'Order it soon so customers are not turned away.', 'जल्दी मँगवा लीजिए, ग्राहक ख़ाली हाथ न जाए।') : L('Maal kam ho raha hai. Order list mein daal dein?', 'Running low. Add it to the order list?', 'माल कम हो रहा है। ऑर्डर लिस्ट में डाल दें?'),
  };
}

export const StockAlertToast: React.FC<{ alerts: StockAlert[]; onOpen: () => void; onOrder?: (productId: string) => void; onDismiss: () => void }> = ({ alerts, onOpen, onOrder, onDismiss }) => {
  const L = useL();
  const text = useAlertText();
  useEffect(() => {
    if (!alerts.length) return;
    const t = setTimeout(onDismiss, 7000);
    return () => clearTimeout(t);
  }, [alerts, onDismiss]);
  if (!alerts.length) return null;
  const a = alerts[0];
  const Icon = a.out ? PackageX : AlertTriangle;
  return (
    <div
      className={`fixed top-3 left-1/2 -translate-x-1/2 z-[61] w-[calc(100%-24px)] max-w-md rounded-2xl shadow-2xl p-3.5 flex items-start gap-3 text-sm ds-slide-down text-white ${a.out ? 'bg-rose-700' : 'bg-amber-700'}`}
      role="alert"
    >
      <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
        <Icon className="w-5 h-5" />
      </span>
      <span className="flex-1 min-w-0">
        <b className="block">{text.title(a)}</b>
        <span className="text-xs text-white/85">
          {alerts.length > 1 ? L(`+${alerts.length - 1} aur item kam hain. `, `+${alerts.length - 1} more items low. `, `+${alerts.length - 1} और आइटम कम हैं। `) : ''}
          {text.body(a)}
        </span>
        <span className="mt-2 flex gap-2">
          {onOrder && (
            <button onClick={() => onOrder(a.product_id)} className="px-3 py-1 rounded-lg bg-wa text-brand-900 text-xs font-black">
              🛒 {L('Order bhejein', 'Order now', 'ऑर्डर भेजें')}
            </button>
          )}
          <button onClick={onOpen} className="px-3 py-1 rounded-lg bg-white text-ink text-xs font-black">
            {L('Stock dekhein', 'Open stock', 'स्टॉक देखें')}
          </button>
        </span>
      </span>
      <button onClick={onDismiss} className="p-1 rounded-lg hover:bg-white/15" aria-label={L('Band karein', 'Close', 'बंद करें')}>
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};

/** Section at the top of the bell panel. */
export const StockAlertList: React.FC<{ alerts: StockAlert[]; onOpenStock: () => void; onOrder?: (productId: string) => void; onClear: () => void }> = ({ alerts, onOpenStock, onOrder, onClear }) => {
  const L = useL();
  const lang = useLang();
  const text = useAlertText();
  const [perm, setPerm] = useState(() => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission));
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-black uppercase tracking-wide text-[var(--ds-muted)]">{L('Stock alert', 'Stock alerts', 'स्टॉक अलर्ट')}</h4>
        {alerts.length > 0 && (
          <button onClick={onClear} className="text-[11px] font-bold text-[var(--ds-muted)] hover:text-rose-600">
            {L('Saaf karein', 'Clear', 'साफ़ करें')}
          </button>
        )}
      </div>
      {perm === 'default' && (
        <button
          onClick={async () => setPerm(await askNotifyPermission())}
          className="w-full flex items-center gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold text-left"
        >
          <BellRing className="w-4 h-4 shrink-0" />
          {L('Maal kam hone par phone notification bhi paayein — chalu karein', 'Also get a phone notification when stock runs low — turn on', 'माल कम होने पर फ़ोन नोटिफ़िकेशन भी पाएँ — चालू करें')}
        </button>
      )}
      {alerts.length === 0 ? (
        <p className="text-xs text-[var(--ds-muted)] py-2">
          {L('Koi alert nahi. Kisi item ke 5 ya kam bachne par yahan dikhega.', 'No alerts. You will see one here when an item falls to 5 or fewer.', 'कोई अलर्ट नहीं। किसी आइटम के 5 या कम बचने पर यहाँ दिखेगा।')}
        </p>
      ) : (
        <ul className="space-y-1.5 max-h-64 overflow-y-auto">
          {alerts.slice(0, 20).map((a) => (
            <li key={a.id} className="flex items-center gap-1.5">
              <button onClick={onOpenStock} className={`flex-1 min-w-0 flex items-center gap-2.5 p-2.5 rounded-xl border text-left ${a.out ? 'bg-rose-50 border-rose-100' : 'bg-amber-50/60 border-amber-100'}`}>
                <span className={`w-2 h-2 rounded-full shrink-0 ${a.seen ? 'bg-transparent' : a.out ? 'bg-rose-500' : 'bg-amber-500'}`} />
                <span className="flex-1 min-w-0">
                  <span className={`block text-xs font-bold truncate ${a.out ? 'text-rose-800' : 'text-amber-900'}`}>{text.title(a)}</span>
                  <span className="block text-[10px] text-[var(--ds-muted)]">{formatRelativeDate(a.at, lang)}</span>
                </span>
              </button>
              {onOrder && (
                <button onClick={() => onOrder(a.product_id)} className="shrink-0 px-2.5 py-2 rounded-xl bg-wa text-brand-900 text-[11px] font-black" title={L('Supplier ko WhatsApp order', 'WhatsApp order to supplier', 'सप्लायर को व्हाट्सऐप ऑर्डर')}>
                  🛒 {L('Order', 'Order', 'ऑर्डर')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
