/**
 * The Self (apna) space: the owner's own money — kharcha, aamdani, lena-dena, bills & EMI, budget,
 * bachat goals and reports. Completely separate from the shop's numbers.
 */
import React, { useState } from 'react';
import { Home, Wallet, Users, CalendarClock, Target, PieChart } from 'lucide-react';
import type { SelfProps, SelfTab } from './selfTypes';
import { SelfHome } from './SelfHome';
import { SelfMoney } from './SelfMoney';
import { LenaDena } from './LenaDena';
import { SelfBills } from './SelfBills';
import { SelfPlan } from './SelfPlan';
import { SelfReport } from './SelfReport';
import { dueBills } from '../../lib/selfFinance';

const TABS: Array<{ id: SelfTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'money', label: 'Kharcha', icon: Wallet },
  { id: 'lenadena', label: 'Lena-Dena', icon: Users },
  { id: 'bills', label: 'Bills', icon: CalendarClock },
  { id: 'plan', label: 'Budget', icon: Target },
  { id: 'report', label: 'Report', icon: PieChart },
];

export const SelfApp: React.FC<Omit<SelfProps, 'goTo'>> = (props) => {
  const [tab, setTab] = useState<SelfTab>('home');
  const due = dueBills(props.self.bills).length;
  const goTo = (t: SelfTab) => {
    setTab(t);
    window.scrollTo({ top: 0 });
  };
  const p: SelfProps = { ...props, goTo };

  return (
    <div className="flex-1 flex max-w-7xl w-full mx-auto">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex flex-col w-64 bg-white border-r border-emerald-100 p-4 shrink-0 h-[calc(100vh-4rem)] sticky top-16">
        <div className="mb-5 p-4 rounded-2xl bg-gradient-to-br from-indigo-900 to-indigo-600 text-white">
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-200">Apna hisaab</p>
          <p className="text-xs text-indigo-100 mt-1">Ghar ka kharcha, bachat aur lena-dena. Dukaan ke hisaab se bilkul alag.</p>
        </div>
        <nav className="space-y-1.5">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => goTo(t.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-semibold ${
                  active ? 'bg-indigo-50 text-indigo-900 font-bold' : 'text-[#5F7A6E] hover:bg-[#F2F8F5]'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'text-indigo-600' : ''}`} />
                <span className="flex-1 text-left">{t.label}</span>
                {t.id === 'bills' && due > 0 && <span className="text-[10px] font-black bg-rose-500 text-white rounded-full px-1.5">{due}</span>}
              </button>
            );
          })}
        </nav>
      </aside>

      <main className="flex-1 px-3 sm:px-6 py-4 lg:py-6 pb-24 lg:pb-12 min-w-0">
        <div className="max-w-4xl mx-auto">
          {tab === 'home' && <SelfHome {...p} />}
          {tab === 'money' && <SelfMoney {...p} />}
          {tab === 'lenadena' && <LenaDena {...p} />}
          {tab === 'bills' && <SelfBills {...p} />}
          {tab === 'plan' && <SelfPlan {...p} />}
          {tab === 'report' && <SelfReport {...p} />}
        </div>
      </main>

      {/* Mobile bottom bar */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-indigo-100 px-1">
        <div className="max-w-md mx-auto flex items-center h-16">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button key={t.id} onClick={() => goTo(t.id)} className={`relative flex-1 flex flex-col items-center py-1 ${active ? 'text-indigo-900 font-bold' : 'text-[#5F7A6E]'}`}>
                <Icon className={`w-5 h-5 ${active ? 'text-indigo-600' : ''}`} />
                <span className="text-[10px] mt-0.5">{t.label}</span>
                {t.id === 'bills' && due > 0 && <span className="absolute top-0 right-3 text-[9px] font-black bg-rose-500 text-white rounded-full px-1">{due}</span>}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
