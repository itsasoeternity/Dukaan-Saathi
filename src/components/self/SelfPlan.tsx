/** Budgets per category and savings goals. */
import React, { useState } from 'react';
import { Target, Plus, Trash2 } from 'lucide-react';
import type { SelfProps } from './selfTypes';
import { card, inputCls } from './selfTypes';
import { budgetRows, goalProgress, monthKeyOf, selfMonthSummary } from '../../lib/selfFinance';
import { formatPaise, paiseToUpiAmount, parseRupeeInput } from '../../lib/money';
import { SELF_CATEGORIES } from '../khata/ExpenseBook';
import { localeOf, useL, useLang } from '../../lib/i18n';
import { categoryLabel } from '../../lib/categoryLabels';

export const SelfPlan: React.FC<SelfProps> = ({ transactions, self, actions }) => {
  const L = useL();
  const lang = useLang();
  const month = selfMonthSummary(transactions, monthKeyOf(new Date()));
  const rows = new Map(budgetRows(self.budgets, month).map((r) => [r.category, r]));
  const spent = new Map(month.by_category.map((c) => [c.category, c.paise]));
  const totalBudget = Object.values(self.budgets).reduce((a, b) => a + b, 0);
  const [goal, setGoal] = useState<{ title: string; target: string; deadline: string } | null>(null);

  return (
    <div className="space-y-4">
      <div className={card}>
        <div className="flex items-center justify-between mb-1">
          <h3 className="text-sm font-extrabold text-ink">{L('Mahine ka budget', 'Monthly budget', 'महीने का बजट')}</h3>
          <span className="text-xs text-muted">
            {L('Kul', 'Total', 'कुल')} {formatPaise(totalBudget)} • {L('kharch', 'spent', 'ख़र्च')} {formatPaise(month.expense_paise)}
          </span>
        </div>
        <p className="text-[11px] text-muted mb-3">{L('Category ke saamne rashi likhein. 80% hone par Home par chetavni aayegi. Khali = koi budget nahi.', 'Enter an amount next to a category. You get a warning on Home at 80%. Blank = no budget.', 'श्रेणी के सामने राशि लिखें। 80% होने पर होम पर चेतावनी आएगी। ख़ाली = कोई बजट नहीं।')}</p>
        <div className="space-y-2">
          {SELF_CATEGORIES.map((cat) => {
            const r = rows.get(cat);
            const used = spent.get(cat) ?? 0;
            return (
              <div key={cat} className="grid grid-cols-12 gap-2 items-center text-xs">
                <span className="col-span-5 font-semibold text-ink truncate">{categoryLabel(cat, lang)}</span>
                <input
                  inputMode="decimal"
                  defaultValue={self.budgets[cat] ? paiseToUpiAmount(self.budgets[cat]) : ''}
                  onBlur={(e) => actions.setBudget(cat, e.target.value.trim() ? parseRupeeInput(e.target.value) : null)}
                  placeholder={`₹ ${L('budget', 'budget', 'बजट')}`}
                  className={`${inputCls} col-span-3 !p-2`}
                  aria-label={`${categoryLabel(cat, lang)} ${L('budget', 'budget', 'बजट')}`}
                />
                <div className="col-span-4">
                  <div className="flex justify-between text-[10px]">
                    <span>{formatPaise(used)}</span>
                    {r && <span className={r.state === 'over' ? 'text-rose-600 font-bold' : r.state === 'near' ? 'text-amber-700 font-bold' : 'text-gray-500'}>{r.pct}%</span>}
                  </div>
                  <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden">
                    {r && <div className={`h-full ${r.state === 'over' ? 'bg-rose-500' : r.state === 'near' ? 'bg-amber-500' : 'bg-wa'}`} style={{ width: `${Math.min(100, r.pct)}%` }} />}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className={card}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-extrabold text-ink flex items-center gap-1.5">
            <Target className="w-4 h-4 text-brand" /> {L('Bachat goals', 'Savings goals', 'बचत लक्ष्य')}
          </h3>
          <button onClick={() => setGoal({ title: '', target: '', deadline: '' })} className="px-3 py-1.5 rounded-xl bg-brand-900 text-white text-xs font-bold flex items-center gap-1">
            <Plus className="w-3.5 h-3.5" /> {L('Naya goal', 'New goal', 'नया लक्ष्य')}
          </button>
        </div>
        {goal && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const t = parseRupeeInput(goal.target);
              if (!goal.title.trim() || !t) return;
              actions.saveGoal({ title: goal.title.trim(), target_paise: t, deadline: goal.deadline || null });
              setGoal(null);
            }}
            className="grid grid-cols-1 sm:grid-cols-4 gap-2 mb-3 p-3 rounded-2xl bg-canvas text-xs"
          >
            <input autoFocus value={goal.title} onChange={(e) => setGoal({ ...goal, title: e.target.value })} placeholder={L('Kis liye? (Bike, fees...)', 'For what? (Bike, fees...)', 'किसलिए? (बाइक, फ़ीस...)')} className={inputCls} />
            <input inputMode="decimal" value={goal.target} onChange={(e) => setGoal({ ...goal, target: e.target.value })} placeholder={`₹ ${L('Target', 'Target', 'लक्ष्य')}`} className={inputCls} />
            <input type="date" value={goal.deadline} onChange={(e) => setGoal({ ...goal, deadline: e.target.value })} className={inputCls} aria-label={L('Kab tak (optional)', 'By when (optional)', 'कब तक (वैकल्पिक)')} />
            <button type="submit" className="rounded-xl bg-brand-900 text-white font-bold py-2">{L('Save', 'Save', 'सेव करें')}</button>
          </form>
        )}
        {self.goals.length === 0 && !goal && <p className="text-xs text-gray-400 italic">{L('Koi goal nahi. Kuch bachana hai? Goal banayein.', 'No goals. Saving for something? Create a goal.', 'कोई लक्ष्य नहीं। कुछ बचाना है? लक्ष्य बनाएँ।')}</p>}
        <div className="space-y-3">
          {self.goals.map((g) => {
            const p = goalProgress(g);
            return (
              <div key={g.id} className="p-3 rounded-2xl bg-gray-50 border border-gray-100 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-ink">{g.title}</span>
                  <button onClick={() => confirm(L('Goal hatayein?', 'Delete this goal?', 'लक्ष्य हटाएँ?')) && actions.deleteGoal(g.id)} className="p-1 text-gray-300 hover:text-rose-600" aria-label={L('Goal hatayein', 'Delete goal', 'लक्ष्य हटाएँ')}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="h-2.5 rounded-full bg-gray-200 overflow-hidden">
                  <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${p.pct}%` }} />
                </div>
                <div className="flex justify-between text-[11px]">
                  <span>{formatPaise(g.saved_paise)} {L('jama', 'saved', 'जमा')} ({p.pct}%)</span>
                  <span>{L('baaki', 'left', 'बाकी')} {formatPaise(p.left_paise)}</span>
                </div>
                {p.per_month_paise && (
                  <p className="text-[11px] text-indigo-700 font-bold">
                    {(() => {
                      const by = new Date(g.deadline!).toLocaleDateString(localeOf(lang), { month: 'short', year: 'numeric' });
                      const per = formatPaise(p.per_month_paise);
                      return L(`${by} tak ke liye har mahine ~${per} bachayein.`, `Save ~${per} a month to reach it by ${by}.`, `${by} तक के लिए हर महीने ~${per} बचाएँ।`);
                    })()}
                  </p>
                )}
                <div className="flex gap-1.5">
                  <button
                    onClick={() => {
                      const v = prompt(L('Kitna jama kiya?', 'How much did you add?', 'कितना जमा किया?'));
                      const n = v ? parseRupeeInput(v) : null;
                      if (n) actions.addToGoal(g.id, n);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold"
                  >
                    + {L('Jama kiya', 'Add', 'जमा किया')}
                  </button>
                  <button
                    onClick={() => {
                      const v = prompt(L('Kitna nikala?', 'How much did you take out?', 'कितना निकाला?'));
                      const n = v ? parseRupeeInput(v) : null;
                      if (n) actions.addToGoal(g.id, -n);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white border border-gray-200 font-bold"
                  >
                    − {L('Nikala', 'Withdraw', 'निकाला')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
