import React, { useState } from 'react';
import type { SelfProps } from './selfTypes';
import { ExpenseBook } from '../khata/ExpenseBook';

/** Kharcha | Aamdani, both kept month by month with categories. */
export const SelfMoney: React.FC<SelfProps> = ({ transactions, addTransaction, deleteTransaction }) => {
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  return (
    <div className="space-y-4">
      <div className="inline-flex p-1 rounded-2xl bg-white border border-emerald-100 shadow-xs">
        {([
          ['expense', 'Kharcha'],
          ['income', 'Aamdani'],
        ] as const).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setKind(k)}
            className={`px-5 py-2 rounded-xl text-xs font-black ${kind === k ? 'bg-[#0B3D2E] text-white' : 'text-[#5F7A6E]'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <ExpenseBook key={kind} book="self" kind={kind} transactions={transactions} onAdd={addTransaction} onDelete={deleteTransaction} />
    </div>
  );
};
