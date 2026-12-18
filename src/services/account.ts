/** Browser client for login, the shop's data sync and the admin API. Cookies carry the session. */
import type { LocalShopData } from '../lib/storage';
import type { Access, BillingConfig, PaymentRequest, PremiumPlan } from '../lib/access';

export interface PublicShop {
  id: string;
  email: string;
  name: string;
  owner: string;
  phone: string;
  upi_id: string;
  status: 'active' | 'suspended';
  plan: 'free' | 'basic' | 'pro';
  admin_notes: string;
  created_at: string;
  updated_at: string;
  last_sync_at: string | null;
  trial_ends_at?: string | null;
  premium_until?: string | null;
  /** 'personal' = only the personal money space (cheaper plan). Missing = 'shop'. */
  kind?: 'shop' | 'personal';
  /** Trial / premium / expired, computed by the server. Missing on very old cached copies. */
  access?: Access;
  stats: null | {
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
    bills_30d?: number;
    last_activity_at: string | null;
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
    active_days_30d?: number;
    first_activity_at?: string | null;
  };
}

export type AdminPayment = PaymentRequest & { shop_name: string; shop_email: string };

export interface AdminShopDetail {
  shop: PublicShop;
  profile: null | { business_type: string; language: string; address: string; owner_phone: string; gstin: string; gst_scheme: string; created_at: string | null };
  pending_joins: number;
  payments: PaymentRequest[];
}

export type Me = { role: 'admin' } | { role: 'shop'; shop: PublicShop } | { role: null; signupAllowed?: boolean };

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Server se connect nahi ho paya. Internet check karein.', 0);
  }
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    // The server is not there (e.g. a static-only deployment returns HTML)
    throw new ApiError('Server (API) nahi mila. Deployment mein backend chalu karein.', res.status || 0);
  }
  if (!res.ok) throw new ApiError(String(json.error ?? `Error ${res.status}`), res.status);
  return json as T;
}

export interface WaStatus {
  enabled: boolean;
  bot_number: string;
  link: { phone: string; linked_at: string; report: boolean } | null;
  report_template: boolean;
}

export const waApi = {
  status: () => call<WaStatus>('GET', '/api/shop/whatsapp'),
  code: () => call<{ code: string; expires_at: string; bot_number: string; url: string }>('POST', '/api/shop/whatsapp/code', {}),
  setReport: (on: boolean) => call<{ ok: boolean }>('POST', '/api/shop/whatsapp/report', { on }),
  unlink: () => call<{ ok: boolean }>('POST', '/api/shop/whatsapp/unlink', {}),
};

export const account = {
  me: () => call<Me>('GET', '/api/auth/me'),
  support: () => call<{ whatsapp: string }>('GET', '/api/support'),
  login: (email: string, password: string) => call<Me & { data?: LocalShopData | null }>('POST', '/api/auth/login', { email, password, include_data: true }),
  signup: (p: { email: string; password: string; shopName: string; ownerName: string; kind: 'shop' | 'personal' }) => call<Me>('POST', '/api/auth/signup', p),
  setKind: (kind: 'shop' | 'personal', shopName?: string) => call<{ shop: PublicShop | null }>('POST', '/api/shop/kind', { kind, shopName }),
  logout: () => call<{ ok: boolean }>('POST', '/api/auth/logout'),
  loadData: () => call<{ shop: PublicShop; data: LocalShopData | null; updated_at: string | null }>('GET', '/api/shop/data'),
  saveData: (data: LocalShopData) => call<{ ok: boolean; saved_at: string }>('PUT', '/api/shop/data', { data }),
  changePassword: (current: string, next: string) => call<{ ok: boolean }>('POST', '/api/shop/password', { current, next }),
  billing: () => call<{ access: Access; config: BillingConfig; payments: PaymentRequest[] }>('GET', '/api/billing'),
  reportPayment: (p: { plan: PremiumPlan; utr: string; note?: string }) => call<{ payment: PaymentRequest }>('POST', '/api/billing/request', p),
};

export interface Testimonial {
  shop_id: string;
  quote: string;
  display_name: string;
  city: string;
  recovered_paise: number | null;
  before_after: string;
  consent_text: string;
  consented_at: string;
  updated_at: string;
}

export const testimonialApi = {
  get: () => call<{ testimonial: Testimonial | null; consent_text: string }>('GET', '/api/shop/testimonial'),
  save: (p: { quote: string; display_name: string; city: string; before_after: string; recovered_paise: number | null; consent: true }) =>
    call<{ testimonial: Testimonial }>('POST', '/api/shop/testimonial', p),
  withdraw: () => call<{ ok: true }>('DELETE', '/api/shop/testimonial'),
  adminList: () => call<{ testimonials: Testimonial[] }>('GET', '/api/admin/testimonials'),
};

export interface AdminOverview {
  storage: 'postgres' | 'file';
  storage_persistent: boolean;
  shops_total: number;
  shops_active: number;
  shops_suspended: number;
  shops_active_7d: number;
  plans: { free: number; basic: number; pro: number };
  customers_total: number;
  transactions_total: number;
  voice_entries_total: number;
  reminders_opened_total: number;
  shelf_scans_total: number;
  pending_paise_total: number;
  sales_30d_paise_total: number;
  recovered_30d_paise_total: number;
  recovered_via_reminder_30d_paise_total?: number;
  voice_checked_30d_total?: number;
  voice_ok_30d_total?: number;
  text_checked_30d_total?: number;
  text_ok_30d_total?: number;
  access?: { trial: number; premium: number; expired: number; suspended: number; trial_ending_24h: number };
  payments_pending?: number;
  revenue_approved_inr?: number;
  revenue_30d_inr?: number;
  products_total?: number;
  bills_30d_total?: number;
  signups_7d?: number;
  by_business?: Record<string, number>;
}

export const adminApi = {
  overview: () => call<AdminOverview>('GET', '/api/admin/overview'),
  shops: () => call<{ shops: PublicShop[] }>('GET', '/api/admin/shops'),
  createShop: (p: { email: string; password: string; name: string; owner: string; phone: string; plan: string; kind?: 'shop' | 'personal' }) =>
    call<{ shop: PublicShop }>('POST', '/api/admin/shops', p),
  updateShop: (id: string, p: Partial<Pick<PublicShop, 'name' | 'owner' | 'phone' | 'email' | 'upi_id' | 'status' | 'plan' | 'admin_notes' | 'kind'>>) =>
    call<{ shop: PublicShop }>('PATCH', `/api/admin/shops/${encodeURIComponent(id)}`, p),
  resetPassword: (id: string, password: string) => call<{ ok: boolean }>('POST', `/api/admin/shops/${encodeURIComponent(id)}/password`, { password }),
  deleteShop: (id: string) => call<{ ok: boolean }>('DELETE', `/api/admin/shops/${encodeURIComponent(id)}`),
  joinQr: (id: string, renew = false) => call<{ url: string; shop_name: string }>('POST', `/api/admin/shops/${encodeURIComponent(id)}/join-qr`, { renew }),
  shopDetail: (id: string) => call<AdminShopDetail>('GET', `/api/admin/shops/${encodeURIComponent(id)}`),
  grantPremium: (id: string, months: number | 'lifetime') => call<{ shop: PublicShop }>('POST', `/api/admin/shops/${encodeURIComponent(id)}/premium`, { months }),
  revokePremium: (id: string) => call<{ shop: PublicShop }>('DELETE', `/api/admin/shops/${encodeURIComponent(id)}/premium`),
  setTrial: (id: string, days: number) => call<{ shop: PublicShop }>('POST', `/api/admin/shops/${encodeURIComponent(id)}/trial`, { days }),
  payments: () => call<{ payments: AdminPayment[]; config: BillingConfig }>('GET', '/api/admin/payments'),
  saveBilling: (p: { upi_id: string; upi_name: string; support_whatsapp: string; monthly_inr: number; yearly_inr: number; personal_monthly_inr: number; personal_yearly_inr: number; offer_note?: string }) =>
    call<{ config: BillingConfig }>('PUT', '/api/admin/billing-settings', p),
  decidePayment: (id: string, action: 'approve' | 'reject', reply?: string) =>
    call<{ payment: PaymentRequest }>('POST', `/api/admin/payments/${encodeURIComponent(id)}`, { action, reply }),
  usage: () => call<{ model: string; usage: Record<string, { gemini_calls: number; handled_without_ai: number; avg_input_tokens: number; avg_output_tokens: number; est_usd_per_call: number | null }> }>('GET', '/api/usage'),
};
