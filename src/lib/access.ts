/**
 * Paid-app access rules, shared by the server (which enforces them) and the app (which shows the lock).
 *
 * - A new shop gets a free trial (TRIAL_DAYS, default 2) from signup.
 * - Premium runs until `premium_until`. Only the admin sets it: by approving a payment or by hand.
 * - After the trial (and without premium) the shop is locked: data stays safe, but the app shows the
 *   "go premium" screen and the server refuses new entries, sync uploads and AI calls.
 * - A suspended (disabled) shop cannot log in at all.
 */

export type AccessState = 'trial' | 'premium' | 'expired' | 'suspended';

export interface Access {
  state: AccessState;
  /** When the free trial ends / ended. */
  trial_ends_at: string;
  premium_until: string | null;
  /** Whole days left in the trial or premium (rounded up); null when expired or suspended. */
  days_left: number | null;
  /** Shop can use the app (trial or premium). */
  allowed: boolean;
}

export const DEFAULT_TRIAL_DAYS = 2;
/** Stored as the premium end date for "lifetime" premium. */
export const LIFETIME = '9999-12-31T00:00:00.000Z';
const DAY = 86_400_000;

export interface AccessFields {
  status: 'active' | 'suspended';
  created_at: string;
  trial_ends_at?: string | null;
  premium_until?: string | null;
}

export function trialEnd(r: Pick<AccessFields, 'created_at' | 'trial_ends_at'>, trialDays = DEFAULT_TRIAL_DAYS): string {
  if (r.trial_ends_at) return r.trial_ends_at;
  return new Date(new Date(r.created_at).getTime() + trialDays * DAY).toISOString();
}

export function computeAccess(r: AccessFields, now = new Date(), trialDays = DEFAULT_TRIAL_DAYS): Access {
  const trial_ends_at = trialEnd(r, trialDays);
  const premium_until = r.premium_until ?? null;
  const t = now.getTime();
  const left = (iso: string) => Math.max(1, Math.ceil((new Date(iso).getTime() - t) / DAY));
  if (r.status === 'suspended') return { state: 'suspended', trial_ends_at, premium_until, days_left: null, allowed: false };
  if (premium_until && new Date(premium_until).getTime() > t) {
    return { state: 'premium', trial_ends_at, premium_until, days_left: premium_until === LIFETIME ? null : left(premium_until), allowed: true };
  }
  if (new Date(trial_ends_at).getTime() > t) return { state: 'trial', trial_ends_at, premium_until, days_left: left(trial_ends_at), allowed: true };
  return { state: 'expired', trial_ends_at, premium_until, days_left: null, allowed: false };
}

/** New premium end date: `months` added to whichever is later, now or the current end (so early renewals are not lost). */
export function extendPremium(current: string | null | undefined, months: number | 'lifetime', now = new Date()): string {
  if (months === 'lifetime') return LIFETIME;
  if (current === LIFETIME) return LIFETIME;
  const base = current && new Date(current).getTime() > now.getTime() ? new Date(current) : new Date(now);
  base.setMonth(base.getMonth() + months);
  return base.toISOString();
}

export type PremiumPlan = 'monthly' | 'yearly';
/** What the account is for. 'shop': shop + personal money (full app). 'personal': only the personal money space. */
export type AccountKind = 'shop' | 'personal';
export const accountKind = (r: { kind?: string | null }): AccountKind => (r.kind === 'personal' ? 'personal' : 'shop');
export const PLAN_MONTHS: Record<PremiumPlan, number> = { monthly: 1, yearly: 12 };

/** A payment the shop reports (UPI reference number); the admin checks it in the bank app and approves it. */
export interface PaymentRequest {
  id: string;
  shop_id: string;
  plan: PremiumPlan;
  /** Which price this payment was for (missing on old records = shop). */
  kind?: AccountKind;
  amount_inr: number;
  /** UPI reference (UTR) the shop typed. */
  utr: string;
  note: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  decided_at: string | null;
  /** Shown to the shop when the admin rejects. */
  admin_reply: string;
}

/** Prices and where to pay. Set on the server with env vars; these are the defaults. */
export interface BillingConfig {
  trial_days: number;
  monthly_inr: number;
  yearly_inr: number;
  /** Personal-only plan (just the personal money space). */
  personal_monthly_inr: number;
  personal_yearly_inr: number;
  /** UPI ID that receives premium payments (PREMIUM_UPI_ID). Empty = pay via support only. */
  upi_id: string;
  upi_name: string;
  /** WhatsApp number for payment help (SUPPORT_WHATSAPP, 10 digits). */
  support_whatsapp: string;
  /** Optional offer line set by the admin, e.g. a founding-member price or a refundable first month. */
  offer_note?: string;
}

export const DEFAULT_PRICES = { monthly_inr: 299, yearly_inr: 2499, personal_monthly_inr: 99, personal_yearly_inr: 999 };

/** Price for this account's kind and plan. */
export function priceFor(cfg: Pick<BillingConfig, 'monthly_inr' | 'yearly_inr' | 'personal_monthly_inr' | 'personal_yearly_inr'>, kind: AccountKind, plan: PremiumPlan): number {
  if (kind === 'personal') return plan === 'monthly' ? cfg.personal_monthly_inr : cfg.personal_yearly_inr;
  return plan === 'monthly' ? cfg.monthly_inr : cfg.yearly_inr;
}

/** UPI reference numbers are 12 digits; some apps show longer alphanumeric ids, so allow 8–30 letters/digits. */
export function cleanUtr(v: unknown): string | null {
  const s = String(v ?? '').replace(/\s+/g, '').toUpperCase();
  return /^[A-Z0-9]{8,30}$/.test(s) ? s : null;
}
