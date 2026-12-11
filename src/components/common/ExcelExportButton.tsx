import React, { useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import type { Bill, Customer, ShopProfile, Transaction } from '../../types';
import { downloadBlob } from '../../lib/pdf';
import { useL } from '../../lib/i18n';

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
  const L = useL();
  const run = async () => {
    const hasSelf = transactions.some((t) => t.book === 'self');
    const includeSelf = hasSelf ? confirm(L('Apna (Self) kharcha bhi Excel mein shaamil karein?\n\nOK = haan, Cancel = sirf dukaan ka data', 'Include your personal spending in the Excel too?\n\nOK = yes, Cancel = shop data only', 'अपना (निजी) ख़र्च भी Excel में शामिल करें?\n\nOK = हाँ, Cancel = सिर्फ़ दुकान का डेटा')) : false;
    setBusy(true);
    try {
      const { buildKhataWorkbook } = await import('../../lib/excel');
      const blob = await buildKhataWorkbook({ profile, customers, transactions, bills, includeSelf });
      const date = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, `${profile.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'khata'}-${date}.xlsx`);
    } catch {
      alert(L('Excel file nahi ban payi. Dobara koshish karein.', 'Could not create the Excel file. Please try again.', 'Excel फ़ाइल नहीं बन पाई। दोबारा कोशिश करें।'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      onClick={run}
      aria-label={L('Excel report', 'Excel report', 'Excel रिपोर्ट')}
      title={L('Excel report', 'Excel report', 'Excel रिपोर्ट')}
      disabled={busy}
      className={
        className ??
        'ds-btn ds-btn-secondary'
      }
    >
      <FileSpreadsheet className="w-4 h-4 text-brand" />
      <span className={className ? '' : 'hidden sm:inline'}>{busy ? L('Ban rahi hai...', 'Preparing...', 'बन रही है...') : L('Excel report', 'Excel report', 'Excel रिपोर्ट')}</span>
    </button>
  );
};
