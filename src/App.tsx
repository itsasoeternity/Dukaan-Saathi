import { LangProvider, pick } from './lib/i18n';
import React, { useEffect, useMemo, useState } from 'react';
import { businessInfo, rememberLang } from './lib/business';
import { businessUi } from './lib/businessUi';
import { setBusinessContext } from './services/api';
import { Header } from './components/common/Header';
import { Navigation, NavTab } from './components/common/Navigation';
import { UndoToast } from './components/common/UndoToast';
import { DemoGuideModal } from './components/common/DemoGuideModal';
import { ConsentModal } from './components/common/ConsentModal';
import { UpiQrModal } from './components/common/UpiQrModal';

import { HomeDashboard } from './components/home/HomeDashboard';
import { ExcelExportButton } from './components/common/ExcelExportButton';

import { useLedger, type NewTransaction } from './hooks/useLedger';
import { useStockAlerts } from './hooks/useStockAlerts';
import { khataSales, stockInsights } from './lib/stockIntel';
import { createDistributorOrderText, createWhatsAppUrl } from './utils/whatsapp';
import { useWaInbox, type WaEntry } from './hooks/useWaInbox';
import { WhatsAppSaathi } from './components/settings/WhatsAppSaathi';
import { RewardsCard } from './components/settings/RewardsCard';
import { TestimonialCard } from './components/settings/TestimonialCard';
import type { WaStatus } from './services/account';
import { StockAlertList, StockAlertToast } from './components/stock/StockAlerts';
import { useStock } from './hooks/useStock';
import { Language } from './types';
import { useShopSync } from './hooks/useShopSync';
import { useTools } from './hooks/useTools';
import { useSelf } from './hooks/useSelf';
import { UpiAutoToast, useUpiAutoCapture } from './components/self/UpiAutoCapture';
import { dueBills } from './lib/selfFinance';
import { hasUnsynced } from './lib/storage';
import type { PublicShop } from './services/account';
import { useJoins } from './hooks/useJoins';
import { JoinActivity } from './components/join/JoinRequests';
import type { JoinRequest } from './hooks/useJoins';
import type { ImportedContact } from './lib/campaign';
import { Crown } from 'lucide-react';
import { recoveryStats } from './lib/recovery';

// Screens load in their own chunks so the first page opens fast; all are fetched right after it.
const screenLoaders = {
  AssistantChat: () => import('./components/assistant/AssistantChat'),
  KhataScreen: () => import('./components/khata/KhataScreen'),
  RemindersScreen: () => import('./components/reminders/RemindersScreen'),
  StockScreen: () => import('./components/stock/StockScreen'),
  InsightsScreen: () => import('./components/insights/InsightsScreen'),
  SettingsScreen: () => import('./components/settings/SettingsScreen'),
  BillsScreen: () => import('./components/bills/BillsScreen'),
  SelfApp: () => import('./components/self/SelfApp'),
  PremiumScreen: () => import('./components/premium/PremiumScreen'),
  ToolsScreen: () => import('./components/tools/ToolsScreen'),
};
const AssistantChat = React.lazy(() => screenLoaders.AssistantChat().then((m) => ({ default: m.AssistantChat })));
const KhataScreen = React.lazy(() => screenLoaders.KhataScreen().then((m) => ({ default: m.KhataScreen })));
const RemindersScreen = React.lazy(() => screenLoaders.RemindersScreen().then((m) => ({ default: m.RemindersScreen })));
const StockScreen = React.lazy(() => screenLoaders.StockScreen().then((m) => ({ default: m.StockScreen })));
const InsightsScreen = React.lazy(() => screenLoaders.InsightsScreen().then((m) => ({ default: m.InsightsScreen })));
const SettingsScreen = React.lazy(() => screenLoaders.SettingsScreen().then((m) => ({ default: m.SettingsScreen })));
const BillsScreen = React.lazy(() => screenLoaders.BillsScreen().then((m) => ({ default: m.BillsScreen })));
const SelfApp = React.lazy(() => screenLoaders.SelfApp().then((m) => ({ default: m.SelfApp })));
const ToolsScreen = React.lazy(() => screenLoaders.ToolsScreen().then((m) => ({ default: m.ToolsScreen })));
const PremiumScreen = React.lazy(() => screenLoaders.PremiumScreen().then((m) => ({ default: m.PremiumScreen })));
/** Fetch every screen in the background once the first one is on screen, so switching tabs is instant. */
function prefetchScreens() {
  const run = () => Object.values(screenLoaders).forEach((load) => load().catch(() => undefined));
  const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
  if (w.requestIdleCallback) w.requestIdleCallback(run);
  else window.setTimeout(run, 1500);
}
const ScreenFallback = () => <div className="h-40 rounded-2xl bg-surface-2 animate-pulse" aria-hidden="true" />;

interface AppProps {
  /** 'shop' = logged in, data synced to the server; 'demo' = sample data in this browser only. */
  mode: 'shop' | 'demo';
  shop?: PublicShop;
  onLogout: () => void;
}

export default function App({ mode, shop, onLogout }: AppProps) {
  useEffect(prefetchScreens, []);
  const {
    profile,
    setProfile,
    customers,
    transactions,
    reminders,
    bills,
    campaigns,
    createBill,
    cancelBill,
    setBillShareKey,
    saveCampaign,
    markCampaignSent,
    deleteCampaign,
    customerBalances,
    todaySummary,
    totalUdhaar,
    overdueCustomers,
    topDebtors,
    topCustomersThisWeek,
    cashFlow7Days,
    lastAction,
    addTransaction,
    undoLastTransaction,
    clearUndo,
    deleteTransaction,
    deleteTransactionsFor,
    addCustomer,
    updateCustomer,
    recordConsent,
    withdrawConsent,
    deleteCustomer,
    exportCustomerData,
    logReminderOpened,
    resetToDemo: resetLedgerToDemo,
    clearAllData,
    exportData,
    importData,
  } = useLedger();

  const {
    catalog,
    scans,
    reorderList,
    orders,
    markSupplierOrdered,
    markSupplierReceived,
    paySupplier,
    repeatOrder,
    setSupplierPhone,
    lowStockProducts,
    outOfStockProducts,
    latestChanges,
    compareWithPreviousScan,
    addScan,
    updateProduct,
    applyBillStock,
    stockIn,
    addProduct,
    addToReorder,
    updateReorderQty,
    removeFromReorder,
    clearReorder,
    populateReorderFromLowStock,
    exportReorderCsv,
    resetStockToDemo,
  } = useStock(profile.id);

  /* Khata entries with products take them off the shelf; deleting or undoing an entry puts them back. */
  const addTx = React.useCallback(
    (tx: NewTransaction) => {
      const t = addTransaction(tx);
      if ((t.type === 'credit' || t.type === 'sale') && t.items?.length) applyBillStock(t.items, 1);
      return t;
    },
    [addTransaction, applyBillStock],
  );
  const deleteTx = (id: string) => {
    const t = transactions.find((x) => x.id === id);
    if ((t?.type === 'credit' || t?.type === 'sale') && t.items?.length) applyBillStock(t.items, -1);
    deleteTransaction(id);
  };
  const undoTx = () => {
    const t = lastAction?.transaction;
    if ((t?.type === 'credit' || t?.type === 'sale') && t.items?.length) applyBillStock(t.items, -1);
    return undoLastTransaction();
  };

  const selfApi = useSelf({ addTransaction, deleteTransactionsFor });
  const toolsApi = useTools();
  // Android app: UPI payments from GPay / PhonePe / Paytm notifications go into the personal book.
  const upiAuto = useUpiAutoCapture({ self: selfApi.self, actions: selfApi, addTransaction }, mode === 'shop' && !!profile.consent_accepted);

  const sync = useShopSync(mode === 'shop', {
    profile, customers, transactions, reminders, catalog, scans, reorder: reorderList, bills, campaigns, orders, self: selfApi.self, tools: toolsApi.tools,
  });

  const AL = (h: string, e: string, hi: string) => pick(profile.language, h, e, hi);
  const handleLogout = async () => {
    await sync.flush();
    if (mode === 'shop' && hasUnsynced()) {
      const ok = confirm(
        AL(
          'Kuch entries abhi server par nahi pahunchi (net nahi hai). Logout karne par woh is phone se mit jayengi. Phir bhi logout karein?',
          'Some entries have not reached the server yet (no internet). Logging out will remove them from this phone. Log out anyway?',
          'कुछ एंट्री अभी सर्वर पर नहीं पहुँचीं (नेट नहीं है)। लॉगआउट करने पर वे इस फ़ोन से मिट जाएँगी। फिर भी लॉगआउट करें?',
        ),
      );
      if (!ok) return;
    }
    onLogout();
  };

  const [currentTab, setCurrentTab] = useState<NavTab>('home');
  const qtyText = (q: number, unit: string) => `${Math.round(q * 1000) / 1000} ${unit}`;
  const stockAlerts = useStockAlerts(catalog, {
    title: (a) =>
      a.out
        ? AL(`⛔ ${a.name} khatam ho gaya`, `⛔ ${a.name} is out of stock`, `⛔ ${a.name} ख़त्म हो गया`)
        : AL(`⚠️ ${a.name}: sirf ${qtyText(a.qty, a.unit)} bacha`, `⚠️ ${a.name}: only ${qtyText(a.qty, a.unit)} left`, `⚠️ ${a.name}: सिर्फ़ ${qtyText(a.qty, a.unit)} बचा`),
    body: () => AL('Dukaan Saathi mein stock dekhein aur order karein.', 'Open Dukaan Saathi to check stock and reorder.', 'दुकान साथी में स्टॉक देखें और ऑर्डर करें।'),
  });
  /** One tap from a stock alert: put the item on the order list and send the supplier a WhatsApp order. */
  const quickOrder = (productId: string) => {
    const p = catalog.find((x) => x.id === productId);
    if (!p) return openStock();
    const ins = stockInsights(catalog, [...bills, ...khataSales(transactions)]).find((i) => i.product.id === p.id);
    const quantity = Math.max(1, ins?.suggest || p.low_stock_threshold || 1);
    addToReorder({ product_id: p.id, product_name: p.name, quantity, unit: p.unit, supplier_name: p.supplier_name, supplier_phone: p.supplier_phone });
    const url = p.supplier_phone ? createWhatsAppUrl(p.supplier_phone, createDistributorOrderText(p.supplier_name || AL('Supplier', 'Supplier', 'सप्लायर'), profile.name, [{ product_name: p.name, quantity, unit: p.unit }], profile.language)) : null;
    if (url) {
      window.open(url, '_blank', 'noopener');
      markSupplierOrdered(p.supplier_name);
      stockAlerts.clearFresh();
    } else openStock();
  };
  const openStock = () => {
    setSpace('business');
    setCurrentTab('stock');
    setJoinsOpen(false);
    stockAlerts.clearFresh();
    stockAlerts.markSeen();
  };
  const [premiumOpen, setPremiumOpen] = useState(false);
  // "Saathi ne is mahine ₹X wapas dilaya": payments within 7 days of a reminder, this calendar month.
  const recoveredThisMonth = useMemo(() => {
    const d = new Date();
    return recoveryStats(transactions, reminders, new Date(d.getFullYear(), d.getMonth(), 1), new Date(d.getFullYear(), d.getMonth() + 1, 1)).via_reminder_paise;
  }, [transactions, reminders]);
  const trial = mode === 'shop' && shop?.access?.state === 'trial' ? shop.access : null;
  React.useEffect(() => {
    const open = () => mode === 'shop' && setPremiumOpen(true);
    window.addEventListener('ds-premium', open);
    return () => window.removeEventListener('ds-premium', open);
  }, [mode]);

  // Two spaces in one app: the shop (business) and the owner's own money (self). Remembered on this phone.
  const [space, setSpaceState] = useState<'business' | 'self'>(() => {
    try {
      // Bank / UPI SMS shared from the phone's SMS app (PWA share target) open the personal space.
      const q = new URLSearchParams(window.location.search);
      const shared = [q.get('share_title'), q.get('share_text')].filter(Boolean).join('\n').trim();
      if (shared) {
        sessionStorage.setItem('ds_shared_sms', shared.slice(0, 20000));
        window.history.replaceState(null, '', window.location.pathname);
        localStorage.setItem('dukaan_saathi_space', 'self');
        return 'self';
      }
      return localStorage.getItem('dukaan_saathi_space') === 'self' ? 'self' : 'business';
    } catch {
      return 'business';
    }
  });
  // A personal-only account has no shop space at all.
  const personalOnly = mode === 'shop' && shop?.kind === 'personal';
  const shownSpace = personalOnly ? 'self' : space;
  const setSpace = (s: 'business' | 'self') => {
    setSpaceState(s);
    try {
      localStorage.setItem('dukaan_saathi_space', s);
    } catch {
      // ignore
    }
    window.scrollTo({ top: 0 });
  };
  const [isDemoGuideOpen, setIsDemoGuideOpen] = useState(false);

  // Customers who scanned the shop's QR / NFC tag.
  // As soon as a customer submits the QR form, the khata entry is written here (no owner step).
  const customersRef = React.useRef(customers);
  customersRef.current = customers;
  const takeJoin = (j: JoinRequest) => {
    const existing = customersRef.current.find((c) => c.phone && c.phone === j.phone);
    const customer =
      existing ??
      addCustomer({
        name: j.name,
        phone: j.phone,
        note: j.note,
        consent_given_at: j.created_at,
        email: j.email || undefined,
        source: 'qr',
        marketing_opt_in: j.marketing_opt_in,
        receipts_opt_in: true,
      });
    if (!existing) customersRef.current = [customer, ...customersRef.current];
    if (j.amount_paise && j.amount_paise > 0) {
      addTransaction({
        customer_id: customer.id,
        type: 'credit',
        amount_paise: j.amount_paise,
        note: j.note ? `QR: ${j.note}` : AL('QR se khata (grahak ne likha)', 'Khata via QR (entered by customer)', 'QR से खाता (ग्राहक ने लिखा)'),
        source: 'manual',
      });
    }
    return { customerId: customer.id, existing: Boolean(existing) };
  };
  const joinApi = useJoins(mode === 'shop', takeJoin);

  // Entries the owner made on WhatsApp: written into the khata here (new customers created by name).
  const applyWa = (e: WaEntry) => {
    let cid: string | null = null;
    if (e.kind === 'credit' || e.kind === 'payment') {
      const known = e.customer_id && !e.customer_id.startsWith('new:') ? customersRef.current.find((c) => c.id === e.customer_id) : undefined;
      if (known) cid = known.id;
      else {
        const name = e.customer_name.trim() || 'Grahak';
        const byName = customersRef.current.find((c) => c.name.toLowerCase() === name.toLowerCase());
        const c = byName ?? addCustomer({ name, phone: '', note: '', consent_given_at: null });
        if (!byName) customersRef.current = [c, ...customersRef.current];
        cid = c.id;
      }
    }
    if (!(e.amount_paise > 0)) return;
    addTx({
      customer_id: cid,
      type: e.kind,
      amount_paise: e.amount_paise,
      note: e.note,
      source: 'text',
      confirmed_at: e.created_at,
      ...(e.items?.length ? { items: e.items } : {}),
      ...(e.kind === 'expense' ? { category: e.category ?? 'Other', ...(e.book === 'self' ? { book: 'self' as const } : {}) } : {}),
    });
  };
  const waInbox = useWaInbox(mode === 'shop', applyWa);
  const [waStatus, setWaStatus] = useState<WaStatus | null>(null);
  const openWhatsAppSetup = () => {
    setSpace('business');
    setCurrentTab('settings');
    window.setTimeout(() => document.getElementById('wa-saathi')?.scrollIntoView({ behavior: 'smooth' }), 250);
  };
  const [joinsOpen, setJoinsOpen] = useState(false);
  const [khataFocus, setKhataFocus] = useState<{ id: string; nonce: number } | null>(null);
  const [addCustomerNonce, setAddCustomerNonce] = useState(0);
  const openCustomer = (id: string) => {
    setSpace('business');
    setCurrentTab('khata');
    setKhataFocus({ id, nonce: Date.now() });
    setJoinsOpen(false);
  };
  React.useEffect(() => {
    // Tapping the phone notification opens the khata.
    const onSw = (e: MessageEvent) => {
      if (e.data?.type === 'ds-join' && e.data.open === 'khata') {
        setSpace('business');
        setCurrentTab('khata');
      }
    };
    navigator.serviceWorker?.addEventListener('message', onSw);
    if (new URLSearchParams(window.location.search).get('tab') === 'khata') {
      setCurrentTab('khata');
      window.history.replaceState(null, '', '/');
    }
    return () => navigator.serviceWorker?.removeEventListener('message', onSw);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Contacts picked from the phone or a VCF/CSV file become customers (owner confirmed consent).
  const importContacts = (list: ImportedContact[], marketing: boolean) => {
    const have = new Set(customers.map((c) => c.phone).filter(Boolean));
    const now = new Date().toISOString();
    let n = 0;
    for (const c of list) {
      if (have.has(c.phone)) continue;
      have.add(c.phone);
      addCustomer({ name: c.name, phone: c.phone, note: '', consent_given_at: now, source: 'contacts', marketing_opt_in: marketing, receipts_opt_in: true });
      n++;
    }
    return n;
  };
  const [externalVoiceTrigger, setExternalVoiceTrigger] = useState(false);

  // UPI QR Modal state
  const [upiQrState, setUpiQrState] = useState<{ isOpen: boolean; customerName: string; amountPaise: number }>({
    isOpen: false,
    customerName: '',
    amountPaise: 0,
  });

  const handleLanguageChange = (lang: Language) => {
    setProfile({ ...profile, language: lang });
    rememberLang(lang);
  };

  // The AI is told what kind of business this is (grocery, pharmacy, salon...).
  React.useEffect(() => {
    setBusinessContext(businessInfo(profile.business_type).ai);
    // Colour theme and wording follow the business type (see index.css and lib/businessUi.ts).
    const biz = businessInfo(profile.business_type).id;
    document.documentElement.dataset.biz = biz;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', businessUi(biz).themeColor);
    return () => {
      delete document.documentElement.dataset.biz;
    };
  }, [profile.business_type]);

  const handleOpenUpiQr = (customerName: string, amountPaise: number) => {
    setUpiQrState({ isOpen: true, customerName, amountPaise: Math.max(100, amountPaise) });
  };

  // Demo step runner from the Demo Guide modal
  const handleRunDemoStep = (stepIndex: number) => {
    if (stepIndex === 0) {
      // Step 1: Voice Khata Entry
      setCurrentTab('assistant');
      setExternalVoiceTrigger(true);
    } else if (stepIndex === 1) {
      // Step 2: Query balance
      setCurrentTab('assistant');
    } else if (stepIndex === 2) {
      // Step 3: Scan Shelf
      setCurrentTab('stock');
    } else if (stepIndex === 3) {
      // Step 4: Send Reminder
      setCurrentTab('reminders');
    } else if (stepIndex === 4) {
      // Step 5: View Dashboard
      setCurrentTab('home');
    }
  };

  const handleResetAllToDemo = () => {
    resetLedgerToDemo();
    resetStockToDemo();
  };

  // Find last action customer name for the undo toast
  const lastActionCustomerName = React.useMemo(() => {
    if (!lastAction) return AL('Grahak', 'Customer', 'ग्राहक');
    if (lastAction.transaction.type === 'expense') return lastAction.transaction.category || AL('Kharcha', 'Expense', 'ख़र्च');
    if (lastAction.transaction.type === 'income') return lastAction.transaction.note || AL('Aamdani', 'Income', 'आमदनी');
    if (!lastAction.transaction.customer_id) return AL('Counter bikri', 'Counter sale', 'काउंटर बिक्री');
    const c = customers.find((cust) => cust.id === lastAction.transaction.customer_id);
    return c?.name || AL('Grahak', 'Customer', 'ग्राहक');
  }, [lastAction, customers, profile.language]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <LangProvider lang={profile.language}>
    <div className="min-h-screen bg-canvas text-ink flex flex-col font-sans selection:bg-wa/30">
      {/* Top Header */}
      <Header
        space={shownSpace}
        onSpaceChange={setSpace}
        spaceLocked={personalOnly}
        selfDueCount={dueBills(selfApi.self.bills).length}
        mode={mode}
        syncStatus={sync.status}
        accountEmail={shop?.email}
        onLogout={handleLogout}
        profile={profile}
        language={profile.language}
        onLanguageChange={handleLanguageChange}
        onOpenDemoGuide={() => setIsDemoGuideOpen(true)}
        onOpenSettings={personalOnly ? undefined : () => {
          setSpace('business');
          setCurrentTab('settings');
        }}
        onOpenChat={personalOnly ? undefined : () => {
          setSpace('business');
          setCurrentTab('assistant');
        }}
        notifCount={(mode === 'shop' ? joinApi.unseen : 0) + stockAlerts.unseen}
        onOpenNotifications={personalOnly ? undefined : () => setJoinsOpen(true)}
      />

      {trial && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 flex items-center justify-center gap-3 text-xs">
          <span className="font-bold text-amber-900">
            {AL(`Free trial: ${trial.days_left} din baaki`, `Free trial: ${trial.days_left} day(s) left`, `फ़्री ट्रायल: ${trial.days_left} दिन बाकी`)}
          </span>
          <button onClick={() => setPremiumOpen(true)} className="px-3 py-1 rounded-full bg-brand-900 text-white font-bold flex items-center gap-1">
            <Crown className="w-3.5 h-3.5 text-wa" /> {AL('Premium lein', 'Go premium', 'प्रीमियम लें')}
          </button>
        </div>
      )}
      {premiumOpen && shop && (
        <React.Suspense fallback={null}>
        <PremiumScreen
          shop={shop}
          lang={profile.language}
          onClose={() => setPremiumOpen(false)}
          onLogout={onLogout}
          recoveredPaise={recoveredThisMonth}
        />
        </React.Suspense>
      )}

      {/* Main Body Layout */}
      {shownSpace === 'self' ? (
        <React.Suspense fallback={<ScreenFallback />}>
        <SelfApp
          personalOnly={personalOnly}
          profile={profile}
          transactions={transactions}
          self={selfApi.self}
          actions={selfApi}
          addTransaction={addTransaction}
          deleteTransaction={deleteTransaction}
        />
        </React.Suspense>
      ) : (
      <div className="flex-1 flex w-full">
        {/* Desktop Sidebar & Mobile Bottom Navigation */}
        <Navigation
          currentTab={currentTab}
          onTabChange={setCurrentTab}
          language={profile.language}
          hasStock={businessInfo(profile.business_type).hasStock}
          voiceExample={businessUi(profile.business_type).voice}
          onQuickMicPress={() => {
            setCurrentTab('assistant');
            setExternalVoiceTrigger(true);
          }}
        />

        {/* Dynamic Screen View */}
        <main id="main" className="flex-1 min-w-0 px-3 sm:px-6 lg:px-8 pt-4 pb-28 lg:py-8">
          <div className="max-w-6xl mx-auto ds-fade-in" key={currentTab}>
          <React.Suspense fallback={<ScreenFallback />}>
          {currentTab === 'home' && (
            <HomeDashboard
              profile={profile}
              language={profile.language}
              totalUdhaar={totalUdhaar}
              todaySummary={todaySummary}
              lowStockProducts={lowStockProducts}
              outOfStockProducts={outOfStockProducts}
              overdueCustomers={overdueCustomers}
              topDebtors={topDebtors}
              topCustomersThisWeek={topCustomersThisWeek}
              customers={customers}
              transactions={transactions}
              reminders={reminders}
              bills={bills}
              catalog={catalog}
              cashFlow7Days={cashFlow7Days}
              scans={scans}
              onNavigate={setCurrentTab}
              onOpenQuickVoice={() => {
                setCurrentTab('assistant');
                setExternalVoiceTrigger(true);
              }}
              onOpenAddCustomer={() => {
                setCurrentTab('khata');
                setAddCustomerNonce(Date.now());
              }}
              joinCount={joinApi.unseen}
              onOpenJoins={() => setJoinsOpen(true)}
              onSetupWhatsApp={waStatus?.enabled ? openWhatsAppSetup : undefined}
              reportAutoOn={Boolean(waStatus?.link?.report)}
            />
          )}

          {currentTab === 'assistant' && (
            <AssistantChat
              profile={profile}
              language={profile.language}
              customers={customers}
              customerBalances={customerBalances}
              todaySummary={todaySummary}
              catalog={catalog}
              previousScanNotes={scans[0]?.overall_notes}
              onAddTransaction={addTx}
              onAddCustomer={addCustomer}
              onAddScan={addScan}
              externalVoiceTrigger={externalVoiceTrigger}
              onResetVoiceTrigger={() => setExternalVoiceTrigger(false)}
            />
          )}

          {currentTab === 'khata' && (
            <KhataScreen
              focus={khataFocus}
              addCustomerNonce={addCustomerNonce}
              profile={profile}
              language={profile.language}
              customers={customers}
              transactions={transactions}
              customerBalances={customerBalances}
              catalog={catalog}
              onAddTransaction={addTx}
              onAddCustomer={addCustomer}
              onUpdateCustomer={updateCustomer}
              onDeleteTransaction={deleteTx}
              onOpenSelf={() => setSpace('self')}
              mode={mode}
              bills={bills}
              onRecordConsent={recordConsent}
              onWithdrawConsent={withdrawConsent}
              onDeleteCustomer={deleteCustomer}
              onExportCustomer={exportCustomerData}
              onLogReminderOpened={logReminderOpened}
              onOpenUpiQr={handleOpenUpiQr}
            />
          )}

          {currentTab === 'stock' && (
            <StockScreen
              profile={profile}
              language={profile.language}
              catalog={catalog}
              bills={bills}
              transactions={transactions}
              scans={scans}
              reorderList={reorderList}
              latestChanges={latestChanges}
              compareWithPreviousScan={compareWithPreviousScan}
              onAddScan={addScan}
              onUpdateProduct={updateProduct}
              onAddProduct={addProduct}
              onStockIn={stockIn}
              onAddToReorder={addToReorder}
              onUpdateReorderQty={updateReorderQty}
              onRemoveFromReorder={removeFromReorder}
              onClearReorder={clearReorder}
              onPopulateReorderFromLowStock={populateReorderFromLowStock}
              onExportReorderCsv={exportReorderCsv}
              orders={orders}
              onMarkSupplierOrdered={markSupplierOrdered}
              onMarkSupplierReceived={markSupplierReceived}
              onPaySupplier={paySupplier}
              onRepeatOrder={repeatOrder}
              onSetSupplierPhone={setSupplierPhone}
            />
          )}

          {currentTab === 'bills' && (
            <BillsScreen
              profile={profile}
              mode={mode}
              customers={customers}
              catalog={catalog}
              bills={bills}
              onCreateBill={(input) => {
                const b = createBill(input);
                applyBillStock(input.items, 1);
                return b;
              }}
              onCancelBill={(id) => {
                const b = bills.find((x) => x.id === id);
                if (b && !b.cancelled) applyBillStock(b.items, -1);
                cancelBill(id);
              }}
              onSetShareKey={setBillShareKey}
              onOpenSettings={() => setCurrentTab('settings')}
            />
          )}

          {currentTab === 'reminders' && (
            <RemindersScreen
              profile={profile}
              language={profile.language}
              customers={customers}
              customerBalances={customerBalances}
              reminders={reminders}
              transactions={transactions}
              campaigns={campaigns}
              onSaveCampaign={saveCampaign}
              onImportContacts={importContacts}
              onMarkCampaignSent={markCampaignSent}
              onDeleteCampaign={deleteCampaign}
              onUpdateProfile={setProfile}
              onLogReminderOpened={logReminderOpened}
              onOpenUpiQr={handleOpenUpiQr}
            />
          )}

          {currentTab === 'insights' && (
            <InsightsScreen
              language={profile.language}
              customers={customers}
              transactions={transactions}
              customerBalances={customerBalances}
              catalog={catalog}
              onAddToReorder={addToReorder}
              showFestivalPlan={['kirana', 'wholesale'].includes(businessInfo(profile.business_type).id)}
            />
          )}

          {currentTab === 'tools' && (
            <ToolsScreen
              api={toolsApi}
              lang={profile.language}
              profile={profile}
              customers={customers}
              transactions={transactions}
              addTransaction={addTransaction}
              bills={bills}
              catalog={catalog}
              reminders={reminders}
            />
          )}

          {currentTab === 'settings' && (
            <SettingsScreen
              profile={profile}
              onUpdateProfile={setProfile}
              onResetToDemo={handleResetAllToDemo}
              onClearAllData={() => { clearAllData(); toolsApi.reset(); }}
              excelSlot={<ExcelExportButton profile={profile} customers={customers} transactions={transactions} bills={bills} className="w-full py-2.5 px-3 rounded-xl bg-gray-50 hover:bg-emerald-50 text-brand-900 font-bold text-xs flex items-center justify-center gap-1.5 border border-line-strong" />}
              onExportData={exportData}
              onImportData={importData}
              mode={mode}
              accountEmail={shop?.email}
              onLogout={handleLogout}
              topSlot={
                <>
                  <WhatsAppSaathi mode={mode} onStatus={setWaStatus} onNeedPremium={() => setPremiumOpen(true)} />
                  <RewardsCard profile={profile} onUpdateProfile={setProfile} />
                  <TestimonialCard mode={mode} shopName={profile.name} ownerName={profile.owner} recoveredPaise={recoveredThisMonth} />
                </>
              }
            />
          )}
          </React.Suspense>
          </div>
        </main>
      </div>
      )}

      {/* Floating 5-Second Undo Toast */}
      <UpiAutoToast added={upiAuto.added} onClose={upiAuto.clear} />
      <UndoToast
        lastAction={lastAction}
        customerName={lastActionCustomerName}
        onUndo={undoTx}
        onDismiss={clearUndo}
      />

      {/* Interactive 2-Minute Demo Guide Stepper */}
      <DemoGuideModal
        isOpen={isDemoGuideOpen}
        onClose={() => setIsDemoGuideOpen(false)}
        onNavigateToTab={setCurrentTab}
        onRunDemoStep={handleRunDemoStep}
      />

      {/* DPDP Consent & First Launch Modal */}
      <ConsentModal
        isOpen={!profile.consent_accepted}
        profile={profile}
        personal={personalOnly}
        onComplete={(newProfile) => setProfile(newProfile)}
      />

      {/* UPI QR Payment Modal */}
      <UpiQrModal
        isOpen={upiQrState.isOpen}
        onClose={() => setUpiQrState((prev) => ({ ...prev, isOpen: false }))}
        customerName={upiQrState.customerName}
        amountPaise={upiQrState.amountPaise}
        shopName={profile.name}
        upiId={profile.upi_id}
      />

      {joinsOpen && (
        <JoinActivity
          events={joinApi.events}
          enabled={mode === 'shop'}
          showJoins={mode === 'shop'}
          top={<StockAlertList alerts={stockAlerts.alerts} onOpenStock={openStock} onOrder={quickOrder} onClear={stockAlerts.clear} />}
          onOpenCustomer={openCustomer}
          onClose={() => {
            setJoinsOpen(false);
            joinApi.markSeen();
            stockAlerts.markSeen();
          }}
        />
      )}
      {waInbox.last.length > 0 && (
        <div className="fixed bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 z-[59] w-[calc(100%-24px)] max-w-md bg-emerald-700 text-white rounded-2xl shadow-2xl p-3.5 flex items-center gap-3 text-sm ds-slide-down" role="status">
          <span className="text-xl">💬</span>
          <span className="flex-1 min-w-0">
            <b className="block">{AL(`WhatsApp se ${waInbox.last.length} entry aayi`, `${waInbox.last.length} entr${waInbox.last.length > 1 ? 'ies' : 'y'} from WhatsApp`, `व्हाट्सऐप से ${waInbox.last.length} एंट्री आई`)}</b>
            <span className="text-xs text-emerald-100 truncate block">{waInbox.last.map((e) => e.text).join(' • ')}</span>
          </span>
          <button onClick={waInbox.clearLast} className="px-2.5 py-1 rounded-lg bg-white/15 text-xs font-bold">OK</button>
        </div>
      )}
      {!joinsOpen && stockAlerts.fresh.length > 0 && <StockAlertToast alerts={stockAlerts.fresh} onOpen={openStock} onOrder={quickOrder} onDismiss={stockAlerts.clearFresh} />}
      {joinApi.fresh && !joinsOpen && (
        <div
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-24px)] max-w-md bg-[var(--ds-ink)] text-white rounded-2xl shadow-2xl p-3.5 flex items-start gap-3 text-sm ds-slide-down"
          role="status"
          aria-live="polite"
        >
          <span className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center text-lg shrink-0">📒</span>
          <span className="flex-1 min-w-0">
            <b className="block">{joinApi.fresh.existing ? AL(`${joinApi.fresh.name} ne QR scan kiya`, `${joinApi.fresh.name} scanned your QR`, `${joinApi.fresh.name} ने QR स्कैन किया`) : AL(`Naya khata: ${joinApi.fresh.name}`, `New khata: ${joinApi.fresh.name}`, `नया खाता: ${joinApi.fresh.name}`)}</b>
            <span className="text-xs text-emerald-100/80">
              📞 {joinApi.fresh.phone}
              {joinApi.fresh.amount_paise ? AL(` • ₹${(joinApi.fresh.amount_paise / 100).toLocaleString('en-IN')} udhaar likha`, ` • ₹${(joinApi.fresh.amount_paise / 100).toLocaleString('en-IN')} credit entered`, ` • ₹${(joinApi.fresh.amount_paise / 100).toLocaleString('en-IN')} उधार लिखा`) : AL(' • rashi nahi likhi', ' • no amount entered', ' • राशि नहीं लिखी')}
            </span>
          </span>
          <button
            onClick={() => {
              const id = joinApi.fresh!.customer_id;
              joinApi.clearFresh();
              openCustomer(id);
            }}
            className="px-3 py-1.5 rounded-xl bg-emerald-400 text-[var(--ds-ink)] font-black text-xs shrink-0"
          >
            {AL('Dekho', 'View', 'देखें')}
          </button>
          <button onClick={joinApi.clearFresh} aria-label={AL('Band karein', 'Close', 'बंद करें')} className="text-white/60 px-1">✕</button>
        </div>
      )}
    </div>
    </LangProvider>
  );
}
