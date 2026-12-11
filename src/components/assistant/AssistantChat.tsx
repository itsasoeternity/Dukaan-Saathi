import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Mic,
  Send,
  Camera,
  Check,
  CheckCheck,
  X,
  Edit2,
  CheckCircle2,
  Sparkles,
  StopCircle,
  Volume2,
  AlertTriangle,
  History,
  SquarePen,
  Trash2,
} from 'lucide-react';
import {
  AiParsedKhata,
  ChatMessage,
  Customer,
  Language,
  Product,
  ShelfScan,
  ShopProfile,
  TransactionType,
} from '../../types';
import type { NewCustomer, NewTransaction } from '../../hooks/useLedger';
import type { RangeSummary } from '../../lib/ledger';
import { formatPaise, parseRupeeInput, paiseToUpiAmount } from '../../lib/money';
import { formatTime } from '../../utils/formatters';
import { translations } from '../../utils/translations';
import { parseKhataMessage, analyzeShelfImage } from '../../services/api';
import { preparePhoto } from '../../lib/image';
import { useAudioRecorder } from '../../hooks/useAudioRecorder';
import { buildReceiptMessage, createWhatsAppUrl } from '../../lib/reminders';
import { statementUrl } from '../../lib/statement';
import { useChatHistory } from '../../hooks/useChatHistory';
import { BUSINESS_CATEGORIES, SELF_CATEGORIES } from '../khata/ExpenseBook';
import { formatRelativeDate } from '../../utils/formatters';
import { pick } from '../../lib/i18n';
import { categoryLabel } from '../../lib/categoryLabels';

interface AssistantChatProps {
  profile: ShopProfile;
  language: Language;
  customers: Customer[];
  customerBalances: Map<string, { balance: number; lastTxDate?: string }>;
  todaySummary: RangeSummary;
  catalog: Product[];
  previousScanNotes?: string;
  onAddTransaction: (tx: NewTransaction) => unknown;
  onAddCustomer: (customer: NewCustomer) => Customer;
  onAddScan: (scan: Pick<ShelfScan, 'image_ref' | 'overall_notes' | 'quality_warning' | 'detected_items'>) => ShelfScan;
  externalVoiceTrigger?: boolean;
  onResetVoiceTrigger?: () => void;
}

/** Editable state of a "Sahi hai?" card. Nothing is saved until the owner confirms it. */
interface Draft {
  type: TransactionType;
  customerId: string; // '' = not chosen, '__new__' = create new customer
  newCustomerName: string;
  amountInput: string; // rupees as typed
  note: string;
  /** expense drafts: shop or the owner's own, and category */
  book?: 'business' | 'self';
  category?: string;
}

/** Entries that are not tied to a customer. */
const noCustomer = (t: TransactionType) => t === 'sale' || t === 'expense';

const NEW_CUSTOMER = '__new__';

function draftFromParsed(p: AiParsedKhata): Draft {
  const type: TransactionType =
    p.intent === 'add_payment' ? 'payment' : p.intent === 'add_sale' ? 'sale' : p.intent === 'add_expense' ? 'expense' : 'credit';
  return {
    book: p.expense_book,
    category: p.expense_category,
    type,
    customerId: p.matched_customer_id ?? '',
    newCustomerName: p.matched_customer_id ? '' : p.customer_name,
    amountInput: p.amount_paise !== null ? paiseToUpiAmount(p.amount_paise) : '',
    note: p.items_note ?? '',
  };
}

export const AssistantChat: React.FC<AssistantChatProps> = ({
  profile,
  language,
  customers,
  customerBalances,
  todaySummary,
  catalog,
  previousScanNotes,
  onAddTransaction,
  onAddCustomer,
  onAddScan,
  externalVoiceTrigger,
  onResetVoiceTrigger,
}) => {
  const t = translations[language].assistant;
  const L = (h: string, e: string, hi?: string) => pick(language, h, e, hi);

  const makeWelcome = useCallback(
    (): ChatMessage => ({
      id: `msg-welcome-${Date.now()}`,
      sender: 'bot',
      timestamp: new Date().toISOString(),
      text:
        language === 'hindi'
          ? 'नमस्ते! मैं आपका दुकान साथी हूँ। बोलकर या लिखकर उधार, जमा या बिक्री बताइए। हर एंट्री आपकी पुष्टि के बाद ही सेव होगी।'
          : language === 'english'
            ? 'Hello! I am Dukaan Saathi. Speak or type a credit, payment or sale. Nothing is saved until you confirm it.'
            : 'Namaste! Main aapka Dukaan Saathi hoon. Boliye ya likhiye, jaise "Sharma ji ko 500 udhaar" ya "Sunita ji ne 300 diye". Har entry aapke "Sahi hai" ke baad hi save hogi.',
      status: 'read',
    }),
    [language],
  );
  // Chats live in browser storage, so they survive switching tabs and reloads; old chats are in the history panel.
  const { conversations, activeId, messages, drafts, setMessages, setDrafts, newChat, openChat, deleteChat } =
    useChatHistory<Draft>(makeWelcome);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [inputText, setInputText] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { isRecording, recordingDuration, audioLevels, speechTranscript, startRecording, stopRecording, cancelRecording } =
    useAudioRecorder();

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isRecording, isProcessing]);

  useEffect(() => {
    if (externalVoiceTrigger && !isRecording) {
      handleToggleRecording();
      onResetVoiceTrigger?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalVoiceTrigger]);

  const pushBot = (text: string, extra: Partial<ChatMessage> = {}) => {
    setMessages((prev) => [
      ...prev,
      { id: `bot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, sender: 'bot', timestamp: new Date().toISOString(), text, status: 'read', ...extra },
    ]);
  };

  const customerName = (id: string | null) => customers.find((c) => c.id === id)?.name ?? null;
  /** Two customers with the same name are told apart by their note ("paras (near shop)"). */
  const customerLabel = (c: Customer) => {
    const twins = customers.filter((x) => x.name.trim().toLowerCase() === c.name.trim().toLowerCase()).length > 1;
    return twins && c.note ? `${c.name} (${c.note})` : c.name;
  };

  const handleParsedResponse = (parsed: AiParsedKhata, entrySource: 'voice' | 'text') => {
    if (parsed.intent === 'add_credit' || parsed.intent === 'add_payment' || parsed.intent === 'add_sale' || parsed.intent === 'add_expense') {
      const id = `card-${Date.now()}`;
      setDrafts((prev) => ({ ...prev, [id]: draftFromParsed(parsed) }));
      setMessages((prev) => [
        ...prev,
        { id, sender: 'bot', timestamp: new Date().toISOString(), text: parsed.bot_reply_text, parsedKhata: parsed, entrySource, confirmed: false, status: 'read' },
      ]);
      // If the parser is unsure, open the card in edit mode straight away.
      if (parsed.needs_clarification) setEditingCardId(id);
      return;
    }

    if (parsed.intent === 'query_balance') {
      const name = customerName(parsed.matched_customer_id);
      if (name && parsed.matched_customer_id) {
        const bal = customerBalances.get(parsed.matched_customer_id)?.balance ?? 0;
        pushBot(
          language === 'english'
            ? `${name} owes ${formatPaise(bal)}.`
            : language === 'hindi'
              ? `${name} का कुल बाकी ${formatPaise(bal)} है।`
              : `${name} ka kul baaki ${formatPaise(bal)} hai.`,
        );
      } else {
        pushBot(parsed.clarification_question ?? parsed.bot_reply_text);
      }
      return;
    }

    if (parsed.intent === 'list_overdue') {
      const pending = customers
        .map((c) => ({ c, bal: customerBalances.get(c.id)?.balance ?? 0 }))
        .filter((x) => x.bal > 0)
        .sort((a, b) => b.bal - a.bal)
        .slice(0, 8);
      pushBot(
        pending.length
          ? `${L('Udhaar baaki', 'Dues pending', 'उधार बाकी')}:\n${pending.map((x) => `• ${x.c.name}: ${formatPaise(x.bal)}`).join('\n')}`
          : L('Kisi ka udhaar baaki nahi hai. 🎉', 'Nobody owes you anything. 🎉', 'किसी का उधार बाकी नहीं है। 🎉'),
      );
      return;
    }

    if (parsed.intent === 'summary') {
      pushBot(
        `${L('Aaj ka hisaab', "Today's summary", 'आज का हिसाब')}:\n• ${L('Bikri', 'Sales', 'बिक्री')}: ${formatPaise(todaySummary.sales_paise)}\n• ${L('Naya udhaar', 'New credit', 'नया उधार')}: ${formatPaise(todaySummary.credit_given_paise)}\n• ${L('Vasooli', 'Collected', 'वसूली')}: ${formatPaise(todaySummary.recovered_paise)}`,
      );
      return;
    }

    pushBot(parsed.bot_reply_text);
  };

  const handleToggleRecording = async () => {
    if (isRecording) {
      try {
        setIsProcessing(true);
        const recording = await stopRecording();
        setMessages((prev) => [
          ...prev,
          {
            id: `usr-${Date.now()}`,
            sender: 'user',
            timestamp: new Date().toISOString(),
            audioBlobUrl: URL.createObjectURL(recording.blob),
            audioDuration: recording.duration,
            text: recording.transcript ? `🎤 "${recording.transcript}"` : `🎤 ${L('Voice note', 'Voice note', 'वॉइस नोट')}`,
            status: 'sent',
          },
        ]);
        const parsed = await parseKhataMessage({
          audioBase64: recording.base64,
          audioMimeType: recording.mimeType,
          text: recording.transcript,
          customers,
          language,
        });
        handleParsedResponse(parsed, 'voice');
      } catch {
        pushBot(L('Awaaz record nahi ho payi. Dobara koshish karein ya type karein.', 'Could not record audio. Try again or type instead.', 'आवाज़ रिकॉर्ड नहीं हो पाई। दोबारा कोशिश करें या टाइप करें।'));
      } finally {
        setIsProcessing(false);
      }
    } else {
      try {
        setMicError(null);
        await startRecording();
      } catch {
        setMicError(L('Microphone ki permission nahi mili. Browser settings mein allow karein, ya type karein.', 'Microphone permission was denied. Allow it in browser settings, or type instead.', 'माइक्रोफ़ोन की अनुमति नहीं मिली। ब्राउज़र सेटिंग्स में अनुमति दें, या टाइप करें।'));
      }
    }
  };

  const handleSendText = async (textToSend?: string) => {
    const text = (textToSend ?? inputText).trim();
    if (!text || isProcessing) return;
    setInputText('');
    setMessages((prev) => [...prev, { id: `usr-${Date.now()}`, sender: 'user', timestamp: new Date().toISOString(), text, status: 'sent' }]);
    setIsProcessing(true);
    try {
      handleParsedResponse(await parseKhataMessage({ text, customers, language }), 'text');
    } finally {
      setIsProcessing(false);
    }
  };

  const updateDraft = (id: string, patch: Partial<Draft>) =>
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  /** Why the card cannot be saved yet (null = ready). */
  const draftProblem = (d: Draft): string | null => {
    const paise = parseRupeeInput(d.amountInput);
    if (paise === null || paise <= 0) return L('Rashi daaliye', 'Enter the amount', 'राशि डालिए');
    if (!noCustomer(d.type)) {
      if (!d.customerId) return L('Grahak chuniye', 'Choose a customer', 'ग्राहक चुनिए');
      if (d.customerId === NEW_CUSTOMER && !d.newCustomerName.trim()) return L('Naye grahak ka naam likhiye', 'Type the new customer name', 'नए ग्राहक का नाम लिखिए');
    }
    return null;
  };

  /** Owner tapped "Haan, sahi hai": the only place a voice/text entry is saved. */
  const handleConfirmSave = (msg: ChatMessage) => {
    const d = drafts[msg.id];
    if (!d || draftProblem(d)) return;
    const amount_paise = parseRupeeInput(d.amountInput)!;

    let customerId: string | null = null;
    let name = L('Counter', 'Counter', 'काउंटर');
    if (!noCustomer(d.type)) {
      if (d.customerId === NEW_CUSTOMER) {
        // No phone number is stored for customers created by voice, so no consent is needed yet.
        const created = onAddCustomer({ name: d.newCustomerName.trim(), phone: '', note: L('Voice entry se add kiya', 'Added by voice entry', 'वॉइस एंट्री से जोड़ा'), consent_given_at: null });
        customerId = created.id;
        name = created.name;
      } else {
        customerId = d.customerId;
        name = customerName(customerId) ?? L('Grahak', 'Customer', 'ग्राहक');
      }
    }

    // Accuracy from real use: which fields did the owner have to fix?
    let parse_fixed: Array<'type' | 'customer' | 'amount'> | undefined;
    if (msg.parsedKhata) {
      const orig = draftFromParsed(msg.parsedKhata);
      parse_fixed = [];
      if (orig.type !== d.type) parse_fixed.push('type');
      if (!noCustomer(d.type)) {
        const custFixed = orig.customerId ? d.customerId !== orig.customerId : d.customerId !== NEW_CUSTOMER;
        if (custFixed) parse_fixed.push('customer');
      }
      if (parseRupeeInput(orig.amountInput) !== amount_paise) parse_fixed.push('amount');
    }

    onAddTransaction({
      customer_id: customerId,
      type: d.type,
      amount_paise,
      ...(parse_fixed ? { parse_fixed } : {}),
      note: d.note.trim() || (d.type === 'credit' ? L('Udhaar saman', 'Goods on credit', 'उधार सामान') : d.type === 'payment' ? L('Payment jama', 'Payment received', 'भुगतान जमा') : d.type === 'expense' ? categoryLabel(d.category ?? 'Other', language) : L('Counter bikri', 'Counter sale', 'काउंटर बिक्री')),
      source: msg.entrySource ?? 'text',
      ...(d.type === 'expense' ? { book: d.book ?? 'business', category: d.category ?? 'Other' } : {}),
    });

    setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, confirmed: true } : m)));
    setEditingCardId(null);

    if (d.type === 'expense') {
      pushBot(
        `✅ ${formatPaise(amount_paise)} ${
          d.book === 'self'
            ? L('aapke apne (Self) kharche mein likh diya', 'added to your personal expenses', 'आपके अपने ख़र्चे में लिख दिया')
            : L('dukaan ke kharche mein likh diya', 'added to shop expenses', 'दुकान के ख़र्चे में लिख दिया')
        } (${categoryLabel(d.category ?? 'Other', language)}).`,
      );
    } else if (d.type === 'sale') {
      pushBot(
        `✅ ${formatPaise(amount_paise)} ${L('aaj ki bikri mein jod diya. Aaj ki kul bikri', "added to today's sales. Today's total", 'आज की बिक्री में जोड़ दिया। आज की कुल बिक्री')}: ${formatPaise(todaySummary.sales_paise + amount_paise)}.`,
      );
    } else {
      const before = customerId ? customerBalances.get(customerId)?.balance ?? 0 : 0;
      const after = d.type === 'credit' ? before + amount_paise : before - amount_paise;
      pushBot(
        d.type === 'credit'
          ? L(`✅ ${name} ke khate mein ${formatPaise(amount_paise)} udhaar likh diya. Naya baaki: ${formatPaise(after)}.`, `✅ ${formatPaise(amount_paise)} credit added for ${name}. New balance: ${formatPaise(after)}.`, `✅ ${name} के खाते में ${formatPaise(amount_paise)} उधार लिख दिया। नया बाकी: ${formatPaise(after)}।`)
          : L(`✅ ${name} ke khate mein ${formatPaise(amount_paise)} jama ho gaya. Naya baaki: ${formatPaise(after)}.`, `✅ ${formatPaise(amount_paise)} payment received from ${name}. New balance: ${formatPaise(after)}.`, `✅ ${name} के खाते में ${formatPaise(amount_paise)} जमा हो गया। नया बाकी: ${formatPaise(after)}।`),
        customerId && (d.type === 'credit' || d.type === 'payment') ? { receipt: { customerId, type: d.type, amountPaise: amount_paise, balancePaise: after } } : {},
      );
    }
  };

  const handleCancelCard = (id: string) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, cancelled: true } : m)));
    setEditingCardId(null);
  };

  const handleShelfPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsProcessing(true);
    try {
      const photo = await preparePhoto(file);
      setMessages((prev) => [
        ...prev,
        { id: `usr-img-${Date.now()}`, sender: 'user', timestamp: new Date().toISOString(), imagePreviewUrl: photo.thumbnail, text: `📸 ${L('Shelf photo', 'Shelf photo', 'शेल्फ़ फ़ोटो')}`, status: 'sent' },
      ]);
      const analysis = await analyzeShelfImage({
        imageBase64: photo.upload.split(',')[1],
        imageMimeType: 'image/jpeg',
        catalog,
        previousScanSummary: previousScanNotes,
      });
      if (analysis.error) {
        pushBot(`⚠️ ${analysis.error}`);
        return;
      }
      if (analysis.products.length > 0) {
        onAddScan({
          image_ref: photo.thumbnail,
          overall_notes: analysis.overall_notes,
          quality_warning: analysis.image_quality_warning ?? null,
          detected_items: analysis.products,
        });
      }
      const flagged = analysis.products.filter((p) => p.status === 'out' || p.status === 'low');
      let reply = analysis.overall_notes || L('Photo check ho gayi.', 'Photo checked.', 'फ़ोटो जाँच ली।');
      if (analysis.image_quality_warning) reply = `⚠️ ${analysis.image_quality_warning}\n\n${reply}`;
      if (flagged.length) {
        reply += `\n\n*${L('Khatam / kam stock', 'Out / low stock', 'ख़त्म / कम स्टॉक')}:*\n${flagged.map((p) => `• ${p.name}: ${p.status === 'out' ? L('KHATAM', 'OUT', 'ख़त्म') : L('KAM', 'LOW', 'कम')}`).join('\n')}`;
        reply += `\n\n${L('Reorder list Stock tab mein banayein.', 'Make the reorder list in the Stock tab.', 'रीऑर्डर लिस्ट स्टॉक टैब में बनाएँ।')}`;
      }
      pushBot(reply);
    } catch {
      pushBot(L('⚠️ Photo process nahi hui. Dobara koshish karein.', '⚠️ Could not process the photo. Please try again.', '⚠️ फ़ोटो प्रोसेस नहीं हुई। दोबारा कोशिश करें।'));
    } finally {
      setIsProcessing(false);
    }
  };

  const sortedCustomerOptions = (p: AiParsedKhata) => {
    const suggested = p.candidate_customer_ids
      .map((id) => customers.find((c) => c.id === id))
      .filter((c): c is Customer => Boolean(c));
    const rest = customers.filter((c) => !p.candidate_customer_ids.includes(c.id)).sort((a, b) => a.name.localeCompare(b.name));
    return { suggested, rest };
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-12rem)] min-h-[460px] lg:h-[calc(100dvh-8rem)] max-w-4xl mx-auto bg-surface-2 rounded-[20px] overflow-hidden shadow-[var(--shadow-card)] border border-line relative">
      <div className="bg-white text-ink px-4 py-3 flex items-center justify-between border-b border-line">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-brand-900 to-brand text-white flex items-center justify-center shadow-sm">
            <Sparkles className="w-5 h-5 fill-current" />
          </div>
          <div>
            <h3 className="font-extrabold text-sm tracking-tight">{t.title}</h3>
            <div className="flex items-center gap-1.5 text-[11px] text-muted">
              <span className="w-2 h-2 rounded-full bg-brand-400" />
              <span>{L('AI · awaaz, text aur photo', 'AI · voice, text & photo', 'AI · आवाज़, टेक्स्ट और फ़ोटो')}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              newChat();
              setEditingCardId(null);
              setIsHistoryOpen(false);
            }}
            className="ds-icon-btn"
            title={L('Naya chat', 'New chat', 'नया चैट')}
            aria-label={L('Naya chat', 'New chat', 'नया चैट')}
          >
            <SquarePen className="w-5 h-5" />
          </button>
          <button
            onClick={() => setIsHistoryOpen((v) => !v)}
            className={`ds-icon-btn ${isHistoryOpen ? 'bg-brand-50 text-brand-900' : ''}`}
            title={L('Purane chat', 'Past chats', 'पुराने चैट')}
            aria-label={L('Purane chat', 'Past chats', 'पुराने चैट')}
          >
            <History className="w-5 h-5" />
          </button>
          <button onClick={() => fileInputRef.current?.click()} className="ds-icon-btn" title={L('Shelf photo bhejein', 'Send shelf photo', 'शेल्फ़ फ़ोटो भेजें')}>
            <Camera className="w-5 h-5" />
          </button>
        </div>
        <input type="file" ref={fileInputRef} accept="image/*" capture="environment" className="hidden" onChange={handleShelfPhotoUpload} />
      </div>

      {isHistoryOpen && (
        <div className="absolute inset-x-0 top-[64px] bottom-0 z-20 flex">
          <div className="w-full sm:w-80 bg-white border-r border-line shadow-xl flex flex-col">
            <div className="p-3 border-b border-line flex items-center justify-between">
              <span className="text-xs font-extrabold text-brand-900 uppercase tracking-wider">{L('Purane chat', 'Past chats', 'पुराने चैट')}</span>
              <button
                onClick={() => {
                  newChat();
                  setEditingCardId(null);
                  setIsHistoryOpen(false);
                }}
                className="text-xs font-bold text-brand flex items-center gap-1 hover:underline"
              >
                <SquarePen className="w-3.5 h-3.5" /> {L('Naya chat', 'New chat', 'नया चैट')}
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {conversations
                .filter((c) => c.id === activeId || c.messages.some((m) => m.sender === 'user'))
                .map((c) => (
                  <div
                    key={c.id}
                    className={`group flex items-center gap-2 p-2.5 rounded-xl cursor-pointer ${
                      c.id === activeId ? 'bg-brand-50' : 'hover:bg-gray-50'
                    }`}
                    onClick={() => {
                      openChat(c.id);
                      setEditingCardId(null);
                      setIsHistoryOpen(false);
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-ink truncate">{c.title}</p>
                      <p className="text-[10px] text-muted">
                        {formatRelativeDate(c.updated_at, language)} • {c.messages.filter((m) => m.sender === 'user').length} message
                      </p>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirm(L('Yeh chat delete karein? (Khate ki entries delete nahi hongi)', 'Delete this chat? (Khata entries stay.)', 'यह चैट डिलीट करें? (खाते की एंट्री डिलीट नहीं होंगी)'))) deleteChat(c.id);
                      }}
                      className="p-1 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50"
                      title={L('Chat delete karein', 'Delete chat', 'चैट डिलीट करें')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
            </div>
            <p className="p-3 text-[10px] text-gray-400 border-t border-gray-100">
              {L('Chat sirf is phone/browser mein save hote hain. Logout par mit jaate hain.', 'Chats are saved only on this phone/browser and are cleared on logout.', 'चैट सिर्फ़ इस फ़ोन/ब्राउज़र में सेव होते हैं। लॉगआउट पर मिट जाते हैं।')}
            </p>
          </div>
          <div className="flex-1 bg-black/20 hidden sm:block" onClick={() => setIsHistoryOpen(false)} />
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-[radial-gradient(#d6e8de_1px,transparent_1px)] [background-size:16px_16px]">
        {messages.map((msg) => {
          const isUser = msg.sender === 'user';
          const parsed = msg.parsedKhata;
          const draft = drafts[msg.id];
          const problem = draft ? draftProblem(draft) : null;
          const isEditing = editingCardId === msg.id;
          return (
            <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end ml-auto' : 'items-start mr-auto'} max-w-[88%] sm:max-w-[78%]`}>
              <div
                className={`p-3.5 rounded-2xl shadow-xs text-xs sm:text-sm leading-relaxed ${
                  isUser ? 'bg-brand-50 text-brand-900 rounded-tr-xs border border-line-strong' : 'bg-white text-ink rounded-tl-xs border border-line'
                }`}
              >
                {msg.audioBlobUrl && (
                  <div className="flex items-center gap-2 mb-2 p-2 rounded-xl bg-white/60 border border-line-strong">
                    <Volume2 className="w-4 h-4 text-brand" />
                    <audio src={msg.audioBlobUrl} controls className="h-7 w-48 max-w-full" />
                  </div>
                )}
                {msg.imagePreviewUrl && (
                  <img src={msg.imagePreviewUrl} alt={L('Shelf photo', 'Shelf photo', 'शेल्फ़ फ़ोटो')} className="w-56 h-40 object-cover rounded-xl mb-2 border border-line-strong" />
                )}
                {msg.text && <p className="whitespace-pre-line font-medium font-devanagari">{msg.text}</p>}

                {parsed && draft && !msg.confirmed && !msg.cancelled && (
                  <div className="mt-3 p-3.5 rounded-2xl bg-canvas border-2 border-wa/40 text-xs text-ink">
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-extrabold text-brand-900 uppercase tracking-wider text-[10px] flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5 text-wa" /> {L('Sahi hai?', 'Is this right?', 'सही है?')}
                      </span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${parsed.confidence >= 0.85 ? 'bg-brand-900 text-white' : 'bg-amber-200 text-amber-900'}`}>
                        {parsed.confidence >= 0.85 ? L('Pakka match', 'Sure match', 'पक्का मिलान') : L('Check karein', 'Please check', 'जाँच करें')}
                      </span>
                    </div>
                    {parsed.transcript && (
                      <p className="text-[10px] text-muted italic mb-2">{L('Suna', 'Heard', 'सुना')}: "{parsed.transcript}"</p>
                    )}

                    {isEditing ? (
                      <div className="space-y-2">
                        <div>
                          <label className="text-[10px] font-bold text-gray-600">{L('Prakar', 'Type', 'प्रकार')}</label>
                          <select
                            value={draft.type}
                            onChange={(e) => updateDraft(msg.id, { type: e.target.value as TransactionType })}
                            className="w-full p-1.5 rounded-lg border border-line-strong bg-white text-xs"
                          >
                            <option value="credit">{L('Udhaar diya (+ baaki)', 'Credit given (+ due)', 'उधार दिया (+ बाकी)')}</option>
                            <option value="payment">{L('Jama / payment mila (− baaki)', 'Payment received (− due)', 'जमा / पेमेंट मिला (− बाकी)')}</option>
                            <option value="sale">{L('Counter bikri (grahak nahi)', 'Counter sale (no customer)', 'काउंटर बिक्री (ग्राहक नहीं)')}</option>
                            <option value="expense">{L('Kharcha', 'Expense', 'ख़र्चा')}</option>
                          </select>
                        </div>
                        {draft.type === 'expense' && (
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="text-[10px] font-bold text-gray-600">{L('Kiska kharcha', 'Whose expense', 'किसका ख़र्चा')}</label>
                              <select
                                value={draft.book ?? 'business'}
                                onChange={(e) => updateDraft(msg.id, { book: e.target.value as 'business' | 'self', category: undefined })}
                                className="w-full p-1.5 rounded-lg border border-line-strong bg-white text-xs"
                              >
                                <option value="business">{L('Business', 'Business', 'बिज़नेस')}</option>
                                <option value="self">{L('Apna', 'Personal', 'अपना')}</option>
                              </select>
                            </div>
                            <div>
                              <label className="text-[10px] font-bold text-gray-600">{L('Category', 'Category', 'श्रेणी')}</label>
                              <select
                                value={draft.category ?? 'Other'}
                                onChange={(e) => updateDraft(msg.id, { category: e.target.value })}
                                className="w-full p-1.5 rounded-lg border border-line-strong bg-white text-xs"
                              >
                                {(draft.book === 'self' ? SELF_CATEGORIES : BUSINESS_CATEGORIES).map((c) => (
                                  <option key={c} value={c}>{categoryLabel(c, language)}</option>
                                ))}
                              </select>
                            </div>
                          </div>
                        )}
                        {!noCustomer(draft.type) && (
                          <div>
                            <label className="text-[10px] font-bold text-gray-600">{L('Grahak', 'Customer', 'ग्राहक')}</label>
                            {(() => {
                              const { suggested, rest } = sortedCustomerOptions(parsed);
                              return (
                                <select
                                  value={draft.customerId}
                                  onChange={(e) => updateDraft(msg.id, { customerId: e.target.value })}
                                  className="w-full p-1.5 rounded-lg border border-line-strong bg-white text-xs font-bold"
                                >
                                  <option value="">— {L('Grahak chuniye', 'Choose customer', 'ग्राहक चुनिए')} —</option>
                                  {suggested.length > 0 && (
                                    <optgroup label={L('Milte-julte naam', 'Similar names', 'मिलते-जुलते नाम')}>
                                      {suggested.map((c) => (
                                        <option key={c.id} value={c.id}>{customerLabel(c)}</option>
                                      ))}
                                    </optgroup>
                                  )}
                                  <optgroup label={L('Sabhi grahak', 'All customers', 'सभी ग्राहक')}>
                                    {rest.map((c) => (
                                      <option key={c.id} value={c.id}>{customerLabel(c)}</option>
                                    ))}
                                  </optgroup>
                                  <option value={NEW_CUSTOMER}>+ {L('Naya grahak banayein', 'Add new customer', 'नया ग्राहक बनाएँ')}</option>
                                </select>
                              );
                            })()}
                            {draft.customerId === NEW_CUSTOMER && (
                              <input
                                type="text"
                                value={draft.newCustomerName}
                                onChange={(e) => updateDraft(msg.id, { newCustomerName: e.target.value })}
                                placeholder={L('Naye grahak ka naam', 'New customer name', 'नए ग्राहक का नाम')}
                                className="w-full mt-1 p-1.5 rounded-lg border border-line-strong bg-white text-xs font-bold"
                              />
                            )}
                          </div>
                        )}
                        <div>
                          <label className="text-[10px] font-bold text-gray-600">{L('Rashi', 'Amount', 'राशि')} (₹)</label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={draft.amountInput}
                            onChange={(e) => updateDraft(msg.id, { amountInput: e.target.value })}
                            className="w-full p-1.5 rounded-lg border border-line-strong bg-white text-xs font-bold"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-gray-600">{L('Saman / note', 'Items / note', 'सामान / नोट')}</label>
                          <input
                            type="text"
                            value={draft.note}
                            onChange={(e) => updateDraft(msg.id, { note: e.target.value })}
                            className="w-full p-1.5 rounded-lg border border-line-strong bg-white text-xs"
                          />
                        </div>
                        <button
                          onClick={() => setEditingCardId(null)}
                          disabled={Boolean(problem)}
                          className="w-full py-1.5 bg-brand-900 text-white font-bold rounded-lg text-xs disabled:opacity-40"
                        >
                          {problem ?? L('Badlav dekhein', 'Review changes', 'बदलाव देखें')}
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="space-y-1.5 my-2">
                          {!noCustomer(draft.type) && (
                            <div className="flex justify-between items-center gap-2">
                              <span className="text-muted">{L('Grahak', 'Customer', 'ग्राहक')}:</span>
                              <span className="font-extrabold text-brand-900 text-right">
                                {draft.customerId === NEW_CUSTOMER
                                  ? `${draft.newCustomerName} (${L('naya', 'new', 'नया')})`
                                  : customerName(draft.customerId) ?? <span className="text-rose-600">{L('Chuna nahi gaya', 'Not chosen', 'चुना नहीं गया')}</span>}
                              </span>
                            </div>
                          )}
                          <div className="flex justify-between items-center">
                            <span className="text-muted">{L('Rashi', 'Amount', 'राशि')}:</span>
                            <span className={`font-black text-sm ${draft.type === 'credit' ? 'text-rose-600' : 'text-emerald-700'}`}>
                              {parseRupeeInput(draft.amountInput) !== null ? formatPaise(parseRupeeInput(draft.amountInput)) : '—'}
                            </span>
                          </div>
                          <div className="flex justify-between items-center">
                            <span className="text-muted">{L('Prakar', 'Type', 'प्रकार')}:</span>
                            <span className="font-bold">
                              {draft.type === 'payment' ? L('Jama (payment)', 'Payment', 'जमा') : draft.type === 'sale' ? L('Counter bikri', 'Counter sale', 'काउंटर बिक्री') : draft.type === 'expense' ? `${L('Kharcha', 'Expense', 'ख़र्चा')} • ${draft.book === 'self' ? L('Apna', 'Personal', 'अपना') : L('Business', 'Business', 'बिज़नेस')} • ${categoryLabel(draft.category ?? 'Other', language)}` : L('Udhaar (credit)', 'Credit', 'उधार')}
                            </span>
                          </div>
                          {draft.note && (
                            <div className="flex justify-between items-center gap-2">
                              <span className="text-muted">{L('Saman', 'Items', 'सामान')}:</span>
                              <span className="italic text-right">{draft.note}</span>
                            </div>
                          )}
                        </div>
                        {(() => {
                          const cust = draft.type === 'credit' ? customers.find((c) => c.id === draft.customerId) : undefined;
                          const amt = parseRupeeInput(draft.amountInput) ?? 0;
                          const bal = cust ? customerBalances.get(cust.id)?.balance ?? 0 : 0;
                          return cust?.credit_limit_paise && amt > 0 && bal + amt > cust.credit_limit_paise ? (
                            <p className="text-[11px] font-bold text-amber-800 mb-2">
                              ⚠️ {L(`Iske baad baaki ${formatPaise(bal + amt)} hoga — aapki seema ${formatPaise(cust.credit_limit_paise)} se zyada.`, `Balance will be ${formatPaise(bal + amt)} — above your limit of ${formatPaise(cust.credit_limit_paise)}.`, `इसके बाद बाकी ${formatPaise(bal + amt)} होगा — आपकी सीमा ${formatPaise(cust.credit_limit_paise)} से ज़्यादा।`)}
                            </p>
                          ) : null;
                        })()}
                        {problem && (
                          <p className="flex items-center gap-1 text-[11px] font-bold text-amber-800 mb-2">
                            <AlertTriangle className="w-3.5 h-3.5" /> {problem} — {L('"Badlo" dabayein', 'tap "Edit"', '"बदलो" दबाएँ')}
                          </p>
                        )}
                        <div className="flex items-center gap-2 pt-2 border-t border-line-strong/60">
                          <button
                            onClick={() => handleConfirmSave(msg)}
                            disabled={Boolean(problem)}
                            className="flex-1 py-2 px-3 rounded-xl bg-wa hover:bg-wa-dark text-brand-900 font-extrabold text-xs flex items-center justify-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Check className="w-4 h-4 stroke-[3]" />
                            <span>{t.btnConfirm}</span>
                          </button>
                          <button
                            onClick={() => setEditingCardId(msg.id)}
                            className="py-2 px-3 rounded-xl bg-white hover:bg-emerald-50 text-brand font-bold text-xs flex items-center gap-1 border border-line-strong"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>{t.btnEdit}</span>
                          </button>
                          <button
                            onClick={() => handleCancelCard(msg.id)}
                            className="py-2 px-2.5 rounded-xl bg-white hover:bg-rose-50 text-rose-600 font-bold text-xs border border-rose-200"
                            title={L('Cancel', 'Cancel', 'रद्द')}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {msg.confirmed && (
                  <div className="mt-2 text-[10px] font-bold text-emerald-800 bg-emerald-100/70 px-2.5 py-1 rounded-lg inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> {L('Khate mein save ho gaya', 'Saved to the ledger', 'खाते में सेव हो गया')}
                  </div>
                )}
                {msg.receipt && (() => {
                  const r = msg.receipt;
                  const cust = customers.find((c) => c.id === r.customerId);
                  if (!cust?.receipts_opt_in || !cust.phone || !cust.consent_given_at) return null;
                  return (
                    <button
                      disabled={r.sent}
                      onClick={() => {
                        const text = buildReceiptMessage({
                          type: r.type,
                          amountPaise: r.amountPaise,
                          balancePaise: r.balancePaise,
                          shopName: profile.name,
                          language: profile.reminder_settings.language,
                          statementUrl: cust.statement_key ? statementUrl(window.location.origin, profile.id, cust.id, cust.statement_key) : null,
                        });
                        const url = createWhatsAppUrl(cust.phone, text);
                        if (url) window.open(url, '_blank', 'noopener');
                        setMessages((prev) => prev.map((m) => (m.id === msg.id && m.receipt ? { ...m, receipt: { ...m.receipt, sent: true } } : m)));
                      }}
                      className="mt-2 px-3 py-1.5 rounded-lg bg-wa text-brand-900 text-[11px] font-bold disabled:opacity-50"
                    >
                      {r.sent ? L('Receipt WhatsApp mein khola ✓', 'Receipt opened in WhatsApp ✓', 'रसीद WhatsApp में खोली ✓') : L('🧾 Receipt bhejein (WhatsApp)', '🧾 Send receipt (WhatsApp)', '🧾 रसीद भेजें (WhatsApp)')}
                    </button>
                  );
                })()}
                {msg.cancelled && (
                  <div className="mt-2 text-[10px] font-bold text-gray-500 bg-gray-100 px-2.5 py-1 rounded-lg inline-flex items-center gap-1">
                    <X className="w-3.5 h-3.5" /> {L('Cancel kiya — kuch save nahi hua', 'Cancelled — nothing was saved', 'रद्द किया — कुछ सेव नहीं हुआ')}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1 mt-1 px-1 text-[10px] text-muted">
                <span>{formatTime(msg.timestamp)}</span>
                {isUser && <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />}
              </div>
            </div>
          );
        })}

        {isProcessing && (
          <div className="ds-card flex items-center gap-2 p-3 w-fit text-xs text-brand font-semibold animate-pulse">
            <Sparkles className="w-4 h-4 animate-spin text-wa" />
            <span>{t.processing}</span>
          </div>
        )}
        {micError && <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2">{micError}</p>}
        <div ref={messagesEndRef} />
      </div>

      <div className="px-3 py-2 bg-white border-t border-line flex gap-1.5 overflow-x-auto no-scrollbar">
        {t.chips.map((chip, idx) => (
          <button
            key={idx}
            onClick={() => handleSendText(chip)}
            className="whitespace-nowrap px-3 py-1.5 rounded-full bg-brand-50 hover:bg-brand-100 text-brand-900 text-xs font-semibold border border-line-strong/80 shrink-0"
          >
            {chip}
          </button>
        ))}
      </div>

      {isRecording && (
        <div className="absolute inset-0 bg-brand-900/90 backdrop-blur-md z-30 flex flex-col items-center justify-center p-6 text-white">
          <div className="relative mb-6">
            <div className="w-24 h-24 rounded-full bg-wa/20 animate-ping absolute inset-0" />
            <div className="w-24 h-24 rounded-full bg-gradient-to-tr from-wa to-brand flex items-center justify-center shadow-2xl relative z-10">
              <Mic className="w-12 h-12 animate-pulse" />
            </div>
          </div>
          <h4 className="text-xl font-black mb-1">{t.listening}</h4>
          <p className="text-sm text-emerald-200 mb-4 font-mono font-bold">
            00:{recordingDuration < 10 ? `0${recordingDuration}` : recordingDuration}
          </p>
          <div className="flex items-center gap-1.5 h-12 mb-6">
            {audioLevels.map((lvl, i) => (
              <div key={i} className="w-2 bg-wa rounded-full transition-all duration-75" style={{ height: `${Math.max(12, lvl)}%` }} />
            ))}
          </div>
          {speechTranscript && (
            <div className="p-3 rounded-2xl bg-white/10 border border-white/20 text-xs max-w-xs text-center mb-6">
              <span className="text-amber font-bold block mb-1">{L('Maine suna', 'I heard', 'मैंने सुना')}:</span>
              <p className="italic">"{speechTranscript}"</p>
            </div>
          )}
          <div className="flex items-center gap-4">
            <button onClick={cancelRecording} className="px-5 py-2.5 rounded-full bg-white/10 hover:bg-white/20 font-bold text-xs flex items-center gap-1.5">
              <X className="w-4 h-4" /> {L('Cancel', 'Cancel', 'रद्द करें')}
            </button>
            <button
              onClick={handleToggleRecording}
              className="px-6 py-2.5 rounded-full bg-wa hover:bg-wa-dark text-brand-900 font-black text-xs flex items-center gap-2 shadow-lg"
            >
              <StopCircle className="w-4 h-4" /> {L('Ho gaya', 'Done', 'हो गया')}
            </button>
          </div>
        </div>
      )}

      <div className="p-2.5 bg-white border-t border-line flex items-center gap-2">
        <button onClick={() => fileInputRef.current?.click()} className="p-2 rounded-xl text-emerald-800 hover:bg-emerald-50" title={L('Shelf photo', 'Shelf photo', 'शेल्फ़ फ़ोटो')}>
          <Camera className="w-5 h-5" />
        </button>
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSendText()}
          placeholder={t.placeholder}
          className="flex-1 px-3.5 py-2.5 rounded-2xl bg-canvas border border-line-strong/80 focus:outline-none focus:ring-2 focus:ring-wa text-xs sm:text-sm text-ink"
        />
        {inputText.trim() ? (
          <button
            onClick={() => handleSendText()}
            disabled={isProcessing}
            className="w-10 h-10 rounded-full bg-wa text-brand-900 flex items-center justify-center hover:bg-wa-dark"
          >
            <Send className="w-4 h-4 fill-brand-900" />
          </button>
        ) : (
          <button
            onClick={handleToggleRecording}
            className="w-10 h-10 rounded-full bg-brand-900 text-white flex items-center justify-center hover:bg-brand-800"
            title={L('Bolne ke liye dabayein', 'Tap to speak', 'बोलने के लिए दबाएँ')}
          >
            <Mic className="w-5 h-5 text-wa" />
          </button>
        )}
      </div>
    </div>
  );
};
