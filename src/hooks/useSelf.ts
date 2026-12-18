import { useCallback, useEffect, useState } from 'react';
import type { PersonalContact, RecurringBill, SavingsGoal, SelfData } from '../types';
import type { NewTransaction } from './useLedger';
import { EMPTY_SELF, KEYS, newId, safeGet, safeSet } from '../lib/storage';
import { advanceDue } from '../lib/selfFinance';

/**
 * State of the Self (personal) space: lena-dena contacts, budgets, recurring bills, savings goals.
 * Money movements themselves are ordinary transactions with book: 'self' (kept in useLedger).
 */
export function useSelf(ledger: {
  addTransaction: (tx: NewTransaction) => unknown;
  deleteTransactionsFor: (id: string) => void;
}) {
  const [self, setSelf] = useState<SelfData>(() => ({ ...EMPTY_SELF, ...safeGet<SelfData>(KEYS.SELF, EMPTY_SELF) }));
  useEffect(() => safeSet(KEYS.SELF, self), [self]);

  /* ------------------------------ contacts ------------------------------ */
  const addContact = useCallback((c: Pick<PersonalContact, 'name' | 'phone' | 'note'>) => {
    const contact: PersonalContact = {
      id: newId('pc'),
      name: c.name.trim(),
      phone: c.phone.replace(/\D/g, '').slice(-10),
      note: c.note.trim(),
      created_at: new Date().toISOString(),
    };
    setSelf((s) => ({ ...s, contacts: [contact, ...s.contacts] }));
    return contact;
  }, []);

  const updateContact = useCallback((id: string, patch: Partial<Pick<PersonalContact, 'name' | 'phone' | 'note'>>) => {
    setSelf((s) => ({ ...s, contacts: s.contacts.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  }, []);

  const deleteContact = useCallback(
    (id: string) => {
      setSelf((s) => ({ ...s, contacts: s.contacts.filter((c) => c.id !== id) }));
      ledger.deleteTransactionsFor(id);
    },
    [ledger],
  );

  /* ------------------------------- budgets ------------------------------- */
  const setBudget = useCallback((category: string, paise: number | null) => {
    setSelf((s) => {
      const budgets = { ...s.budgets };
      if (paise && paise > 0) budgets[category] = paise;
      else delete budgets[category];
      return { ...s, budgets };
    });
  }, []);

  /* -------------------------------- bills -------------------------------- */
  const saveBill = useCallback((b: Omit<RecurringBill, 'id' | 'last_paid_at' | 'active'> & { id?: string }) => {
    setSelf((s) => {
      if (b.id && s.bills.some((x) => x.id === b.id)) {
        return { ...s, bills: s.bills.map((x) => (x.id === b.id ? { ...x, ...b, id: x.id, active: true } : x)) };
      }
      return { ...s, bills: [...s.bills, { ...b, id: newId('rb'), last_paid_at: null, active: true }] };
    });
  }, []);

  /** Paid: record the expense and move the due date to the next cycle (or close a one-time bill). */
  const payBill = useCallback(
    (id: string, amountPaise?: number) => {
      const bill = self.bills.find((b) => b.id === id);
      if (!bill) return;
      const now = new Date().toISOString();
      ledger.addTransaction({
        customer_id: null,
        type: 'expense',
        amount_paise: amountPaise ?? bill.amount_paise,
        note: bill.title,
        source: 'manual',
        book: 'self',
        category: bill.category,
        bill_id: bill.id,
      });
      setSelf((s) => ({
        ...s,
        bills: s.bills.map((b) =>
          b.id === id
            ? { ...b, last_paid_at: now, next_due: advanceDue(b.next_due, b.frequency), active: b.frequency !== 'once' }
            : b,
        ),
      }));
    },
    [self.bills, ledger],
  );

  const deleteBill = useCallback((id: string) => setSelf((s) => ({ ...s, bills: s.bills.filter((b) => b.id !== id) })), []);

  /* -------------------------------- goals -------------------------------- */
  const saveGoal = useCallback((g: Pick<SavingsGoal, 'title' | 'target_paise' | 'deadline'> & { id?: string }) => {
    setSelf((s) => {
      if (g.id && s.goals.some((x) => x.id === g.id)) {
        return { ...s, goals: s.goals.map((x) => (x.id === g.id ? { ...x, ...g, id: x.id } : x)) };
      }
      return { ...s, goals: [...s.goals, { ...g, id: newId('goal'), saved_paise: 0, created_at: new Date().toISOString() }] };
    });
  }, []);

  /** Add (or take out, with a negative amount) money from a goal. */
  const addToGoal = useCallback((id: string, paise: number) => {
    setSelf((s) => ({ ...s, goals: s.goals.map((g) => (g.id === id ? { ...g, saved_paise: Math.max(0, g.saved_paise + paise) } : g)) }));
  }, []);

  const deleteGoal = useCallback((id: string) => setSelf((s) => ({ ...s, goals: s.goals.filter((g) => g.id !== id) })), []);

  /* ----------------------------- roz ka budget ----------------------------- */
  const setDaily = useCallback((d: { income_paise: number; save_paise: number } | null) => {
    setSelf((s) => {
      if (!d) {
        const { daily: _drop, ...rest } = s;
        return rest;
      }
      return { ...s, daily: { income_paise: d.income_paise, save_paise: d.save_paise, set_at: new Date().toISOString() } };
    });
  }, []);

  /** Remember bank / UPI SMS that were added (newest kept, max 1000). */
  const addUpiRefs = useCallback((keys: string[]) => {
    if (!keys.length) return;
    setSelf((s) => ({ ...s, upi_refs: [...new Set([...keys, ...(s.upi_refs ?? [])])].slice(0, 1000) }));
  }, []);

  const resetSelf = useCallback(() => setSelf(EMPTY_SELF), []);

  return {
    self,
    addContact,
    updateContact,
    deleteContact,
    setBudget,
    saveBill,
    payBill,
    deleteBill,
    saveGoal,
    addToGoal,
    deleteGoal,
    setDaily,
    addUpiRefs,
    resetSelf,
  };
}
