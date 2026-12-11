/**
 * "Maal aaya": record goods received for one or more items in one go — quantity, purchase rate and
 * (for medicines / food) the batch expiry. Items can be picked by search or by scanning their barcode.
 */
import React, { useMemo, useState } from 'react';
import { PackagePlus, ScanBarcode, Trash2, X } from 'lucide-react';
import type { Product } from '../../types';
import { useL } from '../../lib/i18n';
import { paiseToUpiAmount, parseRupeeInput, formatPaise } from '../../lib/money';
import { findByBarcode, isCounted } from '../../lib/stockIntel';

type Line = { id: string; qty: string; cost: string; expiry: string };

export const StockInModal: React.FC<{
  catalog: Product[];
  startWith?: string[];
  showExpiry: boolean;
  onScan: (done: (code: string) => void) => void;
  onSave: (lines: Array<{ id: string; qty: number; cost_paise?: number; expiry_date?: string }>) => void;
  onClose: () => void;
}> = ({ catalog, startWith = [], showExpiry, onScan, onSave, onClose }) => {
  const L = useL();
  const lineFor = (p: Product): Line => ({ id: p.id, qty: '', cost: p.cost_paise ? paiseToUpiAmount(p.cost_paise) : '', expiry: '' });
  const [lines, setLines] = useState<Line[]>(() => startWith.map((id) => catalog.find((p) => p.id === id)).filter(Boolean).map((p) => lineFor(p!)));
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const byId = useMemo(() => new Map(catalog.map((p) => [p.id, p])), [catalog]);
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return catalog.filter((p) => !lines.some((l) => l.id === p.id) && [p.name, ...p.aliases, p.barcode ?? ''].join(' ').toLowerCase().includes(t)).slice(0, 6);
  }, [q, catalog, lines]);

  const add = (p: Product) => {
    setLines((ls) => (ls.some((l) => l.id === p.id) ? ls : [...ls, lineFor(p)]));
    setQ('');
    setMsg(null);
  };
  const set = (id: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  const total = lines.reduce((a, l) => a + (Number(l.qty) || 0) * (parseRupeeInput(l.cost) ?? 0), 0);
  const ready = lines.filter((l) => Number(l.qty) > 0);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true">
      <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl shadow-xl p-5 space-y-3 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="font-extrabold text-sm text-brand-900 flex items-center gap-2">
            <PackagePlus className="w-4 h-4" /> {L('Maal aaya (stock in)', 'Goods received (stock in)', 'माल आया (स्टॉक इन)')}
          </h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label={L('Band karein', 'Close', 'बंद करें')}>
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-[11px] text-muted">
          {L('Supplier ka bill dekh kar har item ki ginti daalein. Stock badh jayega, khareed rate update hoga.', 'Enter quantities from the supplier bill. Stock goes up and purchase rates update.', 'सप्लायर का बिल देखकर हर आइटम की गिनती डालें। स्टॉक बढ़ेगा, ख़रीद रेट अपडेट होगा।')}
        </p>

        <div className="relative">
          <div className="flex gap-2">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                const hit = findByBarcode(catalog, q) ?? matches[0];
                if (hit) add(hit);
              }}
              placeholder={L('Item ka naam ya barcode', 'Item name or barcode', 'आइटम का नाम या बारकोड')}
              className="flex-1 p-2.5 rounded-xl border border-line-strong text-xs"
            />
            <button
              type="button"
              onClick={() =>
                onScan((code) => {
                  const p = findByBarcode(catalog, code);
                  if (p) add(p);
                  else setMsg(L(`Barcode ${code} kisi item par nahi. Pehle item mein barcode jodein.`, `No item has barcode ${code}. Add it to an item first.`, `बारकोड ${code} किसी आइटम पर नहीं। पहले आइटम में बारकोड जोड़ें।`));
                })
              }
              className="px-3 rounded-xl border border-line-strong text-brand"
              aria-label={L('Barcode scan karein', 'Scan barcode', 'बारकोड स्कैन करें')}
            >
              <ScanBarcode className="w-4 h-4" />
            </button>
          </div>
          {matches.length > 0 && (
            <ul className="absolute z-10 inset-x-0 mt-1 bg-white border border-line rounded-xl shadow-lg divide-y divide-line">
              {matches.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => add(p)} className="w-full text-left px-3 py-2 text-xs hover:bg-surface-2 flex justify-between gap-2">
                    <span className="font-bold text-ink truncate">{p.name}</span>
                    <span className="text-muted shrink-0">{isCounted(p) ? `${p.qty} ${p.unit}` : L('ginti nahi', 'not counted', 'गिनती नहीं')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {msg && <p className="text-[11px] font-bold text-amber-700">{msg}</p>}

        {lines.length === 0 ? (
          <p className="text-xs text-gray-400 text-center py-6">{L('Upar se item chunein ya barcode scan karein', 'Pick items above or scan a barcode', 'ऊपर से आइटम चुनें या बारकोड स्कैन करें')}</p>
        ) : (
          <ul className="space-y-2">
            {lines.map((l) => {
              const p = byId.get(l.id);
              if (!p) return null;
              return (
                <li key={l.id} className="p-3 rounded-2xl border border-line bg-surface-2/60 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-ink truncate">{p.name}</span>
                    <span className="text-[10px] text-muted shrink-0">
                      {L('Abhi', 'Now', 'अभी')}: {isCounted(p) ? `${p.qty} ${p.unit}` : '—'}
                    </span>
                    <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.id !== l.id))} className="text-gray-400 hover:text-rose-600" aria-label={L('Hatao', 'Remove', 'हटाएँ')}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className={`grid gap-2 ${showExpiry ? 'grid-cols-3' : 'grid-cols-2'}`}>
                    <label className="text-[10px] font-bold text-gray-600">
                      {L('Kitna aaya', 'Qty received', 'कितना आया')} ({p.unit})
                      <input autoFocus inputMode="decimal" value={l.qty} onChange={(e) => set(l.id, { qty: e.target.value })} className="w-full mt-0.5 p-2 rounded-lg border border-line-strong text-xs bg-white" />
                    </label>
                    <label className="text-[10px] font-bold text-gray-600">
                      {L('Khareed rate', 'Cost / unit', 'ख़रीद रेट')} (₹)
                      <input inputMode="decimal" value={l.cost} onChange={(e) => set(l.id, { cost: e.target.value })} className="w-full mt-0.5 p-2 rounded-lg border border-line-strong text-xs bg-white" />
                    </label>
                    {showExpiry && (
                      <label className="text-[10px] font-bold text-gray-600">
                        {L('Expiry', 'Expiry', 'एक्सपायरी')}
                        <input type="month" value={l.expiry} onChange={(e) => set(l.id, { expiry: e.target.value })} className="w-full mt-0.5 p-2 rounded-lg border border-line-strong text-xs bg-white" />
                      </label>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-xs text-muted">
            {total > 0 && (
              <>
                {L('Maal ki keemat', 'Purchase value', 'माल की क़ीमत')}: <b className="text-ink">{formatPaise(Math.round(total))}</b>
              </>
            )}
          </span>
          <button
            type="button"
            disabled={!ready.length}
            onClick={() =>
              onSave(
                ready.map((l) => ({
                  id: l.id,
                  qty: Number(l.qty),
                  cost_paise: parseRupeeInput(l.cost) ?? undefined,
                  expiry_date: /^\d{4}-\d{2}$/.test(l.expiry) ? l.expiry : undefined,
                })),
              )
            }
            className="px-5 py-2.5 rounded-xl bg-brand-900 text-white text-xs font-bold disabled:opacity-40"
          >
            {L(`Stock mein jodein (${ready.length})`, `Add to stock (${ready.length})`, `स्टॉक में जोड़ें (${ready.length})`)}
          </button>
        </div>
      </div>
    </div>
  );
};
