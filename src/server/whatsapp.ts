/**
 * Optional: send a campaign to many customers in one click through the WhatsApp Business Cloud API (Meta).
 *
 * Off unless these are set on the server (Vercel → Settings → Environment Variables):
 *   WHATSAPP_TOKEN            permanent access token of the Meta app (system user)
 *   WHATSAPP_PHONE_NUMBER_ID  the business phone number's id from WhatsApp Manager
 *
 * WhatsApp only lets a business start a chat with an APPROVED template (Meta reviews it, usually in
 * minutes to a day) and charges per conversation. The app turns {naam}, {baaki}... into {{1}}, {{2}}
 * and sends each customer their own values. Without these settings the app falls back to opening
 * WhatsApp for each customer (free, one tap per person).
 */
import type { Express, Response } from 'express';
import { AuthedRequest, requireRole } from './auth.js';
import { requireAccess } from './accounts.js';

const GRAPH = 'https://graph.facebook.com/v21.0';
const MAX_RECIPIENTS = 300;

export function whatsappApiEnabled(): boolean {
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

interface Recipient {
  phone: string;
  params: string[];
}

function validRecipients(v: unknown): Recipient[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_RECIPIENTS) return null;
  const out: Recipient[] = [];
  for (const r of v) {
    if (!r || typeof r !== 'object') return null;
    const phone = String((r as Recipient).phone ?? '').replace(/\D/g, '');
    const params = (r as Recipient).params;
    if (!/^[6-9]\d{9}$/.test(phone) || !Array.isArray(params) || params.length > 10) return null;
    out.push({ phone, params: params.map((p) => String(p).slice(0, 300) || '-') });
  }
  return out;
}

export function registerWhatsAppRoutes(app: Express) {
  const shop = requireRole('shop');

  app.get('/api/whatsapp/status', shop, (_req: AuthedRequest, res: Response) => {
    res.json({ enabled: whatsappApiEnabled() });
  });

  app.post('/api/whatsapp/send-template', shop, requireAccess, async (req: AuthedRequest, res: Response) => {
    if (!whatsappApiEnabled()) return res.status(400).json({ error: 'WhatsApp Business API set nahi hai' });
    const template = String(req.body?.template ?? '').trim();
    const language = String(req.body?.language ?? 'hi').trim();
    const recipients = validRecipients(req.body?.recipients);
    if (!/^[a-z0-9_]{1,512}$/.test(template)) return res.status(400).json({ error: 'Template ka naam sahi likhein (chhote akshar, _ )' });
    if (!/^[a-z]{2}(_[A-Z]{2})?$/.test(language)) return res.status(400).json({ error: 'Language code galat hai' });
    if (!recipients) return res.status(400).json({ error: `1 se ${MAX_RECIPIENTS} grahak chunein` });

    const url = `${GRAPH}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
    const results: Array<{ phone: string; ok: boolean; error?: string }> = [];
    for (const r of recipients) {
      const body = {
        messaging_product: 'whatsapp',
        to: `91${r.phone}`,
        type: 'template',
        template: {
          name: template,
          language: { code: language },
          ...(r.params.length ? { components: [{ type: 'body', parameters: r.params.map((text) => ({ type: 'text', text })) }] } : {}),
        },
      };
      try {
        const resp = await fetch(url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (resp.ok) results.push({ phone: r.phone, ok: true });
        else {
          const j = (await resp.json().catch(() => null)) as { error?: { message?: string } } | null;
          results.push({ phone: r.phone, ok: false, error: j?.error?.message?.slice(0, 160) ?? `HTTP ${resp.status}` });
        }
      } catch {
        results.push({ phone: r.phone, ok: false, error: 'Network error' });
      }
    }
    console.log(JSON.stringify({ t: new Date().toISOString(), event: 'wa_bulk', sent: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length }));
    res.json({ sent: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok), total: results.length });
  });
}
