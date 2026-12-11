/**
 * Units on hand: − [ number ] + . The owner can tap or type. An empty box means "not counted yet";
 * typing a number starts counting the item, and from then on every sale (bill or khata) takes it down.
 */
import React, { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { StockStatus } from '../../types';
import { useL } from '../../lib/i18n';

export const QtyStepper: React.FC<{
  qty: number | undefined;
  unit: string;
  status: StockStatus;
  name: string;
  onChange: (qty: number) => void;
  size?: 'sm' | 'md';
}> = ({ qty, unit, status, name, onChange, size = 'md' }) => {
  const L = useL();
  const [text, setText] = useState(qty === undefined ? '' : String(qty));
  useEffect(() => setText(qty === undefined ? '' : String(qty)), [qty]);

  const commit = () => {
    const t = text.trim().replace(',', '.');
    if (t === '') {
      setText(qty === undefined ? '' : String(qty));
      return;
    }
    const n = Number(t);
    if (!Number.isFinite(n) || n < 0) {
      setText(qty === undefined ? '' : String(qty));
      return;
    }
    const v = Math.round(n * 1000) / 1000;
    if (v !== qty) onChange(v);
  };
  const step = (d: number) => onChange(Math.max(0, Math.round(((qty ?? 0) + d) * 1000) / 1000));

  const tone =
    qty === undefined
      ? 'border-dashed border-line-strong bg-white text-muted'
      : status === 'out'
        ? 'border-rose-300 bg-rose-50 text-rose-700'
        : status === 'low'
          ? 'border-amber-300 bg-amber-50 text-amber-800'
          : 'border-emerald-300 bg-emerald-50 text-emerald-800';
  const h = size === 'sm' ? 'h-8' : 'h-9';

  return (
    <div className={`inline-flex items-stretch rounded-xl border overflow-hidden ${h} ${tone}`} role="group" aria-label={L(`${name} kitne bache`, `${name} units on hand`, `${name} कितने बचे`)}>
      <button
        type="button"
        onClick={() => step(-1)}
        disabled={!qty}
        className="w-8 flex items-center justify-center hover:bg-black/5 disabled:opacity-30"
        aria-label={L('Ek kam', 'One less', 'एक कम')}
      >
        <Minus className="w-3.5 h-3.5" />
      </button>
      <label className="flex items-center gap-1 px-1 border-x border-current/15 bg-white/70">
        <input
          type="text"
          inputMode="decimal"
          value={text}
          placeholder="—"
          onChange={(e) => setText(e.target.value.replace(/[^\d.,]/g, ''))}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              step(1);
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              step(-1);
            }
          }}
          onFocus={(e) => e.target.select()}
          className="w-11 bg-transparent text-center text-sm font-black tabular-nums focus:outline-none placeholder:text-gray-300"
          aria-label={L('Ginti likhein', 'Type the count', 'गिनती लिखें')}
        />
        <span className="text-[10px] font-bold opacity-70 pr-0.5 max-w-[3rem] truncate">{unit}</span>
      </label>
      <button type="button" onClick={() => step(1)} className="w-8 flex items-center justify-center hover:bg-black/5" aria-label={L('Ek zyada', 'One more', 'एक ज़्यादा')}>
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
