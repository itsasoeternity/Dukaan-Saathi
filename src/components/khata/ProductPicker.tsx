/**
 * Owner-only: pick what the customer took from the shop's catalog while writing an udhaar entry.
 * The amount fills in from the rates, and counted items come off the stock when the entry is saved.
 */
import React, { useMemo, useRef, useState } from 'react';
import { Search, Plus, Minus, X, PackageSearch } from 'lucide-react';
import type { Product, TxItem } from '../../types';
import { formatPaise } from '../../lib/money';
import { isCounted } from '../../lib/stockIntel';
import { useL } from '../../lib/i18n';

const rateOf = (p: Product) => p.price_paise ?? p.mrp_paise ?? 0;
const round = (n: number) => Math.round(n * 1000) / 1000;

export const itemsTotal = (items: TxItem[]) => items.reduce((s, it) => s + Math.round(it.qty * it.rate_paise), 0);

export const ProductPicker: React.FC<{
  catalog: Product[];
  items: TxItem[];
  onChange: (items: TxItem[]) => void;
}> = ({ catalog, items, onChange }) => {
  const L = useL();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => {
    const s = q.toLowerCase().trim();
    const list = s
      ? catalog.filter((p) => p.name.toLowerCase().includes(s) || p.aliases.some((a) => a.toLowerCase().includes(s)) || p.category.toLowerCase().includes(s) || p.barcode === s)
      : catalog;
    return list.slice(0, 30);
  }, [catalog, q]);

  const byId = useMemo(() => new Map(catalog.map((p) => [p.id, p])), [catalog]);

  const add = (p: Product) => {
    const i = items.findIndex((it) => it.product_id === p.id);
    if (i >= 0) onChange(items.map((it, j) => (j === i ? { ...it, qty: round(it.qty + 1) } : it)));
    else onChange([...items, { product_id: p.id, name: p.name, qty: 1, unit: p.unit, rate_paise: rateOf(p) }]);
    setQ('');
    setOpen(false);
  };
  const setQty = (i: number, qty: number) => onChange(items.map((it, j) => (j === i ? { ...it, qty: Math.max(0, round(qty)) } : it)).filter((it) => it.qty > 0));
  const setRate = (i: number, rupees: string) => {
    const n = Number(rupees.replace(',', '.'));
    if (!Number.isFinite(n) || n < 0) return;
    onChange(items.map((it, j) => (j === i ? { ...it, rate_paise: Math.round(n * 100) } : it)));
  };

  if (!catalog.length) {
    return (
      <p className="text-[11px] text-muted flex items-center gap-1.5">
        <PackageSearch className="w-3.5 h-3.5" />
        {L('Catalog mein item jodne par yahan se chun sakenge.', 'Add items to your catalog to pick them here.', 'कैटलॉग में आइटम जोड़ने पर यहाँ से चुन सकेंगे।')}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (matches[0]) add(matches[0]);
            }
            if (e.key === 'Escape') setOpen(false);
          }}
          placeholder={L('Saman chunein: naam ya barcode...', 'Pick items: name or barcode...', 'सामान चुनें: नाम या बारकोड...')}
          className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-line-strong text-sm focus:outline-none focus:ring-2 focus:ring-wa"
          role="combobox"
          aria-expanded={open}
          aria-controls="ds-product-options"
          aria-autocomplete="list"
        />
        {open && (
          <ul id="ds-product-options" role="listbox" className="absolute z-20 left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white rounded-xl border border-line shadow-xl divide-y divide-line">
            {matches.length === 0 && <li className="px-3 py-3 text-xs text-muted">{L('Koi item nahi mila', 'No item found', 'कोई आइटम नहीं मिला')}</li>}
            {matches.map((p) => {
              const counted = isCounted(p);
              const out = counted && p.qty <= 0;
              return (
                <li key={p.id} role="option" aria-selected={false}>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => add(p)} className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-emerald-50">
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-bold text-ink truncate">{p.name}</span>
                      <span className="block text-[10px] text-muted truncate">{p.category}</span>
                    </span>
                    {counted && (
                      <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-md ${out ? 'bg-rose-100 text-rose-700' : p.stock_status === 'low' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-50 text-emerald-800'}`}>
                        {out ? L('Khatam', 'Out', 'ख़त्म') : L(`${p.qty} bacha`, `${p.qty} left`, `${p.qty} बचा`)}
                      </span>
                    )}
                    <span className="text-xs font-black text-brand-900 tabular-nums w-16 text-right">{rateOf(p) ? formatPaise(rateOf(p)) : '—'}</span>
                    <Plus className="w-4 h-4 text-brand shrink-0" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {items.length > 0 && (
        <ul className="rounded-xl border border-line divide-y divide-line bg-gray-50/60">
          {items.map((it, i) => {
            const p = it.product_id ? byId.get(it.product_id) : undefined;
            const short = p && isCounted(p) && it.qty > p.qty;
            return (
              <li key={`${it.product_id ?? it.name}-${i}`} className="px-2.5 py-2 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="flex-1 min-w-0 text-xs font-bold text-ink truncate">{it.name}</span>
                  <div className="flex items-center rounded-lg border border-line-strong bg-white h-7">
                    <button type="button" onClick={() => setQty(i, it.qty - 1)} className="w-6 flex items-center justify-center" aria-label={L('Ek kam', 'One less', 'एक कम')}>
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={it.qty}
                      onChange={(e) => {
                        const n = Number(e.target.value.replace(',', '.'));
                        if (Number.isFinite(n)) setQty(i, n);
                      }}
                      onFocus={(e) => e.target.select()}
                      className="w-9 text-center text-xs font-black tabular-nums focus:outline-none"
                      aria-label={L(`${it.name} kitne`, `${it.name} quantity`, `${it.name} कितने`)}
                    />
                    <button type="button" onClick={() => setQty(i, it.qty + 1)} className="w-6 flex items-center justify-center" aria-label={L('Ek zyada', 'One more', 'एक ज़्यादा')}>
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  <span className="text-[10px] text-muted">×</span>
                  <label className="flex items-center rounded-lg border border-line-strong bg-white h-7 px-1.5">
                    <span className="text-[10px] text-muted">₹</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      defaultValue={it.rate_paise / 100}
                      onBlur={(e) => setRate(i, e.target.value)}
                      className="w-12 text-xs font-bold tabular-nums focus:outline-none"
                      aria-label={L(`${it.name} rate`, `${it.name} rate`, `${it.name} रेट`)}
                    />
                  </label>
                  <span className="w-16 text-right text-xs font-black text-rose-600 tabular-nums">{formatPaise(Math.round(it.qty * it.rate_paise))}</span>
                  <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))} className="p-1 text-gray-400 hover:text-rose-600" aria-label={L('Hatayein', 'Remove', 'हटाएँ')}>
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {short && (
                  <p className="text-[10px] font-bold text-amber-700">
                    {L(`Stock mein sirf ${p!.qty} ${p!.unit} hai — phir bhi likh sakte hain.`, `Only ${p!.qty} ${p!.unit} in stock — you can still save.`, `स्टॉक में सिर्फ़ ${p!.qty} ${p!.unit} है — फिर भी लिख सकते हैं।`)}
                  </p>
                )}
              </li>
            );
          })}
          <li className="px-2.5 py-1.5 flex items-center justify-between text-xs">
            <span className="text-muted">{L(`${items.length} item`, `${items.length} ${(items.length) === 1 ? 'item' : 'items'}`, `${items.length} आइटम`)}</span>
            <b className="text-ink">{L('Kul', 'Total', 'कुल')} {formatPaise(itemsTotal(items))}</b>
          </li>
        </ul>
      )}
    </div>
  );
};
