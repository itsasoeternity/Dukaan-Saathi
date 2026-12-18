import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, FileSpreadsheet } from 'lucide-react';
import type { SelfProps } from './selfTypes';
import { card } from './selfTypes';
import { monthKeyOf, monthLabel, selfMonthSummary, shiftMonth } from '../../lib/selfFinance';
import { formatPaise } from '../../lib/money';
import { downloadBlob } from '../../lib/pdf';
import { useL, useLang } from '../../lib/i18n';
import { categoryLabel } from '../../lib/categoryLabels';

const COLORS = ['#1F7A5C', '#25D366', '#F5A623', '#E4572E', '#4F46E5', '#0EA5E9', '#A855F7', '#64748B', '#DB2777', '#84CC16', '#94A3B8'];

/** Month report: income, spending, savings, where the money went. Excel download for the full history. */
export const SelfReport: React.FC<SelfProps> = ({ profile, transactions, self }) => {
  const L = useL();
  const lang = useLang();
  const [month, setMonth] = useState(monthKeyOf(new Date()));
  const [busy, setBusy] = useState(false);
  const s = selfMonthSummary(transactions, month);
  const prev = selfMonthSummary(transactions, shiftMonth(month, -1));
  const isCurrent = month >= monthKeyOf(new Date());

  const excel = async () => {
    setBusy(true);
    try {
      const { buildSelfWorkbook } = await import('../../lib/excel');
      downloadBlob(await buildSelfWorkbook({ ownerName: profile.owner, transactions, self }), `apna-hisaab-${new Date().toISOString().slice(0, 10)}.xlsx`);
    } finally {
      setBusy(false);
    }
  };

  const delta = (a: number, b: number) => (b > 0 ? `${a >= b ? '+' : '−'}${Math.round((Math.abs(a - b) * 100) / b)}% ${L('pichle mahine se', 'vs last month', 'पिछले महीने से')}` : '');

  return (
    <div className="space-y-4">
      <div className={`${card} flex items-center justify-between`}>
        <button onClick={() => setMonth(shiftMonth(month, -1))} className="p-2 rounded-lg hover:bg-gray-100" aria-label={L('Pichla mahina', 'Previous month', 'पिछला महीना')}>
          <ChevronLeft className="w-4 h-4" />
        </button>
        <h3 className="text-sm font-extrabold text-brand-900">{monthLabel(month, lang)}</h3>
        <button onClick={() => setMonth(shiftMonth(month, 1))} disabled={isCurrent} className="p-2 rounded-lg hover:bg-gray-100 disabled:opacity-30" aria-label={L('Agla mahina', 'Next month', 'अगला महीना')}>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-3 text-center">
        {[
          [L('Aamdani', 'Income', 'आमदनी'), s.income_paise, 'text-emerald-700', delta(s.income_paise, prev.income_paise)],
          [L('Kharcha', 'Spent', 'ख़र्चा'), s.expense_paise, 'text-rose-600', delta(s.expense_paise, prev.expense_paise)],
          [s.savings_paise >= 0 ? L('Bachat', 'Saved', 'बचत') : L('Ghata', 'Shortfall', 'घाटा'), Math.abs(s.savings_paise), s.savings_paise >= 0 ? 'text-indigo-600' : 'text-amber-700', s.income_paise ? `${Math.round((s.savings_paise * 100) / s.income_paise)}% ${L('aamdani ka', 'of income', 'आमदनी का')}` : ''],
        ].map(([label, v, tone, sub]) => (
          <div key={label as string} className={`${card} !p-3`}>
            <p className="text-[11px] text-muted font-semibold">{label}</p>
            <p className={`text-lg font-black ${tone}`}>{formatPaise(v as number)}</p>
            <p className="text-[10px] text-gray-500">{sub}</p>
          </div>
        ))}
      </div>

      <div className={card}>
        <h3 className="text-sm font-extrabold text-ink mb-3">{L('Paisa kahan gaya', 'Where the money went', 'पैसा कहाँ गया')}</h3>
        {s.by_category.length === 0 ? (
          <p className="text-xs text-gray-400 italic">{L('Is mahine koi kharcha nahi likha.', 'No spending noted this month.', 'इस महीने कोई ख़र्चा नहीं लिखा।')}</p>
        ) : (
          <>
            <div className="flex h-4 rounded-full overflow-hidden mb-3">
              {s.by_category.map((c, i) => (
                <div key={c.category} style={{ width: `${(c.paise * 100) / s.expense_paise}%`, background: COLORS[i % COLORS.length] }} title={categoryLabel(c.category, lang)} />
              ))}
            </div>
            <div className="space-y-1.5">
              {s.by_category.map((c, i) => {
                const before = prev.by_category.find((p) => p.category === c.category)?.paise ?? 0;
                return (
                  <div key={c.category} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                      <span className="font-semibold">{categoryLabel(c.category, lang)}</span>
                    </span>
                    <span>
                      <b>{formatPaise(c.paise)}</b> <span className="text-gray-400">({Math.round((c.paise * 100) / s.expense_paise)}%)</span>
                      {before > 0 && <span className={`ml-1 text-[10px] ${c.paise > before ? 'text-rose-600' : 'text-emerald-700'}`}>{c.paise > before ? '▲' : '▼'}</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      <button onClick={excel} disabled={busy} className="w-full py-3 rounded-2xl bg-white border border-line-strong text-brand-900 text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50">
        <FileSpreadsheet className="w-4 h-4 text-brand" /> {busy ? L('Ban rahi hai...', 'Preparing...', 'बन रही है...') : L('Poora hisaab Excel mein (12 mahine)', 'Full record in Excel (12 months)', 'पूरा हिसाब Excel में (12 महीने)')}
      </button>
    </div>
  );
};
