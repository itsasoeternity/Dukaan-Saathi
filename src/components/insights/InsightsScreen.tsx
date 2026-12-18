import React, { useMemo, useState } from 'react';
import { TrendingUp, Award, Clock, Sparkles, CalendarDays, Check, ShoppingCart } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PageHeader, StatCard, Card, CardTitle } from '../ui';
import { pick } from '../../lib/i18n';
import { Customer, Language, Product, ReorderItem, Transaction } from '../../types';
import { formatPaise } from '../../lib/money';
import { isBusiness, repaymentSpeedDays } from '../../lib/ledger';
import { bharosaScore, bharosaText, splitPayers, GOOD_SCORE } from '../../lib/bharosa';
import { festivalAdvice, planFestival, shortDate, upcomingFestivals } from '../../lib/festivals';

interface InsightsScreenProps {
  language: Language;
  customers: Customer[];
  transactions: Transaction[];
  customerBalances: Map<string, { balance: number; lastTxDate?: string }>;
  catalog: Product[];
  onAddToReorder: (item: ReorderItem) => void;
  /** The festival stock planner lists grocery items; shown for grocery and wholesale businesses. */
  showFestivalPlan?: boolean;
}

const SHOW = 5;

export const InsightsScreen: React.FC<InsightsScreenProps> = ({ language, customers, transactions, customerBalances, catalog, onAddToReorder, showFestivalPlan = true }) => {
  const L = (h: string, e: string, hi?: string) => pick(language, h, e, hi);
  const [showAllTop, setShowAllTop] = useState(false);
  const [showAllSlow, setShowAllSlow] = useState(false);
  const [added, setAdded] = useState<Set<string>>(new Set());

  const stats = useMemo(() => {
    const biz = transactions.filter(isBusiness);
    const totalCredit = biz.filter((t) => t.type === 'credit').reduce((s, t) => s + t.amount_paise, 0);
    const totalPaid = biz.filter((t) => t.type === 'payment').reduce((s, t) => s + t.amount_paise, 0);
    const recoveryRate = totalCredit > 0 ? Math.min(100, Math.round((totalPaid / totalCredit) * 100)) : 100;

    const byCustomer = new Map<string, Transaction[]>();
    for (const t of biz) {
      if (!t.customer_id) continue;
      const list = byCustomer.get(t.customer_id) ?? [];
      list.push(t);
      byCustomer.set(t.customer_id, list);
    }
    const scored = customers.map((c) => {
      const r = bharosaScore(byCustomer.get(c.id) ?? []);
      return { ...c, ...r, balance: customerBalances.get(c.id)?.balance || 0 };
    });
    const { top, slow } = splitPayers(scored.filter((c) => (byCustomer.get(c.id) ?? []).length > 0));
    return {
      totalCredit,
      totalPaid,
      recoveryRate,
      avgRepayDays: repaymentSpeedDays(biz).overall,
      top,
      slow,
      highCount: scored.filter((c) => c.score >= 80).length,
      slowDue: slow.reduce((s, c) => s + c.balance, 0),
    };
  }, [transactions, customers, customerBalances]);

  const upcoming = useMemo(() => upcomingFestivals(new Date(), 120), []);
  const [festId, setFestId] = useState<string | null>(null);
  const fest = upcoming.find((f) => f.id === festId) ?? upcoming[0];
  const plan = useMemo(() => (fest ? planFestival(fest.id, catalog) : []), [fest, catalog]);
  const advice = fest ? festivalAdvice(fest, plan) : '';

  const addItem = (item: (typeof plan)[number]) => {
    const p = item.product;
    onAddToReorder({
      product_id: p?.id ?? `fest-${fest?.id}-${item.name}`,
      product_name: p?.name ?? item.name,
      quantity: item.qty ?? 10,
      unit: p?.unit ?? 'pcs',
      supplier_name: p?.supplier_name || L('Tyohar supplier', 'Festival supplier', 'त्योहार सप्लायर'),
      supplier_phone: p?.supplier_phone ?? '',
    });
    setAdded((s) => new Set(s).add(item.name));
  };

  const addTop = () => plan.slice(0, 4).filter((i) => !added.has(i.name)).forEach(addItem);

  const topList = showAllTop ? stats.top : stats.top.slice(0, SHOW);
  const trend = useMemo(() => {
    const biz = transactions.filter(isBusiness);
    const day = (d: Date) => d.toISOString().slice(0, 10);
    const today = new Date();
    const days: Array<{ key: string; label: string; sales: number; paid: number; credit: number }> = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      days.push({ key: day(d), label: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), sales: 0, paid: 0, credit: 0 });
    }
    const idx = new Map(days.map((d, i) => [d.key, i]));
    const since60 = Date.now() - 60 * 864e5;
    const since30 = Date.now() - 30 * 864e5;
    let prevSales = 0;
    let sales30 = 0;
    for (const t of biz) {
      const when = new Date(t.confirmed_at);
      const isSale = t.type === 'sale' || t.type === 'credit';
      if (isSale && when.getTime() >= since30) sales30 += t.amount_paise;
      else if (isSale && when.getTime() >= since60) prevSales += t.amount_paise;
      const i = idx.get(day(new Date(when.getFullYear(), when.getMonth(), when.getDate())));
      if (i === undefined) continue;
      const rupees = Math.round(t.amount_paise / 100);
      if (t.type === 'sale' || t.type === 'credit') days[i].sales += rupees;
      if (t.type === 'payment') days[i].paid += rupees;
      if (t.type === 'credit') days[i].credit += rupees;
    }
    return { days, sales30, salesChange: prevSales > 0 ? Math.round(((sales30 - prevSales) / prevSales) * 100) : null };
  }, [transactions]);

  const slowList = showAllSlow ? stats.slow : stats.slow.slice(0, SHOW);

  return (
    <div className="space-y-6 ">
      <PageHeader
        icon={TrendingUp}
        title={pick(language, 'Insights aur tyohar planner', 'Insights & festival planner', 'इनसाइट्स और त्योहार प्लानर')}
        subtitle={pick(language, 'Vasooli, bharosemand grahak aur agle tyohar ki taiyaari', 'Collections, trusted customers and the next festival', 'वसूली, भरोसेमंद ग्राहक और अगले त्योहार की तैयारी')}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          icon={ShoppingCart}
          label={L('Bikri (30 din)', 'Sales (30 days)', 'बिक्री (30 दिन)')}
          value={formatPaise(trend.sales30)}
          hint={trend.salesChange === null ? L('Pichhle mahine ka data nahi', 'No data for the month before', 'पिछले महीने का डेटा नहीं') : `${trend.salesChange >= 0 ? '▲' : '▼'} ${Math.abs(trend.salesChange)}% ${L('pichhle 30 din se', 'vs previous 30 days', 'पिछले 30 दिन से')}`}
        />
        <StatCard
          icon={TrendingUp}
          tone="sky"
          label={L('Vasooli dar', 'Recovery rate', 'वसूली दर')}
          value={`${stats.recoveryRate}%`}
          hint={`${formatPaise(stats.totalPaid)} / ${formatPaise(stats.totalCredit)}`}
        />
        <StatCard
          icon={Clock}
          tone="amber"
          label={L('Chukane mein ausat', 'Avg. days to repay', 'चुकाने में औसत')}
          value={stats.avgRepayDays === null ? '—' : `${stats.avgRepayDays} ${L('din', 'days', 'दिन')}`}
          hint={stats.avgRepayDays === null ? L('Abhi kisi ne poora nahi chukaya', 'Nobody has fully repaid yet', 'अभी किसी ने पूरा नहीं चुकाया') : L('Udhaar se poori vasooli tak', 'From credit to full payment', 'उधार से पूरी वसूली तक')}
        />
        <StatCard
          icon={Award}
          tone="indigo"
          label={L('Bharosemand grahak', 'Trusted customers', 'भरोसेमंद ग्राहक')}
          value={stats.highCount}
          hint={L('Score 80+, time par chukate', 'Score 80+, pay on time', 'स्कोर 80+')}
        />
      </div>

      <Card>
        <CardTitle
          icon={TrendingUp}
          title={L('Pichhle 30 din ka kaarobaar', 'Last 30 days of business', 'पिछले 30 दिन का कारोबार')}
          hint={L('Roz ki bikri, naya udhaar aur vasooli', 'Daily sales, new credit and collections', 'रोज़ की बिक्री, नया उधार और वसूली')}
        />
        <div className="h-64 -ml-2">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trend.days} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="gSales" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#059669" stopOpacity={0.28} />
                  <stop offset="100%" stopColor="#059669" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#E3EAE6" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5B6B65' }} tickLine={false} axisLine={false} interval={4} />
              <YAxis tick={{ fontSize: 11, fill: '#5B6B65' }} tickLine={false} axisLine={false} width={48} tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
              <Tooltip
                contentStyle={{ borderRadius: 12, border: '1px solid #E3EAE6', fontSize: 12 }}
                formatter={(v, name) => [`₹${Number(v ?? 0).toLocaleString('en-IN')}`, String(name)]}
              />
              <Area isAnimationActive={false} type="monotone" dataKey="sales" name={L('Bikri', 'Sales', 'बिक्री')} stroke="#059669" strokeWidth={2} fill="url(#gSales)" />
              <Area isAnimationActive={false} type="monotone" dataKey="paid" name={L('Vasooli', 'Collected', 'वसूली')} stroke="#0EA5E9" strokeWidth={2} fill="none" />
              <Area isAnimationActive={false} type="monotone" dataKey="credit" name={L('Naya udhaar', 'New credit', 'नया उधार')} stroke="#F43F5E" strokeWidth={2} fill="none" strokeDasharray="4 3" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <div className="flex flex-wrap gap-4 text-xs text-muted mt-2">
          <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-[#059669]" /> {L('Bikri', 'Sales', 'बिक्री')}</span>
          <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-[#0EA5E9]" /> {L('Vasooli', 'Collected', 'वसूली')}</span>
          <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-[#F43F5E]" /> {L('Naya udhaar', 'New credit', 'नया उधार')}</span>
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="ds-card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-emerald-600" />
            <h3 className="text-[15px] font-bold text-ink flex-1">{L('Sabse Bharosemand Grahak (Top Payers)', 'Top payers', 'सबसे भरोसेमंद ग्राहक')}</h3>
            <span className="text-[10px] font-bold text-emerald-700">{L('Score', 'Score', 'स्कोर')} {GOOD_SCORE}+</span>
          </div>
          {stats.top.length === 0 ? (
            <p className="text-xs text-gray-400 italic p-3">{L(`Abhi kisi grahak ka score ${GOOD_SCORE} se upar nahi. Jaise-jaise log time par chukayenge, yahan dikhenge.`, `No customer scores above ${GOOD_SCORE} yet. As people pay on time, they will show here.`, `अभी किसी ग्राहक का स्कोर ${GOOD_SCORE} से ऊपर नहीं। जैसे-जैसे लोग समय पर चुकाएँगे, यहाँ दिखेंगे।`)}</p>
          ) : (
            <div className="space-y-2">
              {topList.map((c, i) => (
                <div key={c.id} className="p-3 rounded-xl bg-emerald-50/50 border border-line flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-bold text-ink">{i + 1}. {c.name}</span>
                    <p className="text-[10px] text-gray-500 truncate">{bharosaText(c, language).reason}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-extrabold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full text-[10px]">{L('Score', 'Score', 'स्कोर')}: {c.score}</span>
                    <span className="text-[10px] text-gray-500 block mt-0.5">{bharosaText(c, language).badge}</span>
                  </div>
                </div>
              ))}
              {stats.top.length > SHOW && (
                <button onClick={() => setShowAllTop((v) => !v)} className="w-full text-xs font-bold text-brand py-1">
                  {showAllTop ? L('Kam dikhao', 'Show less', 'कम दिखाओ') : L(`Sab ${stats.top.length} dikhao`, `Show all ${stats.top.length}`, `सभी ${stats.top.length} दिखाओ`)}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="ds-card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-rose-600" />
            <h3 className="text-[15px] font-bold text-ink flex-1">{L('Dhyaan Dene Yogya Grahak (Slow Payers)', 'Slow payers', 'ध्यान देने योग्य ग्राहक')}</h3>
            <span className="text-[10px] font-bold text-rose-600">{L('Score', 'Score', 'स्कोर')} &lt; {GOOD_SCORE}</span>
          </div>
          {stats.slow.length === 0 ? (
            <p className="text-xs text-gray-400 italic p-3">{L('Koi der se dene wala nahi. 👍', 'No slow payers. 👍', 'कोई देर से देने वाला नहीं। 👍')}</p>
          ) : (
            <div className="space-y-2">
              <p className="text-[11px] text-rose-700 font-semibold">
                {L(`${stats.slow.length} grahak • ${formatPaise(stats.slowDue)} atka hua • sabse kam score pehle`, `${stats.slow.length} customers • ${formatPaise(stats.slowDue)} stuck • lowest score first`, `${stats.slow.length} ग्राहक • ${formatPaise(stats.slowDue)} अटका हुआ • सबसे कम स्कोर पहले`)}
              </p>
              {slowList.map((c, i) => (
                <div key={c.id} className="p-3 rounded-xl bg-rose-50/50 border border-rose-100 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-bold text-ink">{i + 1}. {c.name}</span>
                    <p className="text-[10px] text-gray-500 truncate">
                      {L('Baaki', 'Due', 'बाकी')}: <b>{formatPaise(c.balance)}</b>
                      {c.oldestDueDays !== null && L(` • ${c.oldestDueDays} din purana`, ` • ${c.oldestDueDays} days old`, ` • ${c.oldestDueDays} दिन पुराना`)}
                      {L(` • ${c.repaymentRatio}% chukaya`, ` • ${c.repaymentRatio}% repaid`, ` • ${c.repaymentRatio}% चुकाया`)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-extrabold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full text-[10px]">{L('Score', 'Score', 'स्कोर')}: {c.score}</span>
                    <span className="text-[10px] text-rose-600 block mt-0.5">{L('Dhyaan do', 'Watch out', 'ध्यान दें')}</span>
                  </div>
                </div>
              ))}
              {stats.slow.length > SHOW && (
                <button onClick={() => setShowAllSlow((v) => !v)} className="w-full text-xs font-bold text-rose-700 py-1">
                  {showAllSlow ? L('Kam dikhao', 'Show less', 'कम दिखाओ') : L(`Sab ${stats.slow.length} dikhao`, `Show all ${stats.slow.length}`, `सभी ${stats.slow.length} दिखाओ`)}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {showFestivalPlan && fest && (
        <div className="ds-card p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber text-brand-900 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 fill-current" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-base font-extrabold text-brand-900">
                {L('Saathi ki salah', 'Saathi suggests', 'साथी की सलाह')}: {fest.emoji} {fest.name}
              </h3>
              <p className="text-xs text-muted flex items-center gap-1">
                <CalendarDays className="w-3.5 h-3.5" />
                {fest.running ? L('Season chal raha hai', 'Season is on', 'सीज़न चल रहा है') : `${shortDate(fest.date)} • ${fest.daysLeft === 0 ? L('aaj', 'today', 'आज') : L(`${fest.daysLeft} din baaki`, `${fest.daysLeft} days left`, `${fest.daysLeft} दिन बाकी`)}`}
              </p>
            </div>
          </div>

          <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 text-[13px] text-amber-950 leading-relaxed">{advice}</div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {plan.map((item, idx) => {
              const done = added.has(item.name);
              return (
                <div key={item.name} className="p-3.5 rounded-2xl bg-canvas border border-line flex flex-col justify-between gap-2 text-xs">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-extrabold text-ink">{idx + 1}. {item.name}</span>
                      <span className="text-[10px] font-black text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded shrink-0">+{item.surge}%</span>
                    </div>
                    <p className="text-[11px] text-muted mt-1">{item.why}</p>
                    <p className="text-[11px] mt-1">
                      {L('Munafa', 'Margin', 'मुनाफ़ा')} ~<b className="text-brand-900">{item.margin}%</b>
                      {item.product ? (
                        <span className="text-gray-500"> • {L('aapke paas', 'you stock', 'आपके पास')}: {item.product.name}{item.qty ? ` • ${item.qty} ${item.product.unit} ${L('mangwayein', 'to order', 'मँगवाएँ')}` : ''}</span>
                      ) : (
                        <span className="text-gray-500"> • {L('naya item, thoda trial stock', 'new item, try a small stock', 'नया आइटम, थोड़ा ट्रायल स्टॉक')}</span>
                      )}
                    </p>
                    {item.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {item.tags.map((t) => (
                          <span key={t} className={`text-[9px] font-black px-1.5 py-0.5 rounded-full ${t === 'Zyada munafa' ? 'bg-amber-100 text-amber-800' : t === 'Bahut demand' ? 'bg-sky-100 text-sky-800' : 'bg-rose-100 text-rose-700'}`}>
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => addItem(item)}
                    disabled={done}
                    className={`w-full py-1.5 rounded-xl font-bold text-xs border transition-colors flex items-center justify-center gap-1 ${done ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white hover:bg-emerald-100 text-brand-900 border-line-strong'}`}
                  >
                    {done ? <><Check className="w-3.5 h-3.5" /> {L('Reorder list mein', 'In reorder list', 'रीऑर्डर सूची में')}</> : `+ ${L('Reorder list', 'Reorder list', 'रीऑर्डर सूची')}`}
                  </button>
                </div>
              );
            })}
          </div>

          <button onClick={addTop} className="ds-btn ds-btn-primary w-full">
            <ShoppingCart className="w-4 h-4" /> {L('Top 4 item reorder list mein daalein', 'Add top 4 items to the reorder list', 'टॉप 4 आइटम रीऑर्डर लिस्ट में डालें')}
          </button>

          {upcoming.length > 1 && (
            <div className="text-xs text-muted border-t border-gray-100 pt-3">
              <span className="font-bold">{L('Iske baad', 'After this', 'इसके बाद')}: </span>
              {upcoming
                .filter((f) => f.id !== fest.id)
                .slice(0, 4)
                .map((f, i) => (
                  <React.Fragment key={f.id + f.date.toISOString()}>
                    {i > 0 && ' • '}
                    <button onClick={() => setFestId(f.id)} className="underline decoration-dotted hover:text-brand-900">
                      {f.name} ({f.running ? L('abhi', 'now', 'अभी') : `${f.daysLeft} ${L('din', 'days', 'दिन')}`})
                    </button>
                  </React.Fragment>
                ))}
              {festId && (
                <button onClick={() => setFestId(null)} className="ml-2 font-bold text-brand">← {L('sabse paas wala', 'nearest', 'सबसे पास वाला')}</button>
              )}
            </div>
          )}
          <p className="text-[10px] text-gray-400">{L('Tyohar ki tareekh lagbhag hai (±1 din). Munafa ek aam andaaza hai; apne rate se milayein.', 'Festival dates are approximate (±1 day). Margins are typical estimates; check against your prices.', 'त्योहार की तारीख़ लगभग है (±1 दिन)। मुनाफ़ा एक आम अंदाज़ा है; अपने रेट से मिलाएँ।')}</p>
        </div>
      )}
    </div>
  );
};
