/**
 * Shopkeeper testimonials, only with consent.
 *
 * A shop owner writes a short quote about the app (and, if they choose, the "Saathi ne ₹X wapas
 * dilaya" number). It can be used publicly only because they ticked the consent box, and they can
 * withdraw it any time from Settings. No customer data is ever part of it. The admin sees the list
 * to use real quotes in pitches; nothing here is made up or edited by the server.
 */
import type { Express, Response } from 'express';
import { AuthedRequest, requireRole } from './auth.js';
import { getStore } from './store.js';

export interface Testimonial {
  shop_id: string;
  quote: string;
  display_name: string;
  city: string;
  /** "Saathi ne is mahine ₹X wapas dilaya" at the time of writing, if the owner chose to include it. */
  recovered_paise: number | null;
  /** Optional before/after in the owner's own words, e.g. "Pehle ₹20,000 phansa rehta tha, ab ₹8,000". */
  before_after: string;
  consent_text: string;
  consented_at: string;
  updated_at: string;
}

const KV = 'testimonials';
const MAX = 2000;
export const TESTIMONIAL_CONSENT =
  'Main ijaazat deta/deti hoon ki Dukaan Saathi mera yeh anubhav, mera naam/dukaan ka naam aur shehar website, social media aur pitch mein dikha sakta hai. Main ise kabhi bhi Settings se hata sakta/sakti hoon.';

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

async function readAll(): Promise<Testimonial[]> {
  try {
    const list = JSON.parse((await (await getStore()).getKv(KV)) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
const writeAll = async (list: Testimonial[]) => (await getStore()).setKv(KV, JSON.stringify(list.slice(-MAX)));

export function registerTestimonialRoutes(app: Express) {
  const shopRole = requireRole('shop');
  const admin = requireRole('admin');

  app.get('/api/shop/testimonial', shopRole, async (req: AuthedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const mine = (await readAll()).find((t) => t.shop_id === req.session!.sub) ?? null;
    res.json({ testimonial: mine, consent_text: TESTIMONIAL_CONSENT });
  });

  app.post('/api/shop/testimonial', shopRole, async (req: AuthedRequest, res: Response) => {
    const b = req.body ?? {};
    if (b.consent !== true) return res.status(400).json({ error: 'Ijaazat ka box tick kijiye' });
    const quote = clean(b.quote, 500);
    if (quote.length < 10) return res.status(400).json({ error: 'Apna anubhav thoda aur likhiye' });
    const display_name = clean(b.display_name, 80);
    if (!display_name) return res.status(400).json({ error: 'Naam likhiye' });
    const rp = Number(b.recovered_paise);
    const now = new Date().toISOString();
    const list = await readAll();
    const prev = list.find((t) => t.shop_id === req.session!.sub);
    const item: Testimonial = {
      shop_id: req.session!.sub,
      quote,
      display_name,
      city: clean(b.city, 60),
      recovered_paise: Number.isInteger(rp) && rp > 0 && rp < 1e11 ? rp : null,
      before_after: clean(b.before_after, 200),
      consent_text: TESTIMONIAL_CONSENT,
      consented_at: prev?.consented_at ?? now,
      updated_at: now,
    };
    await writeAll([...list.filter((t) => t.shop_id !== item.shop_id), item]);
    res.json({ testimonial: item });
  });

  /** Withdraw consent: the quote is deleted, not just hidden. */
  app.delete('/api/shop/testimonial', shopRole, async (req: AuthedRequest, res: Response) => {
    const list = await readAll();
    await writeAll(list.filter((t) => t.shop_id !== req.session!.sub));
    res.json({ ok: true });
  });

  app.get('/api/admin/testimonials', admin, async (_req: AuthedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const list = (await readAll()).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    res.json({ testimonials: list });
  });
}
