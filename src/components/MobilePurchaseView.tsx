import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  MoreVertical,
  Plus,
  ScanBarcode,
  ScanLine,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type {
  InventoryItem,
  Party,
  PurchaseDocType,
  TaxMode,
  UnitType,
} from '../types/pos';
import { round2, todayISO } from '../utils/posMath';

export interface MobilePurchaseLine {
  itemId?: string;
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
  lineTotal: number;
}

interface MobilePurchaseViewProps {
  docType: PurchaseDocType;
  invoiceNumber: string;
  invoiceDate: string;
  onInvoiceNumberChange: (val: string) => void;
  onInvoiceDateChange: (val: string) => void;
  suppliers: Party[];
  supplierId: string;
  customSupplierName: string;
  onSelectSupplier: (id: string) => void;
  onCustomSupplierNameChange: (val: string) => void;
  transportRef: string;
  onTransportRefChange: (val: string) => void;
  notes: string;
  onNotesChange: (val: string) => void;
  stateCode: string;
  onStateCodeChange: (code: string) => void;
  indianStates: Array<{ code: string; name: string }>;
  taxMode: TaxMode;
  onTaxModeChange: (next: TaxMode) => void;
  items: InventoryItem[];
  allUnits: string[];
  rows: MobilePurchaseLine[];
  onAddLine: (line: MobilePurchaseLine) => void;
  onRemoveLine: (idx: number) => void;
  onOpenNewItemModal: () => void;
  onOpenScanBill: () => void;
  roundOffEnabled: boolean;
  onRoundOffEnabledChange: (checked: boolean) => void;
  isCashPurchase: boolean;
  onCashPurchaseChange: (paid: boolean) => void;
  paidAmount: string;
  onPaidAmountChange: (val: string) => void;
  onSave: (saveAndNew: boolean) => void;
  saveNotice?: string;
  errorNotice?: string;
  onBack?: () => void;
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso || todayISO()}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${day}/${m}/${y}`;
}

export function MobilePurchaseView({
  docType,
  invoiceNumber,
  invoiceDate,
  onInvoiceNumberChange,
  onInvoiceDateChange,
  suppliers,
  supplierId,
  customSupplierName,
  onSelectSupplier,
  onCustomSupplierNameChange,
  transportRef,
  onTransportRefChange,
  notes,
  onNotesChange,
  stateCode,
  onStateCodeChange,
  indianStates,
  taxMode,
  onTaxModeChange,
  items,
  allUnits,
  rows,
  onAddLine,
  onRemoveLine,
  onOpenNewItemModal,
  onOpenScanBill,
  roundOffEnabled,
  onRoundOffEnabledChange,
  isCashPurchase,
  onCashPurchaseChange,
  paidAmount,
  onPaidAmountChange,
  onSave,
  saveNotice,
  errorNotice,
  onBack,
}: MobilePurchaseViewProps) {
  const [pmtTerms, setPmtTerms] = useState<'0' | '15' | '30' | '45'>('15');
  const [billingName, setBillingName] = useState('');
  const [discountPct, setDiscountPct] = useState('');
  const [discountRs, setDiscountRs] = useState('0.00');
  const [payTypeLabel, setPayTypeLabel] = useState<'cash' | 'upi' | 'bank' | 'credit'>(
    isCashPurchase ? 'cash' : 'credit',
  );
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  // Full-screen "Add Items to Purchase" state
  const [addItemOpen, setAddItemOpen] = useState(false);
  const [itemQuery, setItemQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(true);
  const [draftItem, setDraftItem] = useState<InventoryItem | null>(null);
  const [draftQty, setDraftQty] = useState('1');
  const [draftUnit, setDraftUnit] = useState<UnitType>('PCS');
  const [draftMrp, setDraftMrp] = useState('');
  const [draftRate, setDraftRate] = useState('');
  const [draftTaxMode, setDraftTaxMode] = useState<TaxMode>(taxMode);
  const [draftGst, setDraftGst] = useState(0);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (errorNotice || saveNotice) {
      bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [errorNotice, saveNotice]);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === supplierId),
    [suppliers, supplierId],
  );

  const filledRows = useMemo(
    () => rows.filter((r) => r.name.trim() && r.qty > 0),
    [rows],
  );

  const filteredItems = useMemo(() => {
    const q = itemQuery.trim().toLowerCase();
    return items.filter((it) => {
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        it.barcode.toLowerCase().includes(q) ||
        it.sku.toLowerCase().includes(q)
      );
    });
  }, [items, itemQuery]);

  const totals = useMemo(() => {
    let totalQty = 0;
    let totalDisc = 0;
    let totalTax = 0;
    let subtotal = 0;
    for (const r of filledRows) {
      totalQty += Number(r.qty) || 0;
      const gross = round2(r.qty * r.purchaseRate);
      const disc = round2(gross * (Math.min(100, Math.max(0, r.discountPct || 0)) / 100));
      const net = round2(gross - disc);
      const tax =
        taxMode === 'inclusive'
          ? r.gstRate > 0
            ? round2(net - net / (1 + r.gstRate / 100))
            : 0
          : round2(net * (r.gstRate / 100));
      totalDisc += disc;
      totalTax += tax;
      subtotal += taxMode === 'inclusive' ? round2(net - tax) : net;
    }
    const extraDisc = Math.max(0, Number(discountRs) || 0);
    const rawTotal = Math.max(0, round2(subtotal + totalTax - extraDisc));
    const finalTotal = roundOffEnabled ? Math.round(rawTotal) : rawTotal;
    const roundDelta = round2(finalTotal - rawTotal);
    return {
      totalQty: round2(totalQty),
      totalDisc: round2(totalDisc + extraDisc),
      totalTax: round2(totalTax),
      subtotal: round2(subtotal),
      roundDelta,
      finalTotal,
    };
  }, [filledRows, taxMode, discountRs, roundOffEnabled]);

  const effectivePaid = isCashPurchase
    ? paidAmount === ''
      ? totals.finalTotal
      : Math.max(0, Number(paidAmount) || 0)
    : Math.max(0, Number(paidAmount) || 0);
  const balanceDue = Math.max(0, round2(totals.finalTotal - effectivePaid));

  function openAddItemPage() {
    setDraftItem(null);
    setItemQuery('');
    setDraftQty('1');
    setDraftUnit((allUnits[0] as UnitType) || 'PCS');
    setDraftMrp('');
    setDraftRate('');
    setDraftTaxMode(taxMode);
    setDraftGst(0);
    setDropdownOpen(true);
    setAddItemOpen(true);
    setTimeout(() => nameInputRef.current?.focus(), 60);
  }

  function pickSavedItem(it: InventoryItem) {
    setDraftItem(it);
    setItemQuery(it.name);
    setDraftQty('1');
    setDraftUnit(it.unit);
    setDraftMrp(it.mrp > 0 ? String(it.mrp) : '');
    setDraftRate(it.unitCost > 0 ? String(it.unitCost) : '');
    setDraftGst(it.gstRate || 0);
    setDropdownOpen(false);
  }

  function commitDraftPurchaseItem(keepOpen: boolean) {
    const name = (draftItem?.name || itemQuery).trim();
    if (!name) return;
    const qty = Math.max(0.001, Number(draftQty) || 1);
    const rate = Math.max(0, Number(draftRate) || 0);
    const mrp = Math.max(0, Number(draftMrp) || 0);
    const gst = draftItem ? draftItem.gstRate || 0 : draftGst;
    const gross = round2(qty * rate);
    const lineTotal =
      draftTaxMode === 'inclusive'
        ? gross
        : round2(gross * (1 + gst / 100));

    onAddLine({
      itemId: draftItem?.id || '',
      name,
      hsnCode: draftItem?.hsnCode || '2106',
      batchNo: draftItem?.batchNo || 'NEW-01',
      expiryDate: draftItem?.expiryDate || '2027-12-31',
      qty,
      unit: draftUnit,
      purchaseRate: rate,
      mrp,
      gstRate: gst,
      discountPct: 0,
      lineTotal,
    });

    if (keepOpen) {
      setDraftItem(null);
      setItemQuery('');
      setDraftQty('1');
      setDraftMrp('');
      setDraftRate('');
      setDropdownOpen(true);
      setTimeout(() => nameInputRef.current?.focus(), 40);
    } else {
      setAddItemOpen(false);
    }
  }

  const draftSub = round2((Number(draftQty) || 0) * (Number(draftRate) || 0));
  const draftTaxAmt =
    draftGst > 0
      ? draftTaxMode === 'inclusive'
        ? round2(draftSub - draftSub / (1 + draftGst / 100))
        : round2(draftSub * (draftGst / 100))
      : 0;
  const draftTotal = draftTaxMode === 'inclusive' ? draftSub : round2(draftSub + draftTaxAmt);

  const pageTitle =
    docType === 'purchase_order'
      ? 'Purchase Order'
      : docType === 'debit_note'
        ? 'Debit Note'
        : 'Purchase';

  return (
    <div className="md:hidden fixed inset-0 z-[45] bg-[#F1F5F9] text-slate-900 flex flex-col overflow-hidden">
      {/* White Vyapar Purchase Header */}
      <header className="shrink-0 h-[52px] px-2 bg-white border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="w-10 h-10 inline-flex items-center justify-center rounded-full text-slate-800 active:bg-slate-100 shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <h1 className="text-[17px] font-bold text-slate-900 truncate">{pageTitle}</h1>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onOpenScanBill}
            aria-label="Scan purchase bill"
            className="w-9 h-9 inline-flex items-center justify-center rounded-full text-[#0070E0] active:bg-blue-50"
          >
            <ScanLine className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setMoreMenuOpen(true)}
            aria-label="Purchase settings"
            className="w-9 h-9 inline-flex items-center justify-center rounded-full text-slate-600 active:bg-slate-100"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </header>

      <div ref={bodyScrollRef} className="flex-1 min-h-0 overflow-y-auto pb-6">
      {/* Bill No. | Date Split Row */}
      <section className="bg-white border-b border-slate-200 grid grid-cols-2 divide-x divide-slate-200">
        <label className="px-3.5 py-2.5 block">
          <span className="block text-[11px] font-medium text-slate-500">Bill No.</span>
          <input
            type="text"
            value={invoiceNumber}
            onChange={(e) => onInvoiceNumberChange(e.target.value)}
            className="mt-0.5 w-full bg-transparent text-[13.5px] font-bold font-mono-num text-slate-900 focus:outline-none p-0"
          />
        </label>

        <label className="px-3.5 py-2.5 block">
          <span className="block text-[11px] font-medium text-slate-500">Date</span>
          <input
            type="date"
            value={invoiceDate}
            onChange={(e) => onInvoiceDateChange(e.target.value)}
            className="mt-0.5 w-full bg-transparent text-[13.5px] font-bold font-mono-num text-slate-900 focus:outline-none p-0"
          />
        </label>
      </section>

      {/* Alerts */}
      {(saveNotice || errorNotice) && (
        <div className="mx-3 mt-2.5 space-y-1">
          {saveNotice && (
            <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{saveNotice}</span>
            </div>
          )}
          {errorNotice && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
              {errorNotice}
            </div>
          )}
        </div>
      )}

      {/* Main White Form Section */}
      <section className="mt-2 bg-white border-y border-slate-200 px-3.5 py-4 space-y-4">
        {/* Pmt. Terms | Due On */}
        <div className="grid grid-cols-2 gap-3">
          <div className="relative">
            <label className="absolute -top-2 left-3 px-1 bg-white text-[11px] font-medium text-slate-500 pointer-events-none">
              Pmt. Terms
            </label>
            <select
              value={pmtTerms}
              onChange={(e) => setPmtTerms(e.target.value as '0' | '15' | '30' | '45')}
              className="w-full h-11 px-3 bg-white border border-slate-300 rounded-lg text-[13.5px] font-medium text-slate-900 focus:border-[#0070E0] focus:outline-none"
            >
              <option value="0">Due on Receipt</option>
              <option value="15">Net 15</option>
              <option value="30">Net 30</option>
              <option value="45">Net 45</option>
            </select>
          </div>

          <div className="relative">
            <label className="absolute -top-2 left-3 px-1 bg-white text-[11px] font-medium text-slate-500 pointer-events-none">
              Due On
            </label>
            <div className="w-full h-11 px-3 bg-white border border-slate-300 rounded-lg text-[13.5px] font-mono-num text-slate-800 flex items-center">
              {addDays(invoiceDate, Number(pmtTerms))}
            </div>
          </div>
        </div>

        {/* Party Name* with Party Balance above right */}
        <div>
          <div className="flex items-center justify-end mb-1">
            <span className="text-[11px] font-medium text-slate-500">
              Party Balance:{' '}
              <span
                className={`font-mono-num font-bold ${
                  (selectedSupplier?.currentBalance || 0) < 0
                    ? 'text-[#E11D48]'
                    : 'text-emerald-700'
                }`}
              >
                Rs {Math.abs(selectedSupplier?.currentBalance || 0).toFixed(2)}
              </span>
            </span>
          </div>
          <div className="relative">
            <label className="absolute -top-2 left-3 px-1 bg-white text-[11px] font-medium text-[#0070E0] pointer-events-none">
              Party Name*
            </label>
            <select
              value={supplierId}
              onChange={(e) => onSelectSupplier(e.target.value)}
              className="w-full h-12 px-3.5 bg-white border-[1.5px] border-[#0070E0] rounded-lg text-[14px] font-semibold text-slate-900 uppercase focus:outline-none appearance-none"
            >
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              <option value="__custom__">+ New / Custom Supplier</option>
            </select>
            <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
          {supplierId === '__custom__' && (
            <input
              type="text"
              value={customSupplierName}
              onChange={(e) => onCustomSupplierNameChange(e.target.value)}
              placeholder="Enter supplier name *"
              className="mt-2.5 w-full h-11 px-3.5 bg-white border border-slate-300 rounded-lg text-[13.5px] text-slate-900 focus:border-[#0070E0] focus:outline-none"
            />
          )}
        </div>

        {/* Billing Name(Optional) */}
        <div className="relative">
          <label className="absolute -top-2 left-3 px-1 bg-white text-[11px] font-medium text-slate-500 pointer-events-none">
            Billing Name(Optional)
          </label>
          <input
            type="text"
            value={billingName || selectedSupplier?.name || ''}
            onChange={(e) => setBillingName(e.target.value)}
            placeholder="Billing Name"
            className="w-full h-12 px-3.5 bg-white border border-slate-300 rounded-lg text-[14px] text-slate-900 uppercase placeholder:normal-case placeholder:text-slate-400 focus:border-[#0070E0] focus:outline-none"
          />
        </div>

        {/* E-Way Bill No. */}
        <div className="relative">
          <label className="absolute -top-2 left-3 px-1 bg-white text-[11px] font-medium text-slate-500 pointer-events-none">
            E-Way Bill No.
          </label>
          <input
            type="text"
            value={transportRef}
            onChange={(e) => onTransportRefChange(e.target.value)}
            placeholder="E-Way Bill No."
            className="w-full h-12 px-3.5 bg-white border border-slate-300 rounded-lg text-[14px] font-mono-num text-slate-900 placeholder:text-slate-400 focus:border-[#0070E0] focus:outline-none"
          />
        </div>

        {/* Billed Items Summary Cards (matches frame 00:51) */}
        {filledRows.length > 0 && (
          <div className="space-y-2 pt-1">
            {filledRows.map((row, idx) => {
              const sub = round2(row.qty * row.purchaseRate);
              return (
                <div
                  key={`${row.name}-${idx}`}
                  className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-3 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-[10.5px] font-mono-num text-slate-500 shrink-0">
                        #{idx + 1}
                      </span>
                      <p className="text-[13.5px] font-bold text-slate-900 uppercase truncate">
                        {row.name}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[13.5px] font-bold font-mono-num text-slate-900">
                        Rs {row.lineTotal.toFixed(0)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const realIdx = rows.indexOf(row);
                          if (realIdx >= 0) onRemoveLine(realIdx);
                        }}
                        aria-label={`Remove ${row.name}`}
                        className="p-1 text-slate-400 active:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11.5px] text-slate-500 font-mono-num">
                    <span>Item Subtotal</span>
                    <span>
                      {row.qty} {row.unit} x {row.purchaseRate} = Rs {sub.toFixed(0)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11.5px] text-slate-500 font-mono-num">
                    <span>Tax : {row.gstRate}%</span>
                    <span>Rs {Math.max(0, round2(row.lineTotal - sub)).toFixed(0)}</span>
                  </div>
                </div>
              );
            })}

            <div className="grid grid-cols-2 gap-x-4 gap-y-1 pt-1.5 text-[11.5px] text-slate-500 font-mono-num">
              <div>Total Disc: {totals.totalDisc.toFixed(2)}</div>
              <div className="text-right">Total Tax Amt: {totals.totalTax.toFixed(2)}</div>
              <div>Total Qty: {totals.totalQty}</div>
              <div className="text-right font-semibold text-slate-700">
                Subtotal: {totals.subtotal.toFixed(2)}
              </div>
            </div>
          </div>
        )}

        {/* "+ Add Items (Optional)" + Barcode Button */}
        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={openAddItemPage}
            className="flex-1 h-11 px-4 rounded-lg border border-slate-300 bg-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 active:bg-slate-50 whitespace-nowrap"
          >
            <span className="w-5 h-5 rounded-full bg-[#0070E0] text-white inline-flex items-center justify-center shrink-0">
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
            </span>
            <span className="text-[#0070E0]">Add Items</span>
            {filledRows.length === 0 && (
              <span className="text-slate-400 font-normal">(Optional)</span>
            )}
          </button>
          <button
            type="button"
            onClick={onOpenScanBill}
            aria-label="Scan bill or barcode"
            className="w-12 h-11 rounded-lg border border-slate-300 bg-white text-[#0070E0] inline-flex items-center justify-center active:bg-blue-50 shrink-0"
          >
            <ScanBarcode className="w-5 h-5" />
          </button>
        </div>
      </section>

      {/* Discount & Charges Section (matches frame 00:53) */}
      <section className="mt-2.5 bg-white border-y border-slate-200 px-3.5 py-3.5 space-y-3.5 text-[13px]">
        <h2 className="text-[13.5px] font-bold text-slate-900">Discount &amp; Charges</h2>

        {/* Discount % / Rs */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-700 font-medium">Discount</span>
          <div className="flex items-center gap-2">
            <div className="inline-flex h-9 rounded-lg border border-amber-300 overflow-hidden">
              <input
                type="number"
                inputMode="decimal"
                min="0"
                max="100"
                value={discountPct}
                onChange={(e) => {
                  const val = e.target.value;
                  setDiscountPct(val);
                  const pct = Math.min(100, Math.max(0, Number(val) || 0));
                  setDiscountRs(round2((totals.subtotal + totals.totalTax) * (pct / 100)).toFixed(2));
                }}
                className="w-14 px-2 text-right font-mono-num text-xs focus:outline-none"
              />
              <span className="px-2 bg-amber-100 text-amber-800 text-xs font-bold inline-flex items-center">
                %
              </span>
            </div>

            <div className="inline-flex h-9 rounded-lg border border-slate-300 overflow-hidden">
              <span className="px-2 bg-slate-100 text-slate-600 text-xs font-semibold inline-flex items-center">
                Rs
              </span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={discountRs}
                onChange={(e) => {
                  setDiscountRs(e.target.value);
                  setDiscountPct('');
                }}
                className="w-20 px-2 text-right font-mono-num text-xs focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Round Off */}
        <div className="flex items-center justify-between">
          <label className="inline-flex items-center gap-2.5 text-slate-700 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={roundOffEnabled}
              onChange={(e) => onRoundOffEnabledChange(e.target.checked)}
              className="w-4 h-4 accent-[#0070E0]"
            />
            <span>Round Off</span>
          </label>
          <div className="w-32 pb-0.5 border-b border-dotted border-slate-400 flex items-center justify-between font-mono-num text-[13px]">
            <span className="text-slate-600">Rs</span>
            <span className="font-semibold text-slate-900">
              {totals.roundDelta.toFixed(2)}
            </span>
          </div>
        </div>
      </section>

      {/* Total Amount / Paid / Balance Due Soft Band */}
      <section className="px-3.5 py-3.5 bg-[#F2F6FA] border-b border-slate-200 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[14.5px] font-bold text-slate-900">Total Amount</span>
          <div className="w-40 pb-1 border-b-2 border-dotted border-slate-400 flex items-center justify-between font-mono-num text-[15px] font-bold text-slate-900">
            <span>Rs</span>
            <span>{totals.finalTotal > 0 ? totals.finalTotal.toFixed(2) : ''}</span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <label className="inline-flex items-center gap-2.5 text-[14px] font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isCashPurchase}
              onChange={(e) => {
                const checked = e.target.checked;
                onCashPurchaseChange(checked);
                onPaidAmountChange(checked ? String(totals.finalTotal) : '0');
                setPayTypeLabel(checked ? 'cash' : 'credit');
              }}
              className="w-4 h-4 accent-[#0070E0]"
            />
            <span>Paid</span>
          </label>
          <div className="w-40 pb-0.5 border-b-2 border-dotted border-[#0070E0] flex items-center justify-between font-mono-num text-[14.5px] font-bold">
            <span className="text-slate-700">Rs</span>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              disabled={!isCashPurchase}
              value={
                !isCashPurchase
                  ? '0'
                  : paidAmount === ''
                    ? totals.finalTotal > 0
                      ? String(totals.finalTotal)
                      : ''
                    : paidAmount
              }
              onChange={(e) => onPaidAmountChange(e.target.value)}
              placeholder="0.00"
              className="w-full text-right bg-transparent focus:outline-none disabled:text-slate-400"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-[14px] font-bold text-[#059669]">Balance Due</span>
          <div className="w-40 flex items-center justify-between font-mono-num text-[14.5px] font-bold">
            <span className="text-slate-800">Rs</span>
            <span className={balanceDue > 0 ? 'text-[#E11D48]' : 'text-[#059669]'}>
              {balanceDue.toFixed(2)}
            </span>
          </div>
        </div>
      </section>

      {/* Payment Type / State of Supply / Description */}
      <section className="mt-2 bg-white border-y border-slate-200 px-3.5 py-3.5 space-y-3.5 text-[13px]">
        <div className="flex items-center justify-between gap-3">
          <span className="text-slate-600 font-medium">Payment Type</span>
          <select
            value={payTypeLabel}
            onChange={(e) => {
              const v = e.target.value as 'cash' | 'upi' | 'bank' | 'credit';
              setPayTypeLabel(v);
              const paid = v !== 'credit';
              onCashPurchaseChange(paid);
              onPaidAmountChange(paid ? String(totals.finalTotal) : '0');
            }}
            className="h-9 px-3 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-900"
          >
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
            <option value="bank">Bank Transfer</option>
            <option value="credit">Credit</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-slate-600 font-medium">State of Supply</span>
          <select
            value={stateCode}
            onChange={(e) => onStateCodeChange(e.target.value)}
            className="h-9 max-w-[180px] px-2.5 bg-transparent text-xs font-bold text-slate-900"
          >
            {indianStates.map((st) => (
              <option key={st.code} value={st.code}>
                {st.name}
              </option>
            ))}
          </select>
        </div>

        <div className="relative pt-1">
          <label className="absolute -top-1 left-3 px-1 bg-white text-[11px] font-medium text-slate-500 pointer-events-none">
            Description
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => onNotesChange(e.target.value)}
            placeholder="Add Note"
            className="w-full h-12 px-3.5 bg-white border border-slate-300 rounded-lg text-[13.5px] text-slate-900 placeholder:text-slate-400 focus:border-[#0070E0] focus:outline-none"
          />
        </div>
      </section>

      </div>

      {/* Flat Edge-to-Edge Vyapar Bottom Bar: Save & New | Blue Save | ⋮ */}
      <footer className="shrink-0 h-[calc(54px+env(safe-area-inset-bottom))] bg-white border-t border-slate-200 flex items-stretch pb-[env(safe-area-inset-bottom)]">
        <button
          type="button"
          onClick={() => onSave(true)}
          className="flex-1 bg-white text-slate-800 text-[14.5px] font-semibold active:bg-slate-50"
        >
          Save &amp; New
        </button>
        <button
          type="button"
          onClick={() => onSave(false)}
          className="flex-1 bg-[#0070E0] text-white text-[14.5px] font-bold active:opacity-90"
        >
          Save
        </button>
        <button
          type="button"
          onClick={() => setMoreMenuOpen(true)}
          aria-label="More options"
          className="w-11 bg-white border-l border-slate-100 text-[#0070E0] inline-flex items-center justify-center shrink-0"
        >
          <MoreVertical className="w-5 h-5" />
        </button>
      </footer>

      {/* FULL-SCREEN: Add Items to Purchase (matches frames 00:33 & 00:50) */}
      {addItemOpen && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-[#F1F5F9] text-slate-900">
          <header className="h-[54px] px-2 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1 min-w-0">
              <button
                type="button"
                onClick={() => setAddItemOpen(false)}
                aria-label="Back to Purchase"
                className="w-10 h-10 inline-flex items-center justify-center rounded-full text-slate-800 active:bg-slate-100 shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h2 className="text-[17px] font-bold text-slate-900 truncate">
                Add Items to Purchase
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setAddItemOpen(false);
                onOpenNewItemModal();
              }}
              aria-label="New catalog item"
              className="w-10 h-10 inline-flex items-center justify-center rounded-full text-slate-600 active:bg-slate-100 shrink-0"
            >
              <Settings className="w-5 h-5" />
            </button>
          </header>

          <div className="flex-1 min-h-0 overflow-y-auto pb-20">
            <div className="bg-white p-4 space-y-4">
              {/* Item Name + Anchored "Showing Saved Items" Dropdown */}
              <div className="relative">
                <label className="absolute -top-2 left-3 px-1 bg-white text-[11px] font-medium text-[#0070E0] z-10 pointer-events-none">
                  Item Name
                </label>
                <input
                  ref={nameInputRef}
                  type="text"
                  value={itemQuery}
                  onFocus={() => setDropdownOpen(true)}
                  onChange={(e) => {
                    setItemQuery(e.target.value);
                    setDraftItem(null);
                    setDropdownOpen(true);
                  }}
                  placeholder="Type item name"
                  className={`w-full h-12 px-3.5 pr-9 bg-white rounded-lg text-[14.5px] font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none ${
                    dropdownOpen
                      ? 'border-[1.5px] border-[#0070E0]'
                      : 'border border-slate-300'
                  }`}
                />
                {itemQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setItemQuery('');
                      setDraftItem(null);
                      setDropdownOpen(true);
                      nameInputRef.current?.focus();
                    }}
                    className="w-8 h-8 absolute right-1 top-2 inline-flex items-center justify-center text-slate-400"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}

                {dropdownOpen && (
                  <div className="absolute left-0 right-0 top-[calc(100%+2px)] z-30 bg-white border border-slate-200 rounded-xl shadow-xl max-h-[52dvh] overflow-y-auto">
                    <div className="sticky top-0 bg-white px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between">
                      <span className="text-[12.5px] font-semibold text-slate-800">
                        Showing Saved Items
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAddItemOpen(false);
                          onOpenNewItemModal();
                        }}
                        className="text-[12.5px] font-semibold text-[#0070E0]"
                      >
                        Add New Item
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {filteredItems.map((it) => {
                        const out = it.stockQty <= 0;
                        return (
                          <button
                            key={it.id}
                            type="button"
                            onClick={() => pickSavedItem(it)}
                            className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left active:bg-slate-50"
                          >
                            <div className="min-w-0">
                              <p className="text-[13.5px] font-medium text-slate-900 uppercase truncate">
                                {it.name}
                              </p>
                              <p className="text-[12px] text-slate-500 mt-0.5 font-mono-num">
                                In Stock:{' '}
                                <span className={out ? 'text-[#E11D48] font-semibold' : 'text-slate-600'}>
                                  {it.stockQty}
                                </span>
                              </p>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Quantity | Unit */}
              <div className="grid grid-cols-2 gap-3">
                <div className="relative">
                  <label className="absolute -top-2 left-3 px-1 bg-white text-[11px] font-medium text-slate-500 pointer-events-none">
                    Quantity
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={draftQty}
                    onFocus={(e) => {
                      setDropdownOpen(false);
                      e.currentTarget.select();
                    }}
                    onChange={(e) => setDraftQty(e.target.value)}
                    className="w-full h-12 px-3.5 bg-white border border-slate-300 focus:border-[#0070E0] rounded-lg text-[14.5px] font-mono-num font-semibold text-slate-900 focus:outline-none"
                  />
                </div>
                <div className="relative">
                  <label className="absolute -top-2 left-3 px-1 bg-white text-[11px] font-medium text-slate-500 pointer-events-none">
                    Unit
                  </label>
                  <select
                    value={draftUnit}
                    onChange={(e) => setDraftUnit(e.target.value as UnitType)}
                    className="w-full h-12 px-3 bg-white border border-slate-300 focus:border-[#0070E0] rounded-lg text-[14px] font-medium text-slate-900 focus:outline-none"
                  >
                    {allUnits.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* MRP */}
              <div className="relative">
                <label className="absolute -top-2 left-3 px-1 bg-white text-[11px] font-medium text-slate-500 pointer-events-none">
                  MRP
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={draftMrp}
                  onFocus={() => setDropdownOpen(false)}
                  onChange={(e) => setDraftMrp(e.target.value)}
                  placeholder="MRP"
                  className="w-full h-12 px-3.5 bg-white border border-slate-300 focus:border-[#0070E0] rounded-lg text-[14.5px] font-mono-num text-slate-900 focus:outline-none"
                />
              </div>

              {/* Rate (Price/Unit) | Without Tax / With Tax */}
              <div className="grid grid-cols-2 gap-3">
                <div className="relative">
                  <label className="absolute -top-2 left-3 px-1 bg-white text-[11px] font-medium text-slate-500 pointer-events-none">
                    Rate (Price/Unit)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={draftRate}
                    onFocus={(e) => {
                      setDropdownOpen(false);
                      e.currentTarget.select();
                    }}
                    onChange={(e) => setDraftRate(e.target.value)}
                    placeholder="Rate (Price/Unit)"
                    className="w-full h-12 px-3.5 bg-white border border-slate-300 focus:border-[#0070E0] rounded-lg text-[14.5px] font-mono-num font-semibold text-slate-900 focus:outline-none"
                  />
                </div>
                <select
                  value={draftTaxMode}
                  onChange={(e) => setDraftTaxMode(e.target.value as TaxMode)}
                  className="w-full h-12 px-3 bg-white border border-slate-300 focus:border-[#0070E0] rounded-lg text-[13.5px] font-medium text-slate-900 focus:outline-none"
                >
                  <option value="exclusive">Without Tax</option>
                  <option value="inclusive">With Tax</option>
                </select>
              </div>
            </div>

            {/* Totals & Taxes */}
            <div className="mt-3 bg-white p-4 space-y-2.5 text-[13px]">
              <h3 className="text-[14px] font-bold text-slate-900">Totals &amp; Taxes</h3>
              <div className="flex items-center justify-between text-slate-600">
                <span>Subtotal (Rate x Qty)</span>
                <span className="font-mono-num font-semibold text-slate-900">
                  Rs {draftSub.toFixed(2)}
                </span>
              </div>
              {draftGst > 0 && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>Tax ({draftGst}%)</span>
                  <span className="font-mono-num font-semibold text-slate-900">
                    Rs {draftTaxAmt.toFixed(2)}
                  </span>
                </div>
              )}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between font-bold text-slate-900">
                <span>Total Amount</span>
                <span className="font-mono-num text-[15px]">Rs {draftTotal.toFixed(2)}</span>
              </div>
            </div>
          </div>

          <footer className="fixed bottom-0 left-0 right-0 z-40 h-[54px] bg-white border-t border-slate-200 grid grid-cols-2 pb-[env(safe-area-inset-bottom)]">
            <button
              type="button"
              disabled={!draftItem && !itemQuery.trim()}
              onClick={() => commitDraftPurchaseItem(true)}
              className="h-full bg-white text-slate-800 text-[14.5px] font-semibold disabled:opacity-40 active:bg-slate-50"
            >
              Save &amp; New
            </button>
            <button
              type="button"
              disabled={!draftItem && !itemQuery.trim()}
              onClick={() => commitDraftPurchaseItem(false)}
              className="h-full bg-[#E11D48] text-white text-[14.5px] font-bold disabled:opacity-40 active:opacity-90"
            >
              Save
            </button>
          </footer>
        </div>
      )}

      {/* Tax Mode / Settings Sheet */}
      {moreMenuOpen && (
        <div className="fixed inset-0 z-[60] flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-slate-900/50"
            onClick={() => setMoreMenuOpen(false)}
          />
          <div className="relative bg-white rounded-t-3xl p-4 pb-[calc(18px+env(safe-area-inset-bottom))] space-y-3">
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto" />
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Purchase Options</h3>
              <button
                type="button"
                onClick={() => setMoreMenuOpen(false)}
                className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-600">Tax Calculation</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onTaxModeChange('exclusive')}
                  className={`h-10 rounded-xl text-xs font-bold border ${
                    taxMode === 'exclusive'
                      ? 'bg-[#0070E0] text-white border-[#0070E0]'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  Without Tax
                </button>
                <button
                  type="button"
                  onClick={() => onTaxModeChange('inclusive')}
                  className={`h-10 rounded-xl text-xs font-bold border ${
                    taxMode === 'inclusive'
                      ? 'bg-[#0070E0] text-white border-[#0070E0]'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  With Tax
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setMoreMenuOpen(false);
                onOpenScanBill();
              }}
              className="w-full h-11 rounded-xl bg-blue-50 border border-blue-200 text-[#0070E0] text-xs font-bold inline-flex items-center justify-center gap-2"
            >
              <ScanLine className="w-4 h-4" />
              <span>Scan Purchase Bill with AI</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
