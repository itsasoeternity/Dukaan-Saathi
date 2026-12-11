import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  ShoppingCart,
  Upload,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Package,
  Plus,
  Minus,
  Download,
  Share2,
  Trash2,
  History,
  Edit2,
  X,
  Activity,
  PackagePlus,
  ScanBarcode,
  FileText,
} from 'lucide-react';
import { PageHeader, Segmented } from '../ui';
import { Bill, DetectedProduct, Language, Product, PurchaseOrder, ReorderItem, ShelfScan, ShopProfile, StockStatus, Transaction } from '../../types';
import { localeOf, pick } from '../../lib/i18n';
import { analyzeShelfImage } from '../../services/api';
import { createDistributorOrderText, createWhatsAppShareUrl, createWhatsAppUrl } from '../../utils/whatsapp';
import { ProductEditModal } from './ProductEditModal';
import { StockHealth } from './StockHealth';
import { StockInModal } from './StockInModal';
import { BarcodeScanner } from './BarcodeScanner';
import { businessUi } from '../../lib/businessUi';
import { businessInfo } from '../../lib/business';
import { expiryTime } from '../../lib/businessKpi';
import type { ScanChange } from '../../lib/shelf';
import { formatPaise } from '../../lib/money';
import { preparePhoto } from '../../lib/image';
import { marginPct } from '../../lib/margin';
import { mergeDetections, type ShelfDetection } from '../../lib/shelf';
import { DEFAULT_MIN_QTY, findByBarcode, isCounted, khataSales, rateListText, stockInsights, supplierDues } from '../../lib/stockIntel';
import { parseRupeeInput } from '../../lib/money';
import { QtyStepper } from './QtyStepper';

interface StockScreenProps {
  profile: ShopProfile;
  language: Language;
  catalog: Product[];
  bills: Bill[];
  /** Khata entries (those with products count as sales). */
  transactions?: Transaction[];
  scans: ShelfScan[];
  reorderList: ReorderItem[];
  latestChanges: ScanChange[];
  compareWithPreviousScan: (scanId: string, prodName: string, sku: string | null) => ScanChange | null;
  onAddScan: (scan: Pick<ShelfScan, 'image_ref' | 'overall_notes' | 'quality_warning' | 'detected_items'> & { section?: string }) => ShelfScan;
  onUpdateProduct: (id: string, partial: Partial<Product>) => void;
  onAddProduct: (prod: Omit<Product, 'id' | 'shop_id'>) => Product;
  onStockIn: (id: string, input: { qty: number; cost_paise?: number; expiry_date?: string }) => void;
  onAddToReorder: (item: ReorderItem) => void;
  onUpdateReorderQty: (prodId: string, qty: number) => void;
  onRemoveFromReorder: (prodId: string) => void;
  onClearReorder: () => void;
  onPopulateReorderFromLowStock: (sizes?: Map<string, number>) => void;
  onExportReorderCsv: () => string;
  orders: PurchaseOrder[];
  onMarkSupplierOrdered: (supplier: string) => void;
  onMarkSupplierReceived: (supplier: string, amountPaise?: number) => void;
  onPaySupplier?: (supplier: string, amountPaise: number) => void;
  onRepeatOrder: (orderId: string) => void;
  onSetSupplierPhone: (supplier: string, phone: string) => void;
}

type Tab = 'health' | 'catalog' | 'reorder' | 'scan';

export const StockScreen: React.FC<StockScreenProps> = ({
  profile,
  language,
  catalog,
  bills,
  transactions = [],
  scans,
  reorderList,
  latestChanges,
  compareWithPreviousScan,
  onAddScan,
  onUpdateProduct,
  onAddProduct,
  onStockIn,
  onAddToReorder,
  onUpdateReorderQty,
  onRemoveFromReorder,
  onClearReorder,
  onPopulateReorderFromLowStock,
  onExportReorderCsv,
  orders,
  onMarkSupplierOrdered,
  onMarkSupplierReceived,
  onPaySupplier,
  onRepeatOrder,
  onSetSupplierPhone,
}) => {
  const L = (h: string, e: string, hi?: string) => pick(language, h, e, hi);
  const ui = businessUi(profile.business_type);
  const hasStock = businessInfo(profile.business_type).hasStock;
  const itemWord = L(...ui.item);
  const dateFmt = (iso: string | number) => new Date(iso).toLocaleDateString(localeOf(language), { day: 'numeric', month: 'short' });
  const STATUS_LABEL: Record<StockStatus, string> = { ok: 'OK', low: L('KAM', 'LOW', 'कम'), out: L('KHATAM', 'OUT', 'ख़त्म'), unknown: '?' };

  const [activeTab, setActiveTab] = useState<Tab>(hasStock ? 'health' : 'catalog');
  const [section, setSection] = useState(scans[0]?.section ?? '');
  const sections = Array.from(new Set(scans.map((x) => x.section).filter(Boolean))) as string[];
  const [isScanning, setIsScanning] = useState(false);
  const [currentScanImage, setCurrentScanImage] = useState<string | null>(scans.length > 0 ? scans[0].image_ref : null);
  const [currentScanResults, setCurrentScanResults] = useState<DetectedProduct[]>(scans.length > 0 ? scans[0].detected_items : []);
  const [scanNotes, setScanNotes] = useState<string>(scans.length > 0 ? scans[0].overall_notes : '');
  const [qualityWarning, setQualityWarning] = useState<string | null>(null);
  const [currentScanId, setCurrentScanId] = useState<string | null>(scans[0]?.id ?? null);

  // Item add / edit, stock in, barcode
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [newItem, setNewItem] = useState<Partial<Product> | null>(null);
  const [stockInFor, setStockInFor] = useState<string[] | null>(null);
  const [scanner, setScanner] = useState<{ title?: string; done: (code: string) => void } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const flash = (m: string) => {
    setToast(m);
    window.setTimeout(() => setToast(null), 3500);
  };

  const [catQuery, setCatQuery] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | 'out' | 'low' | 'ok' | 'unknown'>('all');
  const [phoneDraft, setPhoneDraft] = useState<Record<string, string>>({});

  /** Sales = bills + khata entries with products. */
  const sales = useMemo(() => [...bills, ...khataSales(transactions)], [bills, transactions]);
  const insights = useMemo(() => stockInsights(catalog, sales), [catalog, sales]);
  const dues = useMemo(() => supplierDues(orders), [orders]);
  const insightOf = useMemo(() => new Map(insights.map((i) => [i.product.id, i])), [insights]);

  const counts = {
    out: catalog.filter((p) => p.stock_status === 'out').length,
    low: catalog.filter((p) => p.stock_status === 'low').length,
    ok: catalog.filter((p) => p.stock_status === 'ok').length,
    unknown: catalog.filter((p) => p.stock_status === 'unknown').length,
  };
  const inList = new Set(reorderList.map((i) => i.product_id));
  const pendingLow = catalog.filter((p) => (p.stock_status === 'out' || p.stock_status === 'low') && !inList.has(p.id)).length;
  const sizes = () => new Map(insights.map((i) => [i.product.id, i.suggest]));
  const STATUS_ORDER: Record<StockStatus, number> = { out: 0, low: 1, unknown: 2, ok: 3 };
  // Which rows show and in what order is fixed when the filter, the search or the item list changes,
  // not when a count changes: tapping + on a "Low" item must not make the row jump away (or vanish from the Low filter).
  const idsKey = catalog.map((p) => p.id).join('|');
  const shownIds = useMemo(
    () =>
      catalog
        .filter((p) => catFilter === 'all' || p.stock_status === catFilter)
        .filter((p) => {
          const q = catQuery.trim().toLowerCase();
          return !q || [p.name, p.category, p.supplier_name, p.barcode ?? '', ...p.aliases].join(' ').toLowerCase().includes(q);
        })
        .sort((a, b) => STATUS_ORDER[a.stock_status] - STATUS_ORDER[b.stock_status] || a.name.localeCompare(b.name))
        .map((p) => p.id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [catFilter, catQuery, idsKey, activeTab],
  );
  const productById = useMemo(() => new Map(catalog.map((p) => [p.id, p])), [catalog]);
  const shownCatalog = shownIds.map((id) => productById.get(id)).filter((p): p is Product => !!p);

  const costOf = (productId: string) => catalog.find((p) => p.id === productId)?.cost_paise;
  const orderLine = (p: Product, qty: number): ReorderItem => ({
    product_id: p.id,
    product_name: p.name,
    quantity: Math.max(1, qty),
    unit: p.unit,
    supplier_name: p.supplier_name || L('Supplier (set karein)', 'Supplier (set it)', 'सप्लायर (सेट करें)'),
    supplier_phone: p.supplier_phone,
  });

  /** Barcode from the header button: open the item, or offer to add it. */
  const scanToFind = () =>
    setScanner({
      done: (code) => {
        setScanner(null);
        const p = findByBarcode(catalog, code);
        if (p) {
          setActiveTab('catalog');
          setCatQuery(code);
          setEditingProduct(p);
        } else {
          setNewItem({ barcode: code });
          flash(L(`Naya barcode ${code} — item ki details bharein`, `New barcode ${code} — fill in the item details`, `नया बारकोड ${code} — आइटम की जानकारी भरें`));
        }
      },
    });
  const askBarcode = (done: (code: string) => void) =>
    setScanner({
      done: (code) => {
        setScanner(null);
        done(code);
      },
    });

  const shareRateList = () => {
    const text = rateListText(
      profile.name,
      catalog,
      L('Rate list', 'Price list', 'रेट लिस्ट'),
      L('Order ke liye isi number par WhatsApp karein 🙏', 'WhatsApp this number to order 🙏', 'ऑर्डर के लिए इसी नंबर पर व्हाट्सऐप करें 🙏'),
      formatPaise,
    );
    if (!catalog.some((p) => p.price_paise || p.mrp_paise)) return flash(L('Pehle items mein rate daalein', 'Add prices to items first', 'पहले आइटम में रेट डालें'));
    window.open(createWhatsAppShareUrl(text), '_blank', 'noopener');
  };

  /* ------------------------------ shelf photos ------------------------------ */

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  type PhotoItem = { id: string; preview: string; thumbnail: string; state: 'waiting' | 'checking' | 'done' | 'error'; error?: string; products: DetectedProduct[]; notes: string };
  const MAX_PHOTOS = 8;
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [viewPhotoId, setViewPhotoId] = useState<string | null>(null);
  const viewPhoto = photos.find((p) => p.id === viewPhotoId) ?? null;

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setScanError(null);
    const room = MAX_PHOTOS - photos.length;
    const list = Array.from(files).slice(0, Math.max(0, room));
    if (files.length > room) setScanError(L(`Ek baar mein ${MAX_PHOTOS} photo tak.`, `Up to ${MAX_PHOTOS} photos at a time.`, `एक बार में ${MAX_PHOTOS} फ़ोटो तक।`));
    const prepared: PhotoItem[] = [];
    for (const f of list) {
      try {
        const ph = await preparePhoto(f);
        prepared.push({ id: `ph_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, preview: ph.upload, thumbnail: ph.thumbnail, state: 'waiting', products: [], notes: '' });
      } catch {
        setScanError(L('Ek photo khul nahi payi.', 'One photo could not be opened.', 'एक फ़ोटो खुल नहीं पाई।'));
      }
    }
    if (!prepared.length) return;
    setPhotos((prev) => [...prev, ...prepared]);
    setViewPhotoId((v) => v ?? prepared[0].id);
    setCurrentScanImage(prepared[0].preview);
  };

  const removePhoto = (id: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
    if (viewPhotoId === id) setViewPhotoId(null);
  };

  const analysePhotos = async () => {
    const todo = photos.filter((p) => p.state === 'waiting' || p.state === 'error');
    if (!todo.length) return;
    setIsScanning(true);
    setScanError(null);
    setQualityWarning(null);
    setCurrentScanResults([]);
    setScanNotes('');
    setCurrentScanId(null);
    const results = new Map(photos.filter((p) => p.state === 'done').map((p) => [p.id, p]));
    const warnings: string[] = [];
    for (const ph of todo) {
      setPhotos((prev) => prev.map((x) => (x.id === ph.id ? { ...x, state: 'checking', error: undefined } : x)));
      setViewPhotoId(ph.id);
      const analysis = await analyzeShelfImage({ imageBase64: ph.preview.split(',')[1], imageMimeType: 'image/jpeg', catalog, previousScanSummary: scans[0]?.overall_notes });
      const done: PhotoItem = analysis.error ? { ...ph, state: 'error', error: analysis.error } : { ...ph, state: 'done', products: analysis.products, notes: analysis.overall_notes };
      if (analysis.image_quality_warning) warnings.push(analysis.image_quality_warning);
      if (done.state === 'done') results.set(ph.id, done);
      setPhotos((prev) => prev.map((x) => (x.id === ph.id ? done : x)));
      if (analysis.error && /login|Server|Internet/i.test(analysis.error)) {
        setScanError(analysis.error);
        break;
      }
    }
    const okPhotos = [...results.values()];
    const merged = mergeDetections(okPhotos.map((p) => p.products as ShelfDetection[]));
    setCurrentScanResults(merged as DetectedProduct[]);
    const notes = okPhotos.map((p) => p.notes).filter(Boolean).join(' ');
    setScanNotes(okPhotos.length > 1 ? `${okPhotos.length} ${L('photo dekhi', 'photos checked', 'फ़ोटो देखीं')}. ${notes}` : notes);
    if (warnings.length) setQualityWarning(warnings[0]);
    if (merged.length > 0) {
      const saved = onAddScan({
        image_ref: okPhotos[0].thumbnail,
        overall_notes: okPhotos.length > 1 ? `${okPhotos.length} photos. ${notes}` : notes,
        quality_warning: warnings[0] ?? null,
        detected_items: merged as DetectedProduct[],
        section: section.trim() || undefined,
      });
      setCurrentScanId(saved.id);
    } else if (okPhotos.length) {
      setScanError(L('Photo mein koi saman pehchana nahi gaya. Shelf ke paas se, achhi roshni mein photo lein.', 'No products were recognised. Take photos closer to the shelf, in good light.', 'फ़ोटो में कोई सामान पहचाना नहीं गया। शेल्फ के पास से, अच्छी रोशनी में फ़ोटो लें।'));
    }
    setIsScanning(false);
  };

  const newProducts = currentScanResults.filter((d) => !d.matched_sku && d.status !== 'unknown' && !catalog.some((c) => c.name.toLowerCase() === d.name.toLowerCase()));
  const addToCatalog = (d: DetectedProduct) =>
    onAddProduct({ name: d.name, category: 'General', low_stock_threshold: 10, stock_status: d.status, status_updated_at: new Date().toISOString(), aliases: [], unit: 'pcs', supplier_name: '', supplier_phone: '' });

  const grouped = {
    out: currentScanResults.filter((p) => p.status === 'out'),
    low: currentScanResults.filter((p) => p.status === 'low'),
    ok: currentScanResults.filter((p) => p.status === 'ok'),
  };

  const handleAddDetectedToReorder = (item: DetectedProduct) => {
    const matched = catalog.find((c) => c.id === item.matched_sku);
    onAddToReorder(
      matched
        ? orderLine(matched, insightOf.get(matched.id)?.suggest || matched.low_stock_threshold)
        : {
            product_id: `adhoc-${item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
            product_name: item.name,
            quantity: 1,
            unit: 'pack',
            supplier_name: L('Supplier (set karein)', 'Supplier (set it)', 'सप्लायर (सेट करें)'),
            supplier_phone: '',
          },
    );
  };

  const handleSendWhatsAppOrder = (supplierPhone: string, supplierName: string, items: ReorderItem[]) => {
    const url = createWhatsAppUrl(supplierPhone, createDistributorOrderText(supplierName, profile.name, items, language));
    if (url) window.open(url, '_blank', 'noopener');
  };

  const handleDownloadCsv = () => {
    const blob = new Blob([onExportReorderCsv()], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', `Dukaan_Saathi_Order_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const comparisonOf = (item: DetectedProduct) => {
    const change = currentScanId ? compareWithPreviousScan(currentScanId, item.name, item.matched_sku) : null;
    if (!change || !change.previous) return null;
    return change.trend === 'same'
      ? L(`Pichli photo jaisa (${STATUS_LABEL[change.current]})`, `Same as last photo (${STATUS_LABEL[change.current]})`, `पिछली फ़ोटो जैसा (${STATUS_LABEL[change.current]})`)
      : L(`Pehle ${STATUS_LABEL[change.previous]}, ab ${STATUS_LABEL[change.current]}`, `Was ${STATUS_LABEL[change.previous]}, now ${STATUS_LABEL[change.current]}`, `पहले ${STATUS_LABEL[change.previous]}, अब ${STATUS_LABEL[change.current]}`);
  };

  const DetectedGroup: React.FC<{ items: DetectedProduct[]; title: string; tone: 'out' | 'low' }> = ({ items, title, tone }) => (
    <div className={`p-4 rounded-2xl border ${tone === 'out' ? 'bg-rose-50/70 border-rose-200' : 'bg-amber-50/70 border-amber-200'}`}>
      <h4 className={`text-xs font-black uppercase tracking-wider mb-3 ${tone === 'out' ? 'text-rose-900' : 'text-amber-900'}`}>
        {title} ({items.length})
      </h4>
      <div className="space-y-2">
        {items.map((item, idx) => {
          const cmp = comparisonOf(item);
          return (
            <div key={idx} className={`p-3 rounded-xl bg-white border flex items-center justify-between gap-2 text-xs ${tone === 'out' ? 'border-rose-200' : 'border-amber-200'}`}>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-ink truncate">{item.name}</span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 ${tone === 'out' ? 'text-rose-700 bg-rose-100' : 'text-amber-800 bg-amber-100'}`}>
                    {Math.round(item.confidence * 100)}% {L('pakka', 'sure', 'पक्का')}
                  </span>
                </div>
                {item.note && <p className="text-[11px] text-gray-500 mt-0.5">{item.note}</p>}
                {cmp && <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded mt-1 inline-block">{cmp}</span>}
              </div>
              <button onClick={() => handleAddDetectedToReorder(item)} className={`px-3 py-1.5 rounded-xl font-bold text-xs shrink-0 ${tone === 'out' ? 'bg-rose-600 text-white' : 'bg-amber text-brand-900'}`}>
                + {L('Order', 'Order', 'ऑर्डर')}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );

  const tabs = [
    ...(hasStock ? [{ value: 'health' as Tab, label: L('Stock ka haal', 'Stock health', 'स्टॉक का हाल'), icon: Activity }] : []),
    { value: 'catalog' as Tab, label: `${hasStock ? L('Catalog', 'Catalog', 'कैटलॉग') : L('Services / items', 'Services / items', 'सर्विस / आइटम')} (${catalog.length})`, icon: Package },
    ...(hasStock ? [{ value: 'reorder' as Tab, label: `${L('Order list', 'Order list', 'ऑर्डर लिस्ट')}${reorderList.length ? ` (${reorderList.length})` : ''}`, icon: ShoppingCart }] : []),
    ...(hasStock && ui.shelf ? [{ value: 'scan' as Tab, label: L('Shelf photo', 'Shelf photo', 'शेल्फ़ फ़ोटो'), icon: Camera }] : []),
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Package}
        title={hasStock ? L('Stock aur catalog', 'Stock & catalog', 'स्टॉक और कैटलॉग') : L('Services aur rate', 'Services & prices', 'सर्विस और रेट')}
        subtitle={
          hasStock
            ? L(`${catalog.length} ${itemWord.toLowerCase()} • bill se stock apne aap kam`, `${catalog.length} ${(catalog.length) === 1 ? 'item' : 'items'} • bills reduce stock automatically`, `${catalog.length} ${itemWord} • बिल से स्टॉक अपने आप कम`)
            : L(`${catalog.length} service / item`, `${catalog.length} services / items`, `${catalog.length} सर्विस / आइटम`)
        }
        actions={
          <>
            {hasStock && (
              <button onClick={() => setStockInFor([])} className="px-3.5 py-2 rounded-xl bg-brand-900 text-white text-xs font-bold flex items-center gap-1.5">
                <PackagePlus className="w-4 h-4" /> {L('Maal aaya', 'Goods received', 'माल आया')}
              </button>
            )}
            <button onClick={scanToFind} className="px-3 py-2 rounded-xl bg-white border border-line-strong text-brand text-xs font-bold flex items-center gap-1.5">
              <ScanBarcode className="w-4 h-4" /> {L('Barcode', 'Barcode', 'बारकोड')}
            </button>
            <button onClick={shareRateList} className="px-3 py-2 rounded-xl bg-white border border-line-strong text-brand text-xs font-bold flex items-center gap-1.5">
              <FileText className="w-4 h-4" /> {L('Rate list bhejein', 'Share price list', 'रेट लिस्ट भेजें')}
            </button>
          </>
        }
      />

      {hasStock && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {(
            [
              ['out', L('Khatam', 'Out of stock', 'ख़त्म'), counts.out, 'text-rose-600'],
              ['low', L('Kam stock', 'Low stock', 'कम स्टॉक'), counts.low, 'text-amber-700'],
              ['ok', L('Stock OK', 'In stock', 'स्टॉक ठीक'), counts.ok, 'text-emerald-700'],
              ['unknown', L('Check nahi hua', 'Not checked', 'चेक नहीं हुआ'), counts.unknown, 'text-gray-700'],
            ] as const
          ).map(([k, label, n, tone]) => (
            <button
              key={k}
              onClick={() => {
                setCatFilter(k);
                setActiveTab('catalog');
              }}
              className={`ds-card p-4 text-left hover:shadow-[var(--shadow-raised)] transition-shadow ${tone}`}
            >
              <span className="text-[13px] font-semibold text-muted block">{label}</span>
              <span className="font-display text-2xl sm:text-[28px] font-extrabold tabular-nums leading-tight">{n}</span>
              <span className="text-xs text-muted block">{L('item', 'items', 'आइटम')}</span>
            </button>
          ))}
        </div>
      )}

      {hasStock && pendingLow > 0 && activeTab !== 'reorder' && (
        <div className="p-3 rounded-2xl bg-brand-900 text-white flex items-center justify-between gap-3 text-xs">
          <span className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-wa shrink-0" />
            <span>{L(`${pendingLow} item kam/khatam hain aur abhi order list mein nahi.`, `${pendingLow} ${pendingLow === 1 ? 'item is' : 'items are'} low/out and not in the order list yet.`, `${pendingLow} आइटम कम/ख़त्म हैं और अभी ऑर्डर लिस्ट में नहीं।`)}</span>
          </span>
          <button
            onClick={() => {
              onPopulateReorderFromLowStock(sizes());
              setActiveTab('reorder');
            }}
            className="px-3 py-1.5 rounded-xl bg-wa text-brand-900 font-black shrink-0"
          >
            {L('Order list banao', 'Build order list', 'ऑर्डर लिस्ट बनाओ')}
          </button>
        </div>
      )}

      {tabs.length > 1 && <Segmented value={activeTab} onChange={setActiveTab} className="w-full sm:w-auto" options={tabs} />}

      {/* STOCK HEALTH */}
      {activeTab === 'health' && hasStock && (
        <StockHealth
          profile={profile}
          catalog={catalog}
          bills={sales}
          showExpiry={ui.expiry}
          inList={inList}
          L={L}
          onOrder={(p, qty) => onAddToReorder(orderLine(p, qty))}
          onSmartReorder={(map, ids) => {
            for (const id of ids) {
              const p = catalog.find((c) => c.id === id);
              if (p) onAddToReorder(orderLine(p, map.get(id) || p.low_stock_threshold));
            }
            setActiveTab('reorder');
          }}
          onStockIn={(ids) => setStockInFor(ids ?? [])}
          onEdit={setEditingProduct}
        />
      )}

      {/* SHELF PHOTO */}
      {activeTab === 'scan' && (
        <div className="space-y-5">
          {latestChanges.some((c) => c.trend === 'worse' || c.trend === 'better') && (
            <div className="ds-card p-3.5 text-xs">
              <p className="font-extrabold text-brand-900 mb-1.5">{L('Pichli photo se badlav', 'Changes since last photo', 'पिछली फ़ोटो से बदलाव')}</p>
              <ul className="space-y-1">
                {latestChanges
                  .filter((c) => c.trend === 'worse' || c.trend === 'better')
                  .map((c) => (
                    <li key={c.name} className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{c.name}</span>
                      <span className={`font-bold ${c.trend === 'worse' ? 'text-rose-600' : 'text-emerald-700'}`}>
                        {c.previous ? STATUS_LABEL[c.previous] : '?'} → {STATUS_LABEL[c.current]}
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          )}
          <div className="bg-white p-3 rounded-2xl border border-line flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
            <label className="font-bold text-ink shrink-0">{L('Kaunsa rack / section?', 'Which rack / section?', 'कौन सा रैक / सेक्शन?')}</label>
            <input
              list="shelf-sections"
              value={section}
              onChange={(e) => setSection(e.target.value)}
              placeholder={L('jaise: Masala rack, Counter ke peeche', 'e.g. Front rack, behind the counter', 'जैसे: मसाला रैक, काउंटर के पीछे')}
              className="flex-1 p-2 rounded-lg border border-line-strong"
            />
            <datalist id="shelf-sections">
              {sections.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
            <span className="text-[10px] text-muted">{L('Isi rack ki pichli photo se tulna hogi.', 'Compared with the last photo of this rack.', 'इसी रैक की पिछली फ़ोटो से तुलना होगी।')}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button onClick={() => cameraInputRef.current?.click()} className="py-3.5 px-4 rounded-2xl bg-gradient-to-r from-brand-900 to-brand text-white font-extrabold text-sm flex items-center justify-center gap-2.5 shadow-md active:scale-98 transition-all">
              <Camera className="w-5 h-5 text-wa" />
              <span>{photos.length ? L('Aur photo lein', 'Take another photo', 'और फ़ोटो लें') : L('Camera se photo lein', 'Take photo with camera', 'कैमरा से फ़ोटो लें')}</span>
            </button>
            <input type="file" ref={cameraInputRef} accept="image/*" capture="environment" className="hidden" onChange={(e) => addPhotos(e.target.files).finally(() => (e.target.value = ''))} />
            <button onClick={() => fileInputRef.current?.click()} className="py-3.5 px-4 rounded-2xl bg-white hover:bg-brand-50 text-brand-900 font-bold text-sm flex items-center justify-center gap-2.5 border border-line-strong shadow-xs active:scale-98 transition-all">
              <Upload className="w-5 h-5 text-brand" />
              <span>{L('Photos chunein (ek se zyada)', 'Choose photos (many)', 'फ़ोटो चुनें (एक से ज़्यादा)')}</span>
            </button>
            <input type="file" ref={fileInputRef} accept="image/*" multiple className="hidden" onChange={(e) => addPhotos(e.target.files).finally(() => (e.target.value = ''))} />
          </div>

          {photos.length > 0 && (
            <div className="bg-white p-3 rounded-2xl border border-line space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-ink">
                  {L(`${photos.length} photo`, `${photos.length} photos`, `${photos.length} फ़ोटो`)} • {L('alag-alag rack bhi chalenge', 'different racks are fine', 'अलग-अलग रैक भी चलेंगे')}
                </p>
                <button onClick={() => { setPhotos([]); setViewPhotoId(null); }} className="text-[11px] font-bold text-rose-600">
                  {L('Sab hatao', 'Clear all', 'सब हटाएँ')}
                </button>
              </div>
              <div className="flex gap-2 overflow-x-auto no-scrollbar">
                {photos.map((ph, i) => (
                  <div key={ph.id} className={`relative shrink-0 w-20 h-20 rounded-xl overflow-hidden border-2 ${viewPhotoId === ph.id ? 'border-wa' : 'border-transparent'}`}>
                    <button onClick={() => { setViewPhotoId(ph.id); setCurrentScanImage(ph.preview); }} className="w-full h-full" aria-label={`${L('Photo', 'Photo', 'फ़ोटो')} ${i + 1}`}>
                      <img src={ph.thumbnail} alt="" className="w-full h-full object-cover" />
                    </button>
                    <span className={`absolute bottom-0 inset-x-0 text-[9px] font-black text-center py-0.5 ${ph.state === 'done' ? 'bg-emerald-600 text-white' : ph.state === 'error' ? 'bg-rose-600 text-white' : ph.state === 'checking' ? 'bg-amber-400 text-black' : 'bg-black/60 text-white'}`}>
                      {ph.state === 'done' ? `✓ ${ph.products.length}` : ph.state === 'error' ? L('Fail', 'Failed', 'फ़ेल') : ph.state === 'checking' ? '...' : `#${i + 1}`}
                    </span>
                    {!isScanning && (
                      <button onClick={() => removePhoto(ph.id)} className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center" aria-label={L('Hatao', 'Remove', 'हटाएँ')}>
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {photos.some((p) => p.state === 'waiting' || p.state === 'error') && (
                <button onClick={analysePhotos} disabled={isScanning} className="w-full py-3 rounded-xl bg-wa text-brand-900 font-black text-sm flex items-center justify-center gap-2 disabled:opacity-60">
                  <Sparkles className="w-4 h-4" />
                  {isScanning
                    ? L(`Check ho raha hai (${photos.filter((p) => p.state === 'done').length + 1}/${photos.length})...`, `Checking (${photos.filter((p) => p.state === 'done').length + 1}/${photos.length})...`, `जाँच हो रही है (${photos.filter((p) => p.state === 'done').length + 1}/${photos.length})...`)
                    : L(`AI se check karein (${photos.filter((p) => p.state !== 'done').length} photo)`, `Check with AI (${photos.filter((p) => p.state !== 'done').length} photos)`, `AI से जाँचें (${photos.filter((p) => p.state !== 'done').length} फ़ोटो)`)}
                </button>
              )}
            </div>
          )}

          <div className="p-3 bg-brand-50/70 border border-line rounded-xl text-xs text-ink flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-brand shrink-0" />
            <p>{L('Behtar result ke liye: seedha angle, achhi roshni, ek baar mein ek shelf.', 'For best results: keep the camera straight, use good light, one shelf at a time.', 'बेहतर नतीजे के लिए: सीधा एंगल, अच्छी रोशनी, एक बार में एक शेल्फ़।')}</p>
          </div>

          {scanError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <p>{scanError}</p>
            </div>
          )}
          {qualityWarning && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <p>{L('Photo saaf nahi', 'Photo not clear', 'फ़ोटो साफ़ नहीं')}: {qualityWarning}. {L('Behtar result ke liye dobara kheenchein.', 'Retake for better results.', 'बेहतर नतीजे के लिए दोबारा खींचें।')}</p>
            </div>
          )}

          {(viewPhoto?.preview ?? currentScanImage) && (
            <div className="ds-card p-4">
              <div className="relative rounded-2xl overflow-hidden bg-black max-h-[380px] flex items-center justify-center">
                <img src={viewPhoto?.preview ?? currentScanImage ?? ''} alt={L('Shelf photo', 'Shelf photo', 'शेल्फ़ फ़ोटो')} className="w-full h-auto object-contain max-h-[380px]" />
                {isScanning && (
                  <div className="absolute inset-0 bg-brand-900/40 backdrop-blur-xs flex flex-col items-center justify-center text-white">
                    <div className="w-12 h-12 rounded-full border-4 border-wa border-t-transparent animate-spin mb-3" />
                    <p className="text-sm font-bold">{L('AI shelf dekh raha hai...', 'AI is checking the shelf...', 'AI शेल्फ़ देख रहा है...')}</p>
                    <p className="text-xs text-white/80">{L('Khali jagah aur kam stock dhoondh raha hai', 'Detecting shelf gaps & low stock', 'खाली जगह और कम स्टॉक ढूँढ रहा है')}</p>
                  </div>
                )}
                {!isScanning &&
                  (viewPhoto ? viewPhoto.products : currentScanResults).map((item, idx) => {
                    if (!item.box_2d) return null;
                    const [ymin, xmin, ymax, xmax] = item.box_2d;
                    const tone = item.status === 'out' ? 'border-rose-500 bg-rose-500/20' : item.status === 'low' ? 'border-amber-400 bg-amber-400/20' : 'border-emerald-400 bg-emerald-400/10';
                    return (
                      <div key={idx} className={`absolute border-2 pointer-events-none rounded-lg flex items-start p-1 ${tone}`} style={{ top: `${ymin / 10}%`, left: `${xmin / 10}%`, height: `${(ymax - ymin) / 10}%`, width: `${(xmax - xmin) / 10}%` }}>
                        <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-black/80 text-white shadow-xs">
                          {item.name.split(' ')[0]} ({STATUS_LABEL[item.status]})
                        </span>
                      </div>
                    );
                  })}
              </div>
              {scanNotes && (
                <div className="mt-3.5 p-3 rounded-2xl bg-canvas border border-line text-xs">
                  <span className="font-bold text-brand-900 block mb-0.5">{L('AI ki jaanch', 'AI inspection summary', 'AI की जाँच')}:</span>
                  <p className="text-ink font-devanagari">{scanNotes}</p>
                </div>
              )}
            </div>
          )}

          <div className="space-y-4">
            {grouped.out.length + grouped.low.length > 0 && (
              <button
                onClick={() => {
                  [...grouped.out, ...grouped.low].forEach((it) => handleAddDetectedToReorder(it));
                  setActiveTab('reorder');
                }}
                className="w-full py-2.5 rounded-xl bg-brand-900 text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> {L(`Sab khatam/kam (${grouped.out.length + grouped.low.length}) order list mein daalein`, `Add all out/low (${grouped.out.length + grouped.low.length}) to the order list`, `सब ख़त्म/कम (${grouped.out.length + grouped.low.length}) ऑर्डर लिस्ट में डालें`)}
              </button>
            )}
            {grouped.out.length > 0 && <DetectedGroup items={grouped.out} title={L('Khatam', 'Out of stock', 'ख़त्म')} tone="out" />}
            {grouped.low.length > 0 && <DetectedGroup items={grouped.low} title={L('Kam stock', 'Low stock', 'कम स्टॉक')} tone="low" />}

            {newProducts.length > 0 && (
              <div className="bg-sky-50/70 p-4 rounded-2xl border border-sky-200">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h4 className="text-xs font-black text-sky-900 uppercase tracking-wider">
                    {L(`Naye saman mile (${newProducts.length}) — catalog mein nahi`, `New products found (${newProducts.length}) — not in catalog`, `नए सामान मिले (${newProducts.length}) — कैटलॉग में नहीं`)}
                  </h4>
                  <button onClick={() => newProducts.forEach(addToCatalog)} className="px-3 py-1.5 rounded-xl bg-sky-700 text-white text-[11px] font-black shrink-0">
                    {L('Sab jodein', 'Add all', 'सब जोड़ें')}
                  </button>
                </div>
                <ul className="divide-y divide-sky-100 bg-white rounded-xl border border-sky-100">
                  {newProducts.map((d) => (
                    <li key={d.name} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="min-w-0">
                        <b className="text-ink">{d.name}</b>
                        <span className={`ml-2 text-[10px] font-black ${d.status === 'out' ? 'text-rose-600' : d.status === 'low' ? 'text-amber-700' : 'text-emerald-700'}`}>{STATUS_LABEL[d.status]}</span>
                      </span>
                      <button onClick={() => addToCatalog(d)} className="px-2.5 py-1 rounded-lg border border-sky-200 text-sky-800 font-bold shrink-0">
                        + {L('Catalog', 'Catalog', 'कैटलॉग')}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {grouped.ok.length > 0 && (
              <div className="bg-emerald-50/50 p-4 rounded-2xl border border-line">
                <div className="flex items-center gap-2 mb-3">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <h4 className="text-xs font-black text-emerald-950 uppercase tracking-wider">
                    {L('Stock theek', 'In stock', 'स्टॉक ठीक')} ({grouped.ok.length})
                  </h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {grouped.ok.map((item, idx) => (
                    <div key={idx} className="p-2.5 rounded-xl bg-white border border-line text-xs flex justify-between items-center">
                      <span className="font-bold text-ink truncate">{item.name}</span>
                      <span className="text-[10px] text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded">{L('Bhara hua', 'Full', 'भरा हुआ')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {scans.length > 0 && (
            <div className="ds-card p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-brand-900 flex items-center gap-1.5">
                <History className="w-4 h-4" /> {L(`Pichli photos (${scans.length})`, `Past scans (${scans.length})`, `पिछली फ़ोटो (${scans.length})`)}
              </h3>
              {scans.map((scan) => (
                <div key={scan.id} className="p-3 rounded-2xl bg-surface-2/60 border border-line flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <img src={scan.image_ref} alt="" className="w-14 h-14 rounded-xl object-cover shrink-0 border border-line" />
                    <div className="min-w-0">
                      <span className="text-xs font-extrabold text-ink block">
                        {scan.section ? `${scan.section} • ` : ''}
                        {new Date(scan.created_at).toLocaleString(localeOf(language), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                      </span>
                      <span className="text-[11px] text-muted">
                        {L(
                          `${scan.detected_items.length} item dekhe • ${scan.detected_items.filter((d) => d.status === 'out' || d.status === 'low').length} khatam/kam`,
                          `${scan.detected_items.length} ${(scan.detected_items.length) === 1 ? 'item' : 'items'} checked • ${scan.detected_items.filter((d) => d.status === 'out' || d.status === 'low').length} out/low`,
                          `${scan.detected_items.length} आइटम देखे • ${scan.detected_items.filter((d) => d.status === 'out' || d.status === 'low').length} ख़त्म/कम`,
                        )}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setCurrentScanImage(scan.image_ref);
                      setCurrentScanResults(scan.detected_items);
                      setCurrentScanId(scan.id);
                      setScanNotes(scan.overall_notes);
                      setPhotos([]);
                      setViewPhotoId(null);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="text-xs font-bold text-brand hover:underline shrink-0"
                  >
                    {L('Dekhein', 'View', 'देखें')}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ORDER LIST */}
      {activeTab === 'reorder' && (
        <div className="ds-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-brand-900">{L('Order list', 'Order list', 'ऑर्डर लिस्ट')}</h3>
              <p className="text-xs text-muted">
                {L('Supplier ke hisaab se: WhatsApp par bhejo → maal aane par "Maal aa gaya" dabao (ginti apne aap badhegi)', 'Grouped by supplier: send on WhatsApp → tap "Goods arrived" when it comes (counts go up automatically)', 'सप्लायर के हिसाब से: व्हाट्सऐप पर भेजो → माल आने पर "माल आ गया" दबाओ (गिनती अपने आप बढ़ेगी)')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => onPopulateReorderFromLowStock(sizes())} className="px-3 py-1.5 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-900 text-xs font-bold">
                + {L('Sab kam/khatam jodo', 'Add all low/out items', 'सब कम/ख़त्म जोड़ो')}
              </button>
              {reorderList.length > 0 && (
                <button onClick={handleDownloadCsv} className="p-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700" title={L('CSV download', 'Download CSV', 'CSV डाउनलोड')} aria-label={L('CSV download', 'Download CSV', 'CSV डाउनलोड')}>
                  <Download className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {reorderList.length > 0 ? (
            <div className="space-y-4">
              {Array.from(new Set(reorderList.map((i) => i.supplier_name))).map((supplier) => {
                const supplierItems = reorderList.filter((i) => i.supplier_name === supplier);
                const supplierPhone = supplierItems[0]?.supplier_phone || '';
                const known = supplierItems.filter((i) => costOf(i.product_id));
                const total = known.reduce((s, i) => s + (costOf(i.product_id) ?? 0) * i.quantity, 0);
                const ordered = supplierItems.some((i) => i.status === 'ordered');
                return (
                  <div key={supplier} className="p-4 rounded-2xl bg-canvas border border-line space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-extrabold text-brand-900">{supplier}</h4>
                        {supplierPhone ? (
                          <p className="text-[11px] text-muted">{L('Mobile', 'Mobile', 'मोबाइल')}: +91 {supplierPhone}</p>
                        ) : (
                          <div className="flex items-center gap-1 mt-1">
                            <input
                              type="tel"
                              inputMode="numeric"
                              value={phoneDraft[supplier] ?? ''}
                              onChange={(e) => setPhoneDraft((d) => ({ ...d, [supplier]: e.target.value }))}
                              placeholder={L('Supplier ka WhatsApp no.', 'Supplier WhatsApp no.', 'सप्लायर का व्हाट्सऐप नंबर')}
                              aria-label={L(`${supplier} ka number`, `${supplier} number`, `${supplier} का नंबर`)}
                              className="w-40 px-2 py-1 rounded-lg border border-line-strong text-[11px]"
                            />
                            <button
                              onClick={() => {
                                const d = (phoneDraft[supplier] ?? '').replace(/\D/g, '').slice(-10);
                                if (!/^[6-9]\d{9}$/.test(d)) return flash(L('10 ank ka mobile number daaliye', 'Enter a 10-digit mobile number', '10 अंक का मोबाइल नंबर डालिए'));
                                onSetSupplierPhone(supplier, d);
                              }}
                              className="px-2 py-1 rounded-lg bg-brand-900 text-white text-[11px] font-bold"
                            >
                              {L('Save', 'Save', 'सेव')}
                            </button>
                          </div>
                        )}
                        {known.length > 0 && (
                          <p className="text-[11px] font-bold text-brand-900 mt-0.5">
                            {L('Andaazan kharcha', 'Estimated cost', 'अंदाज़न ख़र्च')}: {formatPaise(total)}
                            {known.length < supplierItems.length ? L(` (${known.length}/${supplierItems.length} item ka rate pata)`, ` (rate known for ${known.length}/${supplierItems.length})`, ` (${known.length}/${supplierItems.length} आइटम का रेट पता)`) : ''}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-col sm:items-end gap-1.5">
                        {ordered && (
                          <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full self-start sm:self-end">
                            {L('Order bheja', 'Order sent', 'ऑर्डर भेजा')} • {dateFmt(supplierItems.find((i) => i.ordered_at)?.ordered_at ?? Date.now())}
                          </span>
                        )}
                        <div className="flex gap-1.5">
                          <button
                            onClick={() => {
                              handleSendWhatsAppOrder(supplierPhone, supplier, supplierItems);
                              onMarkSupplierOrdered(supplier);
                            }}
                            disabled={!supplierPhone}
                            title={supplierPhone ? '' : L('Supplier ka number daaliye', 'Add the supplier number', 'सप्लायर का नंबर डालिए')}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-wa hover:bg-wa-dark text-brand-900 font-bold text-xs shadow-xs disabled:opacity-40"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span>{ordered ? L('Phir bhejo', 'Send again', 'फिर भेजो') : L('WhatsApp order', 'WhatsApp order', 'व्हाट्सऐप ऑर्डर')}</span>
                          </button>
                          <button
                            onClick={() => {
                              const v = prompt(
                                L(
                                  `${supplier} ka maal aa gaya? Ginti wale items mein maal jud jayega.\n\nSupplier ka bill kitne ka hai (₹)? Yeh "paisa dena" mein likha jayega. Khaali chhodein to sirf stock badhega.`,
                                  `Goods from ${supplier} arrived? Counted items go up by the ordered quantity.\n\nSupplier's bill amount (₹)? It is added to "to pay". Leave empty to only add stock.`,
                                  `${supplier} का माल आ गया? गिनती वाले आइटम में माल जुड़ जाएगा।\n\nसप्लायर का बिल कितने का है (₹)? यह "पैसा देना" में लिखा जाएगा। ख़ाली छोड़ें तो सिर्फ़ स्टॉक बढ़ेगा।`,
                                ),
                                total ? String(Math.round(total / 100)) : '',
                              );
                              if (v === null) return;
                              const amt = parseRupeeInput(v);
                              onMarkSupplierReceived(supplier, amt && amt > 0 ? amt : undefined);
                            }}
                            className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-emerald-300 text-brand-900 font-bold text-xs"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> {L('Maal aa gaya', 'Goods arrived', 'माल आ गया')}
                          </button>
                        </div>
                      </div>
                    </div>
                    <div className="space-y-2">
                      {supplierItems.map((item) => {
                        const ins = insightOf.get(item.product_id);
                        return (
                          <div key={item.product_id} className="p-2.5 rounded-xl bg-white border border-line flex items-center justify-between gap-2 text-xs">
                            <span className="min-w-0">
                              <span className="font-bold text-ink truncate block">{item.product_name}</span>
                              {ins && ins.perDay > 0 && (
                                <span className="text-[10px] text-muted">
                                  {L(`roz ~${ins.perDay < 1 ? ins.perDay.toFixed(1) : Math.round(ins.perDay)} bikta`, `sells ~${ins.perDay < 1 ? ins.perDay.toFixed(1) : Math.round(ins.perDay)}/day`, `रोज़ ~${ins.perDay < 1 ? ins.perDay.toFixed(1) : Math.round(ins.perDay)} बिकता`)}
                                  {isCounted(ins.product) ? L(` • ${ins.product.qty} bacha`, ` • ${ins.product.qty} left`, ` • ${ins.product.qty} बचा`) : ''}
                                </span>
                              )}
                            </span>
                            <div className="flex items-center gap-3 shrink-0">
                              <div className="flex items-center border border-line-strong rounded-lg overflow-hidden bg-gray-50">
                                <button onClick={() => onUpdateReorderQty(item.product_id, item.quantity - 1)} className="p-1 hover:bg-brand-50 text-gray-700" aria-label={L('Kam karein', 'Decrease', 'कम करें')}>
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="px-2.5 text-xs font-bold text-brand-900">
                                  {item.quantity} {item.unit}
                                </span>
                                <button onClick={() => onUpdateReorderQty(item.product_id, item.quantity + 1)} className="p-1 hover:bg-brand-50 text-gray-700" aria-label={L('Badhayein', 'Increase', 'बढ़ाएँ')}>
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                              <button onClick={() => onRemoveFromReorder(item.product_id)} className="text-gray-400 hover:text-rose-600 p-1" aria-label={L('Hatao', 'Remove', 'हटाएँ')}>
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              <div className="flex justify-end pt-2">
                <button onClick={onClearReorder} className="text-xs text-rose-600 font-bold hover:underline">
                  {L('Saari list saaf karein', 'Clear the whole list', 'पूरी लिस्ट साफ़ करें')}
                </button>
              </div>
            </div>
          ) : (
            <div className="p-8 text-center bg-gray-50 rounded-2xl border border-gray-100 space-y-2">
              <Package className="w-8 h-8 text-gray-400 mx-auto" />
              <p className="text-sm font-bold text-ink">{L('Order list khali hai', 'Order list is empty', 'ऑर्डर लिस्ट खाली है')}</p>
              <p className="text-xs text-muted">{L('"Stock ka haal" se smart order banayein ya catalog se item jodein.', 'Build a smart order from "Stock health" or add items from the catalog.', '"स्टॉक का हाल" से स्मार्ट ऑर्डर बनाएँ या कैटलॉग से आइटम जोड़ें।')}</p>
            </div>
          )}

          {dues.some((d) => d.due_paise > 0) && (
            <div className="pt-3 border-t border-line space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-ink uppercase tracking-wider">{L('Supplier ko paisa dena', 'To pay suppliers', 'सप्लायर को पैसा देना')}</h4>
                <span className="text-sm font-black text-rose-600">{formatPaise(dues.reduce((s, d) => s + d.due_paise, 0))}</span>
              </div>
              {dues
                .filter((d) => d.due_paise > 0)
                .map((d) => (
                  <div key={d.supplier} className="p-3 rounded-xl bg-rose-50/60 border border-rose-100 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-ink truncate">{d.supplier}</p>
                      <p className="text-[10px] text-muted">
                        {L('Kul bill', 'Billed', 'कुल बिल')} {formatPaise(d.billed_paise)}
                        {d.oldest ? ` • ${L('sabse purana', 'oldest', 'सबसे पुराना')} ${dateFmt(d.oldest)}` : ''}
                      </p>
                    </div>
                    <span className="font-black text-rose-600 tabular-nums">{formatPaise(d.due_paise)}</span>
                    {onPaySupplier && (
                      <button
                        onClick={() => {
                          const v = prompt(L(`${d.supplier} ko kitna diya (₹)?`, `How much did you pay ${d.supplier} (₹)?`, `${d.supplier} को कितना दिया (₹)?`), String(Math.round(d.due_paise / 100)));
                          const amt = v === null ? null : parseRupeeInput(v);
                          if (amt && amt > 0) onPaySupplier(d.supplier, Math.min(amt, d.due_paise));
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-brand-900 text-white text-[11px] font-black whitespace-nowrap"
                      >
                        {L('Paisa diya', 'Paid', 'पैसा दिया')}
                      </button>
                    )}
                  </div>
                ))}
            </div>
          )}

          {orders.length > 0 && (
            <div className="pt-3 border-t border-line">
              <h4 className="text-xs font-bold text-ink uppercase tracking-wider mb-2">{L(`Pichle orders (${orders.length})`, `Past orders (${orders.length})`, `पिछले ऑर्डर (${orders.length})`)}</h4>
              <div className="space-y-2">
                {orders.slice(0, 15).map((o) => (
                  <div key={o.id} className="p-3 rounded-xl bg-gray-50 border border-gray-100 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-ink">{o.supplier_name}</p>
                      <p className="text-[10px] text-gray-500 truncate">
                        {L(`${o.items.length} item`, `${o.items.length} ${(o.items.length) === 1 ? 'item' : 'items'}`, `${o.items.length} आइटम`)} • {o.items.slice(0, 3).map((i) => i.product_name.split(' (')[0]).join(', ')}
                      </p>
                      <p className="text-[10px] text-gray-500">
                        {L('Bheja', 'Sent', 'भेजा')} {dateFmt(o.ordered_at)}
                        {o.received_at ? ` • ${L('Aaya', 'Received', 'आया')} ${dateFmt(o.received_at)}` : ''}
                        {o.amount_paise ? ` • ${L('Bill', 'Bill', 'बिल')} ${formatPaise(o.amount_paise)}${(o.paid_paise ?? 0) >= o.amount_paise ? ` ✓ ${L('chukta', 'paid', 'चुकता')}` : ` • ${L('baaki', 'due', 'बाकी')} ${formatPaise(o.amount_paise - (o.paid_paise ?? 0))}`}` : ''}
                      </p>
                    </div>
                    <button onClick={() => onRepeatOrder(o.id)} className="px-3 py-1.5 rounded-lg bg-white border border-line-strong font-bold text-brand shrink-0">
                      {L('Dobara order', 'Repeat order', 'दोबारा ऑर्डर')}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* CATALOG */}
      {activeTab === 'catalog' && (
        <div className="ds-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-brand-900">
                {hasStock ? L(`Catalog (${catalog.length})`, `Catalog (${catalog.length})`, `कैटलॉग (${catalog.length})`) : L(`Services / items (${catalog.length})`, `Services / items (${catalog.length})`, `सर्विस / आइटम (${catalog.length})`)}
              </h3>
              <p className="text-xs text-muted">
                {hasStock
                  ? L(`Kitne bache hain, number likhein ya − / + dabayein. Har bill aur khata entry se stock apne aap kam hoga, aur ${DEFAULT_MIN_QTY} ya kam bachne par alert aayega.`, `Type how many are left or tap − / +. Every bill and khata entry takes stock down, and you get an alert at ${DEFAULT_MIN_QTY} or fewer.`, `कितने बचे हैं, नंबर लिखें या − / + दबाएँ। हर बिल और खाता एंट्री से स्टॉक अपने आप कम होगा, और ${DEFAULT_MIN_QTY} या कम बचने पर अलर्ट आएगा।`)
                  : L('Inke rate bill mein apne aap aate hain.', 'Their prices fill in automatically on bills.', 'इनके रेट बिल में अपने आप आते हैं।')}
              </p>
            </div>
            <button onClick={() => setNewItem({})} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-900 text-white font-bold text-xs shrink-0">
              <Plus className="w-4 h-4" />
              <span>{L(`Naya ${itemWord.toLowerCase()}`, `New ${itemWord.toLowerCase()}`, `नया ${itemWord}`)}</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={catQuery}
              onChange={(e) => setCatQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                const p = findByBarcode(catalog, catQuery);
                if (p) setEditingProduct(p);
              }}
              placeholder={L('Naam, category, supplier ya barcode', 'Name, category, supplier or barcode', 'नाम, कैटेगरी, सप्लायर या बारकोड')}
              className="flex-1 px-3 py-2 rounded-xl border border-line-strong text-xs"
            />
            {hasStock && (
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar text-[11px] font-bold">
                {(
                  [
                    ['all', `${L('Sab', 'All', 'सभी')} (${catalog.length})`],
                    ['out', `${L('Khatam', 'Out', 'ख़त्म')} (${counts.out})`],
                    ['low', `${L('Kam', 'Low', 'कम')} (${counts.low})`],
                    ['ok', `OK (${counts.ok})`],
                    ['unknown', `${L('Check nahi', 'Not checked', 'जाँचा नहीं')} (${counts.unknown})`],
                  ] as const
                ).map(([k, label]) => (
                  <button key={k} onClick={() => setCatFilter(k)} className={`px-3 py-1.5 rounded-xl whitespace-nowrap ${catFilter === k ? 'bg-brand-900 text-white' : 'bg-gray-100 text-gray-700'}`}>
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {shownCatalog.length === 0 && <p className="text-xs text-gray-400 italic text-center py-6">{L('Is filter mein koi item nahi.', 'No items in this filter.', 'इस फ़िल्टर में कोई आइटम नहीं।')}</p>}

          {shownCatalog.length > 0 && (
            <ul className="rounded-2xl border border-line divide-y divide-line overflow-hidden">
              {shownCatalog.map((prod) => {
                const m = marginPct(prod);
                const rate = prod.price_paise ?? prod.mrp_paise;
                const ins = insightOf.get(prod.id);
                const counted = isCounted(prod);
                return (
                  <li key={prod.id} className="grid grid-cols-1 md:grid-cols-[minmax(0,2fr)_auto_minmax(0,1.3fr)_auto] gap-x-4 gap-y-2 items-center px-4 py-3 hover:bg-surface-2">
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-ink truncate flex items-center gap-1.5">
                        {prod.name}
                        {prod.barcode && <ScanBarcode className="w-3.5 h-3.5 text-muted shrink-0" aria-label={L('Barcode hai', 'Has barcode', 'बारकोड है')} />}
                      </p>
                      <p className="text-[11px] text-muted truncate">
                        {prod.category}
                        {hasStock &&
                          (ins && ins.movement !== 'nodata'
                            ? ` • ${ins.sold30 ? L(`30 din mein ${ins.sold30} bika`, `${ins.sold30} sold in 30 days`, `30 दिन में ${ins.sold30} बिका`) : L('30 din se nahi bika', 'no sales in 30 days', '30 दिन से नहीं बिका')}`
                            : prod.status_updated_at
                              ? ` • ${L('check', 'checked', 'जाँचा')} ${dateFmt(prod.status_updated_at)}`
                              : ` • ${L('abhi check nahi hua', 'not checked yet', 'अभी जाँचा नहीं')}`)}
                      </p>
                    </div>
                    {hasStock ? (
                      <div className="flex items-center gap-2 flex-wrap">
                        <QtyStepper qty={counted ? prod.qty : undefined} unit={prod.unit} status={prod.stock_status} name={prod.name} onChange={(q) => onUpdateProduct(prod.id, { qty: q })} />
                        {counted ? (
                          <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${prod.stock_status === 'out' ? 'bg-rose-600 text-white' : prod.stock_status === 'low' ? 'bg-amber-100 text-amber-900' : 'bg-emerald-50 text-emerald-800'}`}>
                            {prod.stock_status === 'out' ? L('Khatam', 'Out', 'ख़त्म') : prod.stock_status === 'low' ? L('Kam', 'Low', 'कम') : L('Theek', 'OK', 'ठीक')}
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold text-muted">{L('Ginti likhein', 'Type count', 'गिनती लिखें')}</span>
                        )}
                        {ins?.daysLeft !== null && ins?.daysLeft !== undefined && (
                          <span className={`text-[10px] font-bold ${ins.daysLeft <= 3 ? 'text-rose-600' : ins.daysLeft <= 7 ? 'text-amber-700' : 'text-muted'}`}>
                            ~{L(`${ins.daysLeft} din`, `${ins.daysLeft}d`, `${ins.daysLeft} दिन`)}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span />
                    )}
                    <div className="text-[11px] text-gray-600 min-w-0">
                      <p className="truncate">
                        {rate ? `${L('Rate', 'Rate', 'रेट')} ${formatPaise(rate)}` : L('Rate nahi', 'No rate', 'रेट नहीं')}
                        {prod.mrp_paise && prod.price_paise && prod.price_paise !== prod.mrp_paise ? ` • MRP ${formatPaise(prod.mrp_paise)}` : ''}
                        {m !== null && <b className={m < 5 ? 'text-rose-600' : 'text-emerald-700'}> • {L('Munafa', 'Margin', 'मुनाफ़ा')} {m}%</b>}
                      </p>
                      {hasStock && (
                        <p className="truncate text-gray-400">
                          {prod.supplier_name || L('Supplier nahi', 'No supplier', 'सप्लायर नहीं')}
                          {counted ? ` • ${L('Alert', 'Alert at', 'अलर्ट')} ≤${prod.min_qty ?? DEFAULT_MIN_QTY}` : ` • ${L('Order', 'Order', 'ऑर्डर')} ${prod.low_stock_threshold} ${prod.unit}`}
                          {prod.expiry_date &&
                            (() => {
                              const t = expiryTime(prod.expiry_date);
                              if (t === null) return null;
                              const days = Math.floor((t - Date.now()) / 86_400_000);
                              return (
                                <b className={days < 0 ? 'text-red-600' : days <= 60 ? 'text-amber-700' : 'text-gray-500'}>
                                  {' • '}
                                  {days < 0 ? L('Expire ho gaya', 'Expired', 'एक्सपायर') : `${L('Exp', 'Exp', 'एक्स.')} ${prod.expiry_date}`}
                                </b>
                              );
                            })()}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 md:justify-end">
                      {hasStock && (
                        <>
                          <button onClick={() => setStockInFor([prod.id])} className="p-1.5 rounded-lg border border-line-strong text-brand" title={L('Maal aaya', 'Goods received', 'माल आया')} aria-label={L(`${prod.name} — maal aaya`, `${prod.name} — goods received`, `${prod.name} — माल आया`)}>
                            <PackagePlus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onAddToReorder(orderLine(prod, ins?.suggest || prod.low_stock_threshold))}
                            disabled={inList.has(prod.id)}
                            className="px-3 py-1.5 rounded-lg bg-brand-50 text-brand-900 text-[11px] font-black disabled:bg-gray-100 disabled:text-gray-400"
                          >
                            {inList.has(prod.id) ? `✓ ${L('List mein', 'In list', 'लिस्ट में')}` : `+ ${L('Order', 'Order', 'ऑर्डर')}`}
                          </button>
                        </>
                      )}
                      <button onClick={() => setEditingProduct(prod)} className="px-3 py-1.5 rounded-lg border border-line-strong text-[11px] font-bold text-brand flex items-center gap-1">
                        <Edit2 className="w-3 h-3" /> {L('Badlo', 'Edit', 'बदलें')}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {(editingProduct || newItem) && (
        <ProductEditModal
          product={editingProduct ?? undefined}
          initial={newItem ?? undefined}
          itemWord={itemWord}
          showExpiry={ui.expiry}
          showCount={hasStock}
          onScanBarcode={askBarcode}
          onClose={() => {
            setEditingProduct(null);
            setNewItem(null);
          }}
          onSave={(patch) => {
            if (editingProduct) onUpdateProduct(editingProduct.id, patch);
            else {
              const p = onAddProduct({ aliases: [], category: 'General', low_stock_threshold: 10, unit: 'pc', supplier_name: '', supplier_phone: '', stock_status: 'unknown', name: '', ...patch } as Omit<Product, 'id' | 'shop_id'>);
              // A new counted item gets its status from the count.
              if (patch.qty !== undefined) onUpdateProduct(p.id, { qty: patch.qty });
            }
            setEditingProduct(null);
            setNewItem(null);
          }}
        />
      )}

      {stockInFor && (
        <StockInModal
          catalog={catalog}
          startWith={stockInFor}
          showExpiry={ui.expiry}
          onScan={askBarcode}
          onClose={() => setStockInFor(null)}
          onSave={(lines) => {
            lines.forEach((l) => onStockIn(l.id, l));
            setStockInFor(null);
            flash(L(`${lines.length} item ka stock badh gaya`, `Stock updated for ${lines.length} ${(lines.length) === 1 ? 'item' : 'items'}`, `${lines.length} आइटम का स्टॉक बढ़ गया`));
          }}
        />
      )}

      {scanner && <BarcodeScanner title={scanner.title} onCode={scanner.done} onClose={() => setScanner(null)} />}

      {toast && (
        <div className="fixed bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 z-[70] px-4 py-2.5 rounded-xl bg-brand-900 text-white text-xs font-bold shadow-lg max-w-[90vw]" role="status">
          {toast}
        </div>
      )}
    </div>
  );
};
