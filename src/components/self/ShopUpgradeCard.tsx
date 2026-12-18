/** Personal-only accounts: "Dukaan bhi chalate hain?" — turn the account into a shop account (shop + personal). */
import React, { useState } from 'react';
import { Store } from 'lucide-react';
import { account } from '../../services/account';
import { useL } from '../../lib/i18n';

export const ShopUpgradeCard: React.FC<{ className?: string }> = ({ className = '' }) => {
  const L = useL();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    const name = prompt(L('Dukaan / business ka naam?', 'Shop / business name?', 'दुकान / बिज़नेस का नाम?'))?.trim();
    if (!name) return;
    setBusy(true);
    try {
      await account.setKind('shop', name);
      try {
        localStorage.setItem('dukaan_saathi_space', 'business');
      } catch {
        // ignore
      }
      window.location.reload();
    } catch (e) {
      alert(e instanceof Error ? e.message : L('Abhi nahi ho paya', 'Could not do it now', 'अभी नहीं हो पाया'));
      setBusy(false);
    }
  };
  return (
    <div className={`p-3.5 rounded-2xl border border-line bg-white text-xs ${className}`}>
      <p className="font-extrabold text-ink flex items-center gap-1.5">
        <Store className="w-4 h-4 text-brand" /> {L('Dukaan bhi chalate hain?', 'Run a shop too?', 'दुकान भी चलाते हैं?')}
      </p>
      <p className="text-muted mt-0.5">
        {L('Khata, bill, stock aur udhaar reminder bhi isi account mein — Dukaan wala plan.', 'Get khata, bills, stock and udhaar reminders in this account — the shop plan.', 'खाता, बिल, स्टॉक और उधार रिमाइंडर भी इसी अकाउंट में।')}
      </p>
      <button onClick={go} disabled={busy} className="mt-2 w-full py-2 rounded-xl bg-brand-900 text-white font-bold disabled:opacity-50">
        {busy ? '...' : L('Dukaan jodein', 'Add my shop', 'दुकान जोड़ें')}
      </button>
    </div>
  );
};
