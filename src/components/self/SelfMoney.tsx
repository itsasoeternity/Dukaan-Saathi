import React, { useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import type { SelfProps } from './selfTypes';
import { ExpenseBook } from '../khata/ExpenseBook';
import { UpiImport } from './UpiImport';
import { useL } from '../../lib/i18n';

/** Kharcha | Aamdani, both kept month by month with categories. */
export const SelfMoney: React.FC<SelfProps> = ({ self, actions, transactions, addTransaction, deleteTransaction }) => {
  const L = useL();
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [importing, setImporting] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="ds-card inline-flex p-1">
          {([
            ['expense', L('Kharcha', 'Expenses', 'ख़र्चा')],
            ['income', L('Aamdani', 'Income', 'आमदनी')],
          ] as const).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setKind(k)}
              className={`px-5 py-2 rounded-xl text-xs font-black ${kind === k ? 'bg-brand-900 text-white' : 'text-muted'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <button onClick={() => setImporting(true)} className="px-4 py-2.5 rounded-xl bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5">
          <MessageSquareText className="w-4 h-4" /> {L('UPI / bank SMS se jodein', 'Add from UPI / bank SMS', 'UPI / बैंक SMS से जोड़ें')}
        </button>
      </div>
      {done && <p className="text-xs font-bold text-emerald-700" role="status">{done}</p>}
      <ExpenseBook key={kind} book="self" kind={kind} transactions={transactions} onAdd={addTransaction} onDelete={deleteTransaction} />
      {importing && (
        <UpiImport
          self={self}
          actions={actions}
          addTransaction={addTransaction}
          onClose={() => setImporting(false)}
          onDone={(n) => {
            setImporting(false);
            setDone(n ? L(`${n} entry jud gayi ✓`, `${n} entries added ✓`, `${n} एंट्री जुड़ गईं ✓`) : null);
          }}
        />
      )}
    </div>
  );
};
