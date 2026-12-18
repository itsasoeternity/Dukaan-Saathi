/**
 * Platform admin dashboard (/admin). Same backend as the shop app.
 *
 * The admin manages vendor accounts (create, edit, approve / disable, premium unlock and lock, free trial,
 * payments, reset password, delete) and sees shop-level totals. By design (spec, DPDP section) it never shows a shop's customer names, phone numbers
 * or per-customer balances.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  LogOut,
  Store,
  Users,
  BookOpen,
  Mic,
  BellRing,
  Camera,
  Wallet,
  ShoppingCart,
  TrendingDown,
  Plus,
  Search,
  Pencil,
  KeyRound,
  Ban,
  CheckCircle2,
  Trash2,
  RefreshCw,
  AlertTriangle,
  X,
  Cpu,
  Clock,
  Crown,
  Lock,
  Unlock,
  Eye,
  IndianRupee,
  Receipt,
} from 'lucide-react';
import { AdminJoinQr } from './AdminJoinQr';
import { adminApi, AdminOverview, AdminPayment, AdminShopDetail, PublicShop, testimonialApi, Testimonial } from '../services/account';
import { LIFETIME, type AccessState, type BillingConfig } from '../lib/access';
import { businessInfo } from '../lib/business';
import { formatPaise } from '../lib/money';

type Usage = Awaited<ReturnType<typeof adminApi.usage>>;
type Filter = 'all' | AccessState | 'kind_shop' | 'kind_personal';

function since(iso: string | null | undefined): string {
  if (!iso) return '—';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return 'Aaj';
  if (days === 1) return 'Kal';
  return `${days} din pehle`;
}

const date = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

const inputCls = 'w-full p-2.5 rounded-xl border border-emerald-200 text-xs focus:outline-none focus:ring-2 focus:ring-wa';

const bizLabel = (t?: string) => (t ? businessInfo(t).label[0] : '—');

/** Colored chip for a shop's access: trial (days left), premium (until), expired, disabled. */
const AccessChip: React.FC<{ s: PublicShop }> = ({ s }) => {
  const a = s.access;
  if (!a) return <span className="text-muted">—</span>;
  const cls =
    a.state === 'premium'
      ? 'bg-indigo-100 text-indigo-800'
      : a.state === 'trial'
        ? 'bg-amber-100 text-amber-900'
        : a.state === 'expired'
          ? 'bg-rose-100 text-rose-700'
          : 'bg-gray-200 text-gray-700';
  const label =
    a.state === 'premium'
      ? a.premium_until === LIFETIME
        ? '👑 Premium • lifetime'
        : `👑 Premium • ${a.days_left}d`
      : a.state === 'trial'
        ? `Trial • ${a.days_left}d baaki`
        : a.state === 'expired'
          ? '🔒 Trial khatam'
          : '⛔ Disabled';
  return <span className={`px-2 py-0.5 rounded-full font-bold whitespace-nowrap ${cls}`}>{label}</span>;
};

export const AdminApp: React.FC<{ onLogout: () => void }> = ({ onLogout }) => {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [shops, setShops] = useState<PublicShop[]>([]);
  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [billing, setBilling] = useState<BillingConfig | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<PublicShop | 'new' | null>(null);
  const [resetting, setResetting] = useState<PublicShop | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [o, s, u, p] = await Promise.all([adminApi.overview(), adminApi.shops(), adminApi.usage().catch(() => null), adminApi.payments().catch(() => null)]);
      setOverview(o);
      setShops(s.shops);
      setUsage(u);
      setPayments(p?.payments ?? []);
      setBilling(p?.config ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Load nahi hua');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2500);
  };
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      flash(ok);
      refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error');
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return shops.filter(
      (s) =>
        (filter === 'all' || s.access?.state === filter || (filter === 'kind_personal' && s.kind === 'personal') || (filter === 'kind_shop' && s.kind !== 'personal')) &&
        (!q || s.name.toLowerCase().includes(q) || s.owner.toLowerCase().includes(q) || s.email.includes(q) || s.phone.includes(q)),
    );
  }, [shops, query, filter]);

  const pending = payments.filter((p) => p.status === 'pending');

  const toggleStatus = (s: PublicShop) => {
    const next = s.status === 'active' ? 'suspended' : 'active';
    if (next === 'suspended' && !confirm(`${s.name} ko disable karein? Vendor login nahi kar payega (data safe rahega).`)) return;
    run(() => adminApi.updateShop(s.id, { status: next }), next === 'suspended' ? 'Dukaan disable ho gayi' : 'Dukaan approve / active ho gayi');
  };

  const remove = async (s: PublicShop) => {
    const typed = prompt(`${s.name} aur uska saara khata hamesha ke liye delete hoga. Confirm karne ke liye vendor ka email likhein:`);
    if (typed?.trim().toLowerCase() !== s.email) return;
    run(() => adminApi.deleteShop(s.id), 'Vendor delete ho gaya');
  };

  const decide = (p: AdminPayment, action: 'approve' | 'reject') => {
    if (action === 'approve' && !confirm(`Bank / UPI app mein ₹${p.amount_inr} (UTR ${p.utr}) aaya hai? Approve karne par ${p.shop_name} ka premium ${p.plan === 'monthly' ? '1 mahina' : '12 mahine'} ke liye khul jayega.`)) return;
    const reply = action === 'reject' ? prompt('Vendor ko kya batayein? (jaise: "Is UTR ki payment nahi mili")') ?? '' : '';
    run(() => adminApi.decidePayment(p.id, action, reply), action === 'approve' ? 'Premium chalu ho gaya' : 'Payment reject ki');
  };

  const tile = (label: string, value: React.ReactNode, icon: React.ReactNode, sub?: string, tone = 'bg-emerald-50 text-brand') => (
    <div className="bg-white p-4 rounded-2xl border border-line shadow-xs">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-xs font-semibold text-muted">{label}</span>
        <span className={`w-8 h-8 rounded-xl flex items-center justify-center ${tone}`}>{icon}</span>
      </div>
      <div className="text-xl font-black text-brand-900">{value}</div>
      {sub && <p className="text-[11px] text-muted mt-0.5">{sub}</p>}
    </div>
  );

  const a = overview?.access;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-30 bg-brand-900 text-white shadow-md">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-wa text-brand-900 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold">Dukaan Saathi Admin</h1>
              <p className="text-xs text-emerald-200">Vendors, premium aur platform</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={refresh} className="p-2 rounded-lg hover:bg-white/10" title="Refresh">
              <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button onClick={onLogout} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold">
              <LogOut className="w-4 h-4" /> Logout
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {error && <p className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-bold">{error}</p>}

        {overview && !overview.storage_persistent && (
          <p className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold flex gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Database set nahi hai: data temporary storage mein hai aur server restart par mit sakta hai. Vercel par
            DATABASE_URL (Postgres, jaise Neon) set karein.
          </p>
        )}
        {billing && <BillingSettingsCard config={billing} onSaved={(c) => { setBilling(c); flash('Payment settings save ho gayi'); }} />}
        <TestimonialsCard />

        {/* Payments waiting for approval */}
        <section className={`p-5 rounded-3xl border shadow-xs ${pending.length ? 'bg-amber-50 border-amber-200' : 'bg-white border-line'}`}>
          <div className="flex items-center justify-between gap-2 mb-2">
            <h2 className="text-sm font-extrabold flex items-center gap-1.5">
              <IndianRupee className="w-4 h-4" /> Premium payments — approve karein ({pending.length})
            </h2>
            {billing && <span className="text-[11px] text-muted">Rate: Dukaan ₹{billing.monthly_inr}/mahina • ₹{billing.yearly_inr}/saal • Personal ₹{billing.personal_monthly_inr}/₹{billing.personal_yearly_inr} • Trial {billing.trial_days} din</span>}
          </div>
          {pending.length === 0 ? (
            <p className="text-xs text-muted">Koi payment pending nahi. Vendor UPI se pay karke UTR bhejte hain, woh yahan aata hai.</p>
          ) : (
            <div className="space-y-2">
              {pending.map((p) => (
                <div key={p.id} className="bg-white rounded-2xl border border-amber-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-extrabold">{p.shop_name} <span className="font-normal text-muted">• {p.shop_email}</span></p>
                    <p>
                      <b>₹{p.amount_inr}</b> • {p.kind === 'personal' ? 'Personal • ' : ''}{p.plan === 'monthly' ? '1 mahina' : '12 mahine'} • UTR <span className="font-mono font-bold select-all">{p.utr}</span> • {since(p.created_at)}
                    </p>
                    <p className="text-[11px] text-muted">Pehle apne bank / UPI app mein is UTR ki payment check karein.</p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button onClick={() => decide(p, 'approve')} className="px-3 py-2 rounded-xl bg-brand-900 text-white font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" /> Approve
                    </button>
                    <button onClick={() => decide(p, 'reject')} className="px-3 py-2 rounded-xl bg-white border border-rose-200 text-rose-700 font-bold flex items-center gap-1">
                      <X className="w-4 h-4" /> Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {overview && (
          <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {tile('Vendors', overview.shops_total, <Store className="w-4 h-4" />, `${overview.signups_7d ?? 0} naye is hafte`)}
            {tile('Free trial', a?.trial ?? 0, <Clock className="w-4 h-4" />, `${a?.trial_ending_24h ?? 0} ka trial 24 ghante mein khatam`, 'bg-amber-50 text-amber-700')}
            {tile('Premium', a?.premium ?? 0, <Crown className="w-4 h-4" />, 'paid / unlocked', 'bg-indigo-50 text-indigo-700')}
            {tile('Locked', a?.expired ?? 0, <Lock className="w-4 h-4" />, 'trial khatam, payment nahi', 'bg-rose-50 text-rose-600')}
            {tile('Disabled', a?.suspended ?? overview.shops_suspended, <Ban className="w-4 h-4" />, 'login band', 'bg-gray-100 text-gray-700')}
            {tile('Kamai (30 din)', `₹${(overview.revenue_30d_inr ?? 0).toLocaleString('en-IN')}`, <IndianRupee className="w-4 h-4" />, `Kul ₹${(overview.revenue_approved_inr ?? 0).toLocaleString('en-IN')} approved`)}
            {tile('Active (7 din)', overview.shops_active_7d, <CheckCircle2 className="w-4 h-4" />, 'Is hafte entry ki')}
            {tile('Grahak (kul)', overview.customers_total, <Users className="w-4 h-4" />, 'Sab dukaanon mein')}
            {tile('Entries (kul)', overview.transactions_total, <BookOpen className="w-4 h-4" />, `${overview.voice_entries_total} voice se`)}
            {tile('Bills (30 din)', overview.bills_30d_total ?? 0, <Receipt className="w-4 h-4" />, `${overview.products_total ?? 0} products catalog mein`)}
            {tile('Udhaar baaki (kul)', formatPaise(overview.pending_paise_total), <Wallet className="w-4 h-4" />)}
            {tile('Bikri (30 din)', formatPaise(overview.sales_30d_paise_total), <ShoppingCart className="w-4 h-4" />, `Vasooli ${formatPaise(overview.recovered_30d_paise_total)}`)}
            {tile('Reminders khole', overview.reminders_opened_total, <BellRing className="w-4 h-4" />)}
            {tile(
              'Saathi ne dilaya (30 din)',
              formatPaise(overview.recovered_via_reminder_30d_paise_total ?? 0),
              <IndianRupee className="w-4 h-4" />,
              'Reminder ke 7 din mein aaya paisa',
              'bg-emerald-50 text-emerald-700',
            )}
            {tile(
              'Voice sahi (30 din)',
              overview.voice_checked_30d_total ? `${Math.round(((overview.voice_ok_30d_total ?? 0) / overview.voice_checked_30d_total) * 100)}%` : '—',
              <Mic className="w-4 h-4" />,
              `${overview.voice_ok_30d_total ?? 0}/${overview.voice_checked_30d_total ?? 0} bina sudhaare • typing ${overview.text_checked_30d_total ? Math.round(((overview.text_ok_30d_total ?? 0) / overview.text_checked_30d_total) * 100) + '%' : '—'}`,
            )}
            {tile('Shelf photos', overview.shelf_scans_total, <Camera className="w-4 h-4" />)}
            {tile('Storage', overview.storage === 'postgres' ? 'Postgres' : 'File', <Cpu className="w-4 h-4" />, overview.storage_persistent ? 'Permanent' : 'Temporary')}
            {usage &&
              tile(
                'AI calls',
                Object.values(usage.usage).reduce((x, u) => x + u.gemini_calls, 0),
                <Mic className="w-4 h-4" />,
                `${Object.values(usage.usage).reduce((x, u) => x + u.handled_without_ai, 0)} bina AI • server start se`,
              )}
            {overview.by_business && Object.keys(overview.by_business).length > 0 && (
              <div className="bg-white p-4 rounded-2xl border border-line shadow-xs col-span-2 md:col-span-3 lg:col-span-2">
                <p className="text-xs font-semibold text-muted mb-1.5">Business type</p>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(overview.by_business)
                    .sort((x, y) => y[1] - x[1])
                    .map(([k, n]) => (
                      <span key={k} className="px-2 py-0.5 rounded-full bg-surface-2 border border-line text-[11px] font-bold">
                        {k === 'unknown' ? 'Sync nahi hua' : bizLabel(k)}: {n}
                      </span>
                    ))}
                </div>
              </div>
            )}
          </section>
        )}

        <section className="bg-white p-5 rounded-3xl border border-line shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold">Vendors ({filtered.length})</h2>
              <p className="text-[11px] text-muted">
                Dukaan ka poora account, plan aur business numbers. Grahakon ke naam / number aur alag-alag balance sirf dukaan dekh sakti hai (DPDP).
              </p>
            </div>
            <button onClick={() => setEditing('new')} className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-900 text-white text-xs font-bold w-fit">
              <Plus className="w-4 h-4" /> Naya vendor
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Dukaan, owner, email ya phone" className={`${inputCls} pl-9`} />
            </div>
            <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} className={`${inputCls} sm:w-52 bg-white`}>
              <option value="all">Sab</option>
              <option value="trial">Free trial</option>
              <option value="premium">Premium</option>
              <option value="expired">Locked (trial khatam)</option>
              <option value="suspended">Disabled</option>
              <option value="kind_shop">Sirf Dukaan accounts</option>
              <option value="kind_personal">Sirf Personal accounts</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[1100px]">
              <thead className="text-left text-muted border-b border-gray-100">
                <tr>
                  <th className="py-2 pr-3">Dukaan</th>
                  <th className="py-2 pr-3">Login</th>
                  <th className="py-2 pr-3">Plan / access</th>
                  <th className="py-2 pr-3">Joined</th>
                  <th className="py-2 pr-3">Grahak</th>
                  <th className="py-2 pr-3">Bills 30d</th>
                  <th className="py-2 pr-3">Udhaar baaki</th>
                  <th className="py-2 pr-3">Bikri 30d</th>
                  <th className="py-2 pr-3">Last active</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => (
                  <tr key={s.id} className="border-b border-gray-50 align-top">
                    <td className="py-2.5 pr-3">
                      <button onClick={() => setViewing(s.id)} className="font-extrabold text-ink hover:underline text-left">{s.name}</button>
                      <p className="text-muted">{s.owner || '—'}{s.phone ? ` • ${s.phone}` : ''}</p>
                      <p className="text-[10px] text-muted">
                        {s.kind === 'personal' ? <span className="font-bold text-indigo-700">👤 Personal</span> : bizLabel(s.stats?.business_type)}
                      </p>
                      {s.admin_notes && <p className="text-[10px] text-amber-800 mt-0.5">📝 {s.admin_notes}</p>}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{s.email}</td>
                    <td className="py-2.5 pr-3"><AccessChip s={s} /></td>
                    <td className="py-2.5 pr-3">{date(s.created_at)}</td>
                    <td className="py-2.5 pr-3">{s.stats?.customers ?? 0}</td>
                    <td className="py-2.5 pr-3">{s.stats?.bills_30d ?? 0}</td>
                    <td className="py-2.5 pr-3 font-bold text-rose-600">{formatPaise(s.stats?.pending_paise ?? 0)}</td>
                    <td className="py-2.5 pr-3">{formatPaise(s.stats?.sales_30d_paise ?? 0)}</td>
                    <td className="py-2.5 pr-3">{since(s.stats?.last_activity_at ?? s.last_sync_at)}</td>
                    <td className="py-2.5">
                      <div className="flex justify-end gap-1">
                        <button onClick={() => setViewing(s.id)} className="p-1.5 rounded-lg hover:bg-emerald-50 text-brand" title="Poori details">
                          <Eye className="w-4 h-4" />
                        </button>
                        {s.access?.state !== 'premium' ? (
                          <button
                            onClick={() => confirm(`${s.name} ka premium 1 mahine ke liye kholein?`) && run(() => adminApi.grantPremium(s.id, 1), 'Premium khul gaya (1 mahina)')}
                            className="p-1.5 rounded-lg hover:bg-indigo-50 text-indigo-700"
                            title="Premium unlock (1 mahina) — aur options details mein"
                          >
                            <Unlock className="w-4 h-4" />
                          </button>
                        ) : (
                          <button
                            onClick={() => confirm(`${s.name} ka premium band (lock) karein?`) && run(() => adminApi.revokePremium(s.id), 'Premium lock ho gaya')}
                            className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600"
                            title="Premium lock karein"
                          >
                            <Lock className="w-4 h-4" />
                          </button>
                        )}
                        <button onClick={() => toggleStatus(s)} className={`p-1.5 rounded-lg ${s.status === 'active' ? 'hover:bg-amber-50 text-amber-700' : 'hover:bg-emerald-50 text-emerald-700'}`} title={s.status === 'active' ? 'Disable' : 'Approve / enable'}>
                          {s.status === 'active' ? <Ban className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                        </button>
                        <button onClick={() => setEditing(s)} className="p-1.5 rounded-lg hover:bg-emerald-50 text-brand" title="Edit">
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button onClick={() => setResetting(s)} className="p-1.5 rounded-lg hover:bg-emerald-50 text-brand" title="Password reset">
                          <KeyRound className="w-4 h-4" />
                        </button>
                        <button onClick={() => remove(s)} className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600" title="Delete">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-gray-400">
                      {shops.length === 0 ? 'Abhi koi vendor nahi. "Naya vendor" se banayein ya vendor khud signup kare.' : 'Koi vendor nahi mila'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {payments.some((p) => p.status !== 'pending') && (
          <section className="bg-white p-5 rounded-3xl border border-line shadow-xs">
            <h2 className="text-sm font-extrabold mb-2">Payment history</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[640px]">
                <thead className="text-left text-muted">
                  <tr>
                    <th className="py-1.5 pr-3">Dukaan</th>
                    <th className="py-1.5 pr-3">Plan</th>
                    <th className="py-1.5 pr-3">Rashi</th>
                    <th className="py-1.5 pr-3">UTR</th>
                    <th className="py-1.5 pr-3">Status</th>
                    <th className="py-1.5">Kab</th>
                  </tr>
                </thead>
                <tbody>
                  {payments
                    .filter((p) => p.status !== 'pending')
                    .slice(0, 50)
                    .map((p) => (
                      <tr key={p.id} className="border-t border-gray-100">
                        <td className="py-1.5 pr-3 font-bold">{p.shop_name}</td>
                        <td className="py-1.5 pr-3">{p.plan === 'monthly' ? 'Mahina' : 'Saal'}</td>
                        <td className="py-1.5 pr-3">₹{p.amount_inr}</td>
                        <td className="py-1.5 pr-3 font-mono">{p.utr}</td>
                        <td className={`py-1.5 pr-3 font-bold ${p.status === 'approved' ? 'text-emerald-700' : 'text-rose-600'}`}>{p.status === 'approved' ? 'Approved' : 'Rejected'}</td>
                        <td className="py-1.5">{date(p.decided_at)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {usage && (
          <section className="bg-white p-5 rounded-3xl border border-line shadow-xs">
            <h2 className="text-sm font-extrabold mb-1">AI kharcha (Gemini, {usage.model})</h2>
            <p className="text-[11px] text-muted mb-3">Sirf is server instance ke start se. Cost dikhane ke liye price env vars set karein.</p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-left text-muted">
                  <tr>
                    <th className="py-1.5 pr-3">Type</th>
                    <th className="py-1.5 pr-3">Gemini calls</th>
                    <th className="py-1.5 pr-3">Bina AI</th>
                    <th className="py-1.5 pr-3">Avg input tokens</th>
                    <th className="py-1.5 pr-3">Avg output tokens</th>
                    <th className="py-1.5">Est. $/call</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(usage.usage).map(([k, u]) => (
                    <tr key={k} className="border-t border-gray-100">
                      <td className="py-1.5 pr-3 font-bold">{k.replace('_', ' ')}</td>
                      <td className="py-1.5 pr-3">{u.gemini_calls}</td>
                      <td className="py-1.5 pr-3">{u.handled_without_ai}</td>
                      <td className="py-1.5 pr-3">{u.avg_input_tokens}</td>
                      <td className="py-1.5 pr-3">{u.avg_output_tokens}</td>
                      <td className="py-1.5">{u.est_usd_per_call ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      {viewing && (
        <VendorDetail
          id={viewing}
          onClose={() => setViewing(null)}
          onChanged={(msg) => {
            flash(msg);
            refresh();
          }}
          onEdit={(s) => {
            setViewing(null);
            setEditing(s);
          }}
        />
      )}
      {editing && (
        <VendorModal
          shop={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(msg) => {
            setEditing(null);
            flash(msg);
            refresh();
          }}
        />
      )}
      {resetting && (
        <ResetPasswordModal
          shop={resetting}
          onClose={() => setResetting(null)}
          onDone={() => {
            setResetting(null);
            flash('Password badal diya');
          }}
        />
      )}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-brand-900 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-lg z-[60]">{toast}</div>
      )}
    </div>
  );
};

/** Real quotes from shop owners who ticked the consent box. Withdrawn ones are deleted on the server. */
const TestimonialsCard: React.FC = () => {
  const [list, setList] = useState<Testimonial[] | null>(null);
  useEffect(() => {
    testimonialApi.adminList().then((r) => setList(r.testimonials)).catch(() => setList([]));
  }, []);
  if (!list || list.length === 0) return null;
  return (
    <section className="p-5 rounded-3xl border border-line bg-white shadow-xs">
      <h2 className="text-sm font-extrabold">Dukaandaron ke anubhav ({list.length})</h2>
      <p className="text-[11px] text-muted mt-0.5">Sirf ijaazat ke saath. Dukaandar Settings se kabhi bhi hata sakta hai, to use karne se pehle yahan dobara dekh lein. Shabd badlein nahi.</p>
      <ul className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
        {list.map((t) => (
          <li key={t.shop_id} className="rounded-xl border border-line bg-surface-2 p-3 text-xs space-y-1">
            <p className="italic">“{t.quote}”</p>
            <p className="font-bold text-muted">
              — {t.display_name}
              {t.city ? `, ${t.city}` : ''}
              {t.recovered_paise ? ` • Saathi ne dilaya ${formatPaise(t.recovered_paise)}` : ''}
            </p>
            {t.before_after && <p className="text-muted">{t.before_after}</p>}
            <p className="text-[10px] text-muted">Ijaazat: {new Date(t.consented_at).toLocaleDateString('en-IN')} • badla: {new Date(t.updated_at).toLocaleDateString('en-IN')}</p>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** Where vendors pay for premium: UPI ID (QR + UPI button on their screen), WhatsApp help number, prices. */
const BillingSettingsCard: React.FC<{ config: BillingConfig; onSaved: (c: BillingConfig) => void }> = ({ config, onSaved }) => {
  const [open, setOpen] = useState(!config.upi_id);
  const [upi, setUpi] = useState(config.upi_id);
  const [name, setName] = useState(config.upi_name);
  const [wa, setWa] = useState(config.support_whatsapp);
  const [m, setM] = useState(String(config.monthly_inr));
  const [y, setY] = useState(String(config.yearly_inr));
  const [pm, setPm] = useState(String(config.personal_monthly_inr ?? 99));
  const [py, setPy] = useState(String(config.personal_yearly_inr ?? 999));
  const [offer, setOffer] = useState(config.offer_note ?? '');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await adminApi.saveBilling({ upi_id: upi.trim(), upi_name: name.trim(), support_whatsapp: wa.trim(), monthly_inr: Number(m), yearly_inr: Number(y), personal_monthly_inr: Number(pm), personal_yearly_inr: Number(py), offer_note: offer.trim() });
      onSaved(r.config);
      setOpen(false);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Save nahi hua');
    } finally {
      setBusy(false);
    }
  };
  const missing = !config.upi_id;
  return (
    <section className={`p-5 rounded-3xl border shadow-xs ${missing ? 'bg-rose-50 border-rose-200' : 'bg-white border-line'}`}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-extrabold flex items-center gap-1.5">
            <Wallet className="w-4 h-4" /> Payment settings (vendor premium kaise pay karega)
          </h2>
          <p className={`text-[11px] mt-0.5 ${missing ? 'text-rose-700 font-bold' : 'text-muted'}`}>
            {missing
              ? 'UPI ID set nahi hai — vendor ko pay karne ka QR / button nahi dikh raha. Neeche apni UPI ID daalein.'
              : `UPI: ${config.upi_id} (${config.upi_name}) • WhatsApp: ${config.support_whatsapp || '—'} • Dukaan ₹${config.monthly_inr}/mahina • ₹${config.yearly_inr}/saal • Personal ₹${config.personal_monthly_inr}/mahina • ₹${config.personal_yearly_inr}/saal`}
          </p>
        </div>
        {!open && (
          <button onClick={() => setOpen(true)} className="px-3 py-2 rounded-xl border border-line-strong bg-white text-xs font-bold flex items-center gap-1 shrink-0">
            <Pencil className="w-3.5 h-3.5" /> Badlein
          </button>
        )}
      </div>
      {open && (
        <form onSubmit={save} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 mt-3 text-xs">
          <label className="font-bold lg:col-span-2">
            Aapki UPI ID (paisa isme aayega)
            <input value={upi} onChange={(e) => setUpi(e.target.value)} placeholder="naam@okaxis" className={inputCls} />
          </label>
          <label className="font-bold">
            Naam (UPI par dikhega)
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Dukaan Saathi" className={inputCls} />
          </label>
          <label className="font-bold">
            Help WhatsApp (10 ank)
            <input value={wa} onChange={(e) => setWa(e.target.value)} inputMode="numeric" placeholder="98xxxxxxxx" className={inputCls} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="font-bold">
              Dukaan ₹ / mahina
              <input value={m} onChange={(e) => setM(e.target.value)} inputMode="numeric" className={inputCls} />
            </label>
            <label className="font-bold">
              Dukaan ₹ / saal
              <input value={y} onChange={(e) => setY(e.target.value)} inputMode="numeric" className={inputCls} />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="font-bold">
              Personal ₹ / mahina
              <input value={pm} onChange={(e) => setPm(e.target.value)} inputMode="numeric" className={inputCls} />
            </label>
            <label className="font-bold">
              Personal ₹ / saal
              <input value={py} onChange={(e) => setPy(e.target.value)} inputMode="numeric" className={inputCls} />
            </label>
          </div>
          <label className="font-bold sm:col-span-2 lg:col-span-5">
            Offer line (vendor ke Premium screen par dikhegi, khaali chhod sakte hain)
            <input
              value={offer}
              onChange={(e) => setOffer(e.target.value)}
              maxLength={200}
              placeholder="Founding member: pehli 50 dukaanon ke liye ₹99/mahina. Pehla mahina pasand na aaye to paisa wapas."
              className={inputCls}
            />
          </label>
          {err && <p className="font-bold text-rose-600 sm:col-span-2 lg:col-span-5">{err}</p>}
          <div className="flex gap-2 sm:col-span-2 lg:col-span-5">
            <button type="submit" disabled={busy} className="px-5 py-2.5 rounded-xl bg-brand-900 text-white font-bold disabled:opacity-50">
              {busy ? 'Save ho raha hai...' : 'Save'}
            </button>
            {!missing && (
              <button type="button" onClick={() => setOpen(false)} className="px-4 py-2.5 rounded-xl bg-white border border-line-strong font-bold">
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
};

/** One vendor in full: account, access controls, business numbers, payments. */
const VendorDetail: React.FC<{ id: string; onClose: () => void; onChanged: (msg: string) => void; onEdit: (s: PublicShop) => void }> = ({ id, onClose, onChanged, onEdit }) => {
  const [d, setD] = useState<AdminShopDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    adminApi.shopDetail(id).then(setD, (e) => setErr(e instanceof Error ? e.message : 'Error'));
  }, [id]);
  useEffect(load, [load]);

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      onChanged(msg);
      load();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error');
    }
  };

  const s = d?.shop;
  const st = s?.stats;
  const row = (k: string, v: React.ReactNode) => (
    <div className="flex justify-between gap-3 py-1 border-b border-gray-50">
      <span className="text-muted">{k}</span>
      <span className="font-bold text-right">{v}</span>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-start sm:items-center justify-center p-3 overflow-y-auto">
      <div className="bg-white w-full max-w-3xl rounded-3xl shadow-2xl p-5 space-y-4 my-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="font-black text-lg text-brand-900">{s?.name ?? '...'}</h3>
            {s && (
              <p className="text-xs text-muted">
                {s.owner || '—'} • {s.email} {s.phone && `• ${s.phone}`}
              </p>
            )}
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>
        {err && <p className="text-xs font-bold text-rose-600">{err}</p>}
        {s && (
          <>
            <AdminJoinQr shopId={s.id} shopName={s.name} />
            <div className="p-4 rounded-2xl bg-surface-2 border border-line space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <AccessChip s={s} />
                <span className="text-muted">
                  Trial end: <b>{date(s.access?.trial_ends_at)}</b> • Premium till: <b>{s.access?.premium_until === LIFETIME ? 'Lifetime' : date(s.access?.premium_until)}</b>
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs">
                <span className="font-bold text-ink self-center mr-1">Premium unlock:</span>
                {([1, 3, 6, 12] as const).map((m) => (
                  <button key={m} onClick={() => act(() => adminApi.grantPremium(s.id, m), `Premium +${m} mahina`)} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold">
                    +{m === 12 ? '1 saal' : `${m} mahina`}
                  </button>
                ))}
                <button onClick={() => confirm('Lifetime premium dein?') && act(() => adminApi.grantPremium(s.id, 'lifetime'), 'Lifetime premium')} className="px-3 py-1.5 rounded-lg bg-indigo-900 text-white font-bold">
                  Lifetime
                </button>
                {s.access?.state === 'premium' && (
                  <button onClick={() => confirm('Premium abhi band karein?') && act(() => adminApi.revokePremium(s.id), 'Premium lock ho gaya')} className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-700 font-bold">
                    Premium lock karein
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs">
                <span className="font-bold text-ink self-center mr-1">Free trial:</span>
                {[1, 2, 7].map((n) => (
                  <button key={n} onClick={() => act(() => adminApi.setTrial(s.id, n), `Trial ab se ${n} din`)} className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-bold">
                    Ab se {n} din
                  </button>
                ))}
                <button onClick={() => confirm('Trial abhi khatam karein? (premium na ho to app lock ho jayega)') && act(() => adminApi.setTrial(s.id, 0), 'Trial khatam')} className="px-3 py-1.5 rounded-lg bg-white border border-line-strong font-bold">
                  Abhi khatam
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs">
                <span className="font-bold text-ink self-center mr-1">Dukaan:</span>
                {s.status === 'active' ? (
                  <button onClick={() => confirm(`${s.name} ko disable karein?`) && act(() => adminApi.updateShop(s.id, { status: 'suspended' }), 'Disable ho gayi')} className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-700 font-bold flex items-center gap-1">
                    <Ban className="w-3.5 h-3.5" /> Disable
                  </button>
                ) : (
                  <button onClick={() => act(() => adminApi.updateShop(s.id, { status: 'active' }), 'Approve / enable ho gayi')} className="px-3 py-1.5 rounded-lg bg-brand-900 text-white font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve / enable
                  </button>
                )}
                <button onClick={() => onEdit(s)} className="px-3 py-1.5 rounded-lg bg-white border border-line-strong font-bold flex items-center gap-1">
                  <Pencil className="w-3.5 h-3.5" /> Edit details
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <p className="font-extrabold text-ink mb-1">Account</p>
                {row('Business', bizLabel(d?.profile?.business_type ?? st?.business_type))}
                {row('App language', d?.profile?.language ?? st?.language ?? '—')}
                {row('Joined', date(s.created_at))}
                {row('Pehli entry', date(st?.first_activity_at))}
                {row('Last sync', since(s.last_sync_at))}
                {row('Last active', since(st?.last_activity_at))}
                {row('Active din (30 din mein)', st?.active_days_30d ?? '—')}
                {row('Address', d?.profile?.address || '—')}
                {row('UPI ID', s.upi_id || '—')}
                {row('GST', d?.profile?.gstin ? `${d.profile.gstin} (${d.profile.gst_scheme})` : 'Nahi')}
                {row('QR join requests (pending)', d?.pending_joins ?? 0)}
              </div>
              <div>
                <p className="font-extrabold text-ink mb-1">Business numbers</p>
                {row('Grahak', `${st?.customers ?? 0} (${st?.customers_with_phone ?? 0} number ke saath)`)}
                {row('Khata entries', `${st?.transactions ?? 0} (${st?.voice_entries ?? 0} voice)`)}
                {row('Udhaar baaki', formatPaise(st?.pending_paise ?? 0))}
                {row('Bikri 30 din', formatPaise(st?.sales_30d_paise ?? 0))}
                {row('Udhaar diya 30 din', formatPaise(st?.credit_30d_paise ?? 0))}
                {row('Vasooli 30 din', formatPaise(st?.recovered_30d_paise ?? 0))}
                {row('Kharcha 30 din', formatPaise(st?.expenses_30d_paise ?? 0))}
                {row('Bills (kul / 30 din)', `${st?.bills_total ?? 0} / ${st?.bills_30d ?? 0}`)}
                {row('Bill se bikri 30 din', formatPaise(st?.bill_sales_30d_paise ?? 0))}
                {row('Products (gine hue)', `${st?.products ?? 0} (${st?.products_counted ?? 0})`)}
                {row('Stock value', formatPaise(st?.stock_value_paise ?? 0))}
                {row('Kam / khatam stock', st?.products_low_or_out ?? 0)}
                {row('Reminders khole / campaigns', `${st?.reminders_opened ?? 0} / ${st?.campaigns ?? 0}`)}
                {row('Shelf photos', st?.shelf_scans ?? 0)}
              </div>
            </div>

            {s.admin_notes && <p className="text-xs p-3 rounded-xl bg-amber-50 text-amber-900">📝 {s.admin_notes}</p>}

            <div className="text-xs">
              <p className="font-extrabold text-ink mb-1">Payments</p>
              {d!.payments.length === 0 ? (
                <p className="text-muted">Koi payment nahi.</p>
              ) : (
                d!.payments.map((p) => (
                  <div key={p.id} className="flex justify-between gap-2 py-1 border-b border-gray-50">
                    <span>
                      ₹{p.amount_inr} • {p.plan === 'monthly' ? 'Mahina' : 'Saal'} • UTR <span className="font-mono">{p.utr}</span>
                    </span>
                    <span className={p.status === 'approved' ? 'text-emerald-700 font-bold' : p.status === 'rejected' ? 'text-rose-600 font-bold' : 'text-amber-700 font-bold'}>
                      {p.status} • {date(p.created_at)}
                    </span>
                  </div>
                ))
              )}
            </div>
            <p className="text-[10px] text-muted">Grahakon ke naam, phone number aur har grahak ka balance yahan nahi dikhte — woh dukaan ka private data hai (DPDP Act).</p>
          </>
        )}
      </div>
    </div>
  );
};

const Modal: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => (
  <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
    <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl p-5 space-y-3 max-h-[92vh] overflow-y-auto">
      <div className="flex items-center justify-between">
        <h3 className="font-extrabold text-sm text-brand-900">{title}</h3>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
          <X className="w-4 h-4" />
        </button>
      </div>
      {children}
    </div>
  </div>
);

const VendorModal: React.FC<{ shop: PublicShop | null; onClose: () => void; onSaved: (msg: string) => void }> = ({ shop, onClose, onSaved }) => {
  const [name, setName] = useState(shop?.name ?? '');
  const [owner, setOwner] = useState(shop?.owner ?? '');
  const [email, setEmail] = useState(shop?.email ?? '');
  const [phone, setPhone] = useState(shop?.phone ?? '');
  const [upi, setUpi] = useState(shop?.upi_id ?? '');
  const plan = shop?.plan ?? 'free';
  const [status, setStatus] = useState<PublicShop['status']>(shop?.status ?? 'active');
  const [notes, setNotes] = useState(shop?.admin_notes ?? '');
  const [kind, setKind] = useState<'shop' | 'personal'>(shop?.kind === 'personal' ? 'personal' : 'shop');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (shop) {
        await adminApi.updateShop(shop.id, { name, owner, email, phone, upi_id: upi, status, admin_notes: notes, kind });
        onSaved('Vendor update ho gaya');
      } else {
        await adminApi.createShop({ name, owner, email, phone, plan, password, kind });
        onSaved('Naya vendor ban gaya');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save nahi hua');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={shop ? `Edit: ${shop.name}` : 'Naya vendor'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-2.5 text-xs">
        <label className="block font-bold">Dukaan ka naam<input required value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></label>
        <label className="block font-bold">Owner<input value={owner} onChange={(e) => setOwner(e.target.value)} className={inputCls} /></label>
        <label className="block font-bold">Login email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} /></label>
        {!shop && (
          <label className="block font-bold">
            Password (8+)
            <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
          </label>
        )}
        <label className="block font-bold">Dukaan phone<input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} /></label>
        {shop && <label className="block font-bold">UPI ID<input value={upi} onChange={(e) => setUpi(e.target.value)} className={inputCls} /></label>}
        <div className="grid grid-cols-2 gap-2">
          <label className="block font-bold">
            Account type
            <select value={kind} onChange={(e) => setKind(e.target.value as 'shop' | 'personal')} className={`${inputCls} bg-white`}>
              <option value="shop">Dukaan (shop + personal)</option>
              <option value="personal">Sirf Personal</option>
            </select>
          </label>
          {shop && (
            <label className="block font-bold">
              Status
              <select value={status} onChange={(e) => setStatus(e.target.value as PublicShop['status'])} className={`${inputCls} bg-white`}>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </label>
          )}
        </div>
        {shop && (
          <label className="block font-bold">
            Admin notes (vendor ko nahi dikhte)
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={inputCls} />
          </label>
        )}
        {error && <p className="font-bold text-rose-600">{error}</p>}
        <button type="submit" disabled={busy} className="w-full py-2.5 rounded-xl bg-brand-900 text-white font-bold disabled:opacity-50">
          {busy ? 'Save ho raha hai...' : 'Save'}
        </button>
      </form>
    </Modal>
  );
};

const ResetPasswordModal: React.FC<{ shop: PublicShop; onClose: () => void; onDone: () => void }> = ({ shop, onClose, onDone }) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.resetPassword(shop.id, password);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
  };
  return (
    <Modal title={`Password reset: ${shop.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-2.5 text-xs">
        <p className="text-muted">Naya password vendor ko khud batayein (WhatsApp/call). Purana password kaam nahi karega.</p>
        <input type="text" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Naya password (8+)" className={inputCls} />
        {error && <p className="font-bold text-rose-600">{error}</p>}
        <button type="submit" className="w-full py-2.5 rounded-xl bg-brand-900 text-white font-bold">Password set karein</button>
      </form>
    </Modal>
  );
};
