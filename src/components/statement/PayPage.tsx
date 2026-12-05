/**
 * Pay page (/p/<token>): opened from a WhatsApp reminder. WhatsApp does not make upi:// links clickable,
 * so the message carries this https link, and this page offers the UPI button and a QR code.
 * Nothing is stored: the token itself holds the UPI id, shop name and amount.
 */
import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Store, AlertTriangle } from 'lucide-react';
import { createUpiUri, parsePayToken } from '../../lib/reminders';
import { formatPaise } from '../../lib/money';

export const PayPage: React.FC<{ token: string }> = ({ token }) => {
  const data = parsePayToken(token);
  const upi = data ? createUpiUri(data.pa, data.pn, data.am) : null;
  const [qr, setQr] = useState('');

  useEffect(() => {
    if (upi) QRCode.toDataURL(upi, { width: 240, margin: 1 }).then(setQr).catch(() => setQr(''));
  }, [upi]);

  return (
    <div className="min-h-screen bg-[#F2F8F5] flex items-center justify-center p-4 text-[#123D31]">
      <div className="w-full max-w-sm bg-white rounded-3xl shadow-xl border border-emerald-100 overflow-hidden text-center">
        <div className="bg-[#0B3D2E] text-white p-5">
          <div className="w-12 h-12 rounded-2xl bg-[#25D366] text-[#0B3D2E] mx-auto flex items-center justify-center mb-2">
            <Store className="w-6 h-6" />
          </div>
          <h1 className="font-extrabold text-lg">{data?.pn ?? 'Payment'}</h1>
        </div>
        {!data ? (
          <p className="m-5 p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm font-bold flex gap-2 text-left">
            <AlertTriangle className="w-5 h-5 shrink-0" /> Yeh payment link galat hai. Dukaan se naya link maangein.
          </p>
        ) : (
          <div className="p-5 space-y-4">
            <div>
              <p className="text-xs text-[#5F7A6E]">Chukane ki rashi</p>
              <p className="text-4xl font-black text-[#0B3D2E]">{formatPaise(data.am)}</p>
            </div>
            <a href={upi!} className="block w-full py-3.5 rounded-xl bg-[#25D366] text-[#0B3D2E] font-black">
              UPI app se pay karein
            </a>
            {qr && <img src={qr} alt="UPI QR" className="w-48 h-48 mx-auto" />}
            <p className="text-[11px] text-gray-500">
              Doosre phone se scan karein, ya UPI ID par bhejein: <span className="font-mono">{data.pa}</span>
            </p>
            <p className="text-[10px] text-gray-400">Payment ke baad dukaan khate mein jama likhegi. Yeh page payment ki pushti nahi karta.</p>
          </div>
        )}
      </div>
    </div>
  );
};
