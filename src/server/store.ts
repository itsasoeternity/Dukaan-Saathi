/**
 * Server storage for vendor accounts and each shop's synced khata.
 *
 * - DATABASE_URL set  -> Postgres (works with Neon / Supabase / Vercel Postgres). Use this on Vercel.
 * - otherwise         -> a JSON file in DATA_DIR (default ./data). Fine for local use and a single Node server.
 *   On Vercel without DATABASE_URL the file lives in /tmp and is lost on every cold start.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { JoinRequest, PaymentRequest, ShopData, ShopRecord } from './types';

export interface Store {
  kind: 'postgres' | 'file';
  persistent: boolean;
  listShops(): Promise<ShopRecord[]>;
  getShop(id: string): Promise<ShopRecord | null>;
  getShopByEmail(email: string): Promise<ShopRecord | null>;
  createShop(r: ShopRecord): Promise<void>;
  updateShop(id: string, patch: Partial<ShopRecord>): Promise<ShopRecord | null>;
  deleteShop(id: string): Promise<void>;
  getData(id: string): Promise<ShopData | null>;
  saveData(id: string, data: ShopData, patch: Partial<ShopRecord>): Promise<void>;
  /** Customers who scanned the shop's QR / NFC and asked for a khata. Kept apart from the synced blob. */
  addJoin(j: JoinRequest): Promise<void>;
  listJoins(shopId: string): Promise<JoinRequest[]>;
  deleteJoins(shopId: string, ids: string[]): Promise<void>;
  /** Removes one request and returns it, or null when another device already took it. */
  claimJoin(shopId: string, id: string): Promise<JoinRequest | null>;
  /** Web Push subscriptions of the shop owner's phones and computers. */
  addPushSub(shopId: string, sub: PushSub): Promise<void>;
  listPushSubs(shopId: string): Promise<PushSub[]>;
  deletePushSub(endpoint: string): Promise<void>;
  /** Requests from the last few minutes, taken or not (for the phone notification text). */
  recentJoins(shopId: string, sinceIso: string): Promise<JoinRequest[]>;
  /** Small server settings (e.g. the Web Push keys). setKv keeps an existing value and returns the stored one. */
  getKv(key: string): Promise<string | null>;
  setKvOnce(key: string, value: string): Promise<string>;
  setKv(key: string, value: string): Promise<void>;
  /** Premium payments reported by shops (newest first). Without shopId: all shops. */
  addPayment(p: PaymentRequest): Promise<void>;
  listPayments(shopId?: string): Promise<PaymentRequest[]>;
  getPayment(id: string): Promise<PaymentRequest | null>;
  updatePayment(id: string, patch: Partial<PaymentRequest>): Promise<PaymentRequest | null>;
}

export interface PushSub {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/* ------------------------------ JSON file ------------------------------ */

interface FileShape {
  shops: Record<string, ShopRecord>;
  data: Record<string, ShopData>;
  joins?: Record<string, JoinRequest[]>;
  push?: Record<string, PushSub[]>;
  kv?: Record<string, string>;
  payments?: PaymentRequest[];
}

class FileStore implements Store {
  kind = 'file' as const;
  persistent: boolean;
  private file: string;
  private cache: FileShape | null = null;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(dir: string, persistent: boolean) {
    fs.mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, 'dukaan-saathi.json');
    this.persistent = persistent;
  }

  private load(): FileShape {
    if (this.cache) return this.cache;
    try {
      this.cache = JSON.parse(fs.readFileSync(this.file, 'utf8')) as FileShape;
    } catch {
      this.cache = { shops: {}, data: {} };
    }
    return this.cache;
  }

  /** Serialise writes and write atomically (temp file + rename). */
  private write(mutate: (s: FileShape) => void): Promise<void> {
    const run = async () => {
      const s = this.load();
      mutate(s);
      const tmp = `${this.file}.${process.pid}.tmp`;
      await fs.promises.writeFile(tmp, JSON.stringify(s));
      await fs.promises.rename(tmp, this.file);
    };
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => undefined);
    return p;
  }

  async listShops() {
    return Object.values(this.load().shops).sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  async getShop(id: string) {
    return this.load().shops[id] ?? null;
  }
  async getShopByEmail(email: string) {
    const e = email.trim().toLowerCase();
    return Object.values(this.load().shops).find((s) => s.email === e) ?? null;
  }
  async createShop(r: ShopRecord) {
    await this.write((s) => {
      s.shops[r.id] = r;
    });
  }
  async updateShop(id: string, patch: Partial<ShopRecord>) {
    let out: ShopRecord | null = null;
    await this.write((s) => {
      if (!s.shops[id]) return;
      s.shops[id] = { ...s.shops[id], ...patch, id };
      out = s.shops[id];
    });
    return out;
  }
  async deleteShop(id: string) {
    await this.write((s) => {
      delete s.shops[id];
      delete s.data[id];
      if (s.joins) delete s.joins[id];
      if (s.payments) s.payments = s.payments.filter((p) => p.shop_id !== id);
    });
  }
  async addPayment(p: PaymentRequest) {
    await this.write((s) => {
      (s.payments ??= []).push(p);
    });
  }
  async listPayments(shopId?: string) {
    return (this.load().payments ?? []).filter((p) => !shopId || p.shop_id === shopId).sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  async getPayment(id: string) {
    return (this.load().payments ?? []).find((p) => p.id === id) ?? null;
  }
  async updatePayment(id: string, patch: Partial<PaymentRequest>) {
    let out: PaymentRequest | null = null;
    await this.write((s) => {
      const i = (s.payments ?? []).findIndex((p) => p.id === id);
      if (i < 0) return;
      s.payments![i] = { ...s.payments![i], ...patch, id };
      out = s.payments![i];
    });
    return out;
  }
  async getData(id: string) {
    return this.load().data[id] ?? null;
  }
  async saveData(id: string, data: ShopData, patch: Partial<ShopRecord>) {
    await this.write((s) => {
      if (!s.shops[id]) return;
      s.data[id] = data;
      s.shops[id] = { ...s.shops[id], ...patch, id };
    });
  }
  async addJoin(j: JoinRequest) {
    await this.write((s) => {
      s.joins ??= {};
      const week = new Date(Date.now() - 7 * 864e5).toISOString();
      s.joins[j.shop_id] = (s.joins[j.shop_id] ?? []).filter((x) => !x.claimed_at || x.claimed_at > week);
      s.joins[j.shop_id].push(j);
    });
  }
  async listJoins(shopId: string) {
    return (this.load().joins?.[shopId] ?? []).filter((j) => !j.claimed_at).sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  async recentJoins(shopId: string, sinceIso: string) {
    return (this.load().joins?.[shopId] ?? []).filter((j) => j.created_at >= sinceIso).sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  async getKv(key: string) {
    return this.load().kv?.[key] ?? null;
  }
  async setKv(key: string, value: string) {
    await this.write((s) => {
      (s.kv ??= {})[key] = value;
    });
  }
  async setKvOnce(key: string, value: string) {
    await this.write((s) => {
      s.kv ??= {};
      s.kv[key] ??= value;
    });
    return this.load().kv![key];
  }
  async deleteJoins(shopId: string, ids: string[]) {
    await this.write((s) => {
      if (s.joins?.[shopId]) s.joins[shopId] = s.joins[shopId].filter((j) => !ids.includes(j.id));
    });
  }
  async claimJoin(shopId: string, id: string) {
    let out: JoinRequest | null = null;
    await this.write((s) => {
      const j = s.joins?.[shopId]?.find((x) => x.id === id && !x.claimed_at);
      if (j) {
        j.claimed_at = new Date().toISOString();
        out = j;
      }
    });
    return out;
  }
  async addPushSub(shopId: string, sub: PushSub) {
    await this.write((s) => {
      s.push ??= {};
      for (const k of Object.keys(s.push)) s.push[k] = s.push[k].filter((x) => x.endpoint !== sub.endpoint);
      (s.push[shopId] ??= []).push(sub);
      s.push[shopId] = s.push[shopId].slice(-10);
    });
  }
  async listPushSubs(shopId: string) {
    return this.load().push?.[shopId] ?? [];
  }
  async deletePushSub(endpoint: string) {
    await this.write((s) => {
      for (const k of Object.keys(s.push ?? {})) s.push![k] = s.push![k].filter((x) => x.endpoint !== endpoint);
    });
  }
}

/* ------------------------------ Postgres ------------------------------- */

type PgPool = {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>;
};

const COLUMNS = [
  'id', 'email', 'password_hash', 'name', 'owner', 'phone', 'upi_id', 'status', 'plan', 'admin_notes',
  'created_at', 'updated_at', 'last_sync_at', 'stats', 'trial_ends_at', 'premium_until', 'kind',
] as const;

function rowToShop(r: Record<string, unknown>): ShopRecord {
  const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v == null ? null : String(v));
  return {
    id: String(r.id),
    email: String(r.email),
    password_hash: String(r.password_hash),
    name: String(r.name ?? ''),
    owner: String(r.owner ?? ''),
    phone: String(r.phone ?? ''),
    upi_id: String(r.upi_id ?? ''),
    status: r.status === 'suspended' ? 'suspended' : 'active',
    plan: (['free', 'basic', 'pro'].includes(String(r.plan)) ? r.plan : 'free') as ShopRecord['plan'],
    admin_notes: String(r.admin_notes ?? ''),
    created_at: iso(r.created_at) ?? new Date().toISOString(),
    updated_at: iso(r.updated_at) ?? new Date().toISOString(),
    last_sync_at: iso(r.last_sync_at),
    stats: (r.stats as ShopRecord['stats']) ?? null,
    trial_ends_at: iso(r.trial_ends_at),
    premium_until: iso(r.premium_until),
    kind: r.kind === 'personal' ? 'personal' : 'shop',
  };
}

class PgStore implements Store {
  kind = 'postgres' as const;
  persistent = true;
  private ready: Promise<void>;

  constructor(private pool: PgPool) {
    this.ready = this.pool
      .query(`
        CREATE TABLE IF NOT EXISTS ds_shops (
          id text PRIMARY KEY,
          email text UNIQUE NOT NULL,
          password_hash text NOT NULL,
          name text NOT NULL DEFAULT '',
          owner text NOT NULL DEFAULT '',
          phone text NOT NULL DEFAULT '',
          upi_id text NOT NULL DEFAULT '',
          status text NOT NULL DEFAULT 'active',
          plan text NOT NULL DEFAULT 'free',
          admin_notes text NOT NULL DEFAULT '',
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now(),
          last_sync_at timestamptz,
          stats jsonb,
          data jsonb
        )`)
      .then(() =>
        this.pool.query(`
          CREATE TABLE IF NOT EXISTS ds_join_requests (
            id text PRIMARY KEY,
            shop_id text NOT NULL REFERENCES ds_shops(id) ON DELETE CASCADE,
            created_at timestamptz NOT NULL DEFAULT now(),
            body jsonb NOT NULL
          )`),
      )
      .then(() => this.pool.query('CREATE INDEX IF NOT EXISTS ds_join_requests_shop ON ds_join_requests (shop_id, created_at DESC)'))
      .then(() => this.pool.query('ALTER TABLE ds_join_requests ADD COLUMN IF NOT EXISTS claimed_at timestamptz'))
      .then(() => this.pool.query('ALTER TABLE ds_shops ADD COLUMN IF NOT EXISTS trial_ends_at timestamptz'))
      .then(() => this.pool.query('ALTER TABLE ds_shops ADD COLUMN IF NOT EXISTS premium_until timestamptz'))
      .then(() => this.pool.query("ALTER TABLE ds_shops ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'shop'"))
      .then(() =>
        this.pool.query(`
          CREATE TABLE IF NOT EXISTS ds_payments (
            id text PRIMARY KEY,
            shop_id text NOT NULL REFERENCES ds_shops(id) ON DELETE CASCADE,
            created_at timestamptz NOT NULL DEFAULT now(),
            body jsonb NOT NULL
          )`),
      )
      .then(() => this.pool.query('CREATE TABLE IF NOT EXISTS ds_kv (key text PRIMARY KEY, value text NOT NULL)'))
      .then(() =>
        this.pool.query(`
          CREATE TABLE IF NOT EXISTS ds_push_subs (
            endpoint text PRIMARY KEY,
            shop_id text NOT NULL REFERENCES ds_shops(id) ON DELETE CASCADE,
            body jsonb NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now()
          )`),
      )
      .then(() => undefined);
  }

  private async q(sql: string, params: unknown[] = []) {
    await this.ready;
    return (await this.pool.query(sql, params)).rows;
  }

  async listShops() {
    const rows = await this.q(`SELECT ${COLUMNS.join(',')} FROM ds_shops ORDER BY created_at DESC`);
    return rows.map(rowToShop);
  }
  async getShop(id: string) {
    const rows = await this.q(`SELECT ${COLUMNS.join(',')} FROM ds_shops WHERE id = $1`, [id]);
    return rows[0] ? rowToShop(rows[0]) : null;
  }
  async getShopByEmail(email: string) {
    const rows = await this.q(`SELECT ${COLUMNS.join(',')} FROM ds_shops WHERE email = $1`, [email.trim().toLowerCase()]);
    return rows[0] ? rowToShop(rows[0]) : null;
  }
  async createShop(r: ShopRecord) {
    const values = COLUMNS.map((c) => (c === 'stats' ? JSON.stringify(r.stats) : r[c]));
    await this.q(
      `INSERT INTO ds_shops (${COLUMNS.join(',')}) VALUES (${COLUMNS.map((_, i) => `$${i + 1}`).join(',')})`,
      values,
    );
  }
  private patchSql(patch: Partial<ShopRecord>, start: number) {
    const keys = (Object.keys(patch) as Array<keyof ShopRecord>).filter((k) => k !== 'id' && (COLUMNS as readonly string[]).includes(k));
    return {
      sets: keys.map((k, i) => `${k} = $${start + i}`),
      values: keys.map((k) => (k === 'stats' ? JSON.stringify(patch[k]) : patch[k])),
    };
  }
  async updateShop(id: string, patch: Partial<ShopRecord>) {
    const { sets, values } = this.patchSql(patch, 2);
    if (sets.length) await this.q(`UPDATE ds_shops SET ${sets.join(', ')} WHERE id = $1`, [id, ...values]);
    return this.getShop(id);
  }
  async deleteShop(id: string) {
    await this.q('DELETE FROM ds_shops WHERE id = $1', [id]);
  }
  async getData(id: string) {
    const rows = await this.q('SELECT data FROM ds_shops WHERE id = $1', [id]);
    return (rows[0]?.data as ShopData | undefined) ?? null;
  }
  async saveData(id: string, data: ShopData, patch: Partial<ShopRecord>) {
    const { sets, values } = this.patchSql(patch, 3);
    await this.q(`UPDATE ds_shops SET data = $2${sets.length ? ', ' + sets.join(', ') : ''} WHERE id = $1`, [id, JSON.stringify(data), ...values]);
  }
  async addJoin(j: JoinRequest) {
    await this.q("DELETE FROM ds_join_requests WHERE shop_id = $1 AND claimed_at < now() - interval '7 days'", [j.shop_id]);
    await this.q('INSERT INTO ds_join_requests (id, shop_id, created_at, body) VALUES ($1, $2, $3, $4)', [j.id, j.shop_id, j.created_at, JSON.stringify(j)]);
  }
  async listJoins(shopId: string) {
    const rows = await this.q('SELECT body FROM ds_join_requests WHERE shop_id = $1 AND claimed_at IS NULL ORDER BY created_at DESC LIMIT 200', [shopId]);
    return rows.map((r) => r.body as JoinRequest);
  }
  async deleteJoins(shopId: string, ids: string[]) {
    if (ids.length) await this.q('DELETE FROM ds_join_requests WHERE shop_id = $1 AND id = ANY($2)', [shopId, ids]);
  }
  async claimJoin(shopId: string, id: string) {
    const rows = await this.q(
      'UPDATE ds_join_requests SET claimed_at = now() WHERE shop_id = $1 AND id = $2 AND claimed_at IS NULL RETURNING body',
      [shopId, id],
    );
    return (rows[0]?.body as JoinRequest | undefined) ?? null;
  }
  async recentJoins(shopId: string, sinceIso: string) {
    const rows = await this.q('SELECT body FROM ds_join_requests WHERE shop_id = $1 AND created_at >= $2 ORDER BY created_at DESC LIMIT 10', [shopId, sinceIso]);
    return rows.map((r) => r.body as JoinRequest);
  }
  async getKv(key: string) {
    const rows = await this.q('SELECT value FROM ds_kv WHERE key = $1', [key]);
    return rows[0] ? String(rows[0].value) : null;
  }
  async setKv(key: string, value: string) {
    await this.q('INSERT INTO ds_kv (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2', [key, value]);
  }
  async setKvOnce(key: string, value: string) {
    await this.q('INSERT INTO ds_kv (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING', [key, value]);
    return (await this.getKv(key)) ?? value;
  }
  async addPushSub(shopId: string, sub: PushSub) {
    await this.q(
      'INSERT INTO ds_push_subs (endpoint, shop_id, body) VALUES ($1, $2, $3) ON CONFLICT (endpoint) DO UPDATE SET shop_id = $2, body = $3',
      [sub.endpoint, shopId, JSON.stringify(sub)],
    );
  }
  async listPushSubs(shopId: string) {
    const rows = await this.q('SELECT body FROM ds_push_subs WHERE shop_id = $1 ORDER BY created_at DESC LIMIT 10', [shopId]);
    return rows.map((r) => r.body as PushSub);
  }
  async deletePushSub(endpoint: string) {
    await this.q('DELETE FROM ds_push_subs WHERE endpoint = $1', [endpoint]);
  }
  async addPayment(p: PaymentRequest) {
    await this.q('INSERT INTO ds_payments (id, shop_id, created_at, body) VALUES ($1, $2, $3, $4)', [p.id, p.shop_id, p.created_at, JSON.stringify(p)]);
  }
  async listPayments(shopId?: string) {
    const rows = shopId
      ? await this.q('SELECT body FROM ds_payments WHERE shop_id = $1 ORDER BY created_at DESC LIMIT 100', [shopId])
      : await this.q('SELECT body FROM ds_payments ORDER BY created_at DESC LIMIT 500');
    return rows.map((r) => r.body as PaymentRequest);
  }
  async getPayment(id: string) {
    const rows = await this.q('SELECT body FROM ds_payments WHERE id = $1', [id]);
    return (rows[0]?.body as PaymentRequest | undefined) ?? null;
  }
  async updatePayment(id: string, patch: Partial<PaymentRequest>) {
    const cur = await this.getPayment(id);
    if (!cur) return null;
    const next = { ...cur, ...patch, id };
    await this.q('UPDATE ds_payments SET body = $2 WHERE id = $1', [id, JSON.stringify(next)]);
    return next;
  }
}

/* ------------------------------- factory ------------------------------- */

let store: Promise<Store> | null = null;

export function getStore(): Promise<Store> {
  if (store) return store;
  store = (async () => {
    const url = process.env.DATABASE_URL;
    if (url) {
      const pg = await import('pg');
      const Pool = (pg.default ?? pg).Pool;
      const needsSsl = !/localhost|127\.0\.0\.1/.test(url) && !/sslmode=disable/.test(url);
      const pool = new Pool({ connectionString: url, max: 3, ssl: needsSsl ? { rejectUnauthorized: false } : undefined });
      return new PgStore(pool as unknown as PgPool);
    }
    const onVercel = Boolean(process.env.VERCEL);
    const dir = process.env.DATA_DIR || (onVercel ? '/tmp/dukaan-saathi' : path.join(process.cwd(), 'data'));
    return new FileStore(dir, !onVercel);
  })();
  return store;
}
