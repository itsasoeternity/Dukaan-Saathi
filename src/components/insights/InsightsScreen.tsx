import React, { useMemo, useState } from 'react';
import { TrendingUp, Award, Clock, Sparkles, CalendarDays, Check, ShoppingCart } from 'lucide-react';
import { Customer, Language, Product, ReorderItem, Transaction } from '../../types';
import { formatPaise } from '../../lib/money';
import { isBusiness, repaymentSpeedDays } from '../../lib/ledger';
import { bharosaScore, splitPayers, GOOD_SCORE } from '../../lib/bharosa';
import { festivalAdvice, planFestival, shortDate, upcomingFestivals } from '../../lib/festivals';

interface InsightsScreenProps {
  language: Language;
  customers: Customer[];
  transactions: Transaction[];
  customerBalances: Map<string, { balance: number; lastTxDate?: string }>;
  catalog: Product[];
  onAddToReorder: (item: ReorderItem) => void;
}

const SHOW = 5;

export const InsightsScreen: React.FC<InsightsScreenProps> = ({ customers, transactions, customerBalances, catalog, onAddToReorder }) => {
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
      supplier_name: p?.supplier_name || 'Tyohar supplier',
      supplier_phone: p?.supplier_phone ?? '',
    });
    setAdded((s) => new Set(s).add(item.name));
  };

  const addTop = () => plan.slice(0, 4).filter((i) => !added.has(i.name)).forEach(addItem);

  const topList = showAllTop ? stats.top : stats.top.slice(0, SHOW);
  const slowList = showAllSlow ? stats.slow : stats.slow.slice(0, SHOW);

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-24 lg:pb-12 animate-in fade-in duration-150">
      <div className="bg-gradient-to-r from-[#0B3D2E] to-[#1F7A5C] text-white p-5 rounded-3xl shadow-sm flex items-center justify-between">
        <div>
          <h2 className="text-xl font-black tracking-tight">Kirana Insights & Tyohar Planner</h2>
          <p className="text-xs text-emerald-200">Vasooli, bharosemand grahak aur agle tyohar ki taiyaari</p>
        </div>
        <div className="w-10 h-10 rounded-2xl bg-[#25D366] text-[#0B3D2E] flex items-center justify-center font-black">
          <TrendingUp className="w-6 h-6" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white p-4 rounded-2xl shadow-xs border border-emerald-100">
          <span className="text-xs font-semibold text-[#5F7A6E]">Recovery Rate (Vasooli Ratio)</span>
          <div className="text-2xl font-black text-[#1F7A5C] mt-1">{stats.recoveryRate}%</div>
          <p className="text-[11px] text-[#5F7A6E] mt-1">
            {formatPaise(stats.totalPaid)} vasooli / {formatPaise(stats.totalCredit)} udhaar
          </p>
        </div>
        <div className="bg-white p-4 rounded-2xl shadow-xs border border-emerald-100">
          <span className="text-xs font-semibold text-[#5F7A6E]">Average Days to Repay</span>
          <div className="text-2xl font-black text-[#0B3D2E] mt-1">{stats.avgRepayDays === null ? '—' : `${stats.avgRepayDays} din`}</div>
          <p className="text-[11px] text-[#5F7A6E] mt-1">
            {stats.avgRepayDays === null ? 'Abhi kisi ne poora udhaar chukaya nahi' : 'Udhaar se poori vasooli tak ka ausat samay'}
          </p>
        </div>
        <div className="bg-white p-4 rounded-2xl shadow-xs border border-emerald-100">
          <span className="text-xs font-semibold text-[#5F7A6E]">High Bharosa Accounts</span>
          <div className="text-2xl font-black text-[#25D366] mt-1">{stats.highCount} Grahak</div>
          <p className="text-[11px] text-[#5F7A6E] mt-1">Score 80+ wale, time par chukane wale</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white p-5 rounded-3xl shadow-xs border border-emerald-100 space-y-3">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-emerald-600" />
            <h3 className="text-sm font-extrabold text-[#123D31] flex-1">Sabse Bharosemand Grahak (Top Payers)</h3>
            <span className="text-[10px] font-bold text-emerald-700">Score {GOOD_SCORE}+</span>
          </div>
          {stats.top.length === 0 ? (
            <p className="text-xs text-gray-400 italic p-3">Abhi kisi grahak ka score {GOOD_SCORE} se upar nahi. Jaise-jaise log time par chukayenge, yahan dikhenge.</p>
          ) : (
            <div className="space-y-2">
              {topList.map((c, i) => (
                <div key={c.id} className="p-3 rounded-xl bg-emerald-50/50 border border-emerald-100 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-bold text-[#123D31]">{i + 1}. {c.name}</span>
                    <p className="text-[10px] text-gray-500 truncate">{c.reason}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-extrabold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full text-[10px]">Score: {c.score}</span>
                    <span className="text-[10px] text-gray-500 block mt-0.5">{c.badge}</span>
                  </div>
                </div>
              ))}
              {stats.top.length > SHOW && (
                <button onClick={() => setShowAllTop((v) => !v)} className="w-full text-xs font-bold text-[#1F7A5C] py-1">
                  {showAllTop ? 'Kam dikhao' : `Sab ${stats.top.length} dikhao`}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="bg-white p-5 rounded-3xl shadow-xs border border-emerald-100 space-y-3">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-rose-600" />
            <h3 className="text-sm font-extrabold text-[#123D31] flex-1">Dhyaan Dene Yogya Grahak (Slow Payers)</h3>
            <span className="text-[10px] font-bold text-rose-600">Score &lt; {GOOD_SCORE}</span>
          </div>
          {stats.slow.length === 0 ? (
            <p className="text-xs text-gray-400 italic p-3">Koi slow payer nahi. 👍</p>
          ) : (
            <div className="space-y-2">
              <p className="text-[11px] text-rose-700 font-semibold">
                {stats.slow.length} grahak • {formatPaise(stats.slowDue)} atka hua • sabse kam score pehle
              </p>
              {slowList.map((c, i) => (
                <div key={c.id} className="p-3 rounded-xl bg-rose-50/50 border border-rose-100 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-bold text-[#123D31]">{i + 1}. {c.name}</span>
                    <p className="text-[10px] text-gray-500 truncate">
                      Baaki: <b>{formatPaise(c.balance)}</b>
                      {c.oldestDueDays !== null && ` • ${c.oldestDueDays} din purana`}
                      {` • ${c.repaymentRatio}% chukaya`}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-extrabold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full text-[10px]">Score: {c.score}</span>
                    <span className="text-[10px] text-rose-600 block mt-0.5">Dhyaan do</span>
                  </div>
                </div>
              ))}
              {stats.slow.length > SHOW && (
                <button onClick={() => setShowAllSlow((v) => !v)} className="w-full text-xs font-bold text-rose-700 py-1">
                  {showAllSlow ? 'Kam dikhao' : `Sab ${stats.slow.length} dikhao`}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {fest && (
        <div className="bg-white p-5 rounded-3xl shadow-xs border border-emerald-100 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#F5A623] text-[#0B3D2E] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 fill-current" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-base font-extrabold text-[#0B3D2E]">
                Saathi ki salah: {fest.emoji} {fest.name}
              </h3>
              <p className="text-xs text-[#5F7A6E] flex items-center gap-1">
                <CalendarDays className="w-3.5 h-3.5" />
                {fest.running ? 'Season chal raha hai' : `${shortDate(fest.date)} • ${fest.daysLeft === 0 ? 'aaj' : `${fest.daysLeft} din baaki`}`}
              </p>
            </div>
          </div>

          <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 text-[13px] text-amber-950 leading-relaxed">{advice}</div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {plan.map((item, idx) => {
              const done = added.has(item.name);
              return (
                <div key={item.name} className="p-3.5 rounded-2xl bg-[#F2F8F5] border border-emerald-100 flex flex-col justify-between gap-2 text-xs">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-extrabold text-[#123D31]">{idx + 1}. {item.name}</span>
                      <span className="text-[10px] font-black text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded shrink-0">+{item.surge}%</span>
                    </div>
                    <p className="text-[11px] text-[#5F7A6E] mt-1">{item.why}</p>
                    <p className="text-[11px] mt-1">
                      Munafa ~<b className="text-[#0B3D2E]">{item.margin}%</b>
                      {item.product ? (
                        <span className="text-gray-500"> • aapke paas: {item.product.name}{item.qty ? ` • ${item.qty} ${item.product.unit} mangwayein` : ''}</span>
                      ) : (
                        <span className="text-gray-500"> • naya item, thoda trial stock</span>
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
                    className={`w-full py-1.5 rounded-xl font-bold text-xs border transition-colors flex items-center justify-center gap-1 ${done ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white hover:bg-emerald-100 text-[#0B3D2E] border-emerald-200'}`}
                  >
                    {done ? <><Check className="w-3.5 h-3.5" /> Reorder list mein</> : '+ Reorder list'}
                  </button>
                </div>
              );
            })}
          </div>

          <button onClick={addTop} className="w-full py-2.5 rounded-2xl bg-[#0B3D2E] text-white text-sm font-bold flex items-center justify-center gap-2">
            <ShoppingCart className="w-4 h-4" /> Top 4 item reorder list mein daalein
          </button>

          {upcoming.length > 1 && (
            <div className="text-xs text-[#5F7A6E] border-t border-gray-100 pt-3">
              <span className="font-bold">Iske baad: </span>
              {upcoming
                .filter((f) => f.id !== fest.id)
                .slice(0, 4)
                .map((f, i) => (
                  <React.Fragment key={f.id + f.date.toISOString()}>
                    {i > 0 && ' • '}
                    <button onClick={() => setFestId(f.id)} className="underline decoration-dotted hover:text-[#0B3D2E]">
                      {f.name} ({f.running ? 'abhi' : `${f.daysLeft} din`})
                    </button>
                  </React.Fragment>
                ))}
              {festId && (
                <button onClick={() => setFestId(null)} className="ml-2 font-bold text-[#1F7A5C]">← sabse paas wala</button>
              )}
            </div>
          )}
          <p className="text-[10px] text-gray-400">Tyohar ki tareekh lagbhag hai (±1 din). Munafa ek aam kirana ka andaaza hai; apne rate se milayein.</p>
        </div>
      )}
    </div>
  );
};
