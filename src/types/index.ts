/**
 * Data model — mirrors the "Data model" table in the build spec.
 * Rules: every record belongs to one shop (shop_id); money is integer paise, never decimals.
 */
import type { KhataIntent, ParsedKhata } from '../lib/khataParser';
import type { ShelfStatus } from '../lib/shelf';

export type Language = 'hinglish' | 'hindi' | 'english';
export type ReminderTone = 'polite' | 'friendly' | 'firm';

/** Shop / business: one per account. */
export interface ShopProfile {
  id: string;
  name: string;
  owner: string;
  owner_phone: string;
  upi_id: string;
  language: Language;
  created_at: string;
  /** Owner accepted the data-use notice (udhaar tracking and payment reminders only). */
  consent_accepted: boolean;
  address?: string;
  /** Per-shop reminder settings. Sending is always manual in this prototype. */
  reminder_settings: {
    default_tone: ReminderTone;
    language: Language;
    /** Owner's own reminder text; placeholders {rashi}, {dukaan}, {pay_link}. Used when use_custom is true. */
    custom_template?: string;
    use_custom?: boolean;
  };
  /** GST settings for bills. No GSTIN = plain bill without tax. */
  gst?: GstSettings;
  /** Bill numbering: prefix + running number. */
  bill_prefix?: string;
  next_bill_no?: number;
  /** Random key in the shop's join QR / NFC link (/j/<token>). A new key turns old QR codes off. */
  join_key?: string;
  /** Kind of business (see lib/business.ts). Missing = kirana (accounts made before the choice existed). */
  business_type?: string;
  /** "Jaldi chukao, inaam pao" (see lib/rewards.ts). */
  rewards?: { on: boolean; pct: number; days: number };
}

export type GstScheme = 'none' | 'regular' | 'composition';

export interface GstSettings {
  scheme: GstScheme;
  gstin: string;
  /** Two-digit state code, e.g. "07" for Delhi (first 2 digits of GSTIN). */
  state_code: string;
  state_name: string;
  /** Prices typed on bills already include GST (MRP style). Default true for kirana. */
  prices_include_gst: boolean;
}

/** Customer. Phone is personal data: it may only be stored with consent (consent_given_at). */
export interface Customer {
  id: string;
  shop_id: string;
  name: string;
  phone: string;
  /** ISO date when the customer agreed to their phone number being stored; null = no consent, no phone. */
  consent_given_at: string | null;
  note: string;
  created_at: string;
  avatar_color?: string;
  /** Customer agreed to get a WhatsApp receipt after each entry (owner still taps send). */
  receipts_opt_in?: boolean;
  /** Secret part of the customer's statement link; null/absent = link off. */
  statement_key?: string | null;
  /** Owner's own credit limit for this customer (the app only suggests one). */
  credit_limit_paise?: number | null;
  /** Customer agreed to get offers / promotion messages (separate from udhaar reminders). */
  marketing_opt_in?: boolean;
  /** For B2B GST invoices (optional). */
  gstin?: string;
  /** Optional email (customers who joined by scanning the shop QR may give one). */
  email?: string;
  /** How the customer was added. */
  source?: 'manual' | 'qr' | 'contacts';
}

/**
 * credit/payment: udhaar given / money received back (shop customers, or Self lena-dena contacts).
 * sale: counter sale. expense: money spent. income: money earned (Self book only).
 */
export type TransactionType = 'credit' | 'payment' | 'sale' | 'expense' | 'income';
/** business = the shop's books; self = the owner's own daily expenses, kept completely separate. */
export type Book = 'business' | 'self';
export type TransactionSource = 'voice' | 'text' | 'manual';

/** Transaction. Saved only after the owner confirms, so confirmed_at is always set. */
export interface Transaction {
  id: string;
  shop_id: string;
  /** null for counter sales that are not tied to a customer */
  customer_id: string | null;
  type: TransactionType;
  amount_paise: number;
  note: string;
  source: TransactionSource;
  confirmed_at: string;
  /** Absent = 'business'. 'self' entries never count in the shop's dashboard, reports or admin totals. */
  book?: Book;
  /** Expense category (expense entries only). */
  category?: string;
  /** The bill this entry came from, if any. */
  bill_id?: string;
  /** A payment made with the customer's reward points (not cash). */
  reward?: boolean;
  /** Voice/typed entries: which parsed fields the owner fixed on the "Sahi hai?" card ([] = all correct). */
  parse_fixed?: Array<'type' | 'customer' | 'amount'>;
  /** Catalog items taken on this credit entry (owner picked them). Counted items' stock goes down by these. */
  items?: TxItem[];
}

/** One product on a khata entry. */
export interface TxItem {
  product_id?: string;
  name: string;
  qty: number;
  unit: string;
  rate_paise: number;
}

export type StockStatus = ShelfStatus;

/** Product. Aliases support Hinglish names ("namak" for Tata Salt). No unit counts are tracked. */
export interface Product {
  id: string;
  shop_id: string;
  name: string;
  aliases: string[];
  category: string;
  /** Suggested reorder size when the item is flagged low or out (an order quantity, not stock on hand). */
  low_stock_threshold: number;
  unit: string;
  supplier_name: string;
  supplier_phone: string;
  mrp_paise?: number;
  /** Selling price used on bills (defaults to MRP). */
  price_paise?: number;
  /** What the shop pays the supplier per unit (khareed rate); used for margin. */
  cost_paise?: number;
  /** GST rate in percent: 0, 5, 12, 18 or 28. */
  gst_rate?: number;
  hsn?: string;
  /** Expiry as printed on the pack: "YYYY-MM" (end of that month) or "YYYY-MM-DD". Medicines, food. */
  expiry_date?: string;
  /** Units on hand. Undefined = not counted (status is set by hand or by shelf photo). Bills reduce it. */
  qty?: number;
  /** Alert when the count falls to this level or below (default 5). */
  min_qty?: number;
  /** Barcode on the pack (EAN/UPC), for scanning with the camera or a USB scanner. */
  barcode?: string;
  /** When goods for this item last came in. */
  last_in_at?: string;
  /** Last status seen on a shelf photo. */
  stock_status: StockStatus;
  status_updated_at?: string;
}

export interface DetectedProduct {
  name: string;
  matched_sku: string | null;
  status: StockStatus;
  confidence: number;
  note: string;
  box_2d?: [number, number, number, number]; // [ymin, xmin, ymax, xmax] 0-1000
}

/** ShelfScan: stores gaps and low-stock flags, not counts. */
export interface ShelfScan {
  id: string;
  shop_id: string;
  /** Image reference (a data URL in the prototype; an object-store key once there is a backend). */
  image_ref: string;
  detected_items: DetectedProduct[];
  overall_notes: string;
  quality_warning?: string | null;
  created_at: string;
  /** Which rack / section of the shop this photo is of, so photos of the same rack are compared. */
  section?: string;
}

export interface ReorderItem {
  product_id: string;
  product_name: string;
  quantity: number;
  unit: string;
  supplier_name: string;
  supplier_phone: string;
  /** draft = on the list; ordered = sent to the supplier; received items move to order history. */
  status?: 'draft' | 'ordered';
  ordered_at?: string;
}

/** A supplier order that was sent and later received. */
export interface PurchaseOrder {
  id: string;
  supplier_name: string;
  supplier_phone: string;
  items: Array<{ product_id: string; product_name: string; quantity: number; unit: string }>;
  ordered_at: string;
  received_at: string | null;
  /** Supplier's bill for this delivery (what the shop owes). */
  amount_paise?: number;
  /** How much of that bill the shop has paid. */
  paid_paise?: number;
  paid_at?: string;
}

export interface BillItem {
  product_id?: string;
  name: string;
  hsn?: string;
  qty: number;
  unit: string;
  /** Price per unit as typed (incl. or excl. GST, see Bill.prices_include_gst). */
  rate_paise: number;
  gst_rate: number;
}

export type BillKind = 'tax_invoice' | 'bill_of_supply' | 'bill';
export type PaymentMode = 'cash' | 'upi' | 'udhaar';

/** A bill / invoice. Totals are stored as computed at the time, in paise. */
export interface Bill {
  id: string;
  shop_id: string;
  number: string;
  kind: BillKind;
  date: string;
  customer_id: string | null;
  /** For walk-in customers without a khata (optional). */
  customer_name: string;
  customer_gstin?: string;
  items: BillItem[];
  prices_include_gst: boolean;
  taxable_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  round_off_paise: number;
  total_paise: number;
  payment_mode: PaymentMode;
  note?: string;
  /** Secret for the public bill link (/b/<token>). */
  share_key?: string;
  cancelled?: boolean;
}

/* ------------------------------- Self (personal) ------------------------------- */

/** A friend / relative for personal lena-dena. Kept apart from shop customers. */
export interface PersonalContact {
  id: string;
  name: string;
  phone: string;
  note: string;
  created_at: string;
}

/** A bill or EMI that comes back: rent, bijli, school fees, LIC, phone recharge... */
export interface RecurringBill {
  id: string;
  title: string;
  amount_paise: number;
  category: string;
  frequency: 'monthly' | 'quarterly' | 'yearly' | 'once';
  /** next due date, YYYY-MM-DD */
  next_due: string;
  last_paid_at: string | null;
  active: boolean;
}

export interface SavingsGoal {
  id: string;
  title: string;
  target_paise: number;
  saved_paise: number;
  /** YYYY-MM-DD, optional */
  deadline: string | null;
  created_at: string;
}

/** Everything in the Self (personal) space besides the transactions themselves. */
export interface SelfData {
  contacts: PersonalContact[];
  /** monthly budget per expense category, paise */
  budgets: Record<string, number>;
  bills: RecurringBill[];
  goals: SavingsGoal[];
  /** Roz ka budget settings (absent = not set up) */
  daily?: { income_paise: number; save_paise: number; set_at: string };
  /** references of bank / UPI SMS already added, so the same SMS is never added twice */
  upi_refs?: string[];
}

/** Promotion campaign. Sent one by one by the owner, only to customers who opted in to offers. */
export interface Campaign {
  id: string;
  title: string;
  message: string;
  created_at: string;
  /** customer ids the owner already opened WhatsApp for */
  sent_to: string[];
  /** offer = promotion (opt-in only, STOP line); info = shop news; due = udhaar reminder. Absent = offer. */
  kind?: 'offer' | 'info' | 'due';
  /** Customers picked for this campaign. Absent = everyone allowed. */
  recipients?: string[];
  /** Saved as a reusable template rather than a campaign. */
  is_template?: boolean;
}

/** Reminder: records that the owner OPENED the WhatsApp link, not that a message was sent. */
export interface ReminderLog {
  id: string;
  shop_id: string;
  customer_id: string;
  channel: 'whatsapp';
  text: string;
  amount_paise: number;
  tone: ReminderTone;
  link_opened_at: string;
}

export type { KhataIntent };

/** Parser output as shown on the "Sahi hai?" card. */
export interface AiParsedKhata extends ParsedKhata {
  bot_reply_text: string;
  isDemo?: boolean;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'bot';
  timestamp: string;
  text?: string;
  audioBlobUrl?: string;
  audioDuration?: number;
  imagePreviewUrl?: string;
  parsedKhata?: AiParsedKhata;
  /** How the entry on this card was captured (stored as Transaction.source). */
  entrySource?: 'voice' | 'text';
  confirmed?: boolean;
  cancelled?: boolean;
  /** Bot confirmation of a saved entry: lets the owner send a WhatsApp receipt (opted-in customers only). */
  receipt?: { customerId: string; type: 'credit' | 'payment'; amountPaise: number; balancePaise: number; sent?: boolean };
  status?: 'sending' | 'sent' | 'delivered' | 'read';
}
