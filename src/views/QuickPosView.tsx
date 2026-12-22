import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Calculator,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  Loader2,
  Mic,
  Monitor,
  PauseCircle,
  Plus,
  Printer,
  RotateCcw,
  Save,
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
import { usePosStore } from '../contexts/PosStoreContext';
import { useColorTheme } from '../contexts/ThemeContext';
import {
  BillingMode,
  BillingUnitMode,
  CustomInvoiceField,
  GstSupplyType,
  InventoryItem,
  PosInvoice,
  PricingTier,
  SalesDocType,
  SplitPayment,
  TaxMode,
  TransportDetails,
  UnitType,
} from '../types/pos';
import {
  computeBillSummary,
  computeCartLine,
  formatINR,
  getDefaultBillingUnitMode,
  getNextBillingUnitMode,
  parseWeighingScaleBarcode,
  resolveUnitOption,
  round2,
  todayISO,
} from '../utils/posMath';
import { SALES_DOC_LABELS } from '../utils/invoiceThemes';
import { PosSettlementModal } from '../components/PosSettlementModal';
import { ThermalReceiptModal } from '../components/ThermalReceiptModal';
import { PosBarcodeScaleModal } from '../components/PosBarcodeScaleModal';
import { CustomerPartyPicker } from '../components/CustomerPartyPicker';
import { AddItemModal } from '../components/AddItemModal';
import { MobileSaleView } from '../components/MobileSaleView';
import { handleSpaceAsTab } from '../utils/keyboardNav';
import type { DashboardTargetScreen } from './DashboardView';

const COUNTER_OPTIONS = ['Counter-1', 'Counter-2', 'Counter-3', 'Counter-4'];

const POS_DOC_TYPES: SalesDocType[] = [
  'tax_invoice',
  'non_gst_bill',
  'estimate',
  'proforma',
  'sale_order',
  'delivery_challan',
];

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

type QuickPaymentType = 'cash' | 'udhar';

export interface QuickPosViewProps {
  onNavigate?: (screen: DashboardTargetScreen) => void;
  onClose?: () => void;
}

export function QuickPosView({ onNavigate, onClose }: QuickPosViewProps) {
  const {
    dbState,
    activeStaff,
    lastCounterSync,
    completeSale,
    holdCart,
    removeHeldCart,
    saveParty,
    savePartyCustomRates,
    saveItem,
    updateShopSettings,
  } = usePosStore();
  const { theme } = useColorTheme();
  const canSeeProfit =
    activeStaff.permissions.viewProfitReports || activeStaff.permissions.viewPurchaseCost;
  const canSeePurchasePrice = Boolean(activeStaff.permissions.viewPurchaseCost);
  const { shop, items, parties, heldCarts } = dbState;

  const [showProfit, setShowProfit] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('kiranasetu_pos_show_profit');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  function toggleShowProfit() {
    setShowProfit((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('kiranasetu_pos_show_profit', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  const [showPurchasePrice, setShowPurchasePrice] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('kiranasetu_pos_show_purchase_price');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  function toggleShowPurchasePrice() {
    setShowPurchasePrice((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('kiranasetu_pos_show_purchase_price', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  const customers = useMemo(() => parties.filter((p) => p.kind === 'customer'), [parties]);

  const walkInId =
    customers.find((c) => c.id === 'pty_walkin')?.id || customers[0]?.id || 'pty_walkin';
  const [selectedPartyId, setSelectedPartyId] = useState<string>(walkInId);
  const [walkInPartyName, setWalkInPartyName] = useState('');
  const [walkInPartyPhone, setWalkInPartyPhone] = useState('');
  const [pricingTier, setPricingTier] = useState<PricingTier>('retail');
  const [gstSupplyType, setGstSupplyType] = useState<GstSupplyType>('intra');
  const shopDefaultMode: BillingMode = shop.defaultBillingMode === 'gst' ? 'gst' : 'non_gst';
  const [docType, setDocType] = useState<SalesDocType>(
    shopDefaultMode === 'non_gst' ? 'non_gst_bill' : 'tax_invoice',
  );
  const [billingMode, setBillingMode] = useState<BillingMode>(shopDefaultMode);
  const [taxMode, setTaxMode] = useState<TaxMode>('exclusive');
  const [billDiscountPct, setBillDiscountPct] = useState<number>(0);

  // Header & Footer Controls matching Sales/Purchase Bill UI
  const [invoiceDate, setInvoiceDate] = useState<string>(todayISO());
  const [selectedStateCode, setSelectedStateCode] = useState<string>(shop.stateCode || '27');
  const [paymentType, setPaymentType] = useState<QuickPaymentType>('cash');
  const [paymentRefNo, setPaymentRefNo] = useState<string>('');
  const [receivedEnabled, setReceivedEnabled] = useState<boolean>(true);
  const [receivedAmount, setReceivedAmount] = useState<string>('');
  const [receivedTouched, setReceivedTouched] = useState<boolean>(false);
  const [roundOffEnabled, setRoundOffEnabled] = useState<boolean>(true);
  const [saveMenuOpen, setSaveMenuOpen] = useState<boolean>(false);
  const [settingsBarOpen, setSettingsBarOpen] = useState<boolean>(false);
  const [aiBarOpen, setAiBarOpen] = useState<boolean>(false);
  const [transportOpen, setTransportOpen] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<string>('');
  const [savePartyRatesOnBill, setSavePartyRatesOnBill] = useState<boolean>(false);
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
  const [amountDrafts, setAmountDrafts] = useState<Record<string, string>>({});

  const [validUntil, setValidUntil] = useState('');
  const [transportDetails, setTransportDetails] = useState<TransportDetails>({
    transporter: '',
    vehicleNo: '',
    lrNo: '',
    ewayBillNo: '',
    placeOfSupply: `${shop.stateCode}-${shop.stateName}`,
  });
  const [customField1Val, setCustomField1Val] = useState('');
  const [customField2Val, setCustomField2Val] = useState('');

  const [cart, setCart] = useState<
    Array<{
      itemId: string;
      qty: number;
      customRate?: number;
      discountPct?: number;
      customGstRate?: number;
      customName?: string;
      customItemNote?: string;
      billingUnitMode?: BillingUnitMode;
      serialNo?: string;
      adhocItem?: InventoryItem;
    }>
  >([]);

  // Inline "Add Item" row state
  const [inlineItemId, setInlineItemId] = useState<string>('');
  const [inlineSearchText, setInlineSearchText] = useState<string>('');
  const [inlineDropdownOpen, setInlineDropdownOpen] = useState<boolean>(false);
  const [inlineHighlightIdx, setInlineHighlightIdx] = useState<number>(0);

  // AI Voice / Quick-Text Order Parser
  const [aiOrderText, setAiOrderText] = useState('');
  const [aiParsing, setAiParsing] = useState(false);
  const [aiRecording, setAiRecording] = useState(false);
  const [aiFeedback, setAiFeedback] = useState('');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Modals & Alerts
  const [settleOpen, setSettleOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerTab, setScannerTab] = useState<'barcode' | 'scale'>('barcode');
  const [addItemModalOpen, setAddItemModalOpen] = useState(false);
  const [receiptInvoice, setReceiptInvoice] = useState<PosInvoice | null>(null);
  const [holdAlert, setHoldAlert] = useState('');

  const posWorkspaceRef = useRef<HTMLDivElement | null>(null);
  const customerSelectRef = useRef<HTMLButtonElement | null>(null);
  const lastQtyInputRef = useRef<HTMLInputElement | null>(null);
  const inlineCellRef = useRef<HTMLDivElement | null>(null);
  const inlineItemSearchRef = useRef<HTMLInputElement | null>(null);
  const inlineOptionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const saveMenuRef = useRef<HTMLDivElement | null>(null);
  const [dropdownCoords, setDropdownCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxH: number;
  } | null>(null);

  function updateDropdownPosition() {
    const el = inlineItemSearchRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const maxW = Math.min(760, Math.max(320, window.innerWidth - rect.left - 16));
    const maxH = Math.min(340, Math.max(180, window.innerHeight - rect.bottom - 76));
    setDropdownCoords({
      top: rect.bottom + 2,
      left: Math.max(8, rect.left),
      width: maxW,
      maxH,
    });
  }

  const selectedParty = useMemo(
    () => customers.find((c) => c.id === selectedPartyId) || customers[0],
    [customers, selectedPartyId],
  );

  const effectiveBillingMode: BillingMode = docType === 'non_gst_bill' ? 'non_gst' : billingMode;
  const isQuoteOrOrder =
    docType === 'estimate' ||
    docType === 'proforma' ||
    docType === 'sale_order' ||
    docType === 'delivery_challan';

  function handleDocTypeChange(nextDoc: SalesDocType) {
    setDocType(nextDoc);
    if (nextDoc === 'non_gst_bill') {
      setBillingMode('non_gst');
    } else if (nextDoc === 'tax_invoice') {
      setBillingMode('gst');
    }
  }

  function handleBillingModeToggle(nextMode: BillingMode) {
    setBillingMode(nextMode);
    if (nextMode === 'non_gst' && docType === 'tax_invoice') {
      setDocType('non_gst_bill');
    } else if (nextMode === 'gst' && docType === 'non_gst_bill') {
      setDocType('tax_invoice');
    }
    updateShopSettings({ defaultBillingMode: nextMode });
  }

  function handleStateChange(code: string) {
    setSelectedStateCode(code);
    const st = INDIAN_STATES.find((s) => s.code === code);
    const stateLabel = st ? `${st.code}-${st.name}` : code;
    setTransportDetails((p) => ({ ...p, placeOfSupply: stateLabel }));
    setGstSupplyType(code === (shop.stateCode || '27') ? 'intra' : 'inter');
  }

  function changePricingTier(nextTier: PricingTier) {
    setPricingTier(nextTier);
    setCart((prev) =>
      prev.map((c) => {
        if (c.adhocItem) return c;
        const foundItem = items.find((i) => i.id === c.itemId);
        if (!foundItem) return c;
        const nextMode = getDefaultBillingUnitMode(foundItem, nextTier);
        if ((c.billingUnitMode || 'primary') === nextMode) return c;
        return { ...c, billingUnitMode: nextMode, customRate: undefined };
      }),
    );
  }

  const handleSelectCustomer = (id: string) => {
    setSelectedPartyId(id);
    const found = customers.find((c) => c.id === id);
    if (found?.segment === 'wholesale') {
      changePricingTier('wholesale');
    } else if (found?.segment === 'retail') {
      changePricingTier('retail');
    }
    if (found?.stateCode) {
      handleStateChange(found.stateCode);
    }
  };

  // Close Save & New split dropdown on outside click
  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (saveMenuRef.current && !saveMenuRef.current.contains(e.target as Node)) {
        setSaveMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

  // Inline Cart dropdown options (items only for keyboard nav; +Add Item & +Custom live in header)
  const dropdownItems = useMemo(() => {
    const selectedItem = items.find((i) => i.id === inlineItemId);
    const q =
      selectedItem && inlineSearchText.trim() === selectedItem.name
        ? ''
        : inlineSearchText.trim().toLowerCase();
    return q
      ? items.filter(
          (it) =>
            it.name.toLowerCase().includes(q) ||
            it.aliases.toLowerCase().includes(q) ||
            it.barcode.toLowerCase().includes(q) ||
            it.sku.toLowerCase().includes(q),
        )
      : items;
  }, [items, inlineItemId, inlineSearchText]);

  useEffect(() => {
    if (!inlineDropdownOpen) return;
    updateDropdownPosition();
    const onReposition = () => updateDropdownPosition();
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [inlineDropdownOpen, cart.length]);

  // Resolved cart lines with baseRate, lineDiscountPct, lineDiscountAmt & GST breakup
  const resolvedLines = useMemo(() => {
    return cart
      .map((entry) => {
        const baseItem = entry.adhocItem ?? items.find((i) => i.id === entry.itemId);
        if (!baseItem) return null;
        const partyCustomPrice = selectedParty?.customPrices?.[baseItem.id];
        const hasPartyPrice =
          partyCustomPrice !== undefined &&
          Number.isFinite(partyCustomPrice) &&
          partyCustomPrice >= 0;

        const effectiveGst =
          entry.customGstRate !== undefined ? entry.customGstRate : baseItem.gstRate;

        const item: InventoryItem = {
          ...baseItem,
          gstRate: effectiveGst,
          ...(hasPartyPrice
            ? { retailPrice: partyCustomPrice, wholesalePrice: partyCustomPrice }
            : {}),
        };

        const unitInfo = resolveUnitOption(item, entry.billingUnitMode || 'primary');
        const unitMode: BillingUnitMode = unitInfo.mode;
        const conv = unitInfo.convFactor;
        const tierRaw = pricingTier === 'wholesale' ? item.wholesalePrice : item.retailPrice;
        const tierRate = conv > 1 ? round2(tierRaw / conv) : tierRaw;
        const baseUnitRate =
          entry.customRate !== undefined && Number.isFinite(entry.customRate) && entry.customRate >= 0
            ? entry.customRate
            : tierRate;

        const lineDiscountPct = Math.min(100, Math.max(0, entry.discountPct ?? 0));
        const netUnitRate =
          lineDiscountPct > 0
            ? round2(baseUnitRate * (1 - lineDiscountPct / 100))
            : entry.customRate;
        const lineDiscountAmt = round2(entry.qty * baseUnitRate * (lineDiscountPct / 100));

        return {
          item,
          hasPartyPrice,
          qty: entry.qty,
          baseUnitRate,
          customRate: entry.customRate,
          lineDiscountPct,
          lineDiscountAmt,
          customGstRate: entry.customGstRate,
          customName: entry.customName,
          customItemNote: entry.customItemNote,
          billingUnitMode: unitMode,
          serialNo: entry.serialNo,
          effectiveRateForSale: netUnitRate,
          computed: computeCartLine(
            item,
            entry.qty,
            pricingTier,
            gstSupplyType,
            billDiscountPct,
            netUnitRate,
            entry.customName,
            effectiveBillingMode,
            taxMode,
            entry.customItemNote,
            unitMode,
            entry.serialNo,
          ),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [
    cart,
    items,
    selectedParty,
    pricingTier,
    gstSupplyType,
    billDiscountPct,
    effectiveBillingMode,
    taxMode,
  ]);

  const customRateEntriesForParty = useMemo(() => {
    if (!selectedPartyId || selectedPartyId === 'pty_walkin') return [] as Array<{
      itemId: string;
      primaryRate: number;
    }>;
    return resolvedLines
      .filter(
        (r) =>
          !r.item.id.startsWith('adhoc_') &&
          r.customRate !== undefined &&
          Number.isFinite(r.customRate) &&
          r.customRate >= 0,
      )
      .map((r) => {
        const conv = resolveUnitOption(r.item, r.billingUnitMode).convFactor;
        return {
          itemId: r.item.id,
          primaryRate: round2(r.baseUnitRate * conv),
        };
      });
  }, [resolvedLines, selectedPartyId]);

  function handleSaveSinglePartyRate(
    targetItem: InventoryItem,
    unitRate: number,
    unitMode: BillingUnitMode,
  ) {
    if (!selectedPartyId || selectedPartyId === 'pty_walkin' || targetItem.id.startsWith('adhoc_')) {
      return;
    }
    const conv = resolveUnitOption(targetItem, unitMode).convFactor;
    const primaryRate = round2(unitRate * conv);
    if (!Number.isFinite(primaryRate) || primaryRate < 0) return;
    savePartyCustomRates(selectedPartyId, { [targetItem.id]: primaryRate });
    const partyLabel = selectedParty?.name || 'Party';
    setSavedNotice(
      `Saved ${formatINR(primaryRate)}/${targetItem.unit} for ${partyLabel} (${targetItem.name})`,
    );
    setTimeout(() => setSavedNotice(''), 3500);
  }

  function flushPartyRatesIfEnabled() {
    if (
      !savePartyRatesOnBill ||
      !selectedPartyId ||
      selectedPartyId === 'pty_walkin' ||
      customRateEntriesForParty.length === 0
    ) {
      return;
    }
    const map: Record<string, number> = {};
    for (const entry of customRateEntriesForParty) {
      map[entry.itemId] = entry.primaryRate;
    }
    savePartyCustomRates(selectedPartyId, map);
  }

  const rawGrossTotal = useMemo(
    () => resolvedLines.reduce((s, l) => s + l.qty * l.computed.rate, 0),
    [resolvedLines],
  );

  const billSummary = useMemo(
    () =>
      computeBillSummary(
        resolvedLines.map((r) => r.computed),
        rawGrossTotal,
        billDiscountPct,
      ),
    [resolvedLines, rawGrossTotal, billDiscountPct],
  );

  const totalBillQty = useMemo(
    () => round2(resolvedLines.reduce((s, l) => s + l.qty, 0)),
    [resolvedLines],
  );

  const totalLineDiscountAmt = useMemo(
    () => round2(resolvedLines.reduce((s, l) => s + l.lineDiscountAmt, 0)),
    [resolvedLines],
  );

  const totalLineTaxAmt = useMemo(
    () =>
      round2(
        resolvedLines.reduce(
          (s, l) => s + l.computed.cgst + l.computed.sgst + l.computed.igst,
          0,
        ),
      ),
    [resolvedLines],
  );

  const roundOffDelta = useMemo(() => {
    if (!roundOffEnabled) return 0;
    return round2(Math.round(billSummary.grandTotal) - billSummary.grandTotal);
  }, [roundOffEnabled, billSummary.grandTotal]);

  const displayPayable = useMemo(
    () => round2(billSummary.grandTotal + roundOffDelta),
    [billSummary.grandTotal, roundOffDelta],
  );

  const effectiveReceivedDisplay = useMemo(() => {
    if (isQuoteOrOrder || !receivedEnabled) return 0;
    if (receivedTouched) {
      return Math.min(displayPayable, Math.max(0, round2(Number(receivedAmount) || 0)));
    }
    return paymentType === 'udhar' ? 0 : displayPayable;
  }, [isQuoteOrOrder, receivedEnabled, receivedTouched, receivedAmount, paymentType, displayPayable]);

  const balanceDueDisplay = useMemo(
    () => round2(Math.max(0, displayPayable - effectiveReceivedDisplay)),
    [displayPayable, effectiveReceivedDisplay],
  );

  function addItemToCart(item: InventoryItem, addQty = 1) {
    const defaultUnitMode = getDefaultBillingUnitMode(item, pricingTier);
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.itemId === item.id);
      if (idx >= 0) {
        return prev.map((c, i) =>
          i === idx ? { ...c, qty: Number((c.qty + addQty).toFixed(3)) } : c,
        );
      }
      return [...prev, { itemId: item.id, qty: addQty, billingUnitMode: defaultUnitMode }];
    });
  }

  function updateCartQty(itemId: string, nextQty: number) {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((c) => c.itemId !== itemId));
      return;
    }
    setCart((prev) => prev.map((c) => (c.itemId === itemId ? { ...c, qty: nextQty } : c)));
  }

  function updateCartRate(itemId: string, nextRate?: number) {
    setCart((prev) =>
      prev.map((c) =>
        c.itemId === itemId
          ? {
              ...c,
              customRate:
                nextRate !== undefined && Number.isFinite(nextRate) && nextRate >= 0
                  ? nextRate
                  : undefined,
            }
          : c,
      ),
    );
  }

  function updateCartRateFromAmount(
    itemId: string,
    lineQty: number,
    targetLineTotal: number,
    gstRate: number,
    lineDiscPct: number,
  ) {
    if (lineQty <= 0 || !Number.isFinite(targetLineTotal) || targetLineTotal < 0) return;
    const gstFactor =
      effectiveBillingMode === 'gst' && taxMode === 'exclusive' && gstRate > 0
        ? 1 + gstRate / 100
        : 1;
    const billDiscFactor = Math.max(0.0001, 1 - Math.min(100, Math.max(0, billDiscountPct)) / 100);
    const lineDiscFactor = Math.max(0.0001, 1 - Math.min(100, Math.max(0, lineDiscPct)) / 100);
    const targetTaxable = targetLineTotal / gstFactor;
    const nextBaseUnitRate = round2(targetTaxable / (lineQty * billDiscFactor * lineDiscFactor));
    updateCartRate(itemId, nextBaseUnitRate);
  }

  function updateCartName(itemId: string, nextName: string) {
    setCart((prev) =>
      prev.map((c) => (c.itemId === itemId ? { ...c, customName: nextName } : c)),
    );
  }

  function updateCartItemNote(itemId: string, note: string) {
    setCart((prev) =>
      prev.map((c) => (c.itemId === itemId ? { ...c, customItemNote: note } : c)),
    );
  }

  function toggleCartUnitMode(itemId: string, targetMode?: BillingUnitMode) {
    setCart((prev) =>
      prev.map((c) => {
        if (c.itemId !== itemId) return c;
        const foundItem = c.adhocItem ?? items.find((i) => i.id === c.itemId);
        const nextMode: BillingUnitMode =
          targetMode ??
          (foundItem
            ? getNextBillingUnitMode(foundItem, c.billingUnitMode || 'primary')
            : 'primary');
        return {
          ...c,
          billingUnitMode: nextMode,
          customRate: undefined,
        };
      }),
    );
  }

  function updateCartSerial(itemId: string, serialNo: string) {
    setCart((prev) =>
      prev.map((c) =>
        c.itemId === itemId ? { ...c, serialNo: serialNo.trim() || undefined } : c,
      ),
    );
  }

  function updateCartDiscountPct(itemId: string, nextPct?: number) {
    setCart((prev) =>
      prev.map((c) =>
        c.itemId === itemId
          ? {
              ...c,
              discountPct:
                nextPct !== undefined && Number.isFinite(nextPct)
                  ? Math.min(100, Math.max(0, round2(nextPct)))
                  : undefined,
            }
          : c,
      ),
    );
  }

  function updateCartGstRate(itemId: string, nextGst?: number) {
    setCart((prev) =>
      prev.map((c) =>
        c.itemId === itemId
          ? {
              ...c,
              customGstRate:
                nextGst !== undefined && Number.isFinite(nextGst) && nextGst >= 0
                  ? nextGst
                  : undefined,
            }
          : c,
      ),
    );
  }

  function pickInlineOption(
    opt:
      | { kind: 'item'; item: InventoryItem }
      | { kind: 'new_catalog' }
      | { kind: 'custom' },
  ) {
    if (opt.kind === 'new_catalog') {
      setInlineDropdownOpen(false);
      setAddItemModalOpen(true);
      return;
    }
    if (opt.kind === 'custom') {
      const typed = inlineSearchText.trim();
      const adhocId = `adhoc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const adhocItem: InventoryItem = {
        id: adhocId,
        name: typed || 'Custom Item',
        aliases: '',
        sku: 'CUSTOM',
        barcode: '',
        hsnCode: '2106',
        category: 'Custom',
        unit: 'PCS' as UnitType,
        gstRate: 0,
        mrp: 0,
        retailPrice: 0,
        wholesalePrice: 0,
        unitCost: 0,
        stockQty: 0,
        lowStockThreshold: 0,
        batchNo: 'CUSTOM',
        expiryDate: '',
      };
      setCart((prev) => [
        ...prev,
        {
          itemId: adhocId,
          qty: 1,
          customRate: 0,
          customName: typed || 'Custom Item',
          adhocItem,
        },
      ]);
      setInlineItemId('');
      setInlineSearchText('');
      setInlineDropdownOpen(false);
      setTimeout(() => {
        lastQtyInputRef.current?.focus();
        lastQtyInputRef.current?.select();
      }, 0);
      return;
    }
    addItemToCart(opt.item, 1);
    setInlineItemId('');
    setInlineSearchText('');
    setInlineHighlightIdx(0);
    setInlineDropdownOpen(false);
    setTimeout(() => {
      lastQtyInputRef.current?.focus();
      lastQtyInputRef.current?.select();
    }, 0);
  }

  function clearBill() {
    setCart([]);
    setBillDiscountPct(0);
    setDocType(shopDefaultMode === 'non_gst' ? 'non_gst_bill' : 'tax_invoice');
    setBillingMode(shopDefaultMode);
    setSelectedPartyId(walkInId);
    setPricingTier('retail');
    setPaymentType('cash');
    setSelectedStateCode(shop.stateCode || '27');
    setGstSupplyType('intra');
    setWalkInPartyName('');
    setWalkInPartyPhone('');
    setPaymentRefNo('');
    setReceivedAmount('');
    setReceivedTouched(false);
    setReceivedEnabled(true);
    setAiFeedback('');
    setHoldAlert('');
    setSavePartyRatesOnBill(false);
    setQtyDrafts({});
    setAmountDrafts({});
    setInlineItemId('');
    setInlineSearchText('');
    setInlineDropdownOpen(false);
    setValidUntil('');
    setCustomField1Val('');
    setCustomField2Val('');
    setTransportDetails({
      transporter: '',
      vehicleNo: '',
      lrNo: '',
      ewayBillNo: '',
      placeOfSupply: `${shop.stateCode}-${shop.stateName}`,
    });
    inlineItemSearchRef.current?.focus();
  }

  function handleHoldCurrentBill() {
    if (cart.length === 0) return;
    const ok = holdCart({
      label: selectedParty?.name.split(' ')[0] || `Bill ${heldCarts.length + 1}`,
      counterId: shop.counterId,
      partyId: selectedPartyId,
      pricingTier,
      gstSupplyType,
      billingMode: effectiveBillingMode,
      taxMode,
      docType,
      billDiscountPct,
      lines: cart,
    });
    if (!ok) {
      setHoldAlert('Maximum 5 held bills reached. Recall or close one first.');
      return;
    }
    clearBill();
  }

  function handleRecallHeldCart(heldId: string) {
    const found = heldCarts.find((h) => h.id === heldId);
    if (!found) return;
    setSelectedPartyId(found.partyId);
    setPricingTier(found.pricingTier);
    setGstSupplyType(found.gstSupplyType);
    if (found.docType) setDocType(found.docType);
    if (found.billingMode) setBillingMode(found.billingMode);
    if (found.taxMode) setTaxMode(found.taxMode);
    setBillDiscountPct(found.billDiscountPct);
    setCart(found.lines);
    removeHeldCart(heldId);
  }

  function buildOptionalMeta() {
    const hasTransport =
      transportDetails.transporter?.trim() ||
      transportDetails.vehicleNo?.trim() ||
      transportDetails.lrNo?.trim() ||
      transportDetails.ewayBillNo?.trim();
    const customFields: CustomInvoiceField[] = [];
    if (shop.customField1Label && customField1Val.trim()) {
      customFields.push({ label: shop.customField1Label, value: customField1Val.trim() });
    }
    if (shop.customField2Label && customField2Val.trim()) {
      customFields.push({ label: shop.customField2Label, value: customField2Val.trim() });
    }
    if (paymentRefNo.trim()) {
      customFields.push({ label: 'Payment Ref No.', value: paymentRefNo.trim() });
    }
    return {
      transportDetails: hasTransport ? transportDetails : undefined,
      customFields: customFields.length > 0 ? customFields : undefined,
    };
  }

  function commitSaleDirect(
    mode: QuickPaymentType,
    action: 'save' | 'print' | 'preview' | 'save_new',
  ) {
    if (resolvedLines.length === 0) return;
    const total = billSummary.grandTotal;
    const paidRaw = isQuoteOrOrder || !receivedEnabled
      ? 0
      : receivedTouched
        ? Math.min(total, Math.max(0, round2(Number(receivedAmount) || 0)))
        : mode === 'udhar'
          ? 0
          : total;
    const paid = round2(paidRaw);
    const udharAmt = round2(Math.max(0, total - paid));

    const split: SplitPayment = isQuoteOrOrder
      ? { cash: 0, upi: 0, card: 0, udhar: 0 }
      : { cash: paid, upi: 0, card: 0, udhar: udharAmt };

    const { transportDetails: td, customFields } = buildOptionalMeta();
    const inv = completeSale({
      cartLines: resolvedLines.map((r) => ({
        item: r.item,
        qty: r.qty,
        customRate: r.effectiveRateForSale,
        customName: r.customName,
        customItemNote: r.customItemNote,
        billingUnitMode: r.billingUnitMode,
        serialNo: r.serialNo,
      })),
      partyId: selectedPartyId,
      partyNameOverride: selectedPartyId === 'pty_walkin' ? walkInPartyName : undefined,
      partyPhoneOverride: selectedPartyId === 'pty_walkin' ? walkInPartyPhone : undefined,
      pricingTier,
      gstSupplyType,
      billingMode: effectiveBillingMode,
      taxMode,
      docType,
      counterId: shop.counterId,
      billDiscountPct,
      splitPayment: split,
      cashTendered: !isQuoteOrOrder && (mode === 'cash' || mode === 'udhar') ? paid : 0,
      transportDetails: td,
      customFields,
      termsAndConditions: shop.termsAndConditions,
      validUntil: validUntil || undefined,
    });
    flushPartyRatesIfEnabled();
    clearBill();
    setSaveMenuOpen(false);
    if (action === 'save_new') {
      setSavedNotice(`Saved ${inv.invoiceNumber} · ${formatINR(inv.grandTotal)} — Ready for next bill`);
      setTimeout(() => setSavedNotice(''), 4000);
    } else if (action === 'save') {
      setReceiptInvoice(inv);
    } else {
      setReceiptInvoice(inv);
      if (action === 'print') {
        setTimeout(() => window.print(), 250);
      }
    }
  }

  function handleSaveAction(action: 'save' | 'print' | 'preview' | 'save_new') {
    if (resolvedLines.length === 0) return;
    commitSaleDirect(paymentType, action);
  }

  function handlePrimaryCheckout() {
    if (resolvedLines.length === 0) return;
    if (isQuoteOrOrder) {
      commitSaleDirect('cash', 'preview');
      return;
    }
    setSettleOpen(true);
  }

  // Keyboard shortcuts F1..F10 + Alt+1..5
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (settleOpen || receiptInvoice || scannerOpen) return;

      if (e.key === 'F1') {
        e.preventDefault();
        clearBill();
      } else if (e.key === 'F2') {
        e.preventDefault();
        updateDropdownPosition();
        inlineItemSearchRef.current?.focus();
        setInlineDropdownOpen(true);
      } else if (e.key === 'F3') {
        e.preventDefault();
        handleHoldCurrentBill();
      } else if (e.key === 'F4') {
        e.preventDefault();
        customerSelectRef.current?.focus();
      } else if (e.key === 'F6') {
        e.preventDefault();
        changePricingTier(pricingTier === 'retail' ? 'wholesale' : 'retail');
      } else if (e.key === 'F7') {
        e.preventDefault();
        lastQtyInputRef.current?.focus();
        lastQtyInputRef.current?.select();
      } else if (e.key === 'F9') {
        e.preventDefault();
        handlePrimaryCheckout();
      } else if (e.key === 'F10') {
        e.preventDefault();
        setScannerTab('barcode');
        setScannerOpen(true);
      } else if (e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'c') {
          e.preventDefault();
          setPaymentType('cash');
          setReceivedEnabled(true);
          setReceivedTouched(false);
          setReceivedAmount('');
        } else if (lower === 'k') {
          e.preventDefault();
          setPaymentType('udhar');
          setReceivedEnabled(true);
          setReceivedTouched(false);
          setReceivedAmount('0');
        } else if (['1', '2', '3', '4', '5'].includes(lower)) {
          const idx = Number(lower) - 1;
          if (heldCarts[idx]) {
            e.preventDefault();
            handleRecallHeldCart(heldCarts[idx].id);
            setTimeout(() => inlineItemSearchRef.current?.focus(), 0);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // AI Voice / Quick-Text Order Parser
  async function runPosAiParser(payload: { text?: string; audioBase64?: string; mimeType?: string }) {
    setAiParsing(true);
    setAiFeedback('');
    try {
      const res = await fetch('/api/ai/pos-parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          catalog: items.map((i) => ({
            id: i.id,
            name: i.name,
            aliases: i.aliases,
            unit: i.unit,
            retailPrice: i.retailPrice,
            wholesalePrice: i.wholesalePrice,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI parser error');

      const parsedItems: Array<{ matchedItemId?: string; spokenName: string; qty: number }> =
        data.parsed?.items || [];
      let addedCount = 0;

      for (const pi of parsedItems) {
        const match =
          items.find((it) => it.id === pi.matchedItemId) ||
          items.find(
            (it) =>
              it.name.toLowerCase().includes(pi.spokenName.toLowerCase()) ||
              it.aliases.toLowerCase().includes(pi.spokenName.toLowerCase()),
          );
        if (match) {
          addItemToCart(match, Math.max(0.05, Number(pi.qty) || 1));
          addedCount += 1;
        }
      }

      setAiFeedback(
        addedCount > 0
          ? `Added ${addedCount} item(s) from: "${data.transcript}"`
          : `Heard "${data.transcript}", but no catalog items matched.`,
      );
      setAiOrderText('');
    } catch (err) {
      setAiFeedback(err instanceof Error ? err.message : 'Failed to parse voice order.');
    } finally {
      setAiParsing(false);
    }
  }

  async function toggleMicRecording() {
    if (aiRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setAiRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      audioChunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: rec.mimeType || 'audio/webm' });
        const buf = await blob.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let bin = '';
        for (let i = 0; i < bytes.byteLength; i++) bin += String.fromCharCode(bytes[i]);
        await runPosAiParser({ audioBase64: btoa(bin), mimeType: rec.mimeType || 'audio/webm' });
      };
      mediaRecorderRef.current = rec;
      rec.start();
      setAiRecording(true);
    } catch {
      setAiFeedback('Microphone permission denied. Type your Hinglish/Marathi order instead.');
    }
  }

  function handleConfirmSettlement(split: SplitPayment, cashTendered: number) {
    const { transportDetails: td, customFields } = buildOptionalMeta();
    const inv = completeSale({
      cartLines: resolvedLines.map((r) => ({
        item: r.item,
        qty: r.qty,
        customRate: r.effectiveRateForSale,
        customName: r.customName,
        customItemNote: r.customItemNote,
        billingUnitMode: r.billingUnitMode,
        serialNo: r.serialNo,
      })),
      partyId: selectedPartyId,
      partyNameOverride: selectedPartyId === 'pty_walkin' ? walkInPartyName : undefined,
      partyPhoneOverride: selectedPartyId === 'pty_walkin' ? walkInPartyPhone : undefined,
      pricingTier,
      gstSupplyType,
      billingMode: effectiveBillingMode,
      taxMode,
      docType,
      counterId: shop.counterId,
      billDiscountPct,
      splitPayment: split,
      cashTendered,
      transportDetails: td,
      customFields,
      termsAndConditions: shop.termsAndConditions,
      validUntil: validUntil || undefined,
    });
    flushPartyRatesIfEnabled();
    setSettleOpen(false);
    clearBill();
    setReceiptInvoice(inv);
  }

  const nextDocPrefix = useMemo(() => {
    if (docType === 'tax_invoice') return shop.invoicePrefix;
    const key = docType as keyof NonNullable<typeof shop.docPrefixes>;
    return shop.docPrefixes?.[key] || 'DOC';
  }, [docType, shop.docPrefixes, shop.invoicePrefix]);

  const nextDocSequence = useMemo(() => {
    if (docType === 'tax_invoice') return String(shop.nextInvoiceNo).padStart(4, '0');
    const key = docType as keyof NonNullable<typeof shop.nextDocNos>;
    return String(shop.nextDocNos?.[key] || 1).padStart(4, '0');
  }, [docType, shop.nextDocNos, shop.nextInvoiceNo]);

  const nextBillNo = `${nextDocPrefix}-${nextDocSequence}`;
  const isCashMode = paymentType !== 'udhar';

  function handleAddMobileCustomItem(name: string) {
    const clean = name.trim() || 'Custom Item';
    const adhocId = `adhoc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const adhocItem: InventoryItem = {
      id: adhocId,
      name: clean,
      aliases: '',
      sku: 'CUSTOM',
      barcode: '',
      hsnCode: '2106',
      category: 'Custom',
      unit: 'PCS' as UnitType,
      gstRate: 0,
      mrp: 0,
      retailPrice: 0,
      wholesalePrice: 0,
      unitCost: 0,
      stockQty: 0,
      lowStockThreshold: 0,
      batchNo: 'CUSTOM',
      expiryDate: '',
    };
    setCart((prev) => [
      ...prev,
      {
        itemId: adhocId,
        qty: 1,
        customRate: 0,
        customName: clean,
        adhocItem,
      },
    ]);
  }

  return (
    <div
      ref={posWorkspaceRef}
      onKeyDown={(e) => {
        if (!settleOpen && !receiptInvoice && !scannerOpen && window.innerWidth >= 768) {
          handleSpaceAsTab(e, posWorkspaceRef.current);
        }
      }}
      className="flex-1 h-full bg-[#F3F5F8] flex flex-col overflow-hidden"
    >
      {/* DEDICATED TOUCH-FRIENDLY MOBILE BILLING INTERFACE (md:hidden) */}
      <MobileSaleView
        shop={shop}
        theme={theme}
        nextBillNo={nextBillNo}
        items={items}
        customers={customers}
        selectedParty={selectedParty}
        selectedPartyId={selectedPartyId}
        walkInPartyName={walkInPartyName}
        walkInPartyPhone={walkInPartyPhone}
        onSelectParty={handleSelectCustomer}
        onChangeWalkInParty={(name, phone) => {
          setWalkInPartyName(name);
          setWalkInPartyPhone(phone || '');
        }}
        onSaveNewParty={(partyData) => saveParty(partyData)}
        onUpdateParty={(partyData, existingId) => saveParty(partyData, existingId)}
        docType={docType}
        posDocTypes={POS_DOC_TYPES}
        onDocTypeChange={handleDocTypeChange}
        effectiveBillingMode={effectiveBillingMode}
        onBillingModeToggle={handleBillingModeToggle}
        taxMode={taxMode}
        onTaxModeChange={setTaxMode}
        pricingTier={pricingTier}
        onPricingTierChange={changePricingTier}
        invoiceDate={invoiceDate}
        onInvoiceDateChange={setInvoiceDate}
        selectedStateCode={selectedStateCode}
        onStateChange={handleStateChange}
        indianStates={INDIAN_STATES}
        isQuoteOrOrder={isQuoteOrOrder}
        validUntil={validUntil}
        onValidUntilChange={setValidUntil}
        transportDetails={transportDetails}
        onTransportDetailsChange={setTransportDetails}
        customField1Val={customField1Val}
        onCustomField1Change={setCustomField1Val}
        customField2Val={customField2Val}
        onCustomField2Change={setCustomField2Val}
        counterOptions={COUNTER_OPTIONS}
        onCounterChange={(counterId) => updateShopSettings({ counterId })}
        canSeeProfit={canSeeProfit}
        showProfit={showProfit}
        onToggleShowProfit={toggleShowProfit}
        canSeePurchasePrice={canSeePurchasePrice}
        showPurchasePrice={showPurchasePrice}
        onToggleShowPurchasePrice={toggleShowPurchasePrice}
        resolvedLines={resolvedLines}
        totalBillQty={totalBillQty}
        totalLineDiscountAmt={totalLineDiscountAmt}
        totalLineTaxAmt={totalLineTaxAmt}
        subtotalTaxable={billSummary.subtotal}
        totalMrpSavings={billSummary.totalMrpSavings}
        totalCostOfGoods={billSummary.totalCostOfGoods}
        roundOffEnabled={roundOffEnabled}
        onRoundOffEnabledChange={setRoundOffEnabled}
        roundOffDelta={roundOffDelta}
        displayPayable={displayPayable}
        paymentType={paymentType}
        onPaymentTypeChange={setPaymentType}
        paymentRefNo={paymentRefNo}
        onPaymentRefNoChange={setPaymentRefNo}
        receivedEnabled={receivedEnabled}
        onReceivedEnabledChange={setReceivedEnabled}
        receivedTouched={receivedTouched}
        onReceivedTouchedChange={setReceivedTouched}
        receivedAmount={receivedAmount}
        onReceivedAmountChange={setReceivedAmount}
        effectiveReceivedDisplay={effectiveReceivedDisplay}
        balanceDueDisplay={balanceDueDisplay}
        heldCarts={heldCarts}
        onRecallHeldCart={handleRecallHeldCart}
        onHoldBill={handleHoldCurrentBill}
        onClearBill={clearBill}
        onAddItemToCart={addItemToCart}
        onAddCustomItem={handleAddMobileCustomItem}
        onUpdateCartQty={updateCartQty}
        onUpdateCartRate={updateCartRate}
        onUpdateCartAmount={updateCartRateFromAmount}
        onUpdateCartName={updateCartName}
        onUpdateCartDiscountPct={updateCartDiscountPct}
        onUpdateCartGstRate={updateCartGstRate}
        onToggleCartUnitMode={toggleCartUnitMode}
        onSavePartyRate={handleSaveSinglePartyRate}
        savePartyRatesOnBill={savePartyRatesOnBill}
        onSavePartyRatesOnBillChange={setSavePartyRatesOnBill}
        customRateCountForParty={customRateEntriesForParty.length}
        onSaveAction={handleSaveAction}
        onPrimaryCheckout={handlePrimaryCheckout}
        onOpenScanner={(tab) => {
          setScannerTab(tab);
          setScannerOpen(true);
        }}
        onOpenAddItemModal={() => setAddItemModalOpen(true)}
        aiOrderText={aiOrderText}
        onAiOrderTextChange={setAiOrderText}
        aiParsing={aiParsing}
        aiRecording={aiRecording}
        aiFeedback={aiFeedback}
        onToggleMicRecording={toggleMicRecording}
        onRunAiParser={(text) => runPosAiParser({ text })}
        savedNotice={savedNotice}
        holdAlert={holdAlert}
        lastCounterSync={lastCounterSync}
        onNavigate={onNavigate}
        onClose={onClose}
      />

      {/* DESKTOP VYAPAR SALE INTERFACE (100% unchanged on md+) */}
      <div className="hidden md:flex md:flex-col md:flex-1 md:h-full md:min-h-0 md:overflow-hidden">
      {/* TOP UTILITY STRIP + VYAPAR SALE HEADER BAR */}
      <div className="px-4 py-1.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {onClose && (
            <button
              type="button"
              data-skip-space-nav="true"
              onClick={onClose}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 px-1.5 py-0.5 rounded hover:bg-slate-100 whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Home</span>
            </button>
          )}
          <span className="font-semibold text-slate-700 truncate max-w-[200px]">
            {shop.name}
          </span>
          <select
            aria-label="Sales document type"
            value={docType}
            onChange={(e) => handleDocTypeChange(e.target.value as SalesDocType)}
            className="h-6 px-1.5 text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded focus:outline-none"
          >
            {POS_DOC_TYPES.map((dt) => (
              <option key={dt} value={dt}>
                {SALES_DOC_LABELS[dt].label}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-skip-space-nav="true"
            onClick={clearBill}
            title="Reset / New Bill (F1)"
            className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900 px-1.5 py-0.5 rounded hover:bg-slate-100"
          >
            <RotateCcw className="w-3 h-3" />
            <span className="hidden sm:inline">Reset (F1)</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-semibold select-none">
            <button
              type="button"
              data-skip-space-nav="true"
              onClick={() => handleBillingModeToggle('non_gst')}
              className={`px-2 py-0.5 rounded transition-colors ${
                effectiveBillingMode === 'non_gst'
                  ? 'bg-[#0B2545] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Without GST
            </button>
            <button
              type="button"
              data-skip-space-nav="true"
              onClick={() => handleBillingModeToggle('gst')}
              className={`px-2 py-0.5 rounded transition-colors ${
                effectiveBillingMode === 'gst'
                  ? 'bg-[#0B2545] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              With GST
            </button>
          </div>

          {canSeePurchasePrice && (
            <button
              type="button"
              data-skip-space-nav="true"
              onClick={toggleShowPurchasePrice}
              title={
                showPurchasePrice
                  ? 'Hide purchase price while billing (customer privacy)'
                  : 'Show purchase price while making bill'
              }
              className={`h-6 px-2 inline-flex items-center gap-1 rounded border text-[11px] font-semibold select-none transition-colors ${
                showPurchasePrice
                  ? 'bg-sky-50 border-sky-300 text-sky-800 hover:bg-sky-100'
                  : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              {showPurchasePrice ? (
                <Eye className="w-3 h-3 text-sky-700" />
              ) : (
                <EyeOff className="w-3 h-3 text-slate-500" />
              )}
              <span>{showPurchasePrice ? 'Cost: On' : 'Show Cost'}</span>
            </button>
          )}

          {canSeeProfit && (
            <button
              type="button"
              data-skip-space-nav="true"
              onClick={toggleShowProfit}
              title={
                showProfit
                  ? 'Hide profit margins (customer privacy)'
                  : 'Show live item & bill profit while billing'
              }
              className={`h-6 px-2 inline-flex items-center gap-1 rounded border text-[11px] font-semibold select-none transition-colors ${
                showProfit
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                  : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              {showProfit ? (
                <TrendingUp className="w-3 h-3 text-emerald-700" />
              ) : (
                <EyeOff className="w-3 h-3 text-slate-500" />
              )}
              <span>{showProfit ? 'Profit: On' : 'Show Profit'}</span>
            </button>
          )}
        </div>
      </div>

      {/* MAIN VYAPAR SALE BAR: Sale + Credit/Cash Toggle + Calculator, Settings, Close (X) */}
      <div className="px-5 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white shrink-0">
        <div className="flex flex-wrap items-center gap-5">
          <h2 className="text-base font-bold text-slate-900">Sale</h2>

          {/* Credit <-> Cash Pill Toggle Switch matching Vyapar Sale screen */}
          <div className="flex items-center gap-2.5 text-xs font-semibold select-none">
            <button
              type="button"
              data-skip-space-nav="true"
              onClick={() => {
                setPaymentType('udhar');
                setReceivedEnabled(true);
                setReceivedTouched(false);
                setReceivedAmount('0');
              }}
              style={!isCashMode ? { color: theme.accent } : undefined}
              title="Switch to Credit (Alt+K)"
              aria-keyshortcuts="Alt+K"
              className={`inline-flex items-center gap-1 ${
                !isCashMode ? '' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <span>Credit</span>
              <kbd className="px-1 py-0.5 text-[9px] font-mono-num font-medium leading-none rounded border border-slate-200 bg-slate-50 text-slate-500">
                Alt+K
              </kbd>
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={isCashMode}
              aria-label="Toggle between Credit and Cash sale"
              data-skip-space-nav="true"
              onClick={() => {
                if (paymentType === 'udhar') {
                  setPaymentType('cash');
                  setReceivedEnabled(true);
                  setReceivedTouched(false);
                  setReceivedAmount('');
                } else {
                  setPaymentType('udhar');
                  setReceivedEnabled(true);
                  setReceivedTouched(false);
                  setReceivedAmount('0');
                }
              }}
              style={{ backgroundColor: theme.accentSoft }}
              className="relative inline-flex h-5 w-10 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <span
                style={{ backgroundColor: theme.accent }}
                className={`inline-block h-4 w-4 transform rounded-full shadow-xs transition-transform ${
                  isCashMode ? 'translate-x-5' : 'translate-x-1'
                }`}
              />
            </button>
            <button
              type="button"
              data-skip-space-nav="true"
              onClick={() => {
                if (paymentType === 'udhar') setPaymentType('cash');
                setReceivedEnabled(true);
                setReceivedTouched(false);
                setReceivedAmount('');
              }}
              style={isCashMode ? { color: theme.accent } : undefined}
              title="Switch to Cash (Alt+C)"
              aria-keyshortcuts="Alt+C"
              className={`inline-flex items-center gap-1 ${
                isCashMode ? '' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <span>Cash</span>
              <kbd className="px-1 py-0.5 text-[9px] font-mono-num font-medium leading-none rounded border border-slate-200 bg-slate-50 text-slate-500">
                Alt+C
              </kbd>
            </button>
          </div>

          {heldCarts.length > 0 && (
            <div className="flex items-center gap-1">
              {heldCarts.map((hc, idx) => (
                <button
                  key={hc.id}
                  type="button"
                  data-skip-space-nav="true"
                  onClick={() => handleRecallHeldCart(hc.id)}
                  className="px-2 py-0.5 text-[11px] font-mono-num bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded"
                >
                  Alt+{idx + 1}: {hc.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Toolbar Icons matching screenshot (Touch POS, Scan, Voice, Settings, Clear) */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-skip-space-nav="true"
            onClick={() => {
              setScannerTab('barcode');
              setScannerOpen(true);
            }}
            title="Barcode Scanner (F10)"
            className="h-8 px-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
          >
            <ScanBarcode className="w-4 h-4 text-slate-600" />
            <span className="hidden sm:inline">Scan</span>
          </button>

          <button
            type="button"
            data-skip-space-nav="true"
            onClick={() => {
              setScannerTab('scale');
              setScannerOpen(true);
            }}
            title="Weighing Scale"
            className="h-8 px-2 inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
          >
            <Scale className="w-4 h-4 text-slate-600" />
          </button>

          <button
            type="button"
            data-skip-space-nav="true"
            onClick={() => setAiBarOpen((v) => !v)}
            title="Voice AI Order"
            className={`h-8 px-2 inline-flex items-center gap-1 text-xs font-medium rounded-md ${
              aiBarOpen
                ? 'bg-blue-50 text-blue-700'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Sparkles className="w-4 h-4" />
          </button>

          {onNavigate && (
            <button
              type="button"
              data-skip-space-nav="true"
              onClick={() => onNavigate('touch_pos')}
              title="Open Touch Counter POS"
              className="h-8 px-2 inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
            >
              <Calculator className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            data-skip-space-nav="true"
            onClick={() => setSettingsBarOpen((v) => !v)}
            title="Invoice Settings (Price Tier, Counter, Transport)"
            className={`h-8 px-2 inline-flex items-center gap-1 text-xs font-medium rounded-md ${
              settingsBarOpen
                ? 'bg-slate-200 text-slate-900'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            data-skip-space-nav="true"
            onClick={() => {
              if (onClose) {
                onClose();
              } else {
                clearBill();
              }
            }}
            title={onClose ? 'Close Sale screen' : 'Clear Bill (F1)'}
            className="h-8 w-8 inline-flex items-center justify-center rounded-full bg-slate-200/80 hover:bg-slate-300 text-slate-600 hover:text-slate-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Collapsible Invoice Settings / Transport / Counter Row */}
      {settingsBarOpen && (
        <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-md border border-slate-300 bg-white overflow-hidden">
              <button
                type="button"
                data-skip-space-nav="true"
                onClick={() => changePricingTier('retail')}
                className={`h-7 px-2.5 text-xs font-semibold ${
                  pricingTier === 'retail' ? 'bg-[#0F172A] text-white' : 'text-slate-600'
                }`}
              >
                Retail
              </button>
              <button
                type="button"
                data-skip-space-nav="true"
                onClick={() => changePricingTier('wholesale')}
                className={`h-7 px-2.5 text-xs font-semibold ${
                  pricingTier === 'wholesale' ? 'bg-[#0078FF] text-white' : 'text-slate-600'
                }`}
              >
                Wholesale
              </button>
            </div>

            <button
              type="button"
              data-skip-space-nav="true"
              onClick={() =>
                handleBillingModeToggle(effectiveBillingMode === 'gst' ? 'non_gst' : 'gst')
              }
              className="h-7 px-2.5 text-xs font-semibold bg-white border border-slate-300 rounded-md text-slate-700"
            >
              {effectiveBillingMode === 'non_gst' ? 'Without GST (Non-GST)' : 'GST Enabled'}
            </button>

            {effectiveBillingMode === 'gst' && (
              <select
                aria-label="Tax inclusion mode"
                value={taxMode}
                onChange={(e) => setTaxMode(e.target.value as TaxMode)}
                className="h-7 bg-white border border-slate-300 rounded-md px-2 text-xs font-medium text-slate-700"
              >
                <option value="exclusive">Price: Without Tax</option>
                <option value="inclusive">Price: With Tax</option>
              </select>
            )}

            <div className="inline-flex items-center gap-1">
              <Monitor className="w-3.5 h-3.5 text-slate-500" />
              <select
                aria-label="Active POS Counter"
                value={shop.counterId}
                onChange={(e) => updateShopSettings({ counterId: e.target.value })}
                className="h-7 bg-white border border-slate-300 rounded-md px-2 text-xs font-mono-num"
              >
                {COUNTER_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              data-skip-space-nav="true"
              onClick={() => setTransportOpen((v) => !v)}
              className="h-7 px-2.5 inline-flex items-center gap-1 text-xs font-semibold bg-white border border-slate-300 rounded-md text-slate-700"
            >
              <Truck className="w-3.5 h-3.5" />
              {transportOpen ? 'Hide Dispatch' : 'Dispatch / E-Way'}
            </button>

            <button
              type="button"
              data-skip-space-nav="true"
              onClick={() => setAddItemModalOpen(true)}
              className="h-7 px-2.5 inline-flex items-center gap-1 text-xs font-semibold bg-[#0078FF] text-white hover:bg-blue-700 rounded-md"
            >
              <Plus className="w-3.5 h-3.5" />
              New Item
            </button>
          </div>

          <span className="text-[11px] font-mono-num text-slate-500">
            F1 Clear · F2 Item · F3 Hold · F4 Customer · F6 Tier · F9 Settle · F10 Scan
          </span>
        </div>
      )}

      {/* Collapsible Voice AI Bar */}
      {aiBarOpen && (
        <div className="px-5 py-2.5 bg-blue-50/70 border-b border-blue-200 space-y-1.5">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <button
              type="button"
              data-skip-space-nav="true"
              onClick={toggleMicRecording}
              disabled={aiParsing}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold shrink-0 ${
                aiRecording
                  ? 'bg-rose-600 text-white'
                  : 'bg-white border border-blue-300 text-blue-800 hover:bg-blue-50'
              }`}
            >
              {aiRecording ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              {aiRecording ? 'Stop Mic' : 'Speak Order'}
            </button>
            <input
              type="text"
              value={aiOrderText}
              onChange={(e) => setAiOrderText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && aiOrderText.trim()) {
                  e.preventDefault();
                  runPosAiParser({ text: aiOrderText });
                }
              }}
              placeholder='Type Hinglish/Marathi order e.g. "2 kg basmati chawal aur 1 parlour biscuit"'
              className="flex-1 h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              data-skip-space-nav="true"
              onClick={() => aiOrderText.trim() && runPosAiParser({ text: aiOrderText })}
              disabled={aiParsing || !aiOrderText.trim()}
              className="h-8 px-3 bg-[#0078FF] hover:bg-blue-700 text-white rounded-md text-xs font-semibold disabled:opacity-40 inline-flex items-center gap-1 shrink-0"
            >
              {aiParsing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              Parse
            </button>
          </div>
          {aiFeedback && <p className="text-[11px] font-medium text-blue-900">{aiFeedback}</p>}
        </div>
      )}

      {/* Alerts / Notices */}
      {(savedNotice || holdAlert || lastCounterSync) && (
        <div className="px-5 py-1.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-3">
            {savedNotice && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {savedNotice}
              </span>
            )}
            {holdAlert && <span className="font-semibold text-rose-700">{holdAlert}</span>}
          </div>
          {lastCounterSync && (
            <span className="inline-flex items-center gap-1 text-[11px] text-blue-700 font-medium">
              <Zap className="w-3 h-3" />
              {lastCounterSync}
            </span>
          )}
        </div>
      )}

      {/* SCROLLABLE FULL-PAGE BODY: Pale Header Band + Spreadsheet Table + Summary Band */}
      <div className="flex-1 overflow-y-auto flex flex-col">
      {/* PALE BAND PARTY + RIGHT-STACKED INVOICE METADATA (matches screenshot) */}
      <div style={{ backgroundColor: theme.bandBg }} className="px-5 py-5 border-b border-slate-200 shrink-0">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
          {/* Left: Customer * Picker + Balance */}
          <div className="w-full md:w-80 space-y-1.5">
            <CustomerPartyPicker
              triggerRef={customerSelectRef}
              customers={customers}
              selectedPartyId={selectedPartyId}
              walkInPartyName={walkInPartyName}
              walkInPartyPhone={walkInPartyPhone}
              defaultStateCode={shop.stateCode}
              onSelectParty={handleSelectCustomer}
              onChangeWalkInParty={(name, phone) => {
                setWalkInPartyName(name);
                setWalkInPartyPhone(phone || '');
              }}
              onSaveNewParty={(partyData) => saveParty(partyData)}
              onUpdateParty={(partyData, existingId) => saveParty(partyData, existingId)}
              placeholder="Customer *"
              onCommitEnter={() => {
                inlineItemSearchRef.current?.focus();
                setInlineDropdownOpen(true);
              }}
            />
            <div className="flex items-center justify-between text-[11px] text-slate-500 px-1 gap-2">
              <span>
                Balance:{' '}
                <span
                  className={`font-mono-num font-semibold ${
                    selectedParty && selectedParty.currentBalance > 0
                      ? 'text-emerald-700'
                      : selectedParty && selectedParty.currentBalance < 0
                        ? 'text-rose-600'
                        : 'text-slate-700'
                  }`}
                >
                  {formatINR(selectedParty?.currentBalance ?? 0)}
                </span>
                {(selectedParty?.phone || walkInPartyPhone) && (
                  <span className="ml-2 font-mono-num text-slate-400">
                    · {selectedParty?.id === 'pty_walkin' ? walkInPartyPhone : selectedParty?.phone}
                  </span>
                )}
              </span>
              {selectedParty &&
                selectedParty.id !== 'pty_walkin' &&
                shop.loyaltyEnabled !== false && (
                  <span className="font-mono-num text-emerald-700 font-semibold">
                    {selectedParty.loyaltyPoints ?? 0} pts
                  </span>
                )}
            </div>
          </div>

          {/* Right: Stacked Invoice Number, Invoice Date, State of supply */}
          <div className="w-full md:w-72 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400 font-medium text-right w-28 shrink-0">
                Invoice Number
              </span>
              <input
                type="text"
                readOnly
                value={nextBillNo}
                aria-label="Invoice Number"
                className="flex-1 h-7 px-1 text-xs font-mono-num font-semibold text-slate-800 bg-transparent border-b border-slate-300 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400 font-medium text-right w-28 shrink-0">
                Invoice Date
              </span>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                aria-label="Invoice Date"
                className="flex-1 h-7 px-1 text-xs font-mono-num text-slate-800 bg-transparent border-b border-slate-300 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400 font-medium text-right w-28 shrink-0">
                State of supply
              </span>
              <select
                aria-label="State of supply"
                value={selectedStateCode}
                onChange={(e) => handleStateChange(e.target.value)}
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

        {transportOpen && (
          <div className="mt-4 pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
            <input
              type="text"
              value={transportDetails.transporter || ''}
              onChange={(e) =>
                setTransportDetails((p) => ({ ...p, transporter: e.target.value }))
              }
              placeholder="Transporter Name"
              className="h-8 px-2.5 bg-white border border-slate-300 rounded-md"
            />
            <input
              type="text"
              value={transportDetails.vehicleNo || ''}
              onChange={(e) =>
                setTransportDetails((p) => ({ ...p, vehicleNo: e.target.value.toUpperCase() }))
              }
              placeholder="Vehicle No."
              className="h-8 px-2.5 bg-white border border-slate-300 rounded-md font-mono-num"
            />
            <input
              type="text"
              value={transportDetails.ewayBillNo || ''}
              onChange={(e) =>
                setTransportDetails((p) => ({ ...p, ewayBillNo: e.target.value }))
              }
              placeholder="E-Way Bill No."
              className="h-8 px-2.5 bg-white border border-slate-300 rounded-md font-mono-num"
            />
            {isQuoteOrOrder ? (
              <input
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                title="Valid Until"
                className="h-8 px-2.5 bg-white border border-slate-300 rounded-md font-mono-num"
              />
            ) : (
              <input
                type="text"
                value={transportDetails.lrNo || ''}
                onChange={(e) => setTransportDetails((p) => ({ ...p, lrNo: e.target.value }))}
                placeholder="LR / Dispatch Ref"
                className="h-8 px-2.5 bg-white border border-slate-300 rounded-md font-mono-num"
              />
            )}
            {shop.customField1Label && (
              <input
                type="text"
                value={customField1Val}
                onChange={(e) => setCustomField1Val(e.target.value)}
                placeholder={shop.customField1Label}
                className="h-8 px-2.5 bg-white border border-slate-300 rounded-md"
              />
            )}
            {shop.customField2Label && (
              <input
                type="text"
                value={customField2Val}
                onChange={(e) => setCustomField2Val(e.target.value)}
                placeholder={shop.customField2Label}
                className="h-8 px-2.5 bg-white border border-slate-300 rounded-md"
              />
            )}
          </div>
        )}
      </div>

      {/* EXACT VYAPAR SPREADSHEET ITEM TABLE */}
      <div className="bg-white shrink-0 overflow-visible">
        <div className="overflow-x-auto overflow-y-visible border-b border-slate-200">
          <table className="w-full min-w-[980px] table-fixed text-left border-collapse">
            <colgroup>
              <col className="w-[40px]" />
              <col className="w-[27%]" />
              <col className="w-[7%]" />
              <col className="w-[8%]" />
              <col className="w-[12%]" />
              <col className="w-[5.5%]" />
              <col className="w-[7.5%]" />
              <col className="w-[9%]" />
              <col className="w-[7%]" />
              <col className="w-[11%]" />
            </colgroup>
            <thead>
              <tr className="bg-white border-b border-slate-200 text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                <th rowSpan={2} className="py-2 px-2 text-center border-r border-slate-200 align-middle">
                  #
                </th>
                <th rowSpan={2} className="py-2 px-3 border-r border-slate-200 align-middle">
                  Item
                </th>
                <th rowSpan={2} className="py-2 px-2 text-center border-r border-slate-200 align-middle">
                  Qty
                </th>
                <th rowSpan={2} className="py-2 px-2 text-center border-r border-slate-200 align-middle">
                  Unit
                </th>
                <th className="pt-2 pb-1 px-2 text-center border-r border-b border-slate-200">
                  Price/Unit
                </th>
                <th colSpan={2} className="py-1.5 px-2 text-center border-r border-b border-slate-200">
                  Discount
                </th>
                <th colSpan={2} className="py-1.5 px-2 text-center border-r border-b border-slate-200">
                  Tax
                </th>
                <th rowSpan={2} className="py-2 px-3 text-right align-middle">
                  <div className="flex items-center justify-end gap-2">
                    <span>Amount</span>
                    <button
                      type="button"
                      data-skip-space-nav="true"
                      onClick={() => {
                        updateDropdownPosition();
                        inlineItemSearchRef.current?.focus();
                        setInlineDropdownOpen(true);
                      }}
                      title="Add item row"
                      style={{ borderColor: theme.accent, color: theme.accent }}
                      className="w-5 h-5 shrink-0 inline-flex items-center justify-center rounded-full border hover:opacity-80"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </th>
              </tr>
              <tr className="bg-white border-b border-slate-200 text-[10px] font-semibold text-slate-500">
                <th className="py-1 px-1.5 border-r border-slate-200 text-center">
                  <select
                    data-skip-space-nav="true"
                    aria-label="Price tax inclusion mode"
                    value={taxMode}
                    onChange={(e) => setTaxMode(e.target.value as TaxMode)}
                    className="w-full bg-transparent text-[11px] font-medium text-slate-600 focus:outline-none cursor-pointer"
                  >
                    <option value="exclusive">Without Tax</option>
                    <option value="inclusive">With Tax</option>
                  </select>
                </th>
                <th className="py-1 px-1 text-center border-r border-slate-200">%</th>
                <th className="py-1 px-1 text-center border-r border-slate-200 uppercase">Amount</th>
                <th className="py-1 px-1 text-center border-r border-slate-200">%</th>
                <th className="py-1 px-1 text-center border-r border-slate-200 uppercase">Amount</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200 text-xs">
              {resolvedLines.map(
                (
                  {
                    item,
                    qty,
                    baseUnitRate,
                    customRate,
                    lineDiscountPct,
                    lineDiscountAmt,
                    customName,
                    customItemNote,
                    billingUnitMode,
                    serialNo,
                    computed,
                  },
                  idx,
                ) => {
                  const unitInfo = resolveUnitOption(item, billingUnitMode);
                  const hasMultiUnit = unitInfo.hasMultiUnit;
                  const convFactor = unitInfo.convFactor;
                  const isAdhoc = item.id.startsWith('adhoc_');
                  const availStock = round2(item.stockQty * convFactor);
                  const remainingStock = round2(availStock - qty);
                  const isOutOrShort = !isAdhoc && (availStock <= 0 || qty > availStock);
                  const isLowStock =
                    !isAdhoc && !isOutOrShort && item.stockQty <= item.lowStockThreshold;
                  const lineTaxAmt = round2(computed.cgst + computed.sgst + computed.igst);

                  return (
                    <tr key={item.id} className="bg-slate-50/40 hover:bg-blue-50/30 group">
                      <td className="py-2 px-1 border-r border-slate-200 text-center align-middle">
                        <div className="flex items-center justify-center">
                          <span className="font-mono-num text-[11px] text-slate-500 group-hover:hidden">
                            {idx + 1}
                          </span>
                          <button
                            type="button"
                            data-skip-space-nav="true"
                            onClick={() => updateCartQty(item.id, 0)}
                            className="hidden group-hover:inline-flex w-6 h-6 items-center justify-center text-slate-400 hover:text-rose-600"
                            title="Delete row"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>

                      <td className="py-1.5 px-2 border-r border-slate-200 align-middle">
                        <div className="flex-1 min-w-0">
                          <input
                            type="text"
                            data-skip-space-nav="true"
                            value={customName !== undefined ? customName : item.name}
                            onChange={(e) => updateCartName(item.id, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                inlineItemSearchRef.current?.focus();
                                setInlineDropdownOpen(true);
                              }
                            }}
                            aria-label="Cart item name"
                            className="w-full h-7 px-2 text-xs font-semibold text-slate-900 bg-white border border-slate-200 focus:border-[#0078FF] focus:ring-1 focus:ring-[#0078FF] rounded focus:outline-none truncate"
                          />
                          <p className="text-[10px] text-slate-400 font-mono-num px-1 pt-0.5 truncate">
                            MRP ₹{computed.mrp}
                            {!isAdhoc && (
                              <>
                                {' · '}
                                <span
                                  className={`font-semibold ${
                                    isOutOrShort
                                      ? 'text-rose-600'
                                      : isLowStock
                                        ? 'text-amber-700'
                                        : 'text-emerald-700'
                                  }`}
                                >
                                  Stk: {availStock} {computed.unit}
                                  {qty > availStock
                                    ? ' (Low!)'
                                    : ` (Left: ${Math.max(0, remainingStock)})`}
                                </span>
                              </>
                            )}
                            {canSeePurchasePrice && showPurchasePrice && (
                              <>
                                {' · '}
                                <span className="font-semibold text-sky-700">
                                  Buy {formatINR(computed.unit_cost_at_sale, 0)}
                                </span>
                              </>
                            )}
                            {canSeeProfit && showProfit && (
                              <>
                                {' · '}
                                <span
                                  className={`font-semibold ${
                                    computed.lineProfit < 0 ? 'text-rose-600' : 'text-emerald-700'
                                  }`}
                                >
                                  Profit {computed.lineProfit >= 0 ? '+' : ''}
                                  {formatINR(computed.lineProfit, 0)}
                                </span>
                              </>
                            )}
                          </p>
                          {item.serialNumbers && item.serialNumbers.length > 0 && (
                            <div className="mt-1 px-1">
                              <select
                                data-skip-space-nav="true"
                                value={serialNo || ''}
                                onChange={(e) => updateCartSerial(item.id, e.target.value)}
                                className="px-1.5 py-0.5 text-[10px] font-mono-num border border-slate-200 rounded bg-white"
                              >
                                <option value="">Pick S/N ({item.serialNumbers.length})</option>
                                {item.serialNumbers.map((sn) => (
                                  <option key={sn} value={sn}>
                                    {sn}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                          {transportOpen && (
                            <input
                              type="text"
                              data-skip-space-nav="true"
                              value={customItemNote || ''}
                              onChange={(e) => updateCartItemNote(item.id, e.target.value)}
                              placeholder="Lot / batch note..."
                              className="mt-1 w-full px-1.5 py-0.5 text-[10px] border border-slate-200 rounded bg-white"
                            />
                          )}
                        </div>
                      </td>

                      <td className="py-1.5 px-1.5 border-r border-slate-200 text-center align-middle">
                        <input
                          ref={idx === resolvedLines.length - 1 ? lastQtyInputRef : undefined}
                          type="text"
                          inputMode="decimal"
                          value={qtyDrafts[item.id] ?? String(qty)}
                          onFocus={(e) => {
                            setQtyDrafts((prev) => ({ ...prev, [item.id]: String(qty) }));
                            e.currentTarget.select();
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              inlineItemSearchRef.current?.focus();
                              setInlineDropdownOpen(true);
                            }
                          }}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (!/^\d*\.?\d{0,3}$/.test(raw)) return;
                            setQtyDrafts((prev) => ({ ...prev, [item.id]: raw }));
                            if (raw === '' || raw === '.') return;
                            const parsed = Number(raw);
                            if (Number.isFinite(parsed) && parsed > 0) {
                              updateCartQty(item.id, parsed);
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
                          className="w-full h-7 px-1 text-center font-mono-num border border-slate-200 rounded text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#0078FF] focus:border-[#0078FF]"
                        />
                      </td>

                      <td className="py-1.5 px-1.5 border-r border-slate-200 text-center align-middle">
                        {hasMultiUnit ? (
                          <select
                            data-skip-space-nav="true"
                            aria-label="Billing unit"
                            value={unitInfo.mode}
                            onChange={(e) =>
                              toggleCartUnitMode(
                                item.id,
                                e.target.value as BillingUnitMode,
                              )
                            }
                            className="w-full h-7 px-1 text-[11px] font-mono-num font-semibold border border-slate-200 rounded bg-white text-slate-800"
                          >
                            <option value="primary">{item.unit}</option>
                            {unitInfo.hasSecondary && item.secondaryUnit && (
                              <option value="secondary">{item.secondaryUnit}</option>
                            )}
                            {unitInfo.hasTertiary && item.tertiaryUnit && (
                              <option value="tertiary">{item.tertiaryUnit}</option>
                            )}
                          </select>
                        ) : (
                          <div className="w-full h-7 px-1.5 flex items-center justify-center text-[11px] font-mono-num font-semibold text-slate-700 border border-slate-200 rounded bg-white">
                            {computed.unit}
                          </div>
                        )}
                      </td>

                      <td className="py-1.5 px-1.5 border-r border-slate-200 text-right align-middle">
                        <div className="flex items-center justify-end gap-1">
                          <RateCellInput
                            rate={baseUnitRate}
                            isCustom={customRate !== undefined}
                            onChangeRate={(val) => updateCartRate(item.id, val)}
                            onEnter={() => {
                              inlineItemSearchRef.current?.focus();
                              setInlineDropdownOpen(true);
                            }}
                          />
                          {customRate !== undefined && (
                            <>
                              {selectedPartyId !== 'pty_walkin' &&
                                !isAdhoc &&
                                (() => {
                                  const primaryEquiv = round2(baseUnitRate * convFactor);
                                  const savedVal = selectedParty?.customPrices?.[item.id];
                                  const isSavedMatch =
                                    savedVal !== undefined &&
                                    Math.abs(savedVal - primaryEquiv) < 0.01;
                                  return (
                                    <button
                                      type="button"
                                      data-skip-space-nav="true"
                                      onClick={() =>
                                        handleSaveSinglePartyRate(
                                          item,
                                          baseUnitRate,
                                          billingUnitMode,
                                        )
                                      }
                                      title={
                                        isSavedMatch
                                          ? `Saved party rate: ₹${primaryEquiv}/${item.unit} for ${selectedParty?.name || 'Party'}`
                                          : `Save ₹${primaryEquiv}/${item.unit} as rate for ${selectedParty?.name || 'Party'}`
                                      }
                                      aria-label={`Save party rate for ${item.name}`}
                                      className={`w-4 h-4 shrink-0 inline-flex items-center justify-center ${
                                        isSavedMatch
                                          ? 'text-emerald-600'
                                          : 'text-orange-600 hover:text-orange-800'
                                      }`}
                                    >
                                      {isSavedMatch ? (
                                        <BookmarkCheck className="w-3.5 h-3.5" />
                                      ) : (
                                        <Bookmark className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  );
                                })()}
                              <button
                                type="button"
                                data-skip-space-nav="true"
                                onClick={() => updateCartRate(item.id, undefined)}
                                title={`Reset to ${pricingTier} price`}
                                className="w-4 h-4 shrink-0 inline-flex items-center justify-center text-blue-600 hover:text-blue-800"
                              >
                                <RotateCcw className="w-3 h-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>

                      {/* DISCOUNT % */}
                      <td className="py-1.5 px-1 border-r border-slate-200 text-right align-middle">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="any"
                          aria-label="Discount percent"
                          value={lineDiscountPct || ''}
                          onFocus={(e) => e.currentTarget.select()}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateCartDiscountPct(item.id, val === '' ? 0 : Number(val));
                          }}
                          placeholder=""
                          className="w-full h-7 px-1 text-right font-mono-num border border-slate-200 rounded text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#0078FF]"
                        />
                      </td>

                      {/* DISCOUNT AMOUNT */}
                      <td className="py-1.5 px-1 border-r border-slate-200 text-right align-middle">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          aria-label="Discount amount"
                          value={lineDiscountAmt > 0 ? lineDiscountAmt : ''}
                          onFocus={(e) => e.currentTarget.select()}
                          onChange={(e) => {
                            const gross = qty * baseUnitRate;
                            const amt = Math.max(0, Number(e.target.value) || 0);
                            const pct = gross > 0 ? Math.min(100, (amt / gross) * 100) : 0;
                            updateCartDiscountPct(item.id, pct);
                          }}
                          placeholder=""
                          className="w-full h-7 px-1 text-right font-mono-num border border-slate-200 rounded text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#0078FF]"
                        />
                      </td>

                      {/* TAX % */}
                      <td className="py-1.5 px-1 border-r border-slate-200 text-center align-middle">
                        <select
                          data-skip-space-nav="true"
                          aria-label="Item GST rate"
                          disabled={effectiveBillingMode === 'non_gst'}
                          value={effectiveBillingMode === 'non_gst' ? '0' : String(computed.gstRate)}
                          onChange={(e) => updateCartGstRate(item.id, Number(e.target.value))}
                          className="w-full h-7 px-1 text-[11px] font-mono-num border border-slate-200 rounded bg-white text-slate-700 disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#0078FF]"
                        >
                          <option value="0">NONE</option>
                          <option value="5">GST@5%</option>
                          <option value="12">GST@12%</option>
                          <option value="18">GST@18%</option>
                          <option value="28">GST@28%</option>
                        </select>
                      </td>

                      {/* TAX AMOUNT */}
                      <td className="py-1.5 px-1.5 border-r border-slate-200 text-right font-mono-num text-xs text-slate-700 align-middle">
                        {lineTaxAmt > 0 ? lineTaxAmt.toFixed(2) : ''}
                      </td>

                      {/* AMOUNT */}
                      <td className="py-1.5 px-1.5 text-right align-middle">
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`Amount for ${customName || item.name}`}
                          title="Edit amount to auto-update price/unit"
                          value={amountDrafts[item.id] ?? computed.lineTotal.toFixed(2)}
                          onFocus={(e) => {
                            setAmountDrafts((prev) => ({
                              ...prev,
                              [item.id]: computed.lineTotal.toFixed(2),
                            }));
                            e.currentTarget.select();
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              inlineItemSearchRef.current?.focus();
                              setInlineDropdownOpen(true);
                            }
                          }}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (!/^\d*\.?\d{0,2}$/.test(raw)) return;
                            setAmountDrafts((prev) => ({ ...prev, [item.id]: raw }));
                            if (raw === '' || raw === '.') return;
                            const parsed = Number(raw);
                            if (Number.isFinite(parsed) && parsed >= 0) {
                              updateCartRateFromAmount(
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
                          className="w-full h-7 px-1.5 text-right font-mono-num font-bold text-slate-900 border border-slate-200 rounded text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#0078FF] focus:border-[#0078FF]"
                        />
                      </td>
                    </tr>
                  );
                },
              )}

              {/* Active Inline Item Entry Row (always visible, blue outline on focus + wide Vyapar Item Dropdown) */}
              <tr className="bg-white">
                <td className="py-2 px-1 border-r border-slate-200 text-center align-middle">
                  <button
                    type="button"
                    data-skip-space-nav="true"
                    onClick={() => {
                      setInlineSearchText('');
                      setInlineItemId('');
                    }}
                    title="Clear entry row"
                    className="w-6 h-6 inline-flex items-center justify-center text-slate-400 hover:text-slate-600"
                  >
                    {resolvedLines.length === 0 ? (
                      <Trash2 className="w-3.5 h-3.5" />
                    ) : (
                      <span className="font-mono-num text-[11px]">{resolvedLines.length + 1}</span>
                    )}
                  </button>
                </td>

                <td className="py-2 px-2 border-r border-slate-200 align-middle">
                  <div
                    ref={inlineCellRef}
                    onBlur={(e) => {
                      if (!inlineCellRef.current?.contains(e.relatedTarget as Node)) {
                        setInlineDropdownOpen(false);
                      }
                    }}
                    className="relative flex-1 min-w-0"
                  >
                    <input
                      ref={inlineItemSearchRef}
                      type="text"
                      value={inlineSearchText}
                      onFocus={(e) => {
                        updateDropdownPosition();
                        setInlineDropdownOpen(true);
                        setInlineHighlightIdx(0);
                        e.currentTarget.select();
                      }}
                      onChange={(e) => {
                        updateDropdownPosition();
                        setInlineSearchText(e.target.value);
                        setInlineItemId('');
                        setInlineDropdownOpen(true);
                        setInlineHighlightIdx(0);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          updateDropdownPosition();
                          setInlineDropdownOpen(true);
                          setInlineHighlightIdx((prev) => {
                            const next = Math.min(Math.max(0, dropdownItems.length - 1), prev + 1);
                            setTimeout(
                              () =>
                                inlineOptionRefs.current[next]?.scrollIntoView({
                                  block: 'nearest',
                                }),
                              0,
                            );
                            return next;
                          });
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          updateDropdownPosition();
                          setInlineDropdownOpen(true);
                          setInlineHighlightIdx((prev) => {
                            const next = Math.max(0, prev - 1);
                            setTimeout(
                              () =>
                                inlineOptionRefs.current[next]?.scrollIntoView({
                                  block: 'nearest',
                                }),
                              0,
                            );
                            return next;
                          });
                        } else if (e.key === 'Escape') {
                          setInlineDropdownOpen(false);
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          const rawCode = inlineSearchText.trim();
                          const scaleBarcode = rawCode
                            ? parseWeighingScaleBarcode(rawCode)
                            : null;
                          if (scaleBarcode) {
                            const matched = items.find(
                              (i) =>
                                i.barcode.includes(scaleBarcode.skuPrefix) ||
                                i.sku
                                  .toLowerCase()
                                  .includes(scaleBarcode.skuPrefix.toLowerCase()),
                            );
                            if (matched) {
                              addItemToCart(matched, scaleBarcode.weightKg);
                              setInlineSearchText('');
                              setInlineDropdownOpen(false);
                              return;
                            }
                          }
                          const exactBarcode = rawCode
                            ? items.find(
                                (i) =>
                                  i.barcode.toLowerCase() === rawCode.toLowerCase() ||
                                  i.sku.toLowerCase() === rawCode.toLowerCase(),
                              )
                            : undefined;
                          if (exactBarcode) {
                            addItemToCart(exactBarcode, 1);
                            setInlineSearchText('');
                            setInlineDropdownOpen(false);
                          } else if (inlineDropdownOpen && dropdownItems[inlineHighlightIdx]) {
                            pickInlineOption({
                              kind: 'item',
                              item: dropdownItems[inlineHighlightIdx],
                            });
                          } else {
                            updateDropdownPosition();
                            setInlineDropdownOpen(true);
                          }
                        }
                      }}
                      placeholder=""
                      aria-label="Select or search item to add"
                      className={`w-full h-8 px-2 text-xs rounded bg-white text-slate-900 focus:outline-none ${
                        inlineDropdownOpen
                          ? 'border-2 border-[#0078FF]'
                          : 'border border-slate-200 focus:border-2 focus:border-[#0078FF]'
                      }`}
                    />

                    {/* FLOATING MULTI-COLUMN VYAPAR ITEM DROPDOWN (viewport-anchored so it never stretches the table) */}
                    {inlineDropdownOpen && dropdownCoords && (
                      <div
                        style={{
                          position: 'fixed',
                          top: `${dropdownCoords.top}px`,
                          left: `${dropdownCoords.left}px`,
                          width: `${dropdownCoords.width}px`,
                        }}
                        className="z-50 bg-white border border-slate-300 rounded shadow-2xl overflow-hidden"
                      >
                        <div className="px-3 py-2 bg-white border-b border-slate-200 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          <div className="flex-1 min-w-0 flex items-center gap-3">
                            <button
                              type="button"
                              data-skip-space-nav="true"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                setInlineDropdownOpen(false);
                                setAddItemModalOpen(true);
                              }}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold normal-case tracking-normal text-[#0078FF] hover:underline shrink-0"
                            >
                              <span className="w-4 h-4 rounded-full border border-[#0078FF] inline-flex items-center justify-center text-[11px] leading-none">
                                +
                              </span>
                              Add Item
                            </button>
                            <button
                              type="button"
                              data-skip-space-nav="true"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => pickInlineOption({ kind: 'custom' })}
                              className="text-[11px] font-medium normal-case tracking-normal text-slate-500 hover:text-slate-800 shrink-0"
                            >
                              + Custom Item
                            </button>
                          </div>
                          <span className="w-24 text-right shrink-0">Sale Price</span>
                          {canSeePurchasePrice && showPurchasePrice && (
                            <span className="w-28 text-right shrink-0">Purchase Price</span>
                          )}
                          <span className="w-20 text-right shrink-0">Stock</span>
                          <span className="w-28 text-right shrink-0">Location</span>
                        </div>

                        <div
                          style={{ maxHeight: `${dropdownCoords.maxH}px` }}
                          className="overflow-y-auto divide-y divide-slate-100"
                        >
                          {dropdownItems.map((it, oIdx) => {
                            const active = oIdx === inlineHighlightIdx;
                            const partyRate = selectedParty?.customPrices?.[it.id];
                            const baseTierRate =
                              partyRate !== undefined
                                ? partyRate
                                : pricingTier === 'wholesale'
                                  ? it.wholesalePrice
                                  : it.retailPrice;
                            const defaultUnitMode = getDefaultBillingUnitMode(it, pricingTier);
                            const unitInfo = resolveUnitOption(it, defaultUnitMode);
                            const tierRate =
                              unitInfo.convFactor > 1
                                ? round2(baseTierRate / unitInfo.convFactor)
                                : baseTierRate;
                            const locationLabel =
                              it.batchNo && !['CUSTOM', 'INIT', 'NEW', '-'].includes(it.batchNo.toUpperCase())
                                ? it.batchNo
                                : '0';

                            return (
                              <button
                                key={it.id}
                                ref={(el) => {
                                  inlineOptionRefs.current[oIdx] = el;
                                }}
                                type="button"
                                data-skip-space-nav="true"
                                onMouseDown={(e) => e.preventDefault()}
                                onMouseEnter={() => setInlineHighlightIdx(oIdx)}
                                onClick={() => pickInlineOption({ kind: 'item', item: it })}
                                className={`w-full px-3 py-2 text-left text-xs flex items-center gap-3 transition-colors ${
                                  active
                                    ? 'bg-blue-50 text-slate-900'
                                    : 'bg-white text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <span className="flex-1 min-w-0 font-medium text-slate-800 truncate">
                                  {it.name}
                                </span>
                                <span className="w-24 text-right font-mono-num text-slate-700 shrink-0 whitespace-nowrap">
                                  {Number(tierRate)}
                                  <span className="text-[10px] text-slate-400">/{unitInfo.unit}</span>
                                  {partyRate !== undefined && (
                                    <span
                                      title="Saved party-wise rate overrides catalog price"
                                      className="ml-1 text-[9px] font-sans font-semibold text-blue-700"
                                    >
                                      P
                                    </span>
                                  )}
                                </span>
                                {canSeePurchasePrice && showPurchasePrice && (
                                  <span className="w-28 text-right font-mono-num text-sky-700 shrink-0 whitespace-nowrap">
                                    {Number(
                                      unitInfo.convFactor > 1
                                        ? round2(it.unitCost / unitInfo.convFactor)
                                        : it.unitCost,
                                    )}
                                    <span className="text-[10px] text-slate-400">/{unitInfo.unit}</span>
                                  </span>
                                )}
                                <span
                                  className={`w-20 text-right font-mono-num font-medium shrink-0 ${
                                    it.stockQty <= 0 ? 'text-rose-500' : 'text-emerald-600'
                                  }`}
                                >
                                  {Number(it.stockQty)}
                                </span>
                                <span className="w-28 text-right font-mono-num text-slate-600 uppercase truncate shrink-0">
                                  {locationLabel}
                                </span>
                              </button>
                            );
                          })}
                          {dropdownItems.length === 0 && (
                            <div className="px-3 py-4 text-xs text-slate-500 flex items-center justify-between">
                              <span>No matching item found for &ldquo;{inlineSearchText}&rdquo;</span>
                              <button
                                type="button"
                                data-skip-space-nav="true"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  setInlineDropdownOpen(false);
                                  setAddItemModalOpen(true);
                                }}
                                className="font-semibold text-[#0078FF] hover:underline"
                              >
                                + Create &ldquo;{inlineSearchText || 'New Item'}&rdquo;
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </td>

                <td className="py-2 px-1.5 border-r border-slate-200 align-middle">
                  <div className="w-full h-8 border border-slate-200 rounded bg-white" />
                </td>
                <td className="py-2 px-1.5 border-r border-slate-200 align-middle">
                  <select
                    data-skip-space-nav="true"
                    disabled
                    value="NONE"
                    aria-label="Entry row unit"
                    className="w-full h-8 px-1.5 text-xs font-medium border border-slate-200 rounded bg-white text-slate-700"
                  >
                    <option value="NONE">NONE</option>
                  </select>
                </td>
                <td className="py-2 px-1.5 border-r border-slate-200 align-middle">
                  <div className="w-full h-8 border border-slate-200 rounded bg-white" />
                </td>
                <td className="py-2 px-1 border-r border-slate-200 align-middle">
                  <div className="w-full h-8 border border-slate-200 rounded bg-white" />
                </td>
                <td className="py-2 px-1 border-r border-slate-200 align-middle">
                  <div className="w-full h-8 border border-slate-200 rounded bg-white" />
                </td>
                <td className="py-2 px-1 border-r border-slate-200 align-middle">
                  <select
                    data-skip-space-nav="true"
                    disabled
                    value=""
                    aria-label="Entry row tax"
                    className="w-full h-8 px-1 text-xs border border-slate-200 rounded bg-white text-slate-500"
                  >
                    <option value="">Select</option>
                  </select>
                </td>
                <td className="py-2 px-1.5 border-r border-slate-200 align-middle">
                  <div className="w-full h-8 border border-slate-200 rounded bg-white" />
                </td>
                <td className="py-2 px-2 align-middle">
                  <div className="w-full h-8 border border-slate-200 rounded bg-white" />
                </td>
              </tr>

              {resolvedLines.length === 0 && (
                <tr
                  onClick={() => {
                    updateDropdownPosition();
                    inlineItemSearchRef.current?.focus();
                    setInlineDropdownOpen(true);
                  }}
                  className="bg-slate-50/40 cursor-pointer hover:bg-blue-50/20"
                >
                  <td className="py-2 px-1 text-center font-mono-num text-[11px] text-slate-500 border-r border-slate-200">
                    2
                  </td>
                  <td className="py-2 px-2 border-r border-slate-200">
                    <div className="w-full h-8 border border-slate-200 rounded bg-white" />
                  </td>
                  <td className="py-2 px-1.5 border-r border-slate-200">
                    <div className="w-full h-8 border border-slate-200 rounded bg-white" />
                  </td>
                  <td className="py-2 px-1.5 border-r border-slate-200">
                    <div className="w-full h-8 px-1.5 flex items-center justify-between text-xs text-slate-600 border border-slate-200 rounded bg-white">
                      <span>NONE</span>
                      <ChevronDown className="w-3 h-3 text-slate-400" />
                    </div>
                  </td>
                  <td className="py-2 px-1.5 border-r border-slate-200">
                    <div className="w-full h-8 border border-slate-200 rounded bg-white" />
                  </td>
                  <td className="py-2 px-1 border-r border-slate-200">
                    <div className="w-full h-8 border border-slate-200 rounded bg-white" />
                  </td>
                  <td className="py-2 px-1 border-r border-slate-200">
                    <div className="w-full h-8 border border-slate-200 rounded bg-white" />
                  </td>
                  <td className="py-2 px-1 border-r border-slate-200">
                    <div className="w-full h-8 px-1.5 flex items-center justify-between text-xs text-slate-500 border border-slate-200 rounded bg-white">
                      <span>Select</span>
                      <ChevronDown className="w-3 h-3 text-slate-400" />
                    </div>
                  </td>
                  <td className="py-2 px-1.5 border-r border-slate-200">
                    <div className="w-full h-8 border border-slate-200 rounded bg-white" />
                  </td>
                  <td className="py-2 px-2">
                    <div className="w-full h-8 border border-slate-200 rounded bg-white" />
                  </td>
                </tr>
              )}
            </tbody>

            {/* Summary Row matching Vyapar TOTAL footer */}
            <tfoot>
              <tr className="bg-white border-t border-slate-200 text-xs font-bold text-slate-800">
                <td className="py-2.5 px-1 border-r border-slate-200"></td>
                <td className="py-2.5 px-3 border-r border-slate-200">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      data-skip-space-nav="true"
                      onClick={() => {
                        updateDropdownPosition();
                        inlineItemSearchRef.current?.focus();
                        setInlineDropdownOpen(true);
                      }}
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
                <td className="py-2.5 px-2 text-center font-mono-num border-r border-slate-200">
                  {totalBillQty}
                </td>
                <td className="py-2.5 px-2 border-r border-slate-200"></td>
                <td className="py-2.5 px-2 border-r border-slate-200"></td>
                <td className="py-2.5 px-1 border-r border-slate-200"></td>
                <td className="py-2.5 px-2 text-right font-mono-num border-r border-slate-200">
                  {totalLineDiscountAmt > 0 ? totalLineDiscountAmt.toFixed(2) : '0'}
                </td>
                <td className="py-2.5 px-1 border-r border-slate-200"></td>
                <td className="py-2.5 px-2 text-right font-mono-num border-r border-slate-200">
                  {totalLineTaxAmt > 0 ? totalLineTaxAmt.toFixed(2) : '0'}
                </td>
                <td className="py-2.5 px-3 text-right font-mono-num">
                  {billSummary.grandTotal > 0 ? billSummary.grandTotal.toFixed(2) : '0'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* VYAPAR PAYMENT TYPE + ROUND OFF + TOTAL + RECEIVED + BALANCE STRIP */}
        <div
          style={{ backgroundColor: theme.bandBg }}
          className="px-5 py-4 flex-1 flex flex-col lg:flex-row lg:items-start justify-between gap-4"
        >
          {/* Left: Payment Type & Description / Ref No */}
          <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 font-medium">Payment Type:</span>
              <select
                aria-label="Payment type"
                value={paymentType}
                onChange={(e) => {
                  const next = e.target.value as QuickPaymentType;
                  setPaymentType(next);
                  if (next === 'udhar') {
                    setReceivedEnabled(true);
                    setReceivedTouched(false);
                    setReceivedAmount('0');
                  } else {
                    setReceivedEnabled(true);
                    setReceivedTouched(false);
                    setReceivedAmount('');
                  }
                }}
                className="h-8 px-2.5 text-xs font-semibold bg-white border border-slate-300 rounded-md text-slate-800"
              >
                <option value="cash">Cash</option>
                <option value="udhar">Credit</option>
              </select>
            </div>

            <input
              type="text"
              value={paymentRefNo}
              onChange={(e) => setPaymentRefNo(e.target.value)}
              placeholder="Ref No. / Add Description..."
              className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-md w-52"
            />

            {billSummary.totalMrpSavings > 0 && (
              <span className="text-[11px] font-mono-num font-semibold text-emerald-700">
                Saved {formatINR(billSummary.totalMrpSavings)}
              </span>
            )}

            {canSeePurchasePrice && showPurchasePrice && resolvedLines.length > 0 && (() => {
              const hasMissingCost = resolvedLines.some((r) => r.computed.unit_cost_at_sale <= 0);
              return (
                <div className="px-3 py-1.5 rounded-lg border bg-sky-50 border-sky-200 text-sky-900 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-num">
                  <span className="font-bold">
                    Purchase Cost: {formatINR(billSummary.totalCostOfGoods)}
                  </span>
                  {hasMissingCost && (
                    <span className="text-[10px] text-amber-700 font-sans">
                      (Some items have ₹0 cost)
                    </span>
                  )}
                </div>
              );
            })()}

            {canSeeProfit && showProfit && resolvedLines.length > 0 && (() => {
              const liveProfit = round2(displayPayable - billSummary.totalCostOfGoods);
              const liveMarginPct =
                displayPayable > 0 ? round2((liveProfit / displayPayable) * 100) : 0;
              const hasMissingCost = resolvedLines.some((r) => r.computed.unit_cost_at_sale <= 0);
              return (
                <div
                  className={`px-3 py-1.5 rounded-lg border flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono-num ${
                    liveProfit < 0
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  <span className="inline-flex items-center gap-1 font-bold">
                    <TrendingUp className="w-3.5 h-3.5" />
                    Bill Profit: {liveProfit >= 0 ? '+' : ''}
                    {formatINR(liveProfit)} ({liveMarginPct}%)
                  </span>
                  {!(canSeePurchasePrice && showPurchasePrice) && hasMissingCost && (
                    <span className="text-[10px] text-amber-700 font-sans">
                      (Some items have ₹0 purchase cost)
                    </span>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Right: Round Off + Total + Received + Balance */}
          <div className="flex flex-col items-end gap-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-end gap-3">
              {selectedPartyId !== 'pty_walkin' && customRateEntriesForParty.length > 0 && (
                <label className="inline-flex items-center gap-1.5 font-semibold text-blue-800 cursor-pointer select-none mr-1">
                  <input
                    type="checkbox"
                    checked={savePartyRatesOnBill}
                    onChange={(e) => setSavePartyRatesOnBill(e.target.checked)}
                    style={{ accentColor: theme.accent }}
                    className="w-4 h-4 rounded border-slate-300"
                  />
                  <span>
                    Save Party Rate ({customRateEntriesForParty.length})
                  </span>
                </label>
              )}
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
                  roundOffDelta === 0
                    ? '0'
                    : roundOffDelta > 0
                      ? `+${roundOffDelta}`
                      : String(roundOffDelta)
                }
                aria-label="Round off adjustment"
                className="w-16 h-8 px-2 text-right font-mono-num text-xs bg-white border border-slate-300 rounded-md text-slate-700"
              />
              <span className="font-semibold text-slate-700 ml-2 w-14 text-right">Total</span>
              <div className="w-40 h-9 px-3 bg-white border border-slate-300 rounded-md flex items-center justify-end font-mono-num text-sm font-bold text-slate-900">
                {displayPayable > 0 ? formatINR(displayPayable) : ''}
              </div>
            </div>

            {!isQuoteOrOrder && (
              <>
                <div className="flex items-center justify-end gap-3">
                  <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={receivedEnabled}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setReceivedEnabled(checked);
                        setReceivedTouched(true);
                        if (checked) {
                          setReceivedAmount(String(displayPayable));
                        } else {
                          setReceivedAmount('0');
                        }
                      }}
                      style={{ accentColor: theme.accent }}
                      className="w-4 h-4 rounded border-slate-300"
                    />
                    <span>{paymentType === 'udhar' ? 'Amount Received' : 'Received'}</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    aria-label="Received amount"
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
                      setReceivedTouched(true);
                      setReceivedAmount(e.target.value);
                    }}
                    placeholder="0"
                    className="w-40 h-8 px-3 text-right font-mono-num text-xs font-semibold bg-white border border-slate-300 rounded-md text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 text-xs">
                  <span className="font-semibold text-slate-500">
                    {paymentType === 'udhar' ? 'Balance (Credit)' : 'Balance'}
                  </span>
                  <div
                    className={`w-40 text-right px-3 font-mono-num font-bold ${
                      balanceDueDisplay > 0 ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {formatINR(balanceDueDisplay)}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      </div>

      {/* BOTTOM ACTION FOOTER BAR: Hold/Split on Left + "Save & New v" & Solid Blue "Save" on Right */}
      <div className="px-5 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-skip-space-nav="true"
            onClick={handleHoldCurrentBill}
            disabled={resolvedLines.length === 0}
            className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md disabled:opacity-40 whitespace-nowrap"
          >
            <PauseCircle className="w-3.5 h-3.5" />
            Hold (F3)
          </button>
          <button
            type="button"
            data-skip-space-nav="true"
            onClick={handlePrimaryCheckout}
            disabled={resolvedLines.length === 0}
            className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md disabled:opacity-40 whitespace-nowrap"
          >
            Cash / Credit (F9)
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Split Button: Save & New v */}
          <div ref={saveMenuRef} className="relative inline-flex rounded-md">
            <button
              type="button"
              onClick={() => handleSaveAction('save_new')}
              disabled={resolvedLines.length === 0}
              style={{ color: theme.accent, borderColor: theme.accentBorder }}
              className="h-9 px-4 text-xs font-semibold bg-white border hover:bg-slate-50 rounded-l-md disabled:opacity-40 whitespace-nowrap"
            >
              Save &amp; New
            </button>
            <button
              type="button"
              data-skip-space-nav="true"
              onClick={() => setSaveMenuOpen((v) => !v)}
              disabled={resolvedLines.length === 0}
              aria-label="More save options"
              style={{ color: theme.accent, borderColor: theme.accentBorder }}
              className="h-9 px-2 bg-white border border-l-0 hover:bg-slate-50 rounded-r-md disabled:opacity-40"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {saveMenuOpen && (
              <div className="absolute right-0 bottom-full mb-1.5 w-44 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-30 text-xs">
                <button
                  type="button"
                  onClick={() => handleSaveAction('print')}
                  className="w-full px-3 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                >
                  <Printer className="w-3.5 h-3.5" style={{ color: theme.accent }} />
                  Save &amp; Print
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveAction('preview')}
                  className="w-full px-3 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                >
                  <Eye className="w-3.5 h-3.5" style={{ color: theme.accent }} />
                  Save &amp; Preview
                </button>
              </div>
            )}
          </div>

          {/* Primary Save Button */}
          <button
            type="button"
            onClick={() => handleSaveAction('save')}
            disabled={resolvedLines.length === 0}
            style={{ backgroundColor: theme.accent, color: theme.accentText }}
            className="h-9 px-7 inline-flex items-center gap-1.5 text-xs font-semibold hover:opacity-90 rounded-md disabled:opacity-40 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            Save
          </button>
        </div>
      </div>
      </div>

      {selectedParty && (
        <PosSettlementModal
          open={settleOpen}
          onClose={() => setSettleOpen(false)}
          grandTotal={billSummary.grandTotal}
          mrpSavings={billSummary.totalMrpSavings}
          party={selectedParty}
          customers={customers}
          walkInPartyName={walkInPartyName}
          walkInPartyPhone={walkInPartyPhone}
          onSelectParty={handleSelectCustomer}
          onChangeWalkInParty={(name, phone) => {
            setWalkInPartyName(name);
            setWalkInPartyPhone(phone || '');
          }}
          onSaveNewParty={(partyData) => saveParty(partyData)}
          onUpdateParty={(partyData, existingId) => saveParty(partyData, existingId)}
          shop={shop}
          nextBillNumber={nextBillNo}
          initialMode={paymentType}
          onConfirmSettle={handleConfirmSettlement}
        />
      )}

      <PosBarcodeScaleModal
        open={scannerOpen}
        initialTab={scannerTab}
        onClose={() => {
          setScannerOpen(false);
          setTimeout(() => inlineItemSearchRef.current?.focus(), 0);
        }}
        items={items}
        onAddScannedItem={(item, qty) => addItemToCart(item, qty)}
        onApplyScaleWeight={(weightKg, targetItem) => {
          if (targetItem) {
            addItemToCart(targetItem, weightKg);
          } else if (resolvedLines.length > 0) {
            const last = resolvedLines[resolvedLines.length - 1];
            updateCartQty(last.item.id, weightKg);
          }
        }}
      />

      <ThermalReceiptModal
        invoice={receiptInvoice}
        shop={shop}
        onClose={() => {
          setReceiptInvoice(null);
          setTimeout(() => inlineItemSearchRef.current?.focus(), 0);
        }}
      />

      <AddItemModal
        open={addItemModalOpen}
        canSeeCost={activeStaff.permissions.viewPurchaseCost}
        initialName={inlineSearchText.trim()}
        onClose={() => {
          setAddItemModalOpen(false);
          setTimeout(() => inlineItemSearchRef.current?.focus(), 0);
        }}
        onSaveItem={saveItem}
        onSaved={(savedId) => {
          setCart((prev) => [...prev, { itemId: savedId, qty: 1 }]);
          setInlineItemId('');
          setInlineSearchText('');
          setInlineDropdownOpen(false);
          setAddItemModalOpen(false);
          setTimeout(() => inlineItemSearchRef.current?.focus(), 0);
        }}
      />
    </div>
  );
}

function RateCellInput({
  rate,
  isCustom,
  onChangeRate,
  onEnter,
}: {
  rate: number;
  isCustom: boolean;
  onChangeRate: (nextRate: number) => void;
  onEnter?: () => void;
}) {
  const [draft, setDraft] = useState(String(rate));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(rate));
    }
  }, [rate, focused]);

  return (
    <input
      type="number"
      min="0"
      step="any"
      aria-label="Item selling rate"
      value={focused ? draft : rate}
      onFocus={(e) => {
        setFocused(true);
        setDraft(String(rate));
        e.currentTarget.select();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const parsed = Number(draft);
          if (draft.trim() !== '' && Number.isFinite(parsed) && parsed >= 0) {
            onChangeRate(parsed);
          }
          onEnter?.();
        }
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = Number(draft);
        if (draft.trim() !== '' && Number.isFinite(parsed) && parsed >= 0) {
          onChangeRate(parsed);
        } else {
          setDraft(String(rate));
        }
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        if (raw.trim() !== '') {
          const parsed = Number(raw);
          if (Number.isFinite(parsed) && parsed >= 0) {
            onChangeRate(parsed);
          }
        }
      }}
      className={`w-full h-7 px-1.5 text-right font-mono-num border rounded text-xs focus:outline-none focus:ring-1 focus:ring-[#0078FF] ${
        isCustom
          ? 'border-blue-400 bg-blue-50 text-blue-900 font-semibold'
          : 'border-slate-200 bg-white text-slate-800'
      }`}
    />
  );
}
