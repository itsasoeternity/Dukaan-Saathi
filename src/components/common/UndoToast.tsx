import React, { useEffect, useState } from 'react';
import { Undo2, CheckCircle2, X } from 'lucide-react';
import { Transaction } from '../../types';
import { formatPaise } from '../../lib/money';
import { useL } from '../../lib/i18n';

interface UndoToastProps {
  lastAction: {
    id: string;
    transaction: Transaction;
    timestamp: number;
  } | null;
  onUndo: () => void;
  onDismiss: () => void;
  customerName?: string;
}

export const UndoToast: React.FC<UndoToastProps> = ({
  lastAction,
  onUndo,
  onDismiss,
  customerName,
}) => {
  const [progress, setProgress] = useState(100);
  const L = useL();
  customerName = customerName ?? L('Grahak', 'Customer', 'ग्राहक');

  useEffect(() => {
    if (!lastAction) return;

    const duration = 5000; // 5 seconds
    const started = Date.now();
    setProgress(100);

    // Dismiss from the timer callback, not inside a state updater (that would update App during render).
    const timer = setInterval(() => {
      const left = Math.max(0, 100 - ((Date.now() - started) / duration) * 100);
      setProgress(left);
      if (left <= 0) {
        clearInterval(timer);
        onDismiss();
      }
    }, 50);

    return () => clearInterval(timer);
  }, [lastAction, onDismiss]);

  if (!lastAction) return null;

  const { transaction } = lastAction;
  const isCredit = transaction.type === 'credit';

  return (
    <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md animate-in fade-in slide-in-from-bottom-4 duration-200">
      <div className="bg-brand-900 text-white p-3.5 rounded-2xl shadow-xl border border-emerald-700/60 overflow-hidden relative">
        {/* Progress bar */}
        <div
          className="absolute bottom-0 left-0 h-1 bg-wa transition-all ease-linear"
          style={{ width: `${progress}%` }}
        />

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-wa/20 flex items-center justify-center flex-shrink-0 text-wa">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-emerald-100 truncate">
                {isCredit
                  ? L('Udhaar likha gaya', 'Credit added', 'उधार लिखा गया')
                  : transaction.type === 'payment'
                    ? L('Jama ho gaya', 'Payment received', 'जमा हो गया')
                    : transaction.type === 'sale'
                      ? L('Bikri likhi gayi', 'Sale recorded', 'बिक्री लिखी गई')
                      : transaction.book === 'self'
                        ? L('Apna kharcha likha', 'Personal expense added', 'अपना ख़र्चा लिखा')
                        : L('Business kharcha likha', 'Business expense added', 'बिज़नेस ख़र्चा लिखा')}
              </p>
              <p className="text-sm font-bold text-white truncate">
                {customerName}: {formatPaise(transaction.amount_paise)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            <button
              onClick={onUndo}
              className="flex items-center gap-1 px-3 py-1.5 bg-amber hover:bg-amber-dark text-brand-900 text-xs font-bold rounded-lg shadow-xs active:scale-95 transition-all"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>{L('Wapas lo', 'Undo', 'वापस लें')}</span>
            </button>
            <button
              onClick={onDismiss}
              className="p-1 text-emerald-300 hover:text-white rounded-md"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
