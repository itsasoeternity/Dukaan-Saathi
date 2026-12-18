import React, { useState } from 'react';
import { Home, BookOpen, Mic, Package, TrendingUp, Settings, BellRing, Sparkles, ReceiptText, MoreHorizontal, PanelLeftClose, PanelLeftOpen, LayoutGrid } from 'lucide-react';
import { Language } from '../../types';
import { translations } from '../../utils/translations';
import { pick } from '../../lib/i18n';

export type NavTab = 'home' | 'khata' | 'assistant' | 'bills' | 'stock' | 'reminders' | 'insights' | 'tools' | 'settings';

type NavItem = { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> };

const COLLAPSE_KEY = 'dukaan_saathi_sidebar_collapsed';

const MobileTab: React.FC<{ item: NavItem; active: boolean; onClick: () => void }> = ({ item, active, onClick }) => {
  const Icon = item.icon;
  return (
    <button onClick={onClick} aria-current={active ? 'page' : undefined} className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl ${active ? 'text-brand-900' : 'text-muted'}`}>
      <span className={`flex items-center justify-center w-12 h-7 rounded-full transition-colors ${active ? 'bg-brand-50' : ''}`}>
        <Icon className={`w-5 h-5 ${active ? 'text-brand' : ''}`} />
      </span>
      <span className={`text-[10px] ${active ? 'font-bold' : 'font-medium'}`}>{item.label}</span>
    </button>
  );
};

interface NavigationProps {
  currentTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  language: Language;
  onQuickMicPress: () => void;
  isRecording?: boolean;
  /** false for service businesses: the Stock tab lists services. */
  hasStock?: boolean;
  /** Example sentence for the voice card (depends on the business type). */
  voiceExample?: [string, string, string];
}

export const Navigation: React.FC<NavigationProps> = ({ currentTab, onTabChange, language, onQuickMicPress, isRecording = false, hasStock = true, voiceExample }) => {
  const t = translations[language].tabs;
  const L = (h: string, e: string, hi?: string) => pick(language, h, e, hi);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggle = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
      } catch {
        // ignore
      }
      return !c;
    });

  const stockLabel = hasStock ? t.stock : L('Services', 'Services', 'सेवाएँ');
  const billItem: NavItem = { id: 'bills', label: L('Bill', 'Bills', 'बिल'), icon: ReceiptText };
  const groups: Array<{ title: string; items: NavItem[] }> = [
    {
      title: L('Roz ka kaam', 'Daily', 'रोज़ का काम'),
      items: [
        { id: 'home', label: t.home, icon: Home },
        { id: 'khata', label: t.khata, icon: BookOpen },
        billItem,
        { id: 'stock', label: stockLabel, icon: Package },
      ],
    },
    {
      title: L('Badhao', 'Grow', 'बढ़ाओ'),
      items: [
        { id: 'reminders', label: L('Reminder', 'Reminders', 'रिमाइंडर'), icon: BellRing },
        { id: 'insights', label: t.insights, icon: TrendingUp },
        { id: 'tools', label: L('Saathi Tools', 'Saathi Tools', 'साथी टूल्स'), icon: LayoutGrid },
        { id: 'assistant', label: L('Saathi AI Chat', 'Saathi AI Chat', 'साथी एआई चैट'), icon: Sparkles },
      ],
    },
    { title: '', items: [{ id: 'settings', label: t.settings, icon: Settings }] },
  ];
  const moreItems: NavItem[] = [
    { id: 'stock', label: stockLabel, icon: Package },
    { id: 'tools', label: L('Saathi Tools', 'Saathi Tools', 'साथी टूल्स'), icon: LayoutGrid },
    { id: 'reminders', label: L('Reminder', 'Reminders', 'रिमाइंडर'), icon: BellRing },
    { id: 'insights', label: t.insights, icon: TrendingUp },
    { id: 'assistant', label: L('Saathi Chat', 'Saathi Chat', 'साथी चैट'), icon: Sparkles },
    { id: 'settings', label: t.settings, icon: Settings },
  ];
  const voice = () => {
    onTabChange('assistant');
    onQuickMicPress();
  };

  return (
    <>
      {/* Desktop sidebar, collapsible */}
      <aside
        className={`hidden lg:flex flex-col bg-white border-r border-line shrink-0 h-[calc(100vh-4rem)] sticky top-16 transition-[width] duration-200 ${collapsed ? 'w-[76px] px-3 py-4' : 'w-64 p-4'}`}
        aria-label={L('Menu', 'Main menu', 'मेनू')}
      >
        {/* Voice CTA */}
        {collapsed ? (
          <button
            onClick={voice}
            className={`mx-auto mb-4 w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-md ${isRecording ? 'bg-rose-500 animate-pulse' : 'bg-gradient-to-br from-brand-900 to-brand'}`}
            title={L('Bolkar entry', 'Add by voice', 'बोलकर एंट्री')}
            aria-label={L('Bolkar entry', 'Add by voice', 'बोलकर एंट्री')}
          >
            <Mic className="w-5 h-5" />
          </button>
        ) : (
          <div className="mb-5 p-4 rounded-2xl ds-hero overflow-hidden">
            <div className="absolute -right-6 -top-6 w-24 h-24 rounded-full bg-white/10 pointer-events-none" />
            <div className="flex items-center gap-2 mb-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-brand-400 animate-pulse" />
              <span className="text-[11px] font-bold text-white/80 uppercase tracking-wider">{L('AI voice khata', 'AI voice ledger', 'एआई वॉइस खाता')}</span>
            </div>
            <p className="text-xs text-white/85 mb-3 leading-relaxed">
              {voiceExample
                ? L(...voiceExample)
                : L('"Sharma ji ko 500 udhaar" boliye — khata turant update.', 'Say "Sharma ji ko 500 udhaar" — the ledger updates instantly.', '"शर्मा जी को 500 उधार" बोलिए — खाता तुरंत अपडेट।')}
            </p>
            <button
              onClick={voice}
              className={`w-full py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-colors ${isRecording ? 'bg-rose-500 text-white animate-pulse' : 'bg-white text-brand-900 hover:bg-brand-50'}`}
            >
              <Mic className="w-4 h-4" />
              {isRecording ? L('Sun raha hoon...', 'Listening...', 'सुन रहा हूँ...') : L('Bolkar entry karein', 'Add by voice', 'बोलकर एंट्री करें')}
            </button>
          </div>
        )}

        <nav className="flex-1 overflow-y-auto no-scrollbar space-y-4">
          {groups.map((g, gi) => (
            <div key={gi}>
              {g.title && !collapsed && <p className="ds-eyebrow px-3 mb-1.5">{g.title}</p>}
              {g.title === '' && <div className="border-t border-line mb-3" />}
              <div className="space-y-0.5">
                {g.items.map((item) => {
                  const Icon = item.icon;
                  const active = currentTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => onTabChange(item.id)}
                      aria-current={active ? 'page' : undefined}
                      title={collapsed ? item.label : undefined}
                      className={`group relative w-full flex items-center gap-3 rounded-xl text-sm transition-colors ${collapsed ? 'justify-center h-11' : 'px-3 py-2.5'} ${
                        active ? 'bg-brand-50 text-brand-900 font-bold' : 'text-muted font-medium hover:text-ink hover:bg-surface-2'
                      }`}
                    >
                      {active && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-brand" aria-hidden="true" />}
                      <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-brand' : 'text-muted group-hover:text-ink'}`} />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <button
          onClick={toggle}
          className={`mt-3 flex items-center gap-2 rounded-xl text-xs font-semibold text-muted hover:text-ink hover:bg-surface-2 ${collapsed ? 'justify-center h-10' : 'px-3 py-2'}`}
          aria-label={collapsed ? L('Menu kholo', 'Expand menu', 'मेनू खोलें') : L('Menu chhota karo', 'Collapse menu', 'मेनू छोटा करें')}
          title={collapsed ? L('Menu kholo', 'Expand menu', 'मेनू खोलें') : undefined}
        >
          {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          {!collapsed && L('Menu chhota karo', 'Collapse', 'छोटा करें')}
        </button>
      </aside>

      {/* Mobile: "More" sheet */}
      {isMoreOpen && (
        <div className="lg:hidden fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px]" onClick={() => setIsMoreOpen(false)}>
          <div className="absolute bottom-20 left-0 right-0 mx-3 bg-white rounded-3xl shadow-2xl p-3 grid grid-cols-3 gap-2 ds-fade-in" onClick={(e) => e.stopPropagation()} role="menu">
            {moreItems.map((item) => {
              const Icon = item.icon;
              const active = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  role="menuitem"
                  onClick={() => {
                    onTabChange(item.id);
                    setIsMoreOpen(false);
                  }}
                  className={`flex flex-col items-center gap-1.5 p-3 rounded-2xl text-xs font-semibold ${active ? 'bg-brand-50 text-brand-900' : 'text-ink hover:bg-surface-2'}`}
                >
                  <span className={`w-10 h-10 rounded-xl flex items-center justify-center ${active ? 'bg-white text-brand' : 'bg-surface-2 text-muted'}`}>
                    <Icon className="w-5 h-5" />
                  </span>
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Mobile bottom bar: 4 most used + mic */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-line shadow-[0_-6px_20px_rgba(15,42,34,0.06)] px-2 pb-safe" aria-label={L('Menu', 'Main menu', 'मेनू')}>
        <div className="max-w-md mx-auto flex items-center justify-between relative h-16">
          <MobileTab item={groups[0].items[0]} active={currentTab === 'home'} onClick={() => onTabChange('home')} />
          <MobileTab item={groups[0].items[1]} active={currentTab === 'khata'} onClick={() => onTabChange('khata')} />
          <div className="flex-1 flex justify-center">
            <button
              onClick={voice}
              className={`-mt-8 w-14 h-14 rounded-2xl flex items-center justify-center shadow-[0_10px_24px_-6px_rgba(6,78,59,0.5)] ring-4 ring-white text-white ${isRecording ? 'bg-rose-500 animate-pulse' : 'bg-gradient-to-br from-brand-900 to-brand'}`}
              aria-label={L('Bolkar entry', 'Add by voice', 'बोलकर एंट्री')}
            >
              <Mic className="w-6 h-6" />
            </button>
          </div>
          <MobileTab item={billItem} active={currentTab === 'bills'} onClick={() => onTabChange('bills')} />
          <MobileTab
            item={{ id: 'settings', label: L('Aur', 'More', 'और'), icon: MoreHorizontal }}
            active={isMoreOpen || moreItems.some((m) => m.id === currentTab)}
            onClick={() => setIsMoreOpen((v) => !v)}
          />
        </div>
      </nav>
    </>
  );
};
