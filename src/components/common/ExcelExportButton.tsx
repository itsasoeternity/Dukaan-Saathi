import React, { useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import type { Bill, Customer, ShopProfile, Transaction } from '../../types';
import { downloadBlob } from '../../lib/pdf';

interface Props {
  profile: ShopProfile;
  customers: Customer[];
  transactions: Transaction[];
  bills: Bill[];
  className?: string;
}

/** Download the khata as an Excel report (Summary, Mahine-war, Grahak, Entries, Bills, Kharcha). */
export const ExcelExportButton: React.FC<Props> = ({ profile, customers, transactions, bills, className }) => {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    const hasSelf = transactions.some((t) => t.book === 'self');
    const includeSelf = hasSelf ? confirm('Apna (Self) kharcha bhi Excel mein shaamil karein?\n\nOK = haan, Cancel = sirf dukaan ka data') : false;
    setBusy(true);
    try {
      const { buildKhataWorkbook } = await import('../../lib/excel');
      const blob = await buildKhataWorkbook({ profile, customers, transactions, bills, includeSelf });
      const date = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, `${profile.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'khata'}-${date}.xlsx`);
    } catch {
      alert('Excel file nahi ban payi. Dobara koshish karein.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      onClick={run}
      disabled={busy}
      className={
        className ??
        'flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-emerald-50 text-[#0B3D2E] text-xs font-bold border border-emerald-200 disabled:opacity-50'
      }
    >
      <FileSpreadsheet className="w-4 h-4 text-[#1F7A5C]" />
      <span>{busy ? 'Ban rahi hai...' : 'Excel report'}</span>
    </button>
  );
};
