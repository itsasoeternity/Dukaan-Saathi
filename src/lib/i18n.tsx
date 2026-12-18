/**
 * Small language layer. Screens write each label once in all three forms:
 *   L('Kul baaki', 'Total due', 'कुल बाकी')
 * and get the one matching the language picked in the header (Hinglish is the fallback).
 */
import React, { createContext, useCallback, useContext } from 'react';
import type { Language } from '../types';

const LangContext = createContext<Language>('hinglish');

export const LangProvider: React.FC<{ lang: Language; children: React.ReactNode }> = ({ lang, children }) => (
  <LangContext.Provider value={lang}>{children}</LangContext.Provider>
);

export type Translate = (hinglish: string, english: string, hindi?: string) => string;

export function pick(lang: Language, hinglish: string, english: string, hindi?: string): string {
  if (lang === 'english') return english;
  if (lang === 'hindi') return hindi ?? hinglish;
  return hinglish;
}

export function useLang(): Language {
  return useContext(LangContext);
}

/** Returns L(hinglish, english, hindi) for the current language. */
export function useL(): Translate {
  const lang = useContext(LangContext);
  return useCallback((h: string, e: string, hi?: string) => pick(lang, h, e, hi), [lang]);
}

/** Locale for numbers and dates. */
export function localeOf(lang: Language): string {
  return lang === 'hindi' ? 'hi-IN' : 'en-IN';
}
