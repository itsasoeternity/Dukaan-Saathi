/**
 * "Go premium" screen. Full page when the free trial is over (the app is locked), or a sheet during the
 * trial. The owner pays by UPI to the platform's UPI ID, then types the UPI reference number (UTR); the admin
 * checks it in the bank app and approves it, which unlocks premium. Data is never deleted while locked.
 */
import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { CheckCircle2, Clock, Crown, Lock, LogOut, MessageCircle, RefreshCw, ShieldCheck, Smartphone, X, XCircle } from 'lucide-react';
import type { Language } from '../../types';
import { account, type PublicShop } from '../../services/account';
import type { Access, BillingConfig, PaymentRequest, PremiumPlan } from '../../lib/access';
import { DEFAULT_PRICES, LIFETIME } from '../../lib/access';
import { pick, localeOf } from '../../lib/i18n';
import { createUpiUri } from '../../lib/reminders';
import { createWhatsAppUrl } from '../../lib/reminders';

export const PremiumScreen: React.FC<{
  shop: PublicShop;
  lang: Language;
  /** Sheet mode (during the trial or premium): can be closed. Without it the app is locked. */
  onClose?: () => void;
  onLogout: () => void;
  /** Money that came back this month within 7 days of a reminder (shown as the reason to pay). */
  recoveredPaise?: number;
}> = ({ shop, lang, onClose, onLogout, recoveredPaise }) => {
  const L = (h: string, e: string, hi: string) => pick(lang, h, e, hi);
  const [access, setAccess] = useState<Access | undefined>(shop.access);
  const [config, setConfig] = useState<BillingConfig | null>(null);
  const [payments, setPayments] = useState<PaymentRequest[]>([]);
  const [plan, setPlan] = useState<PremiumPlan>('yearly');
  const [utr, setUtr] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const locked = !onClose;

  const load = async () => {
    try {
      const b = await account.billing();
      setAccess(b.access);
      setConfig(b.config);
      setPayments(b.payments);
      // Premium was approved while this screen was open: open the app.
      if (locked && b.access.allowed) window.location.reload();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : L('Load nahi hua', 'Could not load', 'लोड नहीं हुआ') });
    }
  };

  useEffect(() => {
    load();
    // Check for approval every minute while this screen is open.
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, 60_000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const personal = shop.kind === 'personal';
  const mPrice = config ? (personal ? config.personal_monthly_inr ?? DEFAULT_PRICES.personal_monthly_inr : config.monthly_inr) : 0;
  const yPrice = config ? (personal ? config.personal_yearly_inr ?? DEFAULT_PRICES.personal_yearly_inr : config.yearly_inr) : 0;
  const price = plan === 'monthly' ? mPrice : yPrice;
  const upiUri = useMemo(
    () => (config?.upi_id ? createUpiUri(config.upi_id, config.upi_name, price * 100, `Dukaan Saathi ${personal ? 'Personal' : 'Premium'} ${plan} ${shop.id.slice(-6)}`) : null),
    [config, price, plan, shop.id],
  );

  useEffect(() => {
    if (!upiUri) return setQr(null);
    QRCode.toDataURL(upiUri, { width: 220, margin: 1, color: { dark: '#0B3D2E', light: '#FFFFFF' } }).then(setQr, () => setQr(null));
  }, [upiUri]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await account.reportPayment({ plan, utr });
      setUtr('');
      setMsg({
        ok: true,
        text: L(
          'Payment details bhej di. Admin check karke premium chalu karega — yeh screen apne aap khul jayegi.',
          'Payment details sent. The admin will verify and turn on premium — this screen will unlock by itself.',
          'पेमेंट की जानकारी भेज दी। एडमिन जाँच कर प्रीमियम चालू करेगा — यह स्क्रीन अपने आप खुल जाएगी।',
        ),
      });
      load();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Error' });
    } finally {
      setBusy(false);
    }
  };

  const date = (iso: string) => new Date(iso).toLocaleDateString(localeOf(lang), { day: 'numeric', month: 'short', year: 'numeric' });
  const yearlySave = config && mPrice ? Math.max(0, Math.round(100 - (yPrice * 100) / (mPrice * 12))) : 0;
  const pending = payments.find((p) => p.status === 'pending');
  const support = config?.support_whatsapp
    ? createWhatsAppUrl(
        config.support_whatsapp,
        L(
          `Namaste, mujhe Dukaan Saathi Premium chahiye. Dukaan: ${shop.name} (${shop.email})`,
          `Hello, I want Dukaan Saathi Premium. Shop: ${shop.name} (${shop.email})`,
          `नमस्ते, मुझे दुकान साथी प्रीमियम चाहिए। दुकान: ${shop.name} (${shop.email})`,
        ),
      )
    : null;

  const features = personal ? [
    L('☀️ Roz ka budget: subah ka budget, har kharche ke baad kitna bacha', '☀️ Daily budget: your morning budget and what is left after each spend', '☀️ रोज़ का बजट: हर ख़र्चे के बाद कितना बचा'),
    L('📩 UPI / bank SMS se kharcha apne aap category ke saath', '📩 UPI / bank SMS to expenses with categories', '📩 UPI / बैंक SMS से ख़र्चा'),
    L('🔁 Subscription aur bills ki yaad, bachat goals', '🔁 Subscription and bill reminders, savings goals', '🔁 सब्सक्रिप्शन और बिल की याद, बचत लक्ष्य'),
    L('🎤 Bolkar kharcha likhein, lena-dena ka hisaab', '🎤 Note spending by voice, track lending', '🎤 बोलकर ख़र्चा लिखें, लेना-देना'),
  ] : [
    L('💬 WhatsApp Saathi: WhatsApp se likh/bolkar khata, app khole bina', '💬 WhatsApp Saathi: run the khata from WhatsApp, no app needed', '💬 व्हाट्सऐप साथी: व्हाट्सऐप से लिखकर/बोलकर खाता, ऐप खोले बिना'),
    L('🌙 Roz raat 9 baje WhatsApp par report + kal ka kaam', '🌙 Nightly 9 pm WhatsApp report + tomorrow\'s to-do', '🌙 रोज़ रात 9 बजे व्हाट्सऐप पर रिपोर्ट + कल का काम'),
    L('🎤 Awaaz se entry (AI) aur 📷 shelf photo se stock check', '🎤 Voice entries (AI) and 📷 shelf-photo stock check', '🎤 आवाज़ से एंट्री (AI) और 📷 शेल्फ़ फ़ोटो से स्टॉक जाँच'),
    L('🛒 AI festival stock plan aur WhatsApp bulk campaign', '🛒 AI festival stock plan and WhatsApp bulk campaigns', '🛒 AI त्योहार स्टॉक प्लान और व्हाट्सऐप बल्क कैंपेन'),
  ];
  const freeList = personal ? L('Personal plan: apna hisaab, budget, bills, bachat aur report. Dukaan ka hisaab bhi chahiye to Dukaan wala plan lein.', 'Personal plan: your money, budget, bills, savings and reports. Need the shop ledger too? Take the shop plan.', 'पर्सनल प्लान: अपना हिसाब, बजट, बिल, बचत और रिपोर्ट।') : L('Premium mein sab kuch: khata, UPI reminder, bill, stock, alerts, supplier hisaab, report aur saare AI features', 'Premium includes everything: khata, UPI reminders, bills, stock, alerts, supplier dues, reports and all AI features', 'प्रीमियम में सब कुछ: खाता, UPI रिमाइंडर, बिल, स्टॉक, अलर्ट, सप्लायर हिसाब, रिपोर्ट और सारे AI फ़ीचर');

  const statusChip = (p: PaymentRequest) =>
    p.status === 'approved' ? (
      <span className="inline-flex items-center gap-1 text-emerald-700 font-bold"><CheckCircle2 className="w-3.5 h-3.5" /> {L('Approve hua', 'Approved', 'मंज़ूर')}</span>
    ) : p.status === 'rejected' ? (
      <span className="inline-flex items-center gap-1 text-rose-600 font-bold"><XCircle className="w-3.5 h-3.5" /> {L('Reject hua', 'Rejected', 'अस्वीकार')}</span>
    ) : (
      <span className="inline-flex items-center gap-1 text-amber-700 font-bold"><Clock className="w-3.5 h-3.5" /> {L('Check ho raha hai', 'Being verified', 'जाँच हो रही है')}</span>
    );

  const body = (
    <div className="w-full max-w-lg mx-auto space-y-4">
      <div className="rounded-3xl ds-hero p-5">
        {onClose && (
          <button onClick={onClose} className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/10 flex items-center justify-center" aria-label={L('Band karein', 'Close', 'बंद करें')}>
            <X className="w-4 h-4" />
          </button>
        )}
        <div className="flex items-center gap-2 text-wa font-black text-xs uppercase tracking-wider">
          {locked ? <Lock className="w-4 h-4" /> : <Crown className="w-4 h-4" />}
          {access?.state === 'premium' ? L('Premium chalu hai', 'Premium is on', 'प्रीमियम चालू है') : access?.state === 'expired' ? L('Free trial khatam', 'Free trial over', 'फ़्री ट्रायल ख़त्म') : L('Free trial', 'Free trial', 'फ़्री ट्रायल')}
        </div>
        <h1 className="text-xl font-black mt-1">{shop.name}</h1>
        <p className="text-xs text-emerald-100 mt-1">
          {access?.state === 'premium'
            ? access.premium_until === LIFETIME
              ? L('Lifetime premium', 'Lifetime premium', 'लाइफ़टाइम प्रीमियम')
              : L(`Premium ${date(access.premium_until!)} tak`, `Premium until ${date(access.premium_until!)}`, `प्रीमियम ${date(access.premium_until!)} तक`)
            : access?.state === 'trial'
              ? L(`Trial ke ${access.days_left} din baaki (${date(access.trial_ends_at)} tak)`, `${access.days_left} day(s) of trial left (until ${date(access.trial_ends_at)})`, `ट्रायल के ${access.days_left} दिन बाकी (${date(access.trial_ends_at)} तक)`)
              : L(
                  'Aapka data surakshit hai. App phir se chalane ke liye Premium lein.',
                  'Your data is safe. Go premium to keep using the app.',
                  'आपका डेटा सुरक्षित है। ऐप फिर से चलाने के लिए प्रीमियम लें।',
                )}
        </p>
        {recoveredPaise !== undefined && recoveredPaise > 0 && (
          <p className="mt-3 rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-sm font-black">
            💰 {L(
              `Is mahine Saathi ke reminder se ₹${Math.round(recoveredPaise / 100).toLocaleString('en-IN')} wapas aaye.`,
              `Saathi's reminders brought back ₹${Math.round(recoveredPaise / 100).toLocaleString('en-IN')} this month.`,
              `इस महीने साथी के रिमाइंडर से ₹${Math.round(recoveredPaise / 100).toLocaleString('en-IN')} वापस आए।`,
            )}
          </p>
        )}
        <ul className="mt-3 space-y-1">
          {features.map((f) => (
            <li key={f} className="text-xs flex gap-2"><CheckCircle2 className="w-4 h-4 text-wa shrink-0" /> {f}</li>
          ))}
        </ul>
        <p className="mt-3 text-[11px] text-emerald-100/90 border-t border-white/15 pt-2">✓ {freeList}</p>
      </div>

      {pending ? (
        <div className="ds-card p-4 border-amber-200 bg-amber-50 text-xs space-y-1">
          <p className="font-extrabold text-amber-900 flex items-center gap-1.5"><Clock className="w-4 h-4" /> {L('Aapki payment check ho rahi hai', 'Your payment is being verified', 'आपकी पेमेंट की जाँच हो रही है')}</p>
          <p className="text-amber-900">
            ₹{pending.amount_inr} • UTR {pending.utr} • {date(pending.created_at)}
          </p>
          <p className="text-amber-800">{L('Aam taur par kuch ghanton mein. Approve hote hi app khul jayega.', 'Usually within a few hours. The app unlocks as soon as it is approved.', 'आम तौर पर कुछ घंटों में। मंज़ूरी मिलते ही ऐप खुल जाएगा।')}</p>
        </div>
      ) : (
        config && (
          <div className="ds-card p-4 space-y-4">
            {config.offer_note && (
              <p className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-bold text-amber-900">🎉 {config.offer_note}</p>
            )}
            <div>
              <p className="text-xs font-extrabold text-ink mb-2">1. {L('Plan chunein', 'Choose a plan', 'प्लान चुनें')}</p>
              <div className="grid grid-cols-2 gap-2">
                {(['monthly', 'yearly'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPlan(p)}
                    aria-pressed={plan === p}
                    className={`p-3 rounded-2xl border-2 text-left relative ${plan === p ? 'border-brand bg-brand-50' : 'border-line bg-white'}`}
                  >
                    {p === 'yearly' && yearlySave > 0 && (
                      <span className="absolute -top-2 right-2 text-[10px] font-black bg-amber-400 text-brand-900 rounded-full px-2 py-0.5">
                        {L(`${yearlySave}% bachat`, `Save ${yearlySave}%`, `${yearlySave}% बचत`)}
                      </span>
                    )}
                    <p className="text-[11px] font-bold text-muted">{p === 'monthly' ? L('Mahina', 'Monthly', 'मासिक') : L('Saal', 'Yearly', 'सालाना')}</p>
                    <p className="text-xl font-black text-brand-900">₹{p === 'monthly' ? mPrice : yPrice}</p>
                    <p className="text-[10px] text-muted">
                      {p === 'monthly' ? L('har mahine', 'per month', 'हर महीने') : L(`≈ ₹${Math.round(yPrice / 12)} / mahina`, `≈ ₹${Math.round(yPrice / 12)} / month`, `≈ ₹${Math.round(yPrice / 12)} / महीना`)}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-extrabold text-ink mb-2">2. {L(`₹${price} UPI se bhejein`, `Pay ₹${price} by UPI`, `₹${price} UPI से भेजें`)}</p>
              {upiUri ? (
                <div className="flex flex-col sm:flex-row items-center gap-3">
                  {qr && <img src={qr} alt={L('UPI QR code', 'UPI QR code', 'UPI QR कोड')} className="w-40 h-40 rounded-xl border border-line" />}
                  <div className="flex-1 w-full space-y-2 text-xs">
                    <a href={upiUri} className="w-full py-2.5 rounded-xl bg-wa text-brand-900 font-extrabold flex items-center justify-center gap-1.5">
                      <Smartphone className="w-4 h-4" /> {L('UPI app se pay karein', 'Pay with a UPI app', 'UPI ऐप से पे करें')}
                    </a>
                    <p className="text-muted">
                      UPI ID: <b className="text-ink select-all">{config.upi_id}</b>
                    </p>
                    <p className="text-muted">{L('Computer par ho to phone se QR scan karein.', 'On a computer? Scan the QR with your phone.', 'कंप्यूटर पर हैं तो फ़ोन से QR स्कैन करें।')}</p>
                  </div>
                </div>
              ) : support ? (
                <a href={support} target="_blank" rel="noopener" className="w-full py-2.5 rounded-xl bg-wa text-brand-900 text-xs font-extrabold flex items-center justify-center gap-1.5">
                  <MessageCircle className="w-4 h-4" /> {L('WhatsApp par payment details maangein', 'Ask for payment details on WhatsApp', 'WhatsApp पर पेमेंट डिटेल माँगें')}
                </a>
              ) : (
                <p className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                  {L(
                    'Payment ka tareeka abhi set ho raha hai. Thodi der baad "Status dekhein" dabayein ya app ke admin se baat karein.',
                    'Payment details are being set up. Tap "Check status" in a while or contact the app admin.',
                    'पेमेंट का तरीका अभी सेट हो रहा है। थोड़ी देर बाद "स्टेटस देखें" दबाएँ या ऐप के एडमिन से बात करें।',
                  )}
                </p>
              )}
            </div>

            <form onSubmit={submit} className="space-y-2">
              <p className="text-xs font-extrabold text-ink">3. {L('UPI reference number (UTR) daalein', 'Enter the UPI reference number (UTR)', 'UPI रेफ़रेंस नंबर (UTR) डालें')}</p>
              <input
                value={utr}
                onChange={(e) => setUtr(e.target.value)}
                inputMode="numeric"
                placeholder={L('Jaise 412345678901', 'e.g. 412345678901', 'जैसे 412345678901')}
                className="w-full p-3 rounded-xl border border-line-strong text-sm font-mono tracking-wider"
                required
              />
              <p className="text-[11px] text-muted">
                {L('PhonePe / GPay / Paytm ki payment history mein "UTR" ya "UPI Ref No." — 12 ank.', 'Find "UTR" or "UPI Ref No." (12 digits) in your PhonePe / GPay / Paytm payment history.', 'PhonePe / GPay / Paytm की पेमेंट हिस्ट्री में "UTR" या "UPI Ref No." — 12 अंक।')}
              </p>
              <button type="submit" disabled={busy || utr.trim().length < 8} className="w-full py-3 rounded-xl bg-brand-900 text-white text-sm font-extrabold disabled:opacity-40">
                {busy ? L('Bhej rahe hain...', 'Sending...', 'भेज रहे हैं...') : L('Payment ho gaya — check karwayein', 'I have paid — verify it', 'पेमेंट हो गया — जाँच करवाएँ')}
              </button>
            </form>
          </div>
        )
      )}

      {msg && <p className={`text-xs font-bold p-3 rounded-xl ${msg.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'}`}>{msg.text}</p>}

      {payments.length > 0 && (
        <div className="ds-card p-4 text-xs space-y-2">
          <p className="font-extrabold text-ink">{L('Pichli payments', 'Past payments', 'पिछली पेमेंट')}</p>
          {payments.slice(0, 5).map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-2 border-t border-line pt-2">
              <div>
                <p className="font-bold">₹{p.amount_inr} • {p.plan === 'monthly' ? L('Mahina', 'Monthly', 'मासिक') : L('Saal', 'Yearly', 'सालाना')}</p>
                <p className="text-muted">UTR {p.utr} • {date(p.created_at)}</p>
                {p.admin_reply && <p className="text-muted italic">“{p.admin_reply}”</p>}
              </div>
              {statusChip(p)}
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2 justify-center text-xs">
        <button onClick={load} className="px-3 py-2 rounded-xl border border-line-strong bg-white font-bold flex items-center gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" /> {L('Status dekhein', 'Check status', 'स्टेटस देखें')}
        </button>
        {support && (
          <a href={support} target="_blank" rel="noopener" className="px-3 py-2 rounded-xl border border-line-strong bg-white font-bold flex items-center gap-1.5">
            <MessageCircle className="w-3.5 h-3.5" /> {L('Support (WhatsApp)', 'Support (WhatsApp)', 'सपोर्ट (WhatsApp)')}
          </a>
        )}
        {locked && (
          <button onClick={onLogout} className="px-3 py-2 rounded-xl border border-line-strong bg-white font-bold flex items-center gap-1.5">
            <LogOut className="w-3.5 h-3.5" /> {L('Logout', 'Log out', 'लॉगआउट')}
          </button>
        )}
      </div>
      <p className="text-[10px] text-muted text-center flex items-center justify-center gap-1">
        <ShieldCheck className="w-3.5 h-3.5" /> {L('Payment seedha UPI se hoti hai. Card ya bank details yahan nahi maange jaate.', 'Payment goes directly over UPI. No card or bank details are asked here.', 'पेमेंट सीधे UPI से होती है। कार्ड या बैंक डिटेल यहाँ नहीं माँगी जाती।')}
      </p>
    </div>
  );

  if (locked) return <div className="min-h-screen bg-canvas px-4 py-6">{body}</div>;
  return (
    <div className="fixed inset-0 z-50 bg-black/60 overflow-y-auto px-3 py-6" role="dialog" aria-modal="true">
      {body}
    </div>
  );
};
