import React, { useState } from 'react';
import {
  Home,
  BookOpen,
  Mic,
  Package,
  TrendingUp,
  Settings,
  BellRing,
  Sparkles,
  ReceiptText,
  MoreHorizontal,
} from 'lucide-react';
import { Language } from '../../types';
import { translations } from '../../utils/translations';

export type NavTab = 'home' | 'khata' | 'assistant' | 'bills' | 'stock' | 'reminders' | 'insights' | 'settings';

type NavItem = { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> };

const MobileTab: React.FC<{ item: NavItem; active: boolean; onClick: () => void }> = ({ item, active, onClick }) => {
  const Icon = item.icon;
  return (
    <button onClick={onClick} className={`flex-1 flex flex-col items-center justify-center py-1 ${active ? 'text-[#0B3D2E] font-bold' : 'text-[#5F7A6E]'}`}>
      <Icon className={`w-5 h-5 ${active ? 'text-[#1F7A5C]' : ''}`} />
      <span className="text-[10px] mt-0.5">{item.label}</span>
    </button>
  );
};

interface NavigationProps {
  currentTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  language: Language;
  onQuickMicPress: () => void;
  isRecording?: boolean;
}

export const Navigation: React.FC<NavigationProps> = ({
  currentTab,
  onTabChange,
  language,
  onQuickMicPress,
  isRecording = false,
}) => {
  const t = translations[language].tabs;

  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const billItem: NavItem = { id: 'bills', label: 'Bill', icon: ReceiptText };
  const navItems: NavItem[] = [
    { id: 'home' as NavTab, label: t.home, icon: Home },
    { id: 'khata' as NavTab, label: t.khata, icon: BookOpen },
    billItem,
    { id: 'stock' as NavTab, label: t.stock, icon: Package },
    { id: 'reminders' as NavTab, label: 'Reminders', icon: BellRing },
    { id: 'insights' as NavTab, label: t.insights, icon: TrendingUp },
    { id: 'settings' as NavTab, label: t.settings, icon: Settings },
  ];
  const moreItems: NavItem[] = [
    { id: 'stock', label: t.stock, icon: Package },
    { id: 'reminders', label: 'Reminders', icon: BellRing },
    { id: 'insights', label: t.insights, icon: TrendingUp },
    { id: 'assistant', label: 'Saathi Chat', icon: Sparkles },
    { id: 'settings', label: t.settings, icon: Settings },
  ];

  return (
    <>
      {/* Desktop Sidebar (hidden on mobile, visible on lg screens) */}
      <aside className="hidden lg:flex flex-col w-64 bg-white border-r border-emerald-100 p-4 shrink-0 h-[calc(100vh-4rem)] sticky top-16 shadow-xs">
        {/* Floating Voice Assistant Banner */}
        <div className="mb-6 p-4 rounded-2xl bg-gradient-to-br from-[#0B3D2E] to-[#1F7A5C] text-white shadow-md relative overflow-hidden">
          <div className="absolute -right-4 -bottom-4 w-20 h-20 rounded-full bg-[#25D366]/20 blur-xl pointer-events-none" />
          <div className="flex items-center gap-2 mb-2">
            <span className="w-2 h-2 rounded-full bg-[#25D366] animate-pulse" />
            <span className="text-xs font-semibold text-emerald-200 uppercase tracking-wider">
              AI Voice Assistant
            </span>
          </div>
          <p className="text-xs text-emerald-100 mb-3 leading-relaxed">
            "Sharma ji ko 500 udhaar" bole aur khata turant update karein.
          </p>
          <button
            onClick={() => {
              onTabChange('assistant');
              onQuickMicPress();
            }}
            className={`w-full py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all ${
              isRecording
                ? 'bg-rose-500 text-white animate-pulse'
                : 'bg-[#25D366] text-[#0B3D2E] hover:bg-[#20ba59] active:scale-98 shadow-sm'
            }`}
          >
            <Mic className={`w-4 h-4 ${isRecording ? 'animate-bounce' : ''}`} />
            {isRecording ? 'Recording Chal Rahi Hai...' : 'Bol Kar Entry Karein'}
          </button>
        </div>

        {/* Sidebar Nav Items */}
        <nav className="space-y-1.5 flex-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onTabChange(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-semibold transition-all ${
                  active
                    ? 'bg-[#DDF3E7] text-[#0B3D2E] shadow-xs font-bold'
                    : 'text-[#5F7A6E] hover:text-[#123D31] hover:bg-[#F2F8F5]'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'text-[#1F7A5C]' : 'text-[#5F7A6E]'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}

          <button
            onClick={() => onTabChange('assistant')}
            className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-semibold transition-all ${
              currentTab === 'assistant'
                ? 'bg-[#DDF3E7] text-[#0B3D2E] shadow-xs font-bold'
                : 'text-[#5F7A6E] hover:text-[#123D31] hover:bg-[#F2F8F5]'
            }`}
          >
            <Sparkles className="w-5 h-5 text-[#25D366]" />
            <span>Saathi AI Chat</span>
          </button>
        </nav>

        {/* Bottom Disclaimer in Sidebar */}
        <div className="pt-4 border-t border-emerald-50 text-[11px] text-[#5F7A6E] text-center">
          Dukaan Saathi v1.0 • WhatsApp Style Kirana Ledger
        </div>
      </aside>

      {/* Mobile bottom bar: the 4 most used screens + mic; everything else under "Aur" */}
      {isMoreOpen && (
        <div className="lg:hidden fixed inset-0 z-40 bg-black/40" onClick={() => setIsMoreOpen(false)}>
          <div
            className="absolute bottom-16 left-0 right-0 mx-2 mb-2 bg-white rounded-3xl shadow-2xl p-3 grid grid-cols-3 gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            {moreItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    onTabChange(item.id);
                    setIsMoreOpen(false);
                  }}
                  className={`flex flex-col items-center gap-1 p-3 rounded-2xl text-xs font-bold ${
                    currentTab === item.id ? 'bg-[#DDF3E7] text-[#0B3D2E]' : 'text-[#5F7A6E] hover:bg-[#F2F8F5]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-emerald-100 shadow-[0_-4px_16px_rgba(11,61,46,0.08)] px-2 pb-safe">
        <div className="max-w-md mx-auto flex items-center justify-between relative h-16">
          {[navItems[0], navItems[1]].map((item) => (
            <MobileTab key={item.id} item={item} active={currentTab === item.id} onClick={() => onTabChange(item.id)} />
          ))}
          <div className="flex-1 flex justify-center">
            <button
              onClick={() => {
                onTabChange('assistant');
                onQuickMicPress();
              }}
              className={`-mt-8 w-14 h-14 rounded-full flex items-center justify-center shadow-lg border-4 border-white ${
                isRecording ? 'bg-rose-500 animate-pulse' : 'bg-gradient-to-tr from-[#0B3D2E] to-[#25D366]'
              } text-white`}
              aria-label="Bolkar entry"
            >
              <Mic className="w-6 h-6" />
            </button>
          </div>
          <MobileTab item={billItem} active={currentTab === 'bills'} onClick={() => onTabChange('bills')} />
          <MobileTab
            item={{ id: 'settings', label: 'Aur', icon: MoreHorizontal }}
            active={isMoreOpen || moreItems.some((m) => m.id === currentTab)}
            onClick={() => setIsMoreOpen((v) => !v)}
          />
        </div>
      </nav>
    </>
  );
};
