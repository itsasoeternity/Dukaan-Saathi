/** Small shared pieces for the Saathi Tools screens. */
import React from 'react';
import { ArrowLeft, Plus, X } from 'lucide-react';
import { createWhatsAppShareUrl, createWhatsAppUrl } from '../../lib/reminders';
import { formatPaise } from '../../lib/money';
import { dayKey } from '../../lib/tools';
import type { Customer, Language, ShopProfile, Transaction } from '../../types';
import type { NewTransaction } from '../../hooks/useLedger';
import type { ToolsApi } from '../../hooks/useTools';
import { pick } from '../../lib/i18n';

export interface ToolProps {
  api: ToolsApi;
  lang: Language;
  profile: ShopProfile;
  customers: Customer[];
  transactions: Transaction[];
  addTransaction: (tx: NewTransaction) => unknown;
}

export const useT = (lang: Language) => (h: string, e: string, hi?: string) => pick(lang, h, e, hi);

export const rs = formatPaise;
export const today = () => dayKey();

/** "₹ 1,250.50" or "1250" -> paise (null when empty / invalid). */
export function toPaise(v: string): number | null {
  const n = Number(String(v).replace(/[₹,\s]/g, ''));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export function fmtDay(d: string, lang: Language): string {
  if (!d) return '';
  const [y, m, dd] = d.split('-').map(Number);
  return new Date(y, m - 1, dd).toLocaleDateString(lang === 'hindi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short' });
}

/** Open WhatsApp with a message (to a number when valid, else the chat picker). */
export function sendWa(phone: string | undefined, text: string) {
  const url = (phone && createWhatsAppUrl(phone, text)) || createWhatsAppShareUrl(text);
  window.open(url, '_blank', 'noopener');
}

export const Shell: React.FC<{ title: string; sub?: string; onBack: () => void; action?: React.ReactNode; children: React.ReactNode; backLabel: string }> = ({
  title,
  sub,
  onBack,
  action,
  children,
  backLabel,
}) => (
  <div className="space-y-4">
    <div className="flex items-start gap-3">
      <button onClick={onBack} className="ds-icon-btn shrink-0 mt-0.5 bg-white border border-line" aria-label={backLabel}>
        <ArrowLeft className="w-5 h-5" />
      </button>
      <div className="min-w-0 flex-1">
        <h2 className="text-xl sm:text-2xl font-extrabold text-ink leading-tight">{title}</h2>
        {sub && <p className="text-sm text-muted mt-0.5">{sub}</p>}
      </div>
      {action}
    </div>
    {children}
  </div>
);

export const Stats: React.FC<{ items: Array<{ label: string; value: string; tone?: 'brand' | 'rose' | 'amber' | 'ink' }> }> = ({ items }) => (
  <div className={`grid gap-2.5 ${items.length >= 4 ? 'grid-cols-2 lg:grid-cols-4' : items.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
    {items.map((s) => (
      <div key={s.label} className="ds-card p-3 sm:p-4 min-w-0">
        <p className="text-[11px] sm:text-xs font-bold text-muted leading-tight">{s.label}</p>
        <p
          className={`mt-1 text-lg sm:text-2xl font-extrabold tabular-nums truncate ${
            s.tone === 'rose' ? 'text-rose-600' : s.tone === 'amber' ? 'text-amber-600' : s.tone === 'brand' ? 'text-brand-800' : 'text-ink'
          }`}
        >
          {s.value}
        </p>
      </div>
    ))}
  </div>
);

export const AddButton: React.FC<{ onClick: () => void; label: string }> = ({ onClick, label }) => (
  <button onClick={onClick} className="ds-btn ds-btn-primary shrink-0" aria-label={label} title={label}>
    <Plus className="w-4 h-4" />
    <span className="hidden sm:inline">{label}</span>
  </button>
);

export const Empty: React.FC<{ icon: React.ReactNode; title: string; text: string }> = ({ icon, title, text }) => (
  <div className="ds-card p-8 text-center">
    <div className="w-12 h-12 mx-auto rounded-2xl bg-brand-50 text-brand flex items-center justify-center">{icon}</div>
    <p className="mt-3 font-bold text-ink">{title}</p>
    <p className="text-sm text-muted mt-1 max-w-sm mx-auto">{text}</p>
  </div>
);

/** Bottom sheet on phones, centred dialog on bigger screens. */
export const Sheet: React.FC<{ title: string; onClose: () => void; children: React.ReactNode; closeLabel: string }> = ({ title, onClose, children, closeLabel }) => (
  <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
    <div
      className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[92dvh] overflow-y-auto ds-slide-down"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="sticky top-0 bg-white/95 backdrop-blur px-5 pt-4 pb-3 border-b border-line flex items-center justify-between gap-3 z-10">
        <h3 className="font-extrabold text-ink text-lg">{title}</h3>
        <button onClick={onClose} className="ds-icon-btn" aria-label={closeLabel}>
          <X className="w-5 h-5" />
        </button>
      </div>
      <div className="p-5 space-y-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
    </div>
  </div>
);

export const Field: React.FC<{ label: string; children: React.ReactNode; hint?: string }> = ({ label, children, hint }) => (
  <label className="block min-w-0">
    <span className="block text-xs font-bold text-ink mb-1.5">{label}</span>
    {children}
    {hint && <span className="block text-[11px] text-muted mt-1">{hint}</span>}
  </label>
);

/** Text input with the shop's customer names as suggestions. */
export const NameInput: React.FC<{ value: string; onChange: (v: string) => void; customers: Customer[]; placeholder: string; autoFocus?: boolean }> = ({
  value,
  onChange,
  customers,
  placeholder,
  autoFocus,
}) => (
  <>
    <input className="ds-input" list="ds-tools-customers" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoFocus={autoFocus} />
    <datalist id="ds-tools-customers">
      {customers.slice(0, 300).map((c) => (
        <option key={c.id} value={c.name} />
      ))}
    </datalist>
  </>
);

/** Phone of a khata customer with this exact name (when saved with consent). */
export function phoneFor(customers: Customer[], name: string): string {
  const n = name.trim().toLowerCase();
  return customers.find((c) => c.name.trim().toLowerCase() === n)?.phone ?? '';
}

export function customerIdFor(customers: Customer[], name: string): string | null {
  const n = name.trim().toLowerCase();
  return customers.find((c) => c.name.trim().toLowerCase() === n)?.id ?? null;
}

export const Pill: React.FC<{ tone: 'brand' | 'rose' | 'amber' | 'muted' | 'sky'; children: React.ReactNode }> = ({ tone, children }) => (
  <span
    className={`ds-chip ${
      tone === 'brand'
        ? 'bg-brand-50 text-brand-800'
        : tone === 'rose'
          ? 'bg-rose-50 text-rose-700'
          : tone === 'amber'
            ? 'bg-amber-50 text-amber-800'
            : tone === 'sky'
              ? 'bg-sky-50 text-sky-700'
              : 'bg-surface-2 text-muted'
    }`}
  >
    {children}
  </span>
);

export const Row: React.FC<{ children: React.ReactNode; onClick?: () => void }> = ({ children, onClick }) =>
  onClick ? (
    <button onClick={onClick} className="w-full text-left ds-card p-3.5 sm:p-4 hover:border-brand-400 transition-colors">
      {children}
    </button>
  ) : (
    <div className="ds-card p-3.5 sm:p-4">{children}</div>
  );
