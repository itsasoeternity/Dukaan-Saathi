import { useState, useEffect, useCallback, useMemo } from 'react';
import { Product, PurchaseOrder, ReorderItem, ShelfScan } from '../types';
import { initialPastScans, initialProducts } from '../utils/seedData';
import { KEYS, newId, safeGet, safeSet } from '../lib/storage';
import { compareScans, sanitizeDetections, ScanChange } from '../lib/shelf';
import { matchProduct } from '../lib/productMatch';
import { applyBillToStock, DEFAULT_MIN_QTY, isCounted, receiveStock, statusFromQty } from '../lib/stockIntel';
import type { BillItem } from '../types';

export function useStock(shopId: string) {
  const [rawCatalog, setCatalog] = useState<Product[]>(() => safeGet(KEYS.CATALOG, initialProducts));
  /** Counted items always show the status their count implies (also for data saved before counting existed). */
  const catalog = useMemo(
    () =>
      rawCatalog.map((p) => {
        if (!isCounted(p)) return p;
        const st = statusFromQty(p.qty, p.min_qty ?? DEFAULT_MIN_QTY);
        return st === p.stock_status ? p : { ...p, stock_status: st };
      }),
    [rawCatalog],
  );
  const [scans, setScans] = useState<ShelfScan[]>(() => safeGet(KEYS.SCANS, initialPastScans));
  const [reorderList, setReorderList] = useState<ReorderItem[]>(() => safeGet(KEYS.REORDER, []));
  const [orders, setOrders] = useState<PurchaseOrder[]>(() => safeGet(KEYS.ORDERS, []));

  useEffect(() => safeSet(KEYS.CATALOG, rawCatalog), [rawCatalog]);
  // Real time across tabs on this phone/computer: a sale in one tab updates the stock shown in the others.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEYS.CATALOG || !e.newValue) return;
      try {
        const next = JSON.parse(e.newValue) as Product[];
        if (Array.isArray(next)) setCatalog(next);
      } catch {
        // ignore a bad value
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  useEffect(() => safeSet(KEYS.SCANS, scans), [scans]);
  useEffect(() => safeSet(KEYS.REORDER, reorderList), [reorderList]);
  useEffect(() => safeSet(KEYS.ORDERS, orders), [orders]);

  const lowStockProducts = useMemo(() => catalog.filter((p) => p.stock_status === 'low'), [catalog]);
  const outOfStockProducts = useMemo(() => catalog.filter((p) => p.stock_status === 'out'), [catalog]);

  /** Status changes between the latest scan and the one before it. */
  const latestChanges: ScanChange[] = useMemo(
    () => {
      if (!scans[0]) return [];
      const prev = scans.slice(1).find((x) => (x.section ?? '') === (scans[0].section ?? '')) ?? null;
      return compareScans(scans[0].detected_items, prev?.detected_items ?? null);
    },
    [scans],
  );

  /** Compare a product's status in a scan with the scan just before it. */
  const compareWithPreviousScan = useCallback(
    (scanId: string, productName: string, sku: string | null) => {
      const idx = scans.findIndex((s) => s.id === scanId);
      if (idx < 0) return null;
      const current = scans[idx].detected_items.find((d) => (sku && d.matched_sku === sku) || d.name === productName);
      if (!current) return null;
      // Compare with the previous photo of the same rack/section (or simply the previous photo).
      const section = scans[idx].section;
      const prev = scans.slice(idx + 1).find((x) => (x.section ?? '') === (section ?? '')) ?? null;
      const change = compareScans([current], prev?.detected_items ?? null)[0];
      return change.trend === 'new' ? null : change;
    },
    [scans],
  );

  const addScan = useCallback(
    (scanData: Pick<ShelfScan, 'image_ref' | 'overall_notes' | 'quality_warning' | 'detected_items'> & { section?: string }) => {
      const items = sanitizeDetections(scanData.detected_items);
      const newScan: ShelfScan = {
        ...scanData,
        detected_items: items,
        id: newId('scan'),
        shop_id: shopId,
        created_at: new Date().toISOString(),
      };
      setScans((prev) => [newScan, ...prev].slice(0, 30));

      // Update each product's last-seen status. Statuses only, never counts.
      setCatalog((prev) =>
        prev.map((p) => {
          const detected = items.find((d) => d.matched_sku === p.id) ??
            items.find((d) => !d.matched_sku && matchProduct(d.name, [p]) !== null);
          if (!detected || detected.status === 'unknown' || isCounted(p)) return p;
          return { ...p, stock_status: detected.status, status_updated_at: newScan.created_at };
        }),
      );
      return newScan;
    },
    [shopId],
  );

  const updateProduct = useCallback((id: string, partial: Partial<Product>) => {
    setCatalog((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const next = { ...p, ...partial };
        // A counted item's status always follows its count.
        if (isCounted(next) && ('qty' in partial || 'min_qty' in partial)) {
          next.stock_status = statusFromQty(next.qty, next.min_qty ?? DEFAULT_MIN_QTY);
          next.status_updated_at = new Date().toISOString();
        }
        return next;
      }),
    );
  }, []);

  /** A bill was made (sign 1) or cancelled (sign -1): adjust counted items. */
  const applyBillStock = useCallback((items: Pick<BillItem, 'product_id' | 'name' | 'qty'>[], sign: 1 | -1) => {
    setCatalog((prev) => applyBillToStock(prev, items, sign));
  }, []);

  /** Goods came in for one item. */
  const stockIn = useCallback((id: string, input: { qty: number; cost_paise?: number; expiry_date?: string }) => {
    setCatalog((prev) => prev.map((p) => (p.id === id ? receiveStock(p, input) : p)));
  }, []);

  const addProduct = useCallback(
    (data: Omit<Product, 'id' | 'shop_id'>) => {
      const product: Product = { ...data, id: newId('prod'), shop_id: shopId };
      setCatalog((prev) => [product, ...prev]);
      return product;
    },
    [shopId],
  );

  const addToReorder = useCallback((item: ReorderItem) => {
    setReorderList((prev) => {
      const idx = prev.findIndex((i) => i.product_id === item.product_id);
      if (idx < 0) return [...prev, item];
      return prev.map((i, n) => (n === idx ? { ...i, quantity: i.quantity + item.quantity } : i));
    });
  }, []);

  const updateReorderQty = useCallback((productId: string, quantity: number) => {
    setReorderList((prev) =>
      quantity <= 0
        ? prev.filter((i) => i.product_id !== productId)
        : prev.map((i) => (i.product_id === productId ? { ...i, quantity } : i)),
    );
  }, []);

  const removeFromReorder = useCallback((productId: string) => {
    setReorderList((prev) => prev.filter((i) => i.product_id !== productId));
  }, []);

  const clearReorder = useCallback(() => setReorderList([]), []);

  /** Save a supplier's WhatsApp number on all their products and open order lines. */
  const setSupplierPhone = useCallback((supplier: string, phone: string) => {
    setCatalog((c) => c.map((p) => (p.supplier_name === supplier ? { ...p, supplier_phone: phone } : p)));
    setReorderList((r) => r.map((i) => (i.supplier_name === supplier ? { ...i, supplier_phone: phone } : i)));
  }, []);

  /** Supplier's order was sent on WhatsApp: mark those lines as ordered. */
  const markSupplierOrdered = useCallback((supplier: string) => {
    const at = new Date().toISOString();
    setReorderList((prev) => prev.map((i) => (i.supplier_name === supplier ? { ...i, status: 'ordered', ordered_at: i.ordered_at ?? at } : i)));
  }, []);

  /** Goods arrived: move the supplier's lines to order history and mark those products as in stock. */
  const markSupplierReceived = useCallback(
    (supplier: string, amountPaise?: number) => {
      const now = new Date().toISOString();
      const lines = reorderList.filter((i) => i.supplier_name === supplier);
      if (!lines.length) return;
      setOrders((o) =>
        [
          {
            id: newId('po'),
            supplier_name: supplier,
            supplier_phone: lines[0].supplier_phone,
            items: lines.map(({ product_id, product_name, quantity, unit }) => ({ product_id, product_name, quantity, unit })),
            ordered_at: lines.find((l) => l.ordered_at)?.ordered_at ?? now,
            received_at: now,
            ...(amountPaise && amountPaise > 0 ? { amount_paise: Math.round(amountPaise), paid_paise: 0 } : {}),
          },
          ...o,
        ].slice(0, 200),
      );
      const ids = new Set(lines.map((l) => l.product_id));
      const qtyOf = new Map(lines.map((l) => [l.product_id, l.quantity]));
      setCatalog((c) =>
        c.map((p) => {
          if (!ids.has(p.id)) return p;
          if (isCounted(p)) return receiveStock(p, { qty: qtyOf.get(p.id) ?? 0 }, now);
          return { ...p, stock_status: 'ok', status_updated_at: now };
        }),
      );
      setReorderList((prev) => prev.filter((i) => i.supplier_name !== supplier));
    },
    [reorderList],
  );

  /** Re-add a past order to the list (repeat order). */
  /** Money paid to a supplier: settles their oldest unpaid bills first. */
  const paySupplier = useCallback((supplier: string, amountPaise: number) => {
    const at = new Date().toISOString();
    setOrders((prev) => {
      let left = Math.round(amountPaise);
      const oldestFirst = [...prev].map((o, i) => ({ o, i })).reverse();
      const next = [...prev];
      for (const { o, i } of oldestFirst) {
        if (left <= 0) break;
        if (o.supplier_name !== supplier || !o.amount_paise) continue;
        const due = o.amount_paise - (o.paid_paise ?? 0);
        if (due <= 0) continue;
        const use = Math.min(due, left);
        next[i] = { ...o, paid_paise: (o.paid_paise ?? 0) + use, paid_at: at };
        left -= use;
      }
      return next;
    });
  }, []);

  const repeatOrder = useCallback((orderId: string) => {
    const po = orders.find((o) => o.id === orderId);
    if (!po) return;
    setReorderList((prev) => {
      const map = new Map(prev.map((i) => [i.product_id, i]));
      for (const it of po.items) {
        if (!map.has(it.product_id)) {
          map.set(it.product_id, { ...it, supplier_name: po.supplier_name, supplier_phone: po.supplier_phone, status: 'draft' });
        }
      }
      return [...map.values()];
    });
  }, [orders]);

  /** Add every low / out product to the reorder list with its suggested order size. */
  const populateReorderFromLowStock = useCallback((sizes?: Map<string, number>) => {
    setReorderList((prev) => {
      const map = new Map(prev.map((i) => [i.product_id, { ...i }]));
      for (const p of catalog) {
        if ((p.stock_status === 'low' || p.stock_status === 'out') && !map.has(p.id)) {
          map.set(p.id, {
            product_id: p.id,
            product_name: p.name,
            quantity: Math.max(1, sizes?.get(p.id) || p.low_stock_threshold),
            unit: p.unit,
            supplier_name: p.supplier_name,
            supplier_phone: p.supplier_phone,
          });
        }
      }
      return Array.from(map.values());
    });
  }, [catalog]);

  const exportReorderCsv = useCallback(() => {
    if (reorderList.length === 0) return '';
    const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const headers = ['Product Name', 'Order Quantity', 'Unit', 'Supplier Name', 'Supplier Phone'];
    const rows = reorderList.map((i) => [q(i.product_name), i.quantity, q(i.unit), q(i.supplier_name), q(i.supplier_phone)]);
    return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  }, [reorderList]);

  const resetStockToDemo = useCallback(() => {
    setCatalog(initialProducts);
    setScans(initialPastScans);
    setReorderList([]);
    setOrders([]);
  }, []);

  return {
    orders,
    markSupplierOrdered,
    markSupplierReceived,
    repeatOrder,
    paySupplier,
    setSupplierPhone,
    catalog,
    scans,
    reorderList,
    lowStockProducts,
    outOfStockProducts,
    latestChanges,
    compareWithPreviousScan,
    addScan,
    updateProduct,
    applyBillStock,
    stockIn,
    addProduct,
    addToReorder,
    updateReorderQty,
    removeFromReorder,
    clearReorder,
    populateReorderFromLowStock,
    exportReorderCsv,
    resetStockToDemo,
  };
}
