import { FIELD_LIMITS, InvoiceLineItem } from '../types/accounting';

export interface IndianState {
  code: string;
  name: string;
}

export const INDIAN_STATES: IndianState[] = [
  { code: '01', name: 'Jammu & Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra & Nagar Haveli and Daman & Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman & Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' },
];

export const GST_RATES = [0, 5, 12, 18, 28] as const;

export const EXPENSE_CATEGORIES = [
  'Rent',
  'Utilities',
  'Salaries',
  'Logistics',
  'Marketing',
  'Raw Materials',
  'Office Supplies',
  'Travel',
  'Taxes & Fees',
  'Maintenance',
  'Other',
] as const;

export function getStateName(code: string): string {
  return INDIAN_STATES.find((s) => s.code === code)?.name ?? 'Maharashtra';
}

export function formatINR(amount: number, showDecimals = true): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(safe);
}

export function formatDateIN(isoDate: string): string {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysISO(isoDate: string, days: number): string {
  const d = new Date(isoDate);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function validateGstin(gstin: string): { valid: boolean; stateCode?: string; pan?: string } {
  const trimmed = gstin.trim().toUpperCase();
  if (!trimmed) return { valid: true };
  if (!FIELD_LIMITS.gstinRegex.test(trimmed)) {
    return { valid: false };
  }
  return {
    valid: true,
    stateCode: trimmed.slice(0, 2),
    pan: trimmed.slice(2, 12),
  };
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function computeLineItem(params: {
  itemId?: string;
  name: string;
  hsnCode: string;
  qty: number;
  unit: string;
  rate: number;
  discountPct: number;
  gstRate: number;
  isInterState: boolean;
}): InvoiceLineItem {
  const qty = Math.max(0, Number(params.qty) || 0);
  const rate = Math.max(0, Number(params.rate) || 0);
  const discountPct = Math.min(100, Math.max(0, Number(params.discountPct) || 0));
  const gstRate = Math.min(28, Math.max(0, Number(params.gstRate) || 0));

  const gross = qty * rate;
  const discount = round2((gross * discountPct) / 100);
  const taxableAmount = round2(gross - discount);
  const totalTax = round2((taxableAmount * gstRate) / 100);

  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  if (params.isInterState) {
    igst = totalTax;
  } else {
    cgst = round2(totalTax / 2);
    sgst = round2(totalTax - cgst);
  }

  return {
    itemId: params.itemId,
    name: params.name.trim().slice(0, FIELD_LIMITS.itemNameMax),
    hsnCode: params.hsnCode.trim().slice(0, 16),
    qty,
    unit: params.unit.trim().slice(0, 20) || 'PCS',
    rate,
    discountPct,
    gstRate,
    taxableAmount,
    cgst,
    sgst,
    igst,
    total: round2(taxableAmount + cgst + sgst + igst),
  };
}

export function computeInvoiceTotals(lineItems: InvoiceLineItem[]) {
  let subtotal = 0;
  let discountTotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;

  for (const li of lineItems) {
    const gross = round2(li.qty * li.rate);
    const disc = round2(gross - li.taxableAmount);
    subtotal = round2(subtotal + li.taxableAmount);
    discountTotal = round2(discountTotal + disc);
    cgstTotal = round2(cgstTotal + li.cgst);
    sgstTotal = round2(sgstTotal + li.sgst);
    igstTotal = round2(igstTotal + li.igst);
  }

  const taxTotal = round2(cgstTotal + sgstTotal + igstTotal);
  const rawTotal = round2(subtotal + taxTotal);
  const roundedTotal = Math.round(rawTotal);
  const roundOff = round2(roundedTotal - rawTotal);

  return {
    subtotal,
    discountTotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    taxTotal,
    roundOff,
    grandTotal: roundedTotal,
  };
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ' ' + ONES[n % 10] : ''}`;
}

export function numberToIndianWords(amount: number): string {
  const num = Math.round(Math.abs(amount));
  if (num === 0) return 'Rupees Zero Only';

  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const hundred = Math.floor((num % 1000) / 100);
  const rest = num % 100;

  const parts: string[] = [];
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (hundred) parts.push(`${ONES[hundred]} Hundred`);
  if (rest) parts.push(twoDigits(rest));

  return `Rupees ${parts.join(' ')} Only`;
}

export function buildWhatsAppLink(phone: string | undefined, message: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  const encoded = encodeURIComponent(message);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function sanitizeId(input: string): string {
  return input.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}
