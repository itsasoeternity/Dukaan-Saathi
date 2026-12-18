/**
 * Customers who scanned the shop's QR / NFC tag. As soon as the app sees a request it takes it
 * (claim: only one of the owner's devices gets it) and the caller writes the customer and the amount into
 * the khata. Nothing for the owner to accept.
 *
 * How fast the app sees it:
 *  - With phone notifications on (Web Push): instantly, also when the app is closed.
 *  - Otherwise: every 8 seconds while the app is open, and right away when it comes back to the screen.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export interface JoinRequest {
  id: string;
  name: string;
  phone: string;
  email: string;
  marketing_opt_in: boolean;
  amount_paise: number | null;
  note: string;
  created_at: string;
  whatsapp_verified?: boolean;
}

export interface JoinEvent {
  id: string;
  name: string;
  phone: string;
  amount_paise: number | null;
  customer_id: string;
  existing: boolean;
  verified: boolean;
  at: string;
  seen: boolean;
}

// New joins also arrive by push and on app open; this is only the fallback check.
const POLL_MS = 60_000;
const HISTORY_KEY = 'dukaan_saathi_join_events';

function readHistory(): JoinEvent[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]') as JoinEvent[];
  } catch {
    return [];
  }
}
function writeHistory(list: JoinEvent[]) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 40)));
  } catch {
    // storage full or blocked: the khata entry itself is already saved
  }
}

/** `take` writes the customer (and amount) into the khata and returns the customer id and whether they were already there. */
export function useJoins(enabled: boolean, take: (j: JoinRequest) => { customerId: string; existing: boolean }) {
  const [events, setEvents] = useState<JoinEvent[]>(readHistory);
  const [fresh, setFresh] = useState<JoinEvent | null>(null);
  const takeRef = useRef(take);
  takeRef.current = take;
  const busy = useRef(false);

  const load = useCallback(async () => {
    if (!enabled || busy.current) return;
    busy.current = true;
    try {
      const r = await fetch('/api/shop/joins', { credentials: 'include', cache: 'no-store' });
      if (!r.ok) return;
      const list = (((await r.json()).joins ?? []) as JoinRequest[]).reverse(); // oldest first
      const added: JoinEvent[] = [];
      for (const j of list) {
        const c = await fetch(`/api/shop/joins/${encodeURIComponent(j.id)}/claim`, { method: 'POST', credentials: 'include' });
        if (!c.ok) continue; // another of the owner's devices took it
        const { customerId, existing } = takeRef.current(j);
        added.push({
          id: j.id,
          name: j.name,
          phone: j.phone,
          amount_paise: j.amount_paise,
          customer_id: customerId,
          existing,
          verified: Boolean(j.whatsapp_verified),
          at: j.created_at,
          seen: false,
        });
      }
      if (added.length) {
        setEvents((prev) => {
          const next = [...added.reverse(), ...prev];
          writeHistory(next);
          return next;
        });
        setFresh(added[0]);
        if (document.visibilityState !== 'visible') localNotify(added[0], added.length);
      }
    } catch {
      // offline: try again on the next tick
    } finally {
      busy.current = false;
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    load();
    const t = window.setInterval(() => document.visibilityState === 'visible' && load(), POLL_MS);
    const onVis = () => document.visibilityState === 'visible' && load();
    const onSw = (e: MessageEvent) => e.data?.type === 'ds-join' && load();
    document.addEventListener('visibilitychange', onVis);
    navigator.serviceWorker?.addEventListener('message', onSw);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
      navigator.serviceWorker?.removeEventListener('message', onSw);
    };
  }, [enabled, load]);

  const markSeen = useCallback(() => {
    setEvents((prev) => {
      const next = prev.map((e) => ({ ...e, seen: true }));
      writeHistory(next);
      return next;
    });
  }, []);

  return { events, unseen: events.filter((e) => !e.seen).length, fresh, clearFresh: () => setFresh(null), markSeen, reload: load };
}

function localNotify(e: JoinEvent, n: number) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const title = `📒 ${e.name} ne khata khola`;
  const opts = {
    body: `📞 ${e.phone}${e.amount_paise ? ` • Udhaar ₹${Math.round(e.amount_paise / 100)}` : ''}${n > 1 ? ` (+${n - 1} aur)` : ''}`,
    icon: '/icon.svg',
    tag: 'ds-join',
  };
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

/* ------------------------------ phone notifications ------------------------------ */

export type PushState = 'unsupported' | 'denied' | 'off' | 'on';

export async function pushState(): Promise<PushState> {
  if (typeof Notification === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

/** Asks permission and registers this phone for instant notifications. Returns the new state. */
export async function enablePush(): Promise<PushState> {
  if (typeof Notification === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return 'unsupported';
  const perm = await Notification.requestPermission().catch(() => 'denied' as NotificationPermission);
  if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off';
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'));
  await navigator.serviceWorker.ready;
  const { key } = await (await fetch('/api/push/key')).json();
  const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((key.length + 3) % 4));
  const appKey = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  let sub = await reg.pushManager.getSubscription();
  if (sub && sub.options.applicationServerKey) {
    const old = new Uint8Array(sub.options.applicationServerKey);
    if (old.length !== appKey.length || old.some((b, i) => b !== appKey[i])) {
      await sub.unsubscribe();
      sub = null;
    }
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey });
  const r = await fetch('/api/shop/push/subscribe', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription: sub.toJSON() }),
  });
  return r.ok ? 'on' : 'off';
}
