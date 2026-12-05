/** Settings → Bill aur GST: shop address, GST scheme, GSTIN and bill numbering. */
import React, { useState } from 'react';
import { ReceiptText } from 'lucide-react';
import type { GstScheme, ShopProfile } from '../../types';
import { isValidGstin, STATES } from '../../lib/gst';

export const GstSettingsCard: React.FC<{ profile: ShopProfile; onUpdateProfile: (p: ShopProfile) => void }> = ({ profile, onUpdateProfile }) => {
  const [scheme, setScheme] = useState<GstScheme>(profile.gst?.scheme ?? 'none');
  const [gstin, setGstin] = useState(profile.gst?.gstin ?? '');
  const [include, setInclude] = useState(profile.gst?.prices_include_gst ?? true);
  const [address, setAddress] = useState(profile.address ?? '');
  const [prefix, setPrefix] = useState(profile.bill_prefix ?? 'B');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const g = gstin.trim().toUpperCase();
    if (scheme !== 'none' && !isValidGstin(g)) {
      setMsg({ ok: false, text: 'GSTIN sahi nahi lag raha (15 characters, jaise 07ABCDE1234F1Z5).' });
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
    setMsg({ ok: true, text: 'Save ho gaya' });
  };

  const input = 'w-full p-2.5 rounded-xl border border-emerald-200 text-xs';
  return (
    <form onSubmit={save} className="bg-white p-5 rounded-3xl shadow-xs border border-emerald-100 space-y-3 text-xs">
      <h3 className="text-sm font-extrabold text-[#0B3D2E] flex items-center gap-2">
        <ReceiptText className="w-4 h-4 text-[#1F7A5C]" /> Bill aur GST
      </h3>
      <label className="block font-bold text-gray-700">
        Dukaan ka pata (bill par chhapega)
        <input value={address} onChange={(e) => setAddress(e.target.value)} className={`${input} mt-1`} placeholder="Shop no., market, shehar" />
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block font-bold text-gray-700">
          GST
          <select value={scheme} onChange={(e) => setScheme(e.target.value as GstScheme)} className={`${input} bg-white mt-1`}>
            <option value="none">GST nahi hai (simple bill)</option>
            <option value="regular">GST registered (Tax Invoice)</option>
            <option value="composition">Composition scheme (Bill of Supply)</option>
          </select>
        </label>
        {scheme !== 'none' && (
          <label className="block font-bold text-gray-700">
            GSTIN
            <input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} className={`${input} mt-1 font-mono`} maxLength={15} placeholder="07ABCDE1234F1Z5" />
            {gstin.length >= 2 && STATES[gstin.slice(0, 2)] && <span className="text-[10px] text-[#5F7A6E] font-normal">Rajya: {STATES[gstin.slice(0, 2)]}</span>}
          </label>
        )}
      </div>
      {scheme === 'regular' && (
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={include} onChange={(e) => setInclude(e.target.checked)} className="mt-0.5" />
          <span>
            <b>Rate mein GST shaamil hai</b> (MRP jaisa). Hata dein to GST rate ke upar joda jayega.
          </span>
        </label>
      )}
      <label className="block font-bold text-gray-700 sm:w-1/2">
        Bill number ki shuruaat
        <input value={prefix} onChange={(e) => setPrefix(e.target.value)} className={`${input} mt-1`} />
        <span className="text-[10px] text-[#5F7A6E] font-normal">
          Agla bill: {(prefix || 'B').toUpperCase()}-{String(profile.next_bill_no ?? 1).padStart(4, '0')}
        </span>
      </label>
      <p className="text-[10px] text-gray-500">
        Har item ka GST rate aur HSN Stock → Catalog mein set karein. Sirf rajya ke andar ki bikri (CGST + SGST) support hai. Rates aur
        format apne CA se confirm kar lein.
      </p>
      {msg && <p className={`font-bold ${msg.ok ? 'text-emerald-700' : 'text-rose-600'}`}>{msg.text}</p>}
      <button type="submit" className="px-4 py-2.5 rounded-xl bg-[#0B3D2E] text-white font-bold">Save</button>
    </form>
  );
};
