/**
 * Web Push to the shop owner's phone, even when the app is closed (Chrome / Edge / Firefox on Android and
 * desktop; iPhone when the app is added to the home screen).
 *
 * No extra setup: on first use the server makes its own VAPID key pair and keeps it in the database.
 * (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY can be set to use your own.) Pushes carry no data: the phone's
 * service worker wakes up and asks the server what happened, so nothing has to be encrypted here.
 */
import crypto from 'node:crypto';
import type { Express, Response } from 'express';
import { AuthedRequest, requireRole } from './auth.js';
import { getStore, PushSub } from './store.js';

const b64url = (b: Buffer) => b.toString('base64url');

interface Vapid {
  publicKey: string; // base64url, 65-byte uncompressed point
  privateKey: string; // base64url, 32 bytes
}

let cached: Promise<Vapid> | null = null;

export function vapidKeys(): Promise<Vapid> {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    return Promise.resolve({ publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY });
  }
  cached ??= (async () => {
    const store = await getStore();
    const have = await store.getKv('vapid');
    if (have) return JSON.parse(have) as Vapid;
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.generateKeys();
    const fresh: Vapid = { publicKey: b64url(ecdh.getPublicKey()), privateKey: b64url(ecdh.getPrivateKey()) };
    // Two servers may race on the first call: the one stored first wins for both.
    return JSON.parse(await store.setKvOnce('vapid', JSON.stringify(fresh))) as Vapid;
  })().catch((e) => {
    cached = null;
    throw e;
  });
  return cached;
}

/** ES256 JWT for the push service (RFC 8292). */
export function vapidJwt(audience: string, keys: Vapid, subject: string, now = Date.now()): string {
  const pub = Buffer.from(keys.publicKey, 'base64url');
  const key = crypto.createPrivateKey({
    key: { kty: 'EC', crv: 'P-256', x: b64url(pub.subarray(1, 33)), y: b64url(pub.subarray(33, 65)), d: keys.privateKey },
    format: 'jwk',
  });
  const header = b64url(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64url(Buffer.from(JSON.stringify({ aud: audience, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const sig = crypto.sign('sha256', Buffer.from(`${header}.${body}`), { key, dsaEncoding: 'ieee-p1363' });
  return `${header}.${body}.${b64url(sig)}`;
}

const ALLOWED_PUSH_HOSTS = /(^|\.)(googleapis\.com|mozilla\.com|mozaws\.net|windows\.com|notify\.windows\.com|push\.apple\.com)$/;

function validSub(v: unknown): PushSub | null {
  const s = v as PushSub;
  if (!s || typeof s.endpoint !== 'string' || s.endpoint.length > 1000) return null;
  let url: URL;
  try {
    url = new URL(s.endpoint);
  } catch {
    return null;
  }
  // Only real browser push services: the server must not be made to call arbitrary URLs.
  if (url.protocol !== 'https:' || !ALLOWED_PUSH_HOSTS.test(url.hostname)) return null;
  const p256dh = String(s.keys?.p256dh ?? '');
  const auth = String(s.keys?.auth ?? '');
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(p256dh) || !/^[A-Za-z0-9_-]{8,100}$/.test(auth)) return null;
  return { endpoint: s.endpoint, keys: { p256dh, auth } };
}

/** Wakes every subscribed device of the shop. Never throws. */
export async function pushToShop(shopId: string, subject: string): Promise<number> {
  try {
    const store = await getStore();
    const subs = await store.listPushSubs(shopId);
    if (!subs.length) return 0;
    const keys = await vapidKeys();
    let sent = 0;
    await Promise.all(
      subs.map(async (s) => {
        try {
          const aud = new URL(s.endpoint).origin;
          const r = await fetch(s.endpoint, {
            method: 'POST',
            headers: { TTL: '3600', Urgency: 'high', Topic: 'ds-join', Authorization: `vapid t=${vapidJwt(aud, keys, subject)}, k=${keys.publicKey}`, 'Content-Length': '0' },
          });
          if (r.status === 404 || r.status === 410) await store.deletePushSub(s.endpoint);
          else if (r.ok) sent++;
        } catch {
          // push service unreachable: the app's own check still finds the request
        }
      }),
    );
    return sent;
  } catch {
    return 0;
  }
}

export function registerPushRoutes(app: Express) {
  const shop = requireRole('shop');

  app.get('/api/push/key', async (_req, res: Response) => {
    try {
      res.json({ key: (await vapidKeys()).publicKey });
    } catch {
      res.status(503).json({ error: 'Push abhi band hai' });
    }
  });

  app.post('/api/shop/push/subscribe', shop, async (req: AuthedRequest, res: Response) => {
    const sub = validSub(req.body?.subscription);
    if (!sub) return res.status(400).json({ error: 'Subscription galat hai' });
    await (await getStore()).addPushSub(req.session!.sub, sub);
    return res.json({ ok: true });
  });

  app.post('/api/shop/push/unsubscribe', shop, async (req: AuthedRequest, res: Response) => {
    const endpoint = String(req.body?.endpoint ?? '');
    const store = await getStore();
    if ((await store.listPushSubs(req.session!.sub)).some((s) => s.endpoint === endpoint)) await store.deletePushSub(endpoint);
    return res.json({ ok: true });
  });
}
