/**
 * How the app looks and talks for each kind of business: colour theme, the words used for customers and
 * items, the four KPIs that matter most on the dashboard, the quick actions and the voice example.
 *
 * KPI choice follows what owners of that business watch (the numbers retail / POS guides for each trade
 * put first): a pharmacy watches near-expiry stock, stock-outs and margin; a salon watches clients served,
 * average ticket and client retention; a restaurant watches orders, average order value and food cost %;
 * apparel watches average transaction value, sell-through and dead stock; hardware shops, distributors and
 * service businesses watch money owed and how many days it takes to collect (DSO) plus gross margin.
 */
import type { BusinessType } from './business';
import { businessInfo } from './business';

export type Tri = [hinglish: string, english: string, hindi: string];

export type KpiId =
  | 'due'
  | 'sales'
  | 'collected'
  | 'newCredit'
  | 'stock'
  | 'expiry'
  | 'orders'
  | 'avgBill'
  | 'topItem'
  | 'clients'
  | 'repeat'
  | 'deadStock'
  | 'profit'
  | 'dso'
  | 'stockValue'
  | 'sellThrough'
  | 'foodCost';

export type ActionId = 'voice' | 'bill' | 'reminder' | 'shelf' | 'items' | 'qr' | 'addCustomer' | 'expiry' | 'campaign';

export interface BusinessUi {
  /** Word for one customer / the customer list. */
  customer: Tri;
  customers: Tri;
  /** Word for what is sold ("saman", "dawai", "service", "dish"). */
  item: Tri;
  /** Word for one sale ("bill", "order", "job"). */
  order: Tri;
  orders: Tri;
  /** Header line under the shop name. */
  tagline: Tri;
  /** Example sentence for the voice entry card. */
  voice: Tri;
  /** Four KPIs, most important first (the first one is shown wide on phones). */
  kpis: [KpiId, KpiId, KpiId, KpiId];
  actions: ActionId[];
  /** Show the festival stock tip and planner. */
  festivals: boolean;
  /** Offer expiry dates on items. */
  expiry: boolean;
  /** Shelf photo scanner makes sense (goods on shelves). */
  shelf: boolean;
  /** Browser theme colour (status bar on phones). */
  themeColor: string;
}

const GROCERY: BusinessUi = {
  customer: ['Grahak', 'Customer', 'ग्राहक'],
  customers: ['Grahak', 'Customers', 'ग्राहक'],
  item: ['Saman', 'Item', 'सामान'],
  order: ['Bill', 'Bill', 'बिल'],
  orders: ['Bill', 'Bills', 'बिल'],
  tagline: ['Bolo. Photo kheencho. Paisa pao.', 'Speak. Snap. Get paid.', 'बोलो। फ़ोटो खींचो। पैसा पाओ।'],
  voice: ['"Sharma ji ko 500 udhaar" boliye — khata turant update.', 'Say "Sharma ji ko 500 udhaar" — the ledger updates instantly.', '"शर्मा जी को 500 उधार" बोलिए — खाता तुरंत अपडेट।'],
  kpis: ['due', 'sales', 'collected', 'stock'],
  actions: ['voice', 'bill', 'reminder', 'shelf', 'qr'],
  festivals: true,
  expiry: true,
  shelf: true,
  themeColor: '#064E3B',
};

const UI: Record<BusinessType, BusinessUi> = {
  kirana: GROCERY,
  other: { ...GROCERY, kpis: ['due', 'sales', 'collected', 'newCredit'], actions: ['voice', 'bill', 'reminder', 'items', 'qr'], expiry: false, shelf: false, festivals: false },
  medical: {
    ...GROCERY,
    item: ['Dawai', 'Medicine', 'दवाई'],
    tagline: ['Dawai ka stock, expiry aur udhaar ek jagah', 'Medicine stock, expiry and credit in one place', 'दवाई का स्टॉक, एक्सपायरी और उधार एक जगह'],
    voice: ['"Verma ji ki dawai 350 udhaar" boliye — khata turant update.', 'Say "Verma ji ki dawai 350 udhaar" — the ledger updates instantly.', '"वर्मा जी की दवाई 350 उधार" बोलिए — खाता तुरंत अपडेट।'],
    kpis: ['sales', 'expiry', 'stock', 'profit'],
    actions: ['voice', 'bill', 'expiry', 'shelf', 'reminder'],
    festivals: false,
    themeColor: '#164E63',
  },
  clothing: {
    ...GROCERY,
    item: ['Item', 'Item', 'आइटम'],
    tagline: ['Naya maal, sale aur grahak ek jagah', 'New arrivals, sales and customers in one place', 'नया माल, सेल और ग्राहक एक जगह'],
    voice: ['"Sunita ji 2 kurti 1200 udhaar" boliye — khata turant update.', 'Say "Sunita ji 2 kurti 1200 udhaar" — the ledger updates instantly.', '"सुनीता जी 2 कुर्ती 1200 उधार" बोलिए — खाता तुरंत अपडेट।'],
    kpis: ['sales', 'avgBill', 'sellThrough', 'deadStock'],
    actions: ['bill', 'voice', 'campaign', 'items', 'qr'],
    expiry: false,
    themeColor: '#831843',
  },
  electronics: {
    ...GROCERY,
    item: ['Item', 'Item', 'आइटम'],
    tagline: ['Phone, accessories, repair aur munafa', 'Phones, accessories, repairs and margin', 'फ़ोन, एक्सेसरी, रिपेयर और मुनाफ़ा'],
    voice: ['"Rahul charger 450 jama" boliye — khata turant update.', 'Say "Rahul charger 450 jama" — the ledger updates instantly.', '"राहुल चार्जर 450 जमा" बोलिए — खाता तुरंत अपडेट।'],
    kpis: ['sales', 'profit', 'stockValue', 'due'],
    actions: ['bill', 'voice', 'reminder', 'items', 'qr'],
    expiry: false,
    themeColor: '#312E81',
  },
  hardware: {
    ...GROCERY,
    customer: ['Party', 'Party', 'पार्टी'],
    customers: ['Party / Contractor', 'Parties / contractors', 'पार्टी / ठेकेदार'],
    item: ['Maal', 'Item', 'माल'],
    tagline: ['Contractor ka udhaar, maal aur munafa', 'Contractor credit, stock and margin', 'ठेकेदार का उधार, माल और मुनाफ़ा'],
    voice: ['"Rajesh contractor 5000 udhaar pipe" boliye — khata turant update.', 'Say "Rajesh contractor 5000 udhaar pipe" — the ledger updates instantly.', '"राजेश ठेकेदार 5000 उधार पाइप" बोलिए — खाता तुरंत अपडेट।'],
    kpis: ['due', 'dso', 'sales', 'profit'],
    actions: ['voice', 'bill', 'reminder', 'shelf', 'items'],
    expiry: false,
    themeColor: '#7C2D12',
  },
  food: {
    ...GROCERY,
    item: ['Dish', 'Dish', 'डिश'],
    order: ['Order', 'Order', 'ऑर्डर'],
    orders: ['Order', 'Orders', 'ऑर्डर'],
    tagline: ['Order, tiffin ka hisaab aur roz ki kamai', 'Orders, tiffin accounts and daily earnings', 'ऑर्डर, टिफ़िन का हिसाब और रोज़ की कमाई'],
    voice: ['"Aaj 40 thali bechi 4800" boliye — hisaab turant update.', 'Say "Aaj 40 thali bechi 4800" — your books update instantly.', '"आज 40 थाली बेची 4800" बोलिए — हिसाब तुरंत अपडेट।'],
    kpis: ['orders', 'avgBill', 'foodCost', 'topItem'],
    actions: ['bill', 'voice', 'items', 'reminder', 'qr'],
    expiry: true,
    shelf: false,
    themeColor: '#78350F',
  },
  beauty: {
    ...GROCERY,
    customer: ['Client', 'Client', 'क्लाइंट'],
    customers: ['Client', 'Clients', 'क्लाइंट'],
    item: ['Service', 'Service', 'सर्विस'],
    order: ['Visit', 'Visit', 'विज़िट'],
    orders: ['Visit', 'Visits', 'विज़िट'],
    tagline: ['Client, service aur repeat visit', 'Clients, services and repeat visits', 'क्लाइंट, सर्विस और दोबारा आने वाले'],
    voice: ['"Priya ji facial 800 jama" boliye — khata turant update.', 'Say "Priya ji facial 800 jama" — the ledger updates instantly.', '"प्रिया जी फ़ेशियल 800 जमा" बोलिए — खाता तुरंत अपडेट।'],
    kpis: ['clients', 'avgBill', 'repeat', 'sales'],
    actions: ['bill', 'addCustomer', 'campaign', 'voice', 'qr'],
    expiry: false,
    shelf: false,
    themeColor: '#581C87',
  },
  stationery: {
    ...GROCERY,
    item: ['Item', 'Item', 'आइटम'],
    tagline: ['School season, stock aur udhaar', 'School season, stock and credit', 'स्कूल सीज़न, स्टॉक और उधार'],
    voice: ['"Ankit 5 copy 200 udhaar" boliye — khata turant update.', 'Say "Ankit 5 copy 200 udhaar" — the ledger updates instantly.', '"अंकित 5 कॉपी 200 उधार" बोलिए — खाता तुरंत अपडेट।'],
    kpis: ['sales', 'stock', 'avgBill', 'due'],
    actions: ['bill', 'voice', 'shelf', 'reminder', 'qr'],
    expiry: false,
    themeColor: '#0C4A6E',
  },
  services: {
    ...GROCERY,
    customer: ['Client', 'Client', 'क्लाइंट'],
    customers: ['Client', 'Clients', 'क्लाइंट'],
    item: ['Service', 'Service', 'सर्विस'],
    order: ['Kaam', 'Job', 'काम'],
    orders: ['Kaam', 'Jobs', 'काम'],
    tagline: ['Kaam, invoice aur baaki payment', 'Jobs, invoices and pending payments', 'काम, इनवॉइस और बाकी पेमेंट'],
    voice: ['"Mehta ji AC repair 1500 baaki" boliye — khata turant update.', 'Say "Mehta ji AC repair 1500 baaki" — the ledger updates instantly.', '"मेहता जी AC रिपेयर 1500 बाकी" बोलिए — खाता तुरंत अपडेट।'],
    kpis: ['due', 'dso', 'orders', 'collected'],
    actions: ['bill', 'voice', 'reminder', 'addCustomer', 'items'],
    festivals: false,
    expiry: false,
    shelf: false,
    themeColor: '#1E293B',
  },
  wholesale: {
    ...GROCERY,
    customer: ['Retailer', 'Retailer', 'रिटेलर'],
    customers: ['Retailer / Party', 'Retailers', 'रिटेलर / पार्टी'],
    item: ['Maal', 'Item', 'माल'],
    tagline: ['Party ka udhaar, bulk order aur margin', 'Party credit, bulk orders and margin', 'पार्टी का उधार, बल्क ऑर्डर और मार्जिन'],
    voice: ['"Gupta store 25000 udhaar maal" boliye — khata turant update.', 'Say "Gupta store 25000 udhaar maal" — the ledger updates instantly.', '"गुप्ता स्टोर 25000 उधार माल" बोलिए — खाता तुरंत अपडेट।'],
    kpis: ['due', 'dso', 'profit', 'stockValue'],
    actions: ['voice', 'bill', 'reminder', 'items', 'shelf'],
    themeColor: '#365314',
  },
};

export function businessUi(type: string | undefined | null): BusinessUi {
  return UI[businessInfo(type).id];
}
