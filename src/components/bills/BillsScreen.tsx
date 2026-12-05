/**
 * Bills: make a bill (GST Tax Invoice, Bill of Supply or plain bill), save it to the khata, and send it on
 * WhatsApp as a PDF. On phones the PDF is attached through the share sheet; elsewhere it is downloaded
 * and WhatsApp opens with the bill link.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, ReceiptText, Send, Download, Printer, X, Search, Ban, Settings as SettingsIcon } from 'lucide-react';
import type { Bill, BillItem, Customer, PaymentMode, Product, ShopProfile } from '../../types';
import { BILL_TITLE, computeBill, GST_RATES } from '../../lib/gst';
import { formatPaise, paiseToUpiAmount, parseRupeeInput } from '../../lib/money';
import { buildBillMessage, createWhatsAppShareUrl, createWhatsAppUrl } from '../../lib/reminders';
import { newStatementKey, makeStatementToken } from '../../lib/statement';
import { canShareFiles, downloadBlob, elementToPdf, sharePdf } from '../../lib/pdf';
import { BillDocument } from './BillDocument';

interface Props {
  profile: ShopProfile;
  mode: 'shop' | 'demo';
  customers: Customer[];
  catalog: Product[];
  bills: Bill[];
  onCreateBill: (input: {
    customer_id: string | null;
    customer_name: string;
    customer_gstin?: string;
    items: BillItem[];
    payment_mode: PaymentMode;
    note?: string;
  }) => Bill;
  onCancelBill: (id: string) => void;
  onSetShareKey: (id: string, key: string | undefined) => void;
  onOpenSettings: () => void;
}

interface Row {
  key: string;
  product_id?: string;
  name: string;
  qty: string;
  unit: string;
  rate: string; // rupees as typed
  gst_rate: number;
  hsn: string;
}

const emptyRow = (): Row => ({ key: Math.random().toString(36).slice(2), name: '', qty: '1', unit: 'pc', rate: '', gst_rate: 0, hsn: '' });

export function billUrl(profile: ShopProfile, bill: Bill): string | null {
  return bill.share_key ? `${window.location.origin}/b/${makeStatementToken(profile.id, bill.id, bill.share_key)}` : null;
}

export const BillsScreen: React.FC<Props> = ({ profile, mode, customers, catalog, bills, onCreateBill, onCancelBill, onSetShareKey, onOpenSettings }) => {
  const [tab, setTab] = useState<'new' | 'list'>('new');
  const [customerId, setCustomerId] = useState('');
  const [walkInName, setWalkInName] = useState('');
  const [customerGstin, setCustomerGstin] = useState('');
  const [rows, setRows] = useState<Row[]>([emptyRow()]);
  const [payment, setPayment] = useState<PaymentMode>('cash');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<Bill | null>(null);
  const [query, setQuery] = useState('');

  const gst = profile.gst;
  const scheme = gst?.scheme ?? 'none';
  const include = gst?.prices_include_gst ?? true;

  const items: BillItem[] = rows
    .filter((r) => r.name.trim() && Number(r.qty) > 0 && (parseRupeeInput(r.rate) ?? 0) > 0)
    .map((r) => ({
      product_id: r.product_id,
      name: r.name.trim(),
      hsn: r.hsn.trim() || undefined,
      qty: Math.round(Number(r.qty) * 1000) / 1000,
      unit: r.unit.trim() || 'pc',
      rate_paise: parseRupeeInput(r.rate) ?? 0,
      gst_rate: r.gst_rate,
    }));
  const totals = computeBill(items, scheme, include);

  const updateRow = (key: string, patch: Partial<Row>) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  /** Typing a catalog name fills price, GST rate, HSN and unit. */
  const onNameChange = (key: string, name: string) => {
    const p = catalog.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
    if (p) {
      const price = p.price_paise ?? p.mrp_paise;
      updateRow(key, {
        name: p.name,
        product_id: p.id,
        unit: p.unit.replace(/s$/, '') || 'pc',
        rate: price ? paiseToUpiAmount(price) : '',
        gst_rate: p.gst_rate ?? 0,
        hsn: p.hsn ?? '',
      });
    } else {
      updateRow(key, { name, product_id: undefined });
    }
  };

  const submit = () => {
    setError(null);
    if (items.length === 0) return setError('Kam se kam ek item, quantity aur rate daaliye.');
    if (payment === 'udhaar' && !customerId) return setError('Udhaar bill ke liye khate ka grahak chuniye.');
    const cust = customers.find((c) => c.id === customerId);
    try {
      const bill = onCreateBill({
        customer_id: cust?.id ?? null,
        customer_name: cust?.name ?? walkInName,
        customer_gstin: customerGstin || cust?.gstin,
        items,
        payment_mode: payment,
        note,
      });
      setRows([emptyRow()]);
      setCustomerId('');
      setWalkInName('');
      setCustomerGstin('');
      setNote('');
      setPayment('cash');
      setViewing(bill);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Bill nahi bana');
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bills.filter((b) => !q || b.number.toLowerCase().includes(q) || b.customer_name.toLowerCase().includes(q));
  }, [bills, query]);

  const inputCls = 'w-full p-2 rounded-lg border border-emerald-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#25D366]';

  return (
    <div className="space-y-4 max-w-5xl mx-auto pb-24 lg:pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-[#0B3D2E] tracking-tight flex items-center gap-2">
            <ReceiptText className="w-5 h-5 text-[#1F7A5C]" /> Bill
          </h2>
          <p className="text-xs text-[#5F7A6E]">
            {BILL_TITLE[totals.kind]} • {scheme === 'regular' ? `GSTIN ${gst?.gstin}` : scheme === 'composition' ? 'Composition scheme' : 'Bina GST'}{' '}
            •{' '}
            <button onClick={onOpenSettings} className="font-bold text-[#1F7A5C] hover:underline inline-flex items-center gap-0.5">
              <SettingsIcon className="w-3 h-3" /> GST settings
            </button>
          </p>
        </div>
        <div className="flex gap-1.5 text-xs">
          {(['new', 'list'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 rounded-xl font-bold border ${tab === t ? 'bg-[#0B3D2E] text-white border-[#0B3D2E]' : 'bg-white text-gray-600 border-emerald-100'}`}
            >
              {t === 'new' ? '+ Naya bill' : `Saare bills (${bills.length})`}
            </button>
          ))}
        </div>
      </div>

      {tab === 'new' && (
        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-emerald-100 shadow-xs space-y-4">
          {/* Customer */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="text-[11px] font-bold text-gray-700">
              Grahak (khate se)
              <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className={`${inputCls} bg-white mt-1`}>
                <option value="">— Cash grahak / naam likhein —</option>
                {[...customers].sort((a, b) => a.name.localeCompare(b.name)).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            {!customerId && (
              <label className="text-[11px] font-bold text-gray-700">
                Naam (optional)
                <input value={walkInName} onChange={(e) => setWalkInName(e.target.value)} placeholder="Cash customer" className={`${inputCls} mt-1`} />
              </label>
            )}
            {scheme === 'regular' && (
              <label className="text-[11px] font-bold text-gray-700">
                Grahak GSTIN (B2B, optional)
                <input value={customerGstin} onChange={(e) => setCustomerGstin(e.target.value.toUpperCase())} className={`${inputCls} mt-1 font-mono`} />
              </label>
            )}
          </div>

          {/* Items */}
          <datalist id="catalog-names">
            {catalog.map((p) => (
              <option key={p.id} value={p.name} />
            ))}
          </datalist>
          <div className="space-y-2">
            <div className="hidden sm:grid grid-cols-12 gap-2 text-[10px] font-bold text-[#5F7A6E] uppercase px-1">
              <span className="col-span-5">Item</span>
              <span className="col-span-2">Qty</span>
              <span className="col-span-2">Rate (₹){scheme === 'regular' ? (include ? ' incl. GST' : ' excl. GST') : ''}</span>
              <span className="col-span-2">{scheme === 'regular' ? 'GST' : ''}</span>
              <span className="col-span-1" />
            </div>
            {rows.map((r) => {
              const lineTotal = Math.round(Number(r.qty || 0) * (parseRupeeInput(r.rate) ?? 0));
              return (
                <div key={r.key} className="grid grid-cols-12 gap-2 items-center p-2 sm:p-0 rounded-xl bg-[#F2F8F5] sm:bg-transparent">
                  <input
                    list="catalog-names"
                    value={r.name}
                    onChange={(e) => onNameChange(r.key, e.target.value)}
                    placeholder="Item ka naam (list se ya khud likhein)"
                    className={`${inputCls} col-span-12 sm:col-span-5`}
                  />
                  <div className="col-span-4 sm:col-span-2 flex gap-1">
                    <input inputMode="decimal" value={r.qty} onChange={(e) => updateRow(r.key, { qty: e.target.value })} className={inputCls} aria-label="Quantity" />
                    <input value={r.unit} onChange={(e) => updateRow(r.key, { unit: e.target.value })} className={`${inputCls} w-14`} aria-label="Unit" />
                  </div>
                  <input
                    inputMode="decimal"
                    value={r.rate}
                    onChange={(e) => updateRow(r.key, { rate: e.target.value })}
                    placeholder="0"
                    className={`${inputCls} col-span-4 sm:col-span-2`}
                    aria-label="Rate"
                  />
                  <div className="col-span-3 sm:col-span-2">
                    {scheme === 'regular' ? (
                      <select value={r.gst_rate} onChange={(e) => updateRow(r.key, { gst_rate: Number(e.target.value) })} className={`${inputCls} bg-white`} aria-label="GST rate">
                        {GST_RATES.map((g) => (
                          <option key={g} value={g}>
                            {g}%
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-xs font-bold text-[#123D31]">{lineTotal > 0 ? formatPaise(lineTotal) : ''}</span>
                    )}
                  </div>
                  <button
                    onClick={() => setRows((prev) => (prev.length > 1 ? prev.filter((x) => x.key !== r.key) : [emptyRow()]))}
                    className="col-span-1 p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 justify-self-end"
                    aria-label="Item hatao"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
            <button onClick={() => setRows((prev) => [...prev, emptyRow()])} className="text-xs font-bold text-[#1F7A5C] flex items-center gap-1 hover:underline">
              <Plus className="w-4 h-4" /> Item jodein
            </button>
          </div>

          {/* Payment + totals */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-emerald-50">
            <div className="space-y-2">
              <span className="text-[11px] font-bold text-gray-700 block">Payment</span>
              <div className="grid grid-cols-3 gap-2 text-xs">
                {(['cash', 'upi', 'udhaar'] as PaymentMode[]).map((m) => (
                  <button
                    key={m}
                    onClick={() => setPayment(m)}
                    className={`py-2 rounded-xl font-bold border ${payment === m ? 'bg-[#0B3D2E] text-white border-[#0B3D2E]' : 'bg-gray-50 text-gray-700 border-gray-200'}`}
                  >
                    {m === 'cash' ? 'Cash' : m === 'upi' ? 'UPI' : 'Udhaar'}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-[#5F7A6E]">
                {payment === 'udhaar' ? 'Bill ki rashi grahak ke khate mein udhaar likhi jayegi.' : 'Bill aaj ki bikri mein judega.'}
              </p>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" className={inputCls} />
            </div>
            <div className="p-3 rounded-2xl bg-[#F2F8F5] border border-emerald-100 text-xs space-y-1">
              {totals.kind === 'tax_invoice' && (
                <>
                  <div className="flex justify-between"><span className="text-[#5F7A6E]">Taxable</span><span>{formatPaise(totals.taxable_paise)}</span></div>
                  <div className="flex justify-between"><span className="text-[#5F7A6E]">CGST + SGST</span><span>{formatPaise(totals.cgst_paise + totals.sgst_paise)}</span></div>
                </>
              )}
              {totals.round_off_paise !== 0 && (
                <div className="flex justify-between"><span className="text-[#5F7A6E]">Round off</span><span>{totals.round_off_paise > 0 ? '+' : '−'}{formatPaise(Math.abs(totals.round_off_paise))}</span></div>
              )}
              <div className="flex justify-between text-base font-black text-[#0B3D2E] pt-1 border-t border-emerald-200">
                <span>Total</span>
                <span>{formatPaise(totals.total_paise)}</span>
              </div>
              {error && <p className="text-rose-600 font-bold">{error}</p>}
              <button onClick={submit} disabled={items.length === 0} className="w-full mt-2 py-2.5 rounded-xl bg-[#25D366] text-[#0B3D2E] font-black disabled:opacity-40">
                Bill banayein
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'list' && (
        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-emerald-100 shadow-xs space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Bill number ya grahak" className={`${inputCls} pl-9`} />
          </div>
          {filtered.length === 0 && <p className="text-xs text-gray-400 italic text-center py-6">Abhi koi bill nahi.</p>}
          <div className="divide-y divide-gray-100">
            {filtered.map((b) => (
              <button key={b.id} onClick={() => setViewing(b)} className="w-full flex items-center justify-between gap-2 py-2.5 text-left text-xs hover:bg-[#F2F8F5] px-2 rounded-lg">
                <div className="min-w-0">
                  <p className="font-bold text-[#123D31]">
                    {b.number} • {b.customer_name || 'Cash customer'}
                    {b.cancelled && <span className="ml-1 text-rose-600">(cancelled)</span>}
                  </p>
                  <p className="text-[10px] text-gray-500">
                    {new Date(b.date).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} • {b.items.length} item •{' '}
                    {b.payment_mode === 'udhaar' ? 'Udhaar' : b.payment_mode === 'upi' ? 'UPI' : 'Cash'}
                  </p>
                </div>
                <span className={`font-black shrink-0 ${b.cancelled ? 'text-gray-400 line-through' : 'text-[#0B3D2E]'}`}>{formatPaise(b.total_paise)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {viewing && (
        <BillViewer
          bill={bills.find((b) => b.id === viewing.id) ?? viewing}
          profile={profile}
          mode={mode}
          customer={customers.find((c) => c.id === viewing.customer_id)}
          onClose={() => setViewing(null)}
          onCancel={() => {
            if (confirm('Yeh bill cancel karein? Khate se iski entry hat jayegi. Bill "cancelled" likha hua list mein rahega.')) {
              onCancelBill(viewing.id);
              setViewing(null);
            }
          }}
          onSetShareKey={onSetShareKey}
        />
      )}
    </div>
  );
};

const BillViewer: React.FC<{
  bill: Bill;
  profile: ShopProfile;
  mode: 'shop' | 'demo';
  customer?: Customer;
  onClose: () => void;
  onCancel: () => void;
  onSetShareKey: (id: string, key: string | undefined) => void;
}> = ({ bill, profile, mode, customer, onClose, onCancel, onSetShareKey }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const filename = `${bill.number}.pdf`;
  const shop = { name: profile.name, address: profile.address, phone: profile.owner_phone, upi_id: profile.upi_id, gst: profile.gst };

  // Build the PDF as soon as the bill opens, so "WhatsApp PDF" can share instantly (browsers only allow
  // share sheets and new windows right after a tap, not after a long wait).
  const pdfRef = useRef<Promise<Blob> | null>(null);
  const pdf = () => {
    if (!ref.current) return Promise.reject(new Error('Bill nahi mila'));
    if (!pdfRef.current) pdfRef.current = elementToPdf(ref.current);
    return pdfRef.current;
  };
  useEffect(() => {
    pdfRef.current = null;
    const t = window.setTimeout(() => {
      pdf().catch(() => {
        pdfRef.current = null;
      });
    }, 300);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bill.id, bill.cancelled]);

  const download = async () => {
    setBusy('pdf');
    try {
      downloadBlob(await pdf(), filename);
    } finally {
      setBusy(null);
    }
  };

  const sendWhatsApp = async () => {
    setInfo(null);
    // A link the customer can open, for logged-in shops (the bill must be on the server).
    let key = bill.share_key;
    if (mode === 'shop' && !key) {
      key = newStatementKey();
      onSetShareKey(bill.id, key);
    }
    const url = mode === 'shop' && key ? `${window.location.origin}/b/${makeStatementToken(profile.id, bill.id, key)}` : null;
    const text = buildBillMessage({
      shopName: profile.name,
      billNumber: bill.number,
      date: new Date(bill.date),
      totalPaise: bill.total_paise,
      paymentMode: bill.payment_mode,
      url,
      language: profile.reminder_settings.language,
    });
    const phoneOk = customer?.phone && customer.consent_given_at;
    const wa = (phoneOk && createWhatsAppUrl(customer!.phone, text)) || createWhatsAppShareUrl(text);

    if (!canShareFiles()) {
      // Desktop: open WhatsApp right away (still inside the tap), then download the PDF to attach.
      window.open(wa, '_blank', 'noopener');
      setBusy('wa');
      try {
        downloadBlob(await pdf(), filename);
        setInfo(
          url
            ? 'WhatsApp mein bill ka link bhar diya, aur PDF download ho gaya — chaho to chat mein attach karein.'
            : 'PDF download ho gaya. WhatsApp chat mein attach karke bhejein (demo mein bill link nahi banta).',
        );
      } finally {
        setBusy(null);
      }
      return;
    }
    // Phones: share sheet with the PDF attached -> choose WhatsApp and the customer.
    setBusy('wa');
    try {
      const shared = await sharePdf(await pdf(), filename, text);
      if (!shared) {
        window.open(wa, '_blank', 'noopener');
        setInfo('PDF share nahi ho paya, isliye WhatsApp mein bill ka message khola.');
      }
    } catch (e) {
      setInfo(e instanceof Error ? e.message : 'Share nahi ho paya');
    } finally {
      setBusy(null);
    }
  };

  const print = () => {
    const w = window.open('', '_blank');
    if (!w || !ref.current) return;
    w.document.write(`<!doctype html><title>${bill.number}</title><body style="margin:0">${ref.current.outerHTML}<script>window.onload=()=>window.print()<\/script></body>`);
    w.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
      <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl max-h-[94vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between p-3 border-b border-gray-100">
          <span className="font-extrabold text-sm text-[#0B3D2E]">
            {bill.number} • {formatPaise(bill.total_paise)}
          </span>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100" aria-label="Band karein">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-auto bg-gray-100 p-3 flex justify-center">
          <div className="shadow-md">
            <BillDocument ref={ref} shop={shop} bill={bill} />
          </div>
        </div>
        <div className="p-3 border-t border-gray-100 space-y-2">
          {info && <p className="text-[11px] font-bold text-emerald-800 bg-emerald-50 rounded-lg p-2">{info}</p>}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <button onClick={sendWhatsApp} disabled={Boolean(busy) || bill.cancelled} className="py-2.5 rounded-xl bg-[#25D366] text-[#0B3D2E] font-black flex items-center justify-center gap-1 disabled:opacity-50">
              <Send className="w-4 h-4" /> {busy === 'wa' ? 'Ban raha hai...' : 'WhatsApp PDF'}
            </button>
            <button onClick={download} disabled={Boolean(busy)} className="py-2.5 rounded-xl bg-gray-100 font-bold flex items-center justify-center gap-1">
              <Download className="w-4 h-4" /> {busy === 'pdf' ? '...' : 'PDF'}
            </button>
            <button onClick={print} className="py-2.5 rounded-xl bg-gray-100 font-bold flex items-center justify-center gap-1">
              <Printer className="w-4 h-4" /> Print
            </button>
            {!bill.cancelled && (
              <button onClick={onCancel} className="py-2.5 rounded-xl bg-rose-50 text-rose-700 font-bold flex items-center justify-center gap-1">
                <Ban className="w-4 h-4" /> Cancel bill
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
