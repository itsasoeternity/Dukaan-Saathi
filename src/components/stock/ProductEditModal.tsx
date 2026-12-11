/** Add or edit a catalog item: name, other names, rates, GST, HSN, count on hand, alert level, barcode, supplier. */
import React, { useState } from 'react';
import { ScanBarcode, X } from 'lucide-react';
import type { Product } from '../../types';
import { GST_RATES } from '../../lib/gst';
import { paiseToUpiAmount, parseRupeeInput } from '../../lib/money';
import { marginPct } from '../../lib/margin';
import { useL } from '../../lib/i18n';

const BLANK: Product = {
  id: '',
  shop_id: '',
  name: '',
  aliases: [],
  category: '',
  low_stock_threshold: 10,
  unit: 'pc',
  supplier_name: '',
  supplier_phone: '',
  stock_status: 'unknown',
};

export const ProductEditModal: React.FC<{
  /** Missing = a new item. */
  product?: Product;
  /** Prefill for a new item (e.g. a scanned barcode). */
  initial?: Partial<Product>;
  onClose: () => void;
  onSave: (patch: Partial<Product>) => void;
  /** Show the expiry field (medicines, food, groceries). */
  showExpiry?: boolean;
  /** Offer the count / alert fields (shops that keep stock). */
  showCount?: boolean;
  /** Opens the barcode scanner; it calls back with the code. */
  onScanBarcode?: (done: (code: string) => void) => void;
  /** Word for an item in this business ("Dawai", "Service"). */
  itemWord?: string;
}> = ({ product: given, initial, onClose, onSave, showExpiry = false, showCount = true, onScanBarcode, itemWord }) => {
  const L = useL();
  const isNew = !given;
  const product: Product = given ?? { ...BLANK, ...initial };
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
  const [expiry, setExpiry] = useState(product.expiry_date ?? '');
  const [qty, setQty] = useState(product.qty === undefined ? '' : String(product.qty));
  const [minQty, setMinQty] = useState(product.min_qty === undefined ? '' : String(product.min_qty));
  const [barcode, setBarcode] = useState(product.barcode ?? '');
  const [error, setError] = useState<string | null>(null);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = phone.replace(/\D/g, '').slice(-10);
    if (digits && !/^[6-9]\d{9}$/.test(digits)) return setError(L('Supplier ka 10 ank ka mobile number daaliye', 'Enter the supplier’s 10-digit mobile number', 'सप्लायर का 10 अंक का मोबाइल नंबर डालिए'));
    if (!name.trim()) return setError(L('Naam zaroori hai', 'Name is required', 'नाम ज़रूरी है'));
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
      expiry_date: /^\d{4}-\d{2}(-\d{2})?$/.test(expiry) ? expiry : undefined,
      supplier_name: supplier.trim(),
      supplier_phone: digits,
      ...(showCount
        ? {
            qty: qty.trim() === '' ? undefined : Math.max(0, Number(qty) || 0),
            min_qty: minQty.trim() === '' ? undefined : Math.max(0, Math.round(Number(minQty) || 0)),
          }
        : {}),
      barcode: barcode.trim() || undefined,
    });
  };

  const input = 'w-full p-2.5 rounded-xl border border-line-strong text-xs mt-1';
  const label = 'block text-[11px] font-bold text-gray-700';
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <form onSubmit={save} className="bg-white w-full max-w-md rounded-3xl shadow-xl p-5 space-y-3 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="font-extrabold text-sm text-brand-900">
            {isNew ? L(`Naya ${itemWord ?? 'item'}`, `New ${(itemWord ?? 'item').toLowerCase()}`, `नया ${itemWord ?? 'आइटम'}`) : L('Item badlein', 'Edit item', 'आइटम बदलें')}
          </h3>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label={L('Band karein', 'Close', 'बंद करें')}>
            <X className="w-4 h-4" />
          </button>
        </div>
        <label className={label}>{L('Naam', 'Name', 'नाम')}<input value={name} required autoFocus={isNew} onChange={(e) => setName(e.target.value)} className={input} /></label>
        <label className={label}>{L('Dusre naam (comma se)', 'Other names (comma separated)', 'दूसरे नाम (कॉमा से)')}<input value={aliases} onChange={(e) => setAliases(e.target.value)} className={input} placeholder={L('jaise: namak, salt', 'e.g. namak, salt', 'जैसे: नमक, salt')} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className={label}>{L('Category', 'Category', 'श्रेणी')}<input value={category} onChange={(e) => setCategory(e.target.value)} className={input} /></label>
          <label className={label}>{L('Unit', 'Unit', 'इकाई')}<input value={unit} onChange={(e) => setUnit(e.target.value)} className={input} placeholder={L('pkt, kg, strip', 'pkt, kg, strip', 'पैकेट, किलो, स्ट्रिप')} /></label>
          <label className={label}>{L('Bill rate', 'Selling price', 'बिल रेट')} (₹)<input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className={input} /></label>
          <label className={label}>MRP (₹)<input inputMode="decimal" value={mrp} onChange={(e) => setMrp(e.target.value)} className={input} /></label>
          <label className={label}>{L('Khareed rate', 'Cost price', 'ख़रीद रेट')} (₹)<input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} className={input} placeholder={L('supplier ka rate', 'supplier price', 'सप्लायर का रेट')} /></label>
          <div className="text-[11px] font-bold text-gray-700 flex flex-col justify-end pb-2">
            {(() => {
              const m = marginPct({ price_paise: parseRupeeInput(rate) ?? undefined, mrp_paise: parseRupeeInput(mrp) ?? undefined, cost_paise: parseRupeeInput(cost) ?? undefined });
              return m === null ? <span className="text-gray-400 font-semibold">{L('Munafa: rate daalein', 'Margin: enter prices', 'मुनाफ़ा: रेट डालें')}</span> : <span className={m < 5 ? 'text-rose-600' : 'text-emerald-700'}>{L('Munafa', 'Margin', 'मुनाफ़ा')}: {m}% {L('per unit', 'per unit', 'प्रति इकाई')}</span>;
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
          <label className={label}>{L('HSN code', 'HSN code', 'HSN कोड')}<input inputMode="numeric" value={hsn} onChange={(e) => setHsn(e.target.value)} className={input} /></label>
        </div>
        {showCount && (
          <div className="grid grid-cols-2 gap-2 p-2.5 rounded-2xl bg-brand-50/60 border border-line">
            <label className={label}>
              {L('Abhi kitna hai (ginti)', 'In stock now (count)', 'अभी कितना है (गिनती)')}
              <input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} className={`${input} bg-white`} placeholder={L('khali = ginti nahi', 'blank = not counted', 'खाली = गिनती नहीं')} />
            </label>
            <label className={label}>
              {L('Alert jab itna bache', 'Alert at or below', 'अलर्ट जब इतना बचे')}
              <input inputMode="numeric" value={minQty} onChange={(e) => setMinQty(e.target.value)} className={`${input} bg-white`} placeholder="5" />
            </label>
            <p className="col-span-2 text-[10px] text-gray-600">
              {L('Ginti daalne par har bill se stock apne aap kam hoga aur khatam hone se pehle alert aayega.', 'With a count, every bill reduces stock automatically and you get an alert before it runs out.', 'गिनती डालने पर हर बिल से स्टॉक अपने आप कम होगा और ख़त्म होने से पहले अलर्ट आएगा।')}
            </p>
          </div>
        )}
        <label className={label}>
          {L('Barcode', 'Barcode', 'बारकोड')}
          <div className="flex gap-1.5">
            <input value={barcode} onChange={(e) => setBarcode(e.target.value)} className={input} inputMode="numeric" placeholder={L('Scan karein ya likhein', 'Scan or type', 'स्कैन करें या लिखें')} />
            {onScanBarcode && (
              <button type="button" onClick={() => onScanBarcode((c) => setBarcode(c))} className="mt-1 px-3 rounded-xl border border-line-strong text-brand" aria-label={L('Barcode scan karein', 'Scan barcode', 'बारकोड स्कैन करें')}>
                <ScanBarcode className="w-4 h-4" />
              </button>
            )}
          </div>
        </label>
        <div className={showExpiry ? 'grid grid-cols-2 gap-2' : ''}>
          <label className={label}>{L('Order size (kitna mangana)', 'Usual order quantity', 'कितना मँगाना है')}<input inputMode="numeric" value={reorder} onChange={(e) => setReorder(e.target.value)} className={input} /></label>
          {showExpiry && (
            <label className={label}>
              {L('Expiry (mahina)', 'Expiry (month)', 'एक्सपायरी (महीना)')}
              <input type="month" value={expiry.slice(0, 7)} onChange={(e) => setExpiry(e.target.value)} className={input} />
            </label>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className={label}>{L('Supplier', 'Supplier', 'सप्लायर')}<input value={supplier} onChange={(e) => setSupplier(e.target.value)} className={input} /></label>
          <label className={label}>{L('Supplier mobile', 'Supplier mobile', 'सप्लायर मोबाइल')}<input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={input} /></label>
        </div>
        <p className="text-[10px] text-gray-500">{L('GST rate aur HSN apne CA / supplier bill se confirm karein.', 'Confirm GST rate and HSN with your CA or supplier bill.', 'GST रेट और HSN अपने CA / सप्लायर बिल से पक्का करें।')}</p>
        {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
        <div className="flex gap-2">
          <button type="submit" className="flex-1 py-2.5 rounded-xl bg-brand-900 text-white text-xs font-bold">{L('Save', 'Save', 'सेव')}</button>
          <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl bg-gray-100 text-xs font-bold">{L('Cancel', 'Cancel', 'रद्द')}</button>
        </div>
      </form>
    </div>
  );
};
