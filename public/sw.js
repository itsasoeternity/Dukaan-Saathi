/*
 * Dukaan Saathi service worker: lets the app open without signal.
 * - Pages: network first, cached copy when offline.
 * - Built assets (/assets/*, hashed names): cache first.
 * - API calls (/api/*) are never cached: the khata itself lives in the phone's storage and syncs later.
 */
const CACHE = 'dukaan-saathi-v4';
/** Big, rarely used chunks (Excel / PDF export): cached the first time they are used, not up front. */
const SKIP_PRECACHE = /(exceljs|jspdf|html2canvas|purify|index\.es)/;
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg'];

/** Cache the shell plus every built JS/CSS file the page needs, so the very next open works offline. */
async function precache() {
  const cache = await caches.open(CACHE);
  await cache.addAll(SHELL);
  const html = await (await fetch('/index.html', { cache: 'no-store' })).text();
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  // Screens load as separate chunks that import further chunks: follow the whole chain.
  const seen = new Set(assets);
  const queue = assets.filter((x) => x.endsWith('.js'));
  while (queue.length) {
    const a = queue.shift();
    try {
      const js = await (await fetch(a)).text();
      for (const m of js.matchAll(/["'(/]\.?\/?(?:assets\/)?([A-Za-z0-9_.-]+-[A-Za-z0-9_-]{6,}\.(?:js|css))["')]/g)) {
        const path = `/assets/${m[1]}`;
        if (seen.has(path) || SKIP_PRECACHE.test(path)) continue;
        seen.add(path);
        if (path.endsWith('.js')) queue.push(path);
      }
    } catch {
      // ignore: the asset will be cached on first use instead
    }
  }
  await Promise.all([...seen].map((a) => cache.add(a).catch(() => undefined)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('/index.html', copy));
          return res;
        })
        .catch(() => caches.match('/index.html').then((r) => r || caches.match('/'))),
    );
    return;
  }

  if (url.pathname.startsWith('/assets/') || SHELL.includes(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});

/* ---------------- push: a customer opened a khata by QR / NFC ---------------- */
// Pushes carry no data. Ask the server what happened, tell any open app window to update right away,
// and show a notification with the customer's name, number and amount.
const rupees = (p) => '₹' + Math.round(p / 100).toLocaleString('en-IN');

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      wins.forEach((w) => w.postMessage({ type: 'ds-join' }));
      let title = 'Naya khata khula';
      let body = 'Ek grahak ne QR se khata khola. Dekhne ke liye kholein.';
      try {
        const r = await fetch('/api/shop/joins/recent', { credentials: 'include', cache: 'no-store' });
        const j = r.ok ? await r.json() : null;
        const latest = j && j.joins && j.joins[0];
        if (latest) {
          title = `📒 ${latest.name} ne khata khola`;
          body = `📞 ${latest.phone}` + (latest.amount_paise ? ` • Udhaar ${rupees(latest.amount_paise)}` : '') + ' • Dukaan Saathi mein jud gaya';
          if (j.joins.length > 1) body += ` (+${j.joins.length - 1} aur)`;
        }
      } catch (e) {
        // offline: keep the plain text
      }
      // When the app is open and visible it shows its own banner; still notify so the phone buzzes.
      await self.registration.showNotification(title, { body, icon: '/icon.svg', badge: '/icon.svg', tag: 'ds-join', renotify: true, data: { url: '/?tab=khata' } });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      const w = wins.find((c) => new URL(c.url).origin === self.location.origin);
      if (w) {
        w.postMessage({ type: 'ds-join', open: 'khata' });
        return w.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
