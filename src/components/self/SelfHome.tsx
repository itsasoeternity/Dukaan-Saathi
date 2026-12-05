import React, { useMemo } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, CartesianGrid } from 'recharts';
import { ArrowDownRight, ArrowUpRight, PiggyBank, CalendarClock, Users, Lightbulb, Target, ChevronRight } from 'lucide-react';
import type { SelfProps } from './selfTypes';
import { card } from './selfTypes';
import { QuickAdd } from './QuickAdd';
import { formatPaise } from '../../lib/money';
import {
  budgetRows,
  contactBalances,
  dueBills,
  goalProgress,
  lenaDenaTotals,
  monthKeyOf,
  monthLabel,
  selfInsights,
  selfMonthSummary,
  selfTrend,
} from '../../lib/selfFinance';

export const SelfHome: React.FC<SelfProps> = (props) => {
  const { profile, transactions, self, actions, goTo } = props;
  const now = new Date();
  const month = selfMonthSummary(transactions, monthKeyOf(now));
  const balances = useMemo(() => contactBalances(transactions), [transactions]);
  const ld = lenaDenaTotals(balances);
  const due = dueBills(self.bills, now);
  const budgets = budgetRows(self.budgets, month);
  const tips = selfInsights(transactions, self.budgets, self.bills, now);
  const trend = selfTrend(transactions, 6, now).map((t) => ({ label: t.label, Kharcha: t.expense / 100, Aamdani: t.income / 100 }));
  const hasTrend = trend.some((t) => t.Kharcha || t.Aamdani);

  const tile = (label: string, value: string, sub: string, tone: string, icon: React.ReactNode, onClick?: () => void) => (
    <button onClick={onClick} className={`${card} text-left !p-4 hover:border-emerald-300 transition-colors`}>
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs font-semibold text-[#5F7A6E]">{label}</span>
        <span className={`w-8 h-8 rounded-xl flex items-center justify-center ${tone}`}>{icon}</span>
      </div>
      <div className="text-xl font-black text-[#0B3D2E]">{value}</div>
      <div className="text-[11px] text-[#5F7A6E]">{sub}</div>
    </button>
  );

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-black text-[#0B3D2E]">Namaste{profile.owner ? `, ${profile.owner}` : ''} 🙏</h2>
        <p className="text-xs text-[#5F7A6E]">Aapka apna hisaab • {monthLabel(month.month)} • sirf aapko dikhta hai</p>
      </div>

      <QuickAdd self={self} actions={actions} addTransaction={props.addTransaction} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {tile('Is mahine kharcha', formatPaise(month.expense_paise), `${month.count} entries`, 'bg-rose-50 text-rose-600', <ArrowUpRight className="w-4 h-4" />, () => goTo('money'))}
        {tile('Aamdani', formatPaise(month.income_paise), 'Salary, kiraya...', 'bg-emerald-50 text-emerald-700', <ArrowDownRight className="w-4 h-4" />, () => goTo('money'))}
        {tile(
          month.savings_paise >= 0 ? 'Bachat' : 'Zyada kharcha',
          formatPaise(Math.abs(month.savings_paise)),
          month.income_paise ? 'aamdani − kharcha' : 'Aamdani bhi likhein',
          month.savings_paise >= 0 ? 'bg-indigo-50 text-indigo-600' : 'bg-amber-50 text-amber-700',
          <PiggyBank className="w-4 h-4" />,
          () => goTo('report'),
        )}
        {tile('Lena / Dena', `${formatPaise(ld.lena_paise)} / ${formatPaise(ld.dena_paise)}`, 'dost-rishtedaar', 'bg-amber-50 text-amber-700', <Users className="w-4 h-4" />, () => goTo('lenadena'))}
      </div>

      {/* Bills due */}
      <div className={card}>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-extrabold text-[#123D31] flex items-center gap-1.5">
            <CalendarClock className="w-4 h-4 text-[#1F7A5C]" /> Aane wale bills
          </h3>
          <button onClick={() => goTo('bills')} className="text-xs font-bold text-[#1F7A5C] flex items-center">Sab <ChevronRight className="w-3.5 h-3.5" /></button>
        </div>
        {due.length === 0 ? (
          <p className="text-xs text-gray-400 italic">
            {self.bills.length ? 'Agle 7 din mein koi bill nahi. 👍' : 'Rent, bijli, EMI, school fees jod dein — date aane par yahan yaad dilayenge.'}
          </p>
        ) : (
          <div className="space-y-2">
            {due.slice(0, 4).map(({ bill, state, days }) => (
              <div key={bill.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-gray-50 border border-gray-100 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-[#123D31] truncate">{bill.title}</p>
                  <p className={`text-[10px] font-bold ${state === 'overdue' ? 'text-rose-600' : state === 'today' ? 'text-amber-700' : 'text-[#5F7A6E]'}`}>
                    {state === 'overdue' ? `${-days} din pehle due tha` : state === 'today' ? 'Aaj due' : `${days} din mein`} • {formatPaise(bill.amount_paise)}
                  </p>
                </div>
                <button
                  onClick={() => confirm(`${bill.title} ${formatPaise(bill.amount_paise)} pay kar diya? Kharche mein likh jayega.`) && actions.payBill(bill.id)}
                  className="px-3 py-1.5 rounded-lg bg-[#25D366] text-[#0B3D2E] font-bold shrink-0"
                >
                  Pay kiya
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Tips */}
      {tips.length > 0 && (
        <div className={`${card} !bg-amber-50 !border-amber-200`}>
          <h3 className="text-sm font-extrabold text-amber-900 flex items-center gap-1.5 mb-2">
            <Lightbulb className="w-4 h-4" /> Dhyaan dein
          </h3>
          <ul className="space-y-1 text-xs text-amber-900 list-disc pl-4">
            {tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Budget */}
        <div className={card}>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-extrabold text-[#123D31]">Budget</h3>
            <button onClick={() => goTo('plan')} className="text-xs font-bold text-[#1F7A5C]">Set karein</button>
          </div>
          {budgets.length === 0 ? (
            <p className="text-xs text-gray-400 italic">Har category ka mahine ka budget rakhein — 80% hone par chetavni milegi.</p>
          ) : (
            <div className="space-y-2">
              {budgets.slice(0, 5).map((b) => (
                <div key={b.category} className="text-xs">
                  <div className="flex justify-between">
                    <span className="font-semibold">{b.category}</span>
                    <span className={b.state === 'over' ? 'text-rose-600 font-bold' : b.state === 'near' ? 'text-amber-700 font-bold' : ''}>
                      {formatPaise(b.spent_paise)} / {formatPaise(b.limit_paise)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                    <div className={`h-full rounded-full ${b.state === 'over' ? 'bg-rose-500' : b.state === 'near' ? 'bg-amber-500' : 'bg-[#25D366]'}`} style={{ width: `${Math.min(100, b.pct)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Goals */}
        <div className={card}>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-extrabold text-[#123D31] flex items-center gap-1.5">
              <Target className="w-4 h-4 text-[#1F7A5C]" /> Bachat goals
            </h3>
            <button onClick={() => goTo('plan')} className="text-xs font-bold text-[#1F7A5C]">Dekhein</button>
          </div>
          {self.goals.length === 0 ? (
            <p className="text-xs text-gray-400 italic">Jaise "Bike ₹60,000" ya "Bachchon ki fees" — har mahine kitna bachana hai, app batayega.</p>
          ) : (
            <div className="space-y-2">
              {self.goals.slice(0, 3).map((g) => {
                const p = goalProgress(g, now);
                return (
                  <div key={g.id} className="text-xs">
                    <div className="flex justify-between">
                      <span className="font-semibold">{g.title}</span>
                      <span>{formatPaise(g.saved_paise)} / {formatPaise(g.target_paise)}</span>
                    </div>
                    <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                      <div className="h-full rounded-full bg-indigo-500" style={{ width: `${p.pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Trend */}
      <div className={card}>
        <h3 className="text-sm font-extrabold text-[#123D31] mb-2">Pichle 6 mahine</h3>
        {hasTrend ? (
          <div className="h-56 text-xs">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trend} margin={{ top: 5, right: 5, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} stroke="#5F7A6E" />
                <YAxis tick={{ fontSize: 10 }} stroke="#5F7A6E" />
                <Tooltip formatter={(v: any) => [formatPaise(Math.round(Number(v) * 100)), '']} contentStyle={{ borderRadius: 12, fontSize: 11 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Aamdani" fill="#25D366" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Kharcha" fill="#E4572E" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-xs text-gray-400 italic">Kharcha aur aamdani likhna shuru karein, yahan graph dikhega.</p>
        )}
      </div>
    </div>
  );
};
