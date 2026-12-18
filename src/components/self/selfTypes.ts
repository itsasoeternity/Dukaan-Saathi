import type { SelfData, ShopProfile, Transaction } from '../../types';
import type { NewTransaction } from '../../hooks/useLedger';
import type { useSelf } from '../../hooks/useSelf';

export type SelfTab = 'home' | 'money' | 'lenadena' | 'bills' | 'plan' | 'report';

/** Everything the Self screens need. */
export interface SelfProps {
  profile: ShopProfile;
  transactions: Transaction[];
  self: SelfData;
  actions: ReturnType<typeof useSelf>;
  addTransaction: (tx: NewTransaction) => unknown;
  deleteTransaction: (id: string) => void;
  goTo: (tab: SelfTab) => void;
  /** Personal-only account (no shop space). */
  personalOnly?: boolean;
}

export const card = 'bg-white p-4 sm:p-5 rounded-3xl border border-emerald-100 shadow-xs';
export const inputCls = 'w-full p-2.5 rounded-xl border border-emerald-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#25D366]';
