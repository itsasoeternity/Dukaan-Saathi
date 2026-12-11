/** Settings: "Jaldi chukao, inaam pao" — reward customers who pay their udhaar back quickly. */
import React from 'react';
import { Gift } from 'lucide-react';
import type { ShopProfile } from '../../types';
import { DEFAULT_REWARDS } from '../../lib/rewards';
import { useL } from '../../lib/i18n';

export const RewardsCard: React.FC<{ profile: ShopProfile; onUpdateProfile: (p: ShopProfile) => void }> = ({ profile, onUpdateProfile }) => {
  const L = useL();
  const r = profile.rewards ?? DEFAULT_REWARDS;
  const set = (patch: Partial<typeof r>) => onUpdateProfile({ ...profile, rewards: { ...r, ...patch } });
  return (
    <section className="ds-card p-5 space-y-3">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
          <Gift className="w-5 h-5" />
        </span>
        <div className="flex-1">
          <h3 className="text-sm font-extrabold text-brand-900">{L('Jaldi chukao, inaam pao', 'Pay early, get rewarded', 'जल्दी चुकाओ, इनाम पाओ')}</h3>
          <p className="text-xs text-muted">
            {L(
              'Jo grahak udhaar jaldi chukate hain unhe chhota inaam milta hai, jo agli baar baaki mein kat jaata hai. Reminder mein bhi yeh likha jayega — paisa jaldi aata hai.',
              'Customers who repay quickly earn a small reward, used against their next udhaar. Reminders mention it too — money comes in faster.',
              'जो ग्राहक उधार जल्दी चुकाते हैं उन्हें छोटा इनाम मिलता है, जो अगली बार बाकी में कट जाता है। रिमाइंडर में भी यह लिखा जाएगा — पैसा जल्दी आता है।',
            )}
          </p>
        </div>
        <input type="checkbox" className="w-5 h-5 accent-emerald-600 mt-1" checked={r.on} onChange={(e) => set({ on: e.target.checked })} aria-label={L('Inaam chalu', 'Rewards on', 'इनाम चालू')} />
      </div>
      {r.on && (
        <div className="grid grid-cols-2 gap-3 text-xs">
          <label className="space-y-1">
            <span className="font-bold text-gray-700 block">{L('Inaam kitna', 'Reward', 'इनाम कितना')}</span>
            <select value={r.pct} onChange={(e) => set({ pct: Number(e.target.value) })} className="w-full p-2 rounded-xl border border-line-strong">
              {[1, 2, 3, 5].map((n) => (
                <option key={n} value={n}>{n}%</option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="font-bold text-gray-700 block">{L('Kitne din mein chukaayein', 'Pay within', 'कितने दिन में चुकाएँ')}</span>
            <select value={r.days} onChange={(e) => set({ days: Number(e.target.value) })} className="w-full p-2 rounded-xl border border-line-strong">
              {[3, 7, 15, 30].map((n) => (
                <option key={n} value={n}>{L(`${n} din`, `${n} days`, `${n} दिन`)}</option>
              ))}
            </select>
          </label>
          <p className="col-span-2 text-[11px] text-muted">
            {L(`Misaal: ₹1,000 ka udhaar ${r.days} din mein chukaya → ₹${(1000 * r.pct) / 100} inaam.`, `Example: ₹1,000 repaid within ${r.days} days → ₹${(1000 * r.pct) / 100} reward.`, `उदाहरण: ₹1,000 का उधार ${r.days} दिन में चुकाया → ₹${(1000 * r.pct) / 100} इनाम।`)}
          </p>
        </div>
      )}
    </section>
  );
};
