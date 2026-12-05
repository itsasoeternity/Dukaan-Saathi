/**
 * Promotion campaigns (offers, naya stock, tyohar). Rules:
 *  - Sent only to customers who said yes to offers (marketing_opt_in) and whose phone was saved with consent.
 *  - Every message carries an opt-out line ("STOP").
 *  - The owner opens WhatsApp for each customer and taps send. Nothing is sent automatically.
 *  - "WhatsApp Status / Broadcast" shares the offer without choosing a contact.
 */
import React, { useMemo, useState } from 'react';
import { Megaphone, Plus, Send, Share2, Trash2, CheckCircle2, Users } from 'lucide-react';
import type { Campaign, Customer, ShopProfile } from '../../types';
import { buildCampaignMessage, CAMPAIGN_PRESETS, createWhatsAppShareUrl, createWhatsAppUrl } from '../../lib/reminders';
import { WhatsAppBubble } from '../common/WhatsAppText';

interface Props {
  profile: ShopProfile;
  customers: Customer[];
  campaigns: Campaign[];
  onSave: (c: Pick<Campaign, 'title' | 'message'> & { id?: string }) => void;
  onMarkSent: (id: string, customerId: string) => void;
  onDelete: (id: string) => void;
}

export const CampaignPanel: React.FC<Props> = ({ profile, customers, campaigns, onSave, onMarkSent, onDelete }) => {
  const [editing, setEditing] = useState<{ id?: string; title: string; message: string } | null>(null);
  const [activeId, setActiveId] = useState<string | null>(campaigns[0]?.id ?? null);

  const audience = useMemo(
    () => customers.filter((c) => c.marketing_opt_in && c.phone && c.consent_given_at).sort((a, b) => a.name.localeCompare(b.name)),
    [customers],
  );
  const active = campaigns.find((c) => c.id === activeId) ?? null;
  const text = active ? buildCampaignMessage(active.message, profile.name) : '';
  const pending = active ? audience.filter((c) => !active.sent_to.includes(c.id)) : [];

  const sendTo = (c: Customer) => {
    if (!active) return;
    const url = createWhatsAppUrl(c.phone, text);
    if (!url) return;
    onMarkSent(active.id, c.id);
    window.open(url, '_blank', 'noopener');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Campaign list */}
      <div className="lg:col-span-5 bg-white p-4 rounded-3xl shadow-xs border border-emerald-100 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-[#123D31] uppercase tracking-wider flex items-center gap-1.5">
            <Megaphone className="w-4 h-4 text-[#1F7A5C]" /> Campaigns
          </h3>
          <button
            onClick={() => setEditing({ title: '', message: '' })}
            className="px-3 py-1.5 rounded-xl bg-[#0B3D2E] text-white text-xs font-bold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Naya
          </button>
        </div>
        <p className="text-[11px] text-[#5F7A6E] flex items-center gap-1">
          <Users className="w-3.5 h-3.5" /> {audience.length} grahakon ne offers ke liye haan kahi hai (Khata → grahak → "Offers ke message").
        </p>
        {campaigns.length === 0 && <p className="text-xs text-gray-400 italic py-4 text-center">Abhi koi campaign nahi. "Naya" dabayein.</p>}
        <div className="space-y-2">
          {campaigns.map((c) => (
            <div
              key={c.id}
              onClick={() => setActiveId(c.id)}
              className={`p-3 rounded-2xl border cursor-pointer ${c.id === activeId ? 'bg-[#DDF3E7] border-emerald-400' : 'bg-gray-50/60 border-gray-100 hover:bg-emerald-50/40'}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#123D31] truncate">{c.title}</span>
                <span className="text-[10px] font-bold text-[#1F7A5C] shrink-0">
                  {c.sent_to.length}/{audience.length} bheje
                </span>
              </div>
              <p className="text-[10px] text-gray-500">{new Date(c.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Editor or sender */}
      <div className="lg:col-span-7 bg-white p-5 rounded-3xl shadow-xs border border-emerald-100 space-y-4">
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!editing.title.trim() || !editing.message.trim()) return;
              onSave({ id: editing.id, title: editing.title.trim(), message: editing.message.trim() });
              setEditing(null);
            }}
            className="space-y-3 text-xs"
          >
            <div className="flex flex-wrap gap-1.5">
              <span className="text-[#5F7A6E] font-bold">Taiyaar message:</span>
              {CAMPAIGN_PRESETS.map((p) => (
                <button key={p.title} type="button" onClick={() => setEditing({ ...editing, title: p.title, message: p.message })} className="px-2.5 py-1 rounded-full bg-[#F2F8F5] border border-emerald-200 font-bold">
                  {p.title}
                </button>
              ))}
            </div>
            <input
              value={editing.title}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
              placeholder="Campaign ka naam (sirf aapke liye)"
              className="w-full p-2.5 rounded-xl border border-emerald-200"
            />
            <textarea
              value={editing.message}
              onChange={(e) => setEditing({ ...editing, message: e.target.value })}
              rows={7}
              placeholder="Offer ka message. {dukaan} likhne par dukaan ka naam aayega. *bold* ke liye star."
              className="w-full p-2.5 rounded-xl border border-emerald-200 font-devanagari"
            />
            {editing.message.trim() && <WhatsAppBubble text={buildCampaignMessage(editing.message, profile.name)} />}
            <div className="flex gap-2">
              <button type="submit" className="px-4 py-2.5 rounded-xl bg-[#0B3D2E] text-white font-bold">Save</button>
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2.5 rounded-xl bg-gray-100 font-bold">Cancel</button>
            </div>
          </form>
        ) : active ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-[#0B3D2E]">{active.title}</h3>
              <div className="flex gap-1.5 text-xs">
                <button onClick={() => setEditing({ id: active.id, title: active.title, message: active.message })} className="px-3 py-1.5 rounded-xl bg-gray-100 font-bold">
                  Badlein
                </button>
                <button
                  onClick={() => confirm('Campaign delete karein?') && (onDelete(active.id), setActiveId(null))}
                  className="p-1.5 rounded-xl bg-rose-50 text-rose-600"
                  aria-label="Campaign delete karein"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
            <WhatsAppBubble text={text} />
            <button
              onClick={() => window.open(createWhatsAppShareUrl(text), '_blank', 'noopener')}
              className="w-full py-2.5 rounded-xl bg-gray-50 border border-emerald-200 text-[#0B3D2E] text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Share2 className="w-4 h-4" /> WhatsApp Status / Broadcast list par share karein
            </button>
            <div>
              <p className="text-xs font-bold text-[#123D31] mb-2">
                Ek-ek grahak ko bhejein ({pending.length} baaki)
              </p>
              {audience.length === 0 ? (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                  Abhi kisi grahak ne offers ke liye haan nahi kahi. Khata → grahak → "Offers ke message" tick karein (grahak se poochh kar).
                </p>
              ) : (
                <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                  {audience.map((c) => {
                    const sent = active.sent_to.includes(c.id);
                    return (
                      <div key={c.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-gray-50 border border-gray-100 text-xs">
                        <span className="font-bold text-[#123D31] truncate">{c.name}</span>
                        <button
                          onClick={() => sendTo(c)}
                          className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 shrink-0 ${sent ? 'bg-emerald-50 text-emerald-700' : 'bg-[#25D366] text-[#0B3D2E]'}`}
                        >
                          {sent ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />} {sent ? 'Khola tha • phir' : 'WhatsApp'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              <p className="text-[10px] text-gray-500 mt-2">
                Har grahak ke liye WhatsApp khulta hai, "send" aap dabate hain. Jo "STOP" likhe uska "Offers ke message" tick hata dein.
              </p>
            </div>
          </>
        ) : (
          <p className="text-xs text-gray-400 italic text-center py-10">Campaign chuniye ya naya banayein.</p>
        )}
      </div>
    </div>
  );
};
