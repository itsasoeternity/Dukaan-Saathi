import { computeAccess, DEFAULT_TRIAL_DAYS, type AccountKind, type Access, type PaymentRequest } from '../lib/access.js';
import type { SelfData, Bill, Campaign, Customer, Product, PurchaseOrder, ReminderLog, ReorderItem, ShelfScan, ShopProfile, Transaction } from '../types';

/** Everything one shop keeps. Synced from the shop's browser; only that shop reads it back. */
export interface ShopData {
  profile: ShopProfile;
  customers: Customer[];
  transactions: Transaction[];
  reminders: ReminderLog[];
  catalog: Product[];
  scans: ShelfScan[];
  reorder: ReorderItem[];
  bills?: Bill[];
  campaigns?: Campaign[];
  orders?: PurchaseOrder[];
  /** Self (personal) space. Private to the owner: never in stats or admin views. */
  self?: SelfData;
}

/** Shop-level totals. This is all the admin panel sees: no customer names, phones or per-customer balances. */
export interface ShopStats {
  customers: number;
  customers_with_phone: number;
  transactions: number;
  pending_paise: number;
  sales_30d_paise: number;
  credit_30d_paise: number;
  recovered_30d_paise: number;
  voice_entries: number;
  reminders_opened: number;
  shelf_scans: number;
  products_low_or_out: number;
  bills_30d: number;
  last_activity_at: string | null;
  /* Added later (older records may not have them). Still shop-level only: no customer details. */
  business_type?: string;
  language?: string;
  gst_registered?: boolean;
  products?: number;
  products_counted?: number;
  stock_value_paise?: number;
  bills_total?: number;
  bill_sales_30d_paise?: number;
  expenses_30d_paise?: number;
  campaigns?: number;
  /** Days with at least one entry or bill in the last 30 days (how regularly the app is used). */
  active_days_30d?: number;
  first_activity_at?: string | null;
  /** Payments that came within 7 days of a reminder (last 30 days). */
  recovered_via_reminder_30d_paise?: number;
  reminders_30d?: number;
  /** Voice / typed entries saved from the confirm card in the last 30 days, and how many needed no fix. */
  voice_checked_30d?: number;
  voice_ok_30d?: number;
  text_checked_30d?: number;
  text_ok_30d?: number;
}

export type ShopStatus = 'active' | 'suspended';
export type ShopPlan = 'free' | 'basic' | 'pro';

/** A vendor (kirana shop) account. */
export interface ShopRecord {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  owner: string;
  phone: string;
  upi_id: string;
  status: ShopStatus;
  plan: ShopPlan;
  admin_notes: string;
  created_at: string;
  updated_at: string;
  last_sync_at: string | null;
  stats: ShopStats | null;
  /** End of the free trial. Missing on old records: then created_at + trial days. */
  trial_ends_at?: string | null;
  /** Premium paid / granted until this time (LIFETIME for no end). Only the admin sets it. */
  premium_until?: string | null;
  /** 'personal' = personal money only (cheaper plan). Missing on old records = 'shop'. */
  kind?: AccountKind;
}

/** What the admin API returns for a vendor (never the password hash or the shop's khata). */
export type PublicShop = Omit<ShopRecord, 'password_hash'> & { access: Access };

export function publicShop(r: ShopRecord, now = new Date()): PublicShop {
  const { password_hash: _ignored, ...rest } = r;
  return { ...rest, access: computeAccess(r, now, trialDays()) };
}

/** Free trial length in days (TRIAL_DAYS env, default 2). */
export function trialDays(): number {
  const n = Number(process.env.TRIAL_DAYS);
  return Number.isFinite(n) && n >= 0 && n <= 365 ? n : DEFAULT_TRIAL_DAYS;
}

export type { PaymentRequest };

/** A customer who scanned the shop's QR / NFC tag and filled their details. The owner accepts it into the khata. */
export interface JoinRequest {
  id: string;
  shop_id: string;
  name: string;
  phone: string;
  email: string;
  /** Customer agreed to their number being kept for the khata and reminders. Always true (required to submit). */
  consent: true;
  /** Customer also wants offers on WhatsApp. */
  marketing_opt_in: boolean;
  /** Optional amount the customer says they are taking on credit right now, in paise. The owner confirms it. */
  amount_paise: number | null;
  note: string;
  created_at: string;
  /** The number got the WhatsApp code and the customer typed it back (only when WhatsApp OTP is set up). */
  whatsapp_verified?: boolean;
  /** Set when the owner's app took the request into the khata. */
  claimed_at?: string;
}
