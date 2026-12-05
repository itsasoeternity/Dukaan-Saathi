/** Budgets per category and savings goals. */
import React, { useState } from 'react';
import { Target, Plus, Trash2 } from 'lucide-react';
import type { SelfProps } from './selfTypes';
import { card, inputCls } from './selfTypes';
import { budgetRows, goalProgress, monthKeyOf, selfMonthSummary } from '../../lib/selfFinance';
import { formatPaise, paiseToUpiAmount, parseRupeeInput } from '../../lib/money';
import { SELF_CATEGORIES } from '../khata/ExpenseBook';

export const SelfPlan: React.FC<SelfProps> = ({ transactions, self, actions }) => {
  const month = selfMonthSummary(transactions, monthKeyOf(new Date()));
  const rows = new Map(budgetRows(self.budgets, month).map((r) => [r.category, r]));
  const spent = new Map(month.by_category.map((c) => [c.category, c.paise]));
  const totalBudget = Object.values(self.budgets).reduce((a, b) => a + b, 0);
  const [goal, setGoal] = useState<{ title: string; target: string; deadline: string } | null>(null);

  return (
    <div className="space-y-4">
      <div className={card}>
        <div className="flex items-center justify-between mb-1">
          <h3 className="text-sm font-extrabold text-[#123D31]">Mahine ka budget</h3>
          <span className="text-xs text-[#5F7A6E]">
            Kul {formatPaise(totalBudget)} • kharch {formatPaise(month.expense_paise)}
          </span>
        </div>
        <p className="text-[11px] text-[#5F7A6E] mb-3">Category ke saamne rashi likhein. 80% hone par Home par chetavni aayegi. Khali = koi budget nahi.</p>
        <div className="space-y-2">
          {SELF_CATEGORIES.map((cat) => {
            const r = rows.get(cat);
            const used = spent.get(cat) ?? 0;
            return (
              <div key={cat} className="grid grid-cols-12 gap-2 items-center text-xs">
                <span className="col-span-5 font-semibold text-[#123D31] truncate">{cat}</span>
                <input
                  inputMode="decimal"
                  defaultValue={self.budgets[cat] ? paiseToUpiAmount(self.budgets[cat]) : ''}
                  onBlur={(e) => actions.setBudget(cat, e.target.value.trim() ? parseRupeeInput(e.target.value) : null)}
                  placeholder="₹ budget"
                  className={`${inputCls} col-span-3 !p-2`}
                  aria-label={`${cat} budget`}
                />
                <div className="col-span-4">
                  <div className="flex justify-between text-[10px]">
                    <span>{formatPaise(used)}</span>
                    {r && <span className={r.state === 'over' ? 'text-rose-600 font-bold' : r.state === 'near' ? 'text-amber-700 font-bold' : 'text-gray-500'}>{r.pct}%</span>}
                  </div>
                  <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden">
                    {r && <div className={`h-full ${r.state === 'over' ? 'bg-rose-500' : r.state === 'near' ? 'bg-amber-500' : 'bg-[#25D366]'}`} style={{ width: `${Math.min(100, r.pct)}%` }} />}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className={card}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-extrabold text-[#123D31] flex items-center gap-1.5">
            <Target className="w-4 h-4 text-[#1F7A5C]" /> Bachat goals
          </h3>
          <button onClick={() => setGoal({ title: '', target: '', deadline: '' })} className="px-3 py-1.5 rounded-xl bg-[#0B3D2E] text-white text-xs font-bold flex items-center gap-1">
            <Plus className="w-3.5 h-3.5" /> Naya goal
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
            className="grid grid-cols-1 sm:grid-cols-4 gap-2 mb-3 p-3 rounded-2xl bg-[#F2F8F5] text-xs"
          >
            <input autoFocus value={goal.title} onChange={(e) => setGoal({ ...goal, title: e.target.value })} placeholder="Kis liye? (Bike, fees...)" className={inputCls} />
            <input inputMode="decimal" value={goal.target} onChange={(e) => setGoal({ ...goal, target: e.target.value })} placeholder="₹ Target" className={inputCls} />
            <input type="date" value={goal.deadline} onChange={(e) => setGoal({ ...goal, deadline: e.target.value })} className={inputCls} aria-label="Kab tak (optional)" />
            <button type="submit" className="rounded-xl bg-[#0B3D2E] text-white font-bold py-2">Save</button>
          </form>
        )}
        {self.goals.length === 0 && !goal && <p className="text-xs text-gray-400 italic">Koi goal nahi. Kuch bachana hai? Goal banayein.</p>}
        <div className="space-y-3">
          {self.goals.map((g) => {
            const p = goalProgress(g);
            return (
              <div key={g.id} className="p-3 rounded-2xl bg-gray-50 border border-gray-100 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-[#123D31]">{g.title}</span>
                  <button onClick={() => confirm('Goal hatayein?') && actions.deleteGoal(g.id)} className="p-1 text-gray-300 hover:text-rose-600" aria-label="Goal hatayein">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="h-2.5 rounded-full bg-gray-200 overflow-hidden">
                  <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${p.pct}%` }} />
                </div>
                <div className="flex justify-between text-[11px]">
                  <span>{formatPaise(g.saved_paise)} jama ({p.pct}%)</span>
                  <span>baaki {formatPaise(p.left_paise)}</span>
                </div>
                {p.per_month_paise && (
                  <p className="text-[11px] text-indigo-700 font-bold">
                    {new Date(g.deadline!).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })} tak ke liye har mahine ~{formatPaise(p.per_month_paise)} bachayein.
                  </p>
                )}
                <div className="flex gap-1.5">
                  <button
                    onClick={() => {
                      const v = prompt('Kitna jama kiya?');
                      const n = v ? parseRupeeInput(v) : null;
                      if (n) actions.addToGoal(g.id, n);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold"
                  >
                    + Jama kiya
                  </button>
                  <button
                    onClick={() => {
                      const v = prompt('Kitna nikala?');
                      const n = v ? parseRupeeInput(v) : null;
                      if (n) actions.addToGoal(g.id, -n);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white border border-gray-200 font-bold"
                  >
                    − Nikala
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
