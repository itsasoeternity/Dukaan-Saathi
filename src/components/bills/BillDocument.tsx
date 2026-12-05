/**
 * The printable bill. Used on screen, for the PDF (rendered to an image, so Hindi text works),
 * and on the customer's public bill page. Plain inline styles keep the PDF identical to the screen.
 */
import React, { forwardRef } from 'react';
import type { Bill, GstSettings } from '../../types';
import { amountInWords, BILL_TITLE, computeBill } from '../../lib/gst';
import { formatPaise } from '../../lib/money';

export interface BillShop {
  name: string;
  address?: string;
  phone?: string;
  upi_id?: string;
  gst?: GstSettings | null;
}

const PAY_LABEL = { cash: 'Cash', upi: 'UPI', udhaar: 'Udhaar (khate mein)' } as const;

const c = {
  ink: '#123D31',
  muted: '#5F7A6E',
  line: '#D7E8DF',
  head: '#0B3D2E',
  soft: '#F2F8F5',
};

const cell: React.CSSProperties = { padding: '6px 6px', borderBottom: `1px solid ${c.line}`, verticalAlign: 'top' };
const num: React.CSSProperties = { ...cell, textAlign: 'right', whiteSpace: 'nowrap' };

export const BillDocument = forwardRef<HTMLDivElement, { shop: BillShop; bill: Bill }>(({ shop, bill }, ref) => {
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
          {[shop.phone ? `Ph: ${shop.phone}` : '', gst?.gstin && bill.kind !== 'bill' ? `GSTIN: ${gst.gstin}` : '']
            .filter(Boolean)
            .join('  •  ')}
        </div>
        <div style={{ marginTop: 8, fontWeight: 800, letterSpacing: 2, fontSize: 13 }}>
          {BILL_TITLE[bill.kind]}
          {bill.cancelled ? ' — CANCELLED' : ''}
        </div>
        {bill.kind === 'bill_of_supply' && (
          <div style={{ color: c.muted, fontSize: 10, marginTop: 2 }}>Composition taxable person, not eligible to collect tax on supplies</div>
        )}
      </div>

      {/* Bill meta */}
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderBottom: `1px solid ${c.line}` }}>
        <div>
          <div style={{ color: c.muted, fontSize: 10 }}>BILL TO</div>
          <div style={{ fontWeight: 700 }}>{bill.customer_name || 'Cash customer'}</div>
          {bill.customer_gstin && <div style={{ color: c.muted }}>GSTIN: {bill.customer_gstin}</div>}
        </div>
        <div style={{ textAlign: 'right' }}>
          <div>
            <span style={{ color: c.muted }}>Bill No: </span>
            <b>{bill.number}</b>
          </div>
          <div>
            <span style={{ color: c.muted }}>Date: </span>
            {date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}{' '}
            {date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
          </div>
          {tax && gst?.state_name && (
            <div>
              <span style={{ color: c.muted }}>Place of supply: </span>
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
            <th style={{ ...cell, textAlign: 'left' }}>Item</th>
            <th style={num}>Qty</th>
            <th style={num}>Rate</th>
            {tax && <th style={num}>GST</th>}
            <th style={num}>Amount</th>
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
                  <td style={{ padding: '3px 6px', color: c.muted }}>Taxable value</td>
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
                <td style={{ padding: '3px 6px', color: c.muted }}>Round off</td>
                <td style={{ padding: '3px 6px', textAlign: 'right' }}>
                  {bill.round_off_paise > 0 ? '+' : '−'}
                  {formatPaise(Math.abs(bill.round_off_paise))}
                </td>
              </tr>
            )}
            <tr style={{ background: c.head, color: '#fff' }}>
              <td style={{ padding: '7px 8px', fontWeight: 800 }}>TOTAL</td>
              <td style={{ padding: '7px 8px', textAlign: 'right', fontWeight: 800, fontSize: 15 }}>{formatPaise(bill.total_paise)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div style={{ marginTop: 6, color: c.muted, fontSize: 11 }}>{amountInWords(bill.total_paise)}</div>

      {/* GST summary by rate */}
      {tax && t.by_rate.some((r) => r.rate > 0) && (
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10, fontSize: 10 }}>
          <thead>
            <tr style={{ background: c.soft }}>
              <th style={{ ...cell, textAlign: 'left' }}>GST rate</th>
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
          <span style={{ color: c.muted }}>Payment: </span>
          <b>{PAY_LABEL[bill.payment_mode]}</b>
          {bill.payment_mode === 'udhaar' && shop.upi_id && (
            <div style={{ color: c.muted, marginTop: 2 }}>UPI: {shop.upi_id}</div>
          )}
          {bill.note && <div style={{ color: c.muted, marginTop: 2 }}>Note: {bill.note}</div>}
        </div>
        <div style={{ textAlign: 'right', color: c.muted }}>
          <div>Dhanyavaad! 🙏</div>
          <div style={{ fontSize: 10 }}>Computer generated bill • Dukaan Saathi</div>
        </div>
      </div>
    </div>
  );
});
BillDocument.displayName = 'BillDocument';
