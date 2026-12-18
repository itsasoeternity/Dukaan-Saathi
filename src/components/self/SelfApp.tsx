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
import { ShopUpgradeCard } from './ShopUpgradeCard';
import { useL, type Translate } from '../../lib/i18n';

const tabsFor = (L: Translate): Array<{ id: SelfTab; label: string; icon: React.ComponentType<{ className?: string }> }> => [
  { id: 'home', label: L('Home', 'Home', 'होम'), icon: Home },
  { id: 'money', label: L('Kharcha', 'Money', 'ख़र्चा'), icon: Wallet },
  { id: 'lenadena', label: L('Lena-Dena', 'Lend/Borrow', 'लेना-देना'), icon: Users },
  { id: 'bills', label: L('Bills', 'Bills', 'बिल'), icon: CalendarClock },
  { id: 'plan', label: L('Budget', 'Budget', 'बजट'), icon: Target },
  { id: 'report', label: L('Report', 'Report', 'रिपोर्ट'), icon: PieChart },
];

export const SelfApp: React.FC<Omit<SelfProps, 'goTo'>> = (props) => {
  const L = useL();
  const TABS = tabsFor(L);
  const [tab, setTab] = useState<SelfTab>('home');
  const due = dueBills(props.self.bills).length;
  const goTo = (t: SelfTab) => {
    setTab(t);
    window.scrollTo({ top: 0 });
  };
  const p: SelfProps = { ...props, goTo };

  return (
    <div className="flex-1 flex w-full">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex flex-col w-64 bg-white border-r border-line p-4 shrink-0 h-[calc(100vh-4rem)] sticky top-16">
        <div className="mb-5 p-4 rounded-2xl ds-hero-self">
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-200">{L('Apna hisaab', 'My money', 'अपना हिसाब')}</p>
          <p className="text-xs text-indigo-100 mt-1">{L('Ghar ka kharcha, bachat aur lena-dena. Dukaan ke hisaab se bilkul alag.', 'Home spending, savings and lending. Fully separate from the shop.', 'घर का ख़र्चा, बचत और लेना-देना। दुकान के हिसाब से बिल्कुल अलग।')}</p>
        </div>
        <nav className="space-y-0.5">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => goTo(t.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm ${
                  active ? 'bg-indigo-50 text-indigo-900 font-bold' : 'text-muted font-medium hover:text-ink hover:bg-surface-2'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'text-indigo-600' : ''}`} />
                <span className="flex-1 text-left">{t.label}</span>
                {t.id === 'bills' && due > 0 && <span className="text-[10px] font-black bg-rose-500 text-white rounded-full px-1.5">{due}</span>}
              </button>
            );
          })}
        </nav>
        {props.personalOnly && <ShopUpgradeCard className="mt-auto" />}
      </aside>

      <main id="main" className="flex-1 min-w-0 px-3 sm:px-6 lg:px-8 pt-4 pb-28 lg:py-8">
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
              <button key={t.id} onClick={() => goTo(t.id)} className={`relative flex-1 flex flex-col items-center py-1 ${active ? 'text-indigo-900 font-bold' : 'text-muted'}`}>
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
