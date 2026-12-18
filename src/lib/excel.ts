/**
 * Excel report of the khata (.xlsx). Sheets:
 *   Summary · Mahine-war · Grahak · Entries · Bills · Dukaan kharcha · (optional) Self kharcha
 * Visual cues inside Excel: data bars on amounts, red/amber/green status cells, frozen headers and filters.
 * The workbook is built in the browser; exceljs is loaded only when the owner downloads.
 */
import type { Bill, Customer, ShopProfile, Transaction } from '../types';
import { computeBalances, isBusiness } from './ledger';

export interface ExcelInput {
  profile: ShopProfile;
  customers: Customer[];
  transactions: Transaction[];
  bills: Bill[];
  includeSelf: boolean;
}

const MONEY = '₹#,##,##0.00';
const GREEN = 'FF0B3D2E';
const LIGHT = 'FFDDF3E7';

const rupees = (p: number) => Math.round(p) / 100;
const TYPE_LABEL: Record<string, string> = { credit: 'Udhaar', payment: 'Jama', sale: 'Bikri', expense: 'Kharcha' };

function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Pure summary used by the workbook (and tests). */
export function monthlyTable(transactions: Transaction[], months = 12, now = new Date()) {
  const rows: Array<{ month: string; label: string; sales: number; credit: number; recovered: number; expenses: number; self: number }> = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    rows.push({ month: monthKey(d), label: d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }), sales: 0, credit: 0, recovered: 0, expenses: 0, self: 0 });
  }
  const byKey = new Map(rows.map((r) => [r.month, r]));
  for (const t of transactions) {
    const r = byKey.get(monthKey(new Date(t.confirmed_at)));
    if (!r) continue;
    if (!isBusiness(t)) {
      if (t.type === 'expense') r.self += t.amount_paise;
      continue;
    }
    if (t.type === 'sale') r.sales += t.amount_paise;
    else if (t.type === 'credit') r.credit += t.amount_paise;
    else if (t.type === 'payment') r.recovered += t.amount_paise;
    else if (t.type === 'expense') r.expenses += t.amount_paise;
  }
  return rows;
}

export async function buildKhataWorkbook(input: ExcelInput): Promise<Blob> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Dukaan Saathi';
  wb.created = new Date();
  const { profile, customers, transactions, bills } = input;
  const business = transactions.filter(isBusiness);
  const balances = computeBalances(business, customers.map((c) => c.id));
  const customerName = new Map(customers.map((c) => [c.id, c.name]));

  type Sheet = ReturnType<typeof wb.addWorksheet>;
  const header = (ws: Sheet, row: number) => {
    const r = ws.getRow(row);
    r.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    r.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } };
    r.alignment = { vertical: 'middle' };
    r.height = 20;
  };
  const dataBar = (ws: Sheet, ref: string, color: string) => {
    ws.addConditionalFormatting({
      ref,
      rules: [{ type: 'dataBar', priority: 1, cfvo: [{ type: 'min' }, { type: 'max' }], color: { argb: color } } as never],
    });
  };
  const table = (ws: Sheet, headers: Array<{ header: string; key: string; width: number; money?: boolean }>) => {
    ws.columns = headers.map((h) => ({ header: h.header, key: h.key, width: h.width, style: h.money ? { numFmt: MONEY } : {} }));
    header(ws, 1);
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  };

  /* ---------------- Summary ---------------- */
  const sum = wb.addWorksheet('Summary', { properties: { tabColor: { argb: GREEN } } });
  sum.columns = [{ width: 34 }, { width: 22 }];
  sum.mergeCells('A1:B1');
  sum.getCell('A1').value = `${profile.name} — Khata report`;
  sum.getCell('A1').font = { bold: true, size: 16, color: { argb: GREEN } };
  sum.getCell('A2').value = `Banaya: ${new Date().toLocaleString('en-IN')}`;
  sum.getCell('A2').font = { italic: true, color: { argb: 'FF5F7A6E' } };
  const now = new Date();
  const thisMonth = monthKey(now);
  const inMonth = business.filter((t) => monthKey(new Date(t.confirmed_at)) === thisMonth);
  const total = (list: Transaction[], type: string) => list.filter((t) => t.type === type).reduce((a, t) => a + t.amount_paise, 0);
  let pending = 0;
  let overdue = 0;
  balances.forEach((b) => {
    if (b.balance > 0) {
      pending += b.balance;
      if (b.lastTxDate && now.getTime() - new Date(b.lastTxDate).getTime() > 30 * 86_400_000) overdue++;
    }
  });
  const kpis: Array<[string, number | string, boolean]> = [
    ['Kul udhaar baaki', rupees(pending), true],
    ['Grahak', customers.length, false],
    ['30 din se purana baaki (grahak)', overdue, false],
    ['Is mahine bikri', rupees(total(inMonth, 'sale')), true],
    ['Is mahine naya udhaar', rupees(total(inMonth, 'credit')), true],
    ['Is mahine vasooli', rupees(total(inMonth, 'payment')), true],
    ['Is mahine dukaan kharcha', rupees(total(inMonth, 'expense')), true],
    ['Kul bills', bills.filter((b) => !b.cancelled).length, false],
  ];
  kpis.forEach(([label, value, money], i) => {
    const r = sum.getRow(4 + i);
    r.getCell(1).value = label;
    r.getCell(2).value = value;
    r.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LIGHT } };
    r.getCell(2).font = { bold: true };
    if (money) r.getCell(2).numFmt = MONEY;
  });
  sum.getCell(`A${6 + kpis.length}`).value = 'Grahakon ke naam aur entries agli sheets mein hain. Yeh file sirf aapke liye hai — kisi aur ko bhejne se pehle sochein (grahakon ka data).';
  sum.getCell(`A${6 + kpis.length}`).font = { italic: true, size: 9, color: { argb: 'FF5F7A6E' } };

  /* ---------------- Monthly ---------------- */
  const mon = wb.addWorksheet('Mahine-war');
  table(mon, [
    { header: 'Mahina', key: 'label', width: 14 },
    { header: 'Bikri', key: 'sales', width: 16, money: true },
    { header: 'Naya udhaar', key: 'credit', width: 16, money: true },
    { header: 'Vasooli', key: 'recovered', width: 16, money: true },
    { header: 'Dukaan kharcha', key: 'expenses', width: 16, money: true },
    ...(input.includeSelf ? [{ header: 'Self kharcha', key: 'self', width: 16, money: true }] : []),
  ]);
  const months = monthlyTable(transactions);
  for (const m of months) {
    mon.addRow({ label: m.label, sales: rupees(m.sales), credit: rupees(m.credit), recovered: rupees(m.recovered), expenses: rupees(m.expenses), self: rupees(m.self) });
  }
  const last = months.length + 1;
  dataBar(mon, `B2:B${last}`, 'FF4F46E5');
  dataBar(mon, `C2:C${last}`, 'FFE4572E');
  dataBar(mon, `D2:D${last}`, 'FF25D366');
  dataBar(mon, `E2:E${last}`, 'FF64748B');
  if (input.includeSelf) dataBar(mon, `F2:F${last}`, 'FFF5A623');

  /* ---------------- Customers ---------------- */
  const cus = wb.addWorksheet('Grahak');
  table(cus, [
    { header: 'Grahak', key: 'name', width: 26 },
    { header: 'Phone (sehmati se)', key: 'phone', width: 16 },
    { header: 'Note', key: 'note', width: 26 },
    { header: 'Baaki', key: 'balance', width: 14, money: true },
    { header: 'Kul udhaar', key: 'credit', width: 14, money: true },
    { header: 'Kul jama', key: 'paid', width: 14, money: true },
    { header: 'Aakhri entry', key: 'last', width: 14 },
    { header: 'Din', key: 'days', width: 8 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Udhaar seema', key: 'limit', width: 14, money: true },
  ]);
  const sorted = [...customers].sort((a, b) => (balances.get(b.id)?.balance ?? 0) - (balances.get(a.id)?.balance ?? 0));
  for (const c of sorted) {
    const b = balances.get(c.id);
    const days = b?.lastTxDate ? Math.floor((now.getTime() - new Date(b.lastTxDate).getTime()) / 86_400_000) : null;
    const bal = b?.balance ?? 0;
    const status = bal <= 0 ? 'Settled' : days !== null && days > 30 ? 'Overdue' : days !== null && days >= 8 ? 'Pending' : 'Recent';
    const row = cus.addRow({
      name: c.name,
      phone: c.consent_given_at ? c.phone : '',
      note: c.note,
      balance: rupees(bal),
      credit: rupees(b?.creditTotal ?? 0),
      paid: rupees(b?.paymentTotal ?? 0),
      last: b?.lastTxDate ? new Date(b.lastTxDate) : null,
      days,
      status,
      limit: c.credit_limit_paise ? rupees(c.credit_limit_paise) : null,
    });
    row.getCell('last').numFmt = 'dd-mmm-yyyy';
    const color = status === 'Overdue' ? 'FFFDE2E1' : status === 'Pending' ? 'FFFEF3C7' : 'FFDCFCE7';
    row.getCell('status').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
  }
  cus.autoFilter = { from: 'A1', to: 'J1' };
  if (sorted.length) dataBar(cus, `D2:D${sorted.length + 1}`, 'FFE4572E');

  /* ---------------- Entries ---------------- */
  const ent = wb.addWorksheet('Entries');
  table(ent, [
    { header: 'Tareekh', key: 'date', width: 18 },
    { header: 'Type', key: 'type', width: 10 },
    { header: 'Grahak', key: 'customer', width: 24 },
    { header: 'Rashi', key: 'amount', width: 14, money: true },
    { header: 'Note', key: 'note', width: 34 },
    { header: 'Kaise', key: 'source', width: 10 },
  ]);
  const entries = [...business].filter((t) => t.type !== 'expense').sort((a, b) => b.confirmed_at.localeCompare(a.confirmed_at));
  for (const t of entries) {
    const row = ent.addRow({
      date: new Date(t.confirmed_at),
      type: TYPE_LABEL[t.type],
      customer: t.customer_id ? customerName.get(t.customer_id) ?? '' : '',
      amount: rupees(t.amount_paise),
      note: t.note,
      source: t.source,
    });
    row.getCell('date').numFmt = 'dd-mmm-yyyy hh:mm';
    row.getCell('amount').font = { color: { argb: t.type === 'credit' ? 'FFE4572E' : t.type === 'payment' ? 'FF1F7A5C' : 'FF123D31' } };
  }
  ent.autoFilter = { from: 'A1', to: 'F1' };

  /* ---------------- Bills ---------------- */
  const bil = wb.addWorksheet('Bills');
  table(bil, [
    { header: 'Bill no.', key: 'number', width: 12 },
    { header: 'Tareekh', key: 'date', width: 14 },
    { header: 'Grahak', key: 'customer', width: 22 },
    { header: 'Type', key: 'kind', width: 14 },
    { header: 'Taxable', key: 'taxable', width: 13, money: true },
    { header: 'CGST', key: 'cgst', width: 11, money: true },
    { header: 'SGST', key: 'sgst', width: 11, money: true },
    { header: 'Total', key: 'total', width: 13, money: true },
    { header: 'Payment', key: 'pay', width: 10 },
    { header: 'Status', key: 'status', width: 11 },
  ]);
  for (const b of bills) {
    const row = bil.addRow({
      number: b.number,
      date: new Date(b.date),
      customer: b.customer_name || 'Cash',
      kind: b.kind === 'tax_invoice' ? 'Tax invoice' : b.kind === 'bill_of_supply' ? 'Bill of supply' : 'Bill',
      taxable: rupees(b.taxable_paise),
      cgst: rupees(b.cgst_paise),
      sgst: rupees(b.sgst_paise),
      total: rupees(b.total_paise),
      pay: b.payment_mode,
      status: b.cancelled ? 'Cancelled' : 'OK',
    });
    row.getCell('date').numFmt = 'dd-mmm-yyyy';
    if (b.cancelled) row.font = { strike: true, color: { argb: 'FF94A3B8' } };
  }
  bil.autoFilter = { from: 'A1', to: 'J1' };

  /* ---------------- Expenses ---------------- */
  const addExpenseSheet = (name: string, list: Transaction[], color: string) => {
    const ws = wb.addWorksheet(name);
    table(ws, [
      { header: 'Tareekh', key: 'date', width: 14 },
      { header: 'Category', key: 'category', width: 20 },
      { header: 'Note', key: 'note', width: 30 },
      { header: 'Rashi', key: 'amount', width: 14, money: true },
      { header: '', key: 'gap', width: 3 },
      { header: 'Category', key: 'cat2', width: 20 },
      { header: 'Kul', key: 'catTotal', width: 14, money: true },
    ]);
    const sortedList = [...list].sort((a, b) => b.confirmed_at.localeCompare(a.confirmed_at));
    const cats = new Map<string, number>();
    for (const t of sortedList) cats.set(t.category || 'Other', (cats.get(t.category || 'Other') ?? 0) + t.amount_paise);
    const catRows = [...cats.entries()].sort((a, b) => b[1] - a[1]);
    const n = Math.max(sortedList.length, catRows.length);
    for (let i = 0; i < n; i++) {
      const t = sortedList[i];
      const c = catRows[i];
      const row = ws.addRow({
        date: t ? new Date(t.confirmed_at) : null,
        category: t?.category ?? null,
        note: t?.note ?? null,
        amount: t ? rupees(t.amount_paise) : null,
        cat2: c?.[0] ?? null,
        catTotal: c ? rupees(c[1]) : null,
      });
      row.getCell('date').numFmt = 'dd-mmm-yyyy';
    }
    if (catRows.length) dataBar(ws, `G2:G${catRows.length + 1}`, color);
  };
  addExpenseSheet('Dukaan kharcha', business.filter((t) => t.type === 'expense'), 'FF64748B');
  if (input.includeSelf) addExpenseSheet('Self kharcha', transactions.filter((t) => !isBusiness(t) && t.type === 'expense'), 'FFF5A623');

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/* ------------------------------ Self (personal) report ------------------------------ */

export async function buildSelfWorkbook(input: {
  ownerName: string;
  transactions: Transaction[];
  self: import('../types').SelfData;
}): Promise<Blob> {
  const ExcelJS = (await import('exceljs')).default;
  const { selfTrend, contactBalances } = await import('./selfFinance');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Dukaan Saathi';
  const own = input.transactions.filter((t) => t.book === 'self');
  type Sheet = ReturnType<typeof wb.addWorksheet>;
  const head = (ws: Sheet) => {
    const r = ws.getRow(1);
    r.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    r.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } };
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  };
  const bar = (ws: Sheet, ref: string, color: string) =>
    ws.addConditionalFormatting({ ref, rules: [{ type: 'dataBar', priority: 1, cfvo: [{ type: 'min' }, { type: 'max' }], color: { argb: color } } as never] });

  const sum = wb.addWorksheet('Mahine-war', { properties: { tabColor: { argb: GREEN } } });
  sum.columns = [
    { header: 'Mahina', key: 'm', width: 12 },
    { header: 'Aamdani', key: 'i', width: 15, style: { numFmt: MONEY } },
    { header: 'Kharcha', key: 'e', width: 15, style: { numFmt: MONEY } },
    { header: 'Bachat', key: 's', width: 15, style: { numFmt: MONEY } },
  ];
  head(sum);
  const trend = selfTrend(own, 12);
  for (const t of trend) sum.addRow({ m: `${t.label} ${t.month.slice(0, 4)}`, i: rupees(t.income), e: rupees(t.expense), s: rupees(t.income - t.expense) });
  bar(sum, `B2:B${trend.length + 1}`, 'FF25D366');
  bar(sum, `C2:C${trend.length + 1}`, 'FFE4572E');
  bar(sum, `D2:D${trend.length + 1}`, 'FF4F46E5');

  const entries = (name: string, type: 'expense' | 'income', color: string) => {
    const ws = wb.addWorksheet(name);
    ws.columns = [
      { header: 'Tareekh', key: 'd', width: 14 },
      { header: 'Category', key: 'c', width: 20 },
      { header: 'Note', key: 'n', width: 30 },
      { header: 'Rashi', key: 'a', width: 14, style: { numFmt: MONEY } },
    ];
    head(ws);
    const list = own.filter((t) => t.type === type).sort((a, b) => b.confirmed_at.localeCompare(a.confirmed_at));
    for (const t of list) {
      const r = ws.addRow({ d: new Date(t.confirmed_at), c: t.category ?? '', n: t.note, a: rupees(t.amount_paise) });
      r.getCell('d').numFmt = 'dd-mmm-yyyy';
    }
    if (list.length) bar(ws, `D2:D${list.length + 1}`, color);
    ws.autoFilter = { from: 'A1', to: 'D1' };
  };
  entries('Kharcha', 'expense', 'FFE4572E');
  entries('Aamdani', 'income', 'FF25D366');

  const ld = wb.addWorksheet('Lena-Dena');
  ld.columns = [
    { header: 'Naam', key: 'n', width: 24 },
    { header: 'Lena hai', key: 'l', width: 14, style: { numFmt: MONEY } },
    { header: 'Dena hai', key: 'd', width: 14, style: { numFmt: MONEY } },
  ];
  head(ld);
  const bal = contactBalances(own);
  for (const c of input.self.contacts) {
    const b = bal.get(c.id) ?? 0;
    ld.addRow({ n: c.name, l: b > 0 ? rupees(b) : null, d: b < 0 ? rupees(-b) : null });
  }

  const bl = wb.addWorksheet('Bills');
  bl.columns = [
    { header: 'Bill', key: 't', width: 22 },
    { header: 'Rashi', key: 'a', width: 13, style: { numFmt: MONEY } },
    { header: 'Kab', key: 'f', width: 12 },
    { header: 'Agli date', key: 'd', width: 13 },
    { header: 'Status', key: 's', width: 10 },
  ];
  head(bl);
  for (const b of input.self.bills) bl.addRow({ t: b.title, a: rupees(b.amount_paise), f: b.frequency, d: b.next_due, s: b.active ? 'Chalu' : 'Band' });

  const gl = wb.addWorksheet('Goals');
  gl.columns = [
    { header: 'Goal', key: 't', width: 22 },
    { header: 'Target', key: 'g', width: 14, style: { numFmt: MONEY } },
    { header: 'Jama', key: 's', width: 14, style: { numFmt: MONEY } },
    { header: '%', key: 'p', width: 8 },
  ];
  head(gl);
  for (const g of input.self.goals) gl.addRow({ t: g.title, g: rupees(g.target_paise), s: rupees(g.saved_paise), p: g.target_paise ? Math.round((g.saved_paise * 100) / g.target_paise) : 0 });

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
