/**
 * Public page (/j/<token>) a customer reaches by scanning the shop's QR or tapping its NFC sticker.
 * They type their name and number, agree to the khata terms, and the khata is created in the shop's app
 * right away (the owner's phone gets a notification).
 *
 * Number check:
 *  - Always: a real Indian mobile (starts 6-9, 10 digits) and not an obvious fake (9999999999, 9876543210...).
 *  - When the shop's server has WhatsApp OTP set up: a 6-digit code goes to that number on WhatsApp and must be
 *    typed back. That proves the number exists and is on WhatsApp.
 *  - Otherwise, after submitting, the customer can send a one-tap WhatsApp message to the shop. It comes from
 *    their own WhatsApp, so the shop sees the real number.
 * Hinglish / Hindi / English, chosen with the switch in the header (remembered in this browser).
 */
import React, { useEffect, useState } from 'react';
import { Store, CheckCircle2, AlertTriangle, MessageCircle, ShieldCheck } from 'lucide-react';
import { pick } from '../../lib/i18n';
import type { Language } from '../../types';
import { PublicLangSwitch, usePublicLang } from '../common/PublicLang';

const FAKE = ['9876543210', '9123456789', '9012345678', '8765432109', '7654321098', '6789012345'];
export function phoneProblem(ten: string, lang: Language = 'hinglish'): string | null {
  const L = (h: string, e: string, hi: string) => pick(lang, h, e, hi);
  if (ten.length !== 10) return L('Poore 10 ank likhein', 'Enter all 10 digits', 'पूरे 10 अंक लिखें');
  if (!/^[6-9]/.test(ten)) return L('Mobile number 6, 7, 8 ya 9 se shuru hota hai', 'A mobile number starts with 6, 7, 8 or 9', 'मोबाइल नंबर 6, 7, 8 या 9 से शुरू होता है');
  if (new Set(ten).size <= 2 || /(\d)\1{6,}/.test(ten) || FAKE.includes(ten))
    return L('Yeh number sahi nahi lagta. Apna asli WhatsApp number likhein', 'This number does not look real. Please enter your own WhatsApp number', 'यह नंबर सही नहीं लगता। अपना असली व्हाट्सऐप नंबर लिखें');
  return null;
}

type Done = { already?: boolean; verified?: boolean; owner_phone?: string };

export const JoinPage: React.FC<{ token: string }> = ({ token }) => {
  const [shop, setShop] = useState<{ name: string; address: string } | null>(null);
  const [otpRequired, setOtpRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', phone: '', email: '', amount: '', note: '', consent: false, marketing: false });
  const [otp, setOtp] = useState<{ exp: number; sig: string; phone: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [touchedPhone, setTouchedPhone] = useState(false);
  const { lang, setLang, L, serverMsg } = usePublicLang();

  useEffect(() => {
    fetch(`/api/join/${encodeURIComponent(token)}`)
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || L('Link galat hai', 'This link is not valid', 'लिंक ग़लत है'));
        setShop(j.shop);
        setOtpRequired(Boolean(j.otp_required));
      })
      .catch((e) => setError(e instanceof Error ? e.message : L('Link galat hai', 'This link is not valid', 'लिंक ग़लत है')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const phoneErr = phoneProblem(form.phone, lang);
  const codeSentForThis = otp && otp.phone === form.phone;

  const post = async (url: string, body: unknown) => {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || L('Nahi bhej paye', 'Could not send', 'नहीं भेज पाए'));
    return j;
  };

  const sendCode = async () => {
    setError(null);
    if (phoneErr) return setError(phoneErr);
    setBusy(true);
    try {
      const j = await post(`/api/join/${encodeURIComponent(token)}/otp`, { phone: form.phone });
      setOtp({ exp: j.exp, sig: j.sig, phone: form.phone });
      setCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : L('Code nahi bhej paye', 'Could not send the code', 'कोड नहीं भेज पाए'));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setTouchedPhone(true);
    if (form.name.trim().length < 2) return setError(L('Apna naam likhein', 'Enter your name', 'अपना नाम लिखें'));
    if (phoneErr) return setError(phoneErr);
    if (!form.consent) return setError(L('Khata ke liye sehmati par tick karein', 'Please tick the consent box', 'खाते के लिए सहमति पर टिक करें'));
    if (otpRequired && !codeSentForThis) return sendCode();
    if (otpRequired && !/^\d{6}$/.test(code)) return setError(L('WhatsApp par aaya 6 ankon ka code likhein', 'Enter the 6-digit code sent on WhatsApp', 'व्हाट्सऐप पर आया 6 अंकों का कोड लिखें'));
    setBusy(true);
    try {
      const j = await post(`/api/join/${encodeURIComponent(token)}`, {
        ...form,
        amount: Number(form.amount) || 0,
        ...(otpRequired && otp ? { code, exp: otp.exp, sig: otp.sig } : {}),
      });
      setDone({ already: j.already, verified: j.verified, owner_phone: j.owner_phone });
    } catch (err) {
      setError(err instanceof Error ? err.message : L('Nahi bhej paye', 'Could not send', 'नहीं भेज पाए'));
    } finally {
      setBusy(false);
    }
  };

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const confirmText = shop
    ? L(
        `Namaste, maine ${shop.name} mein apna khata khola hai.\nNaam: ${form.name.trim()}\nNumber: ${form.phone}`,
        `Hello, I opened my account at ${shop.name}.\nName: ${form.name.trim()}\nNumber: ${form.phone}`,
        `नमस्ते, मैंने ${shop.name} में अपना खाता खोला है।\nनाम: ${form.name.trim()}\nनंबर: ${form.phone}`,
      ) + (Number(form.amount) > 0 ? `\n${L('Aaj ka udhaar', 'Credit today', 'आज का उधार')}: ₹${form.amount}` : '')
    : '';

  return (
    <div className="min-h-screen bg-[var(--ds-bg)] flex items-center justify-center p-4 text-[var(--ds-ink)]">
      <div className="w-full max-w-sm bg-white rounded-[28px] shadow-[0_20px_60px_-20px_rgba(6,78,59,0.35)] border border-[var(--ds-line)] overflow-hidden">
        <div className="ds-hero p-6 pt-4 text-center">
          <div className="flex justify-end mb-2">
            <PublicLangSwitch lang={lang} onChange={setLang} />
          </div>
          <div className="w-12 h-12 rounded-2xl bg-white/15 ring-1 ring-white/25 mx-auto flex items-center justify-center mb-3">
            <Store className="w-6 h-6" />
          </div>
          <h1 className="font-display font-extrabold text-xl">{shop?.name ?? 'Dukaan Saathi'}</h1>
          {shop?.address && <p className="text-xs text-emerald-100/80 mt-0.5">{shop.address}</p>}
          <p className="text-sm font-semibold text-emerald-200 mt-2">{L('Apna khata kholein', 'Open your account', 'अपना खाता खोलें')}</p>
        </div>

        {done ? (
          <div className="p-6 text-center space-y-4">
            <CheckCircle2 className="w-14 h-14 text-emerald-500 mx-auto" />
            <div>
              <p className="text-lg font-black">{done.already ? L('Aapka khata pehle se khula hai', 'Your account already exists', 'आपका खाता पहले से खुला है') : L('Khata khul gaya! 🙏', 'Account opened! 🙏', 'खाता खुल गया! 🙏')}</p>
              <p className="text-sm text-[var(--ds-muted)] mt-1">
                {L(`${shop?.name} ke paas aapka naam aur number pahunch gaya hai.`, `${shop?.name} now has your name and number.`, `${shop?.name} के पास आपका नाम और नंबर पहुँच गया है।`)}
                {Number(form.amount) > 0 && !done.already ? ` ${L(`₹${form.amount} udhaar likha gaya.`, `₹${form.amount} credit recorded.`, `₹${form.amount} उधार लिखा गया।`)}` : ''}
              </p>
            </div>
            {done.verified ? (
              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 rounded-full px-3 py-1">
                <ShieldCheck className="w-4 h-4" /> {L('WhatsApp number pakka ho gaya', 'WhatsApp number verified', 'व्हाट्सऐप नंबर पक्का हो गया')}
              </p>
            ) : done.owner_phone ? (
              <div className="space-y-2">
                <a
                  href={`https://wa.me/91${done.owner_phone}?text=${encodeURIComponent(confirmText)}`}
                  className="w-full py-3 rounded-xl bg-wa text-[#053B2A] font-black flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-5 h-5" /> {L('WhatsApp par dukaan ko confirm bhejein', 'Confirm to the shop on WhatsApp', 'व्हाट्सऐप पर दुकान को पुष्टि भेजें')}
                </a>
                <p className="text-[11px] text-gray-500">{L('Isse dukaan ko pakka pata chalega ki number aapka hai.', 'This confirms to the shop that the number is yours.', 'इससे दुकान को पक्का पता चलेगा कि नंबर आपका है।')}</p>
              </div>
            ) : null}
          </div>
        ) : !shop && error ? (
          <p className="m-5 p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm font-bold flex gap-2">
            <AlertTriangle className="w-5 h-5 shrink-0" /> {serverMsg(error)}
          </p>
        ) : !shop ? (
          <div className="p-6 space-y-3" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-12 rounded-xl ds-skeleton" />
            ))}
          </div>
        ) : (
          <form onSubmit={submit} className="p-5 space-y-3.5 text-sm" noValidate>
            <label className="block">
              <span className="text-xs font-bold">{L('Naam', 'Name', 'नाम')} *</span>
              <input required minLength={2} maxLength={60} value={form.name} onChange={set('name')} autoComplete="name" className="ds-input mt-1" placeholder="Ramesh Kumar" />
            </label>
            <label className="block">
              <span className="text-xs font-bold">{L('WhatsApp mobile number', 'WhatsApp mobile number', 'व्हाट्सऐप मोबाइल नंबर')} *</span>
              <div className={`mt-1 flex rounded-xl border overflow-hidden bg-white focus-within:ring-2 focus-within:ring-emerald-500/40 ${touchedPhone && phoneErr ? 'border-rose-400' : 'border-[var(--ds-line-strong)]'}`}>
                <span className="px-3 flex items-center bg-gray-50 text-gray-500 font-bold">+91</span>
                <input
                  required
                  inputMode="numeric"
                  maxLength={10}
                  value={form.phone}
                  onBlur={() => setTouchedPhone(true)}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value.replace(/\D/g, '').slice(-10) }))}
                  autoComplete="tel-national"
                  className="flex-1 p-3 outline-none min-w-0"
                  placeholder="98XXXXXXXX"
                  aria-invalid={touchedPhone && !!phoneErr}
                />
                {!phoneErr && <span className="px-3 flex items-center text-emerald-600" aria-label={L('sahi', 'valid', 'सही')}>✓</span>}
              </div>
              <span className="block min-h-[2rem] pt-0.5 text-[11px] leading-tight text-rose-600 font-semibold" aria-live="polite">
                {touchedPhone && phoneErr && form.phone ? phoneErr : ''}
              </span>
            </label>

            {otpRequired && codeSentForThis && (
              <label className="block p-3 rounded-xl bg-emerald-50 border border-line-strong">
                <span className="text-xs font-bold">{L('WhatsApp par aaya code', 'Code sent on WhatsApp', 'व्हाट्सऐप पर आया कोड')}</span>
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="ds-input mt-1 tracking-[0.5em] text-center text-lg font-black"
                  placeholder="••••••"
                />
                <button type="button" onClick={sendCode} disabled={busy} className="mt-1 text-[11px] font-bold text-emerald-800 underline">
                  {L('Code nahi aaya? Dobara bhejein', 'No code? Send again', 'कोड नहीं आया? दोबारा भेजें')}
                </button>
              </label>
            )}

            <label className="block">
              <span className="text-xs font-bold">{L('Email', 'Email', 'ईमेल')} <span className="font-normal text-gray-400">({L('zaroori nahi', 'optional', 'ज़रूरी नहीं')})</span></span>
              <input type="email" maxLength={120} value={form.email} onChange={set('email')} autoComplete="email" className="ds-input mt-1" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-xs font-bold">{L('Aaj ka udhaar', 'Credit today', 'आज का उधार')} ₹ <span className="font-normal text-gray-400">({L('zaroori nahi', 'optional', 'ज़रूरी नहीं')})</span></span>
                <input inputMode="decimal" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value.replace(/[^\d.]/g, '') }))} className="ds-input mt-1" placeholder="0" />
              </label>
              <label className="block">
                <span className="text-xs font-bold">{L('Pata / note', 'Address / note', 'पता / नोट')}</span>
                <input maxLength={120} value={form.note} onChange={set('note')} className="ds-input mt-1" placeholder={L('Flat 12 / Gali 3', 'Flat 12 / Lane 3', 'फ़्लैट 12 / गली 3')} />
              </label>
            </div>
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs">
              <input type="checkbox" checked={form.consent} onChange={set('consent')} className="mt-0.5 w-4 h-4 accent-emerald-700" />
              <span>
                {L(
                  `Main ${shop.name} ko mera naam aur number udhaar khata aur hisaab/reminder ke WhatsApp message ke liye rakhne ki anumati deta/deti hoon.`,
                  `I allow ${shop.name} to keep my name and number for my credit account and payment messages on WhatsApp.`,
                  `मैं ${shop.name} को मेरा नाम और नंबर उधार खाते और हिसाब/रिमाइंडर के व्हाट्सऐप संदेश के लिए रखने की अनुमति देता/देती हूँ।`,
                )}{' '}
                *
              </span>
            </label>
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-gray-50 border border-gray-200 text-xs">
              <input type="checkbox" checked={form.marketing} onChange={set('marketing')} className="mt-0.5 w-4 h-4 accent-emerald-700" />
              <span>
                {L(
                  'Offers aur naye stock ke message bhi bhejein (kabhi bhi STOP likh kar band).',
                  'Also send me offers and new-stock messages (reply STOP anytime).',
                  'ऑफ़र और नए स्टॉक के संदेश भी भेजें (कभी भी STOP लिखकर बंद)।',
                )}
              </span>
            </label>
            {error && (
              <p role="alert" className="text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 text-xs font-bold">
                {serverMsg(error)}
              </p>
            )}
            <button disabled={busy} className="ds-btn ds-btn-primary w-full py-3.5 text-base">
              {busy ? L('Ek second...', 'One moment...', 'एक सेकंड...') : otpRequired && !codeSentForThis ? L('WhatsApp par code bhejo', 'Send code on WhatsApp', 'व्हाट्सऐप पर कोड भेजो') : L('Khata kholo', 'Open account', 'खाता खोलो')}
            </button>
            <p className="text-[10px] text-gray-400 text-center">
              {L('Aapka number sirf is dukaan ke paas rahega.', 'Your number stays only with this shop.', 'आपका नंबर सिर्फ़ इस दुकान के पास रहेगा।')}{' '}
              <a href="/privacy" className="underline">
                {L('Privacy', 'Privacy', 'प्राइवेसी')}
              </a>
            </p>
          </form>
        )}
      </div>
    </div>
  );
};
