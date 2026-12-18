/**
 * WhatsApp deep links. Everything opens a prefilled chat; the owner taps send. Nothing is sent automatically.
 */
import type { Language } from '../types';
import { localeOf, pick } from '../lib/i18n';

export { createUpiUri, createWhatsAppShareUrl, createWhatsAppUrl } from '../lib/reminders';

export function createDistributorOrderText(
  supplierName: string,
  shopName: string,
  items: Array<{ product_name: string; quantity: number; unit: string }>,
  lang: Language = 'hinglish',
): string {
  const L = (h: string, e: string, hi: string) => pick(lang, h, e, hi);
  const dateStr = new Date().toLocaleDateString(localeOf(lang), { day: 'numeric', month: 'short', year: 'numeric' });
  const itemsText = items.map((item, i) => `${i + 1}. ${item.product_name} — *${item.quantity} ${item.unit}*`).join('\n');
  return [
    `🛒 *${L('Stock order', 'Stock order', 'स्टॉक ऑर्डर')}* — ${dateStr}`,
    '',
    L(`Namaste ${supplierName} ji,`, `Hello ${supplierName},`, `नमस्ते ${supplierName} जी,`),
    L(`*${shopName}* ke liye yeh saman bhejiye:`, `Please send these items for *${shopName}*:`, `*${shopName}* के लिए यह सामान भेजिए:`),
    '',
    itemsText,
    '',
    L(`Kul ${items.length} item. Rate aur delivery ka samay bata dijiye.`, `${items.length} items in total. Please share rates and delivery time.`, `कुल ${items.length} आइटम। रेट और डिलीवरी का समय बता दीजिए।`),
    L('Shukriya! 🙏', 'Thank you! 🙏', 'धन्यवाद! 🙏'),
  ].join('\n');
}
