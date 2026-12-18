/**
 * Bill / GST maths. All amounts are integer paise.
 *
 * - regular GST shop  -> "Tax Invoice" with CGST + SGST (intra-state; half the rate each)
 * - composition shop  -> "Bill of Supply" (no tax may be charged or shown)
 * - no GSTIN          -> plain "Bill"
 * Prices can be typed including GST (MRP style, usual in kirana) or excluding it.
 * This is a product feature, not tax advice: shops should confirm rates and formats with their CA.
 */
import type { BillItem, BillKind, GstScheme } from '../types';

export const GST_RATES = [0, 5, 12, 18, 28] as const;

export interface BillLine extends BillItem {
  amount_paise: number; // qty x rate as typed
  taxable_paise: number;
  tax_paise: number;
  total_paise: number; // taxable + tax
}

export interface BillTotals {
  kind: BillKind;
  lines: BillLine[];
  taxable_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  round_off_paise: number;
  total_paise: number;
  /** tax per GST rate, for the summary table on a tax invoice */
  by_rate: Array<{ rate: number; taxable_paise: number; cgst_paise: number; sgst_paise: number }>;
}

export function billKindFor(scheme: GstScheme | undefined): BillKind {
  if (scheme === 'regular') return 'tax_invoice';
  if (scheme === 'composition') return 'bill_of_supply';
  return 'bill';
}

export const BILL_TITLE: Record<BillKind, string> = {
  tax_invoice: 'TAX INVOICE',
  bill_of_supply: 'BILL OF SUPPLY',
  bill: 'BILL / CASH MEMO',
};

export function computeBill(items: BillItem[], scheme: GstScheme | undefined, pricesIncludeGst: boolean): BillTotals {
  const kind = billKindFor(scheme);
  const charge = kind === 'tax_invoice';
  const lines: BillLine[] = items.map((it) => {
    const amount = Math.round(it.qty * it.rate_paise);
    const rate = charge ? it.gst_rate : 0;
    let taxable = amount;
    let tax = 0;
    if (rate > 0) {
      if (pricesIncludeGst) {
        taxable = Math.round((amount * 100) / (100 + rate));
        tax = amount - taxable;
      } else {
        tax = Math.round((amount * rate) / 100);
      }
    }
    return { ...it, amount_paise: amount, taxable_paise: taxable, tax_paise: tax, total_paise: taxable + tax };
  });

  const byRate = new Map<number, { taxable: number; tax: number }>();
  for (const l of lines) {
    const rate = charge ? l.gst_rate : 0;
    const e = byRate.get(rate) ?? { taxable: 0, tax: 0 };
    e.taxable += l.taxable_paise;
    e.tax += l.tax_paise;
    byRate.set(rate, e);
  }
  const by_rate = [...byRate.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([rate, e]) => {
      const cgst = Math.floor(e.tax / 2);
      return { rate, taxable_paise: e.taxable, cgst_paise: cgst, sgst_paise: e.tax - cgst };
    });

  const taxable = lines.reduce((a, l) => a + l.taxable_paise, 0);
  const cgst = by_rate.reduce((a, r) => a + r.cgst_paise, 0);
  const sgst = by_rate.reduce((a, r) => a + r.sgst_paise, 0);
  const exact = taxable + cgst + sgst;
  const rounded = Math.round(exact / 100) * 100;
  return { kind, lines, taxable_paise: taxable, cgst_paise: cgst, sgst_paise: sgst, round_off_paise: rounded - exact, total_paise: rounded, by_rate };
}

/** A GSTIN looks like 07ABCDE1234F1Z5: 2-digit state, 10-char PAN, entity, Z, checksum. */
export function isValidGstin(gstin: string): boolean {
  return /^[0-3][0-9][A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin.trim().toUpperCase());
}

export const STATES: Record<string, string> = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand',
  '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim',
  '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya',
  '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh',
  '24': 'Gujarat', '26': 'Dadra & Nagar Haveli and Daman & Diu', '27': 'Maharashtra', '29': 'Karnataka', '30': 'Goa',
  '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry', '35': 'Andaman & Nicobar',
  '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
};

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function upTo99(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}
function upTo999(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} Hundred` : '', r ? upTo99(r) : ''].filter(Boolean).join(' ');
}

/** Indian-style amount in words for invoices: 125050 paise -> "Rupees One Thousand Two Hundred Fifty and Fifty Paise Only". */
export function amountInWords(paise: number): string {
  const rupees = Math.floor(Math.abs(paise) / 100);
  const p = Math.abs(paise) % 100;
  if (rupees === 0 && p === 0) return 'Rupees Zero Only';
  const parts: string[] = [];
  const crore = Math.floor(rupees / 1e7);
  const lakh = Math.floor((rupees % 1e7) / 1e5);
  const thousand = Math.floor((rupees % 1e5) / 1e3);
  const rest = rupees % 1e3;
  if (crore) parts.push(`${upTo999(crore)} Crore`);
  if (lakh) parts.push(`${upTo99(lakh)} Lakh`);
  if (thousand) parts.push(`${upTo99(thousand)} Thousand`);
  if (rest) parts.push(upTo999(rest));
  const r = parts.join(' ');
  return `Rupees ${r || 'Zero'}${p ? ` and ${upTo99(p)} Paise` : ''} Only`;
}

/* Hindi number words 0-99 (they are irregular, so a table). */
const HI_0_99 = (
  'शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस ' +
  'बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस ' +
  'चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ ' +
  'साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी ' +
  'अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानबे बानबे तिरानबे चौरानबे पचानबे छियानबे सत्तानबे अट्ठानबे निन्यानबे'
).split(' ');

export const HINDI_NUMBER_WORDS = HI_0_99;

/** "एक सौ पचास रुपये मात्र" style amount in words for Hindi bills (Indian lakh/crore grouping). */
export function amountInWordsHindi(paise: number): string {
  const rupees = Math.floor(Math.abs(paise) / 100);
  const p = Math.abs(paise) % 100;
  const upTo999h = (n: number) => {
    const h = Math.floor(n / 100);
    const r = n % 100;
    return [h ? `${HI_0_99[h]} सौ` : '', r ? HI_0_99[r] : ''].filter(Boolean).join(' ');
  };
  const parts: string[] = [];
  const crore = Math.floor(rupees / 1e7);
  const lakh = Math.floor((rupees % 1e7) / 1e5);
  const thousand = Math.floor((rupees % 1e5) / 1e3);
  const rest = rupees % 1e3;
  if (crore) parts.push(`${upTo999h(crore)} करोड़`);
  if (lakh) parts.push(`${HI_0_99[lakh]} लाख`);
  if (thousand) parts.push(`${HI_0_99[thousand]} हज़ार`);
  if (rest) parts.push(upTo999h(rest));
  const r = parts.join(' ') || HI_0_99[0];
  return `${r} रुपये${p ? ` और ${HI_0_99[p]} पैसे` : ''} मात्र`;
}
