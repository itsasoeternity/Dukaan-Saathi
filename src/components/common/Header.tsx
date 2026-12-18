import React, { useEffect, useRef, useState } from 'react';
import { PlayCircle, Store, Settings, MessageCircle, LogOut, Cloud, CloudOff, Loader2, User as UserIcon, Bell, Languages, Check } from 'lucide-react';
import type { SyncStatus } from '../../hooks/useShopSync';
import { Language, ShopProfile } from '../../types';
import { pick } from '../../lib/i18n';
import { businessUi } from '../../lib/businessUi';

interface HeaderProps {
  space: 'business' | 'self';
  onSpaceChange: (s: 'business' | 'self') => void;
  /** Personal-only account: no shop space, so no switch. */
  spaceLocked?: boolean;
  /** bills due soon in the Self space (badge on the switch) */
  selfDueCount: number;
  mode: 'shop' | 'demo';
  syncStatus: SyncStatus;
  accountEmail?: string;
  onLogout: () => void;
  profile: ShopProfile;
  language: Language;
  onLanguageChange: (lang: Language) => void;
  onOpenDemoGuide: () => void;
  /** Mobile only: the bottom bar has no room for Chat and Settings. */
  onOpenSettings?: () => void;
  onOpenChat?: () => void;
  /** New QR khatas not looked at yet. */
  notifCount?: number;
  onOpenNotifications?: () => void;
  isAiDemoMode?: boolean;
}

const LANGS: Array<{ id: Language; label: string; short: string }> = [
  { id: 'hinglish', label: 'Hinglish', short: 'Hi-En' },
  { id: 'hindi', label: 'हिंदी', short: 'हिं' },
  { id: 'english', label: 'English', short: 'EN' },
];

export const Header: React.FC<HeaderProps> = ({
  space,
  onSpaceChange,
  spaceLocked = false,
  selfDueCount,
  mode,
  syncStatus,
  accountEmail,
  onLogout,
  profile,
  language,
  onLanguageChange,
  onOpenDemoGuide,
  onOpenSettings,
  onOpenChat,
  notifCount = 0,
  onOpenNotifications,
}) => {
  const L = (h: string, e: string, hi?: string) => pick(language, h, e, hi);
  const ui = businessUi(profile.business_type);
  const [langOpen, setLangOpen] = useState(false);
  const langRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!langOpen) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !langRef.current?.contains(e.target as Node)) setLangOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [langOpen]);

  const sync =
    mode === 'demo'
      ? { cls: 'bg-amber-50 text-amber-800 ring-amber-200', icon: null, text: 'Demo' }
      : syncStatus === 'error'
        ? { cls: 'bg-rose-50 text-rose-700 ring-rose-200', icon: <CloudOff className="w-3 h-3" />, text: L('Save nahi hua', 'Not saved', 'सेव नहीं हुआ') }
        : syncStatus === 'offline'
          ? { cls: 'bg-amber-50 text-amber-800 ring-amber-200', icon: <CloudOff className="w-3 h-3" />, text: L('Offline • phone par saved', 'Offline • saved on phone', 'ऑफ़लाइन') }
          : syncStatus === 'saving' || syncStatus === 'pending'
            ? { cls: 'bg-surface-2 text-muted ring-line', icon: <Loader2 className="w-3 h-3 animate-spin" />, text: L('Save ho raha hai', 'Saving', 'सेव हो रहा है') }
            : { cls: 'bg-brand-50 text-brand-800 ring-brand-100', icon: <Cloud className="w-3 h-3" />, text: L('Saved', 'Saved', 'सेव') };

  return (
    <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-line">
      <div className="h-16 px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-2">
        {/* Brand & shop */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <div className="hidden min-[400px]:flex w-9 h-9 sm:w-10 sm:h-10 rounded-xl ds-hero items-center justify-center shrink-0" aria-hidden="true">
            <Store className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-[15px] sm:text-base font-extrabold tracking-tight text-ink truncate lg:max-w-sm">{profile.name || 'Dukaan Saathi'}</h1>
              <span title={accountEmail} className={`hidden sm:inline-flex ds-chip ring-1 ring-inset shrink-0 ${sync.cls}`}>
                {sync.icon}
                <span>{sync.text}</span>
              </span>
            </div>
            {/* phone: status on its own small line so the shop name gets the full width */}
            <span title={accountEmail} className={`sm:hidden inline-flex items-center gap-1 text-[10px] font-bold leading-4 ${sync.cls.replace(/(ring|bg)-\S+/g, '')}`}>
              {sync.icon}
              {sync.text}
            </span>
            <p className="hidden sm:block text-xs text-muted truncate">
              {profile.owner ? `${profile.owner} · ` : ''}
              {space === 'self' ? L('Apna hisaab', 'Personal money', 'अपना हिसाब') : L(...ui.tagline)}
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Apna | Dukaan */}
          {!spaceLocked && (
          <div className="flex items-center bg-surface-2 p-1 rounded-xl border border-line text-xs font-bold" role="group" aria-label={L('Jagah chunein', 'Choose space', 'जगह चुनें')}>
            {([
              ['self', L('Apna', 'Personal', 'अपना'), UserIcon],
              ['business', L('Dukaan', 'Shop', 'दुकान'), Store],
            ] as const).map(([id, label, Icon]) => (
              <button
                key={id}
                onClick={() => onSpaceChange(id)}
                className={`relative flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs transition-colors ${
                  space === id
                    ? id === 'self'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-brand-900 text-white shadow-sm'
                    : 'text-muted hover:text-ink'
                }`}
                aria-pressed={space === id}
              >
                <Icon className="w-3.5 h-3.5 hidden sm:block" />
                <span>{label}</span>
                {id === 'self' && selfDueCount > 0 && space !== 'self' && (
                  <span className="absolute -top-1.5 -right-1.5 text-[9px] bg-rose-500 text-white rounded-full px-1 leading-4">{selfDueCount}</span>
                )}
              </button>
            ))}
          </div>
          )}

          {mode === 'demo' && (
            <button onClick={onOpenDemoGuide} className="ds-btn px-2.5 py-1.5 text-xs bg-amber text-brand-900 hover:bg-amber-dark" title={L('Demo guide', 'Demo guide', 'डेमो गाइड')}>
              <PlayCircle className="w-4 h-4" />
              <span className="hidden xl:inline">{L('Demo guide', 'Demo guide', 'डेमो गाइड')}</span>
            </button>
          )}

          {onOpenNotifications && (
            <button onClick={onOpenNotifications} className="ds-icon-btn relative" aria-label={L(`Naye khate: ${notifCount}`, `New accounts: ${notifCount}`, `नए खाते: ${notifCount}`)} title={L('QR se naye khate', 'New QR accounts', 'QR से नए खाते')}>
              <Bell className="w-5 h-5" />
              {notifCount > 0 && <span className="absolute top-0.5 right-0.5 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-black leading-4 text-center ring-2 ring-white">{notifCount > 9 ? '9+' : notifCount}</span>}
            </button>
          )}

          {/* Language menu */}
          <div className="relative" ref={langRef}>
            <button
              onClick={() => setLangOpen((v) => !v)}
              className="ds-icon-btn w-auto px-2 gap-1 text-xs font-bold text-ink"
              aria-haspopup="menu"
              aria-expanded={langOpen}
              aria-label={L('Bhasha', 'Language', 'भाषा')}
            >
              <Languages className="w-4 h-4 text-muted" />
              <span className="hidden sm:inline">{LANGS.find((l) => l.id === language)?.short}</span>
            </button>
            {langOpen && (
              <div role="menu" className="absolute right-0 mt-2 w-40 ds-card p-1.5 shadow-[var(--shadow-raised)] ds-fade-in z-40">
                {LANGS.map((l) => (
                  <button
                    key={l.id}
                    role="menuitemradio"
                    aria-checked={language === l.id}
                    onClick={() => {
                      onLanguageChange(l.id);
                      setLangOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm ${language === l.id ? 'bg-brand-50 text-brand-900 font-bold' : 'text-ink hover:bg-surface-2'}`}
                  >
                    {l.label}
                    {language === l.id && <Check className="w-4 h-4 text-brand" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {onOpenChat && (
            <button onClick={onOpenChat} className="ds-icon-btn lg:hidden hidden sm:inline-flex" title={L('Saathi chat', 'Saathi chat', 'साथी चैट')} aria-label={L('Saathi chat', 'Saathi chat', 'साथी चैट')}>
              <MessageCircle className="w-5 h-5" />
            </button>
          )}
          {onOpenSettings && (
            <button onClick={onOpenSettings} className="ds-icon-btn lg:hidden hidden sm:inline-flex" title={L('Settings', 'Settings', 'सेटिंग्स')} aria-label={L('Settings', 'Settings', 'सेटिंग्स')}>
              <Settings className="w-5 h-5" />
            </button>
          )}
          <button onClick={onLogout} className={`ds-icon-btn ${spaceLocked ? 'inline-flex' : 'hidden sm:inline-flex'}`} title={mode === 'demo' ? L('Demo band karein', 'Exit demo', 'डेमो बंद करें') : L('Logout', 'Log out', 'लॉगआउट')} aria-label={L('Logout', 'Log out', 'लॉगआउट')}>
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </div>
    </header>
  );
};
