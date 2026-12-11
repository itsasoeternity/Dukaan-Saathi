/**
 * "Stock ka haal": the owner's stock at a glance, worked out from their own bills and counts.
 *  - money locked in stock, items about to run out, fast / slow / dead movers
 *  - "kab khatam hoga": days of stock left at the current selling speed, with a ready order size
 *  - expiry watch with a return-to-supplier WhatsApp message (medicines, food)
 *  - clearance offer for items that have not sold in 60 days
 */
import React, { useMemo } from 'react';
import { AlertTriangle, CalendarClock, Flame, Hourglass, IndianRupee, Megaphone, PackagePlus, PackageX, Send, Snail, Sparkles, Zap } from 'lucide-react';
import type { Product, ShopProfile } from '../../types';
import type { SaleItems } from '../../lib/stockIntel';
import { formatPaise } from '../../lib/money';
import { expiryStats, expiryTime } from '../../lib/businessKpi';
import { COVER_DAYS, expiryAtRisk, expiryDiscount, isCounted, ItemInsight, stockInsights, stockValue } from '../../lib/stockIntel';
import { createWhatsAppShareUrl } from '../../lib/reminders';
import { createWhatsAppUrl } from '../../utils/whatsapp';
import type { Translate } from '../../lib/i18n';

interface Props {
  profile: ShopProfile;
  catalog: Product[];
  bills: SaleItems[];
  showExpiry: boolean;
  inList: Set<string>;
  L: Translate;
  onOrder: (p: Product, qty: number) => void;
  onSmartReorder: (sizes: Map<string, number>, ids: string[]) => void;
  onStockIn: (ids?: string[]) => void;
  onEdit: (p: Product) => void;
}

const short = (p: Product) => p.name.split(' (')[0];

export const StockHealth: React.FC<Props> = ({ profile, catalog, bills, showExpiry, inList, L, onOrder, onSmartReorder, onStockIn, onEdit }) => {
  const insights = useMemo(() => stockInsights(catalog, bills), [catalog, bills]);
  const value = useMemo(() => stockValue(catalog), [catalog]);
  const exp = useMemo(() => expiryStats(catalog), [catalog]);
  const atRisk = useMemo(() => expiryAtRisk(catalog), [catalog]);
  const hasSales = insights.some((i) => i.movement !== 'nodata');
  const counted = value.counted;

  const runway = insights
    .filter((i) => i.product.stock_status === 'out' || i.product.stock_status === 'low' || (i.daysLeft !== null && i.daysLeft <= 10))
    .sort((a, b) => (a.daysLeft ?? (a.product.stock_status === 'out' ? -1 : 0)) - (b.daysLeft ?? (b.product.stock_status === 'out' ? -1 : 0)));
  const fast = insights.filter((i) => i.movement === 'fast').sort((a, b) => b.sold30 - a.sold30);
  const slow = insights.filter((i) => i.movement === 'slow');
  const dead = insights.filter((i) => i.movement === 'dead');
  const deadValue = dead.reduce((a, i) => a + (i.value_paise ?? 0), 0);
  const toOrder = runway.filter((i) => !inList.has(i.product.id));

  const daysChip = (i: ItemInsight) => {
    if (i.product.stock_status === 'out' || (isCounted(i.product) && i.product.qty <= 0)) return <span className="ds-chip bg-rose-100 text-rose-700">{L('Khatam', 'Out', 'ख़त्म')}</span>;
    if (i.daysLeft === null) return <span className="ds-chip bg-amber-100 text-amber-800">{L('Kam', 'Low', 'कम')}</span>;
    const tone = i.daysLeft <= 3 ? 'bg-rose-100 text-rose-700' : i.daysLeft <= 7 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-50 text-emerald-700';
    return <span className={`ds-chip ${tone}`}>{L(`${i.daysLeft} din`, `${i.daysLeft} days`, `${i.daysLeft} दिन`)}</span>;
  };

  const clearanceText = () =>
    [
      `*${profile.name}* — ${L('Special offer', 'Special offer', 'स्पेशल ऑफ़र')} 🎉`,
      '',
      ...dead.slice(0, 8).map((i) => `• ${short(i.product)}${i.product.price_paise || i.product.mrp_paise ? ` — ${formatPaise(i.product.price_paise ?? i.product.mrp_paise!)}` : ''}`),
      '',
      L('Seemit stock. Aaj hi dukaan aayein!', 'Limited stock. Visit the shop today!', 'सीमित स्टॉक। आज ही दुकान आएँ!'),
    ].join('\n');

  const expiring = [...exp.expired, ...exp.soon];
  const bySupplier = new Map<string, Product[]>();
  for (const p of expiring) bySupplier.set(p.supplier_name || '', [...(bySupplier.get(p.supplier_name || '') ?? []), p]);
  const returnText = (supplier: string, items: Product[]) =>
    [
      L(`Namaste ${supplier || 'ji'},`, `Hello ${supplier || ''},`, `नमस्ते ${supplier || 'जी'},`),
      L(`${profile.name} se. Yeh maal expire ho gaya / hone wala hai, wapas ya badalna hai:`, `This is ${profile.name}. These items have expired or are about to; we would like to return or exchange them:`, `${profile.name} से। यह माल एक्सपायर हो गया / होने वाला है, वापस या बदलना है:`),
      '',
      ...items.map((p) => `• ${p.name}${isCounted(p) ? ` — ${p.qty} ${p.unit}` : ''} (Exp ${p.expiry_date})`),
      '',
      L('Kripya bataayein kab utha sakte hain. Dhanyavaad.', 'Please let us know when you can collect them. Thank you.', 'कृपया बताएँ कब उठा सकते हैं। धन्यवाद।'),
    ].join('\n');

  const cards = [
    {
      icon: <IndianRupee className="w-4 h-4" />,
      tone: 'bg-brand-50 text-brand',
      label: L('Stock ki keemat', 'Stock value', 'स्टॉक की क़ीमत'),
      value: counted ? formatPaise(value.value_paise) : '—',
      sub: counted
        ? L(`${counted}/${value.total} item gine${value.atCost ? ' • khareed rate par' : ''}`, `${counted}/${value.total} ${(value.total) === 1 ? 'item' : 'items'} counted${value.atCost ? ' • at cost' : ''}`, `${counted}/${value.total} आइटम गिने${value.atCost ? ' • ख़रीद रेट पर' : ''}`)
        : L('Ginti daalne par dikhega', 'Shows once items are counted', 'गिनती डालने पर दिखेगा'),
    },
    {
      icon: <Hourglass className="w-4 h-4" />,
      tone: 'bg-rose-50 text-rose-600',
      label: L('Jaldi khatam hoga', 'Running out', 'जल्दी ख़त्म होगा'),
      value: runway.length,
      sub: L('khatam, kam ya 10 din se kam', 'out, low or under 10 days', 'ख़त्म, कम या 10 दिन से कम'),
    },
    {
      icon: <Flame className="w-4 h-4" />,
      tone: 'bg-amber-50 text-amber-600',
      label: L('Tez bikne wale', 'Fast movers', 'तेज़ बिकने वाले'),
      value: hasSales ? fast.length : '—',
      sub: hasSales ? (fast[0] ? L(`No. 1: ${short(fast[0].product)}`, `No. 1: ${short(fast[0].product)}`, `नंबर 1: ${short(fast[0].product)}`) : '') : L('Bill banane par dikhega', 'Shows once you make bills', 'बिल बनाने पर दिखेगा'),
    },
    showExpiry
      ? {
          icon: <CalendarClock className="w-4 h-4" />,
          tone: 'bg-red-50 text-red-600',
          label: L('Expiry khatra', 'Expiry risk', 'एक्सपायरी ख़तरा'),
          value: atRisk ? formatPaise(atRisk) : expiring.length,
          sub: L(`${exp.expired.length} expire • ${exp.soon.length} 60 din mein`, `${exp.expired.length} expired • ${exp.soon.length} within 60 days`, `${exp.expired.length} एक्सपायर • ${exp.soon.length} 60 दिन में`),
        }
      : {
          icon: <PackageX className="w-4 h-4" />,
          tone: 'bg-slate-100 text-slate-600',
          label: L('Phansa paisa', 'Dead stock', 'फँसा पैसा'),
          value: hasSales ? (deadValue ? formatPaise(deadValue) : dead.length) : '—',
          sub: hasSales ? L(`${dead.length} item 60 din se nahi bike`, `${dead.length} ${(dead.length) === 1 ? 'item' : 'items'} unsold for 60 days`, `${dead.length} आइटम 60 दिन से नहीं बिके`) : L('Bill banane par dikhega', 'Shows once you make bills', 'बिल बनाने पर दिखेगा'),
        },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {cards.map((c) => (
          <div key={c.label} className="ds-card p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-muted">{c.label}</span>
              <span className={`w-7 h-7 rounded-lg flex items-center justify-center ${c.tone}`}>{c.icon}</span>
            </div>
            <p className="font-display text-xl sm:text-2xl font-extrabold text-ink tabular-nums mt-1">{c.value}</p>
            <p className="text-[11px] text-muted leading-snug">{c.sub}</p>
          </div>
        ))}
      </div>

      {counted === 0 && (
        <div className="ds-card p-4 flex flex-col sm:flex-row sm:items-center gap-3 bg-gradient-to-r from-brand-50 to-white">
          <Sparkles className="w-6 h-6 text-brand shrink-0" />
          <div className="flex-1 text-xs">
            <p className="font-extrabold text-ink text-sm">{L('Ginti shuru karein — stock apne aap chalega', 'Start counting — stock runs itself', 'गिनती शुरू करें — स्टॉक अपने आप चलेगा')}</p>
            <p className="text-muted mt-0.5">
              {L('Maal aane par "Maal aaya" dabayein. Phir har bill se stock ghatega, khatam hone se pehle alert aayega aur order kitna dena hai woh bhi batayenge.', 'Tap "Goods received" when stock arrives. Every bill then reduces it, you get alerts before it runs out and a ready order size.', 'माल आने पर "माल आया" दबाएँ। फिर हर बिल से स्टॉक घटेगा, ख़त्म होने से पहले अलर्ट आएगा और ऑर्डर कितना देना है वह भी बताएँगे।')}
            </p>
          </div>
          <button onClick={() => onStockIn()} className="px-4 py-2.5 rounded-xl bg-brand-900 text-white text-xs font-bold flex items-center justify-center gap-1.5 shrink-0">
            <PackagePlus className="w-4 h-4" /> {L('Maal aaya', 'Goods received', 'माल आया')}
          </button>
        </div>
      )}

      {/* Kab khatam hoga */}
      <section className="ds-card p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-brand-900 flex items-center gap-1.5">
              <Hourglass className="w-4 h-4" /> {L('Kab khatam hoga', 'When will it run out', 'कब ख़त्म होगा')}
            </h3>
            <p className="text-[11px] text-muted">
              {L(`Pichle 30 din ki bikri se. Order size = ${COVER_DAYS} din ka maal.`, `From the last 30 days of sales. Order size = ${COVER_DAYS} days of stock.`, `पिछले 30 दिन की बिक्री से। ऑर्डर साइज़ = ${COVER_DAYS} दिन का माल।`)}
            </p>
          </div>
          {toOrder.length > 0 && (
            <button
              onClick={() => onSmartReorder(new Map(toOrder.map((i) => [i.product.id, i.suggest])), toOrder.map((i) => i.product.id))}
              className="px-3.5 py-2 rounded-xl bg-wa text-brand-900 text-xs font-black flex items-center gap-1.5 self-start"
            >
              <Zap className="w-4 h-4" /> {L(`Smart order banao (${toOrder.length})`, `Build smart order (${toOrder.length})`, `स्मार्ट ऑर्डर बनाओ (${toOrder.length})`)}
            </button>
          )}
        </div>
        {runway.length === 0 ? (
          <p className="text-xs text-gray-400 text-center py-4">{L('Sab theek — koi item khatam hone wala nahi.', 'All good — nothing is about to run out.', 'सब ठीक — कोई आइटम ख़त्म होने वाला नहीं।')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {runway.slice(0, 12).map((i) => {
              const pct = i.daysLeft === null ? 0 : Math.min(100, (i.daysLeft / 30) * 100);
              return (
                <li key={i.product.id} className="py-2.5 flex items-center gap-3">
                  <button onClick={() => onEdit(i.product)} className="min-w-0 flex-1 text-left">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-ink truncate">{i.product.name}</span>
                      {daysChip(i)}
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-surface-2 overflow-hidden">
                      <div className={`h-full rounded-full ${pct <= 10 ? 'bg-rose-500' : pct <= 25 ? 'bg-amber-400' : 'bg-emerald-500'}`} style={{ width: `${Math.max(3, pct)}%` }} />
                    </div>
                    <p className="text-[10px] text-muted mt-0.5">
                      {isCounted(i.product) ? L(`${i.product.qty} ${i.product.unit} bacha`, `${i.product.qty} ${i.product.unit} left`, `${i.product.qty} ${i.product.unit} बचा`) : L('ginti nahi', 'not counted', 'गिनती नहीं')}
                      {i.perDay > 0 && ` • ${L('roz', 'per day', 'रोज़')} ~${i.perDay < 1 ? i.perDay.toFixed(1) : Math.round(i.perDay)} ${i.product.unit}`}
                    </p>
                  </button>
                  <button
                    disabled={inList.has(i.product.id)}
                    onClick={() => onOrder(i.product, Math.max(1, i.suggest))}
                    className="px-2.5 py-1.5 rounded-lg bg-brand-50 text-brand-900 text-[11px] font-black shrink-0 disabled:bg-gray-100 disabled:text-gray-400"
                  >
                    {inList.has(i.product.id) ? `✓ ${L('List mein', 'In list', 'लिस्ट में')}` : `+ ${Math.max(1, i.suggest)} ${i.product.unit}`}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Movement */}
      <section className="ds-card p-4 space-y-3">
        <h3 className="text-sm font-extrabold text-brand-900 flex items-center gap-1.5">
          <Zap className="w-4 h-4" /> {L('Bikri ki raftaar (30 din)', 'Sales speed (30 days)', 'बिक्री की रफ़्तार (30 दिन)')}
        </h3>
        {!hasSales ? (
          <p className="text-xs text-gray-400">{L('Bill mein item jodne par yahan dikhega kaunsa maal tez bikta hai aur kaunsa phansa hai.', 'Once bills have items, this shows what sells fast and what is stuck.', 'बिल में आइटम जोड़ने पर यहाँ दिखेगा कौन सा माल तेज़ बिकता है और कौन सा फँसा है।')}</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(
              [
                ['fast', <Flame key="f" className="w-4 h-4" />, L('Tez (A)', 'Fast (A)', 'तेज़ (A)'), L('Kabhi khatam na ho — thoda zyada rakhein', 'Never let these run out — keep extra', 'कभी ख़त्म न हो — थोड़ा ज़्यादा रखें'), fast, 'border-amber-200 bg-amber-50/50'],
                ['slow', <Snail key="s" className="w-4 h-4" />, L('Dheeme', 'Slow', 'धीमे'), L('30 din se nahi bike — kam mangaayein', 'Not sold in 30 days — order less', '30 दिन से नहीं बिके — कम मँगाएँ'), slow, 'border-sky-200 bg-sky-50/50'],
                ['dead', <PackageX key="d" className="w-4 h-4" />, L('Phansa maal', 'Dead stock', 'फँसा माल'), L('60 din se nahi bika — offer lagayein', 'Unsold 60 days — run an offer', '60 दिन से नहीं बिका — ऑफ़र लगाएँ'), dead, 'border-slate-200 bg-slate-50'],
              ] as const
            ).map(([k, icon, title, tip, list, tone]) => (
              <div key={k} className={`rounded-2xl border p-3 ${tone}`}>
                <p className="text-xs font-extrabold text-ink flex items-center gap-1.5">
                  {icon} {title} <span className="text-muted font-bold">({list.length})</span>
                </p>
                <p className="text-[10px] text-muted mb-2">{tip}</p>
                <ul className="space-y-1">
                  {list.slice(0, 5).map((i) => (
                    <li key={i.product.id} className="flex justify-between gap-2 text-[11px]">
                      <span className="truncate text-ink">{short(i.product)}</span>
                      <span className="text-muted shrink-0">{k === 'fast' ? `${i.sold30} ${i.product.unit}` : i.value_paise ? formatPaise(i.value_paise) : ''}</span>
                    </li>
                  ))}
                  {list.length === 0 && <li className="text-[11px] text-gray-400">—</li>}
                </ul>
                {k === 'dead' && list.length > 0 && (
                  <button
                    onClick={() => window.open(createWhatsAppShareUrl(clearanceText()), '_blank', 'noopener')}
                    className="mt-2 w-full py-1.5 rounded-lg bg-white border border-line-strong text-[11px] font-bold text-brand flex items-center justify-center gap-1"
                  >
                    <Megaphone className="w-3.5 h-3.5" /> {L('Offer WhatsApp par bhejein', 'Send offer on WhatsApp', 'ऑफ़र व्हाट्सऐप पर भेजें')}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Expiry watch */}
      {showExpiry && (
        <section className="ds-card p-4 space-y-3">
          <h3 className="text-sm font-extrabold text-brand-900 flex items-center gap-1.5">
            <CalendarClock className="w-4 h-4" /> {L('Expiry watch', 'Expiry watch', 'एक्सपायरी वॉच')}
          </h3>
          {exp.tracked === 0 ? (
            <p className="text-xs text-gray-400">{L('Item badlein ya "Maal aaya" mein expiry mahina daalein.', 'Add the expiry month when editing an item or receiving goods.', 'आइटम बदलें या "माल आया" में एक्सपायरी महीना डालें।')}</p>
          ) : expiring.length === 0 ? (
            <p className="text-xs text-emerald-700 font-bold">{L(`${exp.tracked} item par nazar — agle 60 din mein kuch expire nahi.`, `Watching ${exp.tracked} ${(exp.tracked) === 1 ? 'item' : 'items'} — nothing expires in the next 60 days.`, `${exp.tracked} आइटम पर नज़र — अगले 60 दिन में कुछ एक्सपायर नहीं।`)}</p>
          ) : (
            <div className="space-y-3">
              <p className="text-[11px] text-muted flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                {L('Jo jaldi expire ho raha hai use counter par aage rakhein; expire hua maal supplier ko wapas bhejein.', 'Put soon-to-expire items at the front; return expired stock to the supplier.', 'जो जल्दी एक्सपायर हो रहा है उसे काउंटर पर आगे रखें; एक्सपायर माल सप्लायर को वापस भेजें।')}
              </p>
              {[...bySupplier.entries()].map(([supplier, items]) => {
                const phone = items.find((p) => p.supplier_phone)?.supplier_phone ?? '';
                return (
                  <div key={supplier || '-'} className="rounded-2xl border border-line p-3">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <p className="text-xs font-extrabold text-ink truncate">{supplier || L('Supplier nahi', 'No supplier', 'सप्लायर नहीं')}</p>
                      <button
                        onClick={() => {
                          const text = returnText(supplier, items);
                          const url = phone ? createWhatsAppUrl(phone, text) : createWhatsAppShareUrl(text);
                          if (url) window.open(url, '_blank', 'noopener');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-wa text-brand-900 text-[11px] font-black flex items-center gap-1 shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" /> {L('Wapsi ka message', 'Return request', 'वापसी का मैसेज')}
                      </button>
                    </div>
                    <ul className="space-y-1">
                      {items.map((p) => {
                        const t = expiryTime(p.expiry_date!) ?? 0;
                        const days = Math.floor((t - Date.now()) / 86_400_000);
                        const disc = expiryDiscount(p, days);
                        const offer =
                          disc && disc.pct > 0
                            ? L(
                                `🎉 ${profile.name} mein offer: ${p.name} par ${disc.pct}% chhoot${disc.price_paise ? ` — sirf ${formatPaise(disc.price_paise)}` : ''}! Jaldi aaiye, stock seemit hai.`,
                                `🎉 Offer at ${profile.name}: ${disc.pct}% off on ${p.name}${disc.price_paise ? ` — only ${formatPaise(disc.price_paise)}` : ''}! Limited stock.`,
                                `🎉 ${profile.name} में ऑफ़र: ${p.name} पर ${disc.pct}% छूट${disc.price_paise ? ` — सिर्फ़ ${formatPaise(disc.price_paise)}` : ''}! जल्दी आइए, स्टॉक सीमित है।`,
                              )
                            : null;
                        return (
                          <li key={p.id} className="text-[11px] space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <button onClick={() => onEdit(p)} className="truncate text-left text-ink">{p.name}</button>
                              <span className={`ds-chip shrink-0 ${days < 0 ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'}`}>
                                {days < 0 ? L('Expire ho gaya', 'Expired', 'एक्सपायर') : L(`${days} din`, `${days} days`, `${days} दिन`)} • {p.expiry_date}
                              </span>
                            </div>
                            {disc === null ? (
                              <p className="text-red-700 font-bold">{L('↩️ Bechein nahi — supplier ko wapas karein.', '↩️ Do not sell — return it to the supplier.', '↩️ बेचें नहीं — सप्लायर को वापस करें।')}</p>
                            ) : disc.pct > 0 ? (
                              <div className="flex items-center justify-between gap-2 p-1.5 rounded-lg bg-white border border-amber-200">
                                <span className="text-amber-900">
                                  💡 {L(`${disc.pct}% discount par nikaal dein`, `Sell at ${disc.pct}% off`, `${disc.pct}% डिस्काउंट पर निकाल दें`)}
                                  {disc.price_paise ? <b> → {formatPaise(disc.price_paise)}</b> : null}
                                </span>
                                {offer && (
                                  <a href={createWhatsAppShareUrl(offer)} target="_blank" rel="noreferrer" className="px-2 py-1 rounded-md bg-wa text-brand-900 font-black whitespace-nowrap">
                                    {L('Offer bhejein', 'Share offer', 'ऑफ़र भेजें')}
                                  </a>
                                )}
                              </div>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
