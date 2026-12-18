/**
 * Campaigns, CRM style:
 *  1. Pick a type (offer / shop news / udhaar reminder), start from a template or write your own.
 *  2. Use variables ({naam}, {baaki}, {pay_link}...) — each customer gets their own values.
 *  3. Pick who gets it (filters, search, select all). Import contacts from the phone or a VCF/CSV file.
 *  4. Send: one tap per customer through WhatsApp (free, works everywhere), or — when the shop has set up
 *     the WhatsApp Business API on the server — to everyone in one click with an approved template.
 * Offers go only to customers who said yes to offers, and always carry a STOP line.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Megaphone, Plus, Send, Share2, Trash2, CheckCircle2, Users, Contact, X, Copy, Zap, FileText, Search, ArrowLeft, Eye, Pencil, Download } from 'lucide-react';
import type { Campaign, Customer, ShopProfile } from '../../types';
import type { CampaignInput } from '../../hooks/useLedger';
import { createWhatsAppShareUrl, createWhatsAppUrl, payUrl } from '../../lib/reminders';
import {
  blockedReason,
  CampaignKind,
  CampaignStatus,
  campaignReportCsv,
  campaignStatus,
  customerVars,
  ImportedContact,
  messageFor,
  parseContactsCsv,
  parseVcf,
  TEMPLATE_PRESETS,
  toMetaTemplate,
  VARIABLES,
  renderTemplate,
} from '../../lib/campaign';
import { WhatsAppBubble } from '../common/WhatsAppText';
import { downloadBlob } from '../../lib/pdf';
import { useL } from '../../lib/i18n';

interface Props {
  profile: ShopProfile;
  customers: Customer[];
  customerBalances: Map<string, { balance: number; lastTxDate?: string }>;
  campaigns: Campaign[];
  onSave: (c: CampaignInput) => string | void;
  onMarkSent: (id: string, customerId: string) => void;
  onDelete: (id: string) => void;
  onImportContacts: (list: ImportedContact[], marketing: boolean) => number;
}

type Draft = { id?: string; title: string; message: string; kind: CampaignKind; recipients: string[]; template?: boolean };
type Filter = 'all' | 'due' | 'optin' | 'qr';

const KIND_STYLE: Record<CampaignKind, string> = {
  offer: 'bg-amber-100 text-amber-800',
  info: 'bg-sky-100 text-sky-800',
  due: 'bg-rose-100 text-rose-700',
};

const STATUS_STYLE: Record<CampaignStatus, string> = {
  draft: 'bg-gray-100 text-gray-700',
  running: 'bg-amber-100 text-amber-800',
  done: 'bg-emerald-100 text-emerald-800',
  empty: 'bg-rose-50 text-rose-700',
};

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

type TemplateRow = { id: string; title: string; message: string; kind: CampaignKind };

export const CampaignPanel: React.FC<Props> = ({ profile, customers, customerBalances, campaigns, onSave, onMarkSent, onDelete, onImportContacts }) => {
  const L = useL();
  const [list, setList] = useState<'campaigns' | 'templates'>('campaigns');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [viewing, setViewing] = useState<TemplateRow | null>(null);
  const [apiOn, setApiOn] = useState(false);

  useEffect(() => {
    fetch('/api/whatsapp/status', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((j) => setApiOn(Boolean(j.enabled)))
      .catch(() => setApiOn(false));
  }, []);

  const kindLabel: Record<CampaignKind, string> = {
    offer: L('Offer / promotion', 'Offer / promotion', 'ऑफ़र / प्रमोशन'),
    info: L('Dukaan ki khabar', 'Shop news', 'दुकान की ख़बर'),
    due: L('Udhaar reminder', 'Payment reminder', 'उधार रिमाइंडर'),
  };
  const statusLabel: Record<CampaignStatus, string> = {
    draft: L('Shuru nahi', 'Not started', 'शुरू नहीं'),
    running: L('Chal raha', 'In progress', 'चल रहा'),
    done: L('Pura', 'Done', 'पूरा'),
    empty: L('Koi grahak nahi', 'No customers', 'कोई ग्राहक नहीं'),
  };
  const bal = (id: string) => customerBalances.get(id)?.balance ?? 0;
  const ctxFor = (c: Customer) => ({
    shopName: profile.name,
    owner: profile.owner,
    balancePaise: bal(c.id),
    payLink: profile.upi_id && bal(c.id) > 0 ? payUrl(window.location.origin, profile.upi_id, profile.name, bal(c.id)) : '',
  });
  const sampleCtx = { shopName: profile.name || 'Dukaan', owner: profile.owner, balancePaise: 125000, payLink: 'https://…/p/…' };

  const realCampaigns = campaigns.filter((c) => !c.is_template);
  const myTemplates = campaigns.filter((c) => c.is_template);
  const active = realCampaigns.find((c) => c.id === activeId) ?? null;
  const templates: TemplateRow[] = [
    ...myTemplates.map((t) => ({ id: t.id, title: t.title, message: t.message, kind: (t.kind ?? 'offer') as CampaignKind })),
    ...TEMPLATE_PRESETS.map((t) => ({ ...t, id: '' })),
  ];

  const stats = (c: Campaign) => {
    const kind = c.kind ?? 'offer';
    const base = c.recipients ? customers.filter((x) => c.recipients!.includes(x.id)) : customers;
    const audience = base.filter((x) => !blockedReason(x, kind, bal(x.id)));
    const sent = audience.filter((x) => c.sent_to.includes(x.id)).length;
    return { total: audience.length, sent, status: campaignStatus(sent, audience.length) };
  };
  const totalSent = realCampaigns.reduce((n, c) => n + stats(c).sent, 0);
  const optedIn = customers.filter((c) => c.phone && c.consent_given_at && c.marketing_opt_in).length;

  const startNew = (from?: { title: string; message: string; kind: CampaignKind }) => {
    setDraft({ title: from?.title ?? '', message: from?.message ?? '', kind: from?.kind ?? 'offer', recipients: [] });
    setActiveId(null);
    setViewing(null);
  };
  const duplicate = (c: Campaign) => {
    const id = onSave({ title: `${c.title} (copy)`, message: c.message, kind: c.kind ?? 'offer', recipients: c.recipients });
    if (id) setActiveId(id);
  };
  const cloneTemplate = (t: TemplateRow) => {
    onSave({ title: `${t.title} (copy)`, message: t.message, kind: t.kind, is_template: true });
    setList('templates');
  };
  const removeCampaign = (c: Campaign) => {
    if (!confirm(L('Campaign delete karein?', 'Delete this campaign?', 'कैंपेन हटाएँ?'))) return;
    onDelete(c.id);
    if (activeId === c.id) setActiveId(null);
  };

  const back = (
    <button
      onClick={() => {
        setDraft(null);
        setActiveId(null);
      }}
      className="inline-flex items-center gap-1 text-xs font-bold text-brand-900 mb-3"
    >
      <ArrowLeft className="w-4 h-4" /> {L('Sab campaign', 'All campaigns', 'सब कैंपेन')}
    </button>
  );

  if (draft) {
    return (
      <div className="ds-card p-4 sm:p-5">
        {back}
        <Editor
          draft={draft}
          setDraft={setDraft}
          customers={customers}
          bal={bal}
          ctxFor={ctxFor}
          kindLabel={kindLabel}
          onCancel={() => setDraft(null)}
          onSave={(asTemplate) => {
            // Saving an edited template as a campaign makes a new campaign and keeps the template.
            const keepId = draft.id && (asTemplate ? draft.template : !draft.template) ? draft.id : undefined;
            const id = onSave({ id: keepId, title: draft.title, message: draft.message, kind: draft.kind, is_template: asTemplate, recipients: asTemplate ? undefined : draft.recipients });
            setDraft(null);
            if (asTemplate) setList('templates');
            else {
              setList('campaigns');
              if (id) setActiveId(id);
            }
          }}
        />
      </div>
    );
  }

  if (active) {
    return (
      <div className="ds-card p-4 sm:p-5">
        {back}
        <Sender
          campaign={active}
          customers={customers}
          bal={bal}
          ctxFor={ctxFor}
          apiOn={apiOn}
          kindLabel={kindLabel}
          statusLabel={statusLabel}
          onEdit={() => setDraft({ id: active.id, title: active.title, message: active.message, kind: active.kind ?? 'offer', recipients: active.recipients ?? [] })}
          onDuplicate={() => duplicate(active)}
          onDelete={() => removeCampaign(active)}
          onMarkSent={(cid) => onMarkSent(active.id, cid)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-extrabold text-ink flex items-center gap-1.5">
          <Megaphone className="w-5 h-5 text-brand" /> {L('Campaign', 'Campaigns', 'कैंपेन')}
        </h3>
        <div className="flex gap-2">
          <button onClick={() => setImportOpen(true)} className="px-3 py-2 rounded-xl border border-line-strong bg-white text-brand-900 text-xs font-bold flex items-center gap-1">
            <Contact className="w-4 h-4" /> {L('Contacts laayein', 'Import contacts', 'कॉन्टैक्ट लाएँ')}
          </button>
          <button onClick={() => startNew()} className="px-3 py-2 rounded-xl bg-brand-900 text-white text-xs font-bold flex items-center gap-1">
            <Plus className="w-4 h-4" /> {L('Naya campaign', 'New campaign', 'नया कैंपेन')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          [L('Campaign', 'Campaigns', 'कैंपेन'), realCampaigns.length],
          [L('Message bheje', 'Messages sent', 'मैसेज भेजे'), totalSent],
          [L('Offers ke liye haan', 'Opted in to offers', 'ऑफ़र के लिए हाँ'), optedIn],
          [L('Template', 'Templates', 'टेम्पलेट'), templates.length],
        ].map(([label, n]) => (
          <div key={label as string} className="ds-card p-3">
            <p className="text-[11px] text-muted font-bold">{label}</p>
            <p className="text-xl font-black text-brand-900">{n}</p>
          </div>
        ))}
      </div>

      <div className="inline-flex p-1 rounded-xl bg-canvas border border-line text-xs font-bold">
        {([
          ['campaigns', `${L('Campaign', 'Campaigns', 'कैंपेन')} (${realCampaigns.length})`],
          ['templates', `${L('Template', 'Templates', 'टेम्पलेट')} (${templates.length})`],
        ] as const).map(([k, label]) => (
          <button key={k} onClick={() => setList(k)} className={`px-4 py-1.5 rounded-lg ${list === k ? 'bg-white text-brand-900 shadow-xs' : 'text-muted'}`}>
            {label}
          </button>
        ))}
      </div>

      {list === 'campaigns' ? (
        realCampaigns.length === 0 ? (
          <div className="ds-card text-center py-10 px-4 space-y-3">
            <Megaphone className="w-10 h-10 text-emerald-200 mx-auto" />
            <p className="text-sm font-bold text-ink">{L('Grahakon ko ek saath message bhejein', 'Message many customers at once', 'ग्राहकों को एक साथ मैसेज भेजें')}</p>
            <p className="text-xs text-muted max-w-sm mx-auto">
              {L('Template chunein ya khud likhein. {naam} aur {baaki} jaise variable har grahak ke liye apne aap bharte hain.', 'Pick a template or write your own. Variables like {naam} and {baaki} fill in for each customer.', 'टेम्पलेट चुनें या ख़ुद लिखें। {naam} और {baaki} हर ग्राहक के लिए अपने आप भरते हैं।')}
            </p>
            <div className="flex justify-center gap-2">
              <button onClick={() => startNew()} className="px-4 py-2.5 rounded-xl bg-brand-900 text-white text-xs font-bold">
                + {L('Naya campaign', 'New campaign', 'नया कैंपेन')}
              </button>
              <button onClick={() => setList('templates')} className="px-4 py-2.5 rounded-xl border border-line-strong text-brand-900 text-xs font-bold">
                {L('Template dekhein', 'See templates', 'टेम्पलेट देखें')}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Phone: cards */}
            <ul className="space-y-2 md:hidden">
              {realCampaigns.map((c) => {
                const s = stats(c);
                return (
                  <li key={c.id} className="ds-card p-3">
                    <button onClick={() => setActiveId(c.id)} className="w-full text-left">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-extrabold text-ink truncate">{c.title}</span>
                        <span className={`text-[10px] font-black px-1.5 py-0.5 rounded shrink-0 ${STATUS_STYLE[s.status]}`}>{statusLabel[s.status]}</span>
                      </div>
                      <div className="flex items-center gap-2 mt-1 text-[11px] text-muted">
                        <span className={`font-black px-1.5 py-0.5 rounded ${KIND_STYLE[c.kind ?? 'offer']}`}>{kindLabel[c.kind ?? 'offer']}</span>
                        <span>{shortDate(c.created_at)}</span>
                        <span className="ml-auto font-bold text-brand-900">{s.sent}/{s.total} {L('bheje', 'sent', 'भेजे')}</span>
                      </div>
                      <Progress sent={s.sent} total={s.total} />
                    </button>
                  </li>
                );
              })}
            </ul>
            {/* Desktop: table */}
            <div className="ds-card overflow-hidden hidden md:block">
              <table className="w-full text-xs">
                <thead className="bg-canvas text-muted text-left">
                  <tr>
                    <th className="px-4 py-2.5 font-bold">{L('Naam', 'Name', 'नाम')}</th>
                    <th className="px-3 py-2.5 font-bold">{L('Halat', 'Status', 'हालत')}</th>
                    <th className="px-3 py-2.5 font-bold text-right">{L('Grahak', 'Customers', 'ग्राहक')}</th>
                    <th className="px-3 py-2.5 font-bold text-right">{L('Bheje', 'Sent', 'भेजे')}</th>
                    <th className="px-3 py-2.5 font-bold w-32">{L('Progress', 'Progress', 'प्रगति')}</th>
                    <th className="px-3 py-2.5 font-bold">{L('Bana', 'Created', 'बना')}</th>
                    <th className="px-4 py-2.5 font-bold text-right">{L('Kaam', 'Actions', 'काम')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {realCampaigns.map((c) => {
                    const s = stats(c);
                    return (
                      <tr key={c.id} className="hover:bg-emerald-50/30">
                        <td className="px-4 py-2.5">
                          <button onClick={() => setActiveId(c.id)} className="font-extrabold text-ink hover:text-brand text-left">{c.title}</button>
                          <span className={`ml-2 text-[10px] font-black px-1.5 py-0.5 rounded ${KIND_STYLE[c.kind ?? 'offer']}`}>{kindLabel[c.kind ?? 'offer']}</span>
                        </td>
                        <td className="px-3 py-2.5">
                          <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${STATUS_STYLE[s.status]}`}>{statusLabel[s.status]}</span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold">{s.total}</td>
                        <td className="px-3 py-2.5 text-right font-bold text-brand-900">{s.sent}</td>
                        <td className="px-3 py-2.5"><Progress sent={s.sent} total={s.total} className="" /></td>
                        <td className="px-3 py-2.5 text-muted">{shortDate(c.created_at)}</td>
                        <td className="px-4 py-2.5">
                          <div className="flex justify-end gap-1">
                            <IconBtn label={L('Kholein', 'Open', 'खोलें')} onClick={() => setActiveId(c.id)}><Eye className="w-4 h-4" /></IconBtn>
                            <IconBtn label={L('Copy banayein', 'Duplicate', 'कॉपी बनाएँ')} onClick={() => duplicate(c)}><Copy className="w-4 h-4" /></IconBtn>
                            <IconBtn label={L('Hatayein', 'Delete', 'हटाएँ')} danger onClick={() => removeCampaign(c)}><Trash2 className="w-4 h-4" /></IconBtn>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )
      ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {templates.map((t, i) => (
            <li key={t.id || `p${i}`} className="ds-card p-4 flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-extrabold text-ink flex items-center gap-1.5 min-w-0">
                  <FileText className="w-4 h-4 text-gray-400 shrink-0" /> <span className="truncate">{t.title}</span>
                </span>
                <span className={`text-[10px] font-black px-1.5 py-0.5 rounded shrink-0 ${t.id ? 'bg-indigo-50 text-indigo-700' : 'bg-emerald-50 text-emerald-700'}`}>
                  {t.id ? L('Mera', 'Mine', 'मेरा') : L('Taiyar', 'Ready', 'तैयार')}
                </span>
              </div>
              <span className={`self-start text-[10px] font-black px-1.5 py-0.5 rounded ${KIND_STYLE[t.kind]}`}>{kindLabel[t.kind]}</span>
              <p className="text-[11px] text-gray-500 line-clamp-3 whitespace-pre-line flex-1">{t.message.replace(/\n{2,}/g, '\n')}</p>
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <button onClick={() => startNew(t)} className="px-3 py-1.5 rounded-lg bg-brand-900 text-white text-[11px] font-bold">
                  {L('Isse bhejein', 'Use', 'इससे भेजें')}
                </button>
                <IconBtn label={L('Dekhein', 'View', 'देखें')} onClick={() => setViewing(t)}><Eye className="w-4 h-4" /></IconBtn>
                <IconBtn label={L('Copy banayein', 'Clone', 'कॉपी बनाएँ')} onClick={() => cloneTemplate(t)}><Copy className="w-4 h-4" /></IconBtn>
                {t.id && (
                  <>
                    <IconBtn label={L('Badlein', 'Edit', 'बदलें')} onClick={() => setDraft({ id: t.id, title: t.title, message: t.message, kind: t.kind, recipients: [], template: true })}><Pencil className="w-4 h-4" /></IconBtn>
                    <IconBtn label={L('Hatayein', 'Delete', 'हटाएँ')} danger onClick={() => confirm(L('Template hatayein?', 'Delete template?', 'टेम्पलेट हटाएँ?')) && onDelete(t.id)}><Trash2 className="w-4 h-4" /></IconBtn>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {viewing && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3" onClick={() => setViewing(null)}>
          <div className="bg-white w-full max-w-md rounded-3xl p-5 space-y-3 max-h-[90vh] overflow-y-auto text-xs" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-brand-900">{viewing.title}</h3>
              <button onClick={() => setViewing(null)} aria-label={L('Band karein', 'Close', 'बंद करें')} className="text-gray-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-muted">{L('Grahak ko aisa dikhega', 'What the customer gets', 'ग्राहक को ऐसा दिखेगा')}:</p>
            <WhatsAppBubble text={messageFor(viewing.message, viewing.kind, { name: L('Ramesh ji', 'Ramesh', 'रमेश जी') }, sampleCtx)} />
            <button onClick={() => startNew(viewing)} className="w-full py-2.5 rounded-xl bg-brand-900 text-white font-bold">
              {L('Isse campaign banayein', 'Use this template', 'इससे कैंपेन बनाएँ')}
            </button>
          </div>
        </div>
      )}

      {importOpen && (
        <ImportContacts
          existingPhones={new Set(customers.map((c) => c.phone).filter(Boolean))}
          onClose={() => setImportOpen(false)}
          onImport={(l, m) => {
            const n = onImportContacts(l, m);
            setImportOpen(false);
            alert(L(`${n} grahak jud gaye`, `${n} customers added`, `${n} ग्राहक जुड़ गए`));
          }}
        />
      )}
    </div>
  );
};

const Progress: React.FC<{ sent: number; total: number; className?: string }> = ({ sent, total, className = 'mt-2' }) => (
  <div className={`h-1.5 rounded-full bg-gray-100 overflow-hidden ${className}`} role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={sent}>
    <div className="h-full bg-brand rounded-full" style={{ width: `${total ? Math.round((sent / total) * 100) : 0}%` }} />
  </div>
);

const IconBtn: React.FC<{ label: string; onClick: () => void; danger?: boolean; children: React.ReactNode }> = ({ label, onClick, danger, children }) => (
  <button onClick={onClick} title={label} aria-label={label} className={`p-1.5 rounded-lg ${danger ? 'text-rose-600 hover:bg-rose-50' : 'text-brand-900 hover:bg-canvas'}`}>
    {children}
  </button>
);

/* ------------------------------- editor ------------------------------- */

const Editor: React.FC<{
  draft: Draft;
  setDraft: (d: Draft) => void;
  customers: Customer[];
  bal: (id: string) => number;
  ctxFor: (c: Customer) => Parameters<typeof customerVars>[1];
  kindLabel: Record<CampaignKind, string>;
  onCancel: () => void;
  onSave: (asTemplate: boolean) => void;
}> = ({ draft, setDraft, customers, bal, ctxFor, kindLabel, onCancel, onSave }) => {
  const L = useL();
  const box = useRef<HTMLTextAreaElement>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');

  const insertVar = (key: string) => {
    const el = box.current;
    const token = `{${key}}`;
    if (!el) return setDraft({ ...draft, message: draft.message + token });
    const start = el.selectionStart ?? draft.message.length;
    const end = el.selectionEnd ?? start;
    const message = draft.message.slice(0, start) + token + draft.message.slice(end);
    setDraft({ ...draft, message });
    requestAnimationFrame(() => {
      el.focus();
      el.selectionStart = el.selectionEnd = start + token.length;
    });
  };

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return customers
      .filter((c) => (filter === 'due' ? bal(c.id) > 0 : filter === 'optin' ? c.marketing_opt_in : filter === 'qr' ? c.source === 'qr' : true))
      .filter((c) => !s || c.name.toLowerCase().includes(s) || c.phone.includes(s))
      .map((c) => ({ c, blocked: blockedReason(c, draft.kind, bal(c.id)) }))
      .sort((a, b) => Number(!!a.blocked) - Number(!!b.blocked) || a.c.name.localeCompare(b.c.name));
  }, [customers, filter, q, draft.kind, bal]);
  const allowed = rows.filter((r) => !r.blocked).map((r) => r.c.id);
  const selected = new Set(draft.recipients);
  const allPicked = allowed.length > 0 && allowed.every((id) => selected.has(id));
  const toggle = (id: string) => setDraft({ ...draft, recipients: selected.has(id) ? draft.recipients.filter((x) => x !== id) : [...draft.recipients, id] });
  const sample = customers.find((c) => selected.has(c.id)) ?? ({ name: L('Ramesh ji', 'Ramesh', 'रमेश जी'), id: '' } as Customer);
  const preview = draft.message.trim() ? messageFor(draft.message, draft.kind, sample, sample.id ? ctxFor(sample) : { shopName: L('Dukaan', 'Shop', 'दुकान'), owner: '', balancePaise: 125000, payLink: 'https://…/p/…' }) : '';

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!draft.title.trim() || !draft.message.trim()) return alert(L('Naam aur message likhein', 'Add a name and a message', 'नाम और मैसेज लिखें'));
        onSave(false);
      }}
      className="space-y-4 text-xs"
    >
      <div>
        <p className="font-bold text-ink mb-1.5">1. {L('Kis tarah ka message?', 'Message type', 'किस तरह का मैसेज?')}</p>
        <div className="flex flex-wrap gap-1.5">
          {(['offer', 'info', 'due'] as CampaignKind[]).map((k) => (
            <button
              type="button"
              key={k}
              onClick={() => setDraft({ ...draft, kind: k, recipients: [] })}
              className={`px-3 py-1.5 rounded-xl font-bold border ${draft.kind === k ? 'bg-brand-900 text-white border-brand-900' : 'bg-white border-line-strong text-brand-900'}`}
            >
              {kindLabel[k]}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-muted mt-1">
          {draft.kind === 'offer'
            ? L('Sirf un grahakon ko jinhone offers ke liye haan kahi. Neeche STOP line apne aap judti hai.', 'Only customers who agreed to offers. A STOP line is added automatically.', 'सिर्फ़ उन ग्राहकों को जिन्होंने ऑफ़र के लिए हाँ कही।')
            : draft.kind === 'due'
              ? L('Sirf jinka udhaar baaki hai. {baaki} aur {pay_link} har grahak ka apna.', 'Only customers with money due. {baaki} and {pay_link} are per customer.', 'सिर्फ़ जिनका उधार बाकी है।')
              : L('Dukaan ki zaroori khabar (band, naya samay, delivery) — number wale sab grahak.', 'Shop news (closed, new timings, delivery) — all customers with a saved number.', 'दुकान की ज़रूरी ख़बर — नंबर वाले सब ग्राहक।')}
        </p>
      </div>

      <div className="space-y-2">
        <p className="font-bold text-ink">2. {L('Message (template se ya khud likhein)', 'Message (from a template or your own)', 'मैसेज (टेम्पलेट से या ख़ुद लिखें)')}</p>
        <div className="flex flex-wrap gap-1.5">
          {TEMPLATE_PRESETS.filter((t) => t.kind === draft.kind).map((t) => (
            <button type="button" key={t.title} onClick={() => setDraft({ ...draft, title: draft.title || t.title, message: t.message })} className="px-2.5 py-1 rounded-full bg-canvas border border-line-strong font-bold">
              {t.title}
            </button>
          ))}
          <button type="button" onClick={() => setDraft({ ...draft, message: '' })} className="px-2.5 py-1 rounded-full bg-white border border-gray-200 font-bold text-gray-600">
            ✍️ {L('Khud likhein', 'Write my own', 'ख़ुद लिखें')}
          </button>
        </div>
        <input
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          placeholder={L('Campaign ka naam (sirf aapke liye)', 'Campaign name (only you see it)', 'कैंपेन का नाम (सिर्फ़ आपके लिए)')}
          className="w-full p-2.5 rounded-xl border border-line-strong"
        />
        <textarea
          ref={box}
          value={draft.message}
          onChange={(e) => setDraft({ ...draft, message: e.target.value })}
          rows={6}
          placeholder={L('Message likhein. *bold* ke liye star lagayein.', 'Type the message. Use *stars* for bold.', 'मैसेज लिखें।')}
          className="w-full p-2.5 rounded-xl border border-line-strong font-devanagari"
        />
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-muted">{L('Variable daalein:', 'Insert variable:', 'वेरिएबल डालें:')}</span>
          {VARIABLES.map((v) => (
            <button type="button" key={v.key} onClick={() => insertVar(v.key)} title={v.label} className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100 font-mono text-[11px] font-bold">
              {`{${v.key}}`}
            </button>
          ))}
        </div>
        {preview && (
          <div>
            <p className="text-[11px] text-muted mb-1">{L('Aisa dikhega', 'Preview for', 'ऐसा दिखेगा')}: <b>{sample.name}</b></p>
            <WhatsAppBubble text={preview} />
          </div>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="font-bold text-ink">
            3. {L('Kisko bhejna hai?', 'Who gets it?', 'किसे भेजना है?')} <span className="text-brand">({draft.recipients.length} {L('chune', 'selected', 'चुने')})</span>
          </p>
          <button
            type="button"
            onClick={() => setDraft({ ...draft, recipients: allPicked ? draft.recipients.filter((id) => !allowed.includes(id)) : [...new Set([...draft.recipients, ...allowed])] })}
            className="px-2.5 py-1 rounded-lg bg-brand-50 text-brand-900 font-black"
          >
            {allPicked ? L('Sab hatao', 'Unselect all', 'सब हटाएँ') : L(`Sab chuno (${allowed.length})`, `Select all (${allowed.length})`, `सब चुनें (${allowed.length})`)}
          </button>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Naam ya number', 'Name or number', 'नाम या नंबर')} className="w-full pl-8 pr-2 py-2 rounded-xl border border-line-strong" />
          </div>
          <div className="flex gap-1 overflow-x-auto no-scrollbar">
            {([
              ['all', L('Sab', 'All', 'सभी')],
              ['due', L('Udhaar wale', 'With dues', 'उधार वाले')],
              ['optin', L('Offers haan', 'Opted in', 'ऑफ़र हाँ')],
              ['qr', L('QR se jude', 'Joined by QR', 'QR से जुड़े')],
            ] as const).map(([k, label]) => (
              <button type="button" key={k} onClick={() => setFilter(k)} className={`px-2.5 py-1.5 rounded-lg font-bold whitespace-nowrap ${filter === k ? 'bg-brand-900 text-white' : 'bg-gray-100 text-gray-700'}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <ul className="max-h-64 overflow-y-auto rounded-xl border border-line divide-y divide-line">
          {rows.length === 0 && <li className="p-3 text-gray-400 italic">{L('Koi grahak nahi', 'No customers', 'कोई ग्राहक नहीं')}</li>}
          {rows.map(({ c, blocked }) => (
            <li key={c.id}>
              <label className={`flex items-center gap-2.5 px-3 py-2 ${blocked ? 'opacity-50' : 'cursor-pointer hover:bg-emerald-50/40'}`}>
                <input type="checkbox" disabled={!!blocked} checked={selected.has(c.id)} onChange={() => toggle(c.id)} className="accent-brand w-4 h-4" />
                <span className="flex-1 min-w-0">
                  <span className="font-bold text-ink">{c.name}</span>
                  <span className="text-gray-400"> {c.phone ? `• ${c.phone}` : ''}</span>
                </span>
                {blocked ? <span className="text-[10px] text-gray-500 shrink-0">{blocked}</span> : bal(c.id) > 0 ? <span className="text-[10px] font-bold text-rose-600 shrink-0">{renderTemplate('{baaki}', customerVars(c, ctxFor(c)))}</span> : null}
              </label>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap gap-2 pt-1">
        <button type="submit" className="px-4 py-2.5 rounded-xl bg-brand-900 text-white font-bold">{L('Campaign save karein', 'Save campaign', 'कैंपेन सेव करें')}</button>
        <button
          type="button"
          onClick={() => (draft.title.trim() && draft.message.trim() ? onSave(true) : alert(L('Naam aur message likhein', 'Add a name and a message', 'नाम और मैसेज लिखें')))}
          className="px-4 py-2.5 rounded-xl border border-emerald-300 text-brand-900 font-bold"
        >
          {L('Template ki tarah save', 'Save as template', 'टेम्पलेट की तरह सेव')}
        </button>
        <button type="button" onClick={onCancel} className="px-4 py-2.5 rounded-xl bg-gray-100 font-bold">{L('Cancel', 'Cancel', 'रद्द करें')}</button>
      </div>
    </form>
  );
};

/* ------------------------------- sender ------------------------------- */

const Sender: React.FC<{
  campaign: Campaign;
  customers: Customer[];
  bal: (id: string) => number;
  ctxFor: (c: Customer) => Parameters<typeof customerVars>[1];
  apiOn: boolean;
  kindLabel: Record<CampaignKind, string>;
  statusLabel: Record<CampaignStatus, string>;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMarkSent: (customerId: string) => void;
}> = ({ campaign, customers, bal, ctxFor, apiOn, kindLabel, statusLabel, onEdit, onDuplicate, onDelete, onMarkSent }) => {
  const L = useL();
  const kind = campaign.kind ?? 'offer';
  const audience = useMemo(() => {
    const base = campaign.recipients ? customers.filter((c) => campaign.recipients!.includes(c.id)) : customers;
    return base.filter((c) => !blockedReason(c, kind, bal(c.id)));
  }, [campaign.recipients, customers, kind, bal]);
  const pending = audience.filter((c) => !campaign.sent_to.includes(c.id));
  const next = pending[0];
  const sentCount = audience.length - pending.length;
  const status = campaignStatus(sentCount, audience.length);
  const downloadReport = () => {
    const csv = campaignReportCsv(audience.map((c) => ({ name: c.name, phone: c.phone, sent: campaign.sent_to.includes(c.id) })));
    downloadBlob(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }), `${campaign.title.replace(/[^\w\u0900-\u097f -]+/g, '').trim() || 'campaign'}.csv`);
  };
  const textFor = (c: Customer) => messageFor(campaign.message, kind, c, ctxFor(c));
  const [apiTemplate, setApiTemplate] = useState('');
  const [apiLang, setApiLang] = useState('hi');
  const [apiBusy, setApiBusy] = useState(false);
  const [apiResult, setApiResult] = useState<string | null>(null);
  const meta = toMetaTemplate(campaign.message + (kind === 'offer' ? L('\n\nOffers band karne ke liye STOP likhein.', '\n\nReply STOP to stop offers.', '\n\nऑफ़र बंद करने के लिए STOP लिखें।') : ''));

  const sendNext = () => {
    if (!next) return;
    const url = createWhatsAppUrl(next.phone, textFor(next));
    onMarkSent(next.id);
    if (url) window.open(url, '_blank', 'noopener');
  };

  const sendApi = async () => {
    if (!pending.length) return;
    if (!confirm(L(`${pending.length} grahakon ko WhatsApp Business API se bhejein? (Meta har conversation ka paisa leta hai)`, `Send to ${pending.length} customers via the WhatsApp Business API? (Meta charges per conversation)`, `${pending.length} ग्राहकों को व्हाट्सऐप बिज़नेस API से भेजें? (Meta हर बातचीत का पैसा लेता है)`))) return;
    setApiBusy(true);
    setApiResult(null);
    try {
      const recipients = pending.map((c) => {
        const vars = customerVars(c, ctxFor(c));
        return { phone: c.phone, params: meta.order.map((k) => vars[k] ?? '-') };
      });
      const r = await fetch('/api/whatsapp/send-template', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ template: apiTemplate.trim(), language: apiLang, recipients }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || L('Send nahi hua', 'Sending failed', 'नहीं भेजा जा सका'));
      const failedPhones = new Set((j.failed as Array<{ phone: string }>).map((f) => f.phone));
      pending.filter((c) => !failedPhones.has(c.phone)).forEach((c) => onMarkSent(c.id));
      setApiResult(L(`${j.sent} bheje, ${j.failed.length} fail`, `${j.sent} sent, ${j.failed.length} failed`, `${j.sent} भेजे, ${j.failed.length} फ़ेल`) + (j.failed[0]?.error ? ` — ${j.failed[0].error}` : ''));
    } catch (e) {
      setApiResult(e instanceof Error ? e.message : L('Gadbad hui', 'Error', 'गड़बड़ हुई'));
    } finally {
      setApiBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-extrabold text-brand-900">{campaign.title}</h3>
          <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px]">
            <span className={`font-black px-1.5 py-0.5 rounded ${KIND_STYLE[kind]}`}>{kindLabel[kind]}</span>
            <span className={`font-black px-1.5 py-0.5 rounded ${STATUS_STYLE[status]}`}>{statusLabel[status]}</span>
            <span className="text-muted">{L('Bana', 'Created', 'बना')} {shortDate(campaign.created_at)}</span>
          </div>
        </div>
        <div className="flex gap-1.5 text-xs shrink-0">
          <button onClick={onEdit} className="px-3 py-1.5 rounded-xl bg-gray-100 font-bold">{L('Badlein', 'Edit', 'बदलें')}</button>
          <button onClick={onDuplicate} className="p-1.5 rounded-xl bg-gray-100 text-brand-900" title={L('Copy banayein', 'Duplicate', 'कॉपी बनाएँ')} aria-label={L('Copy banayein', 'Duplicate', 'कॉपी बनाएँ')}>
            <Copy className="w-4 h-4" />
          </button>
          <button onClick={onDelete} className="p-1.5 rounded-xl bg-rose-50 text-rose-600" aria-label={L('Delete karein', 'Delete', 'डिलीट करें')}>
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          [L('Chune', 'Selected', 'चुने'), audience.length],
          [L('Bheje', 'Sent', 'भेजे'), sentCount],
          [L('Baaki', 'Left', 'बाकी'), pending.length],
        ].map(([label, n]) => (
          <div key={label as string} className="p-2.5 rounded-2xl bg-canvas border border-line">
            <p className="text-[10px] text-muted font-bold">{label}</p>
            <p className="text-lg font-black text-brand-900">{n}</p>
          </div>
        ))}
      </div>
      {audience.length > 0 && (
        <div>
          <div className="flex justify-between text-[11px] font-bold text-muted">
            <span>{L('Progress', 'Progress', 'प्रगति')}</span>
            <span>{Math.round((sentCount / audience.length) * 100)}%</span>
          </div>
          <Progress sent={sentCount} total={audience.length} />
        </div>
      )}

      {audience.length === 0 ? (
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
          {kind === 'offer'
            ? L('Koi grahak nahi jisne offers ke liye haan kahi ho. Khata → grahak → "Offers ke message" tick karein, ya Contacts se laate waqt haan chunein.', 'Nobody has agreed to offers yet. Tick "Offers" on a customer, or choose yes when importing contacts.', 'किसी ने ऑफ़र के लिए हाँ नहीं कही।')
            : L('Is campaign ke liye koi grahak nahi. "Badlein" dabakar grahak chunein.', 'No customers for this campaign. Tap Edit to pick some.', 'इस कैंपेन के लिए कोई ग्राहक नहीं।')}
        </p>
      ) : next ? (
        <div className="p-4 rounded-2xl border-2 border-wa bg-surface-2 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-ink">
              {L('Agla', 'Next', 'अगला')}: <span className="text-brand-900">{next.name}</span> <span className="text-gray-400">({audience.length - pending.length + 1}/{audience.length})</span>
            </p>
          </div>
          <WhatsAppBubble text={textFor(next)} />
          <button onClick={sendNext} className="w-full py-3 rounded-xl bg-wa text-brand-900 font-black text-sm flex items-center justify-center gap-2">
            <Send className="w-4 h-4" /> {L(`WhatsApp kholo → ${next.name}`, `Open WhatsApp → ${next.name}`, `व्हाट्सऐप खोलें → ${next.name}`)}
          </button>
          <p className="text-[10px] text-gray-500">
            {L('Har tap par agle grahak ka WhatsApp khulega, message pehle se likha hoga — bas send dabayein aur wapas aayein.', 'Each tap opens the next customer with the message filled in — tap send there and come back.', 'हर टैप पर अगले ग्राहक का व्हाट्सऐप खुलेगा।')}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="p-3 rounded-xl bg-emerald-50 border border-line-strong text-emerald-800 text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" /> {L('Sabko bhej diya 👍', 'Sent to everyone 👍', 'सबको भेज दिया 👍')}
          </p>
          <div>
            <p className="text-[11px] text-muted mb-1">{L('Grahak ko kya mila', 'What customers received', 'ग्राहक को क्या मिला')}:</p>
            <WhatsAppBubble text={textFor(audience[0])} />
          </div>
        </div>
      )}

      {/* One click to everyone: only when the WhatsApp Business API is set up on the server */}
      {apiOn && (
      <div className="p-4 rounded-2xl border border-indigo-200 bg-indigo-50/50 space-y-2 text-xs">
        <p className="font-extrabold text-indigo-950 flex items-center gap-1.5">
          <Zap className="w-4 h-4" /> {L('Ek click mein sabko (WhatsApp Business API)', 'One click to everyone (WhatsApp Business API)', 'एक क्लिक में सबको')}
        </p>
          <>
            <p className="text-[11px] text-indigo-900">
              {L('Meta par approve hua template ka naam daalein. Variables is kram mein bhare jayenge:', 'Enter the name of a template approved on Meta. Variables are filled in this order:', 'मेटा पर अप्रूव टेम्पलेट का नाम डालें। क्रम:')}{' '}
              {meta.order.map((k, i) => `{{${i + 1}}}=${k}`).join(', ') || '—'}
            </p>
            <div className="flex gap-2">
              <input value={apiTemplate} onChange={(e) => setApiTemplate(e.target.value)} placeholder="template_name" className="flex-1 p-2 rounded-lg border border-indigo-200 font-mono" />
              <select value={apiLang} onChange={(e) => setApiLang(e.target.value)} className="p-2 rounded-lg border border-indigo-200 bg-white">
                <option value="hi">hi</option>
                <option value="en">en</option>
                <option value="en_US">en_US</option>
              </select>
            </div>
            <button onClick={sendApi} disabled={apiBusy || !apiTemplate.trim() || !pending.length} className="w-full py-2.5 rounded-xl bg-indigo-600 text-white font-black disabled:opacity-50">
              {apiBusy ? L('Bhej rahe hain...', 'Sending...', 'भेज रहे हैं...') : L(`${pending.length} grahakon ko abhi bhejein`, `Send to ${pending.length} customers now`, `${pending.length} ग्राहकों को अभी भेजें`)}
            </button>
            {apiResult && <p className="font-bold text-indigo-900">{apiResult}</p>}
          </>
        <details className="text-[11px] text-indigo-900">
          <summary className="cursor-pointer font-bold">{L('Meta par approve karane wala text', 'Text to submit to Meta', 'मेटा पर भेजने वाला टेक्स्ट')}</summary>
          <pre className="whitespace-pre-wrap bg-white border border-indigo-100 rounded-lg p-2 mt-1 font-devanagari">{meta.body}</pre>
          <button onClick={() => navigator.clipboard?.writeText(meta.body)} className="mt-1 inline-flex items-center gap-1 font-bold">
            <Copy className="w-3 h-3" /> {L('Copy', 'Copy', 'कॉपी')}
          </button>
        </details>
      </div>
      )}

      <button
        onClick={() => window.open(createWhatsAppShareUrl(renderTemplate(campaign.message, { naam: '', dukaan: '' }).replace(/\{[a-z_]+\}/gi, '').replace(/ ,/g, ',')), '_blank', 'noopener')}
        className="w-full py-2.5 rounded-xl bg-gray-50 border border-line-strong text-brand-900 text-xs font-bold flex items-center justify-center gap-1.5"
      >
        <Share2 className="w-4 h-4" /> {L('WhatsApp Status / Broadcast list par share', 'Share to WhatsApp Status / Broadcast list', 'व्हाट्सऐप स्टेटस पर शेयर')}
      </button>

      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <p className="text-xs font-bold text-ink flex items-center gap-1">
            <Users className="w-3.5 h-3.5" /> {L('Grahak ki halat', 'Customer status', 'ग्राहक की हालत')}
          </p>
          {audience.length > 0 && (
            <button onClick={downloadReport} className="text-[11px] font-bold text-brand-900 flex items-center gap-1">
              <Download className="w-3.5 h-3.5" /> {L('Report (CSV)', 'Report (CSV)', 'रिपोर्ट (CSV)')}
            </button>
          )}
        </div>
        <ul className="max-h-60 overflow-y-auto rounded-xl border border-line divide-y divide-line text-xs">
          {audience.map((c) => {
            const sent = campaign.sent_to.includes(c.id);
            return (
              <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="font-bold text-ink truncate block">{c.name}</span>
                  <span className="text-[10px] text-gray-400">{c.phone}</span>
                </span>
                <span className={`text-[10px] font-black px-1.5 py-0.5 rounded shrink-0 ${sent ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600'}`}>
                  {sent ? L('Bheja', 'Sent', 'भेजा') : L('Baaki', 'Pending', 'बाकी')}
                </span>
                <button
                  onClick={() => {
                    const url = createWhatsAppUrl(c.phone, textFor(c));
                    onMarkSent(c.id);
                    if (url) window.open(url, '_blank', 'noopener');
                  }}
                  className={`px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 shrink-0 ${sent ? 'bg-emerald-50 text-emerald-700' : 'bg-wa text-brand-900'}`}
                >
                  {sent ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />} {sent ? L('Phir', 'Again', 'फिर') : L('WhatsApp', 'WhatsApp', 'व्हाट्सऐप')}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="text-[10px] text-gray-500 mt-1.5">
          {L(
            '"Bheja" ka matlab: aapne us grahak ka WhatsApp khola. Message pahuncha ya padha gaya, yeh WhatsApp sirf Business API par batata hai.',
            '"Sent" means you opened WhatsApp for that customer. Delivered / read is only reported by WhatsApp on the Business API.',
            '"भेजा" का मतलब: आपने उस ग्राहक का व्हाट्सऐप खोला। पहुँचा या पढ़ा, यह सिर्फ़ बिज़नेस API पर पता चलता है।',
          )}
        </p>
      </div>
    </div>
  );
};

/* --------------------------- contact import --------------------------- */

type ContactsApi = { select: (props: string[], opts: { multiple: boolean }) => Promise<Array<{ name?: string[]; tel?: string[] }>> };

const ImportContacts: React.FC<{
  existingPhones: Set<string>;
  onClose: () => void;
  onImport: (list: ImportedContact[], marketing: boolean) => void;
}> = ({ existingPhones, onClose, onImport }) => {
  const L = useL();
  const [found, setFound] = useState<ImportedContact[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [consent, setConsent] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const contactsApi = (navigator as unknown as { contacts?: ContactsApi }).contacts;

  const take = (list: ImportedContact[]) => {
    const fresh = list.filter((c) => !existingPhones.has(c.phone));
    setFound(fresh);
    setPicked(new Set(fresh.map((c) => c.phone)));
    setError(fresh.length ? null : list.length ? L('Yeh sab pehle se khata mein hain.', 'All of these are already in your ledger.', 'ये सब पहले से खाते में हैं।') : L('Koi mobile number nahi mila.', 'No mobile numbers found.', 'कोई मोबाइल नंबर नहीं मिला।'));
  };

  const fromPhone = async () => {
    if (!contactsApi) return;
    try {
      const res = await contactsApi.select(['name', 'tel'], { multiple: true });
      const list: ImportedContact[] = [];
      for (const r of res) {
        const name = r.name?.[0]?.trim();
        const phone = (r.tel ?? []).map((t) => t.replace(/\D/g, '').slice(-10)).find((t) => /^[6-9]\d{9}$/.test(t));
        if (name && phone) list.push({ name, phone });
      }
      take(list);
    } catch {
      setError(L('Contacts nahi khule.', 'Could not open contacts.', 'कॉन्टैक्ट नहीं खुले।'));
    }
  };

  const fromFile = async (f: File | undefined) => {
    if (!f) return;
    const text = await f.text();
    take(/BEGIN:VCARD/i.test(text) ? parseVcf(text) : parseContactsCsv(text));
  };

  const chosen = found.filter((c) => picked.has(c.phone));

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3" onClick={onClose}>
      <div className="bg-white w-full max-w-md rounded-3xl p-5 space-y-3 max-h-[90vh] overflow-y-auto text-xs" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-brand-900">{L('Contacts se grahak jodein', 'Add customers from contacts', 'कॉन्टैक्ट से ग्राहक जोड़ें')}</h3>
          <button onClick={onClose} aria-label={L('Band karein', 'Close', 'बंद करें')} className="text-gray-400">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="grid grid-cols-1 gap-2">
          {contactsApi && (
            <button onClick={fromPhone} className="py-2.5 rounded-xl bg-brand-900 text-white font-bold">
              📱 {L('Phone ke contacts chunein', 'Pick from phone contacts', 'फ़ोन के कॉन्टैक्ट चुनें')}
            </button>
          )}
          <button onClick={() => file.current?.click()} className="py-2.5 rounded-xl border border-emerald-300 text-brand-900 font-bold">
            📄 {L('VCF / CSV file chunein', 'Choose a VCF / CSV file', 'VCF / CSV फ़ाइल चुनें')}
          </button>
          <input ref={file} type="file" accept=".vcf,.csv,text/vcard,text/csv" className="hidden" onChange={(e) => fromFile(e.target.files?.[0]).finally(() => (e.target.value = ''))} />
          {!contactsApi && (
            <p className="text-[11px] text-gray-500">
              {L('Android Chrome mein seedha phone contacts khulte hain. Baaki jagah: Contacts app → Share/Export → .vcf file.', 'On Android Chrome you can pick phone contacts directly. Elsewhere: Contacts app → Share/Export → .vcf file.', 'Android Chrome में सीधे फ़ोन कॉन्टैक्ट खुलते हैं।')}
            </p>
          )}
        </div>
        {error && <p className="text-rose-600 font-bold">{error}</p>}
        {found.length > 0 && (
          <>
            <ul className="max-h-56 overflow-y-auto rounded-xl border border-line divide-y divide-line">
              {found.map((c) => (
                <li key={c.phone}>
                  <label className="flex items-center gap-2 px-3 py-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="accent-brand w-4 h-4"
                      checked={picked.has(c.phone)}
                      onChange={() => setPicked((p) => {
                        const n = new Set(p);
                        if (n.has(c.phone)) n.delete(c.phone);
                        else n.add(c.phone);
                        return n;
                      })}
                    />
                    <span className="flex-1 font-bold text-ink">{c.name}</span>
                    <span className="text-gray-400">{c.phone}</span>
                  </label>
                </li>
              ))}
            </ul>
            <label className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 accent-brand" />
              <span>{L('Inhone apna number khata aur WhatsApp message ke liye dene ki sehmati di hai.', 'These people agreed to their number being used for the ledger and WhatsApp messages.', 'इन्होंने नंबर खाते और व्हाट्सऐप मैसेज के लिए देने की सहमति दी है।')}</span>
            </label>
            <label className="flex items-start gap-2 p-2.5 rounded-xl bg-gray-50 border border-gray-200">
              <input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="mt-0.5 accent-brand" />
              <span>{L('Inhone offers ke message ke liye bhi haan kahi hai.', 'They also agreed to receive offers.', 'इन्होंने ऑफ़र के मैसेज के लिए भी हाँ कही है।')}</span>
            </label>
            <button disabled={!consent || !chosen.length} onClick={() => onImport(chosen, marketing)} className="w-full py-2.5 rounded-xl bg-wa text-brand-900 font-black disabled:opacity-40">
              {L(`${chosen.length} grahak jodein`, `Add ${chosen.length} customers`, `${chosen.length} ग्राहक जोड़ें`)}
            </button>
          </>
        )}
      </div>
    </div>
  );
};
