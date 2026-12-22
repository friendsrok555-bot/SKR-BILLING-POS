import {
  InventoryItem,
  MiraItemRule,
  MiraPurchaseMemory,
  MiraSupplierRule,
  Party,
  TaxMode,
  UnitType,
} from '../types/pos';

const VALID_UNITS: UnitType[] = ['PCS', 'PACK', 'BAG', 'KG', 'GM', 'LTR', 'ML', 'BOX'];
const VALID_GST = [0, 5, 12, 18, 28];

export function normalizeMiraKey(raw: string | undefined): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeUnitValue(raw: string | undefined, fallback: UnitType = 'PCS'): UnitType {
  const u = (raw || '').trim().toUpperCase();
  if (VALID_UNITS.includes(u as UnitType)) return u as UnitType;
  if (['PC', 'NOS', 'NO', 'UNIT', 'EACH', 'EA', 'BTL', 'BOTTLE'].includes(u)) return 'PCS';
  if (['PKT', 'PKTS', 'PACKET', 'POUCH'].includes(u)) return 'PACK';
  if (['BX', 'CASE', 'CS', 'CTN', 'CARTON'].includes(u)) return 'BOX';
  if (['KGS', 'KILO', 'KILOGRAM'].includes(u)) return 'KG';
  if (['G', 'GMS', 'GRAM', 'GRAMS'].includes(u)) return 'GM';
  if (['L', 'LT', 'LTRS', 'LITRE', 'LITER'].includes(u)) return 'LTR';
  if (['M', 'MLS', 'MILLILITRE'].includes(u)) return 'ML';
  if (['BAGS', 'SACK', 'BORI'].includes(u)) return 'BAG';
  return fallback;
}

export function normalizeGstValue(raw: unknown, fallback = 5): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  if (VALID_GST.includes(num)) return num;
  let closest = fallback;
  let bestDiff = Infinity;
  for (const g of VALID_GST) {
    const diff = Math.abs(g - num);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = g;
    }
  }
  return bestDiff <= 2 ? closest : fallback;
}

export interface MiraScannedItemRaw {
  rawName: string;
  name: string;
  matchedCatalogItemId?: string;
  hsnCode?: string;
  batchNo?: string;
  expiryDate?: string;
  qty: number;
  unit?: string;
  purchaseRate: number;
  discountPct?: number;
  mrp?: number;
  gstRate?: number;
  lineTotal?: number;
}

export interface MiraScanResultPayload {
  supplierName: string;
  supplierGstin?: string;
  supplierPhone?: string;
  supplierStateCode?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  taxMode?: TaxMode;
  billGrandTotal?: number;
  items: MiraScannedItemRaw[];
}

export interface AppliedMiraScanRow {
  itemId: string;
  name: string;
  hsnCode: string;
  batchNo: string;
  expiryDate: string;
  qty: number;
  unit: UnitType;
  purchaseRate: number;
  mrp: number;
  gstRate: number;
  discountPct: number;
  rawExtractedName: string;
  rawExtractedUnit: UnitType;
  rawExtractedQty: number;
  rawExtractedHsn: string;
  rawExtractedGst: number;
  memoryApplied: boolean;
  aiMatched: boolean;
}

export interface AppliedMiraScan {
  supplierId: string;
  customSupplierName: string;
  supplierGstin: string;
  stateCode: string;
  taxMode: TaxMode;
  invoiceNumber: string;
  invoiceDate: string;
  billGrandTotal: number;
  supplierMemoryApplied: boolean;
  memoryRulesUsedCount: number;
  rawSupplierName: string;
  rawSupplierGstin: string;
  rows: AppliedMiraScanRow[];
  appliedSupplierRuleId?: string;
  appliedItemRuleIds: string[];
}

export function applyMiraMemoryToScan(params: {
  scan: MiraScanResultPayload;
  suppliers: Party[];
  items: InventoryItem[];
  memory: MiraPurchaseMemory;
  defaultStateCode: string;
  fallbackTaxMode: TaxMode;
}): AppliedMiraScan {
  const { scan, suppliers, items, memory, defaultStateCode, fallbackTaxMode } = params;
  const rawSupName = (scan.supplierName || '').trim();
  const rawSupGstin = (scan.supplierGstin || '').trim().toUpperCase();
  const normSup = normalizeMiraKey(rawSupName);
  const appliedItemRuleIds: string[] = [];
  let memoryRulesUsedCount = 0;

  // 1. Check Mira supplier memory first
  const supRule = memory.supplierRules.find((r) => {
    if (rawSupGstin && r.supplierGstin && r.supplierGstin.toUpperCase() === rawSupGstin) {
      return true;
    }
    const ruleNorm = normalizeMiraKey(r.rawSupplierPattern);
    return Boolean(ruleNorm && normSup && (ruleNorm === normSup || normSup.includes(ruleNorm)));
  });

  let supplierId = '__custom__';
  let customSupplierName = rawSupName;
  let supplierGstin = rawSupGstin;
  let stateCode =
    rawSupGstin && /^\d{2}/.test(rawSupGstin)
      ? rawSupGstin.slice(0, 2)
      : scan.supplierStateCode && /^\d{2}$/.test(scan.supplierStateCode)
        ? scan.supplierStateCode
        : defaultStateCode;
  let taxMode: TaxMode = scan.taxMode === 'inclusive' ? 'inclusive' : fallbackTaxMode;
  let supplierMemoryApplied = false;

  if (supRule) {
    const rememberedParty = suppliers.find((s) => s.id === supRule.mappedSupplierId);
    if (rememberedParty) {
      supplierId = rememberedParty.id;
      customSupplierName = '';
      supplierGstin = rememberedParty.gstin || rawSupGstin;
      if (rememberedParty.stateCode) stateCode = rememberedParty.stateCode;
    } else if (supRule.mappedSupplierName) {
      customSupplierName = supRule.mappedSupplierName;
    }
    if (supRule.preferredTaxMode) {
      taxMode = supRule.preferredTaxMode;
    }
    if (supRule.stateCode) {
      stateCode = supRule.stateCode;
    }
    supplierMemoryApplied = true;
    memoryRulesUsedCount += 1;
  } else if (rawSupName || rawSupGstin) {
    const matchedSup = suppliers.find(
      (s) =>
        (rawSupGstin && s.gstin?.toUpperCase() === rawSupGstin) ||
        normalizeMiraKey(s.name) === normSup ||
        (normSup.length >= 4 &&
          (normalizeMiraKey(s.name).includes(normSup) ||
            normSup.includes(normalizeMiraKey(s.name)))),
    );
    if (matchedSup) {
      supplierId = matchedSup.id;
      customSupplierName = '';
      supplierGstin = matchedSup.gstin || rawSupGstin;
      if (matchedSup.stateCode) stateCode = matchedSup.stateCode;
    }
  }

  const supplierKey = rawSupGstin || normSup || supplierId;

  // 2. Map items using Mira Item Memory + Catalog matching
  const rows: AppliedMiraScanRow[] = (scan.items || []).map((raw) => {
    const rawExtractedName = (raw.rawName || raw.name || 'Unnamed Item').trim();
    const aiCleanName = (raw.name || rawExtractedName).trim();
    const normRaw = normalizeMiraKey(rawExtractedName);
    const normClean = normalizeMiraKey(aiCleanName);

    // Priority 1: supplier-scoped item memory, Priority 2: global item memory
    const matchedRule =
      memory.itemRules.find(
        (r) =>
          r.supplierKey &&
          supplierKey &&
          r.supplierKey === supplierKey &&
          (normalizeMiraKey(r.rawItemPattern) === normRaw ||
            normalizeMiraKey(r.rawItemPattern) === normClean),
      ) ||
      memory.itemRules.find(
        (r) =>
          !r.supplierKey &&
          (normalizeMiraKey(r.rawItemPattern) === normRaw ||
            normalizeMiraKey(r.rawItemPattern) === normClean),
      ) ||
      memory.itemRules.find(
        (r) =>
          normalizeMiraKey(r.rawItemPattern) === normRaw ||
          normalizeMiraKey(r.rawItemPattern) === normClean,
      );

    let catalogMatch: InventoryItem | undefined;
    if (matchedRule?.mappedItemId) {
      catalogMatch = items.find((it) => it.id === matchedRule.mappedItemId);
    }
    if (!catalogMatch && raw.matchedCatalogItemId) {
      catalogMatch = items.find((it) => it.id === raw.matchedCatalogItemId);
    }
    if (!catalogMatch) {
      catalogMatch = items.find((it) => {
        const itNorm = normalizeMiraKey(it.name);
        return (
          itNorm === normClean ||
          itNorm === normRaw ||
          (normClean.length >= 4 && (itNorm.includes(normClean) || normClean.includes(itNorm)))
        );
      });
    }

    const rawExtractedUnit = normalizeUnitValue(raw.unit, catalogMatch?.unit || 'PCS');
    const rawExtractedQty = Math.max(0.01, Number(raw.qty) || 1);
    const rawExtractedHsn = String(raw.hsnCode || catalogMatch?.hsnCode || '2106').trim();
    const rawExtractedGst = normalizeGstValue(raw.gstRate, catalogMatch?.gstRate ?? 5);

    const multiplier = matchedRule?.qtyMultiplier && matchedRule.qtyMultiplier > 0 ? matchedRule.qtyMultiplier : 1;
    const finalQty = Math.max(0.01, Number((rawExtractedQty * multiplier).toFixed(3)));
    const finalRate =
      multiplier !== 1 && Number(raw.purchaseRate) > 0
        ? Number((Number(raw.purchaseRate) / multiplier).toFixed(2))
        : Math.max(0, Number(raw.purchaseRate) || 0);

    const finalUnit = matchedRule?.unit || catalogMatch?.unit || rawExtractedUnit;
    const finalName = matchedRule?.mappedItemName || catalogMatch?.name || aiCleanName;
    const finalHsn = matchedRule?.hsnCode || raw.hsnCode || catalogMatch?.hsnCode || '2106';
    const finalGst =
      matchedRule?.gstRate !== undefined
        ? normalizeGstValue(matchedRule.gstRate, 5)
        : normalizeGstValue(raw.gstRate, catalogMatch?.gstRate ?? 5);
    const finalMrp = Math.max(
      0,
      Number(raw.mrp) || catalogMatch?.mrp || Math.round(finalRate * 1.2),
    );

    const memoryApplied = Boolean(matchedRule);
    if (matchedRule) {
      appliedItemRuleIds.push(matchedRule.id);
      memoryRulesUsedCount += 1;
    }

    return {
      itemId: catalogMatch?.id || '',
      name: finalName,
      hsnCode: String(finalHsn || '2106'),
      batchNo: String(raw.batchNo || catalogMatch?.batchNo || 'SCAN-01'),
      expiryDate:
        typeof raw.expiryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.expiryDate)
          ? raw.expiryDate
          : catalogMatch?.expiryDate || '2027-12-31',
      qty: finalQty,
      unit: finalUnit,
      purchaseRate: finalRate,
      mrp: finalMrp,
      gstRate: finalGst,
      discountPct: Math.min(100, Math.max(0, Number(raw.discountPct) || 0)),
      rawExtractedName,
      rawExtractedUnit,
      rawExtractedQty,
      rawExtractedHsn,
      rawExtractedGst,
      memoryApplied,
      aiMatched: Boolean(catalogMatch),
    };
  });

  return {
    supplierId,
    customSupplierName,
    supplierGstin,
    stateCode,
    taxMode,
    invoiceNumber: (scan.invoiceNumber || '').trim(),
    invoiceDate:
      scan.invoiceDate && /^\d{4}-\d{2}-\d{2}$/.test(scan.invoiceDate) ? scan.invoiceDate : '',
    billGrandTotal: Math.max(0, Number(scan.billGrandTotal) || 0),
    supplierMemoryApplied,
    memoryRulesUsedCount,
    rawSupplierName: rawSupName,
    rawSupplierGstin: rawSupGstin,
    rows,
    appliedSupplierRuleId: supRule?.id,
    appliedItemRuleIds,
  };
}

export interface MiraCorrectionBatch {
  supplierRule?: Omit<MiraSupplierRule, 'id' | 'appliedCount' | 'updatedAt'>;
  itemRules: Array<Omit<MiraItemRule, 'id' | 'appliedCount' | 'updatedAt'>>;
}

export function extractMiraCorrections(params: {
  snapshot: AppliedMiraScan;
  finalSupplierId: string;
  finalSupplierName: string;
  finalSupplierGstin: string;
  finalStateCode: string;
  finalTaxMode: TaxMode;
  finalRows: Array<{
    itemId?: string;
    name: string;
    hsnCode: string;
    unit: UnitType;
    qty: number;
    gstRate: number;
    rawExtractedName?: string;
    rawExtractedUnit?: UnitType;
    rawExtractedQty?: number;
    rawExtractedHsn?: string;
    rawExtractedGst?: number;
  }>;
}): MiraCorrectionBatch {
  const {
    snapshot,
    finalSupplierId,
    finalSupplierName,
    finalSupplierGstin,
    finalStateCode,
    finalTaxMode,
    finalRows,
  } = params;

  const supplierChanged =
    Boolean(snapshot.rawSupplierName) &&
    (finalSupplierId !== snapshot.supplierId ||
      finalTaxMode !== snapshot.taxMode ||
      finalStateCode !== snapshot.stateCode ||
      (finalSupplierName &&
        normalizeMiraKey(finalSupplierName) !== normalizeMiraKey(snapshot.rawSupplierName)));

  const supplierRule: MiraCorrectionBatch['supplierRule'] = supplierChanged
    ? {
        rawSupplierPattern: snapshot.rawSupplierName,
        supplierGstin: finalSupplierGstin || snapshot.rawSupplierGstin || undefined,
        mappedSupplierId: finalSupplierId,
        mappedSupplierName: finalSupplierName,
        preferredTaxMode: finalTaxMode,
        stateCode: finalStateCode,
      }
    : undefined;

  const supplierKey =
    finalSupplierGstin ||
    snapshot.rawSupplierGstin ||
    normalizeMiraKey(snapshot.rawSupplierName) ||
    finalSupplierId;

  const itemRules: MiraCorrectionBatch['itemRules'] = [];
  finalRows.forEach((row, idx) => {
    const baseRow = snapshot.rows[idx];
    const rawPattern = (row.rawExtractedName || baseRow?.rawExtractedName || '').trim();
    if (!rawPattern) return;

    const origName = baseRow?.name || rawPattern;
    const origHsn = row.rawExtractedHsn || baseRow?.hsnCode || '';
    const origGst = row.rawExtractedGst ?? baseRow?.gstRate ?? 5;
    const origUnit = row.rawExtractedUnit || baseRow?.unit || 'PCS';
    const origQty = row.rawExtractedQty || baseRow?.qty || 1;
    const origItemId = baseRow?.itemId || '';

    const changed =
      (row.itemId && row.itemId !== origItemId) ||
      normalizeMiraKey(row.name) !== normalizeMiraKey(origName) ||
      row.hsnCode.trim() !== origHsn.trim() ||
      Number(row.gstRate) !== Number(origGst) ||
      row.unit !== origUnit ||
      Math.abs(Number(row.qty) - Number(origQty)) > 0.001;

    if (!changed) return;

    const qtyMultiplier =
      origQty > 0 && row.unit !== origUnit && row.qty > origQty
        ? Number((row.qty / origQty).toFixed(3))
        : undefined;

    itemRules.push({
      rawItemPattern: rawPattern,
      supplierKey: supplierKey || undefined,
      mappedItemId: row.itemId || undefined,
      mappedItemName: row.name.trim(),
      hsnCode: row.hsnCode.trim() || undefined,
      gstRate: Number(row.gstRate),
      unit: row.unit,
      qtyMultiplier,
    });
  });

  return { supplierRule, itemRules };
}
