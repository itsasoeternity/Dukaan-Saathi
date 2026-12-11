import React, { useState, useMemo } from 'react';
import {
  BellRing,
  Send,
  Sparkles,
  QrCode,
  CheckCircle2,
  Clock,
  Users,
  ChevronRight,
  ExternalLink,
  History,
  ShieldCheck,
} from 'lucide-react';
import { PageHeader, Notice } from '../ui';
import { localeOf, pick } from '../../lib/i18n';
import { Campaign, Customer, Language, ReminderLog, ReminderTone, ShopProfile, Transaction } from '../../types';
import { WhatsAppBubble } from '../common/WhatsAppText';
import { CampaignPanel } from './CampaignPanel';
import type { CampaignInput } from '../../hooks/useLedger';
import type { ImportedContact } from '../../lib/campaign';
import { bestReminderDay } from '../../lib/customerInsights';
import { formatRelativeDate } from '../../utils/formatters';
import { formatPaise } from '../../lib/money';
import { buildReminderMessage, createWhatsAppShareUrl, createWhatsAppUrl, isValidUpiId, TEMPLATE_PLACEHOLDERS } from '../../lib/reminders';
import { translations } from '../../utils/translations';

interface RemindersScreenProps {
  profile: ShopProfile;
  language: Language;
  customers: Customer[];
  customerBalances: Map<string, { balance: number; lastTxDate?: string }>;
  reminders: ReminderLog[];
  transactions: Transaction[];
  campaigns: Campaign[];
  onSaveCampaign: (c: CampaignInput) => string | void;
  onImportContacts: (list: ImportedContact[], marketing: boolean) => number;
  onMarkCampaignSent: (id: string, customerId: string) => void;
  onDeleteCampaign: (id: string) => void;
  onUpdateProfile: (p: ShopProfile) => void;
  onLogReminderOpened: (log: Pick<ReminderLog, 'customer_id' | 'text' | 'amount_paise' | 'tone'>) => void;
  onOpenUpiQr: (customerName: string, amountPaise: number) => void;
}

export const RemindersScreen: React.FC<RemindersScreenProps> = ({
  profile,
  language,
  customers,
  customerBalances,
  reminders,
  transactions,
  campaigns,
  onSaveCampaign,
  onImportContacts,
  onMarkCampaignSent,
  onDeleteCampaign,
  onUpdateProfile,
  onLogReminderOpened,
  onOpenUpiQr,
}) => {
  const t = translations[language].reminders;
  const L = (h: string, e: string, hi?: string) => pick(language, h, e, hi);
  /** Weekday name: Hinglish keeps the stored label, other languages use the locale's name. */
  const dayName = (d: { weekday: number | null; label: string | null }) =>
    language === 'hinglish' || d.weekday === null ? d.label : new Date(2024, 0, 7 + d.weekday).toLocaleDateString(localeOf(language), { weekday: 'long' });

  // Overdue customers list (balance > 0)
  const pendingCustomers = useMemo(() => {
    return customers
      .map((c) => {
        const info = customerBalances.get(c.id);
        const balance = info?.balance || 0;
        const diffMs = info?.lastTxDate ? Date.now() - new Date(info.lastTxDate).getTime() : 0;
        const daysOverdue = Math.max(1, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
        return {
          ...c,
          balance,
          daysOverdue,
          lastTxDate: info?.lastTxDate,
        };
      })
      .filter((c) => c.balance > 0)
      .sort((a, b) => b.daysOverdue - a.daysOverdue);
  }, [customers, customerBalances]);

  // Best day to remind: the weekday each customer usually pays on (from payments already in the khata).
  const today = new Date().getDay();
  const bestDays = useMemo(() => {
    const map = new Map<string, ReturnType<typeof bestReminderDay>>();
    for (const c of pendingCustomers) map.set(c.id, bestReminderDay(transactions.filter((t) => t.customer_id === c.id)));
    return map;
  }, [pendingCustomers, transactions]);
  const shopBestDay = useMemo(() => bestReminderDay(transactions, 5), [transactions]);
  /** Remind on the payment day itself or the day before. */
  const goodDayToday = (id: string) => {
    const d = bestDays.get(id)?.weekday;
    return d !== null && d !== undefined && (d === today || d === (today + 1) % 7);
  };

  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    pendingCustomers[0]?.id || ''
  );
  const tone = profile.reminder_settings.default_tone;
  const msgLanguage = profile.reminder_settings.language;
  const setTone = (t: ReminderTone) =>
    onUpdateProfile({ ...profile, reminder_settings: { ...profile.reminder_settings, default_tone: t, use_custom: false } });
  const setMsgLanguage = (l: Language) =>
    onUpdateProfile({ ...profile, reminder_settings: { ...profile.reminder_settings, language: l } });
  const upiOk = isValidUpiId(profile.upi_id);
  const useCustom = Boolean(profile.reminder_settings.use_custom && profile.reminder_settings.custom_template?.trim());
  const [templateDraft, setTemplateDraft] = useState(
    profile.reminder_settings.custom_template ??
      pick(
        profile.reminder_settings.language,
        '🙏 Namaste ji,\n\n{dukaan} mein aapka {rashi} baaki hai.\n\nYahan se pay karein 👇\n{pay_link}\n\nDhanyavaad!',
        '🙏 Hello,\n\nYour balance at {dukaan} is {rashi}.\n\nPay here 👇\n{pay_link}\n\nThank you!',
        '🙏 नमस्ते जी,\n\n{dukaan} में आपका {rashi} बाकी है।\n\nयहाँ से पे करें 👇\n{pay_link}\n\nधन्यवाद!',
      ),
  );
  const [isEditingTemplate, setIsEditingTemplate] = useState(false);
  const [view, setView] = useState<'udhaar' | 'campaign'>('udhaar');
  const setUseCustom = (on: boolean) =>
    onUpdateProfile({ ...profile, reminder_settings: { ...profile.reminder_settings, use_custom: on, custom_template: templateDraft } });

  // Bulk Queue State
  const [bulkQueue, setBulkQueue] = useState<string[]>([]);
  const [currentQueueIndex, setCurrentQueueIndex] = useState(0);

  const activeCustomer = pendingCustomers.find((c) => c.id === selectedCustomerId) || pendingCustomers[0];

  // Message contains only the amount, the shop name and the UPI link (DPDP rule in the spec).
  const messageFor = (amountPaise: number) =>
    buildReminderMessage({
      amountPaise,
      shopName: profile.name,
      upiId: profile.upi_id,
      language: msgLanguage,
      tone,
      origin: window.location.origin,
      customTemplate: useCustom ? profile.reminder_settings.custom_template : null,
    });
  const reminderMessage = activeCustomer ? messageFor(activeCustomer.balance) : '';

  /** Number saved with consent: WhatsApp opens straight in the customer's chat. */
  const hasNumber = (cust?: (typeof pendingCustomers)[number]) => Boolean(cust && cust.phone && cust.consent_given_at);
  /** Without a saved number WhatsApp still opens with the message; the owner picks the contact there. */
  const canSend = (cust?: (typeof pendingCustomers)[number]) => Boolean(cust && upiOk);

  /** Opens WhatsApp with the message prefilled. The owner presses send inside WhatsApp. */
  const handleOpenWhatsApp = (cust = activeCustomer) => {
    if (!cust || !canSend(cust)) return;
    const text = messageFor(cust.balance);
    const url = (hasNumber(cust) && createWhatsAppUrl(cust.phone, text)) || createWhatsAppShareUrl(text);
    onLogReminderOpened({ customer_id: cust.id, text, amount_paise: cust.balance, tone });
    window.open(url, '_blank', 'noopener');
  };

  // Bulk queue: one customer at a time, each opened by the owner.
  const startBulkQueue = () => {
    const overdueIds = pendingCustomers.filter((c) => c.daysOverdue >= 7 && canSend(c)).map((c) => c.id);
    setBulkQueue(overdueIds);
    setCurrentQueueIndex(0);
    if (overdueIds.length > 0) {
      setSelectedCustomerId(overdueIds[0]);
    }
  };

  const handleBulkNext = () => {
    if (activeCustomer) {
      handleOpenWhatsApp(activeCustomer);
    }
    if (currentQueueIndex < bulkQueue.length - 1) {
      const nextIdx = currentQueueIndex + 1;
      setCurrentQueueIndex(nextIdx);
      setSelectedCustomerId(bulkQueue[nextIdx]);
    } else {
      setBulkQueue([]);
      setCurrentQueueIndex(0);
    }
  };

  return (
    <div className="space-y-6 ">
      <PageHeader
        icon={BellRing}
        title={t.title}
        subtitle={<>{t.subtitle} · {pick(language, 'WhatsApp khulta hai, bhejna aap dabate hain.', 'WhatsApp opens; you tap send.', 'व्हाट्सऐप खुलता है, भेजना आप दबाते हैं।')}</>}
        actions={
          pendingCustomers.filter((c) => c.daysOverdue >= 7 && canSend(c)).length > 1 ? (
            <button onClick={startBulkQueue} className="ds-btn ds-btn-primary">
              <Users className="w-4 h-4" />
              {pick(language, 'Ek-ek karke reminder', 'Remind one by one', 'एक-एक करके रिमाइंडर')} ({pendingCustomers.filter((c) => c.daysOverdue >= 7 && canSend(c)).length})
            </button>
          ) : undefined
        }
      />
      {shopBestDay.label && (
        <Notice tone="success" icon={Clock}>
          {pick(
            language,
            `Aapke grahak aksar ${shopBestDay.label} (${shopBestDay.time_of_day}) ko payment karte hain — usi din ya ek din pehle yaad dilayein.`,
            `Your customers usually pay on ${shopBestDay.label} (${shopBestDay.time_of_day}) — remind them that day or the day before.`,
            `आपके ग्राहक अक्सर ${shopBestDay.label} को भुगतान करते हैं।`,
          )}
        </Notice>
      )}

      {/* Bulk Queue In-Progress Banner */}
      {bulkQueue.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-amber-900 block">
              {L(`Ek-ek karke bhej rahe hain: ${currentQueueIndex + 1} / ${bulkQueue.length}`, `Sending one by one: ${currentQueueIndex + 1} of ${bulkQueue.length}`, `एक-एक करके भेज रहे हैं: ${currentQueueIndex + 1} / ${bulkQueue.length}`)}
            </span>
            <p className="text-[11px] text-amber-700">
              {L('Grahak', 'Customer', 'ग्राहक')}: <span className="font-bold">{activeCustomer?.name}</span> ({formatPaise(activeCustomer?.balance)})
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleBulkNext}
              className="px-3.5 py-1.5 rounded-xl bg-wa text-brand-900 text-xs font-bold flex items-center gap-1 shadow-xs"
            >
              <span>{L('WhatsApp kholo & agla', 'Open WhatsApp & next', 'व्हाट्सऐप खोलो और अगला')}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              onClick={() => setBulkQueue([])}
              className="text-xs text-gray-500 hover:text-gray-700 px-2"
            >
              {L('Roko', 'Cancel', 'रोकें')}
            </button>
          </div>
        </div>
      )}

      <div className="flex gap-1.5 text-xs">
        {([
          ['udhaar', L('Udhaar reminder', 'Payment reminders', 'उधार रिमाइंडर')],
          ['campaign', L('Offer / Campaign', 'Offers / campaigns', 'ऑफ़र / कैंपेन')],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setView(id)}
            className={`px-4 py-2 rounded-xl font-bold border ${view === id ? 'bg-brand-900 text-white border-brand-900' : 'bg-white text-gray-600 border-line'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {view === 'campaign' ? (
        <CampaignPanel
          profile={profile}
          customers={customers}
          customerBalances={customerBalances}
          campaigns={campaigns}
          onImportContacts={onImportContacts}
          onSave={onSaveCampaign}
          onMarkSent={onMarkCampaignSent}
          onDelete={onDeleteCampaign}
        />
      ) : (
      <>
      {/* Main 2-Pane View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Pane: Customer Selector List (5 cols) */}
        <div className="ds-card lg:col-span-5 p-4 flex flex-col h-[520px]">
          <h3 className="text-xs font-bold text-ink uppercase tracking-wider mb-3 px-1">
            {L(`Udhaar baaki grahak (${pendingCustomers.length})`, `Customers with dues (${pendingCustomers.length})`, `उधार बाकी ग्राहक (${pendingCustomers.length})`)}
          </h3>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {pendingCustomers.map((cust) => {
              const isSelected = cust.id === activeCustomer?.id;
              const isOverdue = cust.daysOverdue >= 30;

              return (
                <div
                  key={cust.id}
                  onClick={() => setSelectedCustomerId(cust.id)}
                  className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between ${
                    isSelected
                      ? 'bg-brand-50 border-emerald-400 shadow-xs ring-1 ring-emerald-300'
                      : 'bg-gray-50/60 border-gray-100 hover:bg-emerald-50/40'
                  }`}
                >
                  <div className="min-w-0 pr-2">
                    <h4 className="text-xs font-extrabold text-ink truncate">{cust.name}</h4>
                    <p className="text-[10px] text-muted">
                      {L(`${cust.daysOverdue} din pehle`, `${cust.daysOverdue} days ago`, `${cust.daysOverdue} दिन पहले`)} • {hasNumber(cust) ? L('Seedha chat khulegi', 'Opens their chat directly', 'सीधा चैट खुलेगा') : L('WhatsApp mein contact chunein', 'Pick the contact in WhatsApp', 'व्हाट्सऐप में कॉन्टैक्ट चुनें')}
                    </p>
                    {bestDays.get(cust.id)?.label && (
                      <p className={`text-[10px] font-bold ${goodDayToday(cust.id) ? 'text-emerald-700' : 'text-muted'}`}>
                        {goodDayToday(cust.id) ? L('✅ Aaj/kal achha din • ', '✅ Good day to ask • ', '✅ आज/कल अच्छा दिन • ') : ''}{L(`Aksar ${dayName(bestDays.get(cust.id)!)} ko chukate`, `Usually pays on ${dayName(bestDays.get(cust.id)!)}`, `अक्सर ${dayName(bestDays.get(cust.id)!)} को चुकाते`)}
                      </p>
                    )}
                  </div>

                  <div className="text-right shrink-0">
                    <span
                      className={`text-xs font-black block ${
                        isOverdue ? 'text-rose-600' : 'text-amber-700'
                      }`}
                    >
                      {formatPaise(cust.balance)}
                    </span>
                    <span
                      className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                        isOverdue ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {isOverdue ? L('30+ din', '30d+ overdue', '30+ दिन') : L(`${cust.daysOverdue} din`, `${cust.daysOverdue}d`, `${cust.daysOverdue} दिन`)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Pane: Message Customizer & Live Preview (7 cols) */}
        <div className="ds-card lg:col-span-7 p-5 flex flex-col justify-between space-y-4">
          {activeCustomer ? (
            <>
              {/* Tone Selector */}
              <div>
                <label className="text-xs font-bold text-ink block mb-2">
                  {L('Reminder ki boli', 'Reminder tone', 'रिमाइंडर का लहजा')}:
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    onClick={() => setTone('polite')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold transition-all border ${
                      tone === 'polite'
                        ? 'bg-brand-900 text-white border-brand-900 shadow-xs'
                        : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    {t.tonePolite}
                  </button>
                  <button
                    onClick={() => setTone('friendly')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold transition-all border ${
                      tone === 'friendly'
                        ? 'bg-brand text-white border-brand shadow-xs'
                        : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    {t.toneFriendly}
                  </button>
                  <button
                    onClick={() => setTone('firm')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold transition-all border ${
                      tone === 'firm'
                        ? 'bg-rose-700 text-white border-rose-700 shadow-xs'
                        : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    {t.toneFirm}
                  </button>
                </div>
              </div>

              {/* Message language (per-shop setting) */}
              <div>
                <label className="text-xs font-bold text-ink block mb-2">{L('Message ki bhasha', 'Message language', 'संदेश की भाषा')}:</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['hinglish', 'hindi', 'english'] as Language[]).map((l) => (
                    <button
                      key={l}
                      onClick={() => setMsgLanguage(l)}
                      className={`py-1.5 px-3 rounded-xl text-xs font-bold border ${
                        msgLanguage === l ? 'bg-brand-900 text-white border-brand-900' : 'bg-gray-50 text-gray-700 border-gray-200'
                      }`}
                    >
                      {l === 'hinglish' ? 'Hinglish' : l === 'hindi' ? 'हिंदी' : 'English'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Built-in or own template */}
              <div className="p-3 rounded-2xl border border-line bg-canvas space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs font-bold text-ink">
                    <input type="checkbox" checked={useCustom} onChange={(e) => setUseCustom(e.target.checked)} disabled={!templateDraft.trim()} />
                    {L('Apna template use karein', 'Use my own template', 'अपना टेम्पलेट इस्तेमाल करें')}
                  </label>
                  <button onClick={() => setIsEditingTemplate((v) => !v)} className="text-xs font-bold text-brand hover:underline">
                    {isEditingTemplate ? L('Band karein', 'Close', 'बंद करें') : L('Template likhein / badlein', 'Write / edit template', 'टेम्पलेट लिखें / बदलें')}
                  </button>
                </div>
                {isEditingTemplate && (
                  <div className="space-y-2">
                    <textarea
                      value={templateDraft}
                      onChange={(e) => setTemplateDraft(e.target.value)}
                      rows={6}
                      className="w-full p-2.5 rounded-xl border border-line-strong text-xs font-devanagari"
                    />
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="text-muted">{L('Daalein', 'Insert', 'डालें')}:</span>
                      {TEMPLATE_PLACEHOLDERS.map((ph) => (
                        <button key={ph} onClick={() => setTemplateDraft((t) => `${t}${t.endsWith(' ') || !t ? '' : ' '}${ph}`)} className="px-2 py-0.5 rounded-full bg-white border border-line-strong font-mono">
                          {ph}
                        </button>
                      ))}
                      <span className="text-muted">{L('*bold* ke liye star lagayein', 'Use *stars* for bold', '*बोल्ड* के लिए स्टार लगाएँ')}</span>
                    </div>
                    <button
                      onClick={() => {
                        onUpdateProfile({ ...profile, reminder_settings: { ...profile.reminder_settings, custom_template: templateDraft, use_custom: true } });
                        setIsEditingTemplate(false);
                      }}
                      disabled={!templateDraft.trim()}
                      className="px-4 py-2 rounded-xl bg-brand-900 text-white text-xs font-bold disabled:opacity-40"
                    >
                      {L('Save karke use karein', 'Save and use', 'सेव करके इस्तेमाल करें')}
                    </button>
                    <p className="text-[10px] text-gray-500">
                      {L('Grahak ka naam ya number template mein nahi jaata (privacy). {pay_link} na ho to link aakhir mein jud jayega.', 'The customer’s name or number never goes into the template (privacy). Without {pay_link}, the link is added at the end.', 'ग्राहक का नाम या नंबर टेम्पलेट में नहीं जाता (प्राइवेसी)। {pay_link} न हो तो लिंक आख़िर में जुड़ जाएगा।')}
                    </p>
                  </div>
                )}
              </div>

              {/* Message Preview Box (WhatsApp Style) */}
              <div className="flex-1 flex flex-col">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-muted">{L('WhatsApp message ka preview', 'WhatsApp message preview', 'व्हाट्सऐप संदेश का प्रीव्यू')}</span>
                  <span className="text-[10px] text-muted flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" /> {L('Sirf rashi, dukaan ka naam aur pay link', 'Only amount, shop name and pay link', 'सिर्फ़ राशि, दुकान का नाम और पे लिंक')}
                  </span>
                </div>

                <WhatsAppBubble text={reminderMessage} />
              </div>

              {/* Action Buttons */}
              <div className="space-y-2 pt-2">
                {!upiOk && (
                  <p className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                    {L('Settings mein sahi UPI ID daaliye (jaise naam@okaxis), tabhi reminder bhej sakte hain.', 'Add a valid UPI ID in Settings (e.g. name@okaxis) to send reminders.', 'सेटिंग्स में सही UPI ID डालिए (जैसे naam@okaxis), तभी रिमाइंडर भेज सकते हैं।')}
                  </p>
                )}
                {upiOk && !hasNumber(activeCustomer) && (
                  <p className="text-[11px] text-muted bg-gray-50 border border-gray-200 rounded-lg p-2">
                    {L('Is grahak ka number save nahi hai: WhatsApp khulega aur aap contact khud chunenge. Seedha chat ke liye Khata mein grahak ki sehmati se "+ Number jodein".', 'No number saved for this customer: WhatsApp opens and you pick the contact. For a direct chat, add their number in Khata with their consent.', 'इस ग्राहक का नंबर सेव नहीं है: व्हाट्सऐप खुलेगा और आप कॉन्टैक्ट ख़ुद चुनेंगे। सीधे चैट के लिए खाते में ग्राहक की सहमति से "+ नंबर जोड़ें"।')}
                  </p>
                )}
                <button
                  onClick={() => handleOpenWhatsApp(activeCustomer)}
                  disabled={!canSend(activeCustomer)}
                  className="w-full py-3.5 px-4 rounded-xl bg-wa hover:bg-wa-dark text-brand-900 font-black text-sm flex items-center justify-center gap-2 shadow-md active:scale-98 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Send className="w-4 h-4 fill-brand-900" />
                  <span>{hasNumber(activeCustomer) ? t.btnSendWhatsApp : `${t.btnSendWhatsApp} ${L('(contact chunein)', '(pick contact)', '(कॉन्टैक्ट चुनें)')}`}</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-70" />
                </button>

                <button
                  onClick={() => onOpenUpiQr(activeCustomer.name, activeCustomer.balance)}
                  className="w-full py-2.5 px-3 rounded-xl bg-gray-50 hover:bg-emerald-50 text-brand-900 font-bold text-xs flex items-center justify-center gap-1.5 border border-line-strong"
                >
                  <QrCode className="w-4 h-4" />
                  <span>{L('UPI QR dikhayein', 'Show UPI QR', 'UPI QR दिखाएँ')}</span>
                </button>
              </div>
            </>
          ) : (
            <div className="h-full flex items-center justify-center text-center p-8 text-gray-400 text-xs">
              {L('Koi bhi pending grahak select karein.', 'Select a customer with dues.', 'कोई भी बाकी वाला ग्राहक चुनें।')}
            </div>
          )}
        </div>
      </div>

      </>
      )}

      {/* Reminder History Log */}
      <div className="ds-card p-5">
        <div className="flex items-center gap-2 mb-3">
          <History className="w-4 h-4 text-brand" />
          <h3 className="text-sm font-extrabold text-ink">{t.reminderHistory}</h3>
        </div>

        <div className="space-y-2">
          {reminders.slice(0, 5).map((log) => (
            <div
              key={log.id}
              className="p-3 rounded-xl bg-gray-50 border border-gray-100 flex items-start justify-between gap-3 text-xs"
            >
              <div className="min-w-0 flex-1">
                <span className="font-bold text-ink break-words">
                  {customers.find((c) => c.id === log.customer_id)?.name ?? L('Grahak', 'Customer', 'ग्राहक')}
                </span>
                <span className="text-gray-400 text-[10px] ml-2">
                  ({formatRelativeDate(log.link_opened_at, language)})
                </span>
                <p className="text-[11px] text-gray-500 truncate mt-0.5">"{log.text.replace(/\s+/g, ' ').substring(0, 60)}…"</p>
              </div>

              <div className="text-right shrink-0">
                <span className="font-bold text-rose-600 block whitespace-nowrap">{formatPaise(log.amount_paise)}</span>
                <span className="inline-block mt-1 whitespace-nowrap text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-line">
                  {L('WhatsApp khola', 'WhatsApp opened', 'व्हाट्सऐप खोला')}
                </span>
              </div>
            </div>
          ))}

          {reminders.length === 0 && (
            <p className="text-xs text-gray-400 italic text-center py-4">
              {L('Abhi tak koi reminder nahi khola gaya.', 'No reminders opened yet.', 'अभी तक कोई रिमाइंडर नहीं खोला गया।')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
