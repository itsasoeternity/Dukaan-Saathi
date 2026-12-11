import React, { useState } from 'react';
import {
  Store,
  User,
  CreditCard,
  Globe,
  Bell,
  Download,
  Upload,
  RotateCcw,
  Trash2,
  Shield,
  Info,
  Check,
  Smartphone,
  ExternalLink,
  Briefcase,
} from 'lucide-react';
import { PageHeader } from '../ui';
import { useL } from '../../lib/i18n';
import { BUSINESS_TYPES, businessInfo } from '../../lib/business';
import { Settings as SettingsIcon } from 'lucide-react';
import { Language, ReminderTone, ShopProfile } from '../../types';
import { isValidUpiId } from '../../lib/reminders';
import { account } from '../../services/account';
import { GstSettingsCard } from './GstSettingsCard';

interface SettingsScreenProps {
  profile: ShopProfile;
  onUpdateProfile: (p: ShopProfile) => void;
  onResetToDemo: () => void;
  onClearAllData: () => void;
  excelSlot?: React.ReactNode;
  onExportData: () => object;
  onImportData: (data: unknown) => boolean;
  mode: 'shop' | 'demo';
  accountEmail?: string;
  onLogout: () => void;
  /** Extra cards shown first (WhatsApp Saathi). */
  topSlot?: React.ReactNode;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  profile,
  onUpdateProfile,
  onResetToDemo,
  onClearAllData,
  excelSlot,
  onExportData,
  onImportData,
  mode,
  accountEmail,
  onLogout,
  topSlot,
}) => {
  const L = useL();
  const li = profile.language === 'english' ? 1 : profile.language === 'hindi' ? 2 : 0;
  const [pwCurrent, setPwCurrent] = useState('');
  const [pwNext, setPwNext] = useState('');
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await account.changePassword(pwCurrent, pwNext);
      setPwMsg({ ok: true, text: L('Password badal gaya', 'Password changed', 'पासवर्ड बदल गया') });
      setPwCurrent('');
      setPwNext('');
    } catch (err) {
      setPwMsg({ ok: false, text: err instanceof Error ? err.message : L('Password nahi badla', 'Password not changed', 'पासवर्ड नहीं बदला') });
    }
  };

  const [shopName, setShopName] = useState(profile.name);
  const [ownerName, setOwnerName] = useState(profile.owner);
  const [upiId, setUpiId] = useState(profile.upi_id);
  const [phone, setPhone] = useState(profile.owner_phone);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [upiError, setUpiError] = useState(false);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidUpiId(upiId)) {
      setUpiError(true);
      return;
    }
    setUpiError(false);
    onUpdateProfile({
      ...profile,
      name: shopName.trim() || L('Hamari Dukaan', 'My Business', 'हमारी दुकान'),
      owner: ownerName.trim(),
      upi_id: upiId.trim(),
      owner_phone: phone.replace(/\D/g, '').slice(-10),
    });
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  const handleExportJson = () => {
    const data = onExportData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', `Dukaan_Saathi_Backup_${new Date().toISOString().split('T')[0]}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        if (onImportData(json)) {
          alert(L('Backup se data aa gaya!', 'Data imported!', 'बैकअप से डेटा आ गया!'));
        } else {
          alert(L('Data nahi aaya: file sahi format mein nahi hai.', 'Could not import: the file format is not valid.', 'डेटा नहीं आया: फ़ाइल सही फ़ॉर्मैट में नहीं है।'));
        }
      } catch (err) {
        alert(L('Yeh JSON file sahi nahi hai.', 'Invalid JSON file.', 'यह JSON फ़ाइल सही नहीं है।'));
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6 max-w-4xl ">
      <PageHeader
        icon={SettingsIcon}
        title={L('Settings', 'Settings', 'सेटिंग्स')}
        subtitle={L('Profile, business type, UPI, GST, backup aur account', 'Profile, business type, UPI, GST, backup and account', 'प्रोफ़ाइल, बिज़नेस का प्रकार, UPI, GST, बैकअप और अकाउंट')}
      />

      {topSlot}

      {/* Shop Profile Form */}
      <form onSubmit={handleSaveProfile} className="ds-card p-5 space-y-4">
        <h3 className="text-sm font-extrabold text-brand-900 flex items-center gap-2">
          <Store className="w-4 h-4 text-brand" />
          <span>{L('Business aur owner ki jaankari', 'Business & owner profile', 'बिज़नेस और मालिक की जानकारी')}</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-bold text-gray-700 block mb-1">{L('Business ka naam', 'Business name', 'बिज़नेस का नाम')}</label>
            <input
              type="text"
              required
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              className="w-full p-2.5 rounded-xl border border-line-strong text-xs font-bold text-ink"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-gray-700 block mb-1">{L('Owner ka naam', 'Owner name', 'मालिक का नाम')}</label>
            <input
              type="text"
              required
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="w-full p-2.5 rounded-xl border border-line-strong text-xs font-bold text-ink"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-gray-700 block mb-1">{L('UPI ID (payment link aur QR ke liye)', 'UPI ID (for payment links & QR)', 'UPI ID (पेमेंट लिंक और QR के लिए)')}</label>
            <input
              type="text"
              required
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              className="w-full p-2.5 rounded-xl border border-line-strong text-xs font-mono text-brand-900"
            />
            {upiError && <p className="text-[11px] text-rose-600 font-bold mt-1">{L('UPI ID aisi dikhni chahiye: naam@bank', 'UPI ID should look like: name@bank', 'UPI ID ऐसी दिखनी चाहिए: naam@bank')}</p>}
          </div>

          <div>
            <label className="text-xs font-bold text-gray-700 block mb-1">{L('Phone / WhatsApp number', 'Phone / WhatsApp number', 'फ़ोन / व्हाट्सऐप नंबर')}</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full p-2.5 rounded-xl border border-line-strong text-xs text-ink"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          {savedSuccess ? (
            <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
              <Check className="w-4 h-4" />
              <span>{L('Settings save ho gayi!', 'Settings saved!', 'सेटिंग्स सेव हो गईं!')}</span>
            </span>
          ) : <span />}

          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-xs font-bold shadow-xs active:scale-95 transition-all"
          >
            {L('Save karein', 'Save changes', 'सेव करें')}
          </button>
        </div>
      </form>

      {/* Business type: decides starter items, words on screen and AI hints */}
      <div className="ds-card p-5 space-y-3">
        <h3 className="text-sm font-extrabold text-brand-900 flex items-center gap-2">
          <Briefcase className="w-4 h-4 text-brand" />
          <span>{L('Business ka prakar', 'Business type', 'बिज़नेस का प्रकार')}</span>
        </h3>
        <p className="text-xs text-muted">
          {L(
            'AI aur screen ke shabd isi hisaab se badalte hain. Aapka khata, grahak aur items waise hi rahenge.',
            'AI hints and on-screen words follow this. Your ledger, customers and items stay as they are.',
            'AI और स्क्रीन के शब्द इसी हिसाब से बदलते हैं। आपका खाता, ग्राहक और आइटम वैसे ही रहेंगे।',
          )}
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2" role="radiogroup" aria-label={L('Business ka prakar', 'Business type', 'बिज़नेस का प्रकार')}>
          {BUSINESS_TYPES.map((b) => {
            const active = businessInfo(profile.business_type).id === b.id;
            return (
              <button
                key={b.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onUpdateProfile({ ...profile, business_type: b.id })}
                className={`flex items-center gap-2 text-left p-2.5 rounded-xl border text-xs font-bold transition-colors ${active ? 'border-brand bg-brand-50 text-brand-900 ring-2 ring-brand/30' : 'border-line text-ink hover:bg-surface-2'}`}
              >
                <span className="text-lg leading-none" aria-hidden="true">{b.emoji}</span>
                <span className="leading-snug">{b.label[li]}</span>
              </button>
            );
          })}
        </div>
      </div>

      <GstSettingsCard profile={profile} onUpdateProfile={onUpdateProfile} />

      {/* Reminder settings (per shop). Sending stays manual. */}
      <div className="ds-card p-5 space-y-3">
        <h3 className="text-sm font-extrabold text-brand-900 flex items-center gap-2">
          <Bell className="w-4 h-4 text-brand" />
          <span>{L('Reminder settings', 'Reminder settings', 'रिमाइंडर सेटिंग्स')}</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="block">
            <span className="font-bold text-gray-700 block mb-1">{L('Message ki bhasha', 'Message language', 'संदेश की भाषा')}</span>
            <select
              value={profile.reminder_settings.language}
              onChange={(e) =>
                onUpdateProfile({ ...profile, reminder_settings: { ...profile.reminder_settings, language: e.target.value as Language } })
              }
              className="w-full p-2.5 rounded-xl border border-line-strong bg-white"
            >
              <option value="hinglish">Hinglish</option>
              <option value="hindi">हिंदी</option>
              <option value="english">English</option>
            </select>
          </label>
          <label className="block">
            <span className="font-bold text-gray-700 block mb-1">{L('Lehja', 'Tone', 'लहजा')}</span>
            <select
              value={profile.reminder_settings.default_tone}
              onChange={(e) =>
                onUpdateProfile({ ...profile, reminder_settings: { ...profile.reminder_settings, default_tone: e.target.value as ReminderTone } })
              }
              className="w-full p-2.5 rounded-xl border border-line-strong bg-white"
            >
              <option value="polite">{L('Vinamra', 'Polite', 'विनम्र')}</option>
              <option value="friendly">{L('Dostana', 'Friendly', 'दोस्ताना')}</option>
              <option value="firm">{L('Sakht', 'Firm', 'सख़्त')}</option>
            </select>
          </label>
        </div>
        <p className="text-[11px] text-muted">
          {L(
            'Reminder WhatsApp mein khulta hai aur aap khud "send" dabate hain. Automatic bhejna WhatsApp Cloud API approval aur aapki manzoori ke baad hi aayega.',
            'Reminders open in WhatsApp and you press "send" yourself. Automatic sending needs WhatsApp Cloud API approval and your consent.',
            'रिमाइंडर व्हाट्सऐप में खुलता है और आप ख़ुद "send" दबाते हैं। अपने-आप भेजना WhatsApp Cloud API की मंज़ूरी और आपकी अनुमति के बाद ही होगा।',
          )}
        </p>
      </div>

      {/* Account */}
      <div className="ds-card p-5 space-y-3 text-xs">
        <h3 className="text-sm font-extrabold text-brand-900 flex items-center gap-2">
          <User className="w-4 h-4 text-brand" />
          <span>{L('Account', 'Account', 'अकाउंट')}</span>
        </h3>
        {mode === 'demo' ? (
          <p className="text-muted">
            {L(
              'Aap demo mein hain: data sirf is browser mein hai. Apne business ke liye login karein ya account banayein.',
              'You are in the demo: data stays only in this browser. Log in or create an account for your business.',
              'आप डेमो में हैं: डेटा सिर्फ़ इस ब्राउज़र में है। अपने बिज़नेस के लिए लॉगिन करें या अकाउंट बनाएँ।',
            )}
          </p>
        ) : (
          <>
            <p className="text-muted">
              {L('Login', 'Login', 'लॉगिन')}: <span className="font-bold text-ink">{accountEmail}</span>.{' '}
              {L(
                'Khata server par save hota hai aur kisi bhi phone se login karke mil jayega.',
                'Your data is saved on the server; log in from any phone to get it.',
                'खाता सर्वर पर सेव होता है और किसी भी फ़ोन से लॉगिन करके मिल जाएगा।',
              )}
            </p>
            <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input type="password" required placeholder={L('Purana password', 'Current password', 'पुराना पासवर्ड')} value={pwCurrent} onChange={(e) => setPwCurrent(e.target.value)} className="p-2.5 rounded-xl border border-line-strong" />
              <input type="password" required minLength={8} placeholder={L('Naya password (8+)', 'New password (8+)', 'नया पासवर्ड (8+)')} value={pwNext} onChange={(e) => setPwNext(e.target.value)} className="p-2.5 rounded-xl border border-line-strong" />
              <button type="submit" className="py-2.5 rounded-xl bg-brand-900 text-white font-bold">{L('Password badlein', 'Change password', 'पासवर्ड बदलें')}</button>
            </form>
            {pwMsg && <p className={`font-bold ${pwMsg.ok ? 'text-emerald-700' : 'text-rose-600'}`}>{pwMsg.text}</p>}
          </>
        )}
        <button onClick={onLogout} className="py-2 px-4 rounded-xl bg-gray-100 hover:bg-gray-200 font-bold text-ink">
          {mode === 'demo' ? L('Demo band karein / Login', 'Exit demo / Log in', 'डेमो बंद करें / लॉगिन') : L('Logout', 'Log out', 'लॉगआउट')}
        </button>
      </div>

      {/* Data Backup & Restore */}
      <div className="ds-card p-5 space-y-4">
        <h3 className="text-sm font-extrabold text-brand-900 flex items-center gap-2">
          <Smartphone className="w-4 h-4 text-brand" />
          <span>{L('Backup aur restore', 'Backup & restore', 'बैकअप और रीस्टोर')}</span>
        </h3>

        <p className="text-xs text-muted leading-relaxed">
          {mode === 'shop'
            ? L('Aapka khata server par save hota hai (upar "Saved" dikhega). Extra safety ke liye JSON backup bhi le sakte hain.', 'Your data is saved on the server (the header shows "Saved"). You can also download a JSON backup for extra safety.', 'आपका खाता सर्वर पर सेव होता है (ऊपर "सेव" दिखेगा)। अतिरिक्त सुरक्षा के लिए JSON बैकअप भी ले सकते हैं।')
            : L('Demo mein data sirf isi browser mein hai. Browser data saaf karne par mit jayega.', 'In the demo, data stays only in this browser and is lost if browser data is cleared.', 'डेमो में डेटा सिर्फ़ इसी ब्राउज़र में है। ब्राउज़र डेटा साफ़ करने पर मिट जाएगा।')}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {excelSlot}
          <button
            onClick={handleExportJson}
            className="py-2.5 px-3 rounded-xl bg-gray-50 hover:bg-emerald-50 text-brand-900 font-bold text-xs flex items-center justify-center gap-1.5 border border-line-strong"
          >
            <Download className="w-4 h-4" />
            <span>{L('JSON backup download', 'Export JSON backup', 'JSON बैकअप डाउनलोड')}</span>
          </button>

          <label className="py-2.5 px-3 rounded-xl bg-gray-50 hover:bg-emerald-50 text-brand-900 font-bold text-xs flex items-center justify-center gap-1.5 border border-line-strong cursor-pointer">
            <Upload className="w-4 h-4" />
            <span>{L('JSON backup se laayein', 'Import JSON backup', 'JSON बैकअप से लाएँ')}</span>
            <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
          </label>

          <button
            hidden={mode === 'shop'}
            onClick={() => {
              if (confirm(L('Demo data dobara load karein?', 'Reload the demo data?', 'डेमो डेटा दोबारा लोड करें?'))) {
                onResetToDemo();
                alert(L('Demo data dobara aa gaya!', 'Demo data reloaded!', 'डेमो डेटा दोबारा आ गया!'));
              }
            }}
            className="py-2.5 px-3 rounded-xl bg-amber/20 hover:bg-amber/30 text-amber-900 font-bold text-xs flex items-center justify-center gap-1.5 border border-amber-300"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{L('Demo data reset', 'Reset demo data', 'डेमो डेटा रीसेट')}</span>
          </button>

          <button
            onClick={() => {
              if (confirm(L('Saare grahak, khata aur reminders delete karke khali khata shuru karein? Pehle backup export kar lein.', 'Delete all customers, entries and reminders and start empty? Export a backup first.', 'सारे ग्राहक, खाता और रिमाइंडर डिलीट करके खाली खाता शुरू करें? पहले बैकअप ले लें।'))) {
                onClearAllData();
              }
            }}
            className="py-2.5 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs flex items-center justify-center gap-1.5 border border-rose-200"
          >
            <Trash2 className="w-4 h-4" />
            <span>{L('Khali khata (sab delete)', 'Start empty (delete all)', 'खाली खाता (सब डिलीट)')}</span>
          </button>
        </div>
      </div>

      {/* About & Privacy Section */}
      <div className="ds-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-brand" />
          <h3 className="text-sm font-extrabold text-ink">{L('Dukaan Saathi aur privacy (DPDP)', 'About Dukaan Saathi & privacy (DPDP)', 'दुकान साथी और प्राइवेसी (DPDP)')}</h3>
        </div>

        <p className="text-xs text-ink font-semibold leading-relaxed">
          {L(
            'Chhote business ka hisaab aksar copy aur yaadasht mein rehta hai. Dukaan Saathi aapki awaaz aur photo se khata, bill aur stock apne aap update karta hai.',
            'Small business owners keep credit in notebooks and stock in their heads. Dukaan Saathi turns voice and photos into a self-updating ledger, bills and stock.',
            'छोटे बिज़नेस का हिसाब अक्सर कॉपी और याददाश्त में रहता है। दुकान साथी आपकी आवाज़ और फ़ोटो से खाता, बिल और स्टॉक अपने-आप अपडेट करता है।',
          )}
        </p>

        <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-line text-[11px] text-muted space-y-1.5">
          <p>
            • <strong className="text-brand-900">{L('Data ka upyog', 'Data use', 'डेटा का उपयोग')}:</strong>{' '}
            {L('grahak ka data sirf udhaar ke hisaab aur payment reminder ke liye.', 'customer data is used only for credit records and payment reminders.', 'ग्राहक का डेटा सिर्फ़ उधार के हिसाब और पेमेंट रिमाइंडर के लिए।')}
          </p>
          <p>
            • <strong className="text-brand-900">{L('Phone number', 'Phone numbers', 'फ़ोन नंबर')}:</strong>{' '}
            {L(
              'sirf grahak ki sehmati se, sehmati ki tareekh ke saath. Grahak ka data Khata screen se export ya delete karein.',
              'only with the customer’s consent, stored with the consent date. Export or delete customer data from the Khata screen.',
              'सिर्फ़ ग्राहक की सहमति से, सहमति की तारीख़ के साथ। ग्राहक का डेटा खाता स्क्रीन से एक्सपोर्ट या डिलीट करें।',
            )}
          </p>
          <p>
            • <strong className="text-brand-900">AI:</strong>{' '}
            {L(
              'voice note, shelf photo aur grahakon ke naam Google Gemini ko server ke through bheje jaate hain. Phone number aur balance nahi. Server logs mein naam/number nahi likhe jaate.',
              'voice notes, shelf photos and customer names go to Google Gemini through our server. Phone numbers and balances do not. Server logs never contain names or numbers.',
              'वॉइस नोट, शेल्फ़ फ़ोटो और ग्राहकों के नाम सर्वर के ज़रिए Google Gemini को भेजे जाते हैं। फ़ोन नंबर और बैलेंस नहीं। सर्वर लॉग में नाम/नंबर नहीं लिखे जाते।',
            )}
          </p>
          <p>
            • <strong className="text-brand-900">WhatsApp:</strong>{' '}
            {L(
              'app ke andar ka chat ek simulation hai. Reminders asli WhatsApp mein khulte hain; bhejna aap dabate hain.',
              'the in-app chat is a simulation. Reminders open in real WhatsApp and you press send.',
              'ऐप के अंदर का चैट एक सिमुलेशन है। रिमाइंडर असली व्हाट्सऐप में खुलते हैं; भेजना आप दबाते हैं।',
            )}
          </p>
          <p>
            • <strong className="text-brand-900">{L('Shelf scanner', 'Shelf scanner', 'शेल्फ़ स्कैनर')}:</strong>{' '}
            {L('khali jagah aur kam stock batata hai, sahi ginti nahi.', 'shows empty spots and low stock, not exact counts.', 'खाली जगह और कम स्टॉक बताता है, सही गिनती नहीं।')}
          </p>
          <p className="italic">
            {L('Yeh kanooni salah nahi hai. Zaroorat ho to vakeel se review karwayein.', 'This is not legal advice. Have a lawyer review it if needed.', 'यह क़ानूनी सलाह नहीं है। ज़रूरत हो तो वकील से जाँच करवाएँ।')}
          </p>
          <p>
            <a href="/privacy" target="_blank" className="font-bold text-brand underline">{L('Privacy Policy', 'Privacy Policy', 'प्राइवेसी पॉलिसी')}</a> •{' '}
            <a href="/terms" target="_blank" className="font-bold text-brand underline">{L('Terms', 'Terms', 'शर्तें')}</a>
            {import.meta.env.VITE_SUPPORT_EMAIL ? (
              <> • Support: <a href={`mailto:${import.meta.env.VITE_SUPPORT_EMAIL}`} className="underline">{import.meta.env.VITE_SUPPORT_EMAIL as string}</a></>
            ) : null}
          </p>
        </div>
      </div>
    </div>
  );
};
