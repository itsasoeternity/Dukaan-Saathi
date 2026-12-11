/**
 * "Apna anubhav bataiye": a real quote from the shop owner, used publicly only with their consent.
 * They can change or delete it any time. No customer details go into it.
 */
import React, { useEffect, useState } from 'react';
import { MessageSquareQuote, Trash2 } from 'lucide-react';
import { useL } from '../../lib/i18n';
import { formatPaise } from '../../lib/money';
import { testimonialApi, Testimonial } from '../../services/account';

export const TestimonialCard: React.FC<{
  mode: 'shop' | 'demo';
  shopName: string;
  ownerName: string;
  /** "Saathi ne is mahine ₹X wapas dilaya", offered as an optional number to include. */
  recoveredPaise: number;
}> = ({ mode, shopName, ownerName, recoveredPaise }) => {
  const L = useL();
  const [saved, setSaved] = useState<Testimonial | null>(null);
  const [consentText, setConsentText] = useState('');
  const [open, setOpen] = useState(false);
  const [quote, setQuote] = useState('');
  const [name, setName] = useState(ownerName ? `${ownerName}, ${shopName}` : shopName);
  const [city, setCity] = useState('');
  const [beforeAfter, setBeforeAfter] = useState('');
  const [withNumber, setWithNumber] = useState(recoveredPaise > 0);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (mode !== 'shop') return;
    testimonialApi
      .get()
      .then((r) => {
        setSaved(r.testimonial);
        setConsentText(r.consent_text);
        if (r.testimonial) {
          setQuote(r.testimonial.quote);
          setName(r.testimonial.display_name);
          setCity(r.testimonial.city);
          setBeforeAfter(r.testimonial.before_after);
          setWithNumber(r.testimonial.recovered_paise !== null);
        }
      })
      .catch(() => undefined);
  }, [mode]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consent) return setMsg({ ok: false, text: L('Pehle ijaazat wala box tick kijiye.', 'Tick the permission box first.', 'पहले इजाज़त वाला बॉक्स टिक कीजिए।') });
    setBusy(true);
    setMsg(null);
    try {
      const r = await testimonialApi.save({ quote, display_name: name, city, before_after: beforeAfter, recovered_paise: withNumber && recoveredPaise > 0 ? recoveredPaise : null, consent: true });
      setSaved(r.testimonial);
      setOpen(false);
      setConsent(false);
      setMsg({ ok: true, text: L('Shukriya! Aapka anubhav save ho gaya.', 'Thank you! Your feedback is saved.', 'शुक्रिया! आपका अनुभव सेव हो गया।') });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : L('Save nahi hua', 'Could not save', 'सेव नहीं हुआ') });
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async () => {
    if (!window.confirm(L('Apna anubhav hata dein? Phir yeh kahin nahi dikhega.', 'Remove your feedback? It will not be shown anywhere.', 'अपना अनुभव हटा दें? फिर यह कहीं नहीं दिखेगा।'))) return;
    setBusy(true);
    try {
      await testimonialApi.withdraw();
      setSaved(null);
      setMsg({ ok: true, text: L('Hata diya.', 'Removed.', 'हटा दिया।') });
    } catch {
      setMsg({ ok: false, text: L('Hata nahi paaye, dobara koshish kijiye.', 'Could not remove, try again.', 'हटा नहीं पाए, दोबारा कोशिश कीजिए।') });
    } finally {
      setBusy(false);
    }
  };

  const inputCls = 'mt-1 w-full px-3 py-2 rounded-xl border border-line-strong text-sm font-medium bg-white';

  return (
    <section className="ds-card p-4 sm:p-5" id="anubhav">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
          <MessageSquareQuote className="w-5 h-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-extrabold text-ink">{L('Apna anubhav bataiye', 'Share your experience', 'अपना अनुभव बताइए')}</h3>
          <p className="text-xs text-muted mt-0.5">
            {L(
              'Do line mein bataiye Dukaan Saathi se kya fark pada. Aapki ijaazat ke bina yeh kahin nahi dikhega, aur aap ise kabhi bhi hata sakte hain.',
              'Tell us in two lines what changed with Dukaan Saathi. It is never shown without your permission, and you can remove it any time.',
              'दो लाइन में बताइए दुकान साथी से क्या फ़र्क पड़ा। आपकी इजाज़त के बिना यह कहीं नहीं दिखेगा, और आप इसे कभी भी हटा सकते हैं।',
            )}
          </p>
        </div>
      </div>

      {mode === 'demo' ? (
        <p className="text-xs text-muted mt-3">{L('Demo mein yeh band hai.', 'Not available in the demo.', 'डेमो में यह बंद है।')}</p>
      ) : saved && !open ? (
        <div className="mt-3 rounded-xl bg-surface-2 border border-line p-3 text-xs space-y-1">
          <p className="italic text-ink">“{saved.quote}”</p>
          <p className="font-bold text-muted">
            — {saved.display_name}
            {saved.city ? `, ${saved.city}` : ''}
            {saved.recovered_paise ? ` • ${L('Saathi ne dilaya', 'Recovered by Saathi', 'साथी ने दिलाया')} ${formatPaise(saved.recovered_paise)}` : ''}
          </p>
          {saved.before_after && <p className="text-muted">{saved.before_after}</p>}
          <div className="flex gap-2 pt-1">
            <button onClick={() => setOpen(true)} className="px-3 py-1.5 rounded-lg border border-line-strong bg-white font-bold">
              {L('Badlein', 'Edit', 'बदलें')}
            </button>
            <button onClick={withdraw} disabled={busy} className="px-3 py-1.5 rounded-lg border border-rose-200 bg-white text-rose-700 font-bold flex items-center gap-1">
              <Trash2 className="w-3.5 h-3.5" /> {L('Ijaazat wapas lein / hatayein', 'Withdraw / remove', 'इजाज़त वापस लें / हटाएँ')}
            </button>
          </div>
        </div>
      ) : !open ? (
        <button onClick={() => setOpen(true)} className="mt-3 px-4 py-2 rounded-xl bg-brand-900 text-white text-xs font-black">
          {L('Anubhav likhein', 'Write feedback', 'अनुभव लिखें')}
        </button>
      ) : (
        <form onSubmit={save} className="mt-3 space-y-2 text-xs">
          <label className="block font-bold">
            {L('Aapka anubhav', 'Your experience', 'आपका अनुभव')}
            <textarea
              value={quote}
              onChange={(e) => setQuote(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder={L('Jaise: Reminder bhejne se 15 din mein ₹6,000 wapas aaye jo mahino se atke the.', 'E.g. Reminders brought back ₹6,000 in 15 days that was stuck for months.', 'जैसे: रिमाइंडर भेजने से 15 दिन में ₹6,000 वापस आए जो महीनों से अटके थे।')}
              className={inputCls}
            />
          </label>
          <label className="block font-bold">
            {L('Pehle aur ab (optional)', 'Before and after (optional)', 'पहले और अब (वैकल्पिक)')}
            <input
              value={beforeAfter}
              onChange={(e) => setBeforeAfter(e.target.value)}
              maxLength={200}
              placeholder={L('Pehle ₹20,000 udhaar atka rehta tha, ab ₹8,000', 'Before ₹20,000 stuck in credit, now ₹8,000', 'पहले ₹20,000 उधार अटका रहता था, अब ₹8,000')}
              className={inputCls}
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="block font-bold">
              {L('Kis naam se dikhe', 'Name to show', 'किस नाम से दिखे')}
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={inputCls} />
            </label>
            <label className="block font-bold">
              {L('Shehar / ilaaka', 'City / area', 'शहर / इलाका')}
              <input value={city} onChange={(e) => setCity(e.target.value)} maxLength={60} placeholder="Laxmi Nagar, Delhi" className={inputCls} />
            </label>
          </div>
          {recoveredPaise > 0 && (
            <label className="flex items-start gap-2 font-medium">
              <input type="checkbox" checked={withNumber} onChange={(e) => setWithNumber(e.target.checked)} className="mt-0.5" />
              <span>
                {L(`Yeh number bhi jodein: "Saathi ne is mahine ${formatPaise(recoveredPaise)} wapas dilaya"`, `Also add: "Saathi recovered ${formatPaise(recoveredPaise)} this month"`, `यह नंबर भी जोड़ें: "साथी ने इस महीने ${formatPaise(recoveredPaise)} वापस दिलाया"`)}
              </span>
            </label>
          )}
          <label className="flex items-start gap-2 font-bold text-ink rounded-xl bg-emerald-50 border border-emerald-200 p-2.5">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
            <span>{consentText || L('Main ijaazat deta/deti hoon ki Dukaan Saathi mera yeh anubhav, naam aur shehar dikha sakta hai. Main ise kabhi bhi hata sakta/sakti hoon.', 'I allow Dukaan Saathi to show this feedback with my name and city. I can remove it any time.', 'मैं इजाज़त देता/देती हूँ कि दुकान साथी मेरा यह अनुभव, नाम और शहर दिखा सकता है। मैं इसे कभी भी हटा सकता/सकती हूँ।')}</span>
          </label>
          <div className="flex gap-2">
            <button type="submit" disabled={busy || !consent} className="px-4 py-2 rounded-xl bg-brand-900 text-white font-black disabled:opacity-50">
              {busy ? L('Save ho raha hai...', 'Saving...', 'सेव हो रहा है...') : L('Save karein', 'Save', 'सेव करें')}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 rounded-xl border border-line-strong bg-white font-bold">
              {L('Rehne dein', 'Cancel', 'रहने दें')}
            </button>
          </div>
        </form>
      )}
      {msg && <p className={`text-xs font-bold mt-2 ${msg.ok ? 'text-emerald-700' : 'text-rose-600'}`}>{msg.text}</p>}
    </section>
  );
};
