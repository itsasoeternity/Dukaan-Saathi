import React, { useMemo } from 'react';
const BarsChart = React.lazy(() => import('../common/BarsChart'));
import { ArrowDownRight, ArrowUpRight, PiggyBank, CalendarClock, Users, Lightbulb, Target, ChevronRight } from 'lucide-react';
import type { SelfProps } from './selfTypes';
import { card } from './selfTypes';
import { QuickAdd } from './QuickAdd';
import { DailyBudgetCard } from './DailyBudgetCard';
import { UpiAutoSetupCard } from './UpiAutoCapture';
import { ShopUpgradeCard } from './ShopUpgradeCard';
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
import { useL, useLang } from '../../lib/i18n';
import { categoryLabel } from '../../lib/categoryLabels';

export const SelfHome: React.FC<SelfProps> = (props) => {
  const { profile, transactions, self, actions, goTo } = props;
  const L = useL();
  const lang = useLang();
  const now = new Date();
  const month = selfMonthSummary(transactions, monthKeyOf(now));
  const balances = useMemo(() => contactBalances(transactions), [transactions]);
  const ld = lenaDenaTotals(balances);
  const due = dueBills(self.bills, now);
  const budgets = budgetRows(self.budgets, month);
  const tips = selfInsights(transactions, self.budgets, self.bills, now, lang);
  const kName = L('Kharcha', 'Spent', 'ख़र्चा');
  const aName = L('Aamdani', 'Income', 'आमदनी');
  const trend = selfTrend(transactions, 6, now).map((t) => ({ label: t.label, [kName]: t.expense / 100, [aName]: t.income / 100 }) as Record<string, string | number>);
  const hasTrend = trend.some((t) => t[kName] || t[aName]);

  const tile = (label: string, value: string, sub: string, tone: string, icon: React.ReactNode, onClick?: () => void) => (
    <button onClick={onClick} className={`${card} text-left !p-4 hover:border-emerald-300 transition-colors`}>
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs font-semibold text-muted">{label}</span>
        <span className={`w-8 h-8 rounded-xl flex items-center justify-center ${tone}`}>{icon}</span>
      </div>
      <div className="text-xl font-black text-brand-900">{value}</div>
      <div className="text-[11px] text-muted">{sub}</div>
    </button>
  );

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-black text-brand-900">{L('Namaste', 'Hello', 'नमस्ते')}{profile.owner ? `, ${profile.owner}` : ''} 🙏</h2>
        <p className="text-xs text-muted">{L('Aapka apna hisaab', 'Your own money', 'आपका अपना हिसाब')} • {monthLabel(month.month, lang)} • {L('sirf aapko dikhta hai', 'only you can see it', 'सिर्फ़ आपको दिखता है')}</p>
      </div>

      <UpiAutoSetupCard />
      <DailyBudgetCard {...props} />

      <QuickAdd self={self} actions={actions} addTransaction={props.addTransaction} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {tile(L('Is mahine kharcha', 'Spent this month', 'इस महीने ख़र्चा'), formatPaise(month.expense_paise), `${month.count} ${L('entries', 'entries', 'एंट्री')}`, 'bg-rose-50 text-rose-600', <ArrowUpRight className="w-4 h-4" />, () => goTo('money'))}
        {tile(aName, formatPaise(month.income_paise), L('Salary, kiraya...', 'Salary, rent...', 'सैलरी, किराया...'), 'bg-emerald-50 text-emerald-700', <ArrowDownRight className="w-4 h-4" />, () => goTo('money'))}
        {tile(
          month.savings_paise >= 0 ? L('Bachat', 'Savings', 'बचत') : L('Zyada kharcha', 'Overspent', 'ज़्यादा ख़र्चा'),
          formatPaise(Math.abs(month.savings_paise)),
          month.income_paise ? L('aamdani − kharcha', 'income − spending', 'आमदनी − ख़र्चा') : L('Aamdani bhi likhein', 'Add your income too', 'आमदनी भी लिखें'),
          month.savings_paise >= 0 ? 'bg-indigo-50 text-indigo-600' : 'bg-amber-50 text-amber-700',
          <PiggyBank className="w-4 h-4" />,
          () => goTo('report'),
        )}
        {tile(L('Lena / Dena', 'To get / To give', 'लेना / देना'), `${formatPaise(ld.lena_paise)} / ${formatPaise(ld.dena_paise)}`, L('dost-rishtedaar', 'friends & family', 'दोस्त-रिश्तेदार'), 'bg-amber-50 text-amber-700', <Users className="w-4 h-4" />, () => goTo('lenadena'))}
      </div>

      {/* Bills due */}
      <div className={card}>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-extrabold text-ink flex items-center gap-1.5">
            <CalendarClock className="w-4 h-4 text-brand" /> {L('Aane wale bills', 'Upcoming bills', 'आने वाले बिल')}
          </h3>
          <button onClick={() => goTo('bills')} className="text-xs font-bold text-brand flex items-center">{L('Sab', 'All', 'सब')} <ChevronRight className="w-3.5 h-3.5" /></button>
        </div>
        {due.length === 0 ? (
          <p className="text-xs text-gray-400 italic">
            {self.bills.length
              ? L('Agle 7 din mein koi bill nahi. 👍', 'No bills in the next 7 days. 👍', 'अगले 7 दिन में कोई बिल नहीं। 👍')
              : L('Rent, bijli, EMI, school fees jod dein — date aane par yahan yaad dilayenge.', 'Add rent, electricity, EMI, school fees — we will remind you here when due.', 'किराया, बिजली, EMI, स्कूल फ़ीस जोड़ें — तारीख़ आने पर यहाँ याद दिलाएँगे।')}
          </p>
        ) : (
          <div className="space-y-2">
            {due.slice(0, 4).map(({ bill, state, days }) => (
              <div key={bill.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-gray-50 border border-gray-100 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-ink truncate">{bill.title}</p>
                  <p className={`text-[10px] font-bold ${state === 'overdue' ? 'text-rose-600' : state === 'today' ? 'text-amber-700' : 'text-muted'}`}>
                    {state === 'overdue' ? L(`${-days} din pehle due tha`, `${-days} days overdue`, `${-days} दिन पहले देय था`) : state === 'today' ? L('Aaj due', 'Due today', 'आज देय') : L(`${days} din mein`, `in ${days} days`, `${days} दिन में`)} • {formatPaise(bill.amount_paise)}
                  </p>
                </div>
                <button
                  onClick={() => confirm(L(`${bill.title} ${formatPaise(bill.amount_paise)} pay kar diya? Kharche mein likh jayega.`, `Paid ${bill.title} ${formatPaise(bill.amount_paise)}? It will be added to expenses.`, `${bill.title} ${formatPaise(bill.amount_paise)} चुका दिया? ख़र्चे में लिख जाएगा।`)) && actions.payBill(bill.id)}
                  className="px-3 py-1.5 rounded-lg bg-wa text-brand-900 font-bold shrink-0"
                >
                  {L('Pay kiya', 'Paid', 'चुका दिया')}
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
            <Lightbulb className="w-4 h-4" /> {L('Dhyaan dein', 'Heads up', 'ध्यान दें')}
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
            <h3 className="text-sm font-extrabold text-ink">{L('Budget', 'Budget', 'बजट')}</h3>
            <button onClick={() => goTo('plan')} className="text-xs font-bold text-brand">{L('Set karein', 'Set', 'सेट करें')}</button>
          </div>
          {budgets.length === 0 ? (
            <p className="text-xs text-gray-400 italic">{L('Har category ka mahine ka budget rakhein — 80% hone par chetavni milegi.', 'Set a monthly budget per category — you get a warning at 80%.', 'हर श्रेणी का महीने का बजट रखें — 80% होने पर चेतावनी मिलेगी।')}</p>
          ) : (
            <div className="space-y-2">
              {budgets.slice(0, 5).map((b) => (
                <div key={b.category} className="text-xs">
                  <div className="flex justify-between">
                    <span className="font-semibold">{categoryLabel(b.category, lang)}</span>
                    <span className={b.state === 'over' ? 'text-rose-600 font-bold' : b.state === 'near' ? 'text-amber-700 font-bold' : ''}>
                      {formatPaise(b.spent_paise)} / {formatPaise(b.limit_paise)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                    <div className={`h-full rounded-full ${b.state === 'over' ? 'bg-rose-500' : b.state === 'near' ? 'bg-amber-500' : 'bg-wa'}`} style={{ width: `${Math.min(100, b.pct)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Goals */}
        <div className={card}>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-extrabold text-ink flex items-center gap-1.5">
              <Target className="w-4 h-4 text-brand" /> {L('Bachat goals', 'Savings goals', 'बचत लक्ष्य')}
            </h3>
            <button onClick={() => goTo('plan')} className="text-xs font-bold text-brand">{L('Dekhein', 'View', 'देखें')}</button>
          </div>
          {self.goals.length === 0 ? (
            <p className="text-xs text-gray-400 italic">{L('Jaise "Bike ₹60,000" ya "Bachchon ki fees" — har mahine kitna bachana hai, app batayega.', 'Like "Bike ₹60,000" or "Kids\' fees" — the app tells you how much to save each month.', 'जैसे "बाइक ₹60,000" या "बच्चों की फ़ीस" — हर महीने कितना बचाना है, ऐप बताएगा।')}</p>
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
        <h3 className="text-sm font-extrabold text-ink mb-2">{L('Pichle 6 mahine', 'Last 6 months', 'पिछले 6 महीने')}</h3>
        {hasTrend ? (
          <div className="h-56 text-xs">
            <React.Suspense fallback={<div className="h-full w-full rounded-xl bg-surface-2 animate-pulse" />}>
              <BarsChart
                data={trend as unknown as Array<Record<string, string | number>>}
                margin={{ top: 5, right: 5, left: -10, bottom: 0 }}
                format={(v) => formatPaise(Math.round(v * 100))}
                bars={[
                  { key: aName, fill: '#25D366', radius: [4, 4, 0, 0] },
                  { key: kName, fill: '#E4572E', radius: [4, 4, 0, 0] },
                ]}
              />
            </React.Suspense>
          </div>
        ) : (
          <p className="text-xs text-gray-400 italic">{L('Kharcha aur aamdani likhna shuru karein, yahan graph dikhega.', 'Start noting spending and income to see the graph here.', 'ख़र्चा और आमदनी लिखना शुरू करें, यहाँ ग्राफ़ दिखेगा।')}</p>
        )}
      </div>
      {props.personalOnly && <ShopUpgradeCard className="lg:hidden" />}
    </div>
  );
};
