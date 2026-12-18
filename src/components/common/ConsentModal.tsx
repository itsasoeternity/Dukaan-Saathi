import React, { useState } from 'react';
import { ShieldCheck, Store, ArrowRight, CheckSquare, Square } from 'lucide-react';
import { Language, ShopProfile } from '../../types';
import { isValidUpiId } from '../../lib/reminders';
import { pick } from '../../lib/i18n';
import { businessInfo } from '../../lib/business';

interface ConsentModalProps {
  isOpen: boolean;
  profile: ShopProfile;
  onComplete: (profile: ShopProfile) => void;
  /** Personal-only account: no shop name or UPI ID to ask for. */
  personal?: boolean;
}

export const ConsentModal: React.FC<ConsentModalProps> = ({ isOpen, profile, onComplete, personal = false }) => {
  const [shopName, setShopName] = useState(profile.name);
  const [ownerName, setOwnerName] = useState(profile.owner);
  const [upiId, setUpiId] = useState(profile.upi_id);
  const [language, setLanguage] = useState<Language>(profile.language);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [consentError, setConsentError] = useState(false);
  const [upiError, setUpiError] = useState(false);
  const L = (h: string, e: string, hi: string) => pick(language, h, e, hi);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!consentAccepted) {
      setConsentError(true);
      return;
    }
    if (!personal && upiId.trim() && !isValidUpiId(upiId)) {
      setUpiError(true);
      return;
    }
    onComplete({
      ...profile,
      name: personal ? ownerName.trim() || shopName.trim() : shopName.trim() || L('Hamari Dukaan', 'My Business', 'हमारी दुकान'),
      owner: ownerName.trim(),
      upi_id: personal ? profile.upi_id : upiId.trim(),
      language,
      reminder_settings: { ...profile.reminder_settings, language },
      consent_accepted: true,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-y-auto max-h-[calc(100dvh-2rem)] border border-line flex flex-col">
        {/* Header */}
        <div className="ds-hero px-6 py-5 text-center shrink-0">
          <h2 className="text-xl font-black tracking-tight flex items-center justify-center gap-2">
            <Store className="w-5 h-5 text-wa" /> Dukaan Saathi
          </h2>
          <p className="text-[11px] text-wa font-bold mt-0.5 tracking-wider uppercase">{L('Bolo. Photo kheencho. Paisa wapas pao.', 'Speak. Snap. Get paid.', 'बोलो। फ़ोटो खींचो। पैसा वापस पाओ।')}</p>
        </div>

        {/* Content Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-3">
          {!personal && (
          <div>
            <label className="block text-xs font-bold text-ink mb-1">
              {L('Business ka naam', 'Business name', 'बिज़नेस का नाम')}
            </label>
            <input
              type="text"
              required
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder={`${L('jaise', 'e.g.', 'जैसे')} ${businessInfo(profile.business_type).example}`}
              className="w-full px-3.5 py-2.5 rounded-xl border border-line-strong focus:outline-none focus:ring-2 focus:ring-wa text-sm"
            />
          </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-ink mb-1">
                {personal ? L('Aapka naam', 'Your name', 'आपका नाम') : L('Owner ka naam', 'Owner name', 'मालिक का नाम')}
              </label>
              <input
                type="text"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder={L('jaise Ramesh Gupta', 'e.g. Ramesh Gupta', 'जैसे रमेश गुप्ता')}
                className="w-full px-3.5 py-2.5 rounded-xl border border-line-strong focus:outline-none focus:ring-2 focus:ring-wa text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-ink mb-1">
                {L('Bhasha', 'Language', 'भाषा')}
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as Language)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-line-strong focus:outline-none focus:ring-2 focus:ring-wa text-sm bg-white"
              >
                <option value="hinglish">Hinglish</option>
                <option value="hindi">हिंदी (Hindi)</option>
                <option value="english">English</option>
              </select>
            </div>
          </div>

          {!personal && (
          <div>
            <label className="block text-xs font-bold text-ink mb-1">
              {L('UPI ID (zaroori nahi)', 'UPI ID (optional)', 'UPI ID (ज़रूरी नहीं)')}
            </label>
            <input
              type="text"
              value={upiId}
              onChange={(e) => {
                setUpiId(e.target.value);
                setUpiError(false);
              }}
              placeholder={L('jaise 9811234567@okaxis', 'e.g. 9811234567@okaxis', 'जैसे 9811234567@okaxis')}
              className="w-full px-3.5 py-2.5 rounded-xl border border-line-strong focus:outline-none focus:ring-2 focus:ring-wa text-sm font-mono"
            />
            <p className={`text-[11px] mt-1 ${upiError ? 'text-rose-600 font-bold' : 'text-muted'}`}>
              {upiError
                ? L('UPI ID aisi dikhni chahiye: naam@bank', 'UPI ID should look like: name@bank', 'UPI ID ऐसी दिखनी चाहिए: naam@bank')
                : L('Reminder mein grahak ko UPI se pay karne ka link jayega. Baad mein Settings mein bhi daal sakte hain.', 'Customers get a UPI pay link in reminders. You can also add it later in Settings.', 'ग्राहक के व्हाट्सऐप रिमाइंडर में यह UPI लिंक जुड़ जाएगा।')}
            </p>
          </div>
          )}

          {/* DPDP Privacy Consent Checkbox */}
          <div className="p-3.5 rounded-2xl bg-brand-50/60 border border-line-strong space-y-2">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-5 h-5 text-brand shrink-0 mt-0.5" />
              <div className="text-xs text-ink">
                <p className="font-bold mb-0.5">{L('Data ka upyog', 'How data is used', 'डेटा का उपयोग')}</p>
                <p className="text-muted leading-relaxed">
                  {personal ? L(
                    'Aapka hisaab sirf aapko dikhta hai. Bank SMS isi phone par padhe jaate hain, kahin bheje nahi jaate.',
                    'Your money records are visible only to you. Bank SMS are read on this phone and never sent anywhere.',
                    'आपका हिसाब सिर्फ़ आपको दिखता है। बैंक SMS इसी फ़ोन पर पढ़े जाते हैं।',
                  ) : L(
                    'Grahak ka data sirf udhaar ke hisaab aur payment reminder ke liye. Phone number sirf grahak ki sehmati se.',
                    'Customer data is used only for credit records and payment reminders. Phone numbers only with the customer’s consent.',
                    'ग्राहक का डेटा सिर्फ़ उधार के हिसाब और पेमेंट रिमाइंडर के लिए। फ़ोन नंबर सिर्फ़ ग्राहक की सहमति से।',
                  )}
                </p>
                <details className="mt-1 text-muted">
                  <summary className="cursor-pointer font-bold text-brand">{L('Poori jaankari', 'Full details', 'पूरी जानकारी')}</summary>
                  <ul className="leading-relaxed list-disc pl-4 space-y-0.5 mt-1">
                    <li>{L('Login karne par khata server par save hota hai aur sirf aapko dikhta hai. Admin ko sirf totals dikhte hain.', 'When logged in, your ledger is saved on the server and only you can see it. The admin sees totals only.', 'लॉगिन करने पर खाता सर्वर पर सेव होता है और सिर्फ़ आपको दिखता है। एडमिन को सिर्फ़ कुल रकम दिखती है।')}</li>
                    <li>{L('Voice/photo samajhne ke liye awaaz, photo aur grahakon ke naam AI (Google Gemini) ko jaate hain — phone number nahi.', 'To understand voice and photos, audio, photos and customer names go to AI (Google Gemini) — never phone numbers.', 'आवाज़/फ़ोटो समझने के लिए आवाज़, फ़ोटो और ग्राहकों के नाम AI (Google Gemini) को जाते हैं — फ़ोन नंबर नहीं।')}</li>
                    <li>{L('Kisi bhi grahak ka data export ya delete kar sakte hain (Khata → grahak).', 'You can export or delete any customer’s data (Khata → customer).', 'किसी भी ग्राहक का डेटा एक्सपोर्ट या डिलीट कर सकते हैं (खाता → ग्राहक)।')}</li>
                  </ul>
                </details>
              </div>
            </div>

            <label
              onClick={() => {
                setConsentAccepted(!consentAccepted);
                setConsentError(false);
              }}
              className="flex items-center gap-2 cursor-pointer pt-1"
            >
              {consentAccepted ? (
                <CheckSquare className="w-5 h-5 text-wa fill-brand-900" />
              ) : (
                <Square className={`w-5 h-5 ${consentError ? 'text-rose-500' : 'text-emerald-700'}`} />
              )}
              <span className="text-xs font-bold text-ink">
                {L('Main samajh gaya/gayi aur sehmat hoon', 'I understand and agree', 'मैं समझ गया/गई और सहमत हूँ')}
              </span>
            </label>
            {consentError && (
              <p className="text-[11px] font-bold text-rose-600">
                {L('Aage badhne ke liye kripya checkbox tick karein.', 'Please tick the box to continue.', 'आगे बढ़ने के लिए कृपया बॉक्स पर टिक करें।')}
              </p>
            )}
          </div>

          <div className="pt-1">
            <button
              type="submit"
              className="w-full py-3.5 px-4 rounded-xl bg-brand-900 hover:bg-brand-800 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md"
            >
              <span>{L('Shuru karein', 'Get started', 'शुरू करें')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
