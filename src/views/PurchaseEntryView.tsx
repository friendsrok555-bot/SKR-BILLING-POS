import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Brain,
  Camera,
  CheckCircle2,
  ChevronDown,
  ClipboardPaste,
  Eye,
  EyeOff,
  FileText,
  IndianRupee,
  Loader2,
  Plus,
  Save,
  ScanLine,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { usePosStore } from '../contexts/PosStoreContext';
import { useColorTheme } from '../contexts/ThemeContext';
import { InventoryItem, PurchaseDocType, PurchaseLineItem, TaxMode, UnitType } from '../types/pos';
import { formatINR, getAllUnits, round2, todayISO } from '../utils/posMath';
import { AddItemModal } from '../components/AddItemModal';
import { MiraCameraCaptureModal } from '../components/MiraCameraCaptureModal';
import { MiraMemoryModal } from '../components/MiraMemoryModal';
import { MobilePurchaseView } from '../components/MobilePurchaseView';
import {
  AppliedMiraScan,
  applyMiraMemoryToScan,
  extractMiraCorrections,
  MiraScanResultPayload,
} from '../utils/miraPurchaseMemory';
import { extractImageFromClipboardData } from '../utils/productImages';

const GST_RATES = [0, 5, 12, 18, 28];

const INDIAN_STATES: Array<{ code: string; name: string }> = [
  { code: '27', name: 'Maharashtra' },
  { code: '07', name: 'Delhi' },
  { code: '24', name: 'Gujarat' },
  { code: '29', name: 'Karnataka' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '06', name: 'Haryana' },
  { code: '08', name: 'Rajasthan' },
  { code: '19', name: 'West Bengal' },
  { code: '36', name: 'Telangana' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '32', name: 'Kerala' },
];

type PurchaseTab = PurchaseDocType | 'payment_out';

interface EditablePurchaseRow extends PurchaseLineItem {
  discountPct: number;
  rawExtractedName?: string;
  rawExtractedUnit?: UnitType;
  rawExtractedQty?: number;
  rawExtractedHsn?: string;
  rawExtractedGst?: number;
  memoryApplied?: boolean;
}

interface PurchaseEntryViewProps {
  initialOpenScan?: boolean;
  onConsumedInitialScan?: () => void;
  onClose?: () => void;
}

function emptyRow(): EditablePurchaseRow {
  return {
    itemId: '',
    name: '',
    hsnCode: '2106',
    batchNo: 'NEW-01',
    expiryDate: '2027-12-31',
    qty: 1,
    unit: 'PCS',
    purchaseRate: 0,
    mrp: 0,
    gstRate: 5,
    discountPct: 0,
    lineTotal: 0,
  };
}

function calcPurchaseRowMetrics(
  qty: number,
  rate: number,
  discountPct: number,
  gstRate: number,
  taxMode: TaxMode,
) {
  const q = Math.max(0, Number(qty) || 0);
  const r = Math.max(0, Number(rate) || 0);
  const dPct = Math.min(100, Math.max(0, Number(discountPct) || 0));
  const g = Math.max(0, Number(gstRate) || 0);

  const gross = round2(q * r);
  const discountAmount = round2(gross * (dPct / 100));
  const netBase = round2(gross - discountAmount);

  if (taxMode === 'inclusive') {
    const lineTotal = netBase;
    const taxable = g > 0 ? round2(lineTotal / (1 + g / 100)) : lineTotal;
    const taxAmount = round2(lineTotal - taxable);
    return { taxable, discountAmount, taxAmount, lineTotal };
  }
  const taxAmount = round2(netBase * (g / 100));
  const lineTotal = round2(netBase + taxAmount);
  return { taxable: netBase, discountAmount, taxAmount, lineTotal };
}

async function prepareBillFileForScan(
  file: Blob,
  fileName?: string,
): Promise<{ dataUrl: string; base64: string; mimeType: string; isPdf: boolean }> {
  const rawType = (file.type || '').toLowerCase();
  const isPdf = rawType === 'application/pdf' || Boolean(fileName?.toLowerCase().endsWith('.pdf'));

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected purchase bill file.'));
    reader.readAsDataURL(file);
  });

  if (isPdf) {
    if (file.size > 6 * 1024 * 1024) {
      throw new Error('PDF exceeds 6 MB limit. Please upload a smaller PDF or take a photo of the bill.');
    }
    const commaIdx = dataUrl.indexOf(',');
    return {
      dataUrl,
      base64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
      mimeType: 'application/pdf',
      isPdf: true,
    };
  }

  // Always normalize & compress bill photos to keep text legible while staying well below proxy limits
  const optimizedUrl = await new Promise<string>((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(dataUrl);
    img.onload = () => {
      const renderAt = (maxDim: number, quality: number) => {
        const w = img.width || 1;
        const h = img.height || 1;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const tw = Math.max(1, Math.round(w * scale));
        const th = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext('2d');
        if (!ctx) return dataUrl;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, tw, th);
        ctx.drawImage(img, 0, 0, tw, th);
        return canvas.toDataURL('image/jpeg', quality);
      };

      let out = renderAt(1600, 0.84);
      if (out.length > 1_800_000) {
        out = renderAt(1280, 0.72);
      }
      resolve(out);
    };
    img.src = dataUrl;
  });

  const commaIdx = optimizedUrl.indexOf(',');
  const headerMime = optimizedUrl.match(/^data:([^;]+);/)?.[1] || file.type || 'image/jpeg';
  return {
    dataUrl: optimizedUrl,
    base64: commaIdx >= 0 ? optimizedUrl.slice(commaIdx + 1) : optimizedUrl,
    mimeType: headerMime,
    isPdf: false,
  };
}

export function PurchaseEntryView({
  initialOpenScan,
  onConsumedInitialScan,
  onClose,
}: PurchaseEntryViewProps) {
  const {
    dbState,
    activeStaff,
    savePurchaseEntry,
    convertPurchaseOrderToBill,
    recordKhataPayment,
    saveParty,
    saveItem,
    saveMiraMemoryCorrections,
    deleteMiraMemoryRule,
    clearMiraMemory,
  } = usePosStore();
  const { theme } = useColorTheme();
  const { parties, items, purchases, shop, miraMemory } = dbState;
  const allUnits = useMemo(() => getAllUnits(shop.customUnits), [shop.customUnits]);

  const currentMemory = useMemo(
    () => miraMemory || { supplierRules: [], itemRules: [] },
    [miraMemory],
  );
  const totalMemoryRules = currentMemory.supplierRules.length + currentMemory.itemRules.length;

  const suppliers = useMemo(() => parties.filter((p) => p.kind === 'supplier'), [parties]);

  const [modeTab, setModeTab] = useState<PurchaseTab>('purchase_bill');
  const [taxMode, setTaxMode] = useState<TaxMode>('exclusive');
  const [supplierId, setSupplierId] = useState<string>(suppliers[0]?.id || '__custom__');
  const [customSupplierName, setCustomSupplierName] = useState('');
  const [supplierGstin, setSupplierGstin] = useState(suppliers[0]?.gstin || '');
  const [stateCode, setStateCode] = useState<string>(shop.stateCode || '27');
  const [invoiceNumber, setInvoiceNumber] = useState(
    `PUR-${Math.floor(1000 + Math.random() * 9000)}`,
  );
  const [invoiceDate, setInvoiceDate] = useState(todayISO());
  const [isCashPurchase, setIsCashPurchase] = useState<boolean>(true);
  const [paidAmount, setPaidAmount] = useState('');
  const [roundOffEnabled, setRoundOffEnabled] = useState<boolean>(true);
  const [transportRef, setTransportRef] = useState('');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState<EditablePurchaseRow[]>([emptyRow(), emptyRow()]);

  // Scan & Record + Mira AI state
  const [ocrOpen, setOcrOpen] = useState<boolean>(Boolean(initialOpenScan));
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [memoryModalOpen, setMemoryModalOpen] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [showBillPreview, setShowBillPreview] = useState(true);
  const [zoomedBillOpen, setZoomedBillOpen] = useState(false);
  const [scanPreview, setScanPreview] = useState<{
    url: string;
    isPdf: boolean;
    fileName: string;
  } | null>(null);
  const [scanSnapshot, setScanSnapshot] = useState<AppliedMiraScan | null>(null);

  // Settings & modals
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showBatchCols, setShowBatchCols] = useState(false);
  const [addItemModalOpen, setAddItemModalOpen] = useState(false);
  const [targetRowIdx, setTargetRowIdx] = useState<number | null>(null);
  const lastCreatedItemRef = useRef<InventoryItem | null>(null);

  // Payment-Out state
  const [payOutSupplierId, setPayOutSupplierId] = useState<string>(suppliers[0]?.id || '');
  const [payOutAmount, setPayOutAmount] = useState('');
  const [payOutMode, setPayOutMode] = useState<'cash' | 'upi' | 'bank'>('upi');
  const [payOutDate, setPayOutDate] = useState(todayISO());
  const [payOutNote, setPayOutNote] = useState('');

  // History filter
  const [historyFilter, setHistoryFilter] = useState<'all' | PurchaseDocType>('all');

  // AI OCR status
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrStatus, setOcrStatus] = useState('');
  const [ocrError, setOcrError] = useState('');
  const [saveNotice, setSaveNotice] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastScanFileRef = useRef<{ file: Blob; fileName?: string } | null>(null);

  useEffect(() => {
    if (initialOpenScan) {
      setOcrOpen(true);
      setModeTab('purchase_bill');
      onConsumedInitialScan?.();
    }
  }, [initialOpenScan, onConsumedInitialScan]);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === supplierId) || null,
    [suppliers, supplierId],
  );

  const selectedPayOutSupplier = useMemo(
    () => suppliers.find((s) => s.id === payOutSupplierId) || suppliers[0] || null,
    [suppliers, payOutSupplierId],
  );

  const rowComputed = useMemo(
    () =>
      rows.map((r) => ({
        row: r,
        metrics: calcPurchaseRowMetrics(r.qty, r.purchaseRate, r.discountPct, r.gstRate, taxMode),
      })),
    [rows, taxMode],
  );

  const totals = useMemo(() => {
    let totalQty = 0;
    let totalTax = 0;
    let grandTotal = 0;
    for (const { row, metrics } of rowComputed) {
      if (!row.name.trim() && row.purchaseRate <= 0) continue;
      totalQty += Number(row.qty) || 0;
      totalTax += metrics.taxAmount;
      grandTotal += metrics.lineTotal;
    }
    const gTotal = round2(grandTotal);
    const roundDelta = roundOffEnabled ? round2(Math.round(gTotal) - gTotal) : 0;
    const netPayable = round2(gTotal + roundDelta);
    return {
      totalQty: round2(totalQty),
      totalTax: round2(totalTax),
      grandTotal: gTotal,
      roundDelta,
      netPayable,
    };
  }, [rowComputed, roundOffEnabled]);

  const filteredPurchases = useMemo(() => {
    if (historyFilter === 'all') return purchases;
    return purchases.filter((p) => (p.docType || 'purchase_bill') === historyFilter);
  }, [purchases, historyFilter]);

  function switchTab(next: PurchaseTab) {
    setModeTab(next);
    setSaveNotice('');
    setOcrError('');
    if (next === 'purchase_order') {
      const prefix = shop.docPrefixes?.purchase_order || 'PO';
      const no = shop.nextDocNos?.purchase_order || 101;
      setInvoiceNumber(`${prefix}-${String(no).padStart(4, '0')}`);
    } else if (next === 'debit_note') {
      const prefix = shop.docPrefixes?.debit_note || 'DN';
      const no = shop.nextDocNos?.debit_note || 1;
      setInvoiceNumber(`${prefix}-${String(no).padStart(4, '0')}`);
    } else if (next === 'purchase_bill') {
      setInvoiceNumber(`PUR-${Math.floor(1000 + Math.random() * 9000)}`);
    }
  }

  function handleSelectSupplier(id: string) {
    setSupplierId(id);
    const found = suppliers.find((s) => s.id === id);
    if (found) {
      setSupplierGstin(found.gstin || '');
      if (found.stateCode) setStateCode(found.stateCode);
    } else {
      setSupplierGstin('');
    }
  }

  function handleTaxModeChange(nextTaxMode: TaxMode) {
    setTaxMode(nextTaxMode);
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        lineTotal: calcPurchaseRowMetrics(r.qty, r.purchaseRate, r.discountPct, r.gstRate, nextTaxMode)
          .lineTotal,
      })),
    );
  }

  function updateRow(idx: number, patch: Partial<EditablePurchaseRow>) {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        next.lineTotal = calcPurchaseRowMetrics(
          next.qty,
          next.purchaseRate,
          next.discountPct,
          next.gstRate,
          taxMode,
        ).lineTotal;
        return next;
      }),
    );
  }

  function handleLinkCatalogItem(idx: number, catalogItemId: string) {
    if (catalogItemId === '__new_item__') {
      setTargetRowIdx(idx);
      setAddItemModalOpen(true);
      return;
    }
    const found = items.find((it) => it.id === catalogItemId);
    if (!found) {
      updateRow(idx, { itemId: '' });
      return;
    }
    updateRow(idx, {
      itemId: found.id,
      name: found.name,
      hsnCode: found.hsnCode,
      unit: found.unit,
      purchaseRate: rows[idx]?.purchaseRate > 0 ? rows[idx].purchaseRate : found.unitCost,
      mrp: rows[idx]?.mrp > 0 ? rows[idx].mrp : found.mrp,
      gstRate: found.gstRate,
      batchNo: rows[idx]?.batchNo && rows[idx].batchNo !== 'NEW-01' ? rows[idx].batchNo : found.batchNo,
      expiryDate: found.expiryDate,
    });
  }

  function removeRow(idx: number) {
    setRows((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : [emptyRow(), emptyRow()]));
  }

  function resetForm() {
    setRows([emptyRow(), emptyRow()]);
    setPaidAmount('');
    setTransportRef('');
    setNotes('');
    setScanPreview(null);
    setScanSnapshot(null);
    setOcrStatus('');
    setOcrError('');
  }

  function handleCreditCashToggle(cash: boolean) {
    setIsCashPurchase(cash);
    if (!cash) {
      setPaidAmount('0');
    } else {
      setPaidAmount('');
    }
  }

  const processBillFile = useCallback(
    async (file: Blob, fileName?: string) => {
      lastScanFileRef.current = { file, fileName };
      setOcrError('');
      setOcrStatus('');
      setSaveNotice('');
      setOcrLoading(true);
      setModeTab('purchase_bill');
      setOcrOpen(true);

      try {
        const prepared = await prepareBillFileForScan(file, fileName);
        setScanPreview({
          url: prepared.dataUrl,
          isPdf: prepared.isPdf,
          fileName: fileName || (prepared.isPdf ? 'purchase-bill.pdf' : 'purchase-bill.jpg'),
        });
        setShowBillPreview(true);

        const compactCatalog = items.slice(0, 120).map((it) => ({
          id: it.id,
          name: it.name,
          hsnCode: it.hsnCode,
          unit: it.unit,
          gstRate: it.gstRate,
          mrp: it.mrp,
        }));
        const compactSuppliers = suppliers.slice(0, 50).map((s) => ({
          id: s.id,
          name: s.name,
          gstin: s.gstin || '',
          stateCode: s.stateCode,
        }));

        const res = await fetch('/api/ai/purchase-ocr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileBase64: prepared.base64,
            mimeType: prepared.mimeType,
            catalog: compactCatalog,
            suppliers: compactSuppliers,
            miraMemory: currentMemory,
          }),
        });

        const rawResponseText = await res.text();
        let json: (MiraScanResultPayload & { error?: string }) | null = null;
        try {
          json = JSON.parse(rawResponseText) as MiraScanResultPayload & { error?: string };
        } catch {
          if (res.status === 413) {
            throw new Error(
              'Bill image or PDF is too large for upload. Please try a compressed photo or smaller PDF.',
            );
          }
          if (res.status === 504 || res.status === 502 || res.status === 503) {
            throw new Error(
              'AI servers took too long or are temporarily busy. Please click Retry Scan to try again.',
            );
          }
          throw new Error(
            `Scan service returned an unexpected response (HTTP ${res.status}). Please try again.`,
          );
        }

        if (!res.ok || !json) {
          throw new Error(json?.error || `Mira AI could not read this purchase bill (HTTP ${res.status}).`);
        }

        const applied = applyMiraMemoryToScan({
          scan: json,
          suppliers,
          items,
          memory: currentMemory,
          defaultStateCode: shop.stateCode || '27',
          fallbackTaxMode: taxMode,
        });

        setScanSnapshot(applied);
        setSupplierId(applied.supplierId);
        setCustomSupplierName(applied.customSupplierName);
        setSupplierGstin(applied.supplierGstin);
        setStateCode(applied.stateCode);
        setTaxMode(applied.taxMode);
        if (applied.invoiceNumber) setInvoiceNumber(applied.invoiceNumber);
        if (applied.invoiceDate) setInvoiceDate(applied.invoiceDate);

        if (applied.rows.length === 0) {
          setOcrError(
            'Mira AI could not find line items on this bill. Try a clearer photo/PDF or add rows manually.',
          );
        } else {
          const mappedRows: EditablePurchaseRow[] = applied.rows.map((r) => ({
            ...r,
            lineTotal: calcPurchaseRowMetrics(
              r.qty,
              r.purchaseRate,
              r.discountPct,
              r.gstRate,
              applied.taxMode,
            ).lineTotal,
          }));
          setRows(mappedRows);

          const rememberedPart =
            applied.memoryRulesUsedCount > 0
              ? ` · Applied ${applied.memoryRulesUsedCount} remembered rule${applied.memoryRulesUsedCount === 1 ? '' : 's'}`
              : '';
          setOcrStatus(
            `Mira AI captured ${mappedRows.length} item${mappedRows.length === 1 ? '' : 's'}, party, GST & HSN${rememberedPart}. Review & save to update stock.`,
          );
        }
      } catch (err) {
        setOcrError(err instanceof Error ? err.message : 'Purchase bill scan failed.');
      } finally {
        setOcrLoading(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    },
    [currentMemory, items, shop.stateCode, suppliers, taxMode],
  );

  // Support Ctrl+V / Cmd+V pasting a bill screenshot/photo directly on the Purchase screen
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (modeTab === 'payment_out' || addItemModalOpen || cameraModalOpen || memoryModalOpen) {
        return;
      }
      const imgBlob = extractImageFromClipboardData(e.clipboardData);
      if (imgBlob) {
        e.preventDefault();
        void processBillFile(imgBlob, 'pasted-purchase-bill.png');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addItemModalOpen, cameraModalOpen, memoryModalOpen, modeTab, processBillFile]);

  async function handlePasteBillClick() {
    setOcrError('');
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.read) {
        const clipItems = await navigator.clipboard.read();
        for (const clipItem of clipItems) {
          const imgType = clipItem.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await clipItem.getType(imgType);
            await processBillFile(blob, 'pasted-purchase-bill.png');
            return;
          }
        }
      }
      setOcrError('No image found on clipboard. Copy a bill image or screenshot, then press Ctrl+V.');
    } catch {
      setOcrError('Clipboard permission needed—press Ctrl+V (or Cmd+V) directly to scan a copied bill image.');
    }
  }

  function handleOcrFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    void processBillFile(file, file.name);
  }

  function handleDropBill(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/') && file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setOcrError('Upload an image (JPG, PNG, WEBP) or PDF purchase bill.');
      return;
    }
    void processBillFile(file, file.name);
  }

  function handleSavePurchase(e?: React.FormEvent) {
    e?.preventDefault();
    if (modeTab === 'payment_out') return;
    setSaveNotice('');
    setOcrError('');

    const filteredRows = rows.filter((r) => r.name.trim() && r.qty > 0 && r.purchaseRate >= 0);
    const validRows = filteredRows.map((r) => {
      const netRate = round2(
        r.purchaseRate * (1 - Math.min(100, Math.max(0, r.discountPct)) / 100),
      );
      return {
        itemId: r.itemId,
        name: r.name,
        hsnCode: r.hsnCode,
        batchNo: r.batchNo,
        expiryDate: r.expiryDate,
        qty: r.qty,
        unit: r.unit,
        purchaseRate: netRate,
        mrp: r.mrp,
        gstRate: r.gstRate,
        lineTotal: r.lineTotal,
      };
    });

    if (validRows.length === 0) {
      setOcrError('Add at least one item with name and quantity before saving.');
      return;
    }

    let finalSupplierId = supplierId;
    const finalSupplierName = selectedSupplier?.name || customSupplierName.trim();
    if (!finalSupplierName) {
      setOcrError('Please select or enter a Supplier Name.');
      return;
    }

    if (supplierId === '__custom__') {
      finalSupplierId = saveParty({
        kind: 'supplier',
        segment: 'wholesale',
        name: finalSupplierName,
        phone: '',
        gstin: supplierGstin.trim().toUpperCase() || undefined,
        stateCode,
        creditLimit: 0,
        currentBalance: 0,
      });
    }

    const paid =
      modeTab === 'purchase_bill'
        ? !isCashPurchase
          ? Math.max(0, Number(paidAmount) || 0)
          : paidAmount === ''
            ? totals.netPayable
            : Math.max(0, Number(paidAmount) || 0)
        : 0;

    savePurchaseEntry({
      docType: modeTab,
      taxMode,
      supplierId: finalSupplierId,
      supplierName: finalSupplierName,
      supplierGstin: supplierGstin.trim().toUpperCase(),
      invoiceNumber: invoiceNumber.trim() || `PUR-${Date.now().toString().slice(-4)}`,
      invoiceDate: invoiceDate || todayISO(),
      paidAmount: paid,
      transportRef: transportRef.trim() || undefined,
      notes: notes.trim() || undefined,
      items: validRows,
    });

    // Learn any user corrections made after a Mira AI scan for future bills
    let learnedCount = 0;
    if (scanSnapshot) {
      const batch = extractMiraCorrections({
        snapshot: scanSnapshot,
        finalSupplierId,
        finalSupplierName,
        finalSupplierGstin: supplierGstin.trim().toUpperCase(),
        finalStateCode: stateCode,
        finalTaxMode: taxMode,
        finalRows: filteredRows,
      });
      learnedCount = saveMiraMemoryCorrections(batch, {
        supplierRuleId: scanSnapshot.appliedSupplierRuleId,
        itemRuleIds: scanSnapshot.appliedItemRuleIds,
      });
    }

    const learnedSuffix =
      learnedCount > 0
        ? ` · Mira AI remembered ${learnedCount} correction${learnedCount === 1 ? '' : 's'} for future bills.`
        : '';

    if (modeTab === 'purchase_order') {
      setSaveNotice(`Purchase Order ${invoiceNumber} saved!${learnedSuffix}`);
      const nextNo = (shop.nextDocNos?.purchase_order || 101) + 1;
      setInvoiceNumber(
        `${shop.docPrefixes?.purchase_order || 'PO'}-${String(nextNo).padStart(4, '0')}`,
      );
    } else if (modeTab === 'debit_note') {
      setSaveNotice(`Debit Note ${invoiceNumber} saved & stock adjusted!${learnedSuffix}`);
      const nextNo = (shop.nextDocNos?.debit_note || 1) + 1;
      setInvoiceNumber(
        `${shop.docPrefixes?.debit_note || 'DN'}-${String(nextNo).padStart(4, '0')}`,
      );
    } else {
      setSaveNotice(
        `Purchase Bill ${invoiceNumber} saved · Stock & weighted unit costs updated for ${validRows.length} item(s).${learnedSuffix}`,
      );
      setInvoiceNumber(`PUR-${Math.floor(1000 + Math.random() * 9000)}`);
    }

    resetForm();
  }

  function handleSavePaymentOut(e: React.FormEvent) {
    e.preventDefault();
    setSaveNotice('');
    setOcrError('');
    if (!selectedPayOutSupplier) return;
    const amt = round2(Math.max(0, Number(payOutAmount) || 0));
    if (amt <= 0) {
      setOcrError('Enter a valid Payment-Out amount greater than ₹0.');
      return;
    }
    recordKhataPayment({
      partyId: selectedPayOutSupplier.id,
      type: 'payment_out',
      amount: amt,
      mode: payOutMode,
      date: payOutDate || todayISO(),
      note: payOutNote.trim() || `Payment-Out to ${selectedPayOutSupplier.name}`,
    });
    setSaveNotice(
      `Recorded Payment-Out of ${formatINR(amt)} to ${selectedPayOutSupplier.name} via ${payOutMode.toUpperCase()}.`,
    );
    setPayOutAmount('');
    setPayOutNote('');
  }

  const billDiff =
    scanSnapshot && scanSnapshot.billGrandTotal > 0
      ? round2(totals.netPayable - scanSnapshot.billGrandTotal)
      : 0;

  return (
    <div className="space-y-5">
      {modeTab !== 'payment_out' && (
        <MobilePurchaseView
          docType={modeTab}
          invoiceNumber={invoiceNumber}
          invoiceDate={invoiceDate}
          onInvoiceNumberChange={setInvoiceNumber}
          onInvoiceDateChange={setInvoiceDate}
          suppliers={suppliers}
          supplierId={supplierId}
          customSupplierName={customSupplierName}
          onSelectSupplier={(id) => {
            setSupplierId(id);
            const found = suppliers.find((s) => s.id === id);
            if (found) {
              setSupplierGstin(found.gstin || '');
              setStateCode(found.stateCode || shop.stateCode || '27');
            }
          }}
          onCustomSupplierNameChange={setCustomSupplierName}
          transportRef={transportRef}
          onTransportRefChange={setTransportRef}
          notes={notes}
          onNotesChange={setNotes}
          stateCode={stateCode}
          onStateCodeChange={setStateCode}
          indianStates={INDIAN_STATES}
          taxMode={taxMode}
          onTaxModeChange={setTaxMode}
          items={items}
          allUnits={allUnits}
          rows={rows}
          onAddLine={(line) => {
            setRows((prev) => {
              const cleaned = prev.filter((r) => r.name.trim() || r.purchaseRate > 0);
              return [...cleaned, line];
            });
          }}
          onRemoveLine={(idx) => {
            setRows((prev) => {
              const next = prev.filter((_, i) => i !== idx);
              return next.length > 0 ? next : [emptyRow()];
            });
          }}
          onOpenNewItemModal={() => {
            setTargetRowIdx(null);
            setAddItemModalOpen(true);
          }}
          onOpenScanBill={() => setCameraModalOpen(true)}
          roundOffEnabled={roundOffEnabled}
          onRoundOffEnabledChange={setRoundOffEnabled}
          isCashPurchase={isCashPurchase}
          onCashPurchaseChange={setIsCashPurchase}
          paidAmount={paidAmount}
          onPaidAmountChange={setPaidAmount}
          onSave={() => {
            handleSavePurchase();
          }}
          saveNotice={saveNotice}
          errorNotice={ocrError}
          onBack={onClose}
        />
      )}

      <div className={modeTab !== 'payment_out' ? 'hidden md:block space-y-5' : 'space-y-5'}>
      {modeTab === 'payment_out' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="text-base font-bold text-slate-900">Payment-Out</h2>
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                {(
                  [
                    { id: 'purchase_bill', label: 'Purchase Bill' },
                    { id: 'purchase_order', label: 'Purchase Order' },
                    { id: 'debit_note', label: 'Debit Note' },
                    { id: 'payment_out', label: 'Payment-Out' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => switchTab(t.id)}
                    style={
                      modeTab === t.id
                        ? { backgroundColor: theme.accent, color: theme.accentText }
                        : undefined
                    }
                    className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                      modeTab === t.id ? '' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form onSubmit={handleSavePaymentOut} className="lg:col-span-7 space-y-4">
              {saveNotice && (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs rounded-lg px-3 py-2 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>{saveNotice}</span>
                </div>
              )}
              {ocrError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-lg px-3 py-2">
                  {ocrError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Supplier</label>
                  <select
                    value={payOutSupplierId}
                    onChange={(e) => {
                      setPayOutSupplierId(e.target.value);
                      const found = suppliers.find((s) => s.id === e.target.value);
                      if (found && found.currentBalance < 0) {
                        setPayOutAmount(String(Math.abs(found.currentBalance)));
                      }
                    }}
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-md"
                  >
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}{' '}
                        {s.currentBalance < 0
                          ? `(Payable ₹${Math.abs(s.currentBalance)})`
                          : '(Settled)'}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Amount Paid (₹)</label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={payOutAmount}
                    onChange={(e) => setPayOutAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full h-9 px-3 font-mono-num border border-slate-300 rounded-md"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Payment Mode</label>
                  <select
                    value={payOutMode}
                    onChange={(e) => setPayOutMode(e.target.value as 'cash' | 'upi' | 'bank')}
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-md"
                  >
                    <option value="upi">UPI</option>
                    <option value="bank">NEFT / RTGS / Bank</option>
                    <option value="cash">Cash Counter</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Payment Date</label>
                  <input
                    type="date"
                    value={payOutDate}
                    onChange={(e) => setPayOutDate(e.target.value)}
                    className="w-full h-9 px-2.5 font-mono-num border border-slate-300 rounded-md"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">
                    Reference / Cheque / UTR Note
                  </label>
                  <input
                    type="text"
                    value={payOutNote}
                    onChange={(e) => setPayOutNote(e.target.value)}
                    placeholder="e.g. Settled PUR-8841 via NEFT"
                    className="w-full h-9 px-3 border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <button
                type="submit"
                style={{ backgroundColor: theme.accent, color: theme.accentText }}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold hover:opacity-90 rounded-md"
              >
                <IndianRupee className="w-3.5 h-3.5" />
                Save Payment-Out
              </button>
            </form>

            <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Supplier Payable Balances
              </h3>
              <div className="divide-y divide-slate-200">
                {suppliers.map((s) => (
                  <div key={s.id} className="py-2 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{s.name}</p>
                      <p className="text-slate-500 font-mono-num text-[11px]">
                        {s.gstin || s.phone || 'Supplier'}
                      </p>
                    </div>
                    <div className="text-right">
                      {s.currentBalance < 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPayOutSupplierId(s.id);
                            setPayOutAmount(String(Math.abs(s.currentBalance)));
                          }}
                          className="font-mono-num font-bold text-rose-600 hover:underline"
                        >
                          Pay {formatINR(Math.abs(s.currentBalance))}
                        </button>
                      ) : (
                        <span className="font-mono-num font-semibold text-emerald-700">Settled</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* MAIN PURCHASE BILL FORM CARD */
        <form
          onSubmit={handleSavePurchase}
          className="bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col"
        >
          {/* TOP HEADER */}
          <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white rounded-t-xl">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">Purchase</h2>
                <select
                  aria-label="Purchase document mode"
                  value={modeTab}
                  onChange={(e) => switchTab(e.target.value as PurchaseTab)}
                  className="h-7 px-2 text-xs font-semibold text-slate-600 bg-slate-100 border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="purchase_bill">Purchase Bill</option>
                  <option value="purchase_order">Purchase Order (PO)</option>
                  <option value="debit_note">Debit Note / Return</option>
                  <option value="payment_out">Payment-Out</option>
                </select>
              </div>

              {modeTab === 'purchase_bill' && (
                <div className="flex items-center gap-2.5 text-xs font-semibold select-none">
                  <button
                    type="button"
                    onClick={() => handleCreditCashToggle(false)}
                    style={!isCashPurchase ? { color: theme.accent } : undefined}
                    className={!isCashPurchase ? '' : 'text-slate-500 hover:text-slate-800'}
                  >
                    Credit
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isCashPurchase}
                    aria-label="Toggle between Credit and Cash purchase"
                    onClick={() => handleCreditCashToggle(!isCashPurchase)}
                    style={{ backgroundColor: theme.accentSoft }}
                    className="relative inline-flex h-5 w-10 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <span
                      style={{ backgroundColor: theme.accent }}
                      className={`inline-block h-4 w-4 transform rounded-full shadow-xs transition-transform ${
                        isCashPurchase ? 'translate-x-5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCreditCashToggle(true)}
                    style={isCashPurchase ? { color: theme.accent } : undefined}
                    className={isCashPurchase ? '' : 'text-slate-500 hover:text-slate-800'}
                  >
                    Cash
                  </button>
                </div>
              )}
            </div>

            {/* Right Controls */}
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.pdf,application/pdf"
                onChange={handleOcrFileUpload}
                className="hidden"
                id="purchase-ocr-upload"
              />
              <button
                type="button"
                onClick={() => setOcrOpen((v) => !v)}
                style={
                  ocrOpen
                    ? { backgroundColor: theme.accent, color: theme.accentText }
                    : { borderColor: theme.accentBorder, color: theme.accent }
                }
                className={`h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  ocrOpen ? 'border-transparent' : 'bg-white hover:bg-slate-50'
                }`}
              >
                <ScanLine className="w-3.5 h-3.5" />
                Scan &amp; Record · Mira AI
              </button>

              <button
                type="button"
                onClick={() => setMemoryModalOpen(true)}
                title="View corrections Mira AI remembered for future bills"
                className="h-8 px-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
              >
                <Brain className="w-3.5 h-3.5 text-slate-600" />
                <span>Memory ({totalMemoryRules})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTargetRowIdx(null);
                  setAddItemModalOpen(true);
                }}
                style={{ color: theme.accent }}
                className="h-8 px-2.5 inline-flex items-center gap-1 text-xs font-semibold hover:bg-slate-100 rounded-md whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                New Item
              </button>

              <button
                type="button"
                onClick={() => setShowBatchCols((v) => !v)}
                className={`h-8 px-2.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                  showBatchCols
                    ? 'bg-slate-200 text-slate-900'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {showBatchCols ? 'Hide Batch/MRP' : 'Batch & MRP'}
              </button>

              <button
                type="button"
                onClick={() => setSettingsOpen((v) => !v)}
                title="Supplier GSTIN, Tax Mode & Transport Ref"
                className={`h-8 px-2 inline-flex items-center text-slate-600 hover:text-slate-900 rounded-md ${
                  settingsOpen ? 'bg-slate-200 text-slate-900' : 'hover:bg-slate-100'
                }`}
              >
                <Settings className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={resetForm}
                title="Clear Form"
                className="h-8 w-8 inline-flex items-center justify-center rounded-full bg-slate-200/80 hover:bg-slate-300 text-slate-600 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* MIRA AI SCAN & RECORD PANEL (Photo / Image / PDF + Camera + Paste + Drop) */}
          {ocrOpen && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDropBill}
              className={`px-5 py-4 border-b border-slate-200 transition-colors ${
                dragActive ? 'bg-blue-50' : 'bg-slate-50/80'
              }`}
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4" style={{ color: theme.accent }} />
                    <h3 className="text-sm font-bold text-slate-900">
                      Scan &amp; Record with Mira AI
                    </h3>
                  </div>
                  <p className="text-xs text-slate-600">
                    Upload a photo, image, or PDF bill — Mira AI fills party, items, quantity, GST &amp; HSN and remembers your corrections for future bills.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={ocrLoading}
                    onClick={() => fileInputRef.current?.click()}
                    style={{ backgroundColor: theme.accent, color: theme.accentText }}
                    className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-semibold rounded-md hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                  >
                    {ocrLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Reading Bill...
                      </>
                    ) : (
                      <>
                        <Upload className="w-3.5 h-3.5" />
                        Upload Image / PDF
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={ocrLoading}
                    onClick={() => setCameraModalOpen(true)}
                    className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-md disabled:opacity-50 whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Take Photo
                  </button>

                  <button
                    type="button"
                    disabled={ocrLoading}
                    onClick={() => void handlePasteBillClick()}
                    className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-md disabled:opacity-50 whitespace-nowrap"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    Paste Image (Ctrl+V)
                  </button>
                </div>
              </div>

              {ocrLoading && (
                <div className="mt-3 p-3 bg-white border border-slate-200 rounded-lg space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: theme.accent }} />
                    <span>
                      Mira AI is reading party details, HSN codes, GST slabs, quantities &amp; rates...
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    <div className="h-3 bg-slate-100 rounded animate-pulse" />
                    <div className="h-3 bg-slate-100 rounded animate-pulse" />
                    <div className="h-3 bg-slate-100 rounded animate-pulse" />
                    <div className="h-3 bg-slate-100 rounded animate-pulse" />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Status / Errors */}
          {(ocrStatus || saveNotice || ocrError) && (
            <div className="px-5 py-2.5 border-b border-slate-200 bg-slate-50 space-y-1">
              {ocrStatus && (
                <p className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{ocrStatus}</span>
                </p>
              )}
              {saveNotice && (
                <p className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{saveNotice}</span>
                </p>
              )}
              {ocrError && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-medium text-rose-700">{ocrError}</p>
                  {lastScanFileRef.current && !ocrLoading && (
                    <button
                      type="button"
                      onClick={() => {
                        const last = lastScanFileRef.current;
                        if (last) void processBillFile(last.file, last.fileName);
                      }}
                      className="px-2.5 py-1 text-xs font-semibold text-rose-700 bg-white border border-rose-300 hover:bg-rose-50 rounded-md shrink-0"
                    >
                      Retry Scan
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* SCANNED BILL PREVIEW + RECONCILIATION BAR (when a bill is loaded) */}
          {scanPreview && (
            <div className="px-5 py-3 border-b border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setZoomedBillOpen(true)}
                    className="w-11 h-11 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0 hover:border-slate-400"
                    title="Click to inspect scanned bill"
                  >
                    {scanPreview.isPdf ? (
                      <FileText className="w-5 h-5 text-rose-600" />
                    ) : (
                      <img
                        src={scanPreview.url}
                        alt="Scanned purchase bill"
                        className="w-full h-full object-cover"
                      />
                    )}
                  </button>
                  <div className="min-w-0 text-xs">
                    <p className="font-semibold text-slate-900 truncate">
                      {scanPreview.fileName}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {scanSnapshot?.supplierMemoryApplied
                        ? 'Party auto-filled from Mira AI Memory'
                        : supplierId === '__custom__'
                          ? 'New supplier will be saved automatically'
                          : 'Matched existing supplier'}
                      {scanSnapshot && scanSnapshot.billGrandTotal > 0 && (
                        <>
                          {' '}
                          · Bill Total {formatINR(scanSnapshot.billGrandTotal)}
                          {Math.abs(billDiff) <= 1 ? (
                            <span className="text-emerald-700 font-semibold"> (Matched)</span>
                          ) : (
                            <span className="text-amber-700 font-semibold">
                              {' '}
                              (Diff {billDiff > 0 ? `+${formatINR(billDiff)}` : formatINR(billDiff)})
                            </span>
                          )}
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowBillPreview((v) => !v)}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1"
                  >
                    {showBillPreview ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        Hide Bill Preview
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        Show Bill Preview
                      </>
                    )}
                  </button>
                  {lastScanFileRef.current && (
                    <button
                      type="button"
                      disabled={ocrLoading}
                      onClick={() => {
                        const last = lastScanFileRef.current;
                        if (last) void processBillFile(last.file, last.fileName);
                      }}
                      className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md disabled:opacity-50"
                    >
                      Retry Scan
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md"
                  >
                    Upload New
                  </button>
                </div>
              </div>

              {showBillPreview && (
                <div className="mt-3 border border-slate-200 rounded-lg bg-slate-50 overflow-hidden">
                  {scanPreview.isPdf ? (
                    <iframe
                      src={scanPreview.url}
                      title="Uploaded PDF purchase bill"
                      className="w-full h-72 bg-white"
                    />
                  ) : (
                    <div className="max-h-72 overflow-auto flex justify-center p-2 bg-slate-100">
                      <img
                        src={scanPreview.url}
                        alt="Purchase bill preview"
                        onClick={() => setZoomedBillOpen(true)}
                        className="max-h-68 w-auto object-contain rounded cursor-zoom-in"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* SUPPLIER + BILL METADATA */}
          <div style={{ backgroundColor: theme.bandBg }} className="px-5 py-5 border-b border-slate-200">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
              <div className="w-full md:w-80 space-y-2">
                <select
                  aria-label="Select supplier"
                  value={supplierId}
                  onChange={(e) => handleSelectSupplier(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                  <option value="__custom__">+ New / Custom Supplier *</option>
                </select>

                {supplierId === '__custom__' && (
                  <input
                    type="text"
                    value={customSupplierName}
                    onChange={(e) => setCustomSupplierName(e.target.value)}
                    placeholder="Enter Supplier Name *"
                    className="w-full h-8 px-3 text-xs bg-white border border-slate-300 rounded-md"
                    required
                  />
                )}

                <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
                  <span>
                    Balance:{' '}
                    <span
                      className={`font-mono-num font-semibold ${
                        selectedSupplier && selectedSupplier.currentBalance < 0
                          ? 'text-rose-600'
                          : 'text-slate-700'
                      }`}
                    >
                      {formatINR(selectedSupplier?.currentBalance ?? 0)}
                    </span>
                  </span>
                  <span className="font-mono-num">{supplierGstin || 'No GSTIN'}</span>
                </div>
              </div>

              <div className="w-full md:w-72 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-400 font-medium text-right w-28 shrink-0">
                    {modeTab === 'purchase_order'
                      ? 'PO Number'
                      : modeTab === 'debit_note'
                        ? 'Debit Note No.'
                        : 'Bill Number'}
                  </span>
                  <input
                    type="text"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    className="flex-1 h-7 px-1 text-xs font-mono-num font-semibold text-slate-800 bg-transparent border-b border-slate-300 focus:border-blue-500 focus:outline-none"
                    required
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-400 font-medium text-right w-28 shrink-0">
                    Bill Date
                  </span>
                  <input
                    type="date"
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                    className="flex-1 h-7 px-1 text-xs font-mono-num text-slate-800 bg-transparent border-b border-slate-300 focus:border-blue-500 focus:outline-none"
                    required
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-400 font-medium text-right w-28 shrink-0">
                    State of supply
                  </span>
                  <select
                    aria-label="State of supply"
                    value={stateCode}
                    onChange={(e) => setStateCode(e.target.value)}
                    className="flex-1 h-7 px-1 text-xs text-slate-800 bg-transparent border-b border-slate-300 focus:border-blue-500 focus:outline-none"
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st.code} value={st.code}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {settingsOpen && (
              <div className="mt-4 pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <input
                  type="text"
                  value={supplierGstin}
                  onChange={(e) => setSupplierGstin(e.target.value.toUpperCase())}
                  placeholder="Supplier GSTIN (e.g. 27AABCM1234A1Z5)"
                  maxLength={15}
                  className="h-8 px-2.5 bg-white border border-slate-300 rounded-md font-mono-num"
                />
                <input
                  type="text"
                  value={transportRef}
                  onChange={(e) => setTransportRef(e.target.value)}
                  placeholder="LR / Transport / E-Way Ref"
                  className="h-8 px-2.5 bg-white border border-slate-300 rounded-md"
                />
                <select
                  aria-label="Purchase price tax inclusion"
                  value={taxMode}
                  onChange={(e) => handleTaxModeChange(e.target.value as TaxMode)}
                  className="h-8 px-2.5 bg-white border border-slate-300 rounded-md font-medium text-slate-700"
                >
                  <option value="exclusive">Price: Without Tax</option>
                  <option value="inclusive">Price: With Tax</option>
                </select>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Purchase / PO notes..."
                  className="h-8 px-2.5 bg-white border border-slate-300 rounded-md"
                />
              </div>
            )}
          </div>

          {/* PURCHASE REVIEW TABLE WITH ITEM, HSN, QTY, UNIT, PRICE/UNIT, GST %, AMOUNT */}
          <div className="overflow-x-auto border-b border-slate-200">
            <table className="w-full min-w-[820px] table-fixed text-left border-collapse">
              <colgroup>
                <col className={showBatchCols ? 'w-[24%]' : 'w-[34%]'} />
                <col className={showBatchCols ? 'w-[8%]' : 'w-[10%]'} />
                {showBatchCols && (
                  <>
                    <col className="w-[8%]" />
                    <col className="w-[10%]" />
                    <col className="w-[8%]" />
                  </>
                )}
                <col className={showBatchCols ? 'w-[8%]' : 'w-[10%]'} />
                <col className={showBatchCols ? 'w-[8%]' : 'w-[10%]'} />
                <col className={showBatchCols ? 'w-[9%]' : 'w-[12%]'} />
                <col className={showBatchCols ? 'w-[7%]' : 'w-[9%]'} />
                <col className={showBatchCols ? 'w-[10%]' : 'w-[15%]'} />
              </colgroup>
              <thead>
                <tr className="bg-white border-b border-slate-200 text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                  <th className="py-2.5 px-3 border-r border-slate-200">Item</th>
                  <th className="py-2.5 px-2 text-center border-r border-slate-200">HSN</th>
                  {showBatchCols && (
                    <>
                      <th className="py-2.5 px-2 border-r border-slate-200">Batch</th>
                      <th className="py-2.5 px-2 border-r border-slate-200">Expiry</th>
                      <th className="py-2.5 px-2 text-right border-r border-slate-200">MRP</th>
                    </>
                  )}
                  <th className="py-2.5 px-2 text-center border-r border-slate-200">Qty</th>
                  <th className="py-2.5 px-2 text-center border-r border-slate-200">Unit</th>
                  <th className="py-2.5 px-2 text-right border-r border-slate-200">Rate</th>
                  <th className="py-2.5 px-2 text-center border-r border-slate-200">GST %</th>
                  <th className="py-2.5 px-3 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <span>Amount</span>
                      <button
                        type="button"
                        onClick={() => setRows((prev) => [...prev, emptyRow()])}
                        title="Add row"
                        style={{ borderColor: theme.accent, color: theme.accent }}
                        className="w-5 h-5 shrink-0 inline-flex items-center justify-center rounded-full border hover:opacity-80"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200 text-xs">
                {rowComputed.map(({ row, metrics }, idx) => (
                  <tr key={idx} className="hover:bg-blue-50/20 odd:bg-slate-50/40">
                    <td className="py-1.5 px-3 border-r border-slate-200 align-middle">
                      <div className="flex items-start gap-2 min-w-0">
                        <span className="w-5 pt-1.5 shrink-0 text-center font-mono-num text-[11px] text-slate-400">
                          {idx + 1}
                        </span>
                        <div className="flex-1 min-w-0 flex flex-col gap-1">
                          <select
                            aria-label={`Link catalog item row ${idx + 1}`}
                            value={row.itemId || ''}
                            onChange={(e) => handleLinkCatalogItem(idx, e.target.value)}
                            className="w-full h-7 px-2 text-[11px] bg-white border border-slate-200 rounded text-slate-700"
                          >
                            <option value="">+ Auto-Create / Type Item</option>
                            <option value="__new_item__">+ Add New Item (Popup)...</option>
                            {items.map((it) => (
                              <option key={it.id} value={it.id}>
                                {it.name} (Stk: {it.stockQty})
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={row.name}
                            onChange={(e) => updateRow(idx, { name: e.target.value })}
                            placeholder="Item name..."
                            className="w-full h-7 px-2 text-xs font-medium bg-white border border-slate-200 rounded focus:border-blue-500 focus:outline-none"
                          />
                          {(row.memoryApplied || row.rawExtractedName) && (
                            <p className="text-[10px] text-slate-500 truncate">
                              {row.memoryApplied ? 'Remembered · ' : 'Bill text: '}
                              {row.rawExtractedName}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="py-2 px-1.5 border-r border-slate-200 align-middle">
                      <input
                        type="text"
                        aria-label={`HSN row ${idx + 1}`}
                        value={row.hsnCode}
                        onChange={(e) => updateRow(idx, { hsnCode: e.target.value })}
                        placeholder="HSN"
                        className="w-full h-7 px-1.5 text-center text-xs font-mono-num border border-slate-200 rounded bg-white focus:border-blue-500 focus:outline-none"
                      />
                    </td>

                    {showBatchCols && (
                      <>
                        <td className="py-2 px-1.5 border-r border-slate-200 align-middle">
                          <input
                            type="text"
                            value={row.batchNo}
                            onChange={(e) => updateRow(idx, { batchNo: e.target.value })}
                            className="w-full h-7 px-1.5 text-xs font-mono-num border border-slate-200 rounded bg-white"
                          />
                        </td>
                        <td className="py-2 px-1.5 border-r border-slate-200 align-middle">
                          <input
                            type="date"
                            value={row.expiryDate}
                            onChange={(e) => updateRow(idx, { expiryDate: e.target.value })}
                            className="w-full h-7 px-1 text-xs font-mono-num border border-slate-200 rounded bg-white"
                          />
                        </td>
                        <td className="py-2 px-1.5 border-r border-slate-200 align-middle">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={row.mrp}
                            onChange={(e) => updateRow(idx, { mrp: Number(e.target.value) })}
                            className="w-full h-7 px-1.5 text-right text-xs font-mono-num border border-slate-200 rounded bg-white"
                          />
                        </td>
                      </>
                    )}

                    <td className="py-2 px-1.5 border-r border-slate-200 text-center align-middle">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={row.qty}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) => updateRow(idx, { qty: Number(e.target.value) })}
                        className="w-full h-7 px-1 text-center text-xs font-mono-num border border-slate-200 rounded bg-white focus:border-blue-500 focus:outline-none"
                      />
                    </td>

                    <td className="py-2 px-1.5 border-r border-slate-200 align-middle">
                      <select
                        value={row.unit}
                        onChange={(e) => updateRow(idx, { unit: e.target.value as UnitType })}
                        className="w-full h-7 px-1 text-[11px] font-semibold bg-white border border-slate-200 rounded text-slate-700"
                      >
                        {getAllUnits([...allUnits, row.unit]).map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="py-2 px-1.5 border-r border-slate-200 text-right align-middle">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={row.purchaseRate}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) => updateRow(idx, { purchaseRate: Number(e.target.value) })}
                        className="w-full h-7 px-1.5 text-right text-xs font-mono-num border border-slate-200 rounded bg-white focus:border-blue-500 focus:outline-none"
                      />
                    </td>

                    <td className="py-2 px-1.5 border-r border-slate-200 align-middle">
                      <select
                        aria-label={`GST rate row ${idx + 1}`}
                        value={row.gstRate}
                        onChange={(e) => updateRow(idx, { gstRate: Number(e.target.value) })}
                        className="w-full h-7 px-1 text-[11px] font-mono-num font-semibold bg-white border border-slate-200 rounded text-slate-700"
                      >
                        {GST_RATES.map((g) => (
                          <option key={g} value={g}>
                            {g}%
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="py-2 px-3 text-right align-middle">
                      <div className="flex items-center justify-end gap-1.5">
                        <span className="font-mono-num font-bold text-slate-900 truncate">
                          {row.name.trim() || row.purchaseRate > 0 ? formatINR(metrics.lineTotal) : '0'}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeRow(idx)}
                          className="w-5 h-5 shrink-0 inline-flex items-center justify-center text-slate-400 hover:text-rose-600"
                          title="Remove Row"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>

              <tfoot>
                <tr className="bg-white border-t border-slate-200 text-xs font-bold text-slate-800">
                  <td className="py-2.5 px-3 border-r border-slate-200">
                    <div className="flex items-center justify-between gap-2 pl-7">
                      <button
                        type="button"
                        onClick={() => setRows((prev) => [...prev, emptyRow()])}
                        style={{ color: theme.accent, borderColor: theme.accentBorder }}
                        className="px-3.5 py-1 text-[11px] font-bold uppercase tracking-wide border hover:opacity-85 rounded-md whitespace-nowrap"
                      >
                        Add Row
                      </button>
                      <span className="text-[11px] font-bold uppercase tracking-wide text-slate-700">
                        Total
                      </span>
                    </div>
                  </td>
                  <td className="border-r border-slate-200" />
                  {showBatchCols && <td colSpan={3} className="border-r border-slate-200" />}
                  <td className="py-2.5 px-2 text-center font-mono-num border-r border-slate-200">
                    {totals.totalQty}
                  </td>
                  <td className="py-2.5 px-2 border-r border-slate-200" />
                  <td className="py-2.5 px-2 text-right font-mono-num text-[11px] text-slate-500 border-r border-slate-200">
                    GST: {formatINR(totals.totalTax)}
                  </td>
                  <td className="py-2.5 px-2 border-r border-slate-200" />
                  <td className="py-2.5 px-3 text-right font-mono-num">
                    <div className="flex items-center justify-end gap-1.5">
                      <span>{totals.grandTotal > 0 ? formatINR(totals.grandTotal) : '0'}</span>
                      <span className="w-5 shrink-0" aria-hidden="true" />
                    </div>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* ROUND OFF & TOTAL STRIP */}
          <div
            style={{ backgroundColor: theme.bandBg }}
            className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
          >
            <div className="flex flex-wrap items-center gap-3 text-xs">
              {modeTab === 'purchase_bill' && (
                <div className="flex items-center gap-2">
                  <label className="text-slate-600 font-medium">Paid Now (₹):</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={paidAmount}
                    onChange={(e) => {
                      setPaidAmount(e.target.value);
                      setIsCashPurchase(Number(e.target.value) > 0);
                    }}
                    placeholder={isCashPurchase ? String(totals.netPayable) : '0'}
                    className="w-28 h-8 px-2.5 text-right text-xs font-mono-num bg-white border border-slate-300 rounded-md"
                  />
                </div>
              )}
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Bill remark / transport note..."
                className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-md w-56"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 text-xs">
              <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={roundOffEnabled}
                  onChange={(e) => setRoundOffEnabled(e.target.checked)}
                  style={{ accentColor: theme.accent }}
                  className="w-4 h-4 rounded border-slate-300"
                />
                <span>Round Off</span>
              </label>
              <input
                type="text"
                readOnly
                value={
                  totals.roundDelta === 0
                    ? '0'
                    : totals.roundDelta > 0
                      ? `+${totals.roundDelta}`
                      : String(totals.roundDelta)
                }
                aria-label="Round off adjustment"
                className="w-16 h-8 px-2 text-right font-mono-num text-xs bg-white border border-slate-300 rounded-md text-slate-700"
              />
              <span className="font-semibold text-slate-700 ml-2">Total</span>
              <div className="w-40 h-9 px-3 bg-white border border-slate-300 rounded-md flex items-center justify-end font-mono-num text-sm font-bold text-slate-900">
                {totals.netPayable > 0 ? formatINR(totals.netPayable) : ''}
              </div>
            </div>
          </div>

          {/* BOTTOM FOOTER BAR */}
          <div className="md:sticky md:bottom-0 md:z-10 md:shadow-[0_-4px_12px_rgba(15,23,42,0.06)] px-5 py-3 bg-white border-t border-slate-200 rounded-b-xl flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <FileText className="w-3.5 h-3.5" />
              <span>
                {modeTab === 'purchase_order'
                  ? 'PO does not alter stock until converted.'
                  : modeTab === 'debit_note'
                    ? 'Debit Note deducts returned qty from stock.'
                    : scanSnapshot
                      ? 'Saving updates stock automatically & teaches Mira AI your corrections.'
                      : 'Saving updates inward stock & weighted average cost automatically.'}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleSavePurchase()}
                style={{ color: theme.accent, borderColor: theme.accentBorder }}
                className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-semibold bg-white border hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                Save &amp; New
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="submit"
                style={{ backgroundColor: theme.accent, color: theme.accentText }}
                className="h-9 px-7 inline-flex items-center gap-1.5 text-xs font-semibold hover:opacity-90 rounded-md whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                Save &amp; Update Stock
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Recent Purchases History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Recent Purchase Bills, Orders &amp; Debit Notes ({filteredPurchases.length})
          </h3>
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg text-xs">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'purchase_bill', label: 'Bills' },
                { id: 'purchase_order', label: 'Orders (PO)' },
                { id: 'debit_note', label: 'Debit Notes' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setHistoryFilter(f.id)}
                className={`px-2.5 py-1 rounded-md font-medium ${
                  historyFilter === f.id ? 'bg-[#0F172A] text-white' : 'text-slate-600'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-semibold">Date</th>
                <th className="text-left px-4 py-2.5 font-semibold">Doc #</th>
                <th className="text-left px-4 py-2.5 font-semibold">Supplier</th>
                <th className="text-left px-4 py-2.5 font-semibold">GSTIN</th>
                <th className="text-right px-4 py-2.5 font-semibold">Items</th>
                <th className="text-right px-4 py-2.5 font-semibold">Total</th>
                <th className="text-right px-4 py-2.5 font-semibold">Paid</th>
                <th className="text-right px-4 py-2.5 font-semibold">Due / Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPurchases.map((pur) => {
                const dt: PurchaseDocType = pur.docType || 'purchase_bill';
                const due =
                  dt === 'purchase_bill' ? round2(Math.max(0, pur.grandTotal - pur.paidAmount)) : 0;
                return (
                  <tr key={pur.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono-num text-slate-600">{pur.invoiceDate}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-num font-semibold text-slate-900">
                          {pur.invoiceNumber}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-semibold rounded ${
                            dt === 'purchase_order'
                              ? 'bg-amber-100 text-amber-800'
                              : dt === 'debit_note'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {dt === 'purchase_order'
                            ? 'PO'
                            : dt === 'debit_note'
                              ? 'Debit Note'
                              : 'Bill'}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{pur.supplierName}</td>
                    <td className="px-4 py-2.5 font-mono-num text-slate-500">
                      {pur.supplierGstin || 'Unregistered'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-num text-slate-700">
                      {pur.items.length}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-num font-semibold text-slate-900">
                      {formatINR(pur.grandTotal)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-num text-emerald-700">
                      {dt === 'purchase_bill' ? formatINR(pur.paidAmount) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-num">
                      {dt === 'purchase_order' ? (
                        pur.convertedToBillId ? (
                          <span className="text-emerald-700 font-semibold">Converted to Bill</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              const bill = convertPurchaseOrderToBill(pur.id);
                              if (bill) {
                                setSaveNotice(
                                  `Converted PO ${pur.invoiceNumber} → Purchase Bill ${bill.invoiceNumber} and updated stock!`,
                                );
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#0078FF] hover:bg-blue-700 rounded"
                          >
                            <ArrowRightLeft className="w-3 h-3" />
                            Convert PO → Bill
                          </button>
                        )
                      ) : dt === 'debit_note' ? (
                        <span className="text-rose-700 font-medium">Returned</span>
                      ) : (
                        <span className={due > 0 ? 'font-medium text-amber-700' : 'text-emerald-700'}>
                          {due > 0 ? formatINR(due) : 'Settled'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredPurchases.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                    No purchase entries recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bill Lightbox Modal */}
      {zoomedBillOpen && scanPreview && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center p-4"
          onClick={() => setZoomedBillOpen(false)}
        >
          <div
            className="bg-white rounded-xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">{scanPreview.fileName}</span>
              <button
                type="button"
                onClick={() => setZoomedBillOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-slate-100 p-3 flex items-center justify-center">
              {scanPreview.isPdf ? (
                <iframe
                  src={scanPreview.url}
                  title="Scanned PDF bill"
                  className="w-full h-[78vh] bg-white rounded"
                />
              ) : (
                <img
                  src={scanPreview.url}
                  alt="Scanned purchase bill full view"
                  className="max-w-full max-h-[78vh] object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
      </div>

      <MiraCameraCaptureModal
        open={cameraModalOpen}
        onClose={() => setCameraModalOpen(false)}
        onCaptureFile={(file) => void processBillFile(file, file.name)}
      />

      <MiraMemoryModal
        open={memoryModalOpen}
        memory={currentMemory}
        onClose={() => setMemoryModalOpen(false)}
        onDeleteRule={deleteMiraMemoryRule}
        onClearAll={clearMiraMemory}
      />

      <AddItemModal
        open={addItemModalOpen}
        canSeeCost={activeStaff.permissions.viewPurchaseCost}
        initialName={targetRowIdx !== null ? rows[targetRowIdx]?.name || '' : ''}
        onClose={() => {
          setAddItemModalOpen(false);
          setTargetRowIdx(null);
        }}
        onSaveItem={(itemData, editId) => {
          const savedId = saveItem(itemData, editId);
          lastCreatedItemRef.current = { ...itemData, id: savedId };
          return savedId;
        }}
        onSaved={(savedId) => {
          const created = lastCreatedItemRef.current;
          lastCreatedItemRef.current = null;
          if (created && created.id === savedId) {
            if (targetRowIdx !== null) {
              updateRow(targetRowIdx, {
                itemId: savedId,
                name: created.name,
                hsnCode: created.hsnCode,
                unit: created.unit,
                purchaseRate:
                  rows[targetRowIdx]?.purchaseRate > 0
                    ? rows[targetRowIdx].purchaseRate
                    : created.unitCost,
                mrp: created.mrp,
                gstRate: created.gstRate,
                batchNo: created.batchNo,
                expiryDate: created.expiryDate,
              });
            } else {
              const newRow: EditablePurchaseRow = {
                itemId: savedId,
                name: created.name,
                hsnCode: created.hsnCode,
                batchNo: created.batchNo,
                expiryDate: created.expiryDate,
                qty: 1,
                unit: created.unit,
                purchaseRate: created.unitCost,
                mrp: created.mrp,
                gstRate: created.gstRate,
                discountPct: 0,
                lineTotal: calcPurchaseRowMetrics(
                  1,
                  created.unitCost,
                  0,
                  created.gstRate,
                  taxMode,
                ).lineTotal,
              };
              setRows((prev) => {
                const emptyIdx = prev.findIndex((r) => !r.name.trim() && r.purchaseRate <= 0);
                if (emptyIdx >= 0) {
                  return prev.map((r, i) => (i === emptyIdx ? newRow : r));
                }
                return [...prev, newRow];
              });
            }
          }
          setAddItemModalOpen(false);
          setTargetRowIdx(null);
        }}
      />
    </div>
  );
}
