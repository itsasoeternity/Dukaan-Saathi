/** Settings → Bill aur GST: shop address, GST scheme, GSTIN and bill numbering. */
import React, { useState } from 'react';
import { ReceiptText } from 'lucide-react';
import type { GstScheme, ShopProfile } from '../../types';
import { isValidGstin, STATES } from '../../lib/gst';
import { useL } from '../../lib/i18n';

export const GstSettingsCard: React.FC<{ profile: ShopProfile; onUpdateProfile: (p: ShopProfile) => void }> = ({ profile, onUpdateProfile }) => {
  const [scheme, setScheme] = useState<GstScheme>(profile.gst?.scheme ?? 'none');
  const [gstin, setGstin] = useState(profile.gst?.gstin ?? '');
  const [include, setInclude] = useState(profile.gst?.prices_include_gst ?? true);
  const [address, setAddress] = useState(profile.address ?? '');
  const [prefix, setPrefix] = useState(profile.bill_prefix ?? 'B');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const L = useL();

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const g = gstin.trim().toUpperCase();
    if (scheme !== 'none' && !isValidGstin(g)) {
      setMsg({ ok: false, text: L('GSTIN sahi nahi lag raha (15 akshar, jaise 07ABCDE1234F1Z5).', 'GSTIN does not look right (15 characters, e.g. 07ABCDE1234F1Z5).', 'GSTIN सही नहीं लग रहा (15 अक्षर, जैसे 07ABCDE1234F1Z5)।') });
      return;
    }
    const code = g.slice(0, 2);
    onUpdateProfile({
      ...profile,
      address: address.trim(),
      bill_prefix: prefix.trim().replace(/[^A-Za-z0-9/-]/g, '').slice(0, 8) || 'B',
      next_bill_no: profile.next_bill_no ?? 1,
      gst: {
        scheme,
        gstin: scheme === 'none' ? '' : g,
        state_code: scheme === 'none' ? '' : code,
        state_name: scheme === 'none' ? '' : STATES[code] ?? '',
        prices_include_gst: include,
      },
    });
    setMsg({ ok: true, text: L('Save ho gaya', 'Saved', 'सेव हो गया') });
  };

  const input = 'w-full p-2.5 rounded-xl border border-line-strong text-xs';
  return (
    <form onSubmit={save} className="ds-card p-5 space-y-3 text-xs">
      <h3 className="text-sm font-extrabold text-brand-900 flex items-center gap-2">
        <ReceiptText className="w-4 h-4 text-brand" /> {L('Bill aur GST', 'Bills and GST', 'बिल और GST')}
      </h3>
      <label className="block font-bold text-gray-700">
        {L('Business ka pata (bill par chhapega)', 'Business address (printed on bills)', 'बिज़नेस का पता (बिल पर छपेगा)')}
        <input value={address} onChange={(e) => setAddress(e.target.value)} className={`${input} mt-1`} placeholder={L('Shop no., market, shehar', 'Shop no., market, city', 'दुकान नं., बाज़ार, शहर')} />
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block font-bold text-gray-700">
          GST
          <select value={scheme} onChange={(e) => setScheme(e.target.value as GstScheme)} className={`${input} bg-white mt-1`}>
            <option value="none">{L('GST nahi hai (simple bill)', 'No GST (simple bill)', 'GST नहीं है (सादा बिल)')}</option>
            <option value="regular">{L('GST registered (Tax Invoice)', 'GST registered (Tax Invoice)', 'GST पंजीकृत (टैक्स इनवॉइस)')}</option>
            <option value="composition">{L('Composition scheme (Bill of Supply)', 'Composition scheme (Bill of Supply)', 'कंपोज़िशन स्कीम (बिल ऑफ़ सप्लाई)')}</option>
          </select>
        </label>
        {scheme !== 'none' && (
          <label className="block font-bold text-gray-700">
            GSTIN
            <input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} className={`${input} mt-1 font-mono`} maxLength={15} placeholder="07ABCDE1234F1Z5" />
            {gstin.length >= 2 && STATES[gstin.slice(0, 2)] && <span className="text-[10px] text-muted font-normal">{L('Rajya', 'State', 'राज्य')}: {STATES[gstin.slice(0, 2)]}</span>}
          </label>
        )}
      </div>
      {scheme === 'regular' && (
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={include} onChange={(e) => setInclude(e.target.checked)} className="mt-0.5" />
          <span>
            <b>{L('Rate mein GST shaamil hai', 'Prices include GST', 'रेट में GST शामिल है')}</b>{' '}
            {L('(MRP jaisa). Hata dein to GST rate ke upar joda jayega.', '(MRP style). Untick to add GST on top of the price.', '(MRP जैसा)। हटा दें तो GST रेट के ऊपर जोड़ा जाएगा।')}
          </span>
        </label>
      )}
      <label className="block font-bold text-gray-700 sm:w-1/2">
        {L('Bill number ki shuruaat', 'Bill number prefix', 'बिल नंबर की शुरुआत')}
        <input value={prefix} onChange={(e) => setPrefix(e.target.value)} className={`${input} mt-1`} />
        <span className="text-[10px] text-muted font-normal">
          {L('Agla bill', 'Next bill', 'अगला बिल')}: {(prefix || 'B').toUpperCase()}-{String(profile.next_bill_no ?? 1).padStart(4, '0')}
        </span>
      </label>
      <p className="text-[10px] text-gray-500">
        {L(
          'Har item ka GST rate aur HSN Stock → Catalog mein set karein. Sirf rajya ke andar ki bikri (CGST + SGST) support hai. Rates aur format apne CA se confirm kar lein.',
          'Set each item’s GST rate and HSN in Stock → Catalog. Only sales within your state (CGST + SGST) are supported. Confirm rates and format with your CA.',
          'हर आइटम का GST रेट और HSN स्टॉक → कैटलॉग में सेट करें। सिर्फ़ राज्य के अंदर की बिक्री (CGST + SGST) सपोर्ट है। रेट और फ़ॉर्मैट अपने CA से पक्का कर लें।',
        )}
      </p>
      {msg && <p className={`font-bold ${msg.ok ? 'text-emerald-700' : 'text-rose-600'}`}>{msg.text}</p>}
      <button type="submit" className="px-4 py-2.5 rounded-xl bg-brand-900 text-white font-bold">{L('Save karein', 'Save', 'सेव करें')}</button>
    </form>
  );
};
