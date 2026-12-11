import React, { useEffect, useState } from 'react';
import { Bell, BellOff, BellRing } from 'lucide-react';
import { enablePush, pushState, PushState } from '../../hooks/useJoins';
import { useL } from '../../lib/i18n';

/** Turns on instant phone notifications for new QR khatas on this device. */
export const PushToggle: React.FC = () => {
  const L = useL();
  const [state, setState] = useState<PushState | 'loading'>('loading');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    pushState().then(setState).catch(() => setState('unsupported'));
  }, []);

  if (state === 'loading') return null;
  if (state === 'on')
    return (
      <p className="flex items-center gap-2 text-xs font-bold text-[var(--ds-brand-ink)] bg-[var(--ds-brand-soft)] rounded-xl px-3 py-2">
        <BellRing className="w-4 h-4" /> {L('Is phone par turant notification chalu hai', 'Instant notifications are on for this device', 'इस फ़ोन पर नोटिफ़िकेशन चालू है')}
      </p>
    );
  if (state === 'unsupported')
    return (
      <p className="flex items-start gap-2 text-xs text-[var(--ds-muted)] bg-[var(--ds-surface-2)] rounded-xl px-3 py-2">
        <BellOff className="w-4 h-4 shrink-0" />
        {L('Is browser mein notification nahi chalte. iPhone par: Share → "Add to Home Screen", phir wahan se kholein.', 'This browser cannot show notifications. On iPhone: Share → "Add to Home Screen", then open it from there.', 'इस ब्राउज़र में नोटिफ़िकेशन नहीं चलते।')}
      </p>
    );
  if (state === 'denied')
    return (
      <p className="flex items-start gap-2 text-xs text-amber-900 bg-amber-50 rounded-xl px-3 py-2">
        <BellOff className="w-4 h-4 shrink-0" />
        {L('Notification band kiye gaye hain. Browser ke 🔒 / site settings mein "Notifications: Allow" karein.', 'Notifications are blocked. Allow them in the browser’s site settings (🔒 icon).', 'नोटिफ़िकेशन बंद हैं।')}
      </p>
    );
  return (
    <button
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        setState(await enablePush().catch(() => 'off' as PushState));
        setBusy(false);
      }}
      className="ds-btn w-full bg-amber-100 text-amber-900 hover:bg-amber-200"
    >
      <Bell className="w-4 h-4" />
      {busy ? L('Chalu ho raha hai...', 'Turning on...', 'चालू हो रहा है...') : L('Naya khata khulte hi phone par notification paayein', 'Get a phone notification for every new account', 'नया खाता खुलते ही नोटिफ़िकेशन पाएँ')}
    </button>
  );
};
