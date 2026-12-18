/**
 * Extra tools in a customer's detail view:
 *  - Statement link: the customer sees their own entries and balance (fewer "maine to de diya tha" disputes).
 *  - WhatsApp receipts after each entry, only with the customer's consent.
 *  - Credit limit: the app suggests one from the repayment record; the owner decides.
 */
import React, { useMemo, useState } from 'react';
import { Link2, Copy, Check, Send, RefreshCw, Receipt, Gauge, Ban, Megaphone } from 'lucide-react';
import type { Customer, ShopProfile, Transaction } from '../../types';
import { formatPaise, paiseToUpiAmount, parseRupeeInput } from '../../lib/money';
import { newStatementKey, statementUrl } from '../../lib/statement';
import { buildStatementMessage, createWhatsAppShareUrl, createWhatsAppUrl } from '../../lib/reminders';
import { creditLimitReason, suggestCreditLimit } from '../../lib/customerInsights';
import { useLang } from '../../lib/i18n';
import { useL } from '../../lib/i18n';

type Patch = Partial<Pick<Customer, 'receipts_opt_in' | 'statement_key' | 'credit_limit_paise' | 'marketing_opt_in'>>;

interface Props {
  customer: Customer;
  profile: ShopProfile;
  mode: 'shop' | 'demo';
  transactions: Transaction[]; // this customer's entries
  score: number;
  onPatch: (updates: Patch) => void;
}

export function customerStatementUrl(profile: ShopProfile, customer: Customer): string | null {
  return customer.statement_key ? statementUrl(window.location.origin, profile.id, customer.id, customer.statement_key) : null;
}

export const CustomerExtras: React.FC<Props> = ({ customer, profile, mode, transactions, score, onPatch }) => {
  const [copied, setCopied] = useState(false);
  const L = useL();
  const lang = useLang();
  const [limitInput, setLimitInput] = useState(
    customer.credit_limit_paise ? paiseToUpiAmount(customer.credit_limit_paise) : '',
  );
  const suggestion = useMemo(() => suggestCreditLimit(transactions, score), [transactions, score]);
  const url = customerStatementUrl(profile, customer);
  const hasPhone = Boolean(customer.phone && customer.consent_given_at);

  const share = () => {
    if (!url) return;
    const text = buildStatementMessage({ shopName: profile.name, url, language: profile.reminder_settings.language });
    const wa = (hasPhone && createWhatsAppUrl(customer.phone, text)) || createWhatsAppShareUrl(text);
    window.open(wa, '_blank', 'noopener');
  };

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      prompt(L('Link copy karein:', 'Copy the link:', 'लिंक कॉपी करें:'), url);
    }
  };

  const saveLimit = (e: React.FormEvent) => {
    e.preventDefault();
    const p = limitInput.trim() ? parseRupeeInput(limitInput) : null;
    onPatch({ credit_limit_paise: p && p > 0 ? p : null });
  };

  const box = 'p-3 rounded-2xl border border-line bg-white text-xs space-y-2';

  return (
    <div className="space-y-3">
      {/* Statement link */}
      <div className={box}>
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-ink flex items-center gap-1">
            <Link2 className="w-3.5 h-3.5 text-brand" /> {L('Grahak ka khata link', 'Customer statement link', 'ग्राहक का खाता लिंक')}
          </span>
          {url && (
            <button
              onClick={() => {
                if (confirm(L('Link band karein? Grahak purana link nahi khol payega.', 'Turn the link off? The customer will not be able to open the old link.', 'लिंक बंद करें? ग्राहक पुराना लिंक नहीं खोल पाएगा।'))) onPatch({ statement_key: null });
              }}
              className="text-rose-600 font-bold hover:underline flex items-center gap-1"
            >
              <Ban className="w-3 h-3" /> {L('Band karein', 'Turn off', 'बंद करें')}
            </button>
          )}
        </div>
        <p className="text-[11px] text-gray-500">
          {L(
            'Grahak apni saari entries aur baaki khud dekh sakta hai (sirf dekhna, badalna nahi). "Maine to de diya tha" wale jhagde kam hote hain. Grahak se poochh kar hi bhejein.',
            'The customer can see all their entries and balance (view only). Fewer "but I already paid" disputes. Send only with their OK.',
            'ग्राहक अपनी सारी एंट्री और बाकी ख़ुद देख सकता है (सिर्फ़ देखना, बदलना नहीं)। "मैंने तो दे दिया था" वाले झगड़े कम होते हैं। ग्राहक से पूछकर ही भेजें।',
          )}
        </p>
        {mode === 'demo' ? (
          <p className="text-[11px] font-bold text-amber-800">{L('Yeh feature login karne par chalta hai (khata server par hona chahiye).', 'This works after login (the ledger must be on the server).', 'यह फ़ीचर लॉगिन करने पर चलता है (खाता सर्वर पर होना चाहिए)।')}</p>
        ) : url ? (
          <>
            <p className="font-mono text-[10px] break-all bg-gray-50 border border-gray-100 rounded-lg p-2">{url}</p>
            <div className="grid grid-cols-3 gap-2">
              <button onClick={share} className="py-2 rounded-xl bg-wa text-brand-900 font-bold flex items-center justify-center gap-1">
                <Send className="w-3.5 h-3.5" /> WhatsApp
              </button>
              <button onClick={copy} className="py-2 rounded-xl bg-gray-100 font-bold flex items-center justify-center gap-1">
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copied ? L('Copy ho gaya', 'Copied', 'कॉपी हो गया') : L('Copy', 'Copy', 'कॉपी')}
              </button>
              <button
                onClick={() => {
                  if (confirm(L('Naya link banayein? Purana link band ho jayega.', 'Make a new link? The old link stops working.', 'नया लिंक बनाएँ? पुराना लिंक बंद हो जाएगा।'))) onPatch({ statement_key: newStatementKey() });
                }}
                className="py-2 rounded-xl bg-gray-100 font-bold flex items-center justify-center gap-1"
                title={L('Naya link (purana band)', 'New link (old one stops)', 'नया लिंक (पुराना बंद)')}
              >
                <RefreshCw className="w-3.5 h-3.5" /> {L('Naya', 'New', 'नया')}
              </button>
            </div>
          </>
        ) : (
          <button
            onClick={() => onPatch({ statement_key: newStatementKey() })}
            className="w-full py-2 rounded-xl bg-brand-900 text-white font-bold"
          >
            {L('Link banayein', 'Create link', 'लिंक बनाएँ')}
          </button>
        )}
      </div>

      {/* Receipts */}
      <div className={box}>
        <label className={`flex items-start gap-2 ${hasPhone ? '' : 'opacity-50'}`}>
          <input
            type="checkbox"
            disabled={!hasPhone}
            checked={Boolean(customer.receipts_opt_in)}
            onChange={(e) => onPatch({ receipts_opt_in: e.target.checked })}
            className="mt-0.5"
          />
          <span>
            <span className="font-bold text-ink flex items-center gap-1">
              <Receipt className="w-3.5 h-3.5 text-brand" /> {L('Har entry ke baad WhatsApp receipt', 'WhatsApp receipt after every entry', 'हर एंट्री के बाद व्हाट्सऐप रसीद')}
            </span>
            <span className="text-[11px] text-gray-500 block">
              {hasPhone
                ? L('Sirf tab tick karein jab grahak ne receipt lene ki haan kahi ho. Entry save hone par "Receipt bhejein" button aayega; bhejna aap dabayenge.', 'Tick only if the customer agreed to receipts. After each entry a "Send receipt" button appears; you press send.', 'सिर्फ़ तब टिक करें जब ग्राहक ने रसीद लेने की हाँ कही हो। एंट्री सेव होने पर "रसीद भेजें" बटन आएगा; भेजना आप दबाएँगे।')
                : L('Pehle grahak ki sehmati se phone number jodein.', 'First add a phone number with the customer’s consent.', 'पहले ग्राहक की सहमति से फ़ोन नंबर जोड़ें।')}
            </span>
          </span>
        </label>
      </div>

      {/* Offers / promotions (separate consent) */}
      <div className={box}>
        <label className={`flex items-start gap-2 ${hasPhone ? '' : 'opacity-50'}`}>
          <input
            type="checkbox"
            disabled={!hasPhone}
            checked={Boolean(customer.marketing_opt_in)}
            onChange={(e) => onPatch({ marketing_opt_in: e.target.checked })}
            className="mt-0.5"
          />
          <span>
            <span className="font-bold text-ink flex items-center gap-1">
              <Megaphone className="w-3.5 h-3.5 text-brand" /> {L('Offers ke message (campaign)', 'Offer messages (campaigns)', 'ऑफ़र के संदेश (कैंपेन)')}
            </span>
            <span className="text-[11px] text-gray-500 block">
              {hasPhone
                ? L('Sirf tab tick karein jab grahak ne offers/naye stock ke message lene ki haan kahi ho. "STOP" kahe to hata dein.', 'Tick only if the customer agreed to offer messages. Remove them if they say "STOP".', 'सिर्फ़ तब टिक करें जब ग्राहक ने ऑफ़र/नए स्टॉक के संदेश लेने की हाँ कही हो। "STOP" कहे तो हटा दें।')
                : L('Pehle grahak ki sehmati se phone number jodein.', 'First add a phone number with the customer’s consent.', 'पहले ग्राहक की सहमति से फ़ोन नंबर जोड़ें।')}
            </span>
          </span>
        </label>
      </div>

      {/* Credit limit */}
      <div className={box}>
        <span className="font-bold text-ink flex items-center gap-1">
          <Gauge className="w-3.5 h-3.5 text-brand" /> {L('Udhaar ki seema', 'Credit limit', 'उधार की सीमा')}
        </span>
        {suggestion.limit_paise ? (
          <p className="text-[11px] text-gray-600">
            {L('Sujhaav', 'Suggested', 'सुझाव')}: <span className="font-black text-brand-900">{formatPaise(suggestion.limit_paise)}</span> — {creditLimitReason(suggestion, lang)}{' '}
            <span className="text-gray-400">{L('Faisla aapka.', 'Your call.', 'फ़ैसला आपका।')}</span>
          </p>
        ) : (
          <p className="text-[11px] text-gray-500">{creditLimitReason(suggestion, lang)}</p>
        )}
        <form onSubmit={saveLimit} className="flex gap-2">
          <input
            inputMode="decimal"
            value={limitInput}
            onChange={(e) => setLimitInput(e.target.value)}
            placeholder={L('Apni seema (₹), khali = koi seema nahi', 'Your limit (₹), empty = no limit', 'अपनी सीमा (₹), खाली = कोई सीमा नहीं')}
            className="flex-1 p-2 rounded-lg border border-line-strong"
          />
          {suggestion.limit_paise && (
            <button type="button" onClick={() => setLimitInput(paiseToUpiAmount(suggestion.limit_paise!))} className="px-2 rounded-lg bg-gray-100 font-bold">
              {L('Sujhaav lo', 'Use suggestion', 'सुझाव लें')}
            </button>
          )}
          <button type="submit" className="px-3 rounded-lg bg-brand-900 text-white font-bold">{L('Save', 'Save', 'सेव')}</button>
        </form>
        {customer.credit_limit_paise ? (
          <p className="text-[11px] text-brand font-bold">{L(`Abhi ki seema: ${formatPaise(customer.credit_limit_paise)}. Isse upar udhaar par chetavni dikhegi.`, `Current limit: ${formatPaise(customer.credit_limit_paise)}. You will be warned above this.`, `अभी की सीमा: ${formatPaise(customer.credit_limit_paise)}। इससे ऊपर उधार पर चेतावनी दिखेगी।`)}</p>
        ) : null}
      </div>
    </div>
  );
};
