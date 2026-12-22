import * as XLSX from 'xlsx';
import { CustomerSegment, InventoryItem, Party, PartyKind, UnitType } from '../types/pos';
import { round2 } from './posMath';

const VALID_UNITS: UnitType[] = ['PCS', 'PACK', 'BAG', 'KG', 'GM', 'LTR', 'ML', 'BOX'];

const UNIT_SYNONYMS: Record<string, UnitType> = {
  PCS: 'PCS',
  PC: 'PCS',
  PIECE: 'PCS',
  PIECES: 'PCS',
  NOS: 'PCS',
  NO: 'PCS',
  NUMBER: 'PCS',
  NUMBERS: 'PCS',
  UNIT: 'PCS',
  UNITS: 'PCS',
  UNT: 'PCS',
  EA: 'PCS',
  EACH: 'PCS',
  BTL: 'PCS',
  BOTTLE: 'PCS',
  BOTTLES: 'PCS',
  TIN: 'PCS',
  JAR: 'PCS',
  CAN: 'PCS',
  PACK: 'PACK',
  PAC: 'PACK',
  PACKS: 'PACK',
  PKT: 'PACK',
  PKTS: 'PACK',
  PACKET: 'PACK',
  PACKETS: 'PACK',
  POUCH: 'PACK',
  STRIP: 'PACK',
  STRIPS: 'PACK',
  SACHET: 'PACK',
  BAG: 'BAG',
  BAGS: 'BAG',
  SACK: 'BAG',
  BORI: 'BAG',
  KG: 'KG',
  KGS: 'KG',
  KILO: 'KG',
  KILOS: 'KG',
  KILOGRAM: 'KG',
  KILOGRAMS: 'KG',
  GM: 'GM',
  GMS: 'GM',
  G: 'GM',
  GRAM: 'GM',
  GRAMS: 'GM',
  LTR: 'LTR',
  LTRS: 'LTR',
  L: 'LTR',
  LITER: 'LTR',
  LITERS: 'LTR',
  LITRE: 'LTR',
  LITRES: 'LTR',
  ML: 'ML',
  MLS: 'ML',
  MILLILITER: 'ML',
  MILLILITRE: 'ML',
  BOX: 'BOX',
  BOXES: 'BOX',
  BX: 'BOX',
  CARTON: 'BOX',
  CTN: 'BOX',
  CASE: 'BOX',
  DOZEN: 'BOX',
  DZ: 'BOX',
  DOZ: 'BOX',
};

const ITEM_NAME_HEADERS = [
  'name',
  'itemname',
  'productname',
  'item',
  'product',
  'title',
  'particulars',
  'itemtitle',
  'stockitem',
  'goods',
  'materialname',
  'description',
  'itemdescription',
];

const ITEM_SIGNAL_HEADERS = new Set([
  ...ITEM_NAME_HEADERS,
  'sku',
  'itemcode',
  'code',
  'barcode',
  'barcodeno',
  'hsn',
  'hsncode',
  'category',
  'unit',
  'baseunit',
  'uom',
  'mrp',
  'retailprice',
  'saleprice',
  'sellingprice',
  'salerate',
  'price',
  'rate',
  'wholesaleprice',
  'purchasecost',
  'purchaseprice',
  'costprice',
  'stockqty',
  'stock',
  'qty',
  'quantity',
  'openingstock',
  'openingstockquantity',
  'currentstock',
  'closingstock',
  'gstpercent',
  'gstrate',
  'taxrate',
]);

const PARTY_NAME_HEADERS = [
  'name',
  'partyname',
  'customername',
  'suppliername',
  'ledgername',
  'clientname',
  'vendorname',
];

const PARTY_SIGNAL_HEADERS = new Set([
  ...PARTY_NAME_HEADERS,
  'phone',
  'mobile',
  'contact',
  'gstin',
  'gstno',
  'openingbalance',
  'balance',
  'creditlimit',
  'kind',
  'partytype',
  'address',
]);

function normalizeHeader(key: string): string {
  return String(key || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function cellToString(val: unknown): string {
  if (val === undefined || val === null) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  return String(val).trim();
}

function getField(row: Record<string, unknown>, candidates: string[]): string {
  const map = new Map<string, unknown>();
  for (const [k, v] of Object.entries(row)) {
    const nk = normalizeHeader(k);
    if (!nk) continue;
    if (!map.has(nk) || cellToString(map.get(nk)) === '') {
      map.set(nk, v);
    }
  }
  for (const cand of candidates) {
    const val = map.get(normalizeHeader(cand));
    const str = cellToString(val);
    if (str !== '') {
      return str;
    }
  }
  return '';
}

function toNum(val: string, fallback = 0): number {
  if (!val) return fallback;
  const trimmed = val.trim();
  if (!trimmed) return fallback;
  const lower = trimmed.toLowerCase();
  if (lower === 'exempt' || lower === 'nil' || lower === 'none' || lower === 'na' || lower === 'n/a') {
    return 0;
  }
  const noCommas = trimmed.replace(/,/g, '');
  const direct = Number(noCommas.replace(/[₹%\s]/g, ''));
  if (Number.isFinite(direct)) return direct;
  const match = noCommas.match(/-?\d+(?:\.\d+)?/);
  if (match) {
    const extracted = Number(match[0]);
    if (Number.isFinite(extracted)) return extracted;
  }
  return fallback;
}

function toUnit(val: string, fallback: UnitType = 'PCS'): UnitType {
  const clean = val.trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (!clean) return fallback;
  if (UNIT_SYNONYMS[clean]) return UNIT_SYNONYMS[clean];
  if (VALID_UNITS.includes(clean as UnitType)) return clean as UnitType;
  return fallback;
}

function parseExcelDate(val: string, fallback: string): string {
  const clean = val.trim();
  if (!clean) return fallback;
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  // Handle numeric Excel serial dates (roughly years 1954–2119)
  if (/^\d{5}(?:\.\d+)?$/.test(clean)) {
    const serial = Number(clean);
    if (serial >= 20000 && serial <= 80000 && XLSX.SSF?.parse_date_code) {
      const parsed = XLSX.SSF.parse_date_code(serial);
      if (parsed && parsed.y && parsed.m && parsed.d) {
        const y = String(parsed.y).padStart(4, '0');
        const m = String(parsed.m).padStart(2, '0');
        const d = String(parsed.d).padStart(2, '0');
        return `${y}-${m}-${d}`;
      }
    }
  }
  // Handle DD/MM/YYYY or DD-MM-YYYY
  const dmy = clean.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    if (Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31) {
      return `${year}-${month}-${day}`;
    }
  }
  return clean;
}

function extractSheetTable(
  sheet: XLSX.WorkSheet,
  nameHeaders: string[],
  signalHeaders: Set<string>,
): {
  headerRowIndex: number;
  headers: string[];
  rows: Array<{ excelRowNum: number; record: Record<string, unknown> }>;
  score: number;
} {
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: true,
  });
  if (!Array.isArray(matrix) || matrix.length === 0) {
    return { headerRowIndex: 0, headers: [], rows: [], score: 0 };
  }

  const nameSet = new Set(nameHeaders.map(normalizeHeader));
  let bestRowIdx = -1;
  let bestScore = -1;

  const scanLimit = Math.min(matrix.length, 35);
  for (let r = 0; r < scanLimit; r++) {
    const cells = Array.isArray(matrix[r]) ? matrix[r] : [];
    const normalized = cells.map((c) => normalizeHeader(cellToString(c))).filter(Boolean);
    if (normalized.length === 0) continue;
    const hasNameCol = normalized.some((h) => nameSet.has(h));
    let signalCount = 0;
    for (const h of normalized) {
      if (signalHeaders.has(h)) signalCount += 1;
    }
    const score = signalCount + (hasNameCol ? 5 : 0);
    if (hasNameCol && score > bestScore) {
      bestScore = score;
      bestRowIdx = r;
    } else if (bestRowIdx === -1 && signalCount >= 2 && score > bestScore) {
      bestScore = score;
      bestRowIdx = r;
    }
  }

  if (bestRowIdx < 0) {
    bestRowIdx = matrix.findIndex(
      (row) => Array.isArray(row) && row.some((cell) => cellToString(cell) !== ''),
    );
    if (bestRowIdx < 0) {
      return { headerRowIndex: 0, headers: [], rows: [], score: 0 };
    }
    bestScore = 0;
  }

  const rawHeaderRow = Array.isArray(matrix[bestRowIdx]) ? matrix[bestRowIdx] : [];
  const usedHeaders = new Map<string, number>();
  const headers = rawHeaderRow.map((cell, colIdx) => {
    const base = cellToString(cell) || `Col_${colIdx + 1}`;
    const count = usedHeaders.get(base) || 0;
    usedHeaders.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });

  const rows: Array<{ excelRowNum: number; record: Record<string, unknown> }> = [];
  for (let r = bestRowIdx + 1; r < matrix.length; r++) {
    const rawCells = Array.isArray(matrix[r]) ? matrix[r] : [];
    const hasAnyData = rawCells.some((c) => cellToString(c) !== '');
    if (!hasAnyData) continue;

    const record: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c++) {
      record[headers[c]] = rawCells[c] ?? '';
    }
    rows.push({ excelRowNum: r + 1, record });
  }

  return {
    headerRowIndex: bestRowIdx,
    headers: headers.filter((h) => !h.startsWith('Col_')),
    rows,
    score: bestScore,
  };
}

export function downloadItemsExcelTemplate() {
  const rows = [
    {
      Name: 'Fortune Sunlite Refined Oil 1L',
      Aliases: 'tel, cooking oil',
      SKU: 'SKU-OIL-1L',
      Barcode: '',
      HSN: '1512',
      Category: 'Edible Oil',
      Unit: 'PACK',
      SecondaryUnit: '',
      ConversionRate: 1,
      GSTPercent: 5,
      MRP: 165,
      RetailPrice: 148,
      WholesalePrice: 138,
      PurchaseCost: 129,
      StockQty: 40,
      LowStockAlert: 10,
      BatchNo: 'B-2601',
      ExpiryDate: '2027-08-30',
      Location: 'Rack A1',
    },
    {
      Name: 'Parle-G Gold Biscuits 100g (Box)',
      Aliases: 'biscuit, parle',
      SKU: 'SKU-PRL-BOX',
      Barcode: '',
      HSN: '1905',
      Category: 'Snacks',
      Unit: 'BOX',
      SecondaryUnit: 'PCS',
      ConversionRate: 24,
      GSTPercent: 18,
      MRP: 240,
      RetailPrice: 228,
      WholesalePrice: 210,
      PurchaseCost: 192,
      StockQty: 12,
      LowStockAlert: 4,
      BatchNo: 'B-PG-02',
      ExpiryDate: '2027-05-15',
      Location: 'Rack B2',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'ItemsTemplate');
  XLSX.writeFile(wb, 'KiranaSetu_Items_Import_Template.xlsx');
}

export function downloadPartiesExcelTemplate() {
  const rows = [
    {
      Kind: 'customer',
      Name: 'Shree Ganesh Super Market',
      Phone: '9822011223',
      GSTIN: '27AABCS1429B1ZN',
      StateCode: '27',
      Segment: 'wholesale',
      GroupName: 'B2B Retailers',
      OpeningBalance: 4500,
      CreditLimit: 25000,
      Address: 'Station Road, Pune',
    },
    {
      Kind: 'supplier',
      Name: 'Mahalaxmi FMCG Distributors',
      Phone: '9811223344',
      GSTIN: '27AAACM9876D1Z5',
      StateCode: '27',
      Segment: 'wholesale',
      GroupName: 'FMCG Wholesalers',
      OpeningBalance: -12000,
      CreditLimit: 100000,
      Address: 'Market Yard, Pune',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'PartiesTemplate');
  XLSX.writeFile(wb, 'KiranaSetu_Parties_Import_Template.xlsx');
}

export function parseItemsSpreadsheet(buffer: ArrayBuffer): {
  items: Array<Omit<InventoryItem, 'id'>>;
  skippedRows: number;
  warnings: string[];
  detectedSheet?: string;
  detectedHeaders?: string[];
} {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: false });
  if (!wb.SheetNames || wb.SheetNames.length === 0) {
    return { items: [], skippedRows: 0, warnings: ['Workbook has no sheets.'] };
  }

  const sheetTables = wb.SheetNames.map((sheetName) => ({
    sheetName,
    table: extractSheetTable(wb.Sheets[sheetName], ITEM_NAME_HEADERS, ITEM_SIGNAL_HEADERS),
  }));

  const qualifiedTables = sheetTables.filter((s) => s.table.score >= 6 && s.table.rows.length > 0);
  const selectedTables =
    qualifiedTables.length > 0
      ? qualifiedTables
      : [
          sheetTables.reduce((best, cur) =>
            cur.table.score > best.table.score ||
            (cur.table.score === best.table.score && cur.table.rows.length > best.table.rows.length)
              ? cur
              : best,
          ),
        ];

  const primaryTable = selectedTables[0];
  const bestSheetName =
    selectedTables.length > 1
      ? `${selectedTables.length} sheets (${selectedTables.map((s) => s.sheetName).join(', ')})`
      : primaryTable.sheetName;
  const bestTable = {
    headers: primaryTable.table.headers,
    rows: selectedTables.flatMap((s) => s.table.rows),
  };

  const items: Array<Omit<InventoryItem, 'id'>> = [];
  const warnings: string[] = [];
  let skippedRows = 0;

  bestTable.rows.forEach(({ excelRowNum, record }, idx) => {
    const name = getField(record, ITEM_NAME_HEADERS);
    if (!name) {
      skippedRows += 1;
      if (warnings.length < 40) {
        warnings.push(`Row ${excelRowNum}: skipped because Item Name is empty.`);
      }
      return;
    }

    const nameNorm = normalizeHeader(name);
    if (nameNorm === 'total' || nameNorm === 'grandtotal' || nameNorm === 'subtotal') {
      skippedRows += 1;
      return;
    }

    const retailPrice = round2(
      Math.max(
        0,
        toNum(
          getField(record, [
            'retailprice',
            'saleprice',
            'sellingprice',
            'salerate',
            'sellingrate',
            'price',
            'rate',
            'sp',
            'atprice',
            'unitprice',
            'baseprice',
            'salesprice',
          ]),
          0,
        ),
      ),
    );
    const mrpRaw = round2(
      Math.max(
        0,
        toNum(
          getField(record, ['mrp', 'maxretailprice', 'maximumretailprice', 'mrprate', 'printedprice']),
          retailPrice,
        ),
      ),
    );
    const wholesalePrice = round2(
      Math.max(
        0,
        toNum(
          getField(record, [
            'wholesaleprice',
            'wsprice',
            'wholesalerate',
            'wsrate',
            'bulkprice',
            'dealerprice',
          ]),
          retailPrice,
        ),
      ),
    );
    const unitCost = round2(
      Math.max(
        0,
        toNum(
          getField(record, [
            'purchasecost',
            'unitcost',
            'cost',
            'purchaseprice',
            'costprice',
            'purchaserate',
            'buyingprice',
            'landingcost',
            'cp',
            'rateofpurchase',
          ]),
          0,
        ),
      ),
    );
    const unit = toUnit(
      getField(record, ['unit', 'primaryunit', 'baseunit', 'uom', 'unitname', 'measuringunit', 'qtyunit']),
      'PCS',
    );
    const secRaw = getField(record, [
      'secondaryunit',
      'secunit',
      'altunit',
      'alternateunit',
      'subunit',
    ]);
    const secondaryUnit = secRaw ? toUnit(secRaw, unit) : undefined;
    const convRate = round2(
      toNum(
        getField(record, ['conversionrate', 'conv', 'conversion', 'packqty', 'unitconversion', 'qtyperpack']),
        1,
      ),
    );
    const effectiveRetail = retailPrice > 0 ? retailPrice : mrpRaw;
    const gstRaw = getField(record, [
      'gstpercent',
      'gstrate',
      'gst',
      'tax',
      'taxrate',
      'taxpercent',
      'taxpercentage',
      'gstpercentage',
      'igst',
      'igstrate',
      'slab',
    ]);
    const gstRate = Math.max(0, Math.min(28, toNum(gstRaw, 0)));

    const stockQty = round2(
      Math.max(
        0,
        toNum(
          getField(record, [
            'stockqty',
            'stock',
            'qty',
            'quantity',
            'openingstock',
            'openingstockquantity',
            'openingqty',
            'currentstock',
            'closingstock',
            'availableqty',
            'availablestock',
            'stockinhand',
            'closingqty',
            'balanceqty',
            'physicalstock',
          ]),
          0,
        ),
      ),
    );

    const lowStockThreshold = round2(
      Math.max(
        0,
        toNum(
          getField(record, [
            'lowstockalert',
            'lowstockthreshold',
            'minstock',
            'minimumstock',
            'minimumstockquantity',
            'minstockquantity',
            'minqty',
            'reorder',
            'reorderlevel',
            'minlevel',
          ]),
          10,
        ),
      ),
    );

    const expiryDate = parseExcelDate(
      getField(record, ['expirydate', 'expiry', 'expdate', 'exp', 'bestbefore']),
      '2027-12-31',
    );
    const mfgDateRaw = getField(record, ['mfgdate', 'manufacturingdate', 'mfg']);
    const mfgDate = mfgDateRaw ? parseExcelDate(mfgDateRaw, '') : undefined;

    items.push({
      name,
      aliases: getField(record, [
        'aliases',
        'alias',
        'regionalname',
        'localname',
        'shortname',
        'alternatename',
      ]),
      sku:
        getField(record, ['sku', 'itemcode', 'code', 'productcode', 'partno', 'skucode']) ||
        `SKU-${1000 + idx}`,
      // Barcodes are only stored when explicitly present in the spreadsheet
      barcode: getField(record, ['barcode', 'barcodeno', 'ean', 'ean13', 'upc', 'gtin', 'scancode']),
      hsnCode: getField(record, ['hsn', 'hsncode', 'hsnsac', 'sac', 'saccode']) || '2106',
      category:
        getField(record, ['category', 'itemcategory', 'group', 'itemgroup', 'dept', 'department', 'brand']) ||
        'General',
      unit,
      secondaryUnit: secondaryUnit && secondaryUnit !== unit && convRate > 1 ? secondaryUnit : undefined,
      conversionRate: secondaryUnit && secondaryUnit !== unit && convRate > 1 ? convRate : undefined,
      gstRate,
      mrp: Math.max(mrpRaw, effectiveRetail),
      retailPrice: effectiveRetail,
      wholesalePrice: wholesalePrice || effectiveRetail,
      unitCost,
      stockQty,
      lowStockThreshold,
      batchNo: getField(record, ['batchno', 'batch', 'batchnumber', 'lotno']) || 'B-01',
      mfgDate: mfgDate || undefined,
      expiryDate,
      location:
        getField(record, ['location', 'itemlocation', 'rack', 'rackno', 'bin', 'shelf']) || undefined,
    });
  });

  if (items.length === 0 && bestTable.headers.length > 0) {
    warnings.unshift(
      `No "Item Name" column matched on sheet "${bestSheetName}". Found headers: ${bestTable.headers.slice(0, 8).join(', ')}`,
    );
  }

  return {
    items,
    skippedRows,
    warnings,
    detectedSheet: bestSheetName,
    detectedHeaders: bestTable.headers,
  };
}

/**
 * Parses pasted multi-line item text (CSV / TSV / "Item Name, Price, Stock, Unit, MRP").
 * Supports pasting rows directly from Excel, Google Sheets, or typed lines.
 */
export function parseItemsText(rawText: string): {
  items: Array<Omit<InventoryItem, 'id'>>;
  skippedRows: number;
  warnings: string[];
} {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { items: [], skippedRows: 0, warnings: ['Paste at least one item row.'] };
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { items: [], skippedRows: 0, warnings: ['No non-empty lines found.'] };
  }

  // If the first line looks like a header row, route it through XLSX CSV/TSV parser
  const firstDelimiter = lines[0].includes('\t') ? '\t' : ',';
  const firstCells = lines[0].split(firstDelimiter).map((c) => normalizeHeader(c));
  const looksLikeHeader = firstCells.some((c) => ITEM_NAME_HEADERS.includes(c));
  if (looksLikeHeader) {
    const csvText = lines
      .map((l) =>
        firstDelimiter === '\t'
          ? l
              .split('\t')
              .map((cell) => `"${cell.replace(/"/g, '""')}"`)
              .join(',')
          : l,
      )
      .join('\n');
    const encoded = new TextEncoder().encode(csvText);
    const parsed = parseItemsSpreadsheet(encoded.buffer);
    return {
      items: parsed.items,
      skippedRows: parsed.skippedRows,
      warnings: parsed.warnings,
    };
  }

  const items: Array<Omit<InventoryItem, 'id'>> = [];
  const warnings: string[] = [];
  let skippedRows = 0;

  lines.forEach((line, idx) => {
    const delim = line.includes('\t') ? '\t' : line.includes('|') ? '|' : ',';
    const parts = line.split(delim).map((p) => p.trim());
    const name = parts[0] || '';
    if (!name) {
      skippedRows += 1;
      warnings.push(`Line ${idx + 1}: skipped because item name is empty.`);
      return;
    }

    const retailPrice = round2(Math.max(0, toNum(parts[1] || '', 0)));
    const stockQty = round2(Math.max(0, toNum(parts[2] || '', 0)));
    const unit = toUnit(parts[3] || '', 'PCS');
    const mrp = round2(Math.max(retailPrice, toNum(parts[4] || '', retailPrice)));
    const category = parts[5]?.trim() || 'General';
    const barcode = parts[6]?.trim() || '';

    items.push({
      name,
      aliases: '',
      sku: `SKU-${1000 + idx}`,
      barcode,
      hsnCode: '2106',
      category,
      unit,
      gstRate: 0,
      mrp,
      retailPrice,
      wholesalePrice: retailPrice,
      unitCost: 0,
      stockQty,
      lowStockThreshold: 10,
      batchNo: 'B-01',
      expiryDate: '2027-12-31',
    });
  });

  return { items, skippedRows, warnings };
}

export function parsePartiesSpreadsheet(buffer: ArrayBuffer): {
  parties: Array<Omit<Party, 'id'>>;
  skippedRows: number;
  warnings: string[];
  detectedSheet?: string;
} {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: false });
  if (!wb.SheetNames || wb.SheetNames.length === 0) {
    return { parties: [], skippedRows: 0, warnings: ['Workbook has no sheets.'] };
  }

  let bestSheetName = wb.SheetNames[0];
  let bestTable = extractSheetTable(
    wb.Sheets[bestSheetName],
    PARTY_NAME_HEADERS,
    PARTY_SIGNAL_HEADERS,
  );

  for (let s = 1; s < wb.SheetNames.length; s++) {
    const candidateName = wb.SheetNames[s];
    const candidateTable = extractSheetTable(
      wb.Sheets[candidateName],
      PARTY_NAME_HEADERS,
      PARTY_SIGNAL_HEADERS,
    );
    if (candidateTable.score > bestTable.score) {
      bestSheetName = candidateName;
      bestTable = candidateTable;
    }
  }

  const parties: Array<Omit<Party, 'id'>> = [];
  const warnings: string[] = [];
  let skippedRows = 0;

  bestTable.rows.forEach(({ excelRowNum, record }) => {
    const name = getField(record, PARTY_NAME_HEADERS);
    if (!name) {
      skippedRows += 1;
      if (warnings.length < 40) {
        warnings.push(`Row ${excelRowNum}: skipped because Party Name is empty.`);
      }
      return;
    }

    const kindRaw = getField(record, ['kind', 'type', 'partytype']).toLowerCase();
    const kind: PartyKind =
      kindRaw.includes('sup') || kindRaw.includes('vendor') ? 'supplier' : 'customer';
    const segRaw = getField(record, ['segment', 'tier']).toLowerCase();
    const segment: CustomerSegment =
      segRaw === 'wholesale' ? 'wholesale' : segRaw === 'udhar' ? 'udhar' : 'retail';
    const openingBalance = round2(
      toNum(getField(record, ['openingbalance', 'balance', 'opening']), 0),
    );
    const stateCodeRaw = getField(record, ['statecode', 'state']).replace(/\D/g, '').slice(0, 2);

    parties.push({
      kind,
      segment,
      groupName:
        getField(record, ['groupname', 'group']) || (kind === 'supplier' ? 'Suppliers' : 'Regular'),
      name,
      phone: getField(record, ['phone', 'mobile', 'contact', 'phoneno', 'mobileno']) || '',
      gstin: getField(record, ['gstin', 'gstno', 'gst']).toUpperCase() || undefined,
      stateCode: stateCodeRaw.length === 2 ? stateCodeRaw : '27',
      address: getField(record, ['address', 'city', 'location']) || undefined,
      openingBalance,
      currentBalance: openingBalance,
      creditLimit: round2(toNum(getField(record, ['creditlimit', 'limit']), 10000)),
      loyaltyPoints: 0,
    });
  });

  if (parties.length === 0 && bestTable.headers.length > 0) {
    warnings.unshift(
      `No "Party Name" column matched on sheet "${bestSheetName}". Found headers: ${bestTable.headers.slice(0, 8).join(', ')}`,
    );
  }

  return { parties, skippedRows, warnings, detectedSheet: bestSheetName };
}
