/**
 * Language for the public pages a customer opens from a link or QR (join, statement, pay, bill).
 * The customer has no account, so the choice is kept in this browser. First visit: Hindi if the phone is
 * set to Hindi, otherwise Hinglish.
 */
import React, { useState } from 'react';
import { Languages } from 'lucide-react';
import type { Language } from '../../types';
import { PRELOGIN_LANG_KEY, rememberLang } from '../../lib/business';
import { pick } from '../../lib/i18n';

function initialLang(): Language {
  try {
    const v = localStorage.getItem(PRELOGIN_LANG_KEY);
    if (v === 'hindi' || v === 'english' || v === 'hinglish') return v;
  } catch {
    // ignore
  }
  if (typeof navigator !== 'undefined' && /^hi\b/i.test(navigator.language || '')) return 'hindi';
  return 'hinglish';
}

export function usePublicLang() {
  const [lang, setLangState] = useState<Language>(initialLang);
  const setLang = (l: Language) => {
    setLangState(l);
    rememberLang(l);
  };
  const L = (h: string, e: string, hi: string) => pick(lang, h, e, hi);
  /** Server errors arrive in Hinglish; show them in the chosen language when we know the sentence. */
  const serverMsg = (msg: string | null) => {
    if (!msg) return msg;
    const t = SERVER_MESSAGES[msg];
    return t ? pick(lang, msg, t[0], t[1]) : msg;
  };
  return { lang, setLang, L, serverMsg };
}

/** Hinglish server message -> [English, Hindi]. */
export const SERVER_MESSAGES: Record<string, [string, string]> = {
  'Yeh QR band hai ya galat hai. Dukaan se naya QR maangein.': ['This QR is off or not valid. Ask the shop for a new QR.', 'यह QR बंद है या ग़लत है। दुकान से नया QR माँगें।'],
  'Thodi der baad koshish karein': ['Please try again in a little while', 'थोड़ी देर बाद कोशिश करें'],
  'Thodi der baad dekhein': ['Please check again in a little while', 'थोड़ी देर बाद देखें'],
  'Code ki zaroorat nahi': ['No code needed', 'कोड की ज़रूरत नहीं'],
  'Sahi 10 ankon ka mobile number likhein': ['Enter a valid 10-digit mobile number', 'सही 10 अंकों का मोबाइल नंबर लिखें'],
  'Is number par bahut code bheje. 15 minute baad koshish karein.': ['Too many codes sent to this number. Try again in 15 minutes.', 'इस नंबर पर बहुत कोड भेजे। 15 मिनट बाद कोशिश करें।'],
  'Bahut baar bheja. Thodi der baad koshish karein.': ['Sent too many times. Please try again later.', 'बहुत बार भेजा। थोड़ी देर बाद कोशिश करें।'],
  'Apna naam likhein': ['Enter your name', 'अपना नाम लिखें'],
  'Sahi 10 ankon ka mobile number likhein (6, 7, 8 ya 9 se shuru)': ['Enter a valid 10-digit mobile number (starting with 6, 7, 8 or 9)', 'सही 10 अंकों का मोबाइल नंबर लिखें (6, 7, 8 या 9 से शुरू)'],
  'Email sahi nahi hai': ['Email is not valid', 'ईमेल सही नहीं है'],
  'Khata ke liye sehmati zaroori hai': ['Consent is required to open the account', 'खाते के लिए सहमति ज़रूरी है'],
  'Rashi sahi likhein': ['Enter a valid amount', 'राशि सही लिखें'],
  'WhatsApp par aaya 6 ankon ka code sahi likhein': ['Enter the correct 6-digit code from WhatsApp', 'व्हाट्सऐप पर आया 6 अंकों का कोड सही लिखें'],
  'Dukaan ke paas bahut requests hain. Dukaan par batayein.': ['The shop has too many pending requests. Please tell the shop.', 'दुकान के पास बहुत अनुरोध हैं। दुकान पर बताएँ।'],
  'Yeh link band hai ya galat hai. Dukaan se naya link maangein.': ['This link is off or not valid. Ask the shop for a new link.', 'यह लिंक बंद है या ग़लत है। दुकान से नया लिंक माँगें।'],
};

const LANGS: Array<{ id: Language; label: string }> = [
  { id: 'hinglish', label: 'Hinglish' },
  { id: 'hindi', label: 'हिंदी' },
  { id: 'english', label: 'English' },
];

/** Small switch for a dark (brand) header. */
export const PublicLangSwitch: React.FC<{ lang: Language; onChange: (l: Language) => void; className?: string; light?: boolean }> = ({
  lang,
  onChange,
  className = '',
  light = false,
}) => (
  <div
    className={`inline-flex items-center gap-0.5 rounded-xl p-0.5 ${light ? 'bg-white border border-line' : 'bg-white/10'} ${className}`}
    role="group"
    aria-label="Language / भाषा"
  >
    <Languages className={`w-3.5 h-3.5 mx-1 ${light ? 'text-muted' : 'text-white/80'}`} aria-hidden="true" />
    {LANGS.map((l) => (
      <button
        key={l.id}
        type="button"
        onClick={() => onChange(l.id)}
        aria-pressed={lang === l.id}
        className={`px-2 py-1 rounded-lg text-[11px] font-bold ${
          lang === l.id ? (light ? 'bg-brand-900 text-white' : 'bg-white text-brand-900') : light ? 'text-muted hover:bg-surface-2' : 'text-white/90 hover:bg-white/10'
        }`}
      >
        {l.label}
      </button>
    ))}
  </div>
);
