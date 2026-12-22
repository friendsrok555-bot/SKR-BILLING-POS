import {
  BillingMode,
  BillingUnitMode,
  GstSupplyType,
  InventoryItem,
  InvoiceLineItem,
  PricingTier,
  ShopSettings,
  TaxMode,
  UnitType,
} from '../types/pos';

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function formatINR(amount: number, decimals = 2): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

export function formatDateTimeIN(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export const DEFAULT_UNITS: UnitType[] = ['PCS', 'PACK', 'BAG', 'KG', 'GM', 'LTR', 'ML', 'BOX'];

export function normalizeCustomUnit(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9._-]/g, '').slice(0, 12);
}

export function getAllUnits(customUnits?: string[]): UnitType[] {
  const seen = new Set<string>(DEFAULT_UNITS);
  const out: UnitType[] = [...DEFAULT_UNITS];
  if (Array.isArray(customUnits)) {
    for (const u of customUnits) {
      const clean = normalizeCustomUnit(u);
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    }
  }
  return out;
}

/** Suggest Indian GST slab based on HSN / SAC code prefix */
export function getGstSuggestionByHsn(hsnOrSac: string): number | null {
  const clean = (hsnOrSac || '').trim();
  if (!clean) return null;
  if (clean.startsWith('99')) return 18; // SAC Services
  if (/^(0401|0713|1104|2501)/.test(clean)) return 0; // Fresh milk, pulses, poha, salt
  if (/^(0902|0910|1006|1101|1512|1701|2106)/.test(clean)) return 5; // Tea, spices, rice, atta, oil, sugar
  if (/^(1902|2103)/.test(clean)) return 12; // Noodles, sauces
  if (/^(1905|3306|3402)/.test(clean)) return 18; // Biscuits, toothpaste, detergents
  return null;
}

/**
 * Parse weight-embedded EAN-13 weighing-scale barcodes (e.g., 20 + 5-digit PLU/SKU + 5-digit grams + check digit).
 * Also supports direct "SCALE:1.250" payloads from serial scales.
 */
export function parseWeighingScaleBarcode(code: string): { skuPrefix: string; weightKg: number } | null {
  const clean = (code || '').trim();
  if (/^(20|21|22)\d{11}$/.test(clean)) {
    const skuPrefix = clean.slice(2, 7);
    const grams = Number(clean.slice(7, 12));
    if (grams > 0) {
      return { skuPrefix, weightKg: round2(grams / 1000) };
    }
  }
  return null;
}

export function resolveUnitOption(
  item: InventoryItem,
  billingUnitMode: BillingUnitMode = 'primary',
): {
  mode: BillingUnitMode;
  unit: UnitType;
  convFactor: number;
  hasSecondary: boolean;
  hasTertiary: boolean;
  hasMultiUnit: boolean;
  availableModes: BillingUnitMode[];
} {
  const hasSecondary =
    Boolean(item.secondaryUnit) &&
    item.secondaryUnit !== item.unit &&
    (Number(item.conversionRate) || 0) > 1;
  const hasTertiary =
    Boolean(item.tertiaryUnit) &&
    item.tertiaryUnit !== item.unit &&
    (!hasSecondary || item.tertiaryUnit !== item.secondaryUnit) &&
    (Number(item.tertiaryConversionRate) || 0) > 1;
  const availableModes: BillingUnitMode[] = ['primary'];
  if (hasSecondary) availableModes.push('secondary');
  if (hasTertiary) availableModes.push('tertiary');

  if (billingUnitMode === 'tertiary' && hasTertiary && item.tertiaryUnit) {
    return {
      mode: 'tertiary',
      unit: item.tertiaryUnit,
      convFactor: Math.max(1, Number(item.tertiaryConversionRate) || 1),
      hasSecondary,
      hasTertiary,
      hasMultiUnit: true,
      availableModes,
    };
  }
  if (billingUnitMode === 'secondary' && hasSecondary && item.secondaryUnit) {
    return {
      mode: 'secondary',
      unit: item.secondaryUnit,
      convFactor: Math.max(1, Number(item.conversionRate) || 1),
      hasSecondary,
      hasTertiary,
      hasMultiUnit: true,
      availableModes,
    };
  }
  return {
    mode: 'primary',
    unit: item.unit,
    convFactor: 1,
    hasSecondary,
    hasTertiary,
    hasMultiUnit: hasSecondary || hasTertiary,
    availableModes,
  };
}

export function getNextBillingUnitMode(
  item: InventoryItem,
  currentMode: BillingUnitMode = 'primary',
): BillingUnitMode {
  const { availableModes } = resolveUnitOption(item, currentMode);
  if (availableModes.length <= 1) return 'primary';
  const curIdx = availableModes.indexOf(currentMode);
  return availableModes[(curIdx + 1) % availableModes.length];
}

/**
 * Default billing unit per pricing tier:
 * - Retail: tertiary if available, else secondary, else primary
 * - Wholesale: secondary if available, else primary
 */
export function getDefaultBillingUnitMode(
  item: InventoryItem,
  pricingTier: PricingTier,
): BillingUnitMode {
  const { hasSecondary, hasTertiary } = resolveUnitOption(item, 'primary');
  if (pricingTier === 'wholesale') {
    return hasSecondary ? 'secondary' : 'primary';
  }
  if (hasTertiary) return 'tertiary';
  if (hasSecondary) return 'secondary';
  return 'primary';
}

export function computeCartLine(
  item: InventoryItem,
  qty: number,
  pricingTier: PricingTier,
  gstSupplyType: GstSupplyType,
  billDiscountPct = 0,
  customRate?: number,
  customName?: string,
  billingMode: BillingMode = 'gst',
  taxMode: TaxMode = 'inclusive',
  customItemNote?: string,
  billingUnitMode: BillingUnitMode = 'primary',
  serialNo?: string,
): InvoiceLineItem {
  const safeQty = Math.max(0, Number(qty) || 0);
  const { unit: activeUnit, convFactor } = resolveUnitOption(item, billingUnitMode);
  const isScaledUnit = convFactor > 1;

  const baseTierRate = pricingTier === 'wholesale' ? item.wholesalePrice : item.retailPrice;
  const tierRate = isScaledUnit ? round2(baseTierRate / convFactor) : baseTierRate;
  const rate =
    customRate !== undefined && Number.isFinite(customRate) && customRate >= 0
      ? round2(customRate)
      : tierRate;
  const grossLine = round2(safeQty * rate);
  const discountFactor = 1 - Math.min(100, Math.max(0, billDiscountPct)) / 100;
  const discountedGross = round2(grossLine * discountFactor);

  const effectiveGstRate = billingMode === 'non_gst' ? 0 : item.gstRate;

  let taxableAmount = discountedGross;
  let totalTax = 0;
  let lineTotal = discountedGross;

  if (billingMode === 'gst' && effectiveGstRate > 0) {
    if (taxMode === 'exclusive') {
      taxableAmount = discountedGross;
      totalTax = round2(taxableAmount * (effectiveGstRate / 100));
      lineTotal = round2(taxableAmount + totalTax);
    } else {
      // Tax-inclusive Indian retail pricing
      lineTotal = discountedGross;
      taxableAmount = round2(lineTotal / (1 + effectiveGstRate / 100));
      totalTax = round2(lineTotal - taxableAmount);
    }
  }

  const cgst = gstSupplyType === 'intra' ? round2(totalTax / 2) : 0;
  const sgst = gstSupplyType === 'intra' ? round2(totalTax - cgst) : 0;
  const igst = gstSupplyType === 'inter' ? totalTax : 0;

  const effectiveMrp = isScaledUnit ? round2(item.mrp / convFactor) : item.mrp;
  const mrpGross = round2(safeQty * effectiveMrp);
  const mrpSavings = round2(Math.max(0, mrpGross - lineTotal));

  // Snapshot unit cost at the moment of billing
  const unit_cost_at_sale = isScaledUnit ? round2(item.unitCost / convFactor) : item.unitCost;
  const lineCost = round2(safeQty * unit_cost_at_sale);
  const lineProfit = round2(lineTotal - lineCost);

  return {
    itemId: item.id,
    name: customName && customName.trim() ? customName.trim() : item.name,
    hsnCode: item.hsnCode,
    batchNo: item.batchNo,
    unit: activeUnit,
    unitConversionFactor: convFactor,
    serialNo,
    qty: safeQty,
    mrp: effectiveMrp,
    rate,
    unit_cost_at_sale,
    gstRate: effectiveGstRate,
    taxableAmount,
    cgst,
    sgst,
    igst,
    lineTotal,
    mrpSavings,
    lineProfit,
    customItemNote,
  };
}

export function computeBillSummary(
  lines: InvoiceLineItem[],
  rawGrossLinesTotal: number,
  billDiscountPct: number,
) {
  const subtotal = round2(lines.reduce((s, l) => s + l.taxableAmount, 0));
  const cgstTotal = round2(lines.reduce((s, l) => s + l.cgst, 0));
  const sgstTotal = round2(lines.reduce((s, l) => s + l.sgst, 0));
  const igstTotal = round2(lines.reduce((s, l) => s + l.igst, 0));
  const taxTotal = round2(cgstTotal + sgstTotal + igstTotal);
  const netPayableRaw = round2(lines.reduce((s, l) => s + l.lineTotal, 0));
  const discountFactor = Math.min(100, Math.max(0, billDiscountPct)) / 100;
  const billDiscountAmount = round2(Math.max(0, rawGrossLinesTotal * discountFactor));
  const grandTotal = Math.round(netPayableRaw);
  const roundOff = round2(grandTotal - netPayableRaw);
  const totalMrpSavings = round2(lines.reduce((s, l) => s + l.mrpSavings, 0));
  const totalCostOfGoods = round2(lines.reduce((s, l) => s + l.qty * l.unit_cost_at_sale, 0));
  const totalProfit = round2(grandTotal - totalCostOfGoods);

  return {
    subtotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    taxTotal,
    billDiscountPct,
    billDiscountAmount,
    roundOff,
    grandTotal,
    totalMrpSavings,
    totalCostOfGoods,
    totalProfit,
  };
}

export function buildUpiUri(shop: ShopSettings, amount: number, billRef: string): string {
  const pa = encodeURIComponent(shop.upiId.trim() || 'store@upi');
  const pn = encodeURIComponent(shop.name.trim() || 'Kirana Store');
  const am = Math.max(0, round2(amount)).toFixed(2);
  const tn = encodeURIComponent(`Bill ${billRef}`);
  return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=INR&tn=${tn}`;
}

export function buildWhatsAppLink(phone: string, message: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  const encoded = encodeURIComponent(message);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildSmsLink(phone: string, message: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  const encoded = encodeURIComponent(message);
  return digits ? `sms:${digits}?body=${encoded}` : `sms:?body=${encoded}`;
}

export function computeNextReminderDate(
  schedule: 'none' | 'weekly' | 'biweekly' | 'monthly',
  baseDateISO = todayISO(),
): string | undefined {
  if (schedule === 'none') return undefined;
  const d = new Date(`${baseDateISO}T00:00:00`);
  if (Number.isNaN(d.getTime())) return undefined;
  if (schedule === 'weekly') d.setDate(d.getDate() + 7);
  else if (schedule === 'biweekly') d.setDate(d.getDate() + 15);
  else if (schedule === 'monthly') d.setMonth(d.getMonth() + 1);
  return d.toISOString().slice(0, 10);
}

export function getPaidAmountFromSplit(sp: {
  cash?: number;
  upi?: number;
  card?: number;
  bank?: number;
  cheque?: number;
}): number {
  return round2(
    (sp.cash || 0) + (sp.upi || 0) + (sp.card || 0) + (sp.bank || 0) + (sp.cheque || 0),
  );
}

export function downloadCsvFile(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>,
): void {
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
