import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Bill, BillItem, Campaign, Customer, PaymentMode, ReminderLog, ShopProfile, Transaction } from '../types';
import { computeBill } from '../lib/gst';
import { initialCustomers, initialShopProfile, initialTransactions } from '../utils/seedData';
import { KEYS, migrateV1, newId, runStorageMigration, safeGet, safeSet } from '../lib/storage';
import {
  addDays,
  computeBalances,
  dailySeries,
  pendingAsOf,
  startOfDay,
  summarizeRange,
  topCustomersByCredit,
} from '../lib/ledger';

runStorageMigration();

const AVATAR_COLORS = [
  'bg-emerald-600', 'bg-indigo-600', 'bg-amber-600', 'bg-rose-600',
  'bg-cyan-600', 'bg-purple-600', 'bg-teal-600', 'bg-orange-600',
];

export type NewTransaction = Pick<Transaction, 'customer_id' | 'type' | 'amount_paise' | 'note' | 'source'> &
  Partial<Pick<Transaction, 'book' | 'category' | 'bill_id' | 'confirmed_at' | 'items' | 'reward' | 'parse_fixed'>>;
export type NewCustomer = Pick<Customer, 'name' | 'phone' | 'note' | 'consent_given_at'> &
  Partial<Pick<Customer, 'email' | 'source' | 'marketing_opt_in' | 'receipts_opt_in'>>;

export type CampaignInput = Pick<Campaign, 'title' | 'message'> & Partial<Pick<Campaign, 'id' | 'kind' | 'recipients' | 'is_template'>>;

export function useLedger() {
  const [profile, setProfile] = useState<ShopProfile>(() => safeGet(KEYS.PROFILE, initialShopProfile));
  const [customers, setCustomers] = useState<Customer[]>(() => safeGet(KEYS.CUSTOMERS, initialCustomers));
  const [transactions, setTransactions] = useState<Transaction[]>(() => safeGet(KEYS.TRANSACTIONS, initialTransactions));
  const [reminders, setReminders] = useState<ReminderLog[]>(() => safeGet(KEYS.REMINDERS, []));
  const [bills, setBills] = useState<Bill[]>(() => safeGet(KEYS.BILLS, []));
  const [campaigns, setCampaigns] = useState<Campaign[]>(() => safeGet(KEYS.CAMPAIGNS, []));
  const campaignsRef = useRef(campaigns);
  campaignsRef.current = campaigns;
  const [lastAction, setLastAction] = useState<{ id: string; transaction: Transaction; timestamp: number } | null>(null);

  useEffect(() => safeSet(KEYS.PROFILE, profile), [profile]);
  useEffect(() => safeSet(KEYS.CUSTOMERS, customers), [customers]);
  useEffect(() => safeSet(KEYS.TRANSACTIONS, transactions), [transactions]);
  useEffect(() => safeSet(KEYS.REMINDERS, reminders), [reminders]);
  useEffect(() => safeSet(KEYS.BILLS, bills), [bills]);
  useEffect(() => safeSet(KEYS.CAMPAIGNS, campaigns), [campaigns]);

  const customerBalances = useMemo(
    () => computeBalances(transactions, customers.map((c) => c.id)),
    [customers, transactions],
  );

  // Re-evaluated on every render so "today" rolls over at midnight without a reload.
  const today = startOfDay(new Date());
  const todayKey = today.getTime();

  /** Dashboard numbers for today, all derived from the same transaction log. */
  const todaySummary = useMemo(
    () => summarizeRange(transactions, new Date(todayKey), addDays(new Date(todayKey), 1)),
    [transactions, todayKey],
  );

  const totalUdhaar = useMemo(() => pendingAsOf(transactions, new Date(8.64e15)), [transactions]);

  const overdueCustomers = useMemo(() => {
    const thirtyDaysAgo = Date.now() - 30 * 86_400_000;
    return customers.filter((c) => {
      const info = customerBalances.get(c.id);
      return Boolean(info && info.balance > 0 && info.lastTxDate && new Date(info.lastTxDate).getTime() < thirtyDaysAgo);
    });
  }, [customers, customerBalances]);

  const topDebtors = useMemo(
    () =>
      customers
        .map((c) => ({ ...c, balance: customerBalances.get(c.id)?.balance ?? 0 }))
        .filter((c) => c.balance > 0)
        .sort((a, b) => b.balance - a.balance)
        .slice(0, 5),
    [customers, customerBalances],
  );

  const topCustomersThisWeek = useMemo(
    () => topCustomersByCredit(transactions, addDays(new Date(todayKey), -6), addDays(new Date(todayKey), 1)),
    [transactions, todayKey],
  );

  const cashFlow7Days = useMemo(() => dailySeries(transactions, 7), [transactions, todayKey]);

  /** Save a transaction. Callers must only call this after the owner has confirmed the entry. */
  const addTransaction = useCallback(
    (tx: NewTransaction) => {
      if (!Number.isInteger(tx.amount_paise) || tx.amount_paise <= 0) {
        throw new Error('amount_paise must be a positive integer');
      }
      if ((tx.type === 'credit' || tx.type === 'payment') && !tx.customer_id) throw new Error('credit and payment need a customer');
      const newTx: Transaction = {
        ...tx,
        id: newId('tx'),
        shop_id: profile.id,
        confirmed_at: tx.confirmed_at ?? new Date().toISOString(),
      };
      if (newTx.book !== 'self') delete newTx.book;
      setTransactions((prev) => [newTx, ...prev]);
      setLastAction({ id: newTx.id, transaction: newTx, timestamp: Date.now() });
      return newTx;
    },
    [profile.id],
  );

  const undoLastTransaction = useCallback(() => {
    if (!lastAction) return false;
    setTransactions((prev) => prev.filter((t) => t.id !== lastAction.id));
    setLastAction(null);
    return true;
  }, [lastAction]);

  const clearUndo = useCallback(() => setLastAction(null), []);

  /** Remove every entry of one person (used when a Self lena-dena contact is deleted). */
  const deleteTransactionsFor = useCallback((personId: string) => {
    setTransactions((prev) => prev.filter((t) => t.customer_id !== personId));
  }, []);

  /** Remove a wrong entry (owner confirms in the UI). Balances are recomputed from the log. */
  const deleteTransaction = useCallback((id: string) => {
    setTransactions((prev) => prev.filter((t) => t.id !== id));
    setLastAction((prev) => (prev?.id === id ? null : prev));
  }, []);

  const addCustomer = useCallback(
    (data: NewCustomer) => {
      const phone = data.phone.replace(/\D/g, '').slice(-10);
      const customer: Customer = {
        id: newId('cust'),
        shop_id: profile.id,
        name: data.name.trim(),
        // DPDP: never store a phone number without the customer's consent.
        phone: data.consent_given_at ? phone : '',
        consent_given_at: phone && data.consent_given_at ? data.consent_given_at : null,
        note: data.note,
        created_at: new Date().toISOString(),
        avatar_color: AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)],
        ...(data.email ? { email: data.email.trim().slice(0, 120) } : {}),
        ...(data.source ? { source: data.source } : {}),
        ...(data.marketing_opt_in && phone && data.consent_given_at ? { marketing_opt_in: true } : {}),
        ...(data.receipts_opt_in && phone && data.consent_given_at ? { receipts_opt_in: true } : {}),
      };
      setCustomers((prev) => [customer, ...prev]);
      return customer;
    },
    [profile.id],
  );

  const updateCustomer = useCallback(
    (id: string, updates: Partial<Pick<Customer, 'name' | 'note' | 'receipts_opt_in' | 'statement_key' | 'credit_limit_paise' | 'marketing_opt_in'>>) => {
    setCustomers((prev) => prev.map((c) => (c.id === id ? { ...c, ...updates } : c)));
  }, []);

  /** Store a phone number together with the date the customer agreed to it. */
  const recordConsent = useCallback((id: string, phone: string) => {
    const digits = phone.replace(/\D/g, '').slice(-10);
    setCustomers((prev) =>
      prev.map((c) => (c.id === id ? { ...c, phone: digits, consent_given_at: new Date().toISOString() } : c)),
    );
  }, []);

  /** Customer withdrew consent: remove the phone number, keep the udhaar record. */
  const withdrawConsent = useCallback((id: string) => {
    setCustomers((prev) =>
      prev.map((c) => (c.id === id ? { ...c, phone: '', consent_given_at: null, receipts_opt_in: false, marketing_opt_in: false } : c)),
    );
  }, []);

  /** DPDP erasure request: removes the customer, their transactions and their reminder history. */
  const deleteCustomer = useCallback((id: string) => {
    setCustomers((prev) => prev.filter((c) => c.id !== id));
    setTransactions((prev) => prev.filter((t) => t.customer_id !== id));
    setReminders((prev) => prev.filter((r) => r.customer_id !== id));
    setLastAction((prev) => (prev?.transaction.customer_id === id ? null : prev));
  }, []);

  /** DPDP access request: everything the shop holds about one customer. */
  const exportCustomerData = useCallback(
    (id: string) => {
      const customer = customers.find((c) => c.id === id);
      if (!customer) return null;
      return {
        purpose: 'Udhaar tracking and payment reminders only',
        shop: profile.name,
        exported_at: new Date().toISOString(),
        customer,
        balance_paise: customerBalances.get(id)?.balance ?? 0,
        transactions: transactions.filter((t) => t.customer_id === id),
        reminders: reminders.filter((r) => r.customer_id === id),
      };
    },
    [customers, transactions, reminders, customerBalances, profile.name],
  );

  /** Log that the owner opened a prefilled WhatsApp link. It does not mean the message was sent. */
  const logReminderOpened = useCallback(
    (log: Pick<ReminderLog, 'customer_id' | 'text' | 'amount_paise' | 'tone'>) => {
      setReminders((prev) => [
        { ...log, id: newId('rem'), shop_id: profile.id, channel: 'whatsapp', link_opened_at: new Date().toISOString() },
        ...prev,
      ]);
    },
    [profile.id],
  );

  const resetToDemo = useCallback(() => {
    setProfile({ ...initialShopProfile, consent_accepted: true });
    setCustomers(initialCustomers);
    setTransactions(initialTransactions);
    setReminders([]);
    setBills([]);
    setCampaigns([]);
    setLastAction(null);
  }, []);

  /** Start with an empty ledger for a real shop (keeps the profile). */
  const clearAllData = useCallback(() => {
    setCustomers([]);
    setTransactions([]);
    setReminders([]);
    setBills([]);
    setCampaigns([]);
    setLastAction(null);
  }, []);

  /* ------------------------------- bills ------------------------------- */

  /**
   * Save a bill and the matching khata entry, in one step the owner has confirmed:
   * udhaar -> credit on the customer's khata; cash / UPI -> a sale.
   */
  const createBill = useCallback(
    (input: { customer_id: string | null; customer_name: string; customer_gstin?: string; items: BillItem[]; payment_mode: PaymentMode; note?: string }) => {
      const gst = profile.gst;
      const include = gst?.prices_include_gst ?? true;
      const totals = computeBill(input.items, gst?.scheme, include);
      if (totals.total_paise <= 0) throw new Error('Bill khali hai');
      if (input.payment_mode === 'udhaar' && !input.customer_id) throw new Error('Udhaar bill ke liye grahak chuniye');
      const no = profile.next_bill_no ?? 1;
      const bill: Bill = {
        id: newId('bill'),
        shop_id: profile.id,
        number: `${profile.bill_prefix || 'B'}-${String(no).padStart(4, '0')}`,
        kind: totals.kind,
        date: new Date().toISOString(),
        customer_id: input.customer_id,
        customer_name: input.customer_name.trim(),
        customer_gstin: input.customer_gstin?.trim().toUpperCase() || undefined,
        items: input.items,
        prices_include_gst: include,
        taxable_paise: totals.taxable_paise,
        cgst_paise: totals.cgst_paise,
        sgst_paise: totals.sgst_paise,
        round_off_paise: totals.round_off_paise,
        total_paise: totals.total_paise,
        payment_mode: input.payment_mode,
        note: input.note?.trim() || undefined,
      };
      setBills((prev) => [bill, ...prev]);
      setProfile((p) => ({ ...p, next_bill_no: no + 1 }));
      const itemsNote = input.items.map((i) => i.name).slice(0, 3).join(', ');
      const tx: Transaction = {
        id: newId('tx'),
        shop_id: profile.id,
        customer_id: input.customer_id,
        type: input.payment_mode === 'udhaar' ? 'credit' : 'sale',
        amount_paise: bill.total_paise,
        note: `Bill ${bill.number}${itemsNote ? ` • ${itemsNote}` : ''}`,
        source: 'manual',
        confirmed_at: bill.date,
        bill_id: bill.id,
      };
      setTransactions((prev) => [tx, ...prev]);
      return bill;
    },
    [profile],
  );

  /** Cancel a bill: it stays in the list marked cancelled; its khata entry is removed. */
  const cancelBill = useCallback((id: string) => {
    setBills((prev) => prev.map((b) => (b.id === id ? { ...b, cancelled: true, share_key: undefined } : b)));
    setTransactions((prev) => prev.filter((t) => t.bill_id !== id));
  }, []);

  const setBillShareKey = useCallback((id: string, key: string | undefined) => {
    setBills((prev) => prev.map((b) => (b.id === id ? { ...b, share_key: key } : b)));
  }, []);

  /* ----------------------------- campaigns ----------------------------- */

  const saveCampaign = useCallback((c: CampaignInput) => {
    const id = c.id && campaignsRef.current.some((x) => x.id === c.id) ? c.id : newId('camp');
    setCampaigns((prev) => {
      const fields = { title: c.title, message: c.message, kind: c.kind ?? 'offer', recipients: c.recipients, is_template: c.is_template || undefined };
      if (prev.some((x) => x.id === id)) return prev.map((x) => (x.id === id ? { ...x, ...fields } : x));
      return [{ id, ...fields, created_at: new Date().toISOString(), sent_to: [] }, ...prev];
    });
    return id;
  }, []);

  const markCampaignSent = useCallback((id: string, customerId: string) => {
    setCampaigns((prev) => prev.map((c) => (c.id === id && !c.sent_to.includes(customerId) ? { ...c, sent_to: [...c.sent_to, customerId] } : c)));
  }, []);

  const deleteCampaign = useCallback((id: string) => setCampaigns((prev) => prev.filter((c) => c.id !== id)), []);

  const exportData = useCallback(
    () => ({ version: 3, exported_at: new Date().toISOString(), profile, customers, transactions, reminders, bills, campaigns }),
    [profile, customers, transactions, reminders, bills, campaigns],
  );

  const importData = useCallback((data: unknown) => {
    if (!data || typeof data !== 'object') return false;
    const d = data as Record<string, unknown>;
    if (!Array.isArray(d.customers) || !Array.isArray(d.transactions)) return false;
    const migrated = migrateV1(d as Parameters<typeof migrateV1>[0]);
    if (migrated.profile) setProfile(migrated.profile);
    setCustomers(migrated.customers);
    setTransactions(migrated.transactions);
    setReminders(migrated.reminders);
    if (Array.isArray(d.bills)) setBills(d.bills as Bill[]);
    if (Array.isArray(d.campaigns)) setCampaigns(d.campaigns as Campaign[]);
    return true;
  }, []);

  return {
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
    resetToDemo,
    clearAllData,
    exportData,
    importData,
  };
}
