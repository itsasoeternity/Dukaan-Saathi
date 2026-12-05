/** Edit a catalog item: name, Hinglish names, bill rate, GST, HSN, reorder size and supplier. */
import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { Product } from '../../types';
import { GST_RATES } from '../../lib/gst';
import { paiseToUpiAmount, parseRupeeInput } from '../../lib/money';
import { marginPct } from '../../lib/margin';

export const ProductEditModal: React.FC<{
  product: Product;
  onClose: () => void;
  onSave: (patch: Partial<Product>) => void;
}> = ({ product, onClose, onSave }) => {
  const [name, setName] = useState(product.name);
  const [aliases, setAliases] = useState(product.aliases.join(', '));
  const [category, setCategory] = useState(product.category);
  const [unit, setUnit] = useState(product.unit);
  const [rate, setRate] = useState(product.price_paise ?? product.mrp_paise ? paiseToUpiAmount(product.price_paise ?? product.mrp_paise!) : '');
  const [cost, setCost] = useState(product.cost_paise ? paiseToUpiAmount(product.cost_paise) : '');
  const [mrp, setMrp] = useState(product.mrp_paise ? paiseToUpiAmount(product.mrp_paise) : '');
  const [gst, setGst] = useState(product.gst_rate ?? 0);
  const [hsn, setHsn] = useState(product.hsn ?? '');
  const [reorder, setReorder] = useState(String(product.low_stock_threshold));
  const [supplier, setSupplier] = useState(product.supplier_name);
  const [phone, setPhone] = useState(product.supplier_phone);
  const [error, setError] = useState<string | null>(null);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = phone.replace(/\D/g, '').slice(-10);
    if (digits && !/^[6-9]\d{9}$/.test(digits)) return setError('Supplier ka 10 digit mobile number daaliye');
    if (!name.trim()) return setError('Naam zaroori hai');
    onSave({
      name: name.trim(),
      aliases: aliases.split(',').map((a) => a.trim().toLowerCase()).filter(Boolean),
      category: category.trim() || 'General',
      unit: unit.trim() || 'pc',
      price_paise: parseRupeeInput(rate) ?? undefined,
      mrp_paise: parseRupeeInput(mrp) ?? undefined,
      cost_paise: parseRupeeInput(cost) ?? undefined,
      gst_rate: gst,
      hsn: hsn.trim().replace(/\D/g, '').slice(0, 8) || undefined,
      low_stock_threshold: Math.max(1, Math.round(Number(reorder) || 1)),
      supplier_name: supplier.trim(),
      supplier_phone: digits,
    });
  };

  const input = 'w-full p-2.5 rounded-xl border border-emerald-200 text-xs mt-1';
  const label = 'block text-[11px] font-bold text-gray-700';
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <form onSubmit={save} className="bg-white w-full max-w-md rounded-3xl shadow-xl p-5 space-y-3 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="font-extrabold text-sm text-[#0B3D2E]">Item badlein</h3>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label="Band karein">
            <X className="w-4 h-4" />
          </button>
        </div>
        <label className={label}>Naam<input value={name} onChange={(e) => setName(e.target.value)} className={input} /></label>
        <label className={label}>Dusre naam (comma se)<input value={aliases} onChange={(e) => setAliases(e.target.value)} className={input} placeholder="namak, salt" /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className={label}>Category<input value={category} onChange={(e) => setCategory(e.target.value)} className={input} /></label>
          <label className={label}>Unit<input value={unit} onChange={(e) => setUnit(e.target.value)} className={input} placeholder="pkt, kg, bottle" /></label>
          <label className={label}>Bill rate (₹)<input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className={input} /></label>
          <label className={label}>MRP (₹)<input inputMode="decimal" value={mrp} onChange={(e) => setMrp(e.target.value)} className={input} /></label>
          <label className={label}>Khareed rate (₹)<input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} className={input} placeholder="supplier ka rate" /></label>
          <div className="text-[11px] font-bold text-gray-700 flex flex-col justify-end pb-2">
            {(() => {
              const m = marginPct({ price_paise: parseRupeeInput(rate) ?? undefined, mrp_paise: parseRupeeInput(mrp) ?? undefined, cost_paise: parseRupeeInput(cost) ?? undefined });
              return m === null ? <span className="text-gray-400 font-semibold">Munafa: rate daalein</span> : <span className={m < 5 ? 'text-rose-600' : 'text-emerald-700'}>Munafa: {m}% per unit</span>;
            })()}
          </div>
          <label className={label}>
            GST
            <select value={gst} onChange={(e) => setGst(Number(e.target.value))} className={`${input} bg-white`}>
              {GST_RATES.map((g) => (
                <option key={g} value={g}>{g}%</option>
              ))}
            </select>
          </label>
          <label className={label}>HSN code<input inputMode="numeric" value={hsn} onChange={(e) => setHsn(e.target.value)} className={input} /></label>
        </div>
        <label className={label}>Reorder size (kitna mangana)<input inputMode="numeric" value={reorder} onChange={(e) => setReorder(e.target.value)} className={input} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className={label}>Supplier<input value={supplier} onChange={(e) => setSupplier(e.target.value)} className={input} /></label>
          <label className={label}>Supplier mobile<input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={input} /></label>
        </div>
        <p className="text-[10px] text-gray-500">GST rate aur HSN apne CA / supplier bill se confirm karein.</p>
        {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
        <div className="flex gap-2">
          <button type="submit" className="flex-1 py-2.5 rounded-xl bg-[#0B3D2E] text-white text-xs font-bold">Save</button>
          <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl bg-gray-100 text-xs font-bold">Cancel</button>
        </div>
      </form>
    </div>
  );
};
