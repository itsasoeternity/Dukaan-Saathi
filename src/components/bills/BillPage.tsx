/** Public bill page (/b/<token>): the customer sees one bill and can download it as a PDF. */
import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Download } from 'lucide-react';
import type { Bill } from '../../types';
import { BillDocument, BillShop } from './BillDocument';
import { downloadBlob, elementToPdf } from '../../lib/pdf';
import { createUpiUri, isValidUpiId } from '../../lib/reminders';
import { formatPaise } from '../../lib/money';

export const BillPage: React.FC<{ token: string }> = ({ token }) => {
  const [data, setData] = useState<{ shop: BillShop; bill: Bill } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch(`/api/bill/${encodeURIComponent(token)}`)
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Bill khul nahi paya');
        return j;
      })
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : 'Bill khul nahi paya'));
  }, [token]);

  const upi = data && data.bill.payment_mode === 'udhaar' && data.shop.upi_id && isValidUpiId(data.shop.upi_id)
    ? createUpiUri(data.shop.upi_id, data.shop.name, data.bill.total_paise, `Bill ${data.bill.number}`)
    : null;

  return (
    <div className="min-h-screen bg-gray-100 flex flex-col items-center gap-3 p-3">
      {error && (
        <p className="max-w-md w-full p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm font-bold flex gap-2">
          <AlertTriangle className="w-5 h-5 shrink-0" /> {error}
        </p>
      )}
      {!data && !error && <p className="text-sm font-bold text-[#1F7A5C] py-10">Bill khul raha hai...</p>}
      {data && (
        <>
          <div className="w-full max-w-[560px] flex gap-2">
            <button
              onClick={async () => ref.current && downloadBlob(await elementToPdf(ref.current), `${data.bill.number}.pdf`)}
              className="flex-1 py-2.5 rounded-xl bg-[#0B3D2E] text-white font-bold text-sm flex items-center justify-center gap-1.5"
            >
              <Download className="w-4 h-4" /> PDF download
            </button>
            {upi && (
              <a href={upi} className="flex-1 py-2.5 rounded-xl bg-[#25D366] text-[#0B3D2E] font-black text-sm text-center">
                UPI se {formatPaise(data.bill.total_paise)} chukayein
              </a>
            )}
          </div>
          <div className="overflow-x-auto max-w-full shadow-md">
            <BillDocument ref={ref} shop={data.shop} bill={data.bill} />
          </div>
        </>
      )}
    </div>
  );
};
