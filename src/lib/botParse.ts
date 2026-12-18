/**
 * Reads a WhatsApp message from the shop owner ("Gupta ji 2 kilo cheeni, 3 Maggi udhaar") into a khata entry:
 * who, what kind (udhaar / jama / bikri), which catalog items and how many, and the amount. When no rupee amount
 * is said, the amount is worked out from the items' rates. Rule based: works without AI and without internet.
 */
import { findAmountCandidates } from './hindiNumbers.js';
import { matchProduct } from './productMatch.js';
import { parseKhataText, type KhataIntent } from './khataParser.js';
import type { MatchableCustomer } from './customerMatch.js';

export interface BotProduct {
  id: string;
  name: string;
  aliases: string[];
  unit: string;
  price_paise?: number;
  mrp_paise?: number;
}

export interface BotItem {
  product_id: string;
  name: string;
  qty: number;
  unit: string;
  rate_paise: number;
}

export interface BotParse {
  intent: KhataIntent;
  customer_id: string | null;
  customer_name: string;
  candidate_ids: string[];
  amount_paise: number | null;
  /** true when the amount came from the item rates (nothing was said in rupees). */
  amount_from_items: boolean;
  items: BotItem[];
  /** Item names not found in the catalog. */
  unknown_items: string[];
  note: string;
  expense_book?: 'business' | 'self';
  expense_category?: string;
}

const SPLIT = /[,;\n]+|\s+(?:aur|and|evam|or|tatha|\+|&)\s+/i;
const round = (n: number) => Math.round(n * 1000) / 1000;

/** Catalog items and quantities in the text; `rest` is the text with those parts taken out. */
export function extractItems<P extends BotProduct>(text: string, catalog: P[]): { items: BotItem[]; rest: string; unknown: string[] } {
  const items: BotItem[] = [];
  const rest: string[] = [];
  const unknown: string[] = [];
  for (const raw of text.split(SPLIT)) {
    const seg = raw.trim();
    if (!seg) continue;
    const p = catalog.length ? matchProduct(seg, catalog) : null;
    const nums = findAmountCandidates(seg);
    if (!p) {
      // "3 bread" with a count but no catalog match: tell the owner, keep the rest for the amount.
      const qtyOnly = nums.length === 1 && !nums[0].currencyMarked;
      const words = seg
        .replace(/[\d.]+/g, ' ')
        .replace(/\b(kg|kilo|g|gm|gram|ltr|litre|liter|l|ml|pc|pcs|packet|pkt|dabba|bottle|piece)\b/gi, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      if (qtyOnly && words.length >= 1 && words.length <= 2 && !/\b(rs|rupay|rupaye|rupee|rupees|udhaar|udhar|jama|diye|diya|bikri|ji)\b/i.test(seg)) unknown.push(seg);
      else rest.push(seg);
      continue;
    }
    const qtyCand = nums.find((n) => n.isQuantity) ?? nums.find((n) => !n.currencyMarked);
    const money = nums.find((n) => n.currencyMarked);
    const qty = qtyCand && qtyCand.value > 0 && qtyCand.value < 10_000 ? qtyCand.value : 1;
    const rate = p.price_paise ?? p.mrp_paise ?? 0;
    const line: BotItem = { product_id: p.id, name: p.name, qty: round(qty), unit: p.unit, rate_paise: money ? Math.round((money.value * 100) / qty) : rate };
    const same = items.find((it) => it.product_id === p.id);
    if (same) same.qty = round(same.qty + line.qty);
    else items.push(line);
    // Keep words that are not the item (the customer's name, "udhaar") for the khata parser.
    const leftover = seg.replace(/\d+(\.\d+)?/g, ' ');
    rest.push(leftover);
  }
  return { items, rest: rest.join(' ').replace(/\s+/g, ' ').trim(), unknown };
}

/** The words before the first number ("Gupta ji 2 kilo..." -> "Gupta ji"), for an unknown customer. */
function spokenName(text: string): string {
  const head = text.split(/\d|₹/)[0].replace(/\b(ko|ne|ka|ki|ke|se)\s*$/i, '').trim();
  return head.split(/\s+/).length <= 4 ? head : '';
}

export function parseBotMessage<C extends MatchableCustomer, P extends BotProduct>(text: string, customers: C[], catalog: P[]): BotParse {
  const { items, rest, unknown } = extractItems(text, catalog);
  // Customer and intent from the whole message; the amount only from the parts that are not items.
  const whole = parseKhataText(text, customers);
  const restParse = parseKhataText(rest || text, customers);
  const said = items.length ? findAmountCandidates(rest).filter((c) => c.currencyMarked || c.value >= 10).sort((a, b) => b.value - a.value)[0] : null;
  const itemsTotal = items.reduce((s, it) => s + Math.round(it.qty * it.rate_paise), 0);
  let amount_paise: number | null;
  let fromItems = false;
  if (items.length) {
    if (said) amount_paise = Math.round(said.value * 100);
    else {
      amount_paise = itemsTotal > 0 ? itemsTotal : null;
      fromItems = itemsTotal > 0;
    }
  } else {
    amount_paise = whole.amount_paise;
    // "Pooja 2 bread udhaar": a small number without ₹ / rupaye is a count, not the amount. Ask instead.
    const best = findAmountCandidates(text).filter((c) => !c.isQuantity).sort((a, b) => b.value - a.value)[0];
    if (best && !best.currencyMarked && best.value < 10) amount_paise = null;
  }
  if (items.length && /₹|\brs\.?\b|rupa?y|rupee/i.test(text) && !said) fromItems = false;

  let intent = whole.intent;
  if (items.length && (intent === 'unknown' || intent === 'add_customer' || intent === 'query_balance')) intent = whole.matched_customer_id ? 'add_credit' : 'add_sale';
  // "le gaye" with items is udhaar even if a payment word slipped in ("diya" as in "saman diya").
  if (items.length && intent === 'add_payment' && /\b(udhaar|udhar|le gaye|le gaya|le gayi|likh)/i.test(text)) intent = 'add_credit';

  // "Sunita ne diye" / "Sharma ji udhaar": the words say what happened, the amount is missing. Ask for it.
  const cands = whole.candidate_customer_ids.length ? whole.candidate_customer_ids : restParse.candidate_customer_ids;
  let customer_id = whole.matched_customer_id ?? restParse.matched_customer_id;
  if (intent === 'unknown' && amount_paise == null && cands.length) {
    if (/\b(diye|diya|di|de gaye|de gaya|de gayi|jama|paid|lautaye|wapas)\b/i.test(text)) intent = 'add_payment';
    else if (/\b(udhaar|udhar|le gaye|le gaya|le gayi|likh|likho|likhna)\b/i.test(text)) intent = 'add_credit';
    if (intent !== 'unknown' && cands.length === 1) customer_id = cands[0];
  }
  // The full name written in the message wins over fuzzy candidates.
  if (!customer_id && intent !== 'unknown') {
    const low = text.toLowerCase();
    const exact = customers.filter((c) => c.name && low.includes(c.name.toLowerCase().replace(/\s*\(.*\)\s*$/, '').trim()));
    if (exact.length === 1) customer_id = exact[0].id;
  }
  return {
    intent,
    customer_id,
    customer_name: customer_id ? (customers.find((c) => c.id === customer_id)?.name ?? whole.customer_name) : spokenName(text) || whole.customer_name,
    candidate_ids: whole.candidate_customer_ids.length ? whole.candidate_customer_ids : restParse.candidate_customer_ids,
    amount_paise,
    amount_from_items: fromItems,
    items,
    unknown_items: unknown,
    note: items.length ? items.map((it) => `${it.name} ×${it.qty}`).join(', ') : whole.items_note ?? '',
    ...(intent === 'add_expense' ? { expense_book: whole.expense_book ?? 'business', expense_category: whole.expense_category ?? 'Other' } : {}),
  };
}
