/**
 * "Maal kam ho raha hai" alerts. Watches counted items and alerts the owner when one falls to its alert
 * level (default 5) and again at every lower number down to 0 (out). Alerts show in the bell, as a toast,
 * and as a phone notification when the owner has allowed notifications.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Product } from '../types';
import { checkStockAlerts, type StockAlert } from '../lib/stockIntel';
import { newId, safeGet, safeSet } from '../lib/storage';

const LEVELS_KEY = 'dukaan_saathi_stock_alert_levels_v1';
const HISTORY_KEY = 'dukaan_saathi_stock_alerts_v1';
const MAX_HISTORY = 60;

export function useStockAlerts(catalog: Product[], texts: { title: (a: StockAlert) => string; body: (a: StockAlert) => string }) {
  const [alerts, setAlerts] = useState<StockAlert[]>(() => safeGet<StockAlert[]>(HISTORY_KEY, []));
  const [fresh, setFresh] = useState<StockAlert[]>([]);
  const textsRef = useRef(texts);
  textsRef.current = texts;

  useEffect(() => safeSet(HISTORY_KEY, alerts), [alerts]);

  useEffect(() => {
    const stored = safeGet<Record<string, number> | null>(LEVELS_KEY, null);
    const { due, levels } = checkStockAlerts(catalog, stored ?? {});
    safeSet(LEVELS_KEY, levels);
    // First run on this phone: remember where things stand without a burst of old alerts.
    if (stored === null || !due.length) return;
    const at = new Date().toISOString();
    const made: StockAlert[] = due.map((d) => ({
      id: newId('alert'),
      product_id: d.product.id,
      name: d.product.name,
      qty: d.qty,
      unit: d.product.unit,
      out: d.out,
      at,
    }));
    setAlerts((prev) => [...made, ...prev].slice(0, MAX_HISTORY));
    setFresh(made);
    for (const a of made) phoneNotify(textsRef.current.title(a), textsRef.current.body(a), `ds-stock-${a.product_id}`);
  }, [catalog]);

  const markSeen = useCallback(() => setAlerts((prev) => (prev.some((a) => !a.seen) ? prev.map((a) => ({ ...a, seen: true })) : prev)), []);
  const clear = useCallback(() => setAlerts([]), []);

  const clearFresh = useCallback(() => setFresh([]), []);
  return { alerts, unseen: alerts.filter((a) => !a.seen).length, fresh, clearFresh, markSeen, clear };
}

/** Shows a phone/desktop notification if the owner allowed them (no prompt here). */
export function phoneNotify(title: string, body: string, tag: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const opts = { body, icon: '/icon.svg', tag };
  navigator.serviceWorker?.getRegistration?.()
    .then((reg) => (reg ? reg.showNotification(title, opts) : Promise.reject()))
    .catch(() => {
      try {
        new Notification(title, opts);
      } catch {
        // not allowed here
      }
    });
}

/** Ask once for notification permission (used by the "turn on alerts" button). */
export async function askNotifyPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof Notification === 'undefined') return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  return Notification.requestPermission().catch(() => 'denied' as NotificationPermission);
}
