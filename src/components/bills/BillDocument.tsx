/**
 * The printable bill. Used on screen, for the PDF (rendered to an image, so Hindi text works),
 * and on the customer's public bill page. Plain inline styles keep the PDF identical to the screen.
 */
import React, { forwardRef } from 'react';
import type { Bill, BillKind, GstSettings, Language } from '../../types';
import { amountInWords, amountInWordsHindi, computeBill } from '../../lib/gst';
import { localeOf, pick } from '../../lib/i18n';
import { formatPaise } from '../../lib/money';

export interface BillShop {
  name: string;
  address?: string;
  phone?: string;
  upi_id?: string;
  gst?: GstSettings | null;
}

type Tr = [string, string, string]; // Hinglish, English, Hindi

/** Bill wording. GST terms (Tax Invoice, CGST, HSN...) stay as the law writes them, with Hindi alongside. */
const TXT = {
  title: {
    tax_invoice: ['TAX INVOICE', 'TAX INVOICE', 'टैक्स इनवॉइस / TAX INVOICE'],
    bill_of_supply: ['BILL OF SUPPLY', 'BILL OF SUPPLY', 'बिल ऑफ़ सप्लाई / BILL OF SUPPLY'],
    bill: ['BILL / CASH MEMO', 'BILL / CASH MEMO', 'बिल / कैश मेमो'],
  } as Record<BillKind, Tr>,
  composition: ['Composition taxable person, not eligible to collect tax on supplies', 'Composition taxable person, not eligible to collect tax on supplies', 'कंपोज़िशन करदाता, आपूर्ति पर टैक्स वसूलने के पात्र नहीं'] as Tr,
  cancelled: ['CANCEL', 'CANCELLED', 'रद्द'] as Tr,
  phone: ['Ph', 'Ph', 'फ़ोन'] as Tr,
  billTo: ['GRAHAK', 'BILL TO', 'ग्राहक'] as Tr,
  walkIn: ['Cash grahak', 'Cash customer', 'नकद ग्राहक'] as Tr,
  billNo: ['Bill No', 'Bill No', 'बिल नं.'] as Tr,
  date: ['Tareekh', 'Date', 'तारीख़'] as Tr,
  place: ['Place of supply', 'Place of supply', 'आपूर्ति का स्थान'] as Tr,
  item: ['Item', 'Item', 'सामान'] as Tr,
  qty: ['Qty', 'Qty', 'मात्रा'] as Tr,
  rate: ['Rate', 'Rate', 'दर'] as Tr,
  amount: ['Amount', 'Amount', 'राशि'] as Tr,
  taxable: ['Taxable value', 'Taxable value', 'कर योग्य मूल्य'] as Tr,
  roundOff: ['Round off', 'Round off', 'राउंड ऑफ़'] as Tr,
  total: ['KUL', 'TOTAL', 'कुल'] as Tr,
  gstRate: ['GST rate', 'GST rate', 'GST दर'] as Tr,
  payment: ['Payment', 'Payment', 'भुगतान'] as Tr,
  note: ['Note', 'Note', 'नोट'] as Tr,
  thanks: ['Dhanyavaad! 🙏', 'Thank you! 🙏', 'धन्यवाद! 🙏'] as Tr,
  generated: ['Computer se bana bill • Dukaan Saathi', 'Computer generated bill • Dukaan Saathi', 'कंप्यूटर से बना बिल • दुकान साथी'] as Tr,
  pay: {
    cash: ['Cash', 'Cash', 'नकद'],
    upi: ['UPI', 'UPI', 'UPI'],
    udhaar: ['Udhaar (khate mein)', 'Credit (on account)', 'उधार (खाते में)'],
  } as Record<'cash' | 'upi' | 'udhaar', Tr>,
};

const c = {
  ink: '#123D31',
  muted: '#5F7A6E',
  line: '#D7E8DF',
  head: '#0B3D2E',
  soft: '#F2F8F5',
};

const cell: React.CSSProperties = { padding: '6px 6px', borderBottom: `1px solid ${c.line}`, verticalAlign: 'top' };
const num: React.CSSProperties = { ...cell, textAlign: 'right', whiteSpace: 'nowrap' };

export const BillDocument = forwardRef<HTMLDivElement, { shop: BillShop; bill: Bill; lang?: Language }>(({ shop, bill, lang = 'english' }, ref) => {
  const T = (t: Tr) => pick(lang, t[0], t[1], t[2]);
  const loc = localeOf(lang);
  // Lines and the per-rate table are recomputed from the stored items (same maths as when the bill was made).
  const t = computeBill(bill.items, bill.kind === 'tax_invoice' ? 'regular' : bill.kind === 'bill_of_supply' ? 'composition' : 'none', bill.prices_include_gst);
  const tax = bill.kind === 'tax_invoice';
  const gst = shop.gst;
  const date = new Date(bill.date);

  return (
    <div
      ref={ref}
      style={{
        width: 560,
        background: '#fff',
        color: c.ink,
        fontFamily: "'Inter','Noto Sans Devanagari',system-ui,sans-serif",
        fontSize: 12,
        padding: 24,
        boxSizing: 'border-box',
        opacity: bill.cancelled ? 0.55 : 1,
      }}
    >
      {/* Shop header */}
      <div style={{ textAlign: 'center', borderBottom: `2px solid ${c.head}`, paddingBottom: 10 }}>
        <div style={{ fontSize: 20, fontWeight: 800, color: c.head }}>{shop.name}</div>
        {shop.address && <div style={{ color: c.muted, marginTop: 2 }}>{shop.address}</div>}
        <div style={{ color: c.muted, marginTop: 2 }}>
          {[shop.phone ? `${T(TXT.phone)}: ${shop.phone}` : '', gst?.gstin && bill.kind !== 'bill' ? `GSTIN: ${gst.gstin}` : '']
            .filter(Boolean)
            .join('  •  ')}
        </div>
        <div style={{ marginTop: 8, fontWeight: 800, letterSpacing: 2, fontSize: 13 }}>
          {T(TXT.title[bill.kind])}
          {bill.cancelled ? ` — ${T(TXT.cancelled)}` : ''}
        </div>
        {bill.kind === 'bill_of_supply' && (
          <div style={{ color: c.muted, fontSize: 10, marginTop: 2 }}>{T(TXT.composition)}</div>
        )}
      </div>

      {/* Bill meta */}
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderBottom: `1px solid ${c.line}` }}>
        <div>
          <div style={{ color: c.muted, fontSize: 10 }}>{T(TXT.billTo)}</div>
          <div style={{ fontWeight: 700 }}>{bill.customer_name || T(TXT.walkIn)}</div>
          {bill.customer_gstin && <div style={{ color: c.muted }}>GSTIN: {bill.customer_gstin}</div>}
        </div>
        <div style={{ textAlign: 'right' }}>
          <div>
            <span style={{ color: c.muted }}>{T(TXT.billNo)}: </span>
            <b>{bill.number}</b>
          </div>
          <div>
            <span style={{ color: c.muted }}>{T(TXT.date)}: </span>
            {date.toLocaleDateString(loc, { day: '2-digit', month: 'short', year: 'numeric' })}{' '}
            {date.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' })}
          </div>
          {tax && gst?.state_name && (
            <div>
              <span style={{ color: c.muted }}>{T(TXT.place)}: </span>
              {gst.state_code}-{gst.state_name}
            </div>
          )}
        </div>
      </div>

      {/* Items */}
      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8 }}>
        <thead>
          <tr style={{ background: c.soft, color: c.head, fontSize: 11 }}>
            <th style={{ ...cell, textAlign: 'left', width: 22 }}>#</th>
            <th style={{ ...cell, textAlign: 'left' }}>{T(TXT.item)}</th>
            <th style={num}>{T(TXT.qty)}</th>
            <th style={num}>{T(TXT.rate)}</th>
            {tax && <th style={num}>GST</th>}
            <th style={num}>{T(TXT.amount)}</th>
          </tr>
        </thead>
        <tbody>
          {t.lines.map((l, i) => (
            <tr key={i}>
              <td style={cell}>{i + 1}</td>
              <td style={cell}>
                <div style={{ fontWeight: 600 }}>{l.name}</div>
                {tax && l.hsn && <div style={{ color: c.muted, fontSize: 10 }}>HSN {l.hsn}</div>}
              </td>
              <td style={num}>
                {l.qty} {l.unit}
              </td>
              <td style={num}>{formatPaise(l.rate_paise)}</td>
              {tax && <td style={num}>{l.gst_rate}%</td>}
              <td style={num}>{formatPaise(l.amount_paise)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Totals */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
        <table style={{ borderCollapse: 'collapse', minWidth: 240 }}>
          <tbody>
            {tax && (
              <>
                <tr>
                  <td style={{ padding: '3px 6px', color: c.muted }}>{T(TXT.taxable)}</td>
                  <td style={{ padding: '3px 6px', textAlign: 'right' }}>{formatPaise(bill.taxable_paise)}</td>
                </tr>
                <tr>
                  <td style={{ padding: '3px 6px', color: c.muted }}>CGST</td>
                  <td style={{ padding: '3px 6px', textAlign: 'right' }}>{formatPaise(bill.cgst_paise)}</td>
                </tr>
                <tr>
                  <td style={{ padding: '3px 6px', color: c.muted }}>SGST</td>
                  <td style={{ padding: '3px 6px', textAlign: 'right' }}>{formatPaise(bill.sgst_paise)}</td>
                </tr>
              </>
            )}
            {bill.round_off_paise !== 0 && (
              <tr>
                <td style={{ padding: '3px 6px', color: c.muted }}>{T(TXT.roundOff)}</td>
                <td style={{ padding: '3px 6px', textAlign: 'right' }}>
                  {bill.round_off_paise > 0 ? '+' : '−'}
                  {formatPaise(Math.abs(bill.round_off_paise))}
                </td>
              </tr>
            )}
            <tr style={{ background: c.head, color: '#fff' }}>
              <td style={{ padding: '7px 8px', fontWeight: 800 }}>{T(TXT.total)}</td>
              <td style={{ padding: '7px 8px', textAlign: 'right', fontWeight: 800, fontSize: 15 }}>{formatPaise(bill.total_paise)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div style={{ marginTop: 6, color: c.muted, fontSize: 11 }}>{lang === 'hindi' ? amountInWordsHindi(bill.total_paise) : amountInWords(bill.total_paise)}</div>

      {/* GST summary by rate */}
      {tax && t.by_rate.some((r) => r.rate > 0) && (
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10, fontSize: 10 }}>
          <thead>
            <tr style={{ background: c.soft }}>
              <th style={{ ...cell, textAlign: 'left' }}>{T(TXT.gstRate)}</th>
              <th style={num}>Taxable</th>
              <th style={num}>CGST</th>
              <th style={num}>SGST</th>
            </tr>
          </thead>
          <tbody>
            {t.by_rate.map((r) => (
              <tr key={r.rate}>
                <td style={cell}>{r.rate}%</td>
                <td style={num}>{formatPaise(r.taxable_paise)}</td>
                <td style={num}>
                  {formatPaise(r.cgst_paise)} ({r.rate / 2}%)
                </td>
                <td style={num}>
                  {formatPaise(r.sgst_paise)} ({r.rate / 2}%)
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* Footer */}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 14, paddingTop: 10, borderTop: `1px solid ${c.line}` }}>
        <div>
          <span style={{ color: c.muted }}>{T(TXT.payment)}: </span>
          <b>{T(TXT.pay[bill.payment_mode])}</b>
          {bill.payment_mode === 'udhaar' && shop.upi_id && (
            <div style={{ color: c.muted, marginTop: 2 }}>UPI: {shop.upi_id}</div>
          )}
          {bill.note && <div style={{ color: c.muted, marginTop: 2 }}>{T(TXT.note)}: {bill.note}</div>}
        </div>
        <div style={{ textAlign: 'right', color: c.muted }}>
          <div>{T(TXT.thanks)}</div>
          <div style={{ fontSize: 10 }}>{T(TXT.generated)}</div>
        </div>
      </div>
    </div>
  );
});
BillDocument.displayName = 'BillDocument';
