/**
 * Business types. Dukaan Saathi works for any small business, not only kirana: the owner picks a type at
 * signup (and can change it in Settings). The type decides the starter item list, a few words on screen
 * and what the AI is told about the shop. Nothing else in the khata depends on it.
 */
import type { Language, Product } from '../types';

export type BusinessType =
  | 'kirana'
  | 'medical'
  | 'clothing'
  | 'electronics'
  | 'hardware'
  | 'food'
  | 'beauty'
  | 'stationery'
  | 'services'
  | 'wholesale'
  | 'other';

export interface BusinessInfo {
  id: BusinessType;
  /** Hinglish, English, Hindi */
  label: [string, string, string];
  hint: [string, string, string];
  emoji: string;
  /** Told to the AI, e.g. "pharmacy / medical store". */
  ai: string;
  /** Sells goods from shelves (false = service business: stock screen lists services). */
  hasStock: boolean;
  /** Example name shown in the signup form. */
  example: string;
  /** Starter item list: [name, category, unit, gst %]. No prices or suppliers: the owner fills those. */
  starter: Array<[string, string, string, number]>;
}

export const BUSINESS_TYPES: BusinessInfo[] = [
  {
    id: 'kirana',
    label: ['Kirana / General store', 'Grocery / General store', 'किराना / जनरल स्टोर'],
    hint: ['Rashan, dairy, FMCG', 'Groceries, dairy, FMCG', 'राशन, डेयरी, FMCG'],
    emoji: '🛒',
    ai: 'kirana (grocery / general store)',
    hasStock: true,
    example: 'Gupta General Store',
    starter: [],
  },
  {
    id: 'medical',
    label: ['Medical / Pharmacy', 'Medical / Pharmacy', 'मेडिकल / फ़ार्मेसी'],
    hint: ['Dawaiyan, surgical, wellness', 'Medicines, surgical, wellness', 'दवाइयाँ, सर्जिकल, वेलनेस'],
    emoji: '💊',
    ai: 'medical store / pharmacy',
    hasStock: true,
    example: 'Shiv Medical Store',
    starter: [
      ['Paracetamol 650 (strip)', 'Tablets', 'strips', 12],
      ['Cough syrup (100ml)', 'Syrups', 'bottles', 12],
      ['ORS sachet', 'Wellness', 'sachets', 12],
      ['Bandage roll', 'Surgical', 'pcs', 12],
      ['Hand sanitizer (100ml)', 'Wellness', 'bottles', 18],
      ['Digital thermometer', 'Devices', 'pcs', 18],
    ],
  },
  {
    id: 'clothing',
    label: ['Kapde / Boutique / Footwear', 'Clothing / Boutique / Footwear', 'कपड़े / बुटीक / जूते'],
    hint: ['Readymade, saree, juta-chappal', 'Readymade, sarees, footwear', 'रेडीमेड, साड़ी, जूता-चप्पल'],
    emoji: '👗',
    ai: 'clothing / boutique / footwear shop',
    hasStock: true,
    example: 'Sapna Boutique',
    starter: [
      ['Kurti', 'Ladies', 'pcs', 5],
      ['Saree', 'Ladies', 'pcs', 5],
      ['Shirt', 'Gents', 'pcs', 5],
      ['Jeans', 'Gents', 'pcs', 12],
      ['Kids set', 'Kids', 'pcs', 5],
      ['Chappal', 'Footwear', 'pairs', 5],
    ],
  },
  {
    id: 'electronics',
    label: ['Mobile & Electronics', 'Mobile & Electronics', 'मोबाइल और इलेक्ट्रॉनिक्स'],
    hint: ['Phone, accessories, recharge, repair', 'Phones, accessories, recharge, repair', 'फ़ोन, एक्सेसरी, रिचार्ज, रिपेयर'],
    emoji: '📱',
    ai: 'mobile phone and electronics shop',
    hasStock: true,
    example: 'Raj Mobile Point',
    starter: [
      ['Mobile charger', 'Accessories', 'pcs', 18],
      ['Data cable', 'Accessories', 'pcs', 18],
      ['Earphones', 'Accessories', 'pcs', 18],
      ['Tempered glass', 'Accessories', 'pcs', 18],
      ['Phone cover', 'Accessories', 'pcs', 18],
      ['Repair service', 'Service', 'jobs', 18],
    ],
  },
  {
    id: 'hardware',
    label: ['Hardware / Paint / Sanitary', 'Hardware / Paint / Sanitary', 'हार्डवेयर / पेंट / सैनिटरी'],
    hint: ['Tools, pipe, paint, bijli ka saaman', 'Tools, pipes, paint, electricals', 'औज़ार, पाइप, पेंट, बिजली का सामान'],
    emoji: '🔧',
    ai: 'hardware, paint and sanitary shop',
    hasStock: true,
    example: 'Bharat Hardware',
    starter: [
      ['PVC pipe', 'Plumbing', 'pcs', 18],
      ['Wall paint (1L)', 'Paint', 'cans', 18],
      ['Screws (box)', 'Fasteners', 'boxes', 18],
      ['LED bulb', 'Electrical', 'pcs', 12],
      ['Wire (coil)', 'Electrical', 'coils', 18],
      ['Tap', 'Sanitary', 'pcs', 18],
    ],
  },
  {
    id: 'food',
    label: ['Restaurant / Cafe / Mithai', 'Restaurant / Cafe / Sweets', 'रेस्टोरेंट / कैफ़े / मिठाई'],
    hint: ['Dhaba, tiffin, bakery, chai', 'Dhaba, tiffin, bakery, tea stall', 'ढाबा, टिफ़िन, बेकरी, चाय'],
    emoji: '🍽️',
    ai: 'restaurant / cafe / sweet shop',
    hasStock: true,
    example: 'Annapurna Bhojnalaya',
    starter: [
      ['Thali', 'Meals', 'plates', 5],
      ['Chai', 'Beverages', 'cups', 5],
      ['Samosa', 'Snacks', 'pcs', 5],
      ['Mithai (1kg)', 'Sweets', 'kg', 5],
      ['Tiffin (monthly)', 'Tiffin', 'months', 5],
    ],
  },
  {
    id: 'beauty',
    label: ['Salon / Beauty parlour', 'Salon / Beauty parlour', 'सैलून / ब्यूटी पार्लर'],
    hint: ['Haircut, facial, products', 'Haircuts, facials, products', 'हेयरकट, फ़ेशियल, प्रोडक्ट'],
    emoji: '💇',
    ai: 'salon / beauty parlour',
    hasStock: false,
    example: 'Glow Beauty Parlour',
    starter: [
      ['Haircut', 'Hair', 'service', 18],
      ['Shave / beard', 'Hair', 'service', 18],
      ['Facial', 'Skin', 'service', 18],
      ['Threading', 'Skin', 'service', 18],
      ['Hair colour', 'Hair', 'service', 18],
    ],
  },
  {
    id: 'stationery',
    label: ['Stationery / Books / Gifts', 'Stationery / Books / Gifts', 'स्टेशनरी / किताबें / गिफ़्ट'],
    hint: ['Copy, pen, photocopy, gift', 'Notebooks, pens, photocopy, gifts', 'कॉपी, पेन, फ़ोटोकॉपी, गिफ़्ट'],
    emoji: '📚',
    ai: 'stationery, book and gift shop',
    hasStock: true,
    example: 'Saraswati Stationers',
    starter: [
      ['Notebook', 'Stationery', 'pcs', 12],
      ['Pen (box)', 'Stationery', 'boxes', 18],
      ['Photocopy', 'Service', 'pages', 18],
      ['Gift wrap', 'Gifts', 'pcs', 12],
      ['School book', 'Books', 'pcs', 0],
    ],
  },
  {
    id: 'services',
    label: ['Service / Freelancer', 'Services / Freelancer', 'सर्विस / फ़्रीलांसर'],
    hint: ['Repair, tailor, tuition, plumber, agency', 'Repair, tailoring, tuition, plumbing, agency', 'रिपेयर, दर्ज़ी, ट्यूशन, प्लंबर, एजेंसी'],
    emoji: '🛠️',
    ai: 'service business (repairs, tailoring, tuition, freelancing)',
    hasStock: false,
    example: 'Sharma Repair Services',
    starter: [
      ['Visit charge', 'Service', 'visits', 18],
      ['Labour (per hour)', 'Service', 'hours', 18],
      ['Monthly fee', 'Subscription', 'months', 18],
    ],
  },
  {
    id: 'wholesale',
    label: ['Wholesale / Distributor', 'Wholesale / Distributor', 'होलसेल / डिस्ट्रीब्यूटर'],
    hint: ['Dukaanon ko maal, bulk order', 'Supplies shops, bulk orders', 'दुकानों को माल, बल्क ऑर्डर'],
    emoji: '📦',
    ai: 'wholesaler / distributor selling to shops',
    hasStock: true,
    example: 'Agarwal Traders',
    starter: [],
  },
  {
    id: 'other',
    label: ['Kuch aur', 'Something else', 'कुछ और'],
    hint: ['Koi bhi chhota business', 'Any small business', 'कोई भी छोटा बिज़नेस'],
    emoji: '✨',
    ai: 'small business',
    hasStock: true,
    example: 'Meri Dukaan',
    starter: [],
  },
];

export function businessInfo(type: string | undefined | null): BusinessInfo {
  return BUSINESS_TYPES.find((b) => b.id === type) ?? BUSINESS_TYPES[0];
}

export function isBusinessType(v: unknown): v is BusinessType {
  return typeof v === 'string' && BUSINESS_TYPES.some((b) => b.id === v);
}

/** Starter catalog for a new account of this type (kirana and wholesale use the full grocery list). */
export function starterCatalog(type: BusinessType, shopId: string, groceryList: Product[]): Product[] {
  if (type === 'kirana' || type === 'wholesale') {
    return groceryList.map(({ status_updated_at: _s, ...p }) => ({ ...p, shop_id: shopId, stock_status: 'unknown' as const }));
  }
  return businessInfo(type).starter.map(([name, category, unit, gst], i) => ({
    id: `${type}-${i + 1}`,
    shop_id: shopId,
    name,
    aliases: [],
    category,
    low_stock_threshold: businessInfo(type).hasStock ? 5 : 0,
    unit,
    supplier_name: '',
    supplier_phone: '',
    gst_rate: gst,
    stock_status: 'unknown' as const,
  }));
}

/** Business type picked on the signup screen, kept until the new account's first data load. */
export const SIGNUP_BUSINESS_KEY = 'ds_signup_business';

/** Language picked before login (login screen, loading text). */
export const PRELOGIN_LANG_KEY = 'ds_prelogin_lang';

export function preloginLang(): Language {
  try {
    const v = localStorage.getItem(PRELOGIN_LANG_KEY);
    if (v === 'hindi' || v === 'english' || v === 'hinglish') return v;
  } catch {
    // ignore
  }
  return 'hinglish';
}

export function rememberLang(lang: Language) {
  try {
    localStorage.setItem(PRELOGIN_LANG_KEY, lang);
  } catch {
    // ignore
  }
}
