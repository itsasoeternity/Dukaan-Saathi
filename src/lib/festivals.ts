/**
 * Festival & season stock planner. Works without AI or network: a dated calendar of the festivals and
 * seasons that move kirana sales, and for each one the items whose demand rises, with a typical
 * retailer margin. The next festival is picked automatically and items are ranked by
 * (extra demand x margin), with a boost for items the shop already sells that look low on the shelf.
 *
 * Lunar festival dates are approximate (±1 day); the order-by date leaves room for that.
 */
import type { Product } from '../types';
import { marginPct } from './margin';

export interface FestivalItem {
  name: string;
  category: string;
  /** Extra demand around the festival, in percent (+100 = double). */
  surge: number;
  /** Typical kirana margin in percent of selling price. */
  margin: number;
  why: string;
  /** Lower-case words used to find this item in the shop's catalog. */
  keys: string[];
}

interface FestivalDef {
  id: string;
  name: string;
  emoji: string;
  /** Days before the festival by which stock should be in the shop. */
  lead: number;
  /** Length of a season window in days (0 for a single-day festival). */
  span?: number;
  items: FestivalItem[];
}

const I = (name: string, category: string, surge: number, margin: number, why: string, keys: string[]): FestivalItem => ({
  name,
  category,
  surge,
  margin,
  why,
  keys,
});

const DRY_FRUITS = I('Dry fruits gift pack', 'Dry Fruits', 150, 22, 'Gift aur mithai ke liye', ['dry fruit', 'kaju', 'badam', 'kishmish', 'almond', 'cashew']);
const PUJA = I('Puja samagri (agarbatti, kapoor, roli)', 'Puja', 150, 35, 'Har ghar mein puja', ['agarbatti', 'kapoor', 'roli', 'dhoop', 'puja']);
const GHEE = I('Ghee', 'Dairy', 100, 8, 'Prasad aur mithai', ['ghee']);
const OIL = I('Refined / sarson tel', 'Cooking Oil', 80, 5, 'Talna-bhunna zyada', ['oil', 'tel', 'refined', 'sarson', 'mustard']);
const SUGAR = I('Cheeni', 'Staples', 70, 3, 'Ghar par mithai', ['sugar', 'cheeni', 'chini']);
const COLD = I('Cold drinks', 'Beverages', 120, 15, 'Mehmaan aur party', ['cold drink', 'coke', 'pepsi', 'sprite', 'thums', 'frooti', 'maaza']);
const NAMKEEN = I('Namkeen & chips', 'Snacks', 120, 20, 'Mehmaan-nawazi', ['namkeen', 'bhujia', 'chips', 'kurkure', 'lays', 'haldiram']);
const CHOCO = I('Chocolate gift packs', 'Sweets', 200, 18, 'Gift ke liye', ['chocolate', 'dairy milk', 'celebrations', 'cadbury', 'kitkat']);
const CANDLE = I('Mombatti / diye', 'Decoration', 250, 40, 'Sajawat', ['candle', 'mombatti', 'diya', 'diye']);

const FESTIVALS: Record<string, FestivalDef> = {
  lohri: {
    id: 'lohri', name: 'Lohri / Makar Sankranti', emoji: '🪁', lead: 10, items: [
      I('Til (safed/kala)', 'Staples', 300, 20, 'Til ke laddoo, til-gud', ['til', 'sesame']),
      I('Gud, gajak, rewri', 'Sweets', 300, 25, 'Lohri ka prasad', ['gud', 'jaggery', 'gajak', 'rewri', 'chikki']),
      I('Moongfali', 'Dry Fruits', 250, 15, 'Lohri ki aag mein', ['moongfali', 'peanut', 'mungfali']),
      I('Popcorn / makhana', 'Snacks', 150, 22, 'Lohri prasad', ['popcorn', 'makhana']),
      I('Khichdi chawal + dal', 'Staples', 80, 6, 'Sankranti ki khichdi', ['rice', 'chawal', 'dal', 'urad']),
    ],
  },
  holi: {
    id: 'holi', name: 'Holi', emoji: '🎨', lead: 10, items: [
      I('Gulal / herbal rang', 'Seasonal', 400, 45, 'Holi khelne ke liye', ['gulal', 'rang', 'color']),
      I('Pichkari & balloons', 'Seasonal', 300, 40, 'Bachchon ke liye', ['pichkari', 'balloon']),
      I('Thandai mix', 'Beverages', 200, 25, 'Holi ki thandai', ['thandai']),
      I('Maida & khoya ka saman', 'Staples', 80, 8, 'Gujiya banana', ['maida', 'suji', 'sooji']),
      NAMKEEN, COLD, I('Papad', 'Snacks', 120, 22, 'Holi ke pakwaan', ['papad']), SUGAR,
    ],
  },
  eid: {
    id: 'eid', name: 'Eid ul-Fitr', emoji: '🌙', lead: 12, items: [
      I('Sevaiyan', 'Staples', 400, 20, 'Meethi sevaiyan', ['sevai', 'vermicelli', 'seviyan']),
      I('Khajoor', 'Dry Fruits', 250, 20, 'Roza aur Eid', ['khajoor', 'dates']),
      DRY_FRUITS, I('Basmati chawal', 'Staples', 120, 8, 'Biryani aur pulao', ['basmati', 'rice', 'chawal']),
      I('Doodh powder / condensed milk', 'Dairy', 100, 12, 'Sheer khurma', ['milk powder', 'milkmaid', 'condensed']),
      SUGAR, GHEE, COLD,
    ],
  },
  bakrid: {
    id: 'bakrid', name: 'Bakrid (Eid ul-Adha)', emoji: '🌙', lead: 10, items: [
      I('Basmati chawal', 'Staples', 150, 8, 'Biryani', ['basmati', 'rice', 'chawal']),
      I('Biryani & meat masala', 'Spices', 150, 30, 'Daawat ka khana', ['biryani masala', 'meat masala', 'masala']),
      OIL, GHEE, COLD, I('Pyaz-lahsun paste', 'Spices', 80, 20, 'Khaana banane', ['ginger', 'garlic', 'paste']),
    ],
  },
  rakhi: {
    id: 'rakhi', name: 'Raksha Bandhan', emoji: '🧵', lead: 15, items: [
      I('Rakhi', 'Seasonal', 500, 45, 'Behnon ki pehli khareed', ['rakhi']),
      I('Roli-chawal, puja thali', 'Puja', 200, 40, 'Tilak ki thali', ['roli', 'thali', 'puja']),
      CHOCO, I('Soan papdi / gift mithai', 'Sweets', 150, 22, 'Bhai ke liye mithai', ['soan papdi', 'mithai', 'sweet']),
      DRY_FRUITS,
    ],
  },
  janmashtami: {
    id: 'janmashtami', name: 'Janmashtami', emoji: '🪈', lead: 8, items: [
      I('Makhana', 'Dry Fruits', 200, 22, 'Vrat aur panjiri', ['makhana']),
      I('Dhaniya powder & mishri', 'Spices', 150, 25, 'Panjiri prasad', ['dhaniya', 'mishri', 'coriander']),
      PUJA, DRY_FRUITS, I('Sabudana', 'Staples', 150, 15, 'Vrat ka khana', ['sabudana', 'sago']), GHEE,
    ],
  },
  ganesh: {
    id: 'ganesh', name: 'Ganesh Chaturthi', emoji: '🐘', lead: 8, items: [
      I('Nariyal', 'Puja', 200, 12, 'Puja aur modak', ['coconut', 'nariyal']),
      I('Gud', 'Staples', 120, 10, 'Modak', ['gud', 'jaggery']),
      PUJA, I('Besan & chawal ka atta', 'Staples', 80, 8, 'Modak aur laddoo', ['besan', 'rice flour']), GHEE, CANDLE,
    ],
  },
  navratri: {
    id: 'navratri', name: 'Navratri (vrat)', emoji: '🪔', lead: 10, items: [
      I('Kuttu ka atta', 'Staples', 300, 18, 'Vrat ki poori', ['kuttu', 'buckwheat']),
      I('Singhare ka atta', 'Staples', 250, 18, 'Vrat ka khana', ['singhara', 'singhare']),
      I('Sabudana', 'Staples', 200, 15, 'Khichdi aur vada', ['sabudana', 'sago']),
      I('Sendha namak', 'Spices', 200, 30, 'Vrat mein sirf yahi namak', ['sendha', 'rock salt']),
      I('Makhana', 'Dry Fruits', 150, 22, 'Vrat ka nashta', ['makhana']),
      I('Moongfali', 'Dry Fruits', 100, 15, 'Vrat ka nashta', ['moongfali', 'peanut']),
      PUJA, GHEE,
    ],
  },
  karwa: {
    id: 'karwa', name: 'Karwa Chauth', emoji: '🌕', lead: 7, items: [
      I('Sindoor, bindi, chudi', 'Cosmetics', 200, 40, 'Shringar ka saman', ['sindoor', 'bindi', 'chudi', 'mehndi']),
      I('Mathri / feni', 'Sweets', 250, 25, 'Sargi', ['mathri', 'feni', 'pheni']),
      DRY_FRUITS, PUJA, I('Karwa / diye', 'Puja', 300, 40, 'Puja ka karwa', ['karwa', 'diya']),
    ],
  },
  diwali: {
    id: 'diwali', name: 'Diwali', emoji: '🪔', lead: 15, items: [
      I('Diye, mombatti, ladi', 'Decoration', 300, 40, 'Ghar ki sajawat', ['diya', 'diye', 'candle', 'mombatti', 'ladi']),
      I('Soan papdi / gift mithai', 'Sweets', 200, 25, 'Gift aur mehmaan', ['soan papdi', 'mithai', 'sweet']),
      DRY_FRUITS, PUJA, CHOCO, NAMKEEN,
      I('Besan & maida', 'Staples', 80, 8, 'Ghar ki mithai aur namkeen', ['besan', 'maida']),
      GHEE, OIL, SUGAR,
    ],
  },
  chhath: {
    id: 'chhath', name: 'Chhath Puja', emoji: '🌅', lead: 10, items: [
      I('Gud', 'Staples', 200, 10, 'Thekua aur kheer', ['gud', 'jaggery']),
      I('Nariyal', 'Puja', 300, 12, 'Arghya', ['coconut', 'nariyal']),
      I('Sindoor & puja saman', 'Puja', 200, 40, 'Vrat ki puja', ['sindoor', 'roli', 'agarbatti']),
      I('Atta & ghee (thekua)', 'Staples', 100, 6, 'Thekua banana', ['atta', 'ghee']),
      CANDLE,
    ],
  },
  christmas: {
    id: 'christmas', name: 'Christmas', emoji: '🎄', lead: 10, items: [
      I('Plum cake / cake', 'Bakery', 250, 15, 'Christmas ka cake', ['cake']),
      CHOCO, I('Cookies & biscuit gift tin', 'Bakery', 150, 15, 'Gift', ['cookies', 'biscuit']), CANDLE, COLD,
    ],
  },
  newyear: {
    id: 'newyear', name: 'New Year party', emoji: '🎉', lead: 7, items: [
      COLD, NAMKEEN, I('Disposable plate-glass', 'Household', 150, 30, 'Party', ['disposable', 'plate', 'glass', 'paper cup']),
      CHOCO, I('Cake', 'Bakery', 150, 15, 'Party', ['cake']),
    ],
  },
  sardi: {
    id: 'sardi', name: 'Sardi ka season', emoji: '❄️', lead: 7, span: 80, items: [
      I('Chai patti & coffee', 'Beverages', 50, 14, 'Sardi mein chai-coffee zyada', ['tea', 'chai', 'coffee']),
      I('Gud, gajak, til', 'Sweets', 120, 25, 'Garam taseer', ['gud', 'gajak', 'til', 'chikki']),
      I('Soup packets', 'Instant', 150, 22, 'Garam soup', ['soup']),
      I('Cold cream / vaseline', 'Personal Care', 150, 30, 'Rukhi twacha', ['cold cream', 'vaseline', 'boroplus', 'lotion']),
      I('Moongfali & dry fruits', 'Dry Fruits', 80, 18, 'Sardi ka nashta', ['moongfali', 'peanut', 'badam']),
      I('Chyawanprash / honey', 'Health', 100, 20, 'Immunity', ['chyawanprash', 'honey', 'shahad']),
    ],
  },
  garmi: {
    id: 'garmi', name: 'Garmi ka season', emoji: '☀️', lead: 7, span: 90, items: [
      COLD, I('Rasna / sharbat / juice', 'Beverages', 200, 25, 'Thanda peena', ['rasna', 'sharbat', 'roohafza', 'juice', 'tang']),
      I('Glucose & ORS', 'Health', 150, 20, 'Loo se bachav', ['glucon', 'glucose', 'ors', 'electral']),
      I('Sattu', 'Staples', 150, 20, 'Garmi ka desi drink', ['sattu']),
      I('Prickly heat powder', 'Personal Care', 200, 30, 'Ghamori', ['prickly', 'powder', 'nycil']),
      I('Nimbu masala / shikanji', 'Spices', 100, 30, 'Shikanji', ['shikanji', 'nimbu', 'jaljeera']),
    ],
  },
};

/** Festival dates (YYYY-MM-DD). Lunar ones are approximate. */
const CALENDAR: Array<[string, string]> = [
  ['lohri', '2026-01-13'], ['holi', '2026-03-04'], ['eid', '2026-03-20'], ['garmi', '2026-04-01'], ['bakrid', '2026-05-27'],
  ['rakhi', '2026-08-28'], ['janmashtami', '2026-09-04'], ['ganesh', '2026-09-14'], ['navratri', '2026-10-11'],
  ['karwa', '2026-10-29'], ['diwali', '2026-11-08'], ['chhath', '2026-11-15'], ['sardi', '2026-11-25'],
  ['christmas', '2026-12-25'], ['newyear', '2026-12-31'],
  ['lohri', '2027-01-13'], ['eid', '2027-03-10'], ['holi', '2027-03-22'], ['garmi', '2027-04-01'], ['bakrid', '2027-05-17'],
  ['rakhi', '2027-08-17'], ['janmashtami', '2027-08-25'], ['ganesh', '2027-09-04'], ['navratri', '2027-09-30'],
  ['karwa', '2027-10-18'], ['diwali', '2027-10-29'], ['chhath', '2027-11-04'], ['sardi', '2027-11-25'],
  ['christmas', '2027-12-25'], ['newyear', '2027-12-31'],
  ['lohri', '2028-01-13'], ['eid', '2028-02-27'], ['holi', '2028-03-11'], ['garmi', '2028-04-01'], ['bakrid', '2028-05-05'],
  ['rakhi', '2028-08-05'], ['janmashtami', '2028-08-13'], ['ganesh', '2028-08-23'], ['navratri', '2028-09-19'],
  ['diwali', '2028-10-17'], ['chhath', '2028-10-23'], ['sardi', '2028-11-25'], ['christmas', '2028-12-25'], ['newyear', '2028-12-31'],
];

const DAY = 86_400_000;

function dayStart(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function parseDay(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export interface UpcomingFestival {
  id: string;
  name: string;
  emoji: string;
  date: Date;
  /** Days until it starts (0 = today; negative while a season is running). */
  daysLeft: number;
  /** Last sensible day to have the stock in. */
  orderBy: Date;
  /** True when a season window is running now. */
  running: boolean;
}

/** Festivals and seasons from today on, nearest first. A season that is running now is included. */
export function upcomingFestivals(now = new Date(), withinDays = 120): UpcomingFestival[] {
  const today = dayStart(now);
  const out: UpcomingFestival[] = [];
  for (const [id, ds] of CALENDAR) {
    const def = FESTIVALS[id];
    const date = parseDay(ds);
    const daysLeft = Math.round((date.getTime() - today) / DAY);
    const end = daysLeft + (def.span ?? 0);
    if (end < 0 || daysLeft > withinDays) continue;
    out.push({
      id,
      name: def.name,
      emoji: def.emoji,
      date,
      daysLeft,
      orderBy: new Date(date.getTime() - def.lead * DAY),
      running: daysLeft <= 0 && end >= 0 && !!def.span,
    });
  }
  // Festivals first by date; a running season goes after any festival in the next 30 days.
  return out.sort((a, b) => rank(a) - rank(b));
}

function rank(f: UpcomingFestival): number {
  return f.running ? 30 : f.daysLeft;
}

export interface PlannedItem extends FestivalItem {
  /** Shop's own product, when the catalog has it. */
  product?: Product;
  /** Suggested order quantity when the product is in the catalog. */
  qty?: number;
  /** Why it is ranked high: margin, demand or low shelf. */
  tags: string[];
  score: number;
}

export function matchProduct(item: FestivalItem, catalog: Product[]): Product | undefined {
  const hay = (p: Product) => [p.name, ...(p.aliases ?? [])].join(' ').toLowerCase();
  return catalog.find((p) => item.keys.some((k) => hay(p).includes(k)));
}

/** Items for one festival, best first: extra demand x margin, boosted when the shop's shelf is low. */
export function planFestival(id: string, catalog: Product[]): PlannedItem[] {
  const def = FESTIVALS[id];
  if (!def) return [];
  const maxMargin = Math.max(...def.items.map((i) => i.margin));
  const rows = def.items.map((item) => {
    const product = matchProduct(item, catalog);
    const own = product ? marginPct(product) : null;
    const margin = own ?? item.margin;
    let score = (100 + item.surge) * Math.max(1, margin);
    const tags: string[] = [];
    if (own !== null) tags.push('Aapka rate');
    if (product && (product.stock_status === 'out' || product.stock_status === 'low')) {
      score *= 1.5;
      tags.push(product.stock_status === 'out' ? 'Shelf khaali' : 'Stock kam');
    }
    if (margin >= 25 || margin >= maxMargin) tags.push('Zyada munafa');
    if (item.surge >= 200) tags.push('Bahut demand');
    const qty = product ? Math.max(1, Math.round((product.low_stock_threshold || 5) * (1 + item.surge / 100))) : undefined;
    return { ...item, margin, product, qty, tags, score };
  });
  return rows.sort((a, b) => b.score - a.score);
}

export function festivalName(id: string): string {
  return FESTIVALS[id]?.name ?? id;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function shortDate(d: Date): string {
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** The assistant-style one-liner shown on top of the plan. */
export function festivalAdvice(f: UpcomingFestival, items: PlannedItem[], now = new Date()): string {
  const top = items.slice(0, 3).map((i) => i.name.split(' / ')[0].split(' (')[0].split(',')[0].toLowerCase());
  const when = f.running
    ? `${f.name} chal raha hai`
    : f.daysLeft === 0
      ? `${f.name} aaj hai`
      : `${f.name} ${f.daysLeft} din mein hai (${shortDate(f.date)})`;
  const late = dayStart(now) >= f.orderBy.getTime();
  const order = f.running || late ? 'Jo kam hai woh aaj hi mangwa lein' : `${shortDate(f.orderBy)} tak saman mangwa lein`;
  const low = items.filter((i) => i.tags.includes('Shelf khaali') || i.tags.includes('Stock kam')).length;
  return `${when}. ${order}. Sabse acha munafa: ${top.join(', ')}.${low ? ` Aapke ${low} item pehle se kam hain.` : ''}`;
}
