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
import { PublicLangSwitch, usePublicLang } from '../common/PublicLang';

export const PayPage: React.FC<{ token: string }> = ({ token }) => {
  const data = parsePayToken(token);
  const upi = data ? createUpiUri(data.pa, data.pn, data.am) : null;
  const [qr, setQr] = useState('');
  const { lang, setLang, L } = usePublicLang();

  useEffect(() => {
    if (upi) QRCode.toDataURL(upi, { width: 240, margin: 1 }).then(setQr).catch(() => setQr(''));
  }, [upi]);

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-4 text-ink">
      <div className="w-full max-w-sm bg-white rounded-3xl shadow-xl border border-line overflow-hidden text-center">
        <div className="bg-brand-900 text-white p-5 pt-3">
          <div className="flex justify-end mb-2">
            <PublicLangSwitch lang={lang} onChange={setLang} />
          </div>
          <div className="w-12 h-12 rounded-2xl bg-wa text-brand-900 mx-auto flex items-center justify-center mb-2">
            <Store className="w-6 h-6" />
          </div>
          <h1 className="font-extrabold text-lg">{data?.pn ?? L('Payment', 'Payment', 'पेमेंट')}</h1>
        </div>
        {!data ? (
          <p className="m-5 p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm font-bold flex gap-2 text-left">
            <AlertTriangle className="w-5 h-5 shrink-0" /> {L('Yeh payment link galat hai. Dukaan se naya link maangein.', 'This payment link is not valid. Ask the shop for a new one.', 'यह पेमेंट लिंक ग़लत है। दुकान से नया लिंक माँगें।')}
          </p>
        ) : (
          <div className="p-5 space-y-4">
            <div>
              <p className="text-xs text-muted">{L('Chukane ki rashi', 'Amount to pay', 'चुकाने की राशि')}</p>
              <p className="text-4xl font-black text-brand-900">{formatPaise(data.am)}</p>
            </div>
            <a href={upi!} className="block w-full py-3.5 rounded-xl bg-wa text-brand-900 font-black">
              {L('UPI app se pay karein', 'Pay with a UPI app', 'UPI ऐप से पे करें')}
            </a>
            {qr && <img src={qr} alt="UPI QR" className="w-48 h-48 mx-auto" />}
            <p className="text-[11px] text-gray-500">
              {L('Doosre phone se scan karein, ya UPI ID par bhejein', 'Scan from another phone, or pay to UPI ID', 'दूसरे फ़ोन से स्कैन करें, या UPI ID पर भेजें')}: <span className="font-mono">{data.pa}</span>
            </p>
            <p className="text-[10px] text-gray-400">{L('Payment ke baad dukaan khate mein jama likhegi. Yeh page payment ki pushti nahi karta.', 'After you pay, the shop records it in your account. This page does not confirm payments.', 'पेमेंट के बाद दुकान खाते में जमा लिखेगी। यह पेज पेमेंट की पुष्टि नहीं करता।')}</p>
          </div>
        )}
      </div>
    </div>
  );
};
