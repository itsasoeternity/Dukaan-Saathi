/**
 * Entries the owner made on WhatsApp ("Gupta ji 2 Maggi udhaar"). The app picks them up every few seconds
 * while open, claims each one (so only one device writes it) and writes it into the khata — stock included.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export interface WaItem {
  product_id: string;
  name: string;
  qty: number;
  unit: string;
  rate_paise: number;
}
export interface WaEntry {
  id: string;
  created_at: string;
  kind: 'credit' | 'payment' | 'sale' | 'expense';
  customer_id: string | null;
  customer_name: string;
  amount_paise: number;
  note: string;
  items: WaItem[];
  category?: string;
  book?: 'business' | 'self';
  text: string;
}

// Also checked whenever the app is opened again.
const POLL_MS = 60_000;

export function useWaInbox(enabled: boolean, apply: (e: WaEntry) => void) {
  const [last, setLast] = useState<WaEntry[]>([]);
  const applyRef = useRef(apply);
  applyRef.current = apply;
  const busy = useRef(false);

  const load = useCallback(async () => {
    if (!enabled || busy.current) return;
    busy.current = true;
    try {
      const r = await fetch('/api/shop/wa-inbox', { credentials: 'include', cache: 'no-store' });
      if (!r.ok) return;
      const list = ((await r.json()).entries ?? []) as WaEntry[];
      const done: WaEntry[] = [];
      for (const e of list) {
        const c = await fetch(`/api/shop/wa-inbox/${encodeURIComponent(e.id)}/claim`, { method: 'POST', credentials: 'include' });
        if (!c.ok) continue;
        applyRef.current(e);
        done.push(e);
      }
      if (done.length) setLast(done);
    } catch {
      // offline: next tick
    } finally {
      busy.current = false;
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    load();
    const t = window.setInterval(() => document.visibilityState === 'visible' && load(), POLL_MS);
    const onVis = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [enabled, load]);

  return { last, clearLast: useCallback(() => setLast([]), []) };
}
