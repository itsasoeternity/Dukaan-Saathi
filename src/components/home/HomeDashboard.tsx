import React, { useMemo, useState } from 'react';
import {
  Wallet,
  TrendingDown,
  AlertTriangle,
  Mic,
  Camera,
  BellRing,
  Share2,
  ChevronRight,
  ShoppingCart,
  ReceiptText,
  BookOpen,
  QrCode,
  Sparkles,
  Users,
  CalendarClock,
  IndianRupee,
  Trophy,
  Repeat,
  PackageX,
  TrendingUp,
  Megaphone,
  Package,
  UserPlus,
  Clock,
  Boxes,
  Percent,
  ChefHat,
} from 'lucide-react';
const BarsChart = React.lazy(() => import('../common/BarsChart'));
import { Bill, Customer, Language, Product, ReminderLog, ShelfScan, ShopProfile, Transaction } from '../../types';
import { formatPaise } from '../../lib/money';
import { createWhatsAppShareUrl, isValidUpiId } from '../../lib/reminders';
import { addDays, isBusiness, RangeSummary, startOfDay, summarizeRange } from '../../lib/ledger';
import { oldestUnpaidDays } from '../../lib/bharosa';
import { upcomingFestivals } from '../../lib/festivals';
import { localeOf, pick } from '../../lib/i18n';
import { businessInfo } from '../../lib/business';
import { ActionId, businessUi, KpiId, Tri } from '../../lib/businessUi';
import { clientStats, daysToCollect, deadStock, expiryStats, grossProfit, lapsedClients, orderStats, topItem } from '../../lib/businessKpi';
import { expiryAtRisk, sellThrough, stockValue } from '../../lib/stockIntel';
import { DailyReportCard } from './DailyReportCard';
import { RecoveryCard } from './RecoveryCard';

type Period = 'today' | '7d' | '30d';

interface HomeDashboardProps {
  profile: ShopProfile;
  language: Language;
  totalUdhaar: number; // paise
  todaySummary: RangeSummary;
  lowStockProducts: Product[];
  outOfStockProducts: Product[];
  overdueCustomers: Customer[];
  topDebtors: (Customer & { balance: number })[];
  topCustomersThisWeek: Array<{ customer_id: string; credit_paise: number }>;
  customers: Customer[];
  transactions: Transaction[];
  reminders: ReminderLog[];
  bills: Bill[];
  catalog: Product[];
  cashFlow7Days: Array<RangeSummary & { label: string; date: string }>;
  scans: ShelfScan[];
  /** Customers who joined by scanning the shop QR and wait for the owner. */
  joinCount?: number;
  onOpenJoins?: () => void;
  onOpenShopQr?: () => void;
  onNavigate: (tab: any) => void;
  onOpenQuickVoice: () => void;
  onOpenAddCustomer: () => void;
  /** Open the WhatsApp Saathi settings (bot + 9 pm report). */
  onSetupWhatsApp?: () => void;
  reportAutoOn?: boolean;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  profile,
  language,
  totalUdhaar,
  todaySummary,
  lowStockProducts,
  outOfStockProducts,
  topDebtors,
  transactions,
  bills,
  catalog,
  cashFlow7Days,
  scans,
  joinCount = 0,
  onOpenJoins,
  onOpenShopQr,
  onNavigate,
  onOpenQuickVoice,
  onOpenAddCustomer,
  onSetupWhatsApp,
  reportAutoOn,
  customers,
  reminders,
}) => {
  const L = (h: string, e: string, hi?: string) => pick(language, h, e, hi);
  const [period, setPeriod] = useState<Period>('today');
  const periodLabel: Record<Period, string> = {
    today: L('Aaj', 'Today', 'आज'),
    '7d': L('7 din', '7 days', '7 दिन'),
    '30d': L('30 din', '30 days', '30 दिन'),
  };

  const { from, to } = useMemo(() => {
    const today = startOfDay(new Date());
    return { from: period === 'today' ? today : addDays(today, period === '7d' ? -6 : -29), to: addDays(today, 1) };
  }, [period]);
  const s = useMemo(() => (period === 'today' ? todaySummary : summarizeRange(transactions, from, to)), [period, todaySummary, transactions, from, to]);

  // Customers whose oldest unpaid udhaar is older than 30 days (same rule as the Khata screen).
  const overdue = useMemo(() => {
    const by = new Map<string, Transaction[]>();
    for (const t of transactions) {
      if (!t.customer_id || !isBusiness(t)) continue;
      const list = by.get(t.customer_id) ?? [];
      list.push(t);
      by.set(t.customer_id, list);
    }
    let count = 0;
    let paise = 0;
    for (const list of by.values()) {
      const days = oldestUnpaidDays(list);
      if (days !== null && days > 30) {
        count++;
        const bal = list.reduce((a, t) => a + (t.type === 'credit' ? t.amount_paise : t.type === 'payment' ? -t.amount_paise : 0), 0);
        paise += Math.max(0, bal);
      }
    }
    return { count, paise };
  }, [transactions]);

  const ui = businessUi(profile.business_type);
  const T = (t: Tri) => L(...t);
  const range = { from, to };
  const orders = useMemo(() => orderStats(bills, transactions, range), [bills, transactions, from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  const todayOrders = useMemo(() => {
    const d = startOfDay(new Date());
    return orderStats(bills, transactions, { from: d, to: addDays(d, 1) });
  }, [bills, transactions]);
  const top = useMemo(() => topItem(bills, range), [bills, from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  const clients = useMemo(() => clientStats(bills, transactions, range), [bills, transactions, from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  // Retention: share of khata clients seen in the last 90 days who came more than once.
  const repeat90 = useMemo(() => {
    const d = startOfDay(new Date());
    return clientStats(bills, transactions, { from: addDays(d, -89), to: addDays(d, 1) });
  }, [bills, transactions]);
  const dso = useMemo(() => daysToCollect(totalUdhaar, transactions), [totalUdhaar, transactions]);
  const stockVal = useMemo(() => stockValue(catalog), [catalog]);
  const sell = useMemo(() => sellThrough(catalog, bills), [catalog, bills]);
  const expiryRisk = useMemo(() => expiryAtRisk(catalog), [catalog]);
  const profit = useMemo(() => grossProfit(bills, catalog, range), [bills, catalog, from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  const dead = useMemo(() => deadStock(bills, catalog), [bills, catalog]);
  const expiry = useMemo(() => expiryStats(catalog), [catalog]);
  const lapsed = useMemo(() => (ui.kpis.includes('repeat') ? lapsedClients(bills, transactions) : []), [bills, transactions, ui]);

  const stockAlert = lowStockProducts.length + outOfStockProducts.length;
  const fest = useMemo(() => (ui.festivals ? upcomingFestivals(new Date(), 30).find((f) => !f.running) : undefined), [ui]);
  const festPlanner = ['kirana', 'wholesale'].includes(businessInfo(profile.business_type).id);
  const latestScan = scans[0];
  const scanStale = ui.shelf && (!latestScan || Date.now() - new Date(latestScan.created_at).getTime() > 3 * 86_400_000);
  const shortName = (p: Product) => p.name.split(' (')[0];
  const ordersWord = T(ui.orders);
  const customersWord = T(ui.customers);

  const shareSummary = () => {
    const text = [
      `*${profile.name} — ${L('aaj ka hisaab', "today's summary", 'आज का हिसाब')}*`,
      '',
      `${L('Bikri', 'Sales', 'बिक्री')}: ${formatPaise(todaySummary.sales_paise)}`,
      `${ordersWord}: ${todayOrders.count}`,
      `${L('Vasooli', 'Collected', 'वसूली')}: ${formatPaise(todaySummary.recovered_paise)}`,
      `${L('Naya udhaar', 'New credit', 'नया उधार')}: ${formatPaise(todaySummary.credit_given_paise)}`,
      `${L('Kul udhaar baaki', 'Total credit due', 'कुल उधार बाकी')}: ${formatPaise(totalUdhaar)}`,
    ].join('\n');
    window.open(createWhatsAppShareUrl(text), '_blank', 'noopener');
  };

  type Kpi = { label: string; value: React.ReactNode; sub: string; icon: React.ReactNode; tone: string; go: () => void; periodic: boolean };
  const unit = (v: React.ReactNode, u: string) => (
    <>
      {v} <span className="text-sm font-bold text-gray-400">{u}</span>
    </>
  );
  const KPI: Record<KpiId, () => Kpi> = {
    due: () => ({
      label: L('Kul udhaar baaki', 'Total credit due', 'कुल उधार बाकी'),
      value: formatPaise(totalUdhaar),
      sub: overdue.count
        ? L(`${overdue.count} ${customersWord} 30+ din se • ${formatPaise(overdue.paise)}`, `${overdue.count} ${customersWord.toLowerCase()} 30+ days • ${formatPaise(overdue.paise)}`, `${overdue.count} ${customersWord} 30+ दिन से • ${formatPaise(overdue.paise)}`)
        : L('Koi 30+ din purana nahi', 'Nothing older than 30 days', 'कोई 30+ दिन पुराना नहीं'),
      icon: <Wallet className="w-5 h-5" />,
      tone: 'bg-rose-50 text-rose-600',
      go: () => onNavigate('khata'),
      periodic: false,
    }),
    sales: () => ({
      label: L('Bikri', 'Sales', 'बिक्री'),
      value: formatPaise(s.sales_paise),
      sub: `${orders.count} ${ordersWord.toLowerCase()}`,
      icon: <ShoppingCart className="w-5 h-5" />,
      tone: 'bg-brand-50 text-brand',
      go: () => onNavigate('bills'),
      periodic: true,
    }),
    collected: () => ({
      label: L('Vasooli', 'Collected', 'वसूली'),
      value: formatPaise(s.recovered_paise),
      sub: L('Udhaar wapas aaya', 'Credit paid back', 'उधार वापस आया'),
      icon: <TrendingDown className="w-5 h-5" />,
      tone: 'bg-emerald-50 text-emerald-700',
      go: () => onNavigate('khata'),
      periodic: true,
    }),
    newCredit: () => ({
      label: L('Naya udhaar', 'New credit', 'नया उधार'),
      value: formatPaise(s.credit_given_paise),
      sub: L(`${s.transaction_count} entry`, `${s.transaction_count} entries`, `${s.transaction_count} एंट्री`),
      icon: <BookOpen className="w-5 h-5" />,
      tone: 'bg-amber-50 text-amber-700',
      go: () => onNavigate('khata'),
      periodic: true,
    }),
    stock: () => ({
      label: L('Stock alert', 'Stock alerts', 'स्टॉक अलर्ट'),
      value: unit(stockAlert, L('item', 'items', 'आइटम')),
      sub: L(`${outOfStockProducts.length} khatam • ${lowStockProducts.length} kam`, `${outOfStockProducts.length} out • ${lowStockProducts.length} low`, `${outOfStockProducts.length} खत्म • ${lowStockProducts.length} कम`),
      icon: <AlertTriangle className="w-5 h-5" />,
      tone: 'bg-orange-50 text-orange-600',
      go: () => onNavigate('stock'),
      periodic: false,
    }),
    expiry: () => ({
      label: L('Expiry alert', 'Near-expiry stock', 'एक्सपायरी अलर्ट'),
      value: expiryRisk ? formatPaise(expiryRisk) : unit(expiry.expired.length + expiry.soon.length, L('item', 'items', 'आइटम')),
      sub: expiry.tracked
        ? L(`${expiry.expired.length} expire ho chuki • ${expiry.soon.length} 60 din mein`, `${expiry.expired.length} expired • ${expiry.soon.length} within 60 days`, `${expiry.expired.length} एक्सपायर • ${expiry.soon.length} 60 दिन में`)
        : L('Item mein expiry date daalein', 'Add expiry dates to items', 'आइटम में एक्सपायरी तारीख़ डालें'),
      icon: <CalendarClock className="w-5 h-5" />,
      tone: 'bg-red-50 text-red-600',
      go: () => onNavigate('stock'),
      periodic: false,
    }),
    orders: () => ({
      label: ordersWord,
      value: orders.count,
      sub: L(`kul ${formatPaise(orders.value_paise)}`, `worth ${formatPaise(orders.value_paise)}`, `कुल ${formatPaise(orders.value_paise)}`),
      icon: <ReceiptText className="w-5 h-5" />,
      tone: 'bg-brand-50 text-brand',
      go: () => onNavigate('bills'),
      periodic: true,
    }),
    avgBill: () => ({
      label: L(`Average ${T(ui.order).toLowerCase()}`, `Average ${T(ui.order).toLowerCase()} value`, `औसत ${T(ui.order)}`),
      value: orders.count ? formatPaise(orders.avg_paise) : '—',
      sub: orders.count
        ? L(`${orders.count} ${ordersWord.toLowerCase()} ka average`, `across ${orders.count} ${ordersWord.toLowerCase()}`, `${orders.count} ${ordersWord} का औसत`)
        : L('Bill banane par dikhega', 'Shows once you make bills', 'बिल बनाने पर दिखेगा'),
      icon: <IndianRupee className="w-5 h-5" />,
      tone: 'bg-indigo-50 text-indigo-600',
      go: () => onNavigate('bills'),
      periodic: true,
    }),
    topItem: () => ({
      label: L(`Sabse zyada bika`, 'Best seller', 'सबसे ज़्यादा बिका'),
      value: <span className="text-lg leading-tight line-clamp-1">{top ? top.name : '—'}</span>,
      sub: top ? `${top.qty} ${top.unit}` : L('Bill mein item jodne par dikhega', 'Shows once bills have items', 'बिल में आइटम जोड़ने पर दिखेगा'),
      icon: <Trophy className="w-5 h-5" />,
      tone: 'bg-amber-50 text-amber-600',
      go: () => onNavigate('insights'),
      periodic: true,
    }),
    clients: () => ({
      label: L(`${customersWord} aaye`, `${customersWord} served`, `${customersWord} आए`),
      value: clients.clients,
      sub: L(`${clients.known} khate wale • baaki walk-in`, `${clients.known} with an account • rest walk-in`, `${clients.known} खाते वाले • बाकी वॉक-इन`),
      icon: <Users className="w-5 h-5" />,
      tone: 'bg-brand-50 text-brand',
      go: () => onNavigate('khata'),
      periodic: true,
    }),
    repeat: () => ({
      label: L(`Wapas aane wale`, 'Client retention', 'वापस आने वाले'),
      value: repeat90.repeat_pct === null ? '—' : `${repeat90.repeat_pct}%`,
      sub:
        repeat90.repeat_pct === null
          ? L('Khate wale client ke bill par dikhega', 'Shows once clients with an account visit', 'खाते वाले क्लाइंट के बिल पर दिखेगा')
          : L(`90 din mein ${repeat90.repeat}/${repeat90.known} dobara aaye • lakshya 50%+`, `${repeat90.repeat} of ${repeat90.known} came back in 90 days • aim 50%+`, `90 दिन में ${repeat90.repeat}/${repeat90.known} दोबारा आए • लक्ष्य 50%+`),
      icon: <Repeat className="w-5 h-5" />,
      tone: 'bg-pink-50 text-pink-600',
      go: () => onNavigate('reminders'),
      periodic: false,
    }),
    deadStock: () => ({
      label: L('60 din se nahi bika', 'Not sold in 60 days', '60 दिन से नहीं बिका'),
      value: dead.ready ? unit(dead.count, L('item', 'items', 'आइटम')) : '—',
      sub: dead.ready
        ? L('Sale / discount lagayein', 'Consider a sale or discount', 'सेल / डिस्काउंट लगाएँ')
        : L('Bill banane par dikhega', 'Shows once you make bills', 'बिल बनाने पर दिखेगा'),
      icon: <PackageX className="w-5 h-5" />,
      tone: 'bg-slate-100 text-slate-600',
      go: () => onNavigate('stock'),
      periodic: false,
    }),
    profit: () => ({
      label: L('Munafa (bill se)', 'Gross margin', 'मुनाफ़ा (बिल से)'),
      value: profit.profit_paise === null ? '—' : formatPaise(profit.profit_paise),
      sub:
        profit.profit_paise === null
          ? L('Item mein khareed rate daalein', 'Add cost prices to items', 'आइटम में ख़रीद रेट डालें')
          : L(`${profit.margin_pct}% margin • ${profit.coverage_pct}% bill par rate pata`, `${profit.margin_pct}% margin • cost known for ${profit.coverage_pct}%`, `${profit.margin_pct}% मार्जिन • ${profit.coverage_pct}% बिल पर रेट पता`),
      icon: <TrendingUp className="w-5 h-5" />,
      tone: 'bg-emerald-50 text-emerald-700',
      go: () => onNavigate('stock'),
      periodic: true,
    }),
    dso: () => ({
      label: L('Udhaar wapsi ke din', 'Days to collect (DSO)', 'उधार वापसी के दिन'),
      value: dso === null ? '—' : unit(dso, L('din', 'days', 'दिन')),
      sub:
        dso === null
          ? L('Udhaar entry se dikhega', 'Shows once credit is recorded', 'उधार एंट्री से दिखेगा')
          : dso <= 30
            ? L('Achha — 30 din ke andar wapas', 'Good — back within 30 days', 'अच्छा — 30 दिन के अंदर वापस')
            : L('Zyada — reminder bhejein', 'High — send reminders', 'ज़्यादा — रिमाइंडर भेजें'),
      icon: <Clock className="w-5 h-5" />,
      tone: dso !== null && dso > 30 ? 'bg-rose-50 text-rose-600' : 'bg-sky-50 text-sky-700',
      go: () => onNavigate('reminders'),
      periodic: false,
    }),
    stockValue: () => ({
      label: L('Stock ki keemat', 'Stock value', 'स्टॉक की क़ीमत'),
      value: stockVal.counted ? formatPaise(stockVal.value_paise) : '—',
      sub: stockVal.counted
        ? L(`${stockVal.counted}/${stockVal.total} item gine`, `${stockVal.counted}/${stockVal.total} ${(stockVal.total) === 1 ? 'item' : 'items'} counted`, `${stockVal.counted}/${stockVal.total} आइटम गिने`)
        : L('Stock mein "Maal aaya" se ginti daalein', 'Count stock with "Goods received"', 'स्टॉक में "माल आया" से गिनती डालें'),
      icon: <Boxes className="w-5 h-5" />,
      tone: 'bg-indigo-50 text-indigo-600',
      go: () => onNavigate('stock'),
      periodic: false,
    }),
    sellThrough: () => ({
      label: L('Maal kitna bika', 'Sell-through', 'माल कितना बिका'),
      value: sell.pct === null ? '—' : `${sell.pct}%`,
      sub:
        sell.pct === null
          ? L('Item ki ginti daalne par dikhega', 'Shows once items are counted', 'आइटम की गिनती डालने पर दिखेगा')
          : L('30 din: bika ÷ (bika + bacha)', '30 days: sold ÷ (sold + on hand)', '30 दिन: बिका ÷ (बिका + बचा)'),
      icon: <Percent className="w-5 h-5" />,
      tone: 'bg-pink-50 text-pink-600',
      go: () => onNavigate('stock'),
      periodic: false,
    }),
    foodCost: () => ({
      label: L('Food cost', 'Food cost %', 'फ़ूड कॉस्ट'),
      value: profit.margin_pct === null ? '—' : `${100 - profit.margin_pct}%`,
      sub:
        profit.margin_pct === null
          ? L('Dish mein khareed / laagat rate daalein', 'Add ingredient cost to dishes', 'डिश में लागत रेट डालें')
          : L('Bikri ka kitna hissa saman mein • lakshya 28–35%', 'Share of sales spent on ingredients • aim 28–35%', 'बिक्री का कितना हिस्सा सामान में • लक्ष्य 28–35%'),
      icon: <ChefHat className="w-5 h-5" />,
      tone: profit.margin_pct !== null && 100 - profit.margin_pct > 35 ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-700',
      go: () => onNavigate('stock'),
      periodic: true,
    }),
  };
  const kpis = ui.kpis.map((id) => ({ key: id, ...KPI[id]() }));

  const todos: Array<{ text: string; sub: string; tone: string; icon: React.ReactNode; go: () => void }> = [];
  if (joinCount > 0 && onOpenJoins)
    todos.push({
      text: L(`${joinCount} naye ${customersWord} QR se jude`, `${joinCount} new ${customersWord.toLowerCase()} joined by QR`, `${joinCount} नए ${customersWord} QR से जुड़े`),
      sub: L('Amount jodkar khata shuru karein', 'Add an amount to start their ledger', 'रकम जोड़कर खाता शुरू करें'),
      tone: 'bg-sky-50 border-sky-100 text-sky-900',
      icon: <QrCode className="w-4 h-4" />,
      go: onOpenJoins,
    });
  if (ui.expiry && expiry.expired.length + expiry.soon.length > 0) {
    const names = (ps: typeof expiry.soon) => ps.slice(0, 3).map(shortName).join(', ') + (ps.length > 3 ? '…' : '');
    const ex = expiry.expired.length;
    const so = expiry.soon.length;
    todos.push({
      text: ex
        ? L(`${ex} item expire ho chuke: ${names(expiry.expired)}`, `${ex} ${(ex) === 1 ? 'item' : 'items'} expired: ${names(expiry.expired)}`, `${ex} आइटम एक्सपायर हो चुके: ${names(expiry.expired)}`) +
          (so ? L(` • ${so} jaldi expire honge`, ` • ${so} expiring soon`, ` • ${so} जल्दी एक्सपायर होंगे`) : '')
        : L(`${so} item 60 din mein expire: ${names(expiry.soon)}`, `${so} ${(so) === 1 ? 'item' : 'items'} expire within 60 days: ${names(expiry.soon)}`, `${so} आइटम 60 दिन में एक्सपायर: ${names(expiry.soon)}`),
      sub: L('Counter se hatayein ya supplier ko wapas karein', 'Remove from the counter or return to the supplier', 'काउंटर से हटाएँ या सप्लायर को वापस करें'),
      tone: 'bg-red-50 border-red-100 text-red-900',
      icon: <CalendarClock className="w-4 h-4" />,
      go: () => onNavigate('stock'),
    });
  }
  if (overdue.count > 0)
    todos.push({
      text: L(`${overdue.count} ${customersWord} se ${formatPaise(overdue.paise)} maangna hai`, `Ask ${overdue.count} ${customersWord.toLowerCase()} for ${formatPaise(overdue.paise)}`, `${overdue.count} ${customersWord} से ${formatPaise(overdue.paise)} माँगना है`),
      sub: L('30+ din purana udhaar • WhatsApp reminder bhejein', 'Credit older than 30 days • send a WhatsApp reminder', '30+ दिन पुराना उधार • व्हाट्सऐप रिमाइंडर भेजें'),
      tone: 'bg-rose-50 border-rose-100 text-rose-900',
      icon: <BellRing className="w-4 h-4" />,
      go: () => onNavigate('reminders'),
    });
  if (lapsed.length > 0)
    todos.push({
      text: L(`${lapsed.length} ${customersWord} 45 din se nahi aaye`, `${lapsed.length} ${customersWord.toLowerCase()} have not visited in 45 days`, `${lapsed.length} ${customersWord} 45 दिन से नहीं आए`),
      sub: L('Offer bhejkar wapas bulayein (campaign)', 'Send an offer to bring them back (campaign)', 'ऑफ़र भेजकर वापस बुलाएँ (कैंपेन)'),
      tone: 'bg-pink-50 border-pink-100 text-pink-900',
      icon: <Megaphone className="w-4 h-4" />,
      go: () => onNavigate('reminders'),
    });
  if (ui.kpis.includes('deadStock') && dead.ready && dead.count > 0)
    todos.push({
      text: L(`${dead.count} item 60 din se nahi bike`, `${dead.count} ${(dead.count) === 1 ? 'item' : 'items'} unsold for 60 days`, `${dead.count} आइटम 60 दिन से नहीं बिके`),
      sub: L(`Jaise ${dead.items.slice(0, 2).map(shortName).join(', ')} • sale lagayein`, `e.g. ${dead.items.slice(0, 2).map(shortName).join(', ')} • run a sale`, `जैसे ${dead.items.slice(0, 2).map(shortName).join(', ')} • सेल लगाएँ`),
      tone: 'bg-slate-50 border-slate-200 text-slate-900',
      icon: <PackageX className="w-4 h-4" />,
      go: () => onNavigate('reminders'),
    });
  if (businessInfo(profile.business_type).hasStock && outOfStockProducts.length > 0)
    todos.push({
      text: L(`${outOfStockProducts.length} item khatam: ${outOfStockProducts.slice(0, 3).map(shortName).join(', ')}`, `${outOfStockProducts.length} ${(outOfStockProducts.length) === 1 ? 'item' : 'items'} out: ${outOfStockProducts.slice(0, 3).map(shortName).join(', ')}`, `${outOfStockProducts.length} आइटम खत्म: ${outOfStockProducts.slice(0, 3).map(shortName).join(', ')}`),
      sub: L('Supplier ko WhatsApp order bhejein', 'Send a WhatsApp order to the supplier', 'सप्लायर को व्हाट्सऐप ऑर्डर भेजें'),
      tone: 'bg-amber-50 border-amber-100 text-amber-900',
      icon: <AlertTriangle className="w-4 h-4" />,
      go: () => onNavigate('stock'),
    });
  if (fest)
    todos.push({
      text: L(`${fest.name} ${fest.daysLeft} din mein — taiyaari karein`, `${fest.name} in ${fest.daysLeft} days — get ready`, `${fest.name} ${fest.daysLeft} दिन में — तैयारी करें`),
      sub: festPlanner
        ? L('Kya zyada bikega, Insights mein dekhein', 'See what will sell more in Insights', 'क्या ज़्यादा बिकेगा, इनसाइट्स में देखें')
        : L(`${customersWord} ko tyohar ka offer bhejein`, `Send a festival offer to your ${customersWord.toLowerCase()}`, `${customersWord} को त्योहार का ऑफ़र भेजें`),
      tone: 'bg-violet-50 border-violet-100 text-violet-900',
      icon: <Sparkles className="w-4 h-4" />,
      go: () => onNavigate(festPlanner ? 'insights' : 'reminders'),
    });
  if (scanStale)
    todos.push({
      text: latestScan ? L('Shelf photo 3 din se purani hai', 'Shelf photo is older than 3 days', 'शेल्फ फ़ोटो 3 दिन से पुरानी है') : L('Abhi tak koi shelf photo nahi', 'No shelf photo yet', 'अभी तक कोई शेल्फ फ़ोटो नहीं'),
      sub: L('Photo lein, AI kam stock bata dega', 'Take photos and AI will spot low stock', 'फ़ोटो लें, एआई कम स्टॉक बताएगा'),
      tone: 'bg-brand-50 border-brand-100 text-brand-900',
      icon: <Camera className="w-4 h-4" />,
      go: () => onNavigate('stock'),
    });

  const ACTION: Record<ActionId, { label: string; icon: React.ReactNode; tone: string; go: () => void } | null> = {
    voice: { label: L('Bolkar entry', 'Voice entry', 'बोलकर एंट्री'), icon: <Mic className="w-5 h-5" />, tone: 'bg-gradient-to-tr from-brand-900 to-brand text-white', go: onOpenQuickVoice },
    bill: { label: L(`Naya ${T(ui.order).toLowerCase()}`, `New ${T(ui.order).toLowerCase()}`, `नया ${T(ui.order)}`), icon: <ReceiptText className="w-5 h-5" />, tone: 'bg-indigo-50 text-indigo-600', go: () => onNavigate('bills') },
    reminder: { label: L('Reminder', 'Reminders', 'रिमाइंडर'), icon: <BellRing className="w-5 h-5" />, tone: 'bg-rose-50 text-rose-600', go: () => onNavigate('reminders') },
    campaign: { label: L('Offer bhejein', 'Send offer', 'ऑफ़र भेजें'), icon: <Megaphone className="w-5 h-5" />, tone: 'bg-pink-50 text-pink-600', go: () => onNavigate('reminders') },
    shelf: { label: L('Shelf photo', 'Shelf photo', 'शेल्फ फ़ोटो'), icon: <Camera className="w-5 h-5" />, tone: 'bg-amber-50 text-amber-600', go: () => onNavigate('stock') },
    items: {
      label: businessInfo(profile.business_type).hasStock ? L(`${T(ui.item)} list`, `${T(ui.item)} list`, `${T(ui.item)} सूची`) : L('Services', 'Services', 'सेवाएँ'),
      icon: <Package className="w-5 h-5" />,
      tone: 'bg-orange-50 text-orange-600',
      go: () => onNavigate('stock'),
    },
    expiry: { label: L('Expiry check', 'Expiry check', 'एक्सपायरी जाँच'), icon: <CalendarClock className="w-5 h-5" />, tone: 'bg-red-50 text-red-600', go: () => onNavigate('stock') },
    addCustomer: { label: L(`Naya ${T(ui.customer).toLowerCase()}`, `New ${T(ui.customer).toLowerCase()}`, `नया ${T(ui.customer)}`), icon: <UserPlus className="w-5 h-5" />, tone: 'bg-sky-50 text-sky-700', go: onOpenAddCustomer },
    qr: onOpenShopQr ? { label: L('QR se judein', 'Join QR', 'QR से जुड़ें'), icon: <QrCode className="w-5 h-5" />, tone: 'bg-sky-50 text-sky-700', go: onOpenShopQr } : null,
  };
  const actions = ui.actions.map((id) => ACTION[id]).filter((a): a is NonNullable<typeof a> => Boolean(a));

  // Hero line: today's numbers that matter for this business.
  const heroBits: string[] = [];
  heroBits.push(`${L('bikri', 'sales', 'बिक्री')} ${formatPaise(todaySummary.sales_paise)}`);
  if (ui.kpis.includes('orders') || ui.kpis.includes('clients') || ui.kpis.includes('avgBill')) heroBits.push(`${todayOrders.count} ${ordersWord.toLowerCase()}`);
  heroBits.push(`${L('vasooli', 'collected', 'वसूली')} ${formatPaise(todaySummary.recovered_paise)}`);
  if (ui.kpis.includes('due') || ui.kpis.includes('newCredit')) heroBits.push(`${L('naya udhaar', 'new credit', 'नया उधार')} ${formatPaise(todaySummary.credit_given_paise)}`);

  const chartData = cashFlow7Days.map((d) => ({ label: d.label, sales: d.sales_paise / 100, credit: d.credit_given_paise / 100, payment: d.recovered_paise / 100 }));
  const hour = new Date().getHours();
  const hello =
    hour < 12 ? L('Suprabhat', 'Good morning', 'सुप्रभात') : hour < 17 ? L('Namaste', 'Good afternoon', 'नमस्ते') : L('Namaste', 'Good evening', 'नमस्ते');

  const noEntries = transactions.length === 0;

  return (
    <div className="space-y-5">
      {/* Greeting + period */}
      <section className="rounded-3xl ds-hero overflow-hidden p-5 sm:p-7">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="hidden sm:flex text-xs text-white/70 items-center gap-1.5">
              <span aria-hidden="true">{businessInfo(profile.business_type).emoji}</span>
              <span>{L(...businessInfo(profile.business_type).label)}</span>
              <span aria-hidden="true">·</span>
              <span>{new Date().toLocaleDateString(localeOf(language), { weekday: 'long', day: 'numeric', month: 'long' })}</span>
            </p>
            {/* Phones: one line, the 🙏 stays with the name; long names shorten instead of wrapping. */}
            <h2 className="flex items-center gap-1.5 min-w-0 text-xl sm:text-3xl font-black tracking-tight sm:mt-0.5">
              <span className="truncate">
                {hello}, {profile.owner || L('ji', 'there', 'जी')}
              </span>
              <span className="shrink-0" aria-hidden="true">🙏</span>
            </h2>
            <p className="hidden sm:block text-sm text-white/85 mt-1">
              {L('Aaj', 'Today', 'आज')}: {heroBits.join(' • ')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex p-1 rounded-xl bg-white/10 border border-white/15 text-xs font-bold" role="tablist">
              {(Object.keys(periodLabel) as Period[]).map((p) => (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  aria-pressed={period === p}
                  className={`px-3 py-1.5 rounded-lg ${period === p ? 'bg-white text-brand-900' : 'text-white/80 hover:text-white'}`}
                >
                  {periodLabel[p]}
                </button>
              ))}
            </div>
            <button onClick={shareSummary} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-wa text-brand-900 font-black text-xs">
              <Share2 className="w-3.5 h-3.5" /> {L('Hisaab share', 'Share', 'हिसाब भेजें')}
            </button>
          </div>
        </div>
      </section>

      {/* New shop: three first steps instead of empty ₹0 cards and an empty chart. */}
      <GettingStarted
        L={L}
        hasCustomer={customers.length > 0}
        hasEntry={!noEntries}
        hasUpi={isValidUpiId(profile.upi_id || '')}
        onAddCustomer={onOpenAddCustomer}
        onVoice={onOpenQuickVoice}
        onSettings={() => onNavigate('settings')}
      />

      {/* The number the shop judges the app on. */}
      {!noEntries && <RecoveryCard language={language} transactions={transactions} reminders={reminders} onOpenReminders={() => onNavigate('reminders')} />}

      {/* 5 main KPIs */}
      {!noEntries && (
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((k) => (
          <button
            key={k.key}
            onClick={k.go}
            className="text-left bg-white p-4 sm:p-5 rounded-2xl border border-line shadow-xs hover:border-brand-400 hover:shadow-md transition-all min-w-0"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-muted leading-snug">
                {k.label}
                {k.periodic && <span className="font-semibold text-gray-400"> • {periodLabel[period]}</span>}
              </span>
              <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${k.tone}`}>{k.icon}</span>
            </div>
            <div className="text-2xl sm:text-[28px] font-black text-ink tracking-tight mt-2 tabular-nums">{k.value}</div>
            <p className="text-[11px] text-muted mt-1 line-clamp-2">{k.sub}</p>
          </button>
        ))}
      </section>
      )}

      {!noEntries && <DailyReportCard profile={profile} customers={customers} transactions={transactions} catalog={catalog} autoOn={reportAutoOn} onSetupAuto={onSetupWhatsApp} />}

      {/* Quick actions */}
      {/* Phones: one card with a row of app-style shortcuts. Bigger screens: a card per action. */}
      <section className="sm:hidden ds-card px-2 py-3">
        <div className={`grid ${actions.length > 4 ? 'grid-cols-5' : 'grid-cols-4'}`}>
          {actions.map((a) => (
            <button key={a.label} onClick={a.go} className="flex flex-col items-center gap-1.5 px-0.5 py-1 rounded-xl active:bg-surface-2 min-w-0">
              <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${a.tone}`}>{a.icon}</span>
              <span className="w-full text-[11px] font-semibold text-ink text-center leading-tight line-clamp-2 break-words">{a.label}</span>
            </button>
          ))}
        </div>
      </section>
      <section className={`hidden sm:grid gap-2.5 ${actions.length > 4 ? 'grid-cols-5' : 'grid-cols-4'}`}>
        {actions.map((a) => (
          <button key={a.label} onClick={a.go} className="ds-card flex flex-row items-center gap-2 p-3 hover:border-brand-400">
            <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${a.tone}`}>{a.icon}</span>
            <span className="text-xs font-bold text-ink text-left leading-tight">{a.label}</span>
          </button>
        ))}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* To-do */}
        <section className={`ds-card p-5 ${noEntries ? 'lg:col-span-5' : 'lg:col-span-2'}`}>
          <h3 className="text-sm font-extrabold text-ink mb-3">{L('Aaj kya karein', 'To do today', 'आज क्या करें')}</h3>
          {todos.length === 0 ? (
            <p className="text-xs text-gray-400 italic">{L('Sab theek hai. 👍', 'All good. 👍', 'सब ठीक है। 👍')}</p>
          ) : (
            <div className="space-y-2">
              {todos.map((t) => (
                <button key={t.text} onClick={t.go} className={`w-full text-left p-3 rounded-2xl border flex items-center gap-3 ${t.tone}`}>
                  <span className="w-8 h-8 rounded-xl bg-white/70 flex items-center justify-center shrink-0">{t.icon}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-xs font-bold">{t.text}</span>
                    <span className="block text-[11px] opacity-80">{t.sub}</span>
                  </span>
                  <ChevronRight className="w-4 h-4 shrink-0 opacity-60" />
                </button>
              ))}
            </div>
          )}
        </section>

        {/* 7-day chart */}
        {!noEntries && (
        <section className="ds-card lg:col-span-3 p-5">
          <h3 className="text-sm font-extrabold text-ink">{L('Pichle 7 din', 'Last 7 days', 'पिछले 7 दिन')}</h3>
          <p className="text-[11px] text-muted mb-3">{L('Bikri, udhaar aur vasooli', 'Sales, credit and collections', 'बिक्री, उधार और वसूली')}</p>
          <div className="h-56 w-full text-xs">
            <React.Suspense fallback={<div className="h-full w-full rounded-xl bg-surface-2 animate-pulse" />}>
              <BarsChart
                data={chartData}
                format={(v) => formatPaise(Math.round(v * 100))}
                tooltipStyle={{ backgroundColor: '#0B3D2E', color: '#fff', borderRadius: '12px', fontSize: '11px' }}
                bars={[
                  { key: 'sales', name: L('Bikri', 'Sales', 'बिक्री'), fill: '#059669' },
                  { key: 'credit', name: L('Udhaar', 'Credit', 'उधार'), fill: '#F43F5E' },
                  { key: 'payment', name: L('Vasooli', 'Collected', 'वसूली'), fill: '#0EA5E9' },
                ]}
              />
            </React.Suspense>
          </div>
        </section>
        )}
      </div>

      {/* Top dues */}
      {topDebtors.length > 0 && (
        <section className="ds-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-ink flex items-center gap-1.5">
              <Users className="w-4 h-4 text-rose-500" /> {L('Sabse zyada baaki', 'Highest dues', 'सबसे ज़्यादा बाकी')}
            </h3>
            <button onClick={() => onNavigate('khata')} className="text-xs font-bold text-brand">
              {L('Sab dekhein', 'See all', 'सब देखें')} →
            </button>
          </div>
          <div className="divide-y divide-line">
            {topDebtors.slice(0, 5).map((d, i) => {
              const pct = Math.min(100, Math.round((d.balance * 100) / (topDebtors[0]?.balance || 1)));
              return (
                <div key={d.id} className="py-2.5 flex items-center gap-3 text-xs">
                  <span className="w-6 text-gray-400 font-bold">{i + 1}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block font-bold text-ink truncate">{d.name}</span>
                    <span className="block h-1.5 rounded-full bg-gray-100 mt-1 overflow-hidden">
                      <span className="block h-full bg-gradient-to-r from-amber-400 to-rose-500" style={{ width: `${pct}%` }} />
                    </span>
                  </span>
                  <span className="font-black text-rose-600 shrink-0">{formatPaise(d.balance)}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

/** First steps for a new shop. Hides itself once all are done, or when the owner closes it. */
const START_HIDDEN = 'ds_start_hidden';
const GettingStarted: React.FC<{
  L: (h: string, e: string, hi: string) => string;
  hasCustomer: boolean;
  hasEntry: boolean;
  hasUpi: boolean;
  onAddCustomer: () => void;
  onVoice: () => void;
  onSettings: () => void;
}> = ({ L, hasCustomer, hasEntry, hasUpi, onAddCustomer, onVoice, onSettings }) => {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(START_HIDDEN) === '1';
    } catch {
      return false;
    }
  });
  const steps = [
    { done: hasCustomer, title: L('Pehla grahak jodein', 'Add your first customer', 'पहला ग्राहक जोड़ें'), sub: L('Naam aur mobile number', 'Name and mobile number', 'नाम और मोबाइल नंबर'), go: onAddCustomer },
    { done: hasEntry, title: L('Bolkar pehli entry karein', 'Make your first entry by voice', 'बोलकर पहली एंट्री करें'), sub: L('Jaise "Ramesh ko 500 udhaar"', 'Like "Ramesh 500 credit"', 'जैसे "रमेश को 500 उधार"'), go: onVoice },
    { done: hasUpi, title: L('Apni UPI ID daalein', 'Add your UPI ID', 'अपनी UPI ID डालें'), sub: L('Reminder mein pay link ke liye', 'For the pay link in reminders', 'रिमाइंडर में पे लिंक के लिए'), go: onSettings },
  ];
  const left = steps.filter((x) => !x.done).length;
  if (hidden || left === 0) return null;
  const close = () => {
    setHidden(true);
    try {
      localStorage.setItem(START_HIDDEN, '1');
    } catch {
      // ignore
    }
  };
  return (
    <section className="ds-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-extrabold text-ink">{L('Shuru karein — 3 kadam', 'Get started — 3 steps', 'शुरू करें — 3 कदम')}</h3>
          <p className="text-[11px] text-muted">{L(`${3 - left}/3 ho gaye`, `${3 - left}/3 done`, `${3 - left}/3 हो गए`)}</p>
        </div>
        <button onClick={close} className="text-[11px] font-bold text-muted hover:text-ink">
          {L('Baad mein', 'Later', 'बाद में')}
        </button>
      </div>
      <ol className="space-y-2">
        {steps.map((x, i) => (
          <li key={x.title}>
            <button
              onClick={x.go}
              disabled={x.done}
              className={`w-full text-left p-3 rounded-2xl border flex items-center gap-3 ${x.done ? 'bg-emerald-50/60 border-emerald-100' : 'bg-white border-line-strong hover:border-brand-400'}`}
            >
              <span className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-xs font-black ${x.done ? 'bg-brand text-white' : 'bg-brand-50 text-brand-900'}`}>
                {x.done ? '✓' : i + 1}
              </span>
              <span className="flex-1 min-w-0">
                <span className={`block text-xs font-bold ${x.done ? 'text-muted line-through' : 'text-ink'}`}>{x.title}</span>
                {!x.done && <span className="block text-[11px] text-muted">{x.sub}</span>}
              </span>
              {!x.done && <ChevronRight className="w-4 h-4 shrink-0 text-muted" />}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
};
