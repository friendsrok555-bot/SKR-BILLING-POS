import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Loader2,
  Mic,
  Minus,
  MoreVertical,
  PauseCircle,
  Plus,
  Printer,
  RotateCcw,
  Scale,
  ScanBarcode,
  Settings,
  Sparkles,
  Square,
  Trash2,
  TrendingUp,
  Truck,
  X,
  Zap,
} from 'lucide-react';
import { ChevronRight } from 'lucide-react';
import type {
  BillingMode,
  BillingUnitMode,
  InventoryItem,
  InvoiceLineItem,
  Party,
  PricingTier,
  SalesDocType,
  ShopSettings,
  TaxMode,
  TransportDetails,
} from '../types/pos';
import type { ColorThemePalette } from '../utils/colorThemes';
import {
  formatINR,
  getDefaultBillingUnitMode,
  parseWeighingScaleBarcode,
  resolveUnitOption,
  round2,
} from '../utils/posMath';
import { SALES_DOC_LABELS } from '../utils/invoiceThemes';
import { CustomerPartyPicker } from './CustomerPartyPicker';
import type { DashboardTargetScreen } from '../views/DashboardView';

type QuickPaymentType = 'cash' | 'udhar';

export type MobileSaleTheme = ColorThemePalette & {
  primaryText: '#FFFFFF' | '#0F172A';
  accentText: '#FFFFFF' | '#0F172A';
  hasCustomAccent: boolean;
};

export interface MobileResolvedLine {
  item: InventoryItem;
  qty: number;
  baseUnitRate: number;
  customRate?: number;
  lineDiscountPct: number;
  lineDiscountAmt: number;
  customName?: string;
  customItemNote?: string;
  billingUnitMode: BillingUnitMode;
  serialNo?: string;
  computed: InvoiceLineItem;
}

export interface MobileSaleViewProps {
  shop: ShopSettings;
  theme: MobileSaleTheme;
  nextBillNo: string;
  items: InventoryItem[];
  customers: Party[];
  selectedParty?: Party;
  selectedPartyId: string;
  walkInPartyName: string;
  walkInPartyPhone: string;
  onSelectParty: (id: string) => void;
  onChangeWalkInParty: (name: string, phone?: string) => void;
  onSaveNewParty: (partyData: Omit<Party, 'id'>) => string;
  onUpdateParty: (partyData: Omit<Party, 'id'>, existingId: string) => string;

  docType: SalesDocType;
  posDocTypes: SalesDocType[];
  onDocTypeChange: (nextDoc: SalesDocType) => void;
  effectiveBillingMode: BillingMode;
  onBillingModeToggle: (nextMode: BillingMode) => void;
  taxMode: TaxMode;
  onTaxModeChange: (next: TaxMode) => void;
  pricingTier: PricingTier;
  onPricingTierChange: (tier: PricingTier) => void;
  invoiceDate: string;
  onInvoiceDateChange: (val: string) => void;
  selectedStateCode: string;
  onStateChange: (code: string) => void;
  indianStates: Array<{ code: string; name: string }>;
  isQuoteOrOrder: boolean;
  validUntil: string;
  onValidUntilChange: (val: string) => void;
  transportDetails: TransportDetails;
  onTransportDetailsChange: React.Dispatch<React.SetStateAction<TransportDetails>>;
  customField1Val: string;
  onCustomField1Change: (val: string) => void;
  customField2Val: string;
  onCustomField2Change: (val: string) => void;
  counterOptions: string[];
  onCounterChange: (counterId: string) => void;

  canSeeProfit: boolean;
  showProfit: boolean;
  onToggleShowProfit: () => void;
  canSeePurchasePrice?: boolean;
  showPurchasePrice?: boolean;
  onToggleShowPurchasePrice?: () => void;

  resolvedLines: MobileResolvedLine[];
  totalBillQty: number;
  totalLineDiscountAmt: number;
  totalLineTaxAmt: number;
  subtotalTaxable: number;
  totalMrpSavings: number;
  totalCostOfGoods: number;
  roundOffEnabled: boolean;
  onRoundOffEnabledChange: (checked: boolean) => void;
  roundOffDelta: number;
  displayPayable: number;

  paymentType: QuickPaymentType;
  onPaymentTypeChange: (next: QuickPaymentType) => void;
  paymentRefNo: string;
  onPaymentRefNoChange: (val: string) => void;
  receivedEnabled: boolean;
  onReceivedEnabledChange: (checked: boolean) => void;
  receivedTouched: boolean;
  onReceivedTouchedChange: (touched: boolean) => void;
  receivedAmount: string;
  onReceivedAmountChange: (val: string) => void;
  effectiveReceivedDisplay: number;
  balanceDueDisplay: number;

  heldCarts: Array<{ id: string; label: string }>;
  onRecallHeldCart: (id: string) => void;
  onHoldBill: () => void;
  onClearBill: () => void;
  onAddItemToCart: (item: InventoryItem, addQty?: number) => void;
  onAddCustomItem: (name: string) => void;
  onUpdateCartQty: (itemId: string, nextQty: number) => void;
  onUpdateCartRate: (itemId: string, nextRate?: number) => void;
  onUpdateCartAmount?: (
    itemId: string,
    qty: number,
    targetLineTotal: number,
    gstRate: number,
    lineDiscountPct: number,
  ) => void;
  onUpdateCartName: (itemId: string, nextName: string) => void;
  onUpdateCartDiscountPct: (itemId: string, nextPct?: number) => void;
  onUpdateCartGstRate: (itemId: string, nextGst?: number) => void;
  onToggleCartUnitMode: (itemId: string, mode?: BillingUnitMode) => void;
  onSavePartyRate?: (item: InventoryItem, unitRate: number, billingUnitMode: BillingUnitMode) => void;
  savePartyRatesOnBill?: boolean;
  onSavePartyRatesOnBillChange?: (checked: boolean) => void;
  customRateCountForParty?: number;

  onSaveAction: (action: 'save' | 'print' | 'preview' | 'save_new') => void;
  onPrimaryCheckout: () => void;
  onOpenScanner: (tab: 'barcode' | 'scale') => void;
  onOpenAddItemModal: () => void;

  aiOrderText: string;
  onAiOrderTextChange: (val: string) => void;
  aiParsing: boolean;
  aiRecording: boolean;
  aiFeedback: string;
  onToggleMicRecording: () => void;
  onRunAiParser: (text: string) => void;

  savedNotice: string;
  holdAlert: string;
  lastCounterSync: string;

  onNavigate?: (screen: DashboardTargetScreen) => void;
  onClose?: () => void;
}

const GST_RATE_OPTIONS = [0, 5, 12, 18, 28];

export function MobileSaleView(props: MobileSaleViewProps) {
  const {
    shop,
    theme,
    nextBillNo,
    items,
    customers,
    selectedParty,
    selectedPartyId,
    walkInPartyName,
    walkInPartyPhone,
    onSelectParty,
    onChangeWalkInParty,
    onSaveNewParty,
    onUpdateParty,
    docType,
    posDocTypes,
    onDocTypeChange,
    effectiveBillingMode,
    onBillingModeToggle,
    taxMode,
    onTaxModeChange,
    pricingTier,
    onPricingTierChange,
    invoiceDate,
    onInvoiceDateChange,
    selectedStateCode,
    onStateChange,
    indianStates,
    isQuoteOrOrder,
    validUntil,
    onValidUntilChange,
    transportDetails,
    onTransportDetailsChange,
    customField1Val,
    onCustomField1Change,
    customField2Val,
    onCustomField2Change,
    counterOptions,
    onCounterChange,
    canSeeProfit,
    showProfit,
    onToggleShowProfit,
    canSeePurchasePrice = false,
    showPurchasePrice = false,
    onToggleShowPurchasePrice,
    resolvedLines,
    totalBillQty,
    totalLineDiscountAmt,
    totalLineTaxAmt,
    subtotalTaxable,
    totalMrpSavings,
    totalCostOfGoods,
    roundOffEnabled,
    onRoundOffEnabledChange,
    roundOffDelta,
    displayPayable,
    paymentType,
    onPaymentTypeChange,
    paymentRefNo,
    onPaymentRefNoChange,
    receivedEnabled,
    onReceivedEnabledChange,
    receivedTouched,
    onReceivedTouchedChange,
    receivedAmount,
    onReceivedAmountChange,
    effectiveReceivedDisplay,
    balanceDueDisplay,
    heldCarts,
    onRecallHeldCart,
    onHoldBill,
    onClearBill,
    onAddItemToCart,
    onAddCustomItem,
    onUpdateCartQty,
    onUpdateCartRate,
    onUpdateCartAmount,
    onUpdateCartName,
    onUpdateCartDiscountPct,
    onUpdateCartGstRate,
    onToggleCartUnitMode,
    onSavePartyRate,
    savePartyRatesOnBill = false,
    onSavePartyRatesOnBillChange,
    customRateCountForParty = 0,
    onSaveAction,
    onPrimaryCheckout,
    onOpenScanner,
    onOpenAddItemModal,
    aiOrderText,
    onAiOrderTextChange,
    aiParsing,
    aiRecording,
    aiFeedback,
    onToggleMicRecording,
    onRunAiParser,
    savedNotice,
    holdAlert,
    lastCounterSync,
    onNavigate,
    onClose,
  } = props;

  const [itemSheetOpen, setItemSheetOpen] = useState(false);
  const [itemSearch, setItemSearch] = useState('');
  const [itemDropdownOpen, setItemDropdownOpen] = useState(true);
  const [draftItem, setDraftItem] = useState<InventoryItem | null>(null);
  const [draftQty, setDraftQty] = useState('1');
  const [draftUnitMode, setDraftUnitMode] = useState<BillingUnitMode>('primary');
  const [draftMrp, setDraftMrp] = useState('');
  const [draftRate, setDraftRate] = useState('');
  const [draftTaxMode, setDraftTaxMode] = useState<TaxMode>(taxMode);
  const [billingNameDraft, setBillingNameDraft] = useState('');
  const [optionsSheetOpen, setOptionsSheetOpen] = useState(false);
  const [saveSheetOpen, setSaveSheetOpen] = useState(false);
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
  const [amountDrafts, setAmountDrafts] = useState<Record<string, string>>({});
  const [aiSheetOpen, setAiSheetOpen] = useState(false);
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const isCashMode = paymentType !== 'udhar';

  const cartQtyById = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of resolvedLines) {
      map.set(line.item.id, line.qty);
    }
    return map;
  }, [resolvedLines]);

  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return items.filter((it) => {
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        it.aliases.toLowerCase().includes(q) ||
        it.barcode.toLowerCase().includes(q) ||
        it.sku.toLowerCase().includes(q)
      );
    });
  }, [items, itemSearch]);

  function resetDraftItem() {
    setDraftItem(null);
    setItemSearch('');
    setDraftQty('1');
    setDraftUnitMode('primary');
    setDraftMrp('');
    setDraftRate('');
    setDraftTaxMode(taxMode);
    setItemDropdownOpen(true);
  }

  function openItemPicker() {
    resetDraftItem();
    setItemSheetOpen(true);
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 60);
  }

  function selectCatalogItem(it: InventoryItem) {
    const defaultMode = getDefaultBillingUnitMode(it, pricingTier);
    const unitInfo = resolveUnitOption(it, defaultMode);
    const partyRate = selectedParty?.customPrices?.[it.id];
    const baseTierRate =
      partyRate !== undefined
        ? partyRate
        : pricingTier === 'wholesale'
          ? it.wholesalePrice
          : it.retailPrice;
    const rate =
      unitInfo.convFactor > 1 ? round2(baseTierRate / unitInfo.convFactor) : baseTierRate;
    setDraftItem(it);
    setItemSearch(it.name);
    setDraftQty('1');
    setDraftUnitMode(defaultMode);
    setDraftMrp(it.mrp > 0 ? String(it.mrp) : '');
    setDraftRate(rate > 0 ? String(rate) : '');
    setDraftTaxMode(taxMode);
    setItemDropdownOpen(false);
  }

  function commitDraftItem(keepOpen: boolean) {
    const q = Math.max(0.001, Number(draftQty) || 1);
    const r = Number(draftRate);
    if (draftItem) {
      const existing = cartQtyById.get(draftItem.id) ?? 0;
      onAddItemToCart(draftItem, q);
      if (existing > 0) {
        onUpdateCartQty(draftItem.id, round2(existing + q));
      } else if (q !== 1) {
        onUpdateCartQty(draftItem.id, q);
      }
      if (draftUnitMode !== getDefaultBillingUnitMode(draftItem, pricingTier)) {
        onToggleCartUnitMode(draftItem.id, draftUnitMode);
      }
      if (Number.isFinite(r) && r >= 0 && draftRate.trim() !== '') {
        onUpdateCartRate(draftItem.id, r);
      }
    } else if (itemSearch.trim()) {
      onAddCustomItem(itemSearch.trim());
    } else {
      return;
    }

    if (keepOpen) {
      resetDraftItem();
      setTimeout(() => searchInputRef.current?.focus(), 40);
    } else {
      setItemSheetOpen(false);
    }
  }

  function handleSearchEnter() {
    const raw = itemSearch.trim();
    if (!raw) return;
    const scale = parseWeighingScaleBarcode(raw);
    if (scale) {
      const matched = items.find(
        (i) =>
          i.barcode.includes(scale.skuPrefix) ||
          i.sku.toLowerCase().includes(scale.skuPrefix.toLowerCase()),
      );
      if (matched) {
        selectCatalogItem(matched);
        setDraftQty(String(scale.weightKg));
        return;
      }
    }
    const exact = items.find(
      (i) =>
        i.barcode.toLowerCase() === raw.toLowerCase() ||
        i.sku.toLowerCase() === raw.toLowerCase(),
    );
    if (exact) {
      selectCatalogItem(exact);
      return;
    }
    if (filteredItems.length === 1) {
      selectCatalogItem(filteredItems[0]);
    }
  }

  const draftSubtotal = round2((Number(draftQty) || 0) * (Number(draftRate) || 0));
  const draftGstRate = draftItem ? draftItem.gstRate || 0 : 0;
  const draftTaxAmt =
    effectiveBillingMode === 'gst' && draftGstRate > 0
      ? draftTaxMode === 'inclusive'
        ? round2(draftSubtotal - draftSubtotal / (1 + draftGstRate / 100))
        : round2(draftSubtotal * (draftGstRate / 100))
      : 0;
  const draftGrandTotal =
    draftTaxMode === 'inclusive' ? draftSubtotal : round2(draftSubtotal + draftTaxAmt);

  const draftUnitInfo = draftItem ? resolveUnitOption(draftItem, draftUnitMode) : null;
  const draftUnitCost = draftItem
    ? draftUnitInfo && draftUnitInfo.convFactor > 1
      ? round2(draftItem.unitCost / draftUnitInfo.convFactor)
      : draftItem.unitCost
    : 0;

  const liveProfit = round2(displayPayable - totalCostOfGoods);
  const liveMarginPct = displayPayable > 0 ? round2((liveProfit / displayPayable) * 100) : 0;

  const activeDocLabel = SALES_DOC_LABELS[docType]?.label || 'Sale';

  return (
    <div className="flex md:hidden flex-col flex-1 h-full min-h-0 bg-[#F1F5F9] text-slate-900">
      {/* Vyapar-Style Compact Top App Bar (52px) */}
      <header className="h-[52px] px-2 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0 z-20">
        <div className="flex items-center gap-1 min-w-0">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Back to Home"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-700 active:bg-slate-100 shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <h1 className="text-[16px] font-bold text-slate-900 truncate leading-tight">
            {docType === 'tax_invoice' || docType === 'non_gst_bill' ? 'Sale' : activeDocLabel}
          </h1>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Credit | Cash Toggle Pill */}
          <div className="inline-flex items-center p-0.5 rounded-full bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => {
                onPaymentTypeChange('udhar');
                onReceivedEnabledChange(true);
                onReceivedTouchedChange(false);
                onReceivedAmountChange('0');
              }}
              style={
                !isCashMode
                  ? { backgroundColor: '#2563EB', color: '#FFFFFF' }
                  : undefined
              }
              className={`h-8 px-3 text-xs font-bold rounded-full whitespace-nowrap transition-colors ${
                !isCashMode ? 'shadow-xs' : 'text-slate-600'
              }`}
            >
              Credit
            </button>
            <button
              type="button"
              onClick={() => {
                if (paymentType === 'udhar') {
                  onPaymentTypeChange('cash');
                  onReceivedEnabledChange(true);
                  onReceivedTouchedChange(false);
                  onReceivedAmountChange('');
                }
              }}
              style={
                isCashMode
                  ? { backgroundColor: '#059669', color: '#FFFFFF' }
                  : undefined
              }
              className={`h-8 px-3 text-xs font-bold rounded-full whitespace-nowrap transition-colors ${
                isCashMode ? 'shadow-xs' : 'text-slate-600'
              }`}
            >
              Cash
            </button>
          </div>

          <button
            type="button"
            onClick={() => setOptionsSheetOpen(true)}
            aria-label="Invoice settings"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-700 active:bg-slate-100 shrink-0"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Scrollable Invoice Form */}
      <div className="flex-1 min-h-0 overflow-y-auto pb-24 space-y-2.5">
        {/* Vyapar Invoice No. & Date 2-Column Split Row */}
        <section className="bg-white border-b border-slate-200 grid grid-cols-2 divide-x divide-slate-200">
          <button
            type="button"
            onClick={() => setOptionsSheetOpen(true)}
            className="px-3.5 py-2.5 text-left active:bg-slate-50"
          >
            <span className="block text-[11px] font-medium text-slate-500">Invoice No.</span>
            <span className="mt-0.5 flex items-center gap-1 text-sm font-bold font-mono-num text-slate-900">
              <span>{nextBillNo}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </span>
          </button>

          <label className="px-3.5 py-2.5 block active:bg-slate-50 cursor-pointer">
            <span className="block text-[11px] font-medium text-slate-500">Date</span>
            <input
              type="date"
              value={invoiceDate}
              onChange={(e) => onInvoiceDateChange(e.target.value)}
              aria-label="Invoice Date"
              className="mt-0.5 w-full bg-transparent text-sm font-bold font-mono-num text-slate-900 focus:outline-none p-0"
            />
          </label>
        </section>

        {/* Notices / Sync Alerts */}
        {(savedNotice || holdAlert || lastCounterSync) && (
          <div className="mx-3 px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs space-y-1">
            {savedNotice && (
              <div className="flex items-center gap-2 font-semibold text-emerald-700">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{savedNotice}</span>
              </div>
            )}
            {holdAlert && <div className="font-semibold text-rose-700">{holdAlert}</div>}
            {lastCounterSync && (
              <div className="flex items-center gap-1.5 text-blue-700 font-medium">
                <Zap className="w-3.5 h-3.5 shrink-0" />
                <span>{lastCounterSync}</span>
              </div>
            )}
          </div>
        )}

        {/* Held Bills Quick Switcher */}
        {heldCarts.length > 0 && (
          <div className="px-3 flex items-center gap-2 overflow-x-auto pb-0.5">
            {heldCarts.map((hc) => (
              <button
                key={hc.id}
                type="button"
                onClick={() => onRecallHeldCart(hc.id)}
                className="h-9 px-3 shrink-0 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold whitespace-nowrap active:scale-[0.98]"
              >
                Recall: {hc.label}
              </button>
            ))}
          </div>
        )}

        {/* Floating-Label Outlined Party / Billing / E-Way Section (Vyapar Video Style) */}
        <section className="bg-white border-y border-slate-200 px-3.5 py-4 space-y-4">
          {/* Customer / Party Name* */}
          <div>
            {selectedParty && selectedParty.id !== 'pty_walkin' && (
              <div className="flex items-center justify-end mb-1">
                <span className="text-[11px] font-medium text-slate-500">
                  Party Balance:{' '}
                  <span
                    className={`font-mono-num font-bold ${
                      selectedParty.currentBalance > 0
                        ? 'text-emerald-700'
                        : selectedParty.currentBalance < 0
                          ? 'text-[#E11D48]'
                          : 'text-slate-700'
                    }`}
                  >
                    Rs {Math.abs(selectedParty.currentBalance).toFixed(2)}
                    {selectedParty.currentBalance > 0
                      ? ' Dr'
                      : selectedParty.currentBalance < 0
                        ? ' Cr'
                        : ''}
                  </span>
                </span>
              </div>
            )}
            <CustomerPartyPicker
              customers={customers}
              selectedPartyId={selectedPartyId}
              walkInPartyName={walkInPartyName}
              walkInPartyPhone={walkInPartyPhone}
              defaultStateCode={shop.stateCode}
              onSelectParty={onSelectParty}
              onChangeWalkInParty={onChangeWalkInParty}
              onSaveNewParty={onSaveNewParty}
              onUpdateParty={onUpdateParty}
              placeholder="Party Name*"
            />
          </div>

          {/* Floating-Label Billing Name(Optional) */}
          <div className="relative">
            <label className="absolute -top-2 left-3 px-1 bg-white text-[11px] font-medium text-[#0070E0] pointer-events-none">
              Billing Name(Optional)
            </label>
            <input
              type="text"
              value={
                selectedPartyId === 'pty_walkin'
                  ? walkInPartyName
                  : billingNameDraft || selectedParty?.name || ''
              }
              onChange={(e) => {
                if (selectedPartyId === 'pty_walkin') {
                  onChangeWalkInParty(e.target.value, walkInPartyPhone);
                } else {
                  setBillingNameDraft(e.target.value);
                }
              }}
              placeholder="Cash Sale / Billing Name"
              className="w-full h-12 px-3.5 bg-white border-[1.5px] border-[#0070E0] rounded-lg text-[14px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          {/* Floating-Label E-Way Bill No. */}
          <div className="relative">
            <label className="absolute -top-2 left-3 px-1 bg-white text-[11px] font-medium text-slate-500 pointer-events-none">
              E-Way Bill No.
            </label>
            <input
              type="text"
              value={transportDetails.ewayBillNo || ''}
              onChange={(e) =>
                onTransportDetailsChange((prev) => ({
                  ...prev,
                  ewayBillNo: e.target.value,
                }))
              }
              placeholder="E-Way Bill No."
              className="w-full h-12 px-3.5 bg-white border border-slate-300 rounded-lg text-[14px] font-mono-num text-slate-900 placeholder:text-slate-400 focus:border-[#0070E0] focus:outline-none"
            />
          </div>

          {selectedPartyId === 'pty_walkin' && (
            <div className="relative">
              <label className="absolute -top-2 left-3 px-1 bg-white text-[11px] font-medium text-slate-500 pointer-events-none">
                Phone Number (Optional)
              </label>
              <input
                type="tel"
                inputMode="tel"
                value={walkInPartyPhone}
                onChange={(e) => onChangeWalkInParty(walkInPartyName, e.target.value)}
                placeholder="Customer phone"
                className="w-full h-11 px-3.5 bg-white border border-slate-300 rounded-lg text-[13px] font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#0070E0] focus:outline-none"
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <button
              type="button"
              onClick={() => setOptionsSheetOpen(true)}
              className="inline-flex items-center gap-1 font-medium text-slate-600"
            >
              <span>{effectiveBillingMode === 'gst' ? 'With GST' : 'Without GST'}</span>
              <span aria-hidden="true">·</span>
              <span>{pricingTier === 'wholesale' ? 'Wholesale' : 'Retail'}</span>
            </button>
            <button
              type="button"
              onClick={() => setOptionsSheetOpen(true)}
              className="font-semibold text-[#0070E0] whitespace-nowrap"
            >
              Settings
            </button>
          </div>
        </section>

        {/* Billed Items + Full-Width Add Items Button (Vyapar Style) */}
        <section className="bg-white border-y border-slate-200 px-3.5 py-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-800">
              Billed Items
              {resolvedLines.length > 0 && (
                <span className="ml-1.5 font-mono-num font-medium text-slate-400">
                  ({resolvedLines.length} · {totalBillQty} qty)
                </span>
              )}
            </h2>
            <div className="flex items-center gap-2">
              {canSeePurchasePrice && onToggleShowPurchasePrice && (
                <button
                  type="button"
                  onClick={onToggleShowPurchasePrice}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${
                    showPurchasePrice
                      ? 'bg-sky-50 border-sky-200 text-sky-800'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  {showPurchasePrice ? (
                    <Eye className="w-3 h-3 text-sky-700" />
                  ) : (
                    <EyeOff className="w-3 h-3 text-slate-500" />
                  )}
                  {showPurchasePrice ? 'Hide Cost' : 'Show Cost'}
                </button>
              )}
              {resolvedLines.length > 0 && (
                <button
                  type="button"
                  onClick={onClearBill}
                  className="text-[11px] font-semibold text-rose-600 whitespace-nowrap py-0.5 px-1"
                >
                  Clear All
                </button>
              )}
            </div>
          </div>

          {resolvedLines.length > 0 && (
            <div className="space-y-2">
              {resolvedLines.map((line, idx) => {
                const { item, qty, baseUnitRate, lineDiscountPct, billingUnitMode, computed } =
                  line;
                const isAdhoc = item.id.startsWith('adhoc_');
                const unitInfo = resolveUnitOption(item, billingUnitMode);
                const hasMultiUnit = unitInfo.hasMultiUnit;
                const convFactor = unitInfo.convFactor;
                const activeUnit = unitInfo.unit;
                const availStock = round2(item.stockQty * convFactor);
                const remainingStock = round2(availStock - qty);
                const isShort = !isAdhoc && remainingStock < 0;
                const isExpanded = expandedItemId === item.id;
                const displayName = line.customName || item.name;
                const gstRate = computed.gstRate ?? item.gstRate;

                return (
                  <div
                    key={item.id}
                    className="bg-slate-50/70 border border-slate-200 rounded-xl p-3 space-y-2"
                  >
                    {/* Top Row: #Name & Amount */}
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedItemId(isExpanded ? null : item.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-mono-num text-slate-400 shrink-0">
                            #{idx + 1}
                          </span>
                          <span className="text-sm font-bold text-slate-900 truncate">
                            {displayName}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                          <span className="font-mono-num text-slate-700">
                            {qty} {activeUnit} × {formatINR(baseUnitRate)}
                          </span>
                          {!isAdhoc && (
                            <span
                              className={`font-mono-num font-medium ${
                                isShort ? 'text-rose-600' : 'text-emerald-700'
                              }`}
                            >
                              {isShort
                                ? `Short ${Math.abs(remainingStock)}`
                                : `Bal ${remainingStock}`}
                            </span>
                          )}
                          {lineDiscountPct > 0 && (
                            <span className="font-mono-num text-amber-700">
                              Disc {lineDiscountPct}%
                            </span>
                          )}
                          {effectiveBillingMode === 'gst' && gstRate > 0 && (
                            <span className="font-mono-num">Tax {gstRate}%</span>
                          )}
                          {canSeePurchasePrice && showPurchasePrice && (
                            <span className="font-mono-num font-semibold text-sky-700">
                              Cost {formatINR(computed.unit_cost_at_sale)}
                            </span>
                          )}
                          {canSeeProfit && showProfit && (
                            <span
                              className={`font-mono-num font-semibold ${
                                computed.lineProfit < 0 ? 'text-rose-600' : 'text-emerald-700'
                              }`}
                            >
                              {computed.lineProfit >= 0 ? '+' : ''}
                              {formatINR(computed.lineProfit)}
                            </span>
                          )}
                        </div>
                      </button>

                      <div className="text-right shrink-0">
                        <button
                          type="button"
                          onClick={() => setExpandedItemId(isExpanded ? null : item.id)}
                          className="text-sm font-mono-num font-bold text-slate-900"
                        >
                          {formatINR(computed.lineTotal)}
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedItemId(isExpanded ? null : item.id)}
                          className="block ml-auto inline-flex items-center gap-0.5 text-[11px] font-semibold text-blue-600 mt-0.5"
                        >
                          {isExpanded ? 'Done' : 'Edit'}
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Qty Stepper + Unit + Remove */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center bg-white rounded-lg p-0.5 border border-slate-200">
                        <button
                          type="button"
                          aria-label={`Decrease quantity of ${displayName}`}
                          onClick={() => {
                            setQtyDrafts((prev) => {
                              if (!(item.id in prev)) return prev;
                              const next = { ...prev };
                              delete next[item.id];
                              return next;
                            });
                            onUpdateCartQty(item.id, round2(qty - 1));
                          }}
                          className="w-9 h-8 inline-flex items-center justify-center rounded-md text-slate-700 active:bg-slate-100"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`Quantity of ${displayName}`}
                          value={qtyDrafts[item.id] ?? String(qty)}
                          onFocus={(e) => {
                            setQtyDrafts((prev) => ({ ...prev, [item.id]: String(qty) }));
                            e.currentTarget.select();
                          }}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (!/^\d*\.?\d{0,3}$/.test(raw)) return;
                            setQtyDrafts((prev) => ({ ...prev, [item.id]: raw }));
                            if (raw === '' || raw === '.') return;
                            const parsed = Number(raw);
                            if (Number.isFinite(parsed) && parsed > 0) {
                              onUpdateCartQty(item.id, parsed);
                            }
                          }}
                          onBlur={() => {
                            setQtyDrafts((prev) => {
                              if (!(item.id in prev)) return prev;
                              const next = { ...prev };
                              delete next[item.id];
                              return next;
                            });
                          }}
                          className="w-12 h-8 text-center text-xs font-mono-num font-bold text-slate-900 bg-transparent focus:outline-none"
                        />
                        <button
                          type="button"
                          aria-label={`Increase quantity of ${displayName}`}
                          onClick={() => {
                            setQtyDrafts((prev) => {
                              if (!(item.id in prev)) return prev;
                              const next = { ...prev };
                              delete next[item.id];
                              return next;
                            });
                            onUpdateCartQty(item.id, round2(qty + 1));
                          }}
                          className="w-9 h-8 inline-flex items-center justify-center rounded-md text-slate-700 active:bg-slate-100"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        {hasMultiUnit && (
                          <button
                            type="button"
                            onClick={() => onToggleCartUnitMode(item.id)}
                            className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 active:bg-slate-100 whitespace-nowrap"
                          >
                            {activeUnit}
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Remove ${displayName}`}
                          onClick={() => onUpdateCartQty(item.id, 0)}
                          className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 active:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Expanded Inline Controls */}
                    {isExpanded && (
                      <div className="pt-2.5 border-t border-slate-200/80 grid grid-cols-2 gap-2.5 text-xs">
                        {isAdhoc && (
                          <div className="col-span-2">
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                              Item Name
                            </label>
                            <input
                              type="text"
                              value={displayName}
                              onChange={(e) => onUpdateCartName(item.id, e.target.value)}
                              className="w-full h-10 px-3 bg-white border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                        )}
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Rate ({activeUnit})
                          </label>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="any"
                            value={line.customRate ?? baseUnitRate}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              if (e.target.value === '') {
                                onUpdateCartRate(item.id, undefined);
                              } else if (Number.isFinite(val) && val >= 0) {
                                onUpdateCartRate(item.id, val);
                              }
                            }}
                            className="w-full h-10 px-3 font-mono-num font-semibold bg-white border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>

                        {onUpdateCartAmount && (
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                              Amount (₹)
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              aria-label={`Amount for ${displayName}`}
                              value={amountDrafts[item.id] ?? computed.lineTotal.toFixed(2)}
                              onFocus={(e) => {
                                setAmountDrafts((prev) => ({
                                  ...prev,
                                  [item.id]: computed.lineTotal.toFixed(2),
                                }));
                                e.currentTarget.select();
                              }}
                              onChange={(e) => {
                                const raw = e.target.value;
                                if (!/^\d*\.?\d{0,2}$/.test(raw)) return;
                                setAmountDrafts((prev) => ({ ...prev, [item.id]: raw }));
                                if (raw === '' || raw === '.') return;
                                const parsed = Number(raw);
                                if (Number.isFinite(parsed) && parsed >= 0) {
                                  onUpdateCartAmount(
                                    item.id,
                                    qty,
                                    parsed,
                                    computed.gstRate,
                                    lineDiscountPct,
                                  );
                                }
                              }}
                              onBlur={() => {
                                setAmountDrafts((prev) => {
                                  if (!(item.id in prev)) return prev;
                                  const next = { ...prev };
                                  delete next[item.id];
                                  return next;
                                });
                              }}
                              className="w-full h-10 px-3 font-mono-num font-bold bg-white border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                        )}

                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Discount (%)
                          </label>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            max="100"
                            step="any"
                            value={lineDiscountPct || ''}
                            placeholder="0"
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => {
                              if (e.target.value === '') {
                                onUpdateCartDiscountPct(item.id, undefined);
                              } else {
                                onUpdateCartDiscountPct(item.id, Number(e.target.value));
                              }
                            }}
                            className="w-full h-10 px-3 font-mono-num font-semibold bg-white border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>

                        {onSavePartyRate &&
                          selectedPartyId !== 'pty_walkin' &&
                          !isAdhoc &&
                          line.customRate !== undefined &&
                          (() => {
                            const convFactor = resolveUnitOption(
                              item,
                              line.billingUnitMode,
                            ).convFactor;
                            const primaryEquiv = round2(baseUnitRate * convFactor);
                            const savedVal = selectedParty?.customPrices?.[item.id];
                            const isSavedMatch =
                              savedVal !== undefined && Math.abs(savedVal - primaryEquiv) < 0.01;
                            return (
                              <div className="col-span-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSavePartyRate(item, baseUnitRate, line.billingUnitMode)
                                  }
                                  className={`w-full h-9 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                                    isSavedMatch
                                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                      : 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
                                  }`}
                                >
                                  {isSavedMatch ? (
                                    <>
                                      <BookmarkCheck className="w-3.5 h-3.5" />
                                      Saved for {selectedParty?.name || 'Party'} (₹{primaryEquiv}/{item.unit})
                                    </>
                                  ) : (
                                    <>
                                      <Bookmark className="w-3.5 h-3.5" />
                                      Save ₹{baseUnitRate}/{activeUnit} as {selectedParty?.name || 'Party'}&apos;s Rate
                                    </>
                                  )}
                                </button>
                              </div>
                            );
                          })()}

                        {effectiveBillingMode === 'gst' && (
                          <div className="col-span-2">
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                              GST Rate
                            </label>
                            <div className="grid grid-cols-5 gap-1.5">
                              {GST_RATE_OPTIONS.map((rate) => (
                                <button
                                  key={rate}
                                  type="button"
                                  onClick={() => onUpdateCartGstRate(item.id, rate)}
                                  style={
                                    gstRate === rate
                                      ? { backgroundColor: theme.accent, color: theme.accentText }
                                      : undefined
                                  }
                                  className={`h-9 rounded-lg text-xs font-mono-num font-semibold border ${
                                    gstRate === rate
                                      ? 'border-transparent'
                                      : 'bg-white border-slate-200 text-slate-700'
                                  }`}
                                >
                                  {rate}%
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Vyapar Totals Summary Strip (matches frame 00:51) */}
          {resolvedLines.length > 0 && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 pt-2 border-t border-slate-200 text-[11.5px] text-slate-500 font-mono-num">
              <div>Total Disc: {totalLineDiscountAmt.toFixed(2)}</div>
              <div className="text-right">Total Tax Amt: {totalLineTaxAmt.toFixed(2)}</div>
              <div>Total Qty: {totalBillQty}</div>
              <div className="text-right font-semibold text-slate-700">
                Subtotal: {subtotalTaxable.toFixed(2)}
              </div>
            </div>
          )}

          {/* Vyapar "+ Add Items (Optional)" Outlined Button + Square Barcode Button */}
          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={openItemPicker}
              className="flex-1 h-11 px-4 rounded-lg border border-slate-300 bg-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 active:bg-slate-50 whitespace-nowrap shadow-[0_1px_1px_rgba(15,23,42,0.03)]"
            >
              <span className="w-5 h-5 rounded-full bg-[#0070E0] text-white inline-flex items-center justify-center shrink-0">
                <Plus className="w-3.5 h-3.5 stroke-[3]" />
              </span>
              <span className="text-[#0070E0]">Add Items</span>
              <span className="text-slate-400 font-normal">(Optional)</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenScanner('barcode')}
              aria-label="Scan barcode"
              className="w-12 h-11 rounded-lg border border-slate-300 bg-white text-[#0070E0] inline-flex items-center justify-center active:bg-blue-50 shrink-0 shadow-[0_1px_1px_rgba(15,23,42,0.03)]"
            >
              <ScanBarcode className="w-5 h-5" />
            </button>
          </div>

          {/* Secondary Compact Helpers (Scale & Voice AI) */}
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => onOpenScanner('scale')}
              className="h-8 px-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 inline-flex items-center gap-1.5 font-medium"
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Scale Scan</span>
            </button>
            <button
              type="button"
              onClick={() => setAiSheetOpen(true)}
              className="h-8 px-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 inline-flex items-center gap-1.5 font-medium"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#0070E0]" />
              <span>Voice Order</span>
            </button>
          </div>
        </section>

        {/* Vyapar Total Amount / Received / Balance Due Card */}
        <section className="bg-white border-y border-slate-200 px-3.5 py-3.5 space-y-3 text-xs">
          {(totalLineDiscountAmt > 0 || totalLineTaxAmt > 0) && (
            <div className="space-y-1.5 pb-2 border-b border-slate-100">
              <div className="flex items-center justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono-num font-semibold text-slate-800">
                  {formatINR(subtotalTaxable)}
                </span>
              </div>
              {totalLineDiscountAmt > 0 && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>Discount</span>
                  <span className="font-mono-num font-semibold text-amber-700">
                    -{formatINR(totalLineDiscountAmt)}
                  </span>
                </div>
              )}
              {totalLineTaxAmt > 0 && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>Tax (GST)</span>
                  <span className="font-mono-num font-semibold text-slate-800">
                    {formatINR(totalLineTaxAmt)}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Round Off */}
          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-2 text-slate-600 font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                checked={roundOffEnabled}
                onChange={(e) => onRoundOffEnabledChange(e.target.checked)}
                style={{ accentColor: theme.accent }}
                className="w-4 h-4 rounded border-slate-300"
              />
              <span>Round Off</span>
            </label>
            <span className="font-mono-num font-semibold text-slate-700">
              {roundOffDelta === 0
                ? '0'
                : roundOffDelta > 0
                  ? `+${roundOffDelta}`
                  : String(roundOffDelta)}
            </span>
          </div>

          {/* Total Amount (Prominent Dotted Underline Row like Vyapar) */}
          <div className="flex items-center justify-between gap-4 pt-1">
            <span className="text-sm font-bold text-slate-900">Total Amount</span>
            <div className="w-36 pb-1 border-b-2 border-dotted border-slate-400 text-right font-mono-num text-base font-bold text-slate-900">
              {formatINR(displayPayable)}
            </div>
          </div>

          {/* Received & Balance Due */}
          {!isQuoteOrOrder && (
            <>
              <div className="flex items-center justify-between gap-4">
                <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={receivedEnabled}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      onReceivedEnabledChange(checked);
                      onReceivedTouchedChange(true);
                      onReceivedAmountChange(checked ? String(displayPayable) : '0');
                    }}
                    style={{ accentColor: '#2563EB' }}
                    className="w-4 h-4 rounded border-slate-300"
                  />
                  <span>Received</span>
                </label>
                <div className="w-36 flex items-center border-b border-slate-400 pb-0.5">
                  <span className="text-xs font-semibold text-slate-400 mr-1">₹</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    disabled={!receivedEnabled}
                    value={
                      !receivedEnabled
                        ? '0'
                        : receivedTouched
                          ? receivedAmount
                          : displayPayable > 0
                            ? String(effectiveReceivedDisplay)
                            : ''
                    }
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => {
                      onReceivedTouchedChange(true);
                      onReceivedAmountChange(e.target.value);
                    }}
                    placeholder="0.00"
                    className="w-full text-right font-mono-num text-sm font-bold text-slate-900 bg-transparent disabled:text-slate-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 pt-0.5">
                <span className="text-sm font-bold text-emerald-700">Balance Due</span>
                <span
                  className={`text-sm font-mono-num font-bold ${
                    balanceDueDisplay > 0 ? 'text-amber-700' : 'text-emerald-700'
                  }`}
                >
                  {formatINR(balanceDueDisplay)}
                </span>
              </div>
            </>
          )}

          {/* Payment Type Selector */}
          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-600">Payment Type</span>
            <select
              aria-label="Payment Type"
              value={paymentType}
              onChange={(e) => {
                const next = e.target.value as QuickPaymentType;
                onPaymentTypeChange(next);
                if (next === 'udhar') {
                  onReceivedEnabledChange(true);
                  onReceivedTouchedChange(false);
                  onReceivedAmountChange('0');
                } else {
                  onReceivedEnabledChange(true);
                  onReceivedTouchedChange(false);
                  onReceivedAmountChange('');
                }
              }}
              className="h-9 px-3 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="cash">Cash</option>
              <option value="udhar">Credit</option>
            </select>
          </div>

          {/* State of Supply (GST Mode) */}
          {effectiveBillingMode === 'gst' && (
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-600">State of Supply</span>
              <select
                aria-label="State of Supply"
                value={selectedStateCode}
                onChange={(e) => onStateChange(e.target.value)}
                className="h-9 max-w-[190px] px-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800"
              >
                {indianStates.map((st) => (
                  <option key={st.code} value={st.code}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {selectedPartyId !== 'pty_walkin' &&
            customRateCountForParty > 0 &&
            onSavePartyRatesOnBillChange && (
              <label className="flex items-center gap-2 pt-1 text-blue-800 font-semibold cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={savePartyRatesOnBill}
                  onChange={(e) => onSavePartyRatesOnBillChange(e.target.checked)}
                  style={{ accentColor: theme.accent }}
                  className="w-4 h-4 rounded border-slate-300"
                />
                <span>
                  Save party rate ({customRateCountForParty}) for {selectedParty?.name || 'Party'}
                </span>
              </label>
            )}

          {totalMrpSavings > 0 && (
            <div className="flex items-center justify-between text-emerald-700">
              <span>Customer Savings</span>
              <span className="font-mono-num font-semibold">{formatINR(totalMrpSavings)}</span>
            </div>
          )}

          {canSeePurchasePrice && showPurchasePrice && resolvedLines.length > 0 && (
            <div className="px-3 py-2 rounded-lg flex items-center justify-between text-xs font-mono-num font-bold bg-sky-50 text-sky-900 border border-sky-200">
              <span className="font-sans font-semibold">Total Purchase Cost</span>
              <span>{formatINR(totalCostOfGoods)}</span>
            </div>
          )}

          {canSeeProfit && showProfit && resolvedLines.length > 0 && (
            <div
              className={`px-3 py-2 rounded-lg flex items-center justify-between text-xs font-mono-num font-bold ${
                liveProfit < 0
                  ? 'bg-rose-50 text-rose-800 border border-rose-200'
                  : 'bg-emerald-50 text-emerald-900 border border-emerald-200'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 font-sans font-semibold">
                <TrendingUp className="w-3.5 h-3.5" />
                Bill Profit
              </span>
              <span>
                {liveProfit >= 0 ? '+' : ''}
                {formatINR(liveProfit)} ({liveMarginPct}%)
              </span>
            </div>
          )}
        </section>

        {/* Description / Note Card (Vyapar Style) */}
        <section className="bg-white border-y border-slate-200 px-3.5 py-3">
          <label className="block text-[11px] font-medium text-slate-500 mb-1.5">
            Description / Note
          </label>
          <input
            type="text"
            value={paymentRefNo}
            onChange={(e) => onPaymentRefNoChange(e.target.value)}
            placeholder="Add note or reference number..."
            className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </section>
      </div>

      {/* Flat Edge-to-Edge Vyapar Bottom Bar: ₹ | Save & New | Blue Save | ⋮ (matches frame 00:03) */}
      <footer className="fixed bottom-0 left-0 right-0 z-20 h-[54px] bg-white border-t border-slate-200 flex items-stretch pb-[env(safe-area-inset-bottom)] md:hidden">
        <button
          type="button"
          onClick={() => setSaveSheetOpen(true)}
          aria-label="Payment & settlement options"
          className="w-12 bg-slate-100 border-r border-slate-200 inline-flex items-center justify-center shrink-0 active:bg-slate-200"
        >
          <span className="w-6 h-6 rounded-full border-2 border-[#0070E0] text-[#0070E0] text-xs font-bold inline-flex items-center justify-center">
            ₹
          </span>
        </button>

        <button
          type="button"
          disabled={resolvedLines.length === 0}
          onClick={() => onSaveAction('save_new')}
          className="flex-1 bg-white text-slate-800 text-[14px] font-semibold disabled:opacity-40 active:bg-slate-50 whitespace-nowrap"
        >
          Save &amp; New
        </button>

        <button
          type="button"
          disabled={resolvedLines.length === 0}
          onClick={() => onSaveAction('save')}
          className="flex-1 bg-[#0070E0] text-white text-[14px] font-bold inline-flex items-center justify-center gap-1 disabled:opacity-40 active:opacity-90 whitespace-nowrap"
        >
          <span>Save</span>
        </button>

        <button
          type="button"
          disabled={resolvedLines.length === 0}
          onClick={() => setSaveSheetOpen(true)}
          aria-label="Share, Print & More options"
          className="w-11 bg-white border-l border-slate-100 text-[#0070E0] inline-flex items-center justify-center disabled:opacity-40 active:bg-slate-50 shrink-0"
        >
          <MoreVertical className="w-5 h-5" />
        </button>
      </footer>

      {/* FULL-SCREEN: Add Items to Sale (exact match to frames 00:07 & 00:12) */}
      {itemSheetOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-[#F1F5F9] text-slate-900 md:hidden">
          {/* Header */}
          <header className="h-[54px] px-2 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1 min-w-0">
              <button
                type="button"
                onClick={() => setItemSheetOpen(false)}
                aria-label="Back to Sale"
                className="w-10 h-10 inline-flex items-center justify-center rounded-full text-slate-800 active:bg-slate-100 shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h2 className="text-[17px] font-bold text-slate-900 truncate">
                Add Items to Sale
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setItemSheetOpen(false);
                setOptionsSheetOpen(true);
              }}
              aria-label="Item settings"
              className="w-10 h-10 inline-flex items-center justify-center rounded-full text-slate-600 active:bg-slate-100 shrink-0"
            >
              <Settings className="w-5 h-5" />
            </button>
          </header>

          {/* Form Body */}
          <div className="flex-1 min-h-0 overflow-y-auto pb-20">
            <div className="bg-white p-4 space-y-4">
              {/* Item Name Floating Input with Anchored Dropdown */}
              <div className="relative">
                <label className="absolute -top-2 left-3 px-1 bg-white text-[11px] font-medium text-[#0070E0] z-10 pointer-events-none">
                  Item Name
                </label>
                <input
                  ref={searchInputRef}
                  type="text"
                  value={itemSearch}
                  onFocus={() => setItemDropdownOpen(true)}
                  onChange={(e) => {
                    setItemSearch(e.target.value);
                    setDraftItem(null);
                    setItemDropdownOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSearchEnter();
                    }
                  }}
                  placeholder="Type item name or barcode"
                  className={`w-full h-12 px-3.5 pr-9 bg-white rounded-lg text-[14.5px] font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none ${
                    itemDropdownOpen
                      ? 'border-[1.5px] border-[#0070E0]'
                      : 'border border-slate-300'
                  }`}
                />
                {itemSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      resetDraftItem();
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Clear item name"
                    className="w-8 h-8 absolute right-1 top-2 inline-flex items-center justify-center text-slate-400"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}

                {/* Anchored "Showing Saved Items" Dropdown */}
                {itemDropdownOpen && (
                  <div className="absolute left-0 right-0 top-[calc(100%+2px)] z-30 bg-white border border-slate-200 rounded-xl shadow-xl max-h-[52dvh] overflow-y-auto">
                    <div className="sticky top-0 bg-white px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-semibold text-slate-800">
                        Showing Saved Items
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setItemSheetOpen(false);
                          onOpenAddItemModal();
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
                            onClick={() => selectCatalogItem(it)}
                            className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left active:bg-slate-50"
                          >
                            <div className="min-w-0">
                              <p className="text-[13.5px] font-medium text-slate-900 uppercase truncate">
                                {it.name}
                              </p>
                                <p className="text-[12px] text-slate-500 mt-0.5 font-mono-num">
                                  In Stock:{' '}
                                  <span
                                    className={
                                      out ? 'text-[#E11D48] font-semibold' : 'text-slate-600'
                                    }
                                  >
                                    {it.stockQty}
                                  </span>
                                  {canSeePurchasePrice && showPurchasePrice && (
                                    <span className="text-sky-700 font-semibold">
                                      {' · '}Cost: ₹{Number(it.unitCost)}
                                    </span>
                                  )}
                                </p>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                          </button>
                        );
                      })}

                      {filteredItems.length === 0 && itemSearch.trim() && (
                        <button
                          type="button"
                          onClick={() => setItemDropdownOpen(false)}
                          className="w-full px-3.5 py-3.5 text-left text-xs font-semibold text-[#0070E0]"
                        >
                          Use custom item &ldquo;{itemSearch.trim()}&rdquo;
                        </button>
                      )}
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
                      setItemDropdownOpen(false);
                      e.currentTarget.select();
                    }}
                    onChange={(e) => setDraftQty(e.target.value)}
                    placeholder="Quantity"
                    className="w-full h-12 px-3.5 bg-white border border-slate-300 focus:border-[#0070E0] rounded-lg text-[14.5px] font-mono-num font-semibold text-slate-900 focus:outline-none"
                  />
                </div>

                <div className="relative">
                  <label className="absolute -top-2 left-3 px-1 bg-white text-[11px] font-medium text-slate-500 pointer-events-none">
                    Unit
                  </label>
                  <select
                    value={draftUnitMode}
                    onChange={(e) => setDraftUnitMode(e.target.value as BillingUnitMode)}
                    className="w-full h-12 px-3 bg-white border border-slate-300 focus:border-[#0070E0] rounded-lg text-[14px] font-medium text-slate-900 focus:outline-none"
                  >
                    <option value="primary">{draftItem?.unit || 'Pcs'}</option>
                    {draftItem?.secondaryUnit && (
                      <option value="secondary">{draftItem.secondaryUnit}</option>
                    )}
                    {draftItem?.tertiaryUnit && (
                      <option value="tertiary">{draftItem.tertiaryUnit}</option>
                    )}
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
                  onFocus={() => setItemDropdownOpen(false)}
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
                      setItemDropdownOpen(false);
                      e.currentTarget.select();
                    }}
                    onChange={(e) => setDraftRate(e.target.value)}
                    placeholder="Rate (Price/Unit)"
                    className="w-full h-12 px-3.5 bg-white border border-slate-300 focus:border-[#0070E0] rounded-lg text-[14.5px] font-mono-num font-semibold text-slate-900 focus:outline-none"
                  />
                </div>

                <div className="relative">
                  <select
                    aria-label="Tax inclusion"
                    value={draftTaxMode}
                    onChange={(e) => setDraftTaxMode(e.target.value as TaxMode)}
                    className="w-full h-12 px-3 bg-white border border-slate-300 focus:border-[#0070E0] rounded-lg text-[13.5px] font-medium text-slate-900 focus:outline-none"
                  >
                    <option value="exclusive">Without Tax</option>
                    <option value="inclusive">With Tax</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Totals & Taxes Live Card */}
            <div className="mt-3 bg-white p-4 space-y-2.5 text-[13px]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[14px] font-bold text-slate-900">Totals &amp; Taxes</h3>
                {canSeePurchasePrice && onToggleShowPurchasePrice && (
                  <button
                    type="button"
                    onClick={onToggleShowPurchasePrice}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${
                      showPurchasePrice
                        ? 'bg-sky-50 border-sky-200 text-sky-800'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    {showPurchasePrice ? (
                      <Eye className="w-3 h-3 text-sky-700" />
                    ) : (
                      <EyeOff className="w-3 h-3 text-slate-500" />
                    )}
                    {showPurchasePrice ? 'Hide Cost' : 'Show Cost'}
                  </button>
                )}
              </div>
              {canSeePurchasePrice && showPurchasePrice && draftItem && (
                <div className="flex items-center justify-between text-sky-800 bg-sky-50 border border-sky-200 rounded-lg px-2.5 py-1.5">
                  <span className="font-medium">
                    Purchase Price ({draftUnitInfo?.unit || draftItem.unit})
                  </span>
                  <span className="font-mono-num font-bold">
                    Rs {Number(draftUnitCost).toFixed(2)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between text-slate-600">
                <span>Subtotal (Rate x Qty)</span>
                <span className="font-mono-num font-semibold text-slate-900">
                  Rs {draftSubtotal.toFixed(2)}
                </span>
              </div>
              {effectiveBillingMode === 'gst' && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>Tax ({draftGstRate}%)</span>
                  <span className="font-mono-num font-semibold text-slate-900">
                    Rs {draftTaxAmt.toFixed(2)}
                  </span>
                </div>
              )}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between font-bold text-slate-900">
                <span>Total Amount</span>
                <span className="font-mono-num text-[15px]">
                  Rs {draftGrandTotal.toFixed(2)}
                </span>
              </div>
            </div>
          </div>

          {/* Flat 50/50 Sticky Bottom Bar: Save & New (white) | Save (RED #E11D48) */}
          <footer className="fixed bottom-0 left-0 right-0 z-40 h-[54px] bg-white border-t border-slate-200 grid grid-cols-2 pb-[env(safe-area-inset-bottom)]">
            <button
              type="button"
              disabled={!draftItem && !itemSearch.trim()}
              onClick={() => commitDraftItem(true)}
              className="h-full bg-white text-slate-800 text-[14.5px] font-semibold disabled:opacity-40 active:bg-slate-50"
            >
              Save &amp; New
            </button>
            <button
              type="button"
              disabled={!draftItem && !itemSearch.trim()}
              onClick={() => commitDraftItem(false)}
              className="h-full bg-[#E11D48] text-white text-[14.5px] font-bold disabled:opacity-40 active:opacity-90"
            >
              Save
            </button>
          </footer>
        </div>
      )}

      {/* BOTTOM SHEET 2: More Save Actions */}
      {saveSheetOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end md:hidden">
          <div
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setSaveSheetOpen(false)}
          />
          <div className="relative bg-white rounded-t-3xl p-4 pb-6 space-y-2 shadow-2xl">
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mb-2" />
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">Share, Print &amp; Save Options</h3>
              <button
                type="button"
                onClick={() => setSaveSheetOpen(false)}
                className="w-9 h-9 inline-flex items-center justify-center rounded-full text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setSaveSheetOpen(false);
                onSaveAction('save_new');
              }}
              className="w-full h-12 px-4 rounded-xl bg-slate-50 text-sm font-semibold text-slate-900 flex items-center gap-3 active:bg-slate-100"
            >
              <Plus className="w-4 h-4" style={{ color: theme.accent }} />
              Save &amp; Start New Bill
            </button>
            <button
              type="button"
              onClick={() => {
                setSaveSheetOpen(false);
                onSaveAction('print');
              }}
              className="w-full h-12 px-4 rounded-xl bg-slate-50 text-sm font-semibold text-slate-900 flex items-center gap-3 active:bg-slate-100"
            >
              <Printer className="w-4 h-4" style={{ color: theme.accent }} />
              Save &amp; Print Receipt
            </button>
            <button
              type="button"
              onClick={() => {
                setSaveSheetOpen(false);
                onSaveAction('preview');
              }}
              className="w-full h-12 px-4 rounded-xl bg-slate-50 text-sm font-semibold text-slate-900 flex items-center gap-3 active:bg-slate-100"
            >
              <Eye className="w-4 h-4" style={{ color: theme.accent }} />
              Save &amp; Preview Invoice
            </button>
            <button
              type="button"
              onClick={() => {
                setSaveSheetOpen(false);
                onPrimaryCheckout();
              }}
              className="w-full h-12 px-4 rounded-xl bg-slate-50 text-sm font-semibold text-slate-900 flex items-center gap-3 active:bg-slate-100"
            >
              <Calculator className="w-4 h-4" style={{ color: theme.accent }} />
              Cash / Credit Settlement
            </button>
            <button
              type="button"
              onClick={() => {
                setSaveSheetOpen(false);
                onHoldBill();
              }}
              className="w-full h-12 px-4 rounded-xl bg-amber-50 text-sm font-semibold text-amber-900 flex items-center gap-3 active:bg-amber-100"
            >
              <PauseCircle className="w-4 h-4" />
              Hold This Bill for Later
            </button>
          </div>
        </div>
      )}

      {/* BOTTOM SHEET 3: Voice / Quick-Text AI Order */}
      {aiSheetOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end md:hidden">
          <div
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setAiSheetOpen(false)}
          />
          <div className="relative bg-white rounded-t-3xl p-4 pb-6 space-y-3 shadow-2xl">
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto" />
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Voice &amp; Text Order</h3>
              <button
                type="button"
                onClick={() => setAiSheetOpen(false)}
                className="w-10 h-10 inline-flex items-center justify-center rounded-full text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <button
              type="button"
              onClick={onToggleMicRecording}
              disabled={aiParsing}
              className={`w-full h-12 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 ${
                aiRecording
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-100 text-slate-900 border border-slate-200'
              }`}
            >
              {aiRecording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              {aiRecording ? 'Stop Recording' : 'Tap to Speak Order'}
            </button>
            <textarea
              rows={3}
              value={aiOrderText}
              onChange={(e) => onAiOrderTextChange(e.target.value)}
              placeholder='Type order e.g. "2 kg basmati chawal, 1 biscuit packet"'
              className="w-full p-3 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {aiFeedback && <p className="text-xs font-medium text-blue-800">{aiFeedback}</p>}
            <button
              type="button"
              disabled={aiParsing || !aiOrderText.trim()}
              onClick={() => aiOrderText.trim() && onRunAiParser(aiOrderText)}
              style={{ backgroundColor: theme.accent, color: theme.accentText }}
              className="w-full h-12 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-40"
            >
              {aiParsing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              Add Items to Bill
            </button>
          </div>
        </div>
      )}

      {/* BOTTOM SHEET 4: Bill Settings & Options */}
      {optionsSheetOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end md:hidden">
          <div
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setOptionsSheetOpen(false)}
          />
          <div className="relative bg-white rounded-t-3xl max-h-[85dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="pt-2.5 pb-3 px-4 border-b border-slate-200 shrink-0">
              <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mb-2" />
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Bill Options</h3>
                <button
                  type="button"
                  onClick={() => setOptionsSheetOpen(false)}
                  className="w-10 h-10 inline-flex items-center justify-center rounded-full text-slate-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 text-xs">
              {/* Billing Mode */}
              <div className="space-y-1.5">
                <label className="font-bold text-slate-600">Tax Mode</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onBillingModeToggle('non_gst')}
                    className={`h-10 rounded-xl font-semibold border ${
                      effectiveBillingMode === 'non_gst'
                        ? 'bg-[#0B2545] text-white border-transparent'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    Without GST
                  </button>
                  <button
                    type="button"
                    onClick={() => onBillingModeToggle('gst')}
                    className={`h-10 rounded-xl font-semibold border ${
                      effectiveBillingMode === 'gst'
                        ? 'bg-[#0B2545] text-white border-transparent'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    With GST
                  </button>
                </div>
              </div>

              {/* Price Tier */}
              <div className="space-y-1.5">
                <label className="font-bold text-slate-600">Pricing Tier</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onPricingTierChange('retail')}
                    className={`h-10 rounded-xl font-semibold border ${
                      pricingTier === 'retail'
                        ? 'bg-slate-900 text-white border-transparent'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    Retail
                  </button>
                  <button
                    type="button"
                    onClick={() => onPricingTierChange('wholesale')}
                    style={
                      pricingTier === 'wholesale'
                        ? { backgroundColor: theme.accent, color: theme.accentText }
                        : undefined
                    }
                    className={`h-10 rounded-xl font-semibold border ${
                      pricingTier === 'wholesale'
                        ? 'border-transparent'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    Wholesale
                  </button>
                </div>
              </div>

              {/* Purchase Price Privacy Toggle */}
              {canSeePurchasePrice && onToggleShowPurchasePrice && (
                <button
                  type="button"
                  onClick={onToggleShowPurchasePrice}
                  className={`w-full h-11 px-3.5 rounded-xl border flex items-center justify-between font-semibold ${
                    showPurchasePrice
                      ? 'bg-sky-50 border-sky-200 text-sky-900'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    {showPurchasePrice ? (
                      <Eye className="w-4 h-4 text-sky-700" />
                    ) : (
                      <EyeOff className="w-4 h-4 text-slate-500" />
                    )}
                    Show Purchase Price While Billing
                  </span>
                  <span>{showPurchasePrice ? 'On' : 'Off'}</span>
                </button>
              )}

              {/* Profit Privacy Toggle */}
              {canSeeProfit && (
                <button
                  type="button"
                  onClick={onToggleShowProfit}
                  className={`w-full h-11 px-3.5 rounded-xl border flex items-center justify-between font-semibold ${
                    showProfit
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    {showProfit ? (
                      <TrendingUp className="w-4 h-4 text-emerald-700" />
                    ) : (
                      <EyeOff className="w-4 h-4 text-slate-500" />
                    )}
                    Show Profit While Billing
                  </span>
                  <span>{showProfit ? 'On' : 'Off'}</span>
                </button>
              )}

              {/* Doc Type + Price Inclusion + Date + State + Counter */}
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 space-y-1">
                  <label className="font-bold text-slate-600">Document Type</label>
                  <select
                    value={docType}
                    onChange={(e) => onDocTypeChange(e.target.value as SalesDocType)}
                    className="w-full h-10 px-3 bg-white border border-slate-300 rounded-xl text-xs font-medium"
                  >
                    {posDocTypes.map((dt) => (
                      <option key={dt} value={dt}>
                        {SALES_DOC_LABELS[dt].label}
                      </option>
                    ))}
                  </select>
                </div>

                {effectiveBillingMode === 'gst' && (
                  <div className="col-span-2 space-y-1">
                    <label className="font-bold text-slate-600">Prices Entered As</label>
                    <select
                      value={taxMode}
                      onChange={(e) => onTaxModeChange(e.target.value as TaxMode)}
                      className="w-full h-10 px-3 bg-white border border-slate-300 rounded-xl text-xs font-medium"
                    >
                      <option value="exclusive">Without Tax (Exclusive)</option>
                      <option value="inclusive">With Tax (Inclusive)</option>
                    </select>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="font-bold text-slate-600">Invoice Date</label>
                  <input
                    type="date"
                    value={invoiceDate}
                    onChange={(e) => onInvoiceDateChange(e.target.value)}
                    className="w-full h-10 px-2.5 bg-white border border-slate-300 rounded-xl text-xs font-mono-num"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-600">State of Supply</label>
                  <select
                    value={selectedStateCode}
                    onChange={(e) => onStateChange(e.target.value)}
                    className="w-full h-10 px-2.5 bg-white border border-slate-300 rounded-xl text-xs"
                  >
                    {indianStates.map((st) => (
                      <option key={st.code} value={st.code}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-span-2 space-y-1">
                  <label className="font-bold text-slate-600">Counter</label>
                  <select
                    value={shop.counterId}
                    onChange={(e) => onCounterChange(e.target.value)}
                    className="w-full h-10 px-3 bg-white border border-slate-300 rounded-xl text-xs font-mono-num"
                  >
                    {counterOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Dispatch / E-Way */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDispatchOpen((v) => !v)}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between font-semibold text-slate-700"
                >
                  <span className="inline-flex items-center gap-2">
                    <Truck className="w-4 h-4" />
                    Dispatch &amp; E-Way Details
                  </span>
                  {dispatchOpen ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>
                {dispatchOpen && (
                  <div className="grid grid-cols-1 gap-2">
                    <input
                      type="text"
                      value={transportDetails.transporter || ''}
                      onChange={(e) =>
                        onTransportDetailsChange((p) => ({ ...p, transporter: e.target.value }))
                      }
                      placeholder="Transporter Name"
                      className="h-10 px-3 bg-white border border-slate-300 rounded-xl"
                    />
                    <input
                      type="text"
                      value={transportDetails.vehicleNo || ''}
                      onChange={(e) =>
                        onTransportDetailsChange((p) => ({
                          ...p,
                          vehicleNo: e.target.value.toUpperCase(),
                        }))
                      }
                      placeholder="Vehicle No."
                      className="h-10 px-3 bg-white border border-slate-300 rounded-xl font-mono-num"
                    />
                    <input
                      type="text"
                      value={transportDetails.ewayBillNo || ''}
                      onChange={(e) =>
                        onTransportDetailsChange((p) => ({ ...p, ewayBillNo: e.target.value }))
                      }
                      placeholder="E-Way Bill No."
                      className="h-10 px-3 bg-white border border-slate-300 rounded-xl font-mono-num"
                    />
                    {isQuoteOrOrder ? (
                      <input
                        type="date"
                        value={validUntil}
                        onChange={(e) => onValidUntilChange(e.target.value)}
                        className="h-10 px-3 bg-white border border-slate-300 rounded-xl font-mono-num"
                      />
                    ) : (
                      <input
                        type="text"
                        value={transportDetails.lrNo || ''}
                        onChange={(e) =>
                          onTransportDetailsChange((p) => ({ ...p, lrNo: e.target.value }))
                        }
                        placeholder="LR / Dispatch Ref"
                        className="h-10 px-3 bg-white border border-slate-300 rounded-xl font-mono-num"
                      />
                    )}
                    {shop.customField1Label && (
                      <input
                        type="text"
                        value={customField1Val}
                        onChange={(e) => onCustomField1Change(e.target.value)}
                        placeholder={shop.customField1Label}
                        className="h-10 px-3 bg-white border border-slate-300 rounded-xl"
                      />
                    )}
                    {shop.customField2Label && (
                      <input
                        type="text"
                        value={customField2Val}
                        onChange={(e) => onCustomField2Change(e.target.value)}
                        placeholder={shop.customField2Label}
                        className="h-10 px-3 bg-white border border-slate-300 rounded-xl"
                      />
                    )}
                  </div>
                )}
              </div>

              {/* Utilities */}
              <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2">
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => {
                      setOptionsSheetOpen(false);
                      onNavigate('touch_pos');
                    }}
                    className="h-11 rounded-xl border border-slate-200 bg-white font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5"
                  >
                    <Calculator className="w-4 h-4" />
                    Touch POS
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setOptionsSheetOpen(false);
                    onClearBill();
                  }}
                  className="h-11 rounded-xl border border-rose-200 bg-rose-50 font-semibold text-rose-700 inline-flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="w-4 h-4" />
                  Reset Bill
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
