import React, { useState, useMemo } from 'react';
import {
  ChevronRight,
  Search,
  Filter,
  UserPlus,
  Phone,
  Calendar,
  Clock,
  ArrowDownLeft,
  ArrowUpRight,
  Send,
  QrCode,
  BookOpen,
  Edit,
  Trash2,
  X,
  Info,
  ShieldCheck,
  CheckCircle2,
  Mic,
  FileText,
  Camera,
  Plus,
  Download,
  Store,
  User,
} from 'lucide-react';
import { PageHeader } from '../ui';
import { Bill, Book, Customer, Language, Product, ReminderLog, ShopProfile, Transaction, TxItem } from '../../types';
import { ProductPicker, itemsTotal } from './ProductPicker';
import { rewardState } from '../../lib/rewards';
import { ExpenseBook } from './ExpenseBook';
import { ExcelExportButton } from '../common/ExcelExportButton';
import type { NewCustomer, NewTransaction } from '../../hooks/useLedger';
import { calculateBharosaScore, formatRelativeDate, getOverdueSeverity } from '../../utils/formatters';
import { bharosaScore, bharosaText } from '../../lib/bharosa';
import { formatPaise, parseRupeeInput } from '../../lib/money';
import { buildReceiptMessage, buildReminderMessage, createWhatsAppShareUrl, createWhatsAppUrl } from '../../lib/reminders';
import { CustomerExtras, customerStatementUrl } from './CustomerExtras';
import { translations } from '../../utils/translations';
import { pick } from '../../lib/i18n';
import { businessInfo } from '../../lib/business';
import { downloadBlob } from '../../lib/pdf';

interface KhataScreenProps {
  /** Open this customer (e.g. from a "new QR khata" notification). The nonce re-opens the same one. */
  focus?: { id: string; nonce: number } | null;
  /** Changes when another screen asks to open the new-customer form. */
  addCustomerNonce?: number;
  onOpenShopQr?: () => void;
  profile: ShopProfile;
  language: Language;
  customers: Customer[];
  transactions: Transaction[];
  /** The shop's products, to pick what a customer took on credit. */
  catalog?: Product[];
  customerBalances: Map<string, { balance: number; lastTxDate?: string }>;
  onAddTransaction: (tx: NewTransaction) => Transaction;
  onAddCustomer: (cust: NewCustomer) => Customer;
  onUpdateCustomer: (
    id: string,
    updates: Partial<Pick<Customer, 'name' | 'note' | 'receipts_opt_in' | 'statement_key' | 'credit_limit_paise' | 'marketing_opt_in'>>,
  ) => void;
  mode: 'shop' | 'demo';
  bills: Bill[];
  onDeleteTransaction: (id: string) => void;
  /** Switch the whole app to the Self (apna) space. */
  onOpenSelf?: () => void;
  onRecordConsent: (id: string, phone: string) => void;
  onWithdrawConsent: (id: string) => void;
  onDeleteCustomer: (id: string) => void;
  onExportCustomer: (id: string) => object | null;
  onLogReminderOpened: (log: Pick<ReminderLog, 'customer_id' | 'text' | 'amount_paise' | 'tone'>) => void;
  onOpenUpiQr: (customerName: string, amountPaise: number) => void;
}


export const KhataScreen: React.FC<KhataScreenProps> = ({
  focus,
  addCustomerNonce,
  onOpenShopQr,
  profile,
  language,
  customers,
  transactions,
  catalog = [],
  customerBalances,
  onAddTransaction,
  onAddCustomer,
  onUpdateCustomer,
  onDeleteTransaction,
  onOpenSelf,
  onRecordConsent,
  onWithdrawConsent,
  onDeleteCustomer,
  onExportCustomer,
  onLogReminderOpened,
  onOpenUpiQr,
  mode,
  bills,
}) => {
  const t = translations[language].khata;
  const L = (h: string, e: string, hi?: string) => pick(language, h, e, hi);
  /** Quick note chips for a new credit entry, by business type. */
  const starterNames = businessInfo(profile.business_type).starter.map((x) => x[0]);
  const creditChips = starterNames.length ? starterNames.slice(0, 6) : ['Ration', 'Doodh', 'Atta', 'Tel', 'Cheeni', 'Sabzi'];
  /** Shown wherever a phone number is collected (DPDP purpose notice). */
  const CONSENT_TEXT = L(
    'Grahak ne apna mobile number save karne ki sehmati di hai. Number sirf udhaar ke hisaab aur payment reminder ke liye use hoga.',
    'The customer agreed to their mobile number being saved. It is used only for credit records and payment reminders.',
    'ग्राहक ने अपना मोबाइल नंबर सेव करने की सहमति दी है। नंबर सिर्फ़ उधार के हिसाब और पेमेंट रिमाइंडर के लिए इस्तेमाल होगा।',
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'overdue' | 'highest' | 'settled'>('all');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);

  // Modals
  const [isAddCustomerOpen, setIsAddCustomerOpen] = useState(false);
  React.useEffect(() => {
    if (addCustomerNonce) setIsAddCustomerOpen(true);
  }, [addCustomerNonce]);
  const [isAddTxOpen, setIsAddTxOpen] = useState(false);
  const [txType, setTxType] = useState<'credit' | 'payment'>('credit');
  const [txAmount, setTxAmount] = useState('');
  const [txNote, setTxNote] = useState('');
  /** Products the customer took (credit entries). */
  const [txItems, setTxItems] = useState<TxItem[]>([]);
  React.useEffect(() => {
    if (isAddTxOpen) setTxItems([]);
  }, [isAddTxOpen]);
  const changeItems = (next: TxItem[]) => {
    setTxItems(next);
    const total = itemsTotal(next);
    setTxAmount(total > 0 ? String(total / 100) : '');
  };

  // New customer form
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustNote, setNewCustNote] = useState('');
  const [newCustConsent, setNewCustConsent] = useState(false);
  const [isEditingCustomer, setIsEditingCustomer] = useState(false);
  /** Business = the shop's books; Self = the owner's own daily expenses (kept separate). */
  const [book, setBook] = useState<Book>('business');
  const [bizTab, setBizTab] = useState<'grahak' | 'kharcha'>('grahak');
  /** The entry just saved, so the owner can send a receipt (customers who opted in only). */
  const [lastReceipt, setLastReceipt] = useState<{ customerId: string; type: 'credit' | 'payment'; amountPaise: number; balancePaise: number } | null>(null);
  const [editName, setEditName] = useState('');
  const [editNote, setEditNote] = useState('');

  /** Same name already in the khata? (two "Paras" make voice matching ambiguous) */
  const duplicateOf = (name: string, exceptId?: string) =>
    customers.find((c) => c.id !== exceptId && c.name.trim().toLowerCase() === name.trim().toLowerCase());
  const [formError, setFormError] = useState<string | null>(null);

  React.useEffect(() => {
    if (!focus) return;
    const c = customers.find((x) => x.id === focus.id);
    if (c) {
      setBizTab('grahak');
      setSelectedCustomer(c);
    }
  }, [focus?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  // Record consent for an existing customer
  const [consentPhone, setConsentPhone] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const [isConsentFormOpen, setIsConsentFormOpen] = useState(false);

  // Per-customer health: how old the oldest unpaid udhaar is, and the bharosa score.
  const health = useMemo(() => {
    const byCustomer = new Map<string, Transaction[]>();
    for (const tx of transactions) {
      if (!tx.customer_id || (tx.book ?? 'business') !== 'business') continue;
      const list = byCustomer.get(tx.customer_id) ?? [];
      list.push(tx);
      byCustomer.set(tx.customer_id, list);
    }
    const map = new Map<string, ReturnType<typeof bharosaScore>>();
    for (const c of customers) map.set(c.id, bharosaScore(byCustomer.get(c.id) ?? []));
    return map;
  }, [customers, transactions]);

  const summary = useMemo(() => {
    let due = 0, dueCount = 0, old = 0, oldCount = 0, advance = 0;
    for (const c of customers) {
      const bal = customerBalances.get(c.id)?.balance || 0;
      if (bal > 0) {
        due += bal;
        dueCount++;
        if ((health.get(c.id)?.oldestDueDays ?? 0) > 30) {
          old += bal;
          oldCount++;
        }
      } else if (bal < 0) advance += -bal;
    }
    return { due, dueCount, old, oldCount, advance };
  }, [customers, customerBalances, health]);

  // Filter & search logic
  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = customers.filter((c) => !q || c.name.toLowerCase().includes(q) || c.phone.includes(q) || (c.note || '').toLowerCase().includes(q));
    // Default: most recent activity first, so today's customers are on top.
    list = [...list].sort((a, b) => (customerBalances.get(b.id)?.lastTxDate ?? '').localeCompare(customerBalances.get(a.id)?.lastTxDate ?? ''));

    if (filterType === 'overdue') {
      list = list
        .filter((c) => (customerBalances.get(c.id)?.balance || 0) > 0 && (health.get(c.id)?.oldestDueDays ?? 0) > 30)
        .sort((a, b) => (health.get(b.id)?.oldestDueDays ?? 0) - (health.get(a.id)?.oldestDueDays ?? 0));
    } else if (filterType === 'highest') {
      list = [...list].sort((a, b) => {
        const balA = customerBalances.get(a.id)?.balance || 0;
        const balB = customerBalances.get(b.id)?.balance || 0;
        return balB - balA;
      });
    } else if (filterType === 'settled') {
      list = list.filter((c) => {
        const bal = customerBalances.get(c.id)?.balance || 0;
        return bal <= 0;
      });
    }

    return list;
  }, [customers, searchQuery, filterType, customerBalances, health]);

  // Handle manual transaction submission
  const handleSaveTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    const amountPaise = parseRupeeInput(txAmount);
    if (!selectedCustomer || amountPaise === null || amountPaise <= 0) {
      setFormError(L('Sahi rashi daaliye (jaise 500 ya 99.50)', 'Enter a valid amount (e.g. 500 or 99.50)', 'सही राशि डालिए (जैसे 500 या 99.50)'));
      return;
    }
    setFormError(null);

    const items = txType === 'credit' ? txItems.filter((it) => it.qty > 0) : [];
    const itemNote = items.map((it) => `${it.name} ×${it.qty}`).join(', ');
    onAddTransaction({
      customer_id: selectedCustomer.id,
      type: txType,
      amount_paise: amountPaise,
      note: txNote.trim() || itemNote || (txType === 'credit' ? L('Udhaar saman', 'Goods on credit', 'उधार सामान') : L('Payment jama', 'Payment received', 'पेमेंट जमा')),
      source: 'manual',
      ...(items.length ? { items } : {}),
    });
    setTxItems([]);
    setLastReceipt({
      customerId: selectedCustomer.id,
      type: txType,
      amountPaise,
      balancePaise: selectedBalance + (txType === 'credit' ? amountPaise : -amountPaise),
    });

    setTxAmount('');
    setTxNote('');
    setIsAddTxOpen(false);
  };

  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) return;
    if (duplicateOf(newCustName) && !confirm(L(`"${newCustName.trim()}" naam ka grahak pehle se hai. Phir bhi naya banayein? (Pehchan ke liye naam ke saath gali/kaam likhein, jaise "Paras (Gali 2)")`, `A customer named "${newCustName.trim()}" already exists. Create another? (Add a street or job to tell them apart, e.g. "Paras (Lane 2)")`, `"${newCustName.trim()}" नाम का ग्राहक पहले से है। फिर भी नया बनाएँ? (पहचान के लिए नाम के साथ गली/काम लिखें, जैसे "पारस (गली 2)")`))) return;
    const phone = newCustPhone.replace(/\D/g, '');
    if (phone && !/^[6-9]\d{9}$/.test(phone.slice(-10))) {
      setFormError(L('10 ank ka mobile number daaliye', 'Enter a 10-digit mobile number', '10 अंक का मोबाइल नंबर डालिए'));
      return;
    }
    if (phone && !newCustConsent) {
      setFormError(L('Number save karne se pehle grahak ki sehmati zaroori hai. Sehmati nahi hai to number khali chhodein.', 'The customer must agree before you save their number. Without consent, leave the number empty.', 'नंबर सेव करने से पहले ग्राहक की सहमति ज़रूरी है। सहमति नहीं है तो नंबर खाली छोड़ें।'));
      return;
    }
    setFormError(null);

    const created = onAddCustomer({
      name: newCustName.trim(),
      phone,
      note: newCustNote.trim() || L('Aam grahak', 'Regular customer', 'आम ग्राहक'),
      consent_given_at: phone && newCustConsent ? new Date().toISOString() : null,
    });

    setNewCustName('');
    setNewCustPhone('');
    setNewCustNote('');
    setNewCustConsent(false);
    setIsAddCustomerOpen(false);
    setSelectedCustomer(created);
  };

  const handleRecordConsent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;
    const phone = consentPhone.replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(phone.slice(-10))) {
      setFormError(L('10 ank ka mobile number daaliye', 'Enter a 10-digit mobile number', '10 अंक का मोबाइल नंबर डालिए'));
      return;
    }
    if (!consentChecked) {
      setFormError(L('Grahak ki sehmati tick karein', 'Tick the customer consent box', 'ग्राहक की सहमति पर टिक करें'));
      return;
    }
    setFormError(null);
    onRecordConsent(selectedCustomer.id, phone);
    setSelectedCustomer({ ...selectedCustomer, phone: phone.slice(-10), consent_given_at: new Date().toISOString() });
    setConsentPhone('');
    setConsentChecked(false);
    setIsConsentFormOpen(false);
  };

  const handleExportCustomer = () => {
    if (!selectedCustomer) return;
    const data = onExportCustomer(selectedCustomer.id);
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `grahak-data-${selectedCustomer.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.json`);
  };

  const handleWhatsAppReminder = () => {
    if (!selectedCustomer || selectedBalance <= 0) return;
    const text = buildReminderMessage({
      amountPaise: selectedBalance,
      shopName: profile.name,
      upiId: profile.upi_id,
      language: profile.reminder_settings.language,
      tone: profile.reminder_settings.default_tone,
      origin: window.location.origin,
      customTemplate: profile.reminder_settings.use_custom ? profile.reminder_settings.custom_template : null,
    }) + (profile.rewards?.on
      ? '\n\n' + pick(profile.reminder_settings.language, `🎁 ${profile.rewards.days} din ke andar chukaane par ${profile.rewards.pct}% inaam milta hai!`, `🎁 Pay within ${profile.rewards.days} days and get ${profile.rewards.pct}% back as a reward!`, `🎁 ${profile.rewards.days} दिन के अंदर चुकाने पर ${profile.rewards.pct}% इनाम मिलता है!`)
      : '');
    const url =
      (selectedCustomer.phone && selectedCustomer.consent_given_at && createWhatsAppUrl(selectedCustomer.phone, text)) ||
      createWhatsAppShareUrl(text);
    onLogReminderOpened({
      customer_id: selectedCustomer.id,
      text,
      amount_paise: selectedBalance,
      tone: profile.reminder_settings.default_tone,
    });
    window.open(url, '_blank', 'noopener');
  };

  // Selected customer info
  const selectedInfo = selectedCustomer ? customerBalances.get(selectedCustomer.id) : null;
  const selectedBalance = selectedInfo?.balance || 0;
  const selectedTxHistory = useMemo(() => {
    if (!selectedCustomer) return [];
    return transactions
      .filter((t) => t.customer_id === selectedCustomer.id)
      .sort((a, b) => b.confirmed_at.localeCompare(a.confirmed_at));
  }, [selectedCustomer, transactions]);

  const bharosa = useMemo(() => {
    return calculateBharosaScore(selectedTxHistory);
  }, [selectedTxHistory]);
  const reward = useMemo(() => rewardState(selectedTxHistory, profile.rewards), [selectedTxHistory, profile.rewards]);

  const overdue = useMemo(() => {
    return getOverdueSeverity(selectedInfo?.lastTxDate, selectedBalance);
  }, [selectedInfo, selectedBalance]);

  // The Apna (personal) space is switched from the header; here: customer khata | shop expenses.
  const bookSwitch = (
    <div className="ds-card inline-flex p-1 w-fit text-xs">
      {([
        ['grahak', L('Grahak khata', 'Customer ledger', 'ग्राहक खाता'), User],
        ['kharcha', L('Dukaan kharcha', 'Shop expenses', 'दुकान खर्चा'), Store],
      ] as const).map(([id, label, Icon]) => (
        <button
          key={id}
          onClick={() => {
            setBook('business');
            setBizTab(id);
          }}
          className={`px-4 py-2 rounded-xl font-black flex items-center gap-1.5 ${bizTab === id ? 'bg-brand-900 text-white shadow-xs' : 'text-muted hover:text-brand-900'}`}
        >
          <Icon className="w-4 h-4" /> {label}
        </button>
      ))}
    </div>
  );

  if (book === 'self' || bizTab === 'kharcha') {
    return (
      <div className="space-y-4 max-w-3xl mx-auto">
        {bookSwitch}
        <ExpenseBook
          key={book}
          book={book}
          transactions={transactions}
          onAdd={onAddTransaction}
          onDelete={onDeleteTransaction}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4 ">
      {bookSwitch}
      <PageHeader
        icon={BookOpen}
        title={L('Grahak khata', 'Customer ledger', 'ग्राहक खाता')}
        subtitle={L(`${customers.length} grahak · udhaar aur vasooli`, `${customers.length} customers · credit and payments`, `${customers.length} ग्राहक · उधार और वसूली`)}
        actions={
          <>
            {onOpenShopQr && (
              <button onClick={onOpenShopQr} className="ds-btn ds-btn-secondary" title={L('Grahak QR scan karke khud khata kholein', 'Customers scan to open their own account', 'ग्राहक QR स्कैन करके खाता खोलें')}>
                <QrCode className="w-4 h-4" /> <span className="hidden sm:inline">{L('Khata QR', 'Join QR', 'खाता QR')}</span>
              </button>
            )}
            <ExcelExportButton profile={profile} customers={customers} transactions={transactions} bills={bills} />
            <button onClick={() => setIsAddCustomerOpen(true)} className="ds-btn ds-btn-primary">
              <UserPlus className="w-4 h-4" />
              <span>{t.addCustomerBtn}</span>
            </button>
          </>
        }
      />

      {/* Money at a glance */}
      {customers.length > 0 && (
        <div className="grid grid-cols-3 gap-2.5">
          <button onClick={() => setFilterType('highest')} className="bg-white p-3 rounded-2xl border border-rose-100 text-left shadow-xs">
            <span className="text-[10px] sm:text-xs font-semibold text-muted block">{L('Kul baaki', 'Total due', 'कुल बाकी')}</span>
            <span className="text-base sm:text-xl font-black text-rose-600">{formatPaise(summary.due)}</span>
            <span className="text-[10px] text-gray-500 block">{L(`${summary.dueCount} grahak se`, `from ${summary.dueCount} customers`, `${summary.dueCount} ग्राहकों से`)}</span>
          </button>
          <button onClick={() => setFilterType('overdue')} className="bg-white p-3 rounded-2xl border border-amber-200 text-left shadow-xs">
            <span className="text-[10px] sm:text-xs font-semibold text-muted block">{L('30+ din purana', 'Older than 30 days', '30+ दिन पुराना')}</span>
            <span className="text-base sm:text-xl font-black text-amber-700">{formatPaise(summary.old)}</span>
            <span className="text-[10px] text-gray-500 block">{L(`${summary.oldCount} grahak • pehle inse maangein`, `${summary.oldCount} customers • ask these first`, `${summary.oldCount} ग्राहक • पहले इनसे माँगें`)}</span>
          </button>
          <button onClick={() => setFilterType('settled')} className="ds-card p-3 text-left">
            <span className="text-[10px] sm:text-xs font-semibold text-muted block">{L('Advance jama', 'Advance held', 'एडवांस जमा')}</span>
            <span className="text-base sm:text-xl font-black text-emerald-700">{formatPaise(summary.advance)}</span>
            <span className="text-[10px] text-gray-500 block">{L('grahakon ka aapke paas', 'customers paid ahead', 'ग्राहकों का आपके पास')}</span>
          </button>
        </div>
      )}

      {/* Search + filters */}
      <div className="flex flex-col md:flex-row gap-2 md:items-center">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={L('Naam, mobile ya pata search karein...', 'Search name, phone or address...', 'नाम, मोबाइल या पता खोजें...')}
            className="ds-card w-full pl-10 pr-9 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-wa"
          />
          {searchQuery && (
            <button onClick={() => setSearchQuery('')} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600" aria-label={L('Saaf karein', 'Clear', 'साफ़ करें')}>
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-xs">
          {([
            ['all', `${L('Sab', 'All', 'सभी')} (${customers.length})`, 'bg-brand-900 text-white'],
            ['overdue', L('30+ din', 'Overdue 30d+', '30+ दिन'), 'bg-rose-600 text-white'],
            ['highest', L('Sabse zyada baaki', 'Highest due', 'सबसे ज़्यादा बाकी'), 'bg-amber text-brand-900'],
            ['settled', L('Chukta', 'Settled', 'चुकता'), 'bg-brand text-white'],
          ] as const).map(([k, label, on]) => (
            <button
              key={k}
              onClick={() => setFilterType(k)}
              className={`px-3 py-2 rounded-xl font-bold whitespace-nowrap border ${filterType === k ? `${on} border-transparent` : 'bg-white text-gray-600 border-line hover:bg-emerald-50'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Customers: cards */}
      {filteredCustomers.length > 0 && (
        <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredCustomers.map((cust) => {
            const info = customerBalances.get(cust.id);
            const balance = info?.balance || 0;
            const h = health.get(cust.id);
            const days = h?.oldestDueDays ?? null;
            const tone =
              balance <= 0
                ? { bar: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-800 ring-emerald-200', amt: 'text-emerald-700' }
                : days !== null && days > 30
                  ? { bar: 'bg-rose-500', chip: 'bg-rose-50 text-rose-700 ring-rose-200', amt: 'text-rose-600' }
                  : days !== null && days > 15
                    ? { bar: 'bg-amber-500', chip: 'bg-amber-50 text-amber-800 ring-amber-200', amt: 'text-rose-600' }
                    : { bar: 'bg-sky-500', chip: 'bg-sky-50 text-sky-800 ring-sky-200', amt: 'text-rose-600' };
            const chipLabel =
              balance < 0
                ? L('Advance', 'Advance', 'एडवांस')
                : balance === 0
                  ? L('Chukta', 'Settled', 'चुकता')
                  : days
                    ? L(`${days} din se baaki`, `Due ${days} days`, `${days} दिन से बाकी`)
                    : L('Naya udhaar', 'New credit', 'नया उधार');
            const limit = cust.credit_limit_paise ?? 0;
            const usedPct = limit > 0 && balance > 0 ? Math.min(100, Math.round((balance * 100) / limit)) : null;
            const quick = (type: 'credit' | 'payment') => (e: React.MouseEvent) => {
              e.stopPropagation();
              setSelectedCustomer(cust);
              setTxType(type);
              setTxAmount('');
              setTxNote('');
              setIsAddTxOpen(true);
            };
            const initials = cust.name
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((w) => w[0])
              .join('')
              .toUpperCase();
            return (
              <li key={cust.id}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedCustomer(cust)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setSelectedCustomer(cust);
                  }}
                  className="group relative h-full bg-white rounded-2xl border border-line shadow-xs hover:shadow-md hover:border-line-strong transition-all cursor-pointer overflow-hidden flex flex-col"
                >
                  <span className={`absolute left-0 top-0 bottom-0 w-1 ${tone.bar}`} aria-hidden="true" />
                  <div className="flex items-start gap-3 p-3.5 pl-4">
                    <div className={`w-11 h-11 rounded-full flex items-center justify-center font-black text-white text-sm shrink-0 ring-2 ring-white shadow-sm ${cust.avatar_color || 'bg-emerald-700'}`}>
                      {initials || '?'}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[15px] font-extrabold text-ink truncate leading-tight">{cust.name}</p>
                      <p className="text-[11px] text-muted truncate mt-0.5">
                        {cust.phone ? `📞 ${cust.phone}` : cust.note && cust.note !== 'General customer' ? cust.note : L('Number nahi', 'No phone', 'नंबर नहीं')}
                      </p>
                      <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ring-1 ring-inset ${tone.chip}`}>{chipLabel}</span>
                        {h && h.badge !== 'Naya' && (
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ring-1 ring-inset ${h.score >= 60 ? 'bg-white text-emerald-700 ring-emerald-200' : 'bg-white text-rose-600 ring-rose-200'}`}>
                            ★ {L('Bharosa', 'Trust', 'भरोसा')} {h.score}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[10px] font-semibold text-muted">{balance < 0 ? L('Advance', 'Advance', 'एडवांस') : L('Baaki', 'Due', 'बाकी')}</p>
                      <p className={`text-lg font-black tabular-nums leading-tight ${tone.amt}`}>{formatPaise(Math.abs(balance))}</p>
                      <p className="text-[10px] text-gray-400 mt-0.5">{info?.lastTxDate ? formatRelativeDate(info.lastTxDate, language) : L('Koi entry nahi', 'No entries', 'कोई एंट्री नहीं')}</p>
                    </div>
                  </div>
                  {usedPct !== null && (
                    <div className="px-4 -mt-1 pb-2">
                      <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden">
                        <div className={`h-full rounded-full ${usedPct >= 100 ? 'bg-rose-500' : usedPct >= 80 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${usedPct}%` }} />
                      </div>
                      <p className="text-[10px] text-muted mt-0.5">{L(`Seema ${formatPaise(limit)} ka ${usedPct}%`, `${usedPct}% of ${formatPaise(limit)} limit`, `सीमा ${formatPaise(limit)} का ${usedPct}%`)}</p>
                    </div>
                  )}
                  <div className="mt-auto grid grid-cols-2 border-t border-line">
                    <button onClick={quick('credit')} className="py-2.5 text-xs font-black text-rose-700 hover:bg-rose-50 flex items-center justify-center gap-1 border-r border-line">
                      <ArrowUpRight className="w-3.5 h-3.5" /> {L('Udhaar', 'Credit', 'उधार')}
                    </button>
                    <button onClick={quick('payment')} className="py-2.5 text-xs font-black text-emerald-800 hover:bg-emerald-50 flex items-center justify-center gap-1">
                      <ArrowDownLeft className="w-3.5 h-3.5" /> {L('Jama', 'Paid', 'जमा')}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {filteredCustomers.length === 0 && (
        <div className="p-8 bg-white rounded-3xl text-center border border-line space-y-2">
          {customers.length === 0 ? (
            <>
              <p className="text-sm font-bold text-ink">{L('Abhi koi grahak nahi', 'No customers yet', 'अभी कोई ग्राहक नहीं')}</p>
              <p className="text-xs text-muted">{L('Pehla grahak jodein, ya neeche mic dabakar bolein: "Ramesh ko 500 udhaar".', 'Add your first customer, or tap the mic and say: "Ramesh 500 credit".', 'पहला ग्राहक जोड़ें, या माइक दबाकर बोलें: "रमेश को 500 उधार"।')}</p>
              <button onClick={() => setIsAddCustomerOpen(true)} className="ds-btn ds-btn-primary mt-2">
                + {L('Naya Grahak', 'New customer', 'नया ग्राहक')}
              </button>
            </>
          ) : (
            <>
              <p className="text-sm font-bold text-ink">{L('Koi grahak nahi mila', 'No customers found', 'कोई ग्राहक नहीं मिला')}</p>
              <p className="text-xs text-muted">{L('Filter badal kar ya naam search karke dekhein.', 'Try another filter or search.', 'फ़िल्टर बदलकर या नाम खोजकर देखें।')}</p>
            </>
          )}
        </div>
      )}

      {/* Customer Detail Drawer / Modal */}
      {selectedCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden border border-line flex flex-col max-h-[92vh]">
            {/* Header */}
            <div className="bg-brand-900 text-white p-5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black text-white text-base ${
                    selectedCustomer.avatar_color || 'bg-emerald-700'
                  }`}
                >
                  {selectedCustomer.name.substring(0, 2).toUpperCase()}
                </div>
                <div>
                  {isEditingCustomer ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!editName.trim()) return;
                        if (duplicateOf(editName, selectedCustomer.id) && !confirm(L('Is naam ka grahak pehle se hai. Phir bhi save karein?', 'A customer with this name already exists. Save anyway?', 'इस नाम का ग्राहक पहले से है। फिर भी सेव करें?'))) return;
                        onUpdateCustomer(selectedCustomer.id, { name: editName.trim(), note: editNote.trim() });
                        setSelectedCustomer({ ...selectedCustomer, name: editName.trim(), note: editNote.trim() });
                        setIsEditingCustomer(false);
                      }}
                      className="space-y-1.5"
                    >
                      <input value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full px-2 py-1 rounded-lg text-ink text-sm font-bold" />
                      <input value={editNote} onChange={(e) => setEditNote(e.target.value)} placeholder={L('Pata / note', 'Address / note', 'पता / नोट')} className="w-full px-2 py-1 rounded-lg text-ink text-xs" />
                      <div className="flex gap-1.5">
                        <button type="submit" className="px-3 py-1 rounded-lg bg-wa text-brand-900 text-xs font-bold">{L('Save', 'Save', 'सेव')}</button>
                        <button type="button" onClick={() => setIsEditingCustomer(false)} className="px-3 py-1 rounded-lg bg-white/15 text-xs font-bold">{L('Cancel', 'Cancel', 'रद्द')}</button>
                      </div>
                    </form>
                  ) : (
                  <h3 className="font-extrabold text-base flex items-center gap-2">
                    {selectedCustomer.name}
                    <button
                      onClick={() => {
                        setEditName(selectedCustomer.name);
                        setEditNote(selectedCustomer.note);
                        setIsEditingCustomer(true);
                      }}
                      className="p-1 rounded hover:bg-white/15"
                      title={L('Naam / note badlein', 'Edit name / note', 'नाम / नोट बदलें')}
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                  </h3>
                  )}
                  <p className="text-xs text-emerald-200">
                    {selectedCustomer.phone && selectedCustomer.consent_given_at
                      ? `+91 ${selectedCustomer.phone} • ${L('sehmati', 'consent', 'सहमति')} ${new Date(selectedCustomer.consent_given_at).toLocaleDateString('en-IN')}`
                      : L('Phone number save nahi hai', 'No phone number saved', 'फ़ोन नंबर सेव नहीं है')}
                  </p>
                </div>
              </div>
              <button
                aria-label={L('Band karein', 'Close', 'बंद करें')}
                onClick={() => {
                  setSelectedCustomer(null);
                  setIsEditingCustomer(false);
                  setIsConsentFormOpen(false);
                  setFormError(null);
                }}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4">
              {/* Hero Balance Card */}
              <div className="p-4 rounded-2xl bg-canvas border border-line flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-muted">{L('Kul baaki', 'Total due', 'कुल बाकी')}</span>
                  <div className="text-2xl font-black text-rose-600 tracking-tight">
                    {formatPaise(selectedBalance)}
                  </div>
                  <span className="text-[11px] font-bold text-gray-500">
                    {L('Aakhri len-den', 'Last active', 'आख़िरी लेन-देन')}:{' '}
                    {selectedInfo?.lastTxDate
                      ? formatRelativeDate(selectedInfo.lastTxDate, language)
                      : 'N/A'}
                  </span>
                </div>

                {/* Bharosa Score Badge */}
                <div className="text-right">
                  <div className="group relative inline-block">
                    <span
                      className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-black border ${bharosa.color}`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>{bharosaText(bharosa, language).badge}</span>
                      <Info className="w-3 h-3 ml-0.5 opacity-60" />
                    </span>
                    {/* Tooltip */}
                    <div className="hidden group-hover:block absolute right-0 bottom-full mb-1.5 w-48 p-2 rounded-xl bg-gray-900 text-white text-[10px] shadow-lg leading-normal z-20">
                      {t.trustTooltip}
                    </div>
                  </div>
                  <p className="text-[10px] text-gray-500 mt-1">{L('Score', 'Score', 'स्कोर')}: {bharosa.score}/100</p>
                </div>
              </div>

              {profile.rewards?.on && (reward.earned_paise > 0 || selectedBalance > 0) && (
                <div className="flex items-center gap-3 p-3 rounded-2xl bg-gradient-to-r from-amber-50 to-white border border-amber-200">
                  <span className="text-2xl">🎁</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-black text-amber-900">
                      {L(`Inaam: ${formatPaise(reward.points_paise)}`, `Rewards: ${formatPaise(reward.points_paise)}`, `इनाम: ${formatPaise(reward.points_paise)}`)}
                    </p>
                    <p className="text-[10px] text-amber-800/80">
                      {L(`${profile.rewards.days} din mein chukaane par ${profile.rewards.pct}% • ab tak ${formatPaise(reward.earned_paise)} kamaya`, `${profile.rewards.pct}% for paying within ${profile.rewards.days} days • ${formatPaise(reward.earned_paise)} earned so far`, `${profile.rewards.days} दिन में चुकाने पर ${profile.rewards.pct}% • अब तक ${formatPaise(reward.earned_paise)} कमाया`)}
                    </p>
                  </div>
                  {reward.points_paise > 0 && selectedBalance > 0 && (
                    <button
                      onClick={() => {
                        const use = Math.min(reward.points_paise, selectedBalance);
                        if (!confirm(L(`${formatPaise(use)} inaam baaki mein se kaat dein?`, `Use ${formatPaise(use)} of rewards against the balance?`, `${formatPaise(use)} इनाम बाकी में से काट दें?`))) return;
                        onAddTransaction({ customer_id: selectedCustomer.id, type: 'payment', amount_paise: use, note: L('Inaam (reward) se', 'Paid with rewards', 'इनाम से'), source: 'manual', reward: true });
                      }}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 text-white text-[11px] font-black whitespace-nowrap"
                    >
                      {L('Use karein', 'Use', 'इस्तेमाल करें')}
                    </button>
                  )}
                </div>
              )}

              {/* Action Buttons Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  onClick={() => {
                    setTxType('credit');
                    setIsAddTxOpen(true);
                  }}
                  className="py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs"
                >
                  <ArrowUpRight className="w-4 h-4" />
                  <span>+ {L('Udhaar dein', 'Give credit', 'उधार दें')}</span>
                </button>

                <button
                  onClick={() => {
                    setTxType('payment');
                    setIsAddTxOpen(true);
                  }}
                  className="py-2.5 px-3 rounded-xl bg-wa hover:bg-wa-dark text-brand-900 font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs"
                >
                  <ArrowDownLeft className="w-4 h-4" />
                  <span>{L('Jama karein', 'Payment received', 'जमा करें')}</span>
                </button>

                <button
                  onClick={() => onOpenUpiQr(selectedCustomer.name, selectedBalance)}
                  disabled={selectedBalance <= 0}
                  className="py-2.5 px-3 rounded-xl bg-white hover:bg-emerald-50 text-brand-900 font-bold text-xs flex items-center justify-center gap-1.5 border border-line-strong disabled:opacity-40"
                >
                  <QrCode className="w-4 h-4" />
                  <span>UPI QR</span>
                </button>

                <button
                  onClick={handleWhatsAppReminder}
                  disabled={selectedBalance <= 0}
                  title={selectedCustomer.phone ? L('WhatsApp mein reminder kholein', 'Open reminder in WhatsApp', 'व्हाट्सऐप में रिमाइंडर खोलें') : L('WhatsApp khulega, contact aap chunenge', 'WhatsApp opens; you pick the contact', 'व्हाट्सऐप खुलेगा, कॉन्टैक्ट आप चुनेंगे')}
                  className="py-2.5 px-3 rounded-xl bg-brand hover:bg-brand-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs disabled:opacity-40"
                >
                  <Send className="w-4 h-4" />
                  <span>{L('WhatsApp', 'WhatsApp', 'व्हाट्सऐप')}</span>
                </button>
              </div>

              {/* Phone & consent (DPDP) */}
              <div className="p-3 rounded-2xl border border-line bg-white text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-brand" /> {L('Phone aur sehmati', 'Phone & consent', 'फ़ोन और सहमति')}
                  </span>
                  {selectedCustomer.consent_given_at ? (
                    <button
                      onClick={() => {
                        if (confirm(L('Grahak ne sehmati wapas li? Phone number delete ho jayega, udhaar ka hisaab rahega.', 'Customer withdrew consent? The phone number will be deleted; the credit record stays.', 'ग्राहक ने सहमति वापस ली? फ़ोन नंबर डिलीट हो जाएगा, उधार का हिसाब रहेगा।'))) {
                          onWithdrawConsent(selectedCustomer.id);
                          setSelectedCustomer({ ...selectedCustomer, phone: '', consent_given_at: null });
                        }
                      }}
                      className="text-rose-600 font-bold hover:underline"
                    >
                      {L('Sehmati wapas / number hatao', 'Withdraw consent / remove number', 'सहमति वापस / नंबर हटाओ')}
                    </button>
                  ) : (
                    !isConsentFormOpen && (
                      <button onClick={() => setIsConsentFormOpen(true)} className="text-brand font-bold hover:underline">
                        + {L('Number jodein', 'Add number', 'नंबर जोड़ें')}
                      </button>
                    )
                  )}
                </div>
                {!selectedCustomer.consent_given_at && !isConsentFormOpen && (
                  <p className="text-[11px] text-gray-500">{L('WhatsApp reminder ke liye grahak ki sehmati se number save karein.', 'Save the number with the customer’s consent to send WhatsApp reminders.', 'व्हाट्सऐप रिमाइंडर के लिए ग्राहक की सहमति से नंबर सेव करें।')}</p>
                )}
                {isConsentFormOpen && (
                  <form onSubmit={handleRecordConsent} className="space-y-2">
                    <input
                      type="tel"
                      value={consentPhone}
                      onChange={(e) => setConsentPhone(e.target.value)}
                      placeholder={L('10 ank ka mobile number', '10-digit mobile number', '10 अंक का मोबाइल नंबर')}
                      className="w-full p-2 rounded-lg border border-line-strong"
                    />
                    <label className="flex items-start gap-2 text-[11px] text-gray-700">
                      <input type="checkbox" checked={consentChecked} onChange={(e) => setConsentChecked(e.target.checked)} className="mt-0.5" />
                      <span>{CONSENT_TEXT}</span>
                    </label>
                    {formError && <p className="text-[11px] text-rose-600 font-bold">{formError}</p>}
                    <div className="flex gap-2">
                      <button type="submit" className="flex-1 py-1.5 rounded-lg bg-brand-900 text-white font-bold">{L('Save', 'Save', 'सेव')}</button>
                      <button type="button" onClick={() => setIsConsentFormOpen(false)} className="px-3 py-1.5 rounded-lg bg-gray-100 font-bold">{L('Cancel', 'Cancel', 'रद्द')}</button>
                    </div>
                  </form>
                )}
              </div>

              {/* Receipt for the entry just saved */}
              {lastReceipt && lastReceipt.customerId === selectedCustomer.id && (
                <div className="p-3 rounded-2xl bg-emerald-50 border border-line-strong text-xs flex items-center justify-between gap-2">
                  <span className="font-bold text-emerald-900">
                    {L('Entry save ho gayi. Naya baaki', 'Entry saved. New balance', 'एंट्री सेव हो गई। नया बाकी')} {formatPaise(Math.max(0, lastReceipt.balancePaise))}.
                  </span>
                  {selectedCustomer.receipts_opt_in && selectedCustomer.phone ? (
                    <button
                      onClick={() => {
                        const text = buildReceiptMessage({
                          type: lastReceipt.type,
                          amountPaise: lastReceipt.amountPaise,
                          balancePaise: lastReceipt.balancePaise,
                          shopName: profile.name,
                          language: profile.reminder_settings.language,
                          statementUrl: customerStatementUrl(profile, selectedCustomer),
                        });
                        const url = createWhatsAppUrl(selectedCustomer.phone, text);
                        if (url) window.open(url, '_blank', 'noopener');
                        setLastReceipt(null);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-wa text-brand-900 font-bold shrink-0"
                    >
                      {L('Receipt bhejein', 'Send receipt', 'रसीद भेजें')}
                    </button>
                  ) : (
                    <button onClick={() => setLastReceipt(null)} className="text-gray-500 font-bold shrink-0">OK</button>
                  )}
                </div>
              )}

              <CustomerExtras
                key={selectedCustomer.id}
                customer={selectedCustomer}
                profile={profile}
                mode={mode}
                transactions={selectedTxHistory}
                score={bharosa.score}
                onPatch={(updates) => {
                  onUpdateCustomer(selectedCustomer.id, updates);
                  setSelectedCustomer({ ...selectedCustomer, ...updates });
                }}
              />

              {/* Transactions Timeline */}
              <div>
                <h4 className="text-xs font-bold text-ink uppercase tracking-wider mb-2.5">
                  {t.transactionsTimeline} ({selectedTxHistory.length})
                </h4>

                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {selectedTxHistory.map((tx) => {
                    const isCredit = tx.type === 'credit';
                    return (
                      <div
                        key={tx.id}
                        className="p-3 rounded-xl bg-gray-50 border border-gray-100 flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                              isCredit ? 'bg-rose-100 text-rose-600' : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {isCredit ? (
                              <ArrowUpRight className="w-4 h-4" />
                            ) : (
                              <ArrowDownLeft className="w-4 h-4" />
                            )}
                          </div>
                          <div>
                            <p className="font-bold text-ink">{tx.items?.length ? L('Saman liya', 'Items taken', 'सामान लिया') : tx.note || L('Saman', 'Items', 'सामान')}</p>
                            {tx.items?.length ? (
                              <div className="flex flex-wrap gap-1 mt-0.5">
                                {tx.items.map((it, k) => (
                                  <span key={k} className="px-1.5 py-0.5 rounded-md bg-white border border-line text-[10px] font-semibold text-gray-700">
                                    {it.name} ×{it.qty}
                                  </span>
                                ))}
                              </div>
                            ) : null}
                            <p className="text-[10px] text-gray-400">
                              {formatRelativeDate(tx.confirmed_at, language)} • {tx.source}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span className={`font-black text-sm ${isCredit ? 'text-rose-600' : 'text-emerald-700'}`}>
                            {isCredit ? '+' : '-'}
                            {formatPaise(tx.amount_paise)}
                          </span>
                          <button
                            onClick={() => {
                              if (confirm(L(`Yeh entry (${isCredit ? 'udhaar' : 'jama'} ${formatPaise(tx.amount_paise)}) galat hai? Delete karein — baaki rashi apne-aap theek ho jayegi.`, `Delete this wrong entry (${isCredit ? 'credit' : 'payment'} ${formatPaise(tx.amount_paise)})? The balance corrects itself.`, `यह एंट्री (${isCredit ? 'उधार' : 'जमा'} ${formatPaise(tx.amount_paise)}) ग़लत है? डिलीट करें — बाकी राशि अपने-आप ठीक हो जाएगी।`))) {
                                onDeleteTransaction(tx.id);
                              }
                            }}
                            className="p-1 rounded-lg text-gray-300 hover:text-rose-600 hover:bg-rose-50"
                            title={L('Galat entry delete karein', 'Delete wrong entry', 'ग़लत एंट्री डिलीट करें')}
                            aria-label={L('Entry delete karein', 'Delete entry', 'एंट्री डिलीट करें')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {selectedTxHistory.length === 0 && (
                    <p className="text-xs text-gray-400 italic text-center py-4">
                      {t.emptyTransactions}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Footer with Delete / Manage */}
            <div className="p-3 bg-gray-50 border-t border-gray-100 flex justify-between items-center text-xs">
              <button onClick={handleExportCustomer} className="text-brand hover:underline font-bold flex items-center gap-1">
                <Download className="w-3.5 h-3.5" />
                <span>{L('Grahak ka data export', 'Export customer data', 'ग्राहक का डेटा एक्सपोर्ट')}</span>
              </button>
              <button
                onClick={() => {
                  if (confirm(L(`${selectedCustomer.name} ka saara data (khata, reminders, phone) hamesha ke liye delete karein? Yeh wapas nahi hoga.`, `Permanently delete all of ${selectedCustomer.name}'s data (entries, reminders, phone)? This cannot be undone.`, `${selectedCustomer.name} का सारा डेटा (खाता, रिमाइंडर, फ़ोन) हमेशा के लिए डिलीट करें? यह वापस नहीं होगा।`))) {
                    onDeleteCustomer(selectedCustomer.id);
                    setSelectedCustomer(null);
                  }
                }}
                className="text-rose-600 hover:text-rose-800 font-bold flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{L('Data delete karein', 'Delete data', 'डेटा डिलीट करें')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Transaction Modal */}
      {isAddTxOpen && selectedCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <form
            onSubmit={handleSaveTransaction}
            className="bg-white w-full max-w-md rounded-3xl shadow-xl border border-line p-5 space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-sm text-brand-900">
                {txType === 'credit' ? L('Naya udhaar jodein (+)', 'Add credit (+)', 'नया उधार जोड़ें (+)') : L('Payment jama karein (-)', 'Record payment (-)', 'पेमेंट जमा करें (-)')}
              </h3>
              <button
                type="button"
                onClick={() => setIsAddTxOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-muted">
              {L('Grahak', 'Customer', 'ग्राहक')}: <span className="font-bold text-ink">{selectedCustomer.name}</span>
            </p>

            {txType === 'credit' && (
              <div>
                <label className="text-xs font-bold text-gray-700 block mb-1">{L('Kya saman liya? (catalog se)', 'What did they take? (from catalog)', 'क्या सामान लिया? (कैटलॉग से)')}</label>
                <ProductPicker catalog={catalog} items={txItems} onChange={changeItems} />
              </div>
            )}

            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">
                {L('Rashi', 'Amount', 'राशि')} (₹)
                {txItems.length > 0 && <span className="font-normal text-muted"> · {L('saman se bhara, badal sakte hain', 'filled from items, you can change it', 'सामान से भरा, बदल सकते हैं')}</span>}
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                placeholder="₹ 500"
                className="w-full p-2.5 rounded-xl border border-line-strong text-lg font-black text-brand-900 focus:outline-none focus:ring-2 focus:ring-wa"
                autoFocus={txType !== 'credit' || !catalog.length}
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {(txType === 'payment' && selectedBalance > 0 ? [selectedBalance / 100, 100, 200, 500, 1000] : [50, 100, 200, 500, 1000, 2000]).map((r, i) => (
                  <button
                    key={`${r}-${i}`}
                    type="button"
                    onClick={() => setTxAmount(String(r))}
                    className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-line text-[11px] font-bold text-brand-900 hover:bg-emerald-100"
                  >
                    {txType === 'payment' && i === 0 && selectedBalance > 0 ? `${L('Poora', 'Full', 'पूरा')} ₹${r}` : `₹${r}`}
                  </button>
                ))}
              </div>
            </div>
              {txType === 'credit' && selectedCustomer.credit_limit_paise && (parseRupeeInput(txAmount) ?? 0) > 0 &&
                selectedBalance + (parseRupeeInput(txAmount) ?? 0) > selectedCustomer.credit_limit_paise && (
                  <p className="text-[11px] font-bold text-amber-800 mt-1">
                    ⚠️{' '}
                    {L(
                      `Is entry ke baad baaki ${formatPaise(selectedBalance + (parseRupeeInput(txAmount) ?? 0))} hoga, jo aapki seema ${formatPaise(selectedCustomer.credit_limit_paise)} se zyada hai. Phir bhi save kar sakte hain.`,
                      `After this entry the balance will be ${formatPaise(selectedBalance + (parseRupeeInput(txAmount) ?? 0))}, above your limit of ${formatPaise(selectedCustomer.credit_limit_paise)}. You can still save.`,
                      `इस एंट्री के बाद बाकी ${formatPaise(selectedBalance + (parseRupeeInput(txAmount) ?? 0))} होगा, जो आपकी सीमा ${formatPaise(selectedCustomer.credit_limit_paise)} से ज़्यादा है। फिर भी सेव कर सकते हैं।`,
                    )}
                  </p>
                )}

            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">{L('Saman / note', 'Items / note', 'सामान / नोट')}</label>
              <input
                type="text"
                value={txNote}
                onChange={(e) => setTxNote(e.target.value)}
                placeholder={L('jaise Atta, Doodh, Cheeni', 'e.g. flour, milk, sugar', 'जैसे आटा, दूध, चीनी')}
                className="w-full p-2.5 rounded-xl border border-line-strong text-xs focus:outline-none focus:ring-2 focus:ring-wa"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {(txType === 'credit' ? creditChips : [L('Cash', 'Cash', 'नकद'), 'UPI', 'PhonePe', 'Paytm']).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setTxNote((v) => (v.trim() ? `${v.trim()}, ${n}` : n))}
                    className="px-2 py-0.5 rounded-lg bg-gray-50 border border-gray-200 text-[11px] font-semibold text-gray-700 hover:bg-gray-100"
                  >
                    + {n}
                  </button>
                ))}
              </div>
            </div>

            {formError && <p className="text-xs text-rose-600 font-bold">{formError}</p>}
            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-brand-900 text-white font-bold text-xs"
              >
                {L('Save karein', 'Save', 'सेव करें')}
              </button>
              <button
                type="button"
                onClick={() => setIsAddTxOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-gray-100 text-gray-600 font-bold text-xs"
              >
                {L('Cancel', 'Cancel', 'रद्द करें')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add New Customer Modal */}
      {isAddCustomerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <form
            onSubmit={handleSaveCustomer}
            className="bg-white w-full max-w-md rounded-3xl shadow-xl border border-line p-5 space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-sm text-brand-900">{L('Naya grahak jodein', 'Add new customer', 'नया ग्राहक जोड़ें')}</h3>
              <button
                type="button"
                onClick={() => setIsAddCustomerOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">{L('Grahak ka naam', 'Customer name', 'ग्राहक का नाम')}</label>
              <input
                type="text"
                required
                value={newCustName}
                onChange={(e) => setNewCustName(e.target.value)}
                placeholder={L('jaise Rakesh Sharma (Gali 4)', 'e.g. Rakesh Sharma (Lane 4)', 'जैसे राकेश शर्मा (गली 4)')}
                className="w-full p-2.5 rounded-xl border border-line-strong text-xs font-bold focus:outline-none focus:ring-2 focus:ring-wa"
                autoFocus={txType !== 'credit' || !catalog.length}
              />
              {newCustName.trim() && duplicateOf(newCustName) && (
                <p className="text-[11px] font-bold text-amber-700 mt-1">
                  {L(
                    `Is naam ka grahak pehle se hai. Pehchan ke liye gali/kaam jodein, jaise "${newCustName.trim()} (Gali 2)".`,
                    `A customer with this name exists. Add a lane or job to tell them apart, e.g. "${newCustName.trim()} (Lane 2)".`,
                    `इस नाम का ग्राहक पहले से है। पहचान के लिए गली/काम जोड़ें, जैसे "${newCustName.trim()} (गली 2)"।`,
                  )}
                </p>
              )}
            </div>

            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">{L('Mobile number (WhatsApp)', 'Mobile number (WhatsApp)', 'मोबाइल नंबर (व्हाट्सऐप)')}</label>
              <input
                type="tel"
                value={newCustPhone}
                onChange={(e) => setNewCustPhone(e.target.value)}
                placeholder={L('Zaroori nahi — sirf grahak ki sehmati se', 'Optional — only with the customer’s consent', 'ज़रूरी नहीं — सिर्फ़ ग्राहक की सहमति से')}
                className="w-full p-2.5 rounded-xl border border-line-strong text-xs focus:outline-none focus:ring-2 focus:ring-wa"
              />
              {newCustPhone.trim() && (
                <label className="flex items-start gap-2 mt-2 text-[11px] text-gray-700">
                  <input type="checkbox" checked={newCustConsent} onChange={(e) => setNewCustConsent(e.target.checked)} className="mt-0.5" />
                  <span>{CONSENT_TEXT}</span>
                </label>
              )}
            </div>

            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">{L('Pata ya note', 'Address or note', 'पता या नोट')}</label>
              <input
                type="text"
                value={newCustNote}
                onChange={(e) => setNewCustNote(e.target.value)}
                placeholder={L('jaise Makaan 12, Teacher', 'e.g. House 12, teacher', 'जैसे मकान 12, टीचर')}
                className="w-full p-2.5 rounded-xl border border-line-strong text-xs focus:outline-none focus:ring-2 focus:ring-wa"
              />
            </div>

            {formError && <p className="text-xs text-rose-600 font-bold">{formError}</p>}
            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-brand-900 text-white font-bold text-xs"
              >
                {L('Grahak jodein', 'Add customer', 'ग्राहक जोड़ें')}
              </button>
              <button
                type="button"
                onClick={() => setIsAddCustomerOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-gray-100 text-gray-600 font-bold text-xs"
              >
                {L('Cancel', 'Cancel', 'रद्द करें')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
