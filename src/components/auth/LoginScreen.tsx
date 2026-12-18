import React, { useState } from 'react';
import { Store, LogIn, UserPlus, ShieldCheck, AlertTriangle, ArrowLeft, ArrowRight, Check, Languages, UserRound } from 'lucide-react';
import { account, Me } from '../../services/account';
import { BUSINESS_TYPES, BusinessType, businessInfo, PRELOGIN_LANG_KEY, preloginLang, SIGNUP_BUSINESS_KEY } from '../../lib/business';
import { pick } from '../../lib/i18n';
import { createWhatsAppUrl } from '../../lib/reminders';
import type { Language } from '../../types';
import type { LocalShopData } from '../../lib/storage';

interface LoginScreenProps {
  variant: 'shop' | 'admin';
  signupAllowed: boolean;
  /** Set when the API could not be reached (e.g. static-only hosting). */
  apiError?: string | null;
  /** The login answer can carry the khata already, saving a second request. */
  onLoggedIn: (me: Me, pre?: { data: LocalShopData | null }) => unknown;
}

const LANGS: Array<{ id: Language; label: string }> = [
  { id: 'hinglish', label: 'Hinglish' },
  { id: 'hindi', label: 'हिंदी' },
  { id: 'english', label: 'English' },
];

const langIndex = (l: Language) => (l === 'english' ? 1 : l === 'hindi' ? 2 : 0);

export const LoginScreen: React.FC<LoginScreenProps> = ({ variant, signupAllowed, apiError, onLoggedIn }) => {
  const [lang, setLang] = useState<Language>(preloginLang);
  const L = (h: string, e: string, hi: string) => pick(lang, h, e, hi);
  const chooseLang = (l: Language) => {
    setLang(l);
    try {
      localStorage.setItem(PRELOGIN_LANG_KEY, l);
    } catch {
      // ignore
    }
  };

  /** login | signup: what for (shop / personal) -> business type (shop only) -> details */
  const [mode, setMode] = useState<'login' | 'kind' | 'type' | 'signup'>('login');
  const [kind, setKind] = useState<'shop' | 'personal'>('shop');
  const [business, setBusiness] = useState<BusinessType | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'signup') {
        try {
          localStorage.setItem(SIGNUP_BUSINESS_KEY, business ?? 'kirana');
          // A personal account opens straight in the personal space.
          if (kind === 'personal') localStorage.setItem('dukaan_saathi_space', 'self');
        } catch {
          // ignore
        }
      }
      const me = mode === 'login' ? await account.login(email, password) : await account.signup({ email, password, shopName: kind === 'personal' ? '' : shopName, ownerName, kind });
      const withData = me as Me & { data?: LocalShopData | null };
      // Keep "Logging in..." on the button until the app is ready to show.
      await onLoggedIn(me, withData.data !== undefined ? { data: withData.data } : undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : L('Login nahi ho paya', 'Could not log in', 'लॉगिन नहीं हो पाया'));
    } finally {
      setBusy(false);
    }
  };

  const go = (m: typeof mode) => {
    setMode(m);
    setError(null);
  };

  const input = 'ds-input';
  const info = business ? businessInfo(business) : null;
  const i = langIndex(lang);

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-4">
      <div className={`bg-white w-full rounded-3xl shadow-xl overflow-hidden border border-line transition-[max-width] ${mode === 'type' ? 'max-w-2xl' : mode === 'kind' ? 'max-w-lg' : 'max-w-sm'}`}>
        <div className="relative ds-hero p-6 pt-14 sm:pt-12 text-center">
          {/* Language switch: works before login */}
          <div className="absolute top-3 right-3 flex items-center gap-0.5 bg-white/10 rounded-xl p-0.5" role="group" aria-label="Language / भाषा">
            <Languages className="w-3.5 h-3.5 mx-1 text-emerald-100" aria-hidden="true" />
            {LANGS.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => chooseLang(l.id)}
                aria-pressed={lang === l.id}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold ${lang === l.id ? 'bg-white text-brand-900' : 'text-emerald-50 hover:bg-white/10'}`}
              >
                {l.label}
              </button>
            ))}
          </div>
          <div className="w-14 h-14 rounded-2xl bg-wa text-brand-900 mx-auto flex items-center justify-center mb-3 mt-4">
            {variant === 'admin' ? <ShieldCheck className="w-7 h-7" /> : <Store className="w-7 h-7" />}
          </div>
          <h1 className="text-2xl font-black tracking-tight">{variant === 'admin' ? 'Dukaan Saathi Admin' : 'Dukaan Saathi'}</h1>
          <p className="text-xs text-emerald-200 mt-1">
            {variant === 'admin'
              ? L('Vendors aur platform manage karein', 'Manage vendors and the platform', 'वेंडर और प्लेटफ़ॉर्म संभालें')
              : L(
                  'Har chhote business ka saathi: khata, bill, stock aur reminder',
                  'For every small business: ledger, bills, stock and reminders',
                  'हर छोटे बिज़नेस का साथी: खाता, बिल, स्टॉक और रिमाइंडर',
                )}
          </p>
        </div>

        {mode === 'kind' ? (
          <div className="p-5 sm:p-6">
            <h2 className="text-lg font-extrabold text-ink">{L('Aap app kis liye use karenge?', 'What will you use the app for?', 'आप ऐप किस लिए इस्तेमाल करेंगे?')}</h2>
            <p className="text-sm text-muted mb-4">{L('Dono mein 2 din free trial hai.', 'Both come with a 2-day free trial.', 'दोनों में 2 दिन फ़्री ट्रायल है।')}</p>
            <div className="grid sm:grid-cols-2 gap-3" role="radiogroup" aria-label={L('Account ka prakar', 'Account type', 'अकाउंट का प्रकार')}>
              {([
                ['shop', <Store key="s" className="w-6 h-6" />, L('Dukaan / business', 'Shop / business', 'दुकान / बिज़नेस'), L('Khata, bill, stock, reminder + apna personal hisaab bhi', 'Khata, bills, stock, reminders + your personal money too', 'खाता, बिल, स्टॉक, रिमाइंडर + अपना हिसाब भी'), 'bg-brand-50 text-brand'],
                ['personal', <UserRound key="p" className="w-6 h-6" />, L('Sirf apna hisaab', 'Just my own money', 'सिर्फ़ अपना हिसाब'), L('Roz ka budget, UPI kharcha, bills, bachat — ghar ke liye', 'Daily budget, UPI spending, bills, savings — for home', 'रोज़ का बजट, UPI ख़र्चा, बिल, बचत'), 'bg-indigo-50 text-indigo-600'],
              ] as const).map(([id, icon, title, text, tone]) => {
                const active = kind === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setKind(id)}
                    className={`relative text-left p-4 rounded-2xl border transition-colors ${active ? 'border-brand bg-brand-50/60 ring-2 ring-brand/30' : 'border-line hover:border-line-strong hover:bg-surface-2'}`}
                  >
                    {active && <Check className="absolute top-3 right-3 w-4 h-4 text-brand" />}
                    <span className={`w-11 h-11 rounded-2xl grid place-items-center ${tone}`}>{icon}</span>
                    <span className="block mt-3 font-extrabold text-ink">{title}</span>
                    <span className="block text-xs text-muted mt-0.5 leading-snug">{text}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-3 mt-5">
              <button type="button" onClick={() => go('login')} className="ds-btn ds-btn-ghost text-sm">
                <ArrowLeft className="w-4 h-4" /> {L('Login', 'Log in', 'लॉगिन')}
              </button>
              <button type="button" onClick={() => go(kind === 'shop' ? 'type' : 'signup')} className="ds-btn ds-btn-primary text-sm">
                {L('Aage badhein', 'Continue', 'आगे बढ़ें')} <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : mode === 'type' ? (
          <div className="p-5 sm:p-6">
            <p className="ds-eyebrow mb-1">{L('Step 2 / 3', 'Step 2 of 3', 'चरण 2 / 3')}</p>
            <h2 className="text-lg font-extrabold text-ink">{L('Aapka business kya hai?', 'What kind of business do you run?', 'आपका बिज़नेस क्या है?')}</h2>
            <p className="text-sm text-muted mb-4">
              {L(
                'Isi hisaab se shuruaati item list aur AI ki salah set hogi. Baad mein Settings se badal sakte hain.',
                'We set up your starter item list and AI tips for it. You can change it later in Settings.',
                'इसी हिसाब से शुरुआती आइटम सूची और AI की सलाह सेट होगी। बाद में सेटिंग्स से बदल सकते हैं।',
              )}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5" role="radiogroup" aria-label={L('Business type', 'Business type', 'बिज़नेस का प्रकार')}>
              {BUSINESS_TYPES.map((b) => {
                const active = business === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setBusiness(b.id)}
                    className={`relative text-left p-3 rounded-2xl border transition-colors ${active ? 'border-brand bg-brand-50 ring-2 ring-brand/30' : 'border-line hover:border-line-strong hover:bg-surface-2'}`}
                  >
                    {active && <Check className="absolute top-2.5 right-2.5 w-4 h-4 text-brand" />}
                    <span className="text-2xl leading-none" aria-hidden="true">{b.emoji}</span>
                    <span className="block mt-2 text-[13px] font-bold text-ink leading-snug pr-4">{b.label[i]}</span>
                    <span className="block text-[11px] text-muted leading-snug mt-0.5">{b.hint[i]}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-3 mt-5">
              <button type="button" onClick={() => go('kind')} className="ds-btn ds-btn-ghost text-sm">
                <ArrowLeft className="w-4 h-4" /> {L('Wapas', 'Back', 'वापस')}
              </button>
              <button type="button" disabled={!business} onClick={() => go('signup')} className="ds-btn ds-btn-primary text-sm disabled:opacity-40">
                {L('Aage badhein', 'Continue', 'आगे बढ़ें')} <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="p-6 space-y-3">
            {apiError && (
              <p className="text-xs font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3 flex gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" /> {apiError}
              </p>
            )}
            {mode === 'signup' && kind === 'personal' && (
              <>
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-indigo-50 border border-indigo-100">
                  <span className="text-xs font-bold text-indigo-900 flex items-center gap-2">
                    <UserRound className="w-4 h-4" /> {L('Sirf apna hisaab', 'Just my own money', 'सिर्फ़ अपना हिसाब')}
                  </span>
                  <button type="button" onClick={() => go('kind')} className="text-xs font-bold text-brand hover:underline shrink-0">
                    {L('Badlein', 'Change', 'बदलें')}
                  </button>
                </div>
                <input
                  className={input}
                  required
                  aria-label={L('Aapka naam', 'Your name', 'आपका नाम')}
                  placeholder={L('Aapka naam', 'Your name', 'आपका नाम')}
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                />
              </>
            )}
            {mode === 'signup' && kind === 'shop' && info && (
              <>
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-brand-50 border border-brand-100">
                  <span className="text-xs font-bold text-brand-900 flex items-center gap-2 min-w-0">
                    <span className="text-lg leading-none" aria-hidden="true">{info.emoji}</span>
                    <span className="truncate">{info.label[i]}</span>
                  </span>
                  <button type="button" onClick={() => go('type')} className="text-xs font-bold text-brand hover:underline shrink-0">
                    {L('Badlein', 'Change', 'बदलें')}
                  </button>
                </div>
                <input
                  className={input}
                  required
                  aria-label={L('Business ka naam', 'Business name', 'बिज़नेस का नाम')}
                  placeholder={L('Dukaan / business ka naam', 'Shop / business name', 'दुकान / बिज़नेस का नाम')}
                  title={`${L('jaise', 'e.g.', 'जैसे')} ${info.example}`}
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                />
                <input
                  className={input}
                  aria-label={L('Owner ka naam', 'Owner name', 'मालिक का नाम')}
                  placeholder={L('Aapka naam', 'Your name', 'आपका नाम')}
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                />
              </>
            )}
            <input className={input} type="email" required autoComplete="email" aria-label="Email" placeholder={L('Email', 'Email', 'ईमेल')} value={email} onChange={(e) => setEmail(e.target.value)} />
            <input
              className={input}
              type="password"
              required
              minLength={mode === 'signup' ? 8 : undefined}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              aria-label={L('Password', 'Password', 'पासवर्ड')}
              placeholder={mode === 'signup' ? L('Password (kam se kam 8 akshar)', 'Password (at least 8 characters)', 'पासवर्ड (कम से कम 8 अक्षर)') : L('Password', 'Password', 'पासवर्ड')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {error && (
              <p role="alert" className="text-xs font-bold text-rose-600">
                {error}
              </p>
            )}
            <button type="submit" disabled={busy} className="ds-btn ds-btn-primary w-full py-3 text-sm disabled:opacity-50">
              {mode === 'login' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
              {busy
                ? mode === 'login'
                  ? L('Login ho raha hai...', 'Logging in...', 'लॉगिन हो रहा है...')
                  : L('Account ban raha hai...', 'Creating account...', 'अकाउंट बन रहा है...')
                : mode === 'login' ? L('Login', 'Log in', 'लॉगिन') : L('Account banayein', 'Create account', 'अकाउंट बनाएँ')}
            </button>

            {variant === 'shop' && mode === 'login' && <ForgotPassword email={email} L={L} />}

            {variant === 'shop' && signupAllowed && (
              <button type="button" onClick={() => go(mode === 'login' ? 'kind' : 'login')} className="w-full text-xs font-bold text-brand hover:underline py-1">
                {mode === 'login'
                  ? L('Naya account banayein', 'Create a new account', 'नया अकाउंट बनाएँ')
                  : L('Pehle se account hai? Login karein', 'Already have an account? Log in', 'पहले से अकाउंट है? लॉगिन करें')}
              </button>
            )}

            <p className="text-[11px] text-center text-muted">
              {L('Aage badhne par aap hamari', 'By continuing you agree to our', 'आगे बढ़ने पर आप हमारी')}{' '}
              <a href="/terms" className="underline">
                {L('Terms', 'Terms', 'शर्तों')}
              </a>{' '}
              {L('aur', 'and', 'और')}{' '}
              <a href="/privacy" className="underline">
                {L('Privacy Policy', 'Privacy Policy', 'प्राइवेसी पॉलिसी')}
              </a>
              {L(' se sehmat hain.', '.', ' से सहमत हैं।')}
            </p>
            {variant === 'admin' && (
              <a href="/" className="block text-center text-xs font-bold text-brand hover:underline">
                ← {L('Dukaan app par jaayein', 'Go to the shop app', 'दुकान ऐप पर जाएँ')}
              </a>
            )}
          </form>
        )}
      </div>
    </div>
  );
};

/** Password reset goes through support: the admin sets a new password (Admin → vendor → password). */
const ForgotPassword: React.FC<{ email: string; L: (h: string, e: string, hi: string) => string }> = ({ email, L }) => {
  const [msg, setMsg] = useState<string | null>(null);
  const open = async () => {
    let wa = '';
    try {
      wa = (await account.support()).whatsapp;
    } catch {
      // offline: show the note below
    }
    const text = L(
      `Namaste, mera Dukaan Saathi ka password bhool gaya hoon. Mera login email: ${email.trim() || '...'}`,
      `Hi, I forgot my Dukaan Saathi password. My login email: ${email.trim() || '...'}`,
      `नमस्ते, मैं दुकान साथी का पासवर्ड भूल गया हूँ। मेरा लॉगिन ईमेल: ${email.trim() || '...'}`,
    );
    const url = wa ? createWhatsAppUrl(wa, text) : null;
    if (url) window.open(url, '_blank', 'noopener');
    else setMsg(L('Support se baat karein — wo naya password bana denge.', 'Contact support — they will set a new password.', 'सपोर्ट से बात करें — वे नया पासवर्ड बना देंगे।'));
  };
  return (
    <div className="text-center">
      <button type="button" onClick={open} className="text-xs font-bold text-muted hover:text-brand hover:underline py-1">
        {L('Password bhool gaye?', 'Forgot password?', 'पासवर्ड भूल गए?')}
      </button>
      {msg && <p className="text-[11px] text-muted">{msg}</p>}
    </div>
  );
};
