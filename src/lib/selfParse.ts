/**
 * Quick entry for the Self space, typed or spoken:
 *   "500 sabzi"                 -> expense, Ghar ka saman
 *   "petrol 300"                -> expense, Petrol/Travel
 *   "salary 30000 aayi"         -> income
 *   "Ramesh ko 1000 diye"       -> lena-dena: maine diya (Ramesh owes me)
 *   "Ramesh se 500 liye"        -> lena-dena: maine liya (I owe Ramesh)
 *   "Ramesh ne 1000 lautaye"    -> lena-dena: wapas mila
 * The owner always confirms before anything is saved.
 */
import { extractAmount } from './hindiNumbers.js';
import { matchCustomer } from './customerMatch.js';
import { normalizeText } from './textNormalize.js';
import { rupeesToPaise } from './money.js';
import { EXPENSE_CATEGORIES } from './khataParser.js';

export type SelfQuickKind = 'expense' | 'income' | 'diya' | 'liya' | 'unknown';

export interface SelfQuick {
  kind: SelfQuickKind;
  amount_paise: number | null;
  category: string;
  contact_id: string | null;
  contact_name: string;
  note: string;
}

const INCOME = /\b(salary|tankhwah|tankha|tankhah|income|aamdani|amdani|kamai|bonus|pension|interest|byaj|kiraya mila|rent mila|refund)\b/;
const RECEIVED = /\b(aaya|aayi|aaye|aai|mila|mili|mile|credit hua|credited)\b/;
const EXPENSE_WORD = /\b(kharcha|kharch|kharche|expense|kharida|kharidi|bhara|bill|recharge)\b/;
const NAME_STOP = new Set(['maine', 'mai', 'main', 'mera', 'meri', 'aaj', 'kal', 'umm', 'haan', 'bhai', 'ne', 'ko', 'se']);

const INCOME_CATS: Array<[RegExp, string]> = [
  [/\b(salary|tankhwah|tankha|tankhah)\b/, 'Salary'],
  [/\b(kiraya|rent)\b/, 'Kiraya mila'],
  [/\b(bonus)\b/, 'Bonus'],
  [/\b(byaj|interest)\b/, 'Byaj'],
];

function expenseCategory(n: string): string {
  const hit = EXPENSE_CATEGORIES.find(([re, , book]) => re.test(n) && book !== 'business');
  if (hit) return hit[1] === 'Bijli' ? 'Bijli/Gas/Paani' : hit[1];
  if (/\b(bijli)\b/.test(n)) return 'Bijli/Gas/Paani';
  if (/\b(emi|loan|kisht)\b/.test(n)) return 'EMI/Loan';
  if (/\b(gift|tyohar|shaadi)\b/.test(n)) return 'Tyohar/Gift';
  return 'Other';
}

function titleCase(s: string) {
  return s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
}

export function parseSelfQuick<C extends { id: string; name: string }>(text: string, contacts: C[]): SelfQuick {
  const n = normalizeText(text);
  const tokens = n.split(' ').filter(Boolean);
  const amount = extractAmount(text);
  const amount_paise = amount ? rupeesToPaise(amount.value) : null;
  const leftover = tokens
    .filter((w, i) => !(amount && i >= amount.start && i < amount.end))
    .filter((w) => !/^(₹|rs|rupaye|rupees|ka|ki|ke|ka|aaj|kal|ko|se|ne|diye|diya|liye|liya|aayi|aaya|mila|mili|kharcha|kharch)$/.test(w));
  const note = titleCase(leftover.join(' ')).trim();
  const base: SelfQuick = { kind: 'unknown', amount_paise, category: 'Other', contact_id: null, contact_name: '', note };

  // Lena-dena needs a person: "<name> ko / se / ne ..."
  const marker = tokens.findIndex((t) => t === 'ko' || t === 'se' || t === 'ne');
  if (marker > 0 && !EXPENSE_WORD.test(n)) {
    const nameWords = tokens.slice(0, marker).filter((w) => !NAME_STOP.has(w) && !/^\d/.test(w));
    const name = nameWords.slice(-3).join(' ');
    if (name && !(amount && amount.start < marker && nameWords.length === 0)) {
      const m = matchCustomer(name, contacts);
      const contact = m.best?.customer ?? null;
      const by = tokens[marker];
      const gave = /\b(diye|diya|de diye|udhaar diya|udhar diya|lautaye|lautaya|wapas kiye|wapas diye|bheje)\b/.test(n);
      const took = /\b(liye|liya|le liye|udhaar liya|udhar liya|mange|maange)\b/.test(n);
      let kind: SelfQuickKind = 'unknown';
      if (by === 'ko') kind = 'diya'; // "Ramesh ko 1000 diye" / "Ramesh ko lautaye"
      else if (by === 'se') kind = took || !gave ? 'liya' : 'diya'; // "Ramesh se 500 liye"
      else if (by === 'ne') kind = 'liya'; // "Ramesh ne 1000 diye / lautaye" -> I received
      if (kind !== 'unknown') {
        return { ...base, kind, contact_id: contact?.id ?? null, contact_name: contact?.name ?? titleCase(name), note: '' };
      }
    }
  }

  if (INCOME.test(n) || (RECEIVED.test(n) && !EXPENSE_WORD.test(n))) {
    const cat = INCOME_CATS.find(([re]) => re.test(n))?.[1] ?? 'Other';
    return { ...base, kind: 'income', category: cat };
  }
  if (amount_paise !== null) return { ...base, kind: 'expense', category: expenseCategory(n) };
  return base;
}
