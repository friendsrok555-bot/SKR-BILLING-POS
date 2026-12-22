import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  Camera,
  ClipboardPaste,
  Coffee,
  Cookie,
  Droplets,
  Eye,
  EyeOff,
  Layers,
  Milk,
  Minus,
  Package,
  Plus,
  Printer,
  Search,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Store,
  Trash2,
  TrendingUp,
  Upload,
  Wheat,
  X,
} from 'lucide-react';
import { usePosStore } from '../contexts/PosStoreContext';
import {
  BillingMode,
  BillingUnitMode,
  InventoryItem,
  PosInvoice,
  PricingTier,
  SplitPayment,
  UnitType,
} from '../types/pos';
import {
  computeBillSummary,
  computeCartLine,
  DEFAULT_UNITS,
  formatINR,
  getAllUnits,
  getDefaultBillingUnitMode,
  getNextBillingUnitMode,
  normalizeCustomUnit,
  parseWeighingScaleBarcode,
  resolveUnitOption,
  round2,
} from '../utils/posMath';
import { PosSettlementModal } from '../components/PosSettlementModal';
import { ThermalReceiptModal } from '../components/ThermalReceiptModal';
import { CustomerPartyPicker } from '../components/CustomerPartyPicker';
import {
  compressProductImageFile,
  extractImageFromClipboardData,
  extractImageUrlFromTextOrHtml,
  getProductImage,
  readImageFromNavigatorClipboard,
} from '../utils/productImages';

function getCategoryVisual(category: string, name: string): {
  bg: string;
  text: string;
  Icon: React.ComponentType<{ className?: string }>;
} {
  const hay = `${category} ${name}`.toLowerCase();
  if (hay.includes('oil') || hay.includes('ghee')) {
    return { bg: 'bg-amber-50 border-amber-200/70', text: 'text-amber-700', Icon: Droplets };
  }
  if (hay.includes('dairy') || hay.includes('milk') || hay.includes('butter') || hay.includes('curd')) {
    return { bg: 'bg-sky-50 border-sky-200/70', text: 'text-sky-700', Icon: Milk };
  }
  if (hay.includes('snack') || hay.includes('biscuit') || hay.includes('noodle') || hay.includes('chip')) {
    return { bg: 'bg-orange-50 border-orange-200/70', text: 'text-orange-700', Icon: Cookie };
  }
  if (hay.includes('tea') || hay.includes('coffee') || hay.includes('drink') || hay.includes('water') || hay.includes('juice')) {
    return { bg: 'bg-teal-50 border-teal-200/70', text: 'text-teal-700', Icon: Coffee };
  }
  if (hay.includes('clean') || hay.includes('soap') || hay.includes('detergent') || hay.includes('care')) {
    return { bg: 'bg-indigo-50 border-indigo-200/70', text: 'text-indigo-700', Icon: Sparkles };
  }
  if (hay.includes('rice') || hay.includes('atta') || hay.includes('dal') || hay.includes('sugar') || hay.includes('staple')) {
    return { bg: 'bg-emerald-50 border-emerald-200/70', text: 'text-emerald-700', Icon: Wheat };
  }
  return { bg: 'bg-slate-100 border-slate-200/70', text: 'text-[#0B2545]', Icon: Package };
}

export function TouchPosView() {
  const {
    dbState,
    activeStaff,
    completeSale,
    saveItem,
    saveParty,
    savePartyCustomRates,
    updateShopSettings,
  } = usePosStore();
  const canSeeProfit =
    activeStaff.permissions.viewProfitReports || activeStaff.permissions.viewPurchaseCost;
  const canSeePurchasePrice = Boolean(activeStaff.permissions.viewPurchaseCost);
  const { shop, items, parties } = dbState;
  const customUnits = shop.customUnits || [];
  const allUnits = useMemo(() => getAllUnits(customUnits), [customUnits]);
  const customers = useMemo(() => parties.filter((p) => p.kind === 'customer'), [parties]);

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

  const shopDefaultMode: BillingMode = shop.defaultBillingMode === 'gst' ? 'gst' : 'non_gst';
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const walkInId =
    customers.find((c) => c.id === 'pty_walkin')?.id || customers[0]?.id || 'pty_walkin';
  const [selectedPartyId, setSelectedPartyId] = useState<string>(walkInId);
  const [walkInPartyName, setWalkInPartyName] = useState('');
  const [walkInPartyPhone, setWalkInPartyPhone] = useState('');
  const [pricingTier, setPricingTier] = useState<PricingTier>('retail');
  const [billingMode, setBillingMode] = useState<BillingMode>(shopDefaultMode);
  const [billDiscountPct, setBillDiscountPct] = useState<number>(0);
  const [cart, setCart] = useState<
    Array<{
      itemId: string;
      qty: number;
      customRate?: number;
      billingUnitMode?: BillingUnitMode;
    }>
  >([]);
  const [cardUnitModes, setCardUnitModes] = useState<Record<string, BillingUnitMode>>({});
  const [highlightedIdx, setHighlightedIdx] = useState<number>(0);
  const [activeCartIdx, setActiveCartIdx] = useState<number>(-1);
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
  const [rateDrafts, setRateDrafts] = useState<Record<string, string>>({});
  const [totalDrafts, setTotalDrafts] = useState<Record<string, string>>({});
  const [totalEditTarget, setTotalEditTarget] = useState<'rate' | 'qty'>('rate');
  const [failedImageIds, setFailedImageIds] = useState<Record<string, boolean>>({});
  const [imageModalItemId, setImageModalItemId] = useState<string | null>(null);
  const [imageDraftUrl, setImageDraftUrl] = useState<string>('');
  const [imageError, setImageError] = useState<string>('');
  const [imagePasteHint, setImagePasteHint] = useState<string>('');
  const [unitModalItemId, setUnitModalItemId] = useState<string | null>(null);
  const [unitDraftSecondary, setUnitDraftSecondary] = useState<UnitType>('PCS');
  const [unitDraftConversion, setUnitDraftConversion] = useState<string>('10');
  const [unitDraftTertiary, setUnitDraftTertiary] = useState<UnitType | ''>('');
  const [unitDraftTertiaryPerSec, setUnitDraftTertiaryPerSec] = useState<string>('');
  const [unitDraftError, setUnitDraftError] = useState<string>('');
  const [unitDraftNewCustom, setUnitDraftNewCustom] = useState<string>('');
  const [unitDraftCustomTarget, setUnitDraftCustomTarget] = useState<'secondary' | 'tertiary'>('secondary');
  const [notice, setNotice] = useState('');
  const [savePartyRatesOnBill, setSavePartyRatesOnBill] = useState(false);
  const [settleOpen, setSettleOpen] = useState(false);
  const [settleInitialMode, setSettleInitialMode] = useState<'cash' | 'udhar'>('cash');
  const [receiptInvoice, setReceiptInvoice] = useState<PosInvoice | null>(null);

  const imageModalItem = useMemo(
    () => items.find((it) => it.id === imageModalItemId) || null,
    [items, imageModalItemId],
  );

  const unitModalItem = useMemo(
    () => items.find((it) => it.id === unitModalItemId) || null,
    [items, unitModalItemId],
  );

  function openImageModal(targetItem: InventoryItem) {
    setImageModalItemId(targetItem.id);
    setImageDraftUrl(targetItem.imageUrl || '');
    setImageError('');
    setImagePasteHint('');
  }

  // Direct Ctrl+V / Cmd+V image paste while Product Image Modal is open
  useEffect(() => {
    if (!imageModalItemId) return;
    const onWindowPaste = async (e: ClipboardEvent) => {
      const blob = extractImageFromClipboardData(e.clipboardData);
      if (blob) {
        e.preventDefault();
        setImageError('');
        try {
          const compressed = await compressProductImageFile(blob);
          setImageDraftUrl(compressed);
          setImagePasteHint('Image pasted from clipboard!');
        } catch {
          setImageError('Could not read pasted image from clipboard.');
        }
        return;
      }
      if (e.clipboardData) {
        const htmlOrText =
          e.clipboardData.getData('text/html') || e.clipboardData.getData('text/plain');
        const extractedUrl = extractImageUrlFromTextOrHtml(htmlOrText);
        if (extractedUrl) {
          e.preventDefault();
          setImageError('');
          setImageDraftUrl(extractedUrl);
          setImagePasteHint('Image URL pasted!');
        }
      }
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [imageModalItemId]);

  function openUnitModal(targetItem: InventoryItem) {
    const defaultSecondary: UnitType =
      targetItem.secondaryUnit ||
      (targetItem.unit === 'KG'
        ? 'GM'
        : targetItem.unit === 'LTR'
          ? 'ML'
          : targetItem.unit === 'BAG'
            ? 'KG'
            : 'PCS');
    const defaultConv =
      targetItem.conversionRate && targetItem.conversionRate > 1
        ? String(targetItem.conversionRate)
        : defaultSecondary === 'GM' || defaultSecondary === 'ML'
          ? '1000'
          : defaultSecondary === 'KG'
            ? '5'
            : '10';
    setUnitModalItemId(targetItem.id);
    setUnitDraftSecondary(defaultSecondary);
    setUnitDraftConversion(defaultConv);
    setUnitDraftTertiary(targetItem.tertiaryUnit || '');
    if (targetItem.tertiaryUnit && targetItem.tertiaryConversionRate) {
      const secConv =
        targetItem.secondaryUnit && (targetItem.conversionRate ?? 0) > 1
          ? Number(targetItem.conversionRate)
          : 1;
      setUnitDraftTertiaryPerSec(
        String(round2(targetItem.tertiaryConversionRate / secConv)),
      );
    } else {
      setUnitDraftTertiaryPerSec('');
    }
    setUnitDraftError('');
  }

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const rateInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const qtyInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const totalInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    searchInputRef.current?.focus();
  }, []);

  const selectedParty = useMemo(
    () => customers.find((c) => c.id === selectedPartyId) || customers[0],
    [customers, selectedPartyId],
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) {
      if (it.category) set.add(it.category);
    }
    return ['All', ...Array.from(set)];
  }, [items]);

  const parsedSearch = useMemo(() => {
    const raw = searchQuery.trim();
    const match = raw.match(/^(\d+(?:\.\d+)?)\*(.*)$/);
    if (match) {
      return {
        qty: Math.max(0.05, Number(match[1]) || 1),
        query: match[2].trim().toLowerCase(),
      };
    }
    return { qty: 1, query: raw.toLowerCase() };
  }, [searchQuery]);

  const filteredItems = useMemo(() => {
    const q = parsedSearch.query;
    return items.filter((it) => {
      if (selectedCategory !== 'All' && it.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        it.aliases.toLowerCase().includes(q) ||
        it.barcode.toLowerCase().includes(q) ||
        it.sku.toLowerCase().includes(q) ||
        it.hsnCode.toLowerCase().includes(q)
      );
    });
  }, [items, parsedSearch.query, selectedCategory]);

  useEffect(() => {
    setHighlightedIdx(0);
  }, [searchQuery, selectedCategory]);

  useEffect(() => {
    setHighlightedIdx((prev) => {
      if (filteredItems.length === 0) return 0;
      return Math.min(Math.max(0, prev), filteredItems.length - 1);
    });
  }, [filteredItems.length]);

  const resolvedLines = useMemo(() => {
    return cart
      .map((entry) => {
        const base = items.find((i) => i.id === entry.itemId);
        if (!base) return null;
        const partyCustomPrice = selectedParty?.customPrices?.[base.id];
        const hasPartyPrice =
          partyCustomPrice !== undefined &&
          Number.isFinite(partyCustomPrice) &&
          partyCustomPrice >= 0;
        const item: InventoryItem = hasPartyPrice
          ? { ...base, retailPrice: partyCustomPrice, wholesalePrice: partyCustomPrice }
          : base;
        const unitMode = resolveUnitOption(item, entry.billingUnitMode || 'primary').mode;
        return {
          item,
          qty: entry.qty,
          customRate: entry.customRate,
          billingUnitMode: unitMode,
          computed: computeCartLine(
            item,
            entry.qty,
            pricingTier,
            'intra',
            billDiscountPct,
            entry.customRate,
            undefined,
            billingMode,
            'inclusive',
            undefined,
            unitMode,
          ),
        };
      })
      .filter(
        (
          x,
        ): x is {
          item: InventoryItem;
          qty: number;
          customRate: number | undefined;
          billingUnitMode: BillingUnitMode;
          computed: ReturnType<typeof computeCartLine>;
        } => x !== null,
      );
  }, [cart, items, selectedParty, pricingTier, billDiscountPct, billingMode]);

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
          primaryRate: round2((r.customRate ?? r.computed.rate) * conv),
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
    setNotice(
      `Saved ${formatINR(primaryRate)}/${targetItem.unit} for ${partyLabel} (${targetItem.name})`,
    );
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

  const nextBillNo =
    billingMode === 'non_gst'
      ? `${shop.docPrefixes?.non_gst_bill || 'NG'}-${String(shop.nextDocNos?.non_gst_bill || 501).padStart(4, '0')}`
      : `${shop.invoicePrefix}-${String(shop.nextInvoiceNo).padStart(4, '0')}`;

  function toggleBillingMode(nextMode: BillingMode) {
    setBillingMode(nextMode);
    updateShopSettings({ defaultBillingMode: nextMode });
  }

  function clearDraftForKey(
    setter: React.Dispatch<React.SetStateAction<Record<string, string>>>,
    itemId: string,
  ) {
    setter((prev) => {
      if (!(itemId in prev)) return prev;
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
  }

  function changePricingTier(nextTier: PricingTier) {
    setPricingTier(nextTier);
    setCardUnitModes({});
    setRateDrafts({});
    setTotalDrafts({});
    setCart((prev) =>
      prev.map((c) => {
        const foundItem = items.find((i) => i.id === c.itemId);
        if (!foundItem) return c;
        const nextMode = getDefaultBillingUnitMode(foundItem, nextTier);
        if ((c.billingUnitMode || 'primary') === nextMode) return c;
        return { ...c, billingUnitMode: nextMode, customRate: undefined };
      }),
    );
  }

  function addItemToCart(
    item: InventoryItem,
    addQty = 1,
    unitMode?: BillingUnitMode,
  ) {
    setNotice('');
    clearDraftForKey(setQtyDrafts, item.id);
    clearDraftForKey(setTotalDrafts, item.id);
    const defaultMode = getDefaultBillingUnitMode(item, pricingTier);
    const requestedMode: BillingUnitMode = resolveUnitOption(
      item,
      unitMode ?? cardUnitModes[item.id] ?? defaultMode,
    ).mode;

    setCart((prev) => {
      const idx = prev.findIndex((c) => c.itemId === item.id);
      if (idx >= 0) {
        setActiveCartIdx(idx);
        return prev.map((c, i) => {
          if (i !== idx) return c;
          const prevMode = c.billingUnitMode || 'primary';
          const modeChanged = unitMode !== undefined && prevMode !== requestedMode;
          return {
            ...c,
            qty: Number((c.qty + addQty).toFixed(3)),
            billingUnitMode: modeChanged ? requestedMode : prevMode,
            customRate: modeChanged ? undefined : c.customRate,
          };
        });
      }
      setActiveCartIdx(prev.length);
      return [...prev, { itemId: item.id, qty: addQty, billingUnitMode: requestedMode }];
    });
  }

  function toggleCartUnitMode(itemId: string, targetMode?: BillingUnitMode) {
    clearDraftForKey(setRateDrafts, itemId);
    clearDraftForKey(setTotalDrafts, itemId);
    setCart((prev) =>
      prev.map((c) => {
        if (c.itemId !== itemId) return c;
        const foundItem = items.find((i) => i.id === c.itemId);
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

  function updateQty(itemId: string, nextQty: number, clearDraft = false) {
    if (clearDraft) {
      clearDraftForKey(setQtyDrafts, itemId);
    }
    clearDraftForKey(setTotalDrafts, itemId);
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((c) => c.itemId !== itemId));
      return;
    }
    setCart((prev) => prev.map((c) => (c.itemId === itemId ? { ...c, qty: nextQty } : c)));
  }

  function updateRate(itemId: string, nextRate?: number) {
    clearDraftForKey(setTotalDrafts, itemId);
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

  function updateFromLineTotal(
    itemId: string,
    qty: number,
    unitRate: number,
    targetTotal: number,
  ) {
    const discountFactor = 1 - Math.min(100, Math.max(0, billDiscountPct)) / 100;
    if (discountFactor <= 0 || !Number.isFinite(targetTotal) || targetTotal < 0) return;

    if (totalEditTarget === 'rate') {
      if (qty <= 0) return;
      const nextRate = round2(targetTotal / (qty * discountFactor));
      clearDraftForKey(setRateDrafts, itemId);
      setCart((prev) =>
        prev.map((c) => (c.itemId === itemId ? { ...c, customRate: nextRate } : c)),
      );
      return;
    }

    const effectiveUnit = unitRate * discountFactor;
    if (effectiveUnit <= 0 || targetTotal <= 0) return;
    const adjustedQty = Math.max(0.001, Number((targetTotal / effectiveUnit).toFixed(3)));
    clearDraftForKey(setQtyDrafts, itemId);
    setCart((prev) => prev.map((c) => (c.itemId === itemId ? { ...c, qty: adjustedQty } : c)));
  }

  function moveGridSelection(
    dir: 'up' | 'down' | 'left' | 'right',
    focusTargetCard = false,
  ) {
    const count = filteredItems.length;
    if (count === 0) return;
    const cur = Math.min(Math.max(0, highlightedIdx), count - 1);
    let next = cur;

    if (dir === 'right') {
      next = Math.min(count - 1, cur + 1);
    } else if (dir === 'left') {
      next = Math.max(0, cur - 1);
    } else {
      const curEl = cardRefs.current[cur];
      if (curEl) {
        const curRect = curEl.getBoundingClientRect();
        const curCx = curRect.left + curRect.width / 2;
        const candidates: Array<{ idx: number; dy: number; dx: number }> = [];
        for (let i = 0; i < count; i++) {
          if (i === cur) continue;
          const el = cardRefs.current[i];
          if (!el) continue;
          const r = el.getBoundingClientRect();
          const dy = dir === 'down' ? r.top - curRect.top : curRect.top - r.top;
          if (dy > curRect.height * 0.4) {
            candidates.push({
              idx: i,
              dy,
              dx: Math.abs(r.left + r.width / 2 - curCx),
            });
          }
        }
        if (candidates.length > 0) {
          const minDy = Math.min(...candidates.map((c) => c.dy));
          const sameRow = candidates.filter((c) => c.dy <= minDy + 16);
          sameRow.sort((a, b) => a.dx - b.dx);
          next = sameRow[0].idx;
        }
      }
    }

    setHighlightedIdx(next);
    const nextEl = cardRefs.current[next];
    if (nextEl) {
      nextEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (focusTargetCard) nextEl.focus();
    }
  }

  function handleCartInputKeyDown(
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    field: 'rate' | 'qty' | 'total',
  ) {
    const rowCount = resolvedLines.length;
    if (rowCount === 0) return;

    const refMap = {
      rate: rateInputRefs,
      qty: qtyInputRefs,
      total: totalInputRefs,
    } as const;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextRow = Math.min(rowCount - 1, rowIdx + 1);
      const target = refMap[field].current[nextRow];
      target?.focus();
      target?.select();
      target?.scrollIntoView({ block: 'nearest' });
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prevRow = Math.max(0, rowIdx - 1);
      const target = refMap[field].current[prevRow];
      target?.focus();
      target?.select();
      target?.scrollIntoView({ block: 'nearest' });
      return;
    }

    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const input = e.currentTarget;
      const selStart = input.selectionStart ?? 0;
      const selEnd = input.selectionEnd ?? 0;
      const allSelected = selStart === 0 && selEnd === input.value.length;
      const fieldsOrder: Array<'rate' | 'qty' | 'total'> = ['rate', 'qty', 'total'];
      const curFieldPos = fieldsOrder.indexOf(field);

      if (e.key === 'ArrowRight' && (allSelected || selEnd >= input.value.length)) {
        if (curFieldPos < fieldsOrder.length - 1) {
          e.preventDefault();
          const nextField = fieldsOrder[curFieldPos + 1];
          const target = refMap[nextField].current[rowIdx];
          target?.focus();
          target?.select();
        }
      } else if (e.key === 'ArrowLeft' && (allSelected || selStart <= 0)) {
        if (curFieldPos > 0) {
          e.preventDefault();
          const prevField = fieldsOrder[curFieldPos - 1];
          const target = refMap[prevField].current[rowIdx];
          target?.focus();
          target?.select();
        }
      }
      return;
    }

    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault();
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }
  }

  function getTargetCartIdx(): number {
    if (resolvedLines.length === 0) return -1;
    if (activeCartIdx >= 0 && activeCartIdx < resolvedLines.length) {
      return activeCartIdx;
    }
    return resolvedLines.length - 1;
  }

  function focusCartField(field: 'qty' | 'rate' | 'total') {
    const idx = getTargetCartIdx();
    if (idx < 0) {
      const label = field === 'qty' ? 'Quantity (F3)' : field === 'rate' ? 'Rate (F4)' : 'Total (F6)';
      setNotice(`Add an item to the bill first, then press ${label} to edit.`);
      searchInputRef.current?.focus();
      return;
    }
    setActiveCartIdx(idx);
    const refMap = {
      rate: rateInputRefs,
      qty: qtyInputRefs,
      total: totalInputRefs,
    } as const;
    const target = refMap[field].current[idx];
    if (target) {
      target.focus();
      target.select();
      target.scrollIntoView({ block: 'nearest' });
    }
  }

  function adjustActiveCartQty(deltaSign: 1 | -1) {
    const idx = getTargetCartIdx();
    if (idx < 0) {
      setNotice('Add an item to the bill first to adjust quantity with + / -.');
      searchInputRef.current?.focus();
      return;
    }
    const line = resolvedLines[idx];
    if (!line) return;
    setActiveCartIdx(idx);
    const nextQty =
      deltaSign > 0
        ? Number((line.qty + 1).toFixed(3))
        : line.qty > 1
          ? Number((line.qty - 1).toFixed(3))
          : Number((line.qty - 0.25).toFixed(3));
    updateQty(line.item.id, nextQty, true);
  }

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (settleOpen || receiptInvoice || imageModalItemId || unitModalItemId) return;
      const active = document.activeElement as HTMLElement | null;
      const tag = active?.tagName;
      const isTextInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      const keyLower = e.key.toLowerCase();

      // Always-available Touch POS function & Alt shortcuts (work even inside Search/Qty/Rate inputs)
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (e.key === 'F3' || (e.altKey && keyLower === 'q')) {
        e.preventDefault();
        focusCartField('qty');
        return;
      }
      if (e.key === 'F4' || (e.altKey && keyLower === 'r')) {
        e.preventDefault();
        focusCartField('rate');
        return;
      }
      if (e.key === 'F6' || (e.altKey && keyLower === 't')) {
        e.preventDefault();
        focusCartField('total');
        return;
      }
      if (e.key === 'F9') {
        if (resolvedLines.length > 0) {
          e.preventDefault();
          setSettleOpen(true);
        }
        return;
      }
      if (e.altKey && (e.key === '+' || e.key === '=')) {
        e.preventDefault();
        adjustActiveCartQty(1);
        return;
      }
      if (e.altKey && (e.key === '-' || e.key === '_')) {
        e.preventDefault();
        adjustActiveCartQty(-1);
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'c' && resolvedLines.length > 0) {
          e.preventDefault();
          handleQuickPay('cash');
          return;
        }
        if (lower === 'k' && resolvedLines.length > 0) {
          e.preventDefault();
          setSettleInitialMode('udhar');
          setSettleOpen(true);
          return;
        }
      }

      if (isTextInput) return;

      // Shortcuts outside text inputs
      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        adjustActiveCartQty(1);
        return;
      }
      if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        adjustActiveCartQty(-1);
        return;
      }

      // Card div elements handle arrow keys via their own onKeyDown to avoid double firing
      if (active && cardRefs.current.includes(active as HTMLDivElement)) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        moveGridSelection('down', false);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        moveGridSelection('up', false);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        moveGridSelection('right', false);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        moveGridSelection('left', false);
      } else if (e.key === 'Enter' && tag !== 'BUTTON') {
        const target = filteredItems[highlightedIdx] || filteredItems[0];
        if (target) {
          e.preventDefault();
          addItemToCart(target, parsedSearch.qty, cardUnitModes[target.id]);
        }
      }
    };

    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  });

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      if (searchQuery) {
        e.preventDefault();
        setSearchQuery('');
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveGridSelection('down', false);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveGridSelection('up', false);
      return;
    }
    if (e.key === 'ArrowRight') {
      const input = e.currentTarget;
      if (!searchQuery || (input.selectionStart === searchQuery.length && input.selectionEnd === searchQuery.length)) {
        e.preventDefault();
        moveGridSelection('right', false);
      }
      return;
    }
    if (e.key === 'ArrowLeft') {
      const input = e.currentTarget;
      if (!searchQuery || (input.selectionStart === 0 && input.selectionEnd === 0)) {
        e.preventDefault();
        moveGridSelection('left', false);
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const q = parsedSearch.query;
      if (q) {
        const scaleBarcode = parseWeighingScaleBarcode(q);
        if (scaleBarcode) {
          const matched = items.find(
            (i) =>
              i.barcode.includes(scaleBarcode.skuPrefix) ||
              i.sku.toLowerCase().includes(scaleBarcode.skuPrefix.toLowerCase()),
          );
          if (matched) {
            addItemToCart(matched, scaleBarcode.weightKg, cardUnitModes[matched.id]);
            setSearchQuery('');
            return;
          }
        }
        const exact = items.find((i) => i.barcode.toLowerCase() === q || i.sku.toLowerCase() === q);
        if (exact) {
          addItemToCart(exact, parsedSearch.qty, cardUnitModes[exact.id]);
          setSearchQuery('');
          return;
        }
      }
      const target = filteredItems[highlightedIdx] || filteredItems[0];
      if (target) {
        addItemToCart(target, parsedSearch.qty, cardUnitModes[target.id]);
        if (searchQuery.trim()) setSearchQuery('');
      }
    }
  }

  function finalizePayment(split: SplitPayment, cashTendered = 0) {
    if (resolvedLines.length === 0) return;
    const inv = completeSale({
      cartLines: resolvedLines.map((r) => ({
        item: r.item,
        qty: r.qty,
        customRate: r.customRate,
        billingUnitMode: r.billingUnitMode,
      })),
      partyId: selectedPartyId,
      partyNameOverride: selectedPartyId === 'pty_walkin' ? walkInPartyName : undefined,
      partyPhoneOverride: selectedPartyId === 'pty_walkin' ? walkInPartyPhone : undefined,
      pricingTier,
      gstSupplyType: 'intra',
      billingMode,
      taxMode: 'inclusive',
      docType: billingMode === 'non_gst' ? 'non_gst_bill' : 'tax_invoice',
      counterId: shop.counterId,
      billDiscountPct,
      splitPayment: split,
      cashTendered,
      termsAndConditions: shop.termsAndConditions,
    });
    if (
      savePartyRatesOnBill &&
      selectedPartyId &&
      selectedPartyId !== 'pty_walkin' &&
      customRateEntriesForParty.length > 0
    ) {
      const rateMap: Record<string, number> = {};
      for (const entry of customRateEntriesForParty) {
        rateMap[entry.itemId] = entry.primaryRate;
      }
      savePartyCustomRates(selectedPartyId, rateMap);
    }
    setSettleOpen(false);
    setCart([]);
    setQtyDrafts({});
    setRateDrafts({});
    setTotalDrafts({});
    setActiveCartIdx(-1);
    setBillDiscountPct(0);
    setSavePartyRatesOnBill(false);
    setSelectedPartyId(walkInId);
    setPricingTier('retail');
    setCardUnitModes({});
    setWalkInPartyName('');
    setWalkInPartyPhone('');
    setNotice('');
    setReceiptInvoice(inv);
  }

  function handleQuickPay(mode: 'cash' | 'udhar') {
    if (resolvedLines.length === 0) return;
    const total = billSummary.grandTotal;
    if (mode === 'udhar' && selectedPartyId === 'pty_walkin') {
      setNotice('Select a registered Khata customer in the right panel before billing on Credit.');
      return;
    }
    finalizePayment(
      {
        cash: mode === 'cash' ? total : 0,
        upi: 0,
        card: 0,
        udhar: mode === 'udhar' ? total : 0,
      },
      mode === 'cash' ? total : 0,
    );
  }

  const timeNow = new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* LEFT: Search Bar + Category Filter + Visual Product Tile Grid */}
      <div className="lg:col-span-7 xl:col-span-8 space-y-3">
        {/* Top Clean Search & Category Strip */}
        <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Search barcodes, product name/alias/HSN, or 2*item... (F2)"
                className="w-full h-10 pl-9 pr-12 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B2545]"
              />
              <span className="hidden sm:inline-block absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono-num font-semibold text-slate-400 pointer-events-none">
                F2
              </span>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => changePricingTier('retail')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                  pricingTier === 'retail'
                    ? 'bg-[#0B2545] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Retail
              </button>
              <button
                type="button"
                onClick={() => changePricingTier('wholesale')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                  pricingTier === 'wholesale'
                    ? 'bg-[#EA580C] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Wholesale
              </button>
            </div>
            {filteredItems.length > 0 && (
              <button
                type="button"
                onClick={() => openImageModal(filteredItems[0])}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B2545] bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg whitespace-nowrap shrink-0"
              >
                <Camera className="w-3.5 h-3.5" />
                Add Image
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                    selectedCategory === cat
                      ? 'bg-[#0B2545] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <span className="hidden lg:inline-block text-[10px] font-mono-num text-slate-400 whitespace-nowrap shrink-0">
              F2 Search · F3 Qty · F4 Rate · F6 Total · Alt +/- Adj Qty · F9 Pay
            </span>
          </div>
        </div>

        {/* Visual Product Card Grid (like the touchscreen POS layout) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
          {filteredItems.map((it, idx) => {
            const partyRate = selectedParty?.customPrices?.[it.id];
            const baseActiveRate =
              partyRate !== undefined
                ? partyRate
                : pricingTier === 'wholesale'
                  ? it.wholesalePrice
                  : it.retailPrice;
            const defaultMode = getDefaultBillingUnitMode(it, pricingTier);
            const unitInfo = resolveUnitOption(it, cardUnitModes[it.id] ?? defaultMode);
            const hasMultiUnit = unitInfo.hasMultiUnit;
            const cardUnitMode: BillingUnitMode = unitInfo.mode;
            const convFactor = unitInfo.convFactor;
            const cardUnit = unitInfo.unit;
            const cardRate =
              convFactor > 1 ? round2(baseActiveRate / convFactor) : baseActiveRate;
            const cardMrp = convFactor > 1 ? round2(it.mrp / convFactor) : it.mrp;

            const visual = getCategoryVisual(it.category, it.name);
            const Icon = visual.Icon;
            const cartEntry = cart.find((c) => c.itemId === it.id);
            const inCartQty = cartEntry?.qty ?? 0;
            const isHighlighted = idx === highlightedIdx;
            const imgSrc = getProductImage(it);
            const imgBroken = Boolean(failedImageIds[it.id]);

            return (
              <div
                key={it.id}
                ref={(el) => {
                  cardRefs.current[idx] = el;
                }}
                onClick={() => {
                  setHighlightedIdx(idx);
                  addItemToCart(it, parsedSearch.qty, cardUnitMode);
                }}
                role="button"
                tabIndex={0}
                onFocus={() => setHighlightedIdx(idx)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    moveGridSelection('down', true);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    moveGridSelection('up', true);
                  } else if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    moveGridSelection('right', true);
                  } else if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    moveGridSelection('left', true);
                  } else if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    addItemToCart(it, parsedSearch.qty, cardUnitMode);
                  }
                }}
                className={`bg-white border rounded-xl p-2.5 flex flex-col justify-between gap-2 cursor-pointer transition-colors hover:border-[#0B2545] focus:outline-none ${
                  isHighlighted
                    ? 'border-[#0B2545] ring-2 ring-[#0B2545]'
                    : inCartQty > 0
                      ? 'border-[#EA580C] ring-1 ring-[#EA580C]/30'
                      : 'border-slate-200'
                }`}
              >
                <div>
                  <div
                    className={`h-24 rounded-lg border overflow-hidden flex flex-col items-center justify-center relative ${
                      imgBroken ? visual.bg : 'bg-white border-slate-100'
                    }`}
                  >
                    {imgBroken ? (
                      <Icon className={`w-7 h-7 ${visual.text}`} />
                    ) : (
                      <img
                        src={imgSrc}
                        alt={it.name}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImageIds((prev) => ({ ...prev, [it.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openImageModal(it);
                      }}
                      title="Add or change product image"
                      aria-label={`Change image for ${it.name}`}
                      className="absolute top-1.5 left-1.5 w-6 h-6 rounded-md bg-white/90 hover:bg-[#0B2545] hover:text-white text-slate-700 border border-slate-200/80 flex items-center justify-center transition-colors"
                    >
                      <Camera className="w-3 h-3" />
                    </button>
                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 text-[9px] font-mono-num font-semibold bg-white/90 text-slate-700 rounded border border-slate-200/70 uppercase">
                      {cardUnit}
                      {billingMode === 'gst' ? ` · ${it.gstRate}%` : ''}
                    </span>
                    {inCartQty > 0 && (
                      <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 text-[10px] font-mono-num font-bold bg-[#EA580C] text-white rounded">
                        {inCartQty}
                      </span>
                    )}
                  </div>

                  <p className="text-xs font-semibold text-slate-900 leading-snug line-clamp-2 mt-2 min-h-[2rem]">
                    {it.name}
                  </p>
                  {(() => {
                    const cardStock =
                      convFactor > 1 ? round2(it.stockQty * convFactor) : round2(it.stockQty);
                    return (
                      <p
                        className={`text-[10px] font-mono-num font-semibold mt-0.5 ${
                          cardStock <= 0
                            ? 'text-rose-600'
                            : it.stockQty <= it.lowStockThreshold
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {cardStock <= 0 ? 'Out of stock' : `Stk: ${cardStock} ${cardUnit}`}
                      </p>
                    );
                  })()}
                </div>

                {hasMultiUnit && (
                  <div
                    className="flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setCardUnitModes((prev) => ({ ...prev, [it.id]: 'primary' }))
                      }
                      className={`flex-1 py-0.5 text-[10px] font-mono-num font-semibold rounded border whitespace-nowrap transition-colors ${
                        cardUnitMode === 'primary'
                          ? 'bg-[#0B2545] text-white border-[#0B2545]'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {it.unit}
                    </button>
                    {unitInfo.hasSecondary && it.secondaryUnit && (
                      <button
                        type="button"
                        onClick={() =>
                          setCardUnitModes((prev) => ({ ...prev, [it.id]: 'secondary' }))
                        }
                        title={`1 ${it.unit} = ${it.conversionRate} ${it.secondaryUnit}`}
                        className={`flex-1 py-0.5 text-[10px] font-mono-num font-semibold rounded border whitespace-nowrap transition-colors ${
                          cardUnitMode === 'secondary'
                            ? 'bg-[#EA580C] text-white border-[#EA580C]'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {it.secondaryUnit}
                      </button>
                    )}
                    {unitInfo.hasTertiary && it.tertiaryUnit && (
                      <button
                        type="button"
                        onClick={() =>
                          setCardUnitModes((prev) => ({ ...prev, [it.id]: 'tertiary' }))
                        }
                        title={`1 ${it.unit} = ${it.tertiaryConversionRate} ${it.tertiaryUnit}`}
                        className={`flex-1 py-0.5 text-[10px] font-mono-num font-semibold rounded border whitespace-nowrap transition-colors ${
                          cardUnitMode === 'tertiary'
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {it.tertiaryUnit}
                      </button>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-100">
                  <div className="min-w-0 font-mono-num">
                    <p className="text-sm font-bold text-slate-900 truncate">
                      {formatINR(cardRate)}
                      <span className="text-[10px] font-normal text-slate-400">/{cardUnit}</span>
                    </p>
                    {cardMrp > cardRate && (
                      <p className="text-[10px] text-slate-400 line-through">₹{cardMrp}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setHighlightedIdx(idx);
                      addItemToCart(it, parsedSearch.qty, cardUnitMode);
                    }}
                    aria-label={`Add ${it.name} to bill`}
                    className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-[#0B2545] hover:text-white text-slate-700 flex items-center justify-center shrink-0 transition-colors"
                  >
                    <ShoppingCart className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* RIGHT: Counter Sale Cart Panel + 2x3 Color Payment Mode Buttons */}
      <div className="lg:col-span-5 xl:col-span-4 bg-white border border-slate-200 rounded-xl overflow-visible flex flex-col">
        {/* Counter Sale Top Header */}
        <div className="p-2.5 border-b border-slate-200 bg-slate-50/70 rounded-t-xl space-y-1.5 shrink-0 relative z-20">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-[#0B2545] text-white flex items-center justify-center shrink-0">
                <Store className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-mono-num font-semibold text-slate-700">
                  #{nextBillNo} · Today · {timeNow}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
              {canSeePurchasePrice && (
                <button
                  type="button"
                  onClick={toggleShowPurchasePrice}
                  title={
                    showPurchasePrice
                      ? 'Hide purchase price while billing'
                      : 'Show purchase price while making bill'
                  }
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold border inline-flex items-center gap-1 transition-colors ${
                    showPurchasePrice
                      ? 'bg-sky-50 text-sky-800 border-sky-300'
                      : 'bg-white text-slate-600 border-slate-300'
                  }`}
                >
                  {showPurchasePrice ? (
                    <Eye className="w-3 h-3 text-sky-700" />
                  ) : (
                    <EyeOff className="w-3 h-3 text-slate-500" />
                  )}
                  {showPurchasePrice ? 'Cost: On' : 'Cost'}
                </button>
              )}
              {canSeeProfit && (
                <button
                  type="button"
                  onClick={toggleShowProfit}
                  title={
                    showProfit
                      ? 'Hide profit margins'
                      : 'Show live profit while billing'
                  }
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold border inline-flex items-center gap-1 transition-colors ${
                    showProfit
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : 'bg-white text-slate-600 border-slate-300'
                  }`}
                >
                  {showProfit ? (
                    <Eye className="w-3 h-3 text-emerald-700" />
                  ) : (
                    <EyeOff className="w-3 h-3 text-slate-500" />
                  )}
                  {showProfit ? 'Profit: On' : 'Profit'}
                </button>
              )}
              <button
                type="button"
                onClick={() => toggleBillingMode(billingMode === 'non_gst' ? 'gst' : 'non_gst')}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold border transition-colors ${
                  billingMode === 'non_gst'
                    ? 'bg-[#0B2545] text-white border-[#0B2545]'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                {billingMode === 'non_gst' ? 'Without GST' : 'With GST'}
              </button>
              {selectedParty && selectedParty.currentBalance > 0 && (
                <span className="text-[10px] font-mono-num font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-900 shrink-0">
                  Due {formatINR(selectedParty.currentBalance, 0)}
                </span>
              )}
            </div>
          </div>
          <CustomerPartyPicker
            customers={customers}
            selectedPartyId={selectedPartyId}
            walkInPartyName={walkInPartyName}
            walkInPartyPhone={walkInPartyPhone}
            defaultStateCode={shop.stateCode}
            onSelectParty={(id) => {
              setSelectedPartyId(id);
              const found = customers.find((c) => c.id === id);
              if (found?.segment === 'wholesale') changePricingTier('wholesale');
              else if (found?.segment === 'retail') changePricingTier('retail');
            }}
            onChangeWalkInParty={(name, phone) => {
              setWalkInPartyName(name);
              setWalkInPartyPhone(phone || '');
            }}
            onSaveNewParty={(partyData) => saveParty(partyData)}
            onUpdateParty={(partyData, existingId) => saveParty(partyData, existingId)}
            compact
            placeholder="Customer / Party Name"
          />
        </div>

        {/* Billed Items Header */}
        <div className="px-3.5 py-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <span className="font-semibold text-slate-700">
            Billed Items ({resolvedLines.length})
          </span>
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1 text-[10px]">
              <span className="text-slate-400 font-medium whitespace-nowrap">Total edits:</span>
              <div className="flex items-center p-0.5 bg-slate-100 rounded-md">
                <button
                  type="button"
                  onClick={() => setTotalEditTarget('rate')}
                  className={`px-1.5 py-0.5 rounded font-semibold whitespace-nowrap transition-colors ${
                    totalEditTarget === 'rate'
                      ? 'bg-[#0B2545] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Rate
                </button>
                <button
                  type="button"
                  onClick={() => setTotalEditTarget('qty')}
                  className={`px-1.5 py-0.5 rounded font-semibold whitespace-nowrap transition-colors ${
                    totalEditTarget === 'qty'
                      ? 'bg-[#0B2545] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Qty
                </button>
              </div>
            </div>
            {resolvedLines.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCart([]);
                  setQtyDrafts({});
                  setRateDrafts({});
                  setTotalDrafts({});
                  setActiveCartIdx(-1);
                  setNotice('');
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:underline whitespace-nowrap"
              >
                <Trash2 className="w-3 h-3" />
                Clear all
              </button>
            )}
          </div>
        </div>

        {/* Full Billed Items List */}
        <div className="divide-y divide-slate-100 px-3.5">
          {resolvedLines.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-xs font-medium text-slate-500">
                Tap any product card or scan a barcode to start billing
              </p>
            </div>
          ) : (
            resolvedLines.map(({ item, qty, customRate, billingUnitMode, computed }, rowIdx) => {
              const visual = getCategoryVisual(item.category, item.name);
              const Icon = visual.Icon;
              const thumbSrc = getProductImage(item);
              const thumbBroken = Boolean(failedImageIds[item.id]);
              const unitInfo = resolveUnitOption(item, billingUnitMode);
              const hasMultiUnit = unitInfo.hasMultiUnit;
              const convFactor = unitInfo.convFactor;
              const availStock = round2(item.stockQty * convFactor);
              const isOutOrShort = availStock <= 0 || qty > availStock;
              const isLowStock = !isOutOrShort && item.stockQty <= item.lowStockThreshold;
              const isActiveRow = rowIdx === getTargetCartIdx() && resolvedLines.length > 1;
              return (
                <div
                  key={item.id}
                  onClick={() => setActiveCartIdx(rowIdx)}
                  className={`py-2 space-y-1.5 transition-colors ${
                    isActiveRow ? 'bg-slate-50/80 -mx-3.5 px-3.5' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <div
                        className={`w-8 h-8 rounded-lg border overflow-hidden flex items-center justify-center shrink-0 ${
                          thumbBroken ? visual.bg : 'bg-white border-slate-200'
                        }`}
                      >
                        {thumbBroken ? (
                          <Icon className={`w-4 h-4 ${visual.text}`} />
                        ) : (
                          <img
                            src={thumbSrc}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedImageIds((prev) => ({ ...prev, [item.id]: true }))
                            }
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 truncate">{item.name}</p>
                        <p className="text-[10px] font-mono-num text-slate-400">
                          MRP ₹{item.mrp}
                          {' · '}
                          <span
                            className={`font-semibold ${
                              isOutOrShort
                                ? 'text-rose-600'
                                : isLowStock
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            Stk: {availStock} {computed.unit}
                          </span>
                          {billingMode === 'gst' ? ` · GST ${item.gstRate}%` : ''}
                          {unitInfo.hasSecondary && item.secondaryUnit
                            ? ` · 1 ${item.unit} = ${item.conversionRate} ${item.secondaryUnit}`
                            : ''}
                          {unitInfo.hasTertiary && item.tertiaryUnit
                            ? ` · 1 ${item.unit} = ${item.tertiaryConversionRate} ${item.tertiaryUnit}`
                            : ''}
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
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <label
                        className="flex items-center gap-1 text-[11px] text-slate-600"
                        title={
                          totalEditTarget === 'rate'
                            ? 'Edit total price to auto-adjust product rate'
                            : 'Edit total price to auto-adjust quantity'
                        }
                      >
                        <span className="text-[10px] font-medium text-slate-400">Total ₹</span>
                        <input
                          ref={(el) => {
                            totalInputRefs.current[rowIdx] = el;
                          }}
                          type="text"
                          inputMode="decimal"
                          value={totalDrafts[item.id] ?? computed.lineTotal.toFixed(2)}
                          onFocus={(e) => {
                            setActiveCartIdx(rowIdx);
                            setTotalDrafts((prev) => ({
                              ...prev,
                              [item.id]: computed.lineTotal.toFixed(2),
                            }));
                            e.currentTarget.select();
                          }}
                          onKeyDown={(e) => handleCartInputKeyDown(e, rowIdx, 'total')}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (!/^\d*\.?\d{0,2}$/.test(raw)) return;
                            setTotalDrafts((prev) => ({ ...prev, [item.id]: raw }));
                            if (raw === '' || raw === '.') return;
                            const parsed = Number(raw);
                            if (
                              Number.isFinite(parsed) &&
                              (totalEditTarget === 'rate' ? parsed >= 0 : parsed > 0)
                            ) {
                              updateFromLineTotal(item.id, qty, computed.rate, parsed);
                            }
                          }}
                          onBlur={() => {
                            clearDraftForKey(setTotalDrafts, item.id);
                          }}
                          aria-label={`Edit total price for ${item.name}`}
                          title="Shortcut: F6 or Alt+T"
                          className="w-20 h-8 px-2 py-1 leading-tight text-right text-xs font-mono-num font-bold text-[#0B2545] bg-slate-50 border border-slate-200 rounded focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B2545]"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => updateQty(item.id, 0, true)}
                        aria-label={`Remove ${item.name}`}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Editable Price (Rate), Unit Switcher & Decimal Quantity Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {/* Editable Price */}
                      <label className="flex items-center gap-1 text-[11px] text-slate-600">
                        <span className="font-semibold text-slate-500">₹</span>
                        <input
                          ref={(el) => {
                            rateInputRefs.current[rowIdx] = el;
                          }}
                          type="text"
                          inputMode="decimal"
                          value={
                            rateDrafts[item.id] ??
                            String(customRate !== undefined ? customRate : computed.rate)
                          }
                          onFocus={(e) => {
                            setActiveCartIdx(rowIdx);
                            setRateDrafts((prev) => ({
                              ...prev,
                              [item.id]: String(
                                customRate !== undefined ? customRate : computed.rate,
                              ),
                            }));
                            e.currentTarget.select();
                          }}
                          onKeyDown={(e) => handleCartInputKeyDown(e, rowIdx, 'rate')}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (!/^\d*\.?\d{0,2}$/.test(raw)) return;
                            setRateDrafts((prev) => ({ ...prev, [item.id]: raw }));
                            if (raw === '' || raw === '.') return;
                            const parsed = Number(raw);
                            if (Number.isFinite(parsed) && parsed >= 0) {
                              updateRate(item.id, parsed);
                            }
                          }}
                          onBlur={() => {
                            setRateDrafts((prev) => {
                              const next = { ...prev };
                              delete next[item.id];
                              return next;
                            });
                          }}
                          aria-label={`Edit price for ${item.name}`}
                          title="Shortcut: F4 or Alt+R"
                          className={`w-16 h-8 px-2 py-1 leading-tight text-xs font-mono-num font-semibold rounded border focus:outline-none focus:ring-2 focus:ring-[#0B2545] ${
                            customRate !== undefined
                              ? 'border-orange-300 bg-orange-50 text-orange-900'
                              : 'border-slate-200 bg-white text-slate-900'
                          }`}
                        />
                        <span className="text-[10px] font-mono-num text-slate-500">
                          /{computed.unit}
                        </span>
                        {selectedPartyId !== 'pty_walkin' &&
                          !item.id.startsWith('adhoc_') &&
                          customRate !== undefined &&
                          (() => {
                            const primaryEquiv = round2(customRate * unitInfo.convFactor);
                            const savedVal = selectedParty?.customPrices?.[item.id];
                            const isSavedMatch =
                              savedVal !== undefined && Math.abs(savedVal - primaryEquiv) < 0.01;
                            return (
                              <button
                                type="button"
                                onClick={() =>
                                  handleSaveSinglePartyRate(item, customRate, billingUnitMode)
                                }
                                title={
                                  isSavedMatch
                                    ? `Saved party rate: ₹${primaryEquiv}/${item.unit}`
                                    : `Save ₹${primaryEquiv}/${item.unit} as rate for ${selectedParty?.name || 'Party'}`
                                }
                                aria-label={`Save party rate for ${item.name}`}
                                className={`w-6 h-6 shrink-0 rounded border flex items-center justify-center transition-colors ${
                                  isSavedMatch
                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                                    : 'bg-orange-50 border-orange-200 text-orange-700 hover:bg-orange-100'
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
                      </label>

                      {hasMultiUnit ? (
                        <div className="flex items-center gap-1">
                          <div className="flex items-center p-0.5 bg-slate-100 rounded border border-slate-200">
                            <button
                              type="button"
                              onClick={() => toggleCartUnitMode(item.id, 'primary')}
                              className={`px-1.5 py-0.5 text-[10px] font-mono-num font-semibold rounded whitespace-nowrap transition-colors ${
                                unitInfo.mode === 'primary'
                                  ? 'bg-[#0B2545] text-white'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {item.unit}
                            </button>
                            {unitInfo.hasSecondary && item.secondaryUnit && (
                              <button
                                type="button"
                                onClick={() => toggleCartUnitMode(item.id, 'secondary')}
                                title={`Switch to ${item.secondaryUnit} (1 ${item.unit} = ${item.conversionRate} ${item.secondaryUnit})`}
                                className={`px-1.5 py-0.5 text-[10px] font-mono-num font-semibold rounded whitespace-nowrap transition-colors ${
                                  unitInfo.mode === 'secondary'
                                    ? 'bg-[#EA580C] text-white'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {item.secondaryUnit}
                              </button>
                            )}
                            {unitInfo.hasTertiary && item.tertiaryUnit && (
                              <button
                                type="button"
                                onClick={() => toggleCartUnitMode(item.id, 'tertiary')}
                                title={`Switch to ${item.tertiaryUnit} (1 ${item.unit} = ${item.tertiaryConversionRate} ${item.tertiaryUnit})`}
                                className={`px-1.5 py-0.5 text-[10px] font-mono-num font-semibold rounded whitespace-nowrap transition-colors ${
                                  unitInfo.mode === 'tertiary'
                                    ? 'bg-emerald-700 text-white'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {item.tertiaryUnit}
                              </button>
                            )}
                          </div>
                          {!unitInfo.hasTertiary && (
                            <button
                              type="button"
                              onClick={() => openUnitModal(item)}
                              title="Add tertiary billing unit"
                              className="text-[10px] font-semibold text-[#0B2545] hover:underline whitespace-nowrap"
                            >
                              + 3rd
                            </button>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openUnitModal(item)}
                          title="Set secondary / tertiary billing units"
                          className="text-[10px] font-semibold text-[#0B2545] hover:underline whitespace-nowrap"
                        >
                          + 2nd/3rd unit
                        </button>
                      )}
                    </div>

                    {/* Quick 0.25 / 0.5 Tap + Editable Decimal Quantity Stepper */}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateQty(item.id, 0.25, true)}
                        aria-label={`Set ${item.name} quantity to 0.25`}
                        className={`px-1.5 h-8 rounded border text-[10px] font-mono-num font-semibold whitespace-nowrap transition-colors ${
                          qty === 0.25
                            ? 'border-[#0B2545] bg-[#0B2545] text-white'
                            : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                        }`}
                      >
                        0.25
                      </button>
                      <button
                        type="button"
                        onClick={() => updateQty(item.id, 0.5, true)}
                        aria-label={`Set ${item.name} quantity to 0.5`}
                        className={`px-1.5 h-8 rounded border text-[10px] font-mono-num font-semibold whitespace-nowrap transition-colors ${
                          qty === 0.5
                            ? 'border-[#0B2545] bg-[#0B2545] text-white'
                            : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                        }`}
                      >
                        0.5
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateQty(
                            item.id,
                            qty > 1 ? Number((qty - 1).toFixed(3)) : Number((qty - 0.25).toFixed(3)),
                            true,
                          )
                        }
                        aria-label={`Decrease ${item.name} quantity`}
                        className="w-8 h-8 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        ref={(el) => {
                          qtyInputRefs.current[rowIdx] = el;
                        }}
                        type="text"
                        inputMode="decimal"
                        value={qtyDrafts[item.id] ?? String(qty)}
                        onFocus={(e) => {
                          setActiveCartIdx(rowIdx);
                          setQtyDrafts((prev) => ({ ...prev, [item.id]: String(qty) }));
                          e.currentTarget.select();
                        }}
                        onKeyDown={(e) => handleCartInputKeyDown(e, rowIdx, 'qty')}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (!/^\d*\.?\d{0,3}$/.test(raw)) return;
                          setQtyDrafts((prev) => ({ ...prev, [item.id]: raw }));
                          if (raw === '' || raw === '.') return;
                          const parsed = Number(raw);
                          if (Number.isFinite(parsed) && parsed > 0) {
                            updateQty(item.id, parsed, false);
                          }
                        }}
                        onBlur={() => {
                          setQtyDrafts((prev) => {
                            const next = { ...prev };
                            delete next[item.id];
                            return next;
                          });
                        }}
                        aria-label={`Edit quantity for ${item.name}`}
                        title="Shortcut: F3 or Alt+Q (Alt +/- to adjust)"
                        className="w-14 h-8 px-1.5 py-1 leading-tight text-center text-xs font-mono-num font-bold text-slate-900 bg-white border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-[#0B2545]"
                      />
                      <button
                        type="button"
                        onClick={() => updateQty(item.id, Number((qty + 1).toFixed(3)), true)}
                        aria-label={`Increase ${item.name} quantity`}
                        className="w-8 h-8 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Summary & 2x3 Color Payment Mode Grid */}
        <div className="p-3 border-t border-slate-200 bg-slate-50/70 rounded-b-xl space-y-2 shrink-0">
          {notice && (
            <div className="bg-amber-50 border border-amber-200 text-amber-900 text-[11px] rounded-lg px-2.5 py-1.5">
              {notice}
            </div>
          )}

          <div className="space-y-1 text-xs">
            <div className="flex items-center justify-between gap-2 text-slate-600 text-[11px]">
              <span>
                Subtotal ({resolvedLines.length}):{' '}
                <strong className="font-mono-num text-slate-900">
                  {formatINR(billSummary.subtotal)}
                </strong>
              </span>
              {billingMode === 'gst' ? (
                <span>
                  Tax:{' '}
                  <strong className="font-mono-num text-slate-900">
                    {formatINR(billSummary.taxTotal)}
                  </strong>
                </span>
              ) : (
                <span className="font-semibold text-slate-600">Without GST</span>
              )}
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>Bill Discount %</span>
              <input
                type="text"
                inputMode="decimal"
                value={String(billDiscountPct)}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (!/^\d*\.?\d{0,2}$/.test(raw)) return;
                  setBillDiscountPct(Math.min(50, Math.max(0, Number(raw) || 0)));
                }}
                aria-label="Bill discount percent"
                className="w-16 h-8 px-2 py-1 leading-tight text-right font-mono-num bg-white border border-slate-200 rounded text-xs focus:outline-none focus:ring-2 focus:ring-[#0B2545]"
              />
            </div>
            {canSeePurchasePrice && showPurchasePrice && resolvedLines.length > 0 && (
              <div className="px-2.5 py-1.5 rounded-lg border bg-sky-50 border-sky-200 text-sky-900 flex items-center justify-between text-[11px] font-mono-num">
                <span className="font-semibold">Total Purchase Cost</span>
                <span className="font-bold">{formatINR(billSummary.totalCostOfGoods, 0)}</span>
              </div>
            )}
            {canSeeProfit && showProfit && resolvedLines.length > 0 && (() => {
              const marginPct =
                billSummary.grandTotal > 0
                  ? round2((billSummary.totalProfit / billSummary.grandTotal) * 100)
                  : 0;
              return (
                <div
                  className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between text-[11px] font-mono-num ${
                    billSummary.totalProfit < 0
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <TrendingUp className="w-3.5 h-3.5" />
                    Profit
                  </span>
                  <span className="font-bold">
                    {billSummary.totalProfit >= 0 ? '+' : ''}
                    {formatINR(billSummary.totalProfit)} ({marginPct}%)
                  </span>
                </div>
              );
            })()}
            {selectedPartyId !== 'pty_walkin' && customRateEntriesForParty.length > 0 && (
              <label className="flex items-center gap-2 px-2 py-1 rounded-lg bg-blue-50 border border-blue-200 text-[11px] font-semibold text-blue-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={savePartyRatesOnBill}
                  onChange={(e) => setSavePartyRatesOnBill(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-blue-300 accent-blue-700"
                />
                <span className="truncate">
                  Save party rate ({customRateEntriesForParty.length}) for{' '}
                  {selectedParty?.name || 'Party'}
                </span>
              </label>
            )}
            <div className="pt-1.5 border-t border-slate-200 flex items-baseline justify-between">
              <span className="text-sm font-bold text-slate-900">Total Payable</span>
              <span className="text-xl font-bold font-mono-num text-[#0B2545]">
                {formatINR(billSummary.grandTotal)}
              </span>
            </div>
          </div>

          {/* Cash & Credit Quick Payment Buttons */}
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <button
              type="button"
              disabled={resolvedLines.length === 0}
              onClick={() => handleQuickPay('cash')}
              title="Cash Checkout (Alt+C)"
              aria-keyshortcuts="Alt+C"
              className="h-10 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
            >
              <Banknote className="w-4 h-4" />
              <span>Cash</span>
              <kbd className="px-1 py-0.5 text-[9px] font-mono-num font-medium leading-none rounded bg-emerald-900/10 text-emerald-900">
                Alt+C
              </kbd>
            </button>
            <button
              type="button"
              disabled={resolvedLines.length === 0}
              onClick={() => {
                setSettleInitialMode('udhar');
                setSettleOpen(true);
              }}
              title="Credit Settlement (Alt+K)"
              aria-keyshortcuts="Alt+K"
              className="h-10 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
            >
              <BookOpen className="w-4 h-4" />
              <span>Credit</span>
              <kbd className="px-1 py-0.5 text-[9px] font-mono-num font-medium leading-none rounded bg-indigo-900/10 text-indigo-900">
                Alt+K
              </kbd>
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
          onSelectParty={(id) => {
            setSelectedPartyId(id);
            const found = customers.find((c) => c.id === id);
            if (found?.segment === 'wholesale') changePricingTier('wholesale');
            else if (found?.segment === 'retail') changePricingTier('retail');
          }}
          onChangeWalkInParty={(name, phone) => {
            setWalkInPartyName(name);
            setWalkInPartyPhone(phone || '');
          }}
          onSaveNewParty={(partyData) => saveParty(partyData)}
          onUpdateParty={(partyData, existingId) => saveParty(partyData, existingId)}
          shop={shop}
          nextBillNumber={nextBillNo}
          initialMode={settleInitialMode}
          onConfirmSettle={finalizePayment}
        />
      )}

      <ThermalReceiptModal
        invoice={receiptInvoice}
        shop={shop}
        onClose={() => {
          setReceiptInvoice(null);
          setTimeout(() => searchInputRef.current?.focus(), 0);
        }}
      />

      {/* Add / Change Product Image Modal */}
      {imageModalItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <h3 className="text-sm font-bold text-[#0B2545]">Add / Update Product Image</h3>
              <button
                type="button"
                onClick={() => setImageModalItemId(null)}
                aria-label="Close image modal"
                className="p-1 text-slate-500 hover:text-slate-900 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Select Product
                </label>
                <select
                  value={imageModalItem.id}
                  onChange={(e) => {
                    const next = items.find((i) => i.id === e.target.value);
                    if (next) openImageModal(next);
                  }}
                  className="w-full px-3 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg"
                >
                  {items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name} ({it.category})
                    </option>
                  ))}
                </select>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                }}
                onDrop={async (e) => {
                  e.preventDefault();
                  const file = Array.from(e.dataTransfer.files || []).find((f) =>
                    f.type.startsWith('image/'),
                  );
                  if (!file) return;
                  setImageError('');
                  try {
                    const compressed = await compressProductImageFile(file);
                    setImageDraftUrl(compressed);
                    setImagePasteHint('Image added!');
                  } catch {
                    setImageError('Could not load dropped image file.');
                  }
                }}
                className="flex items-center gap-3.5 p-3 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50"
              >
                <img
                  src={getProductImage({
                    category: imageModalItem.category,
                    name: imageModalItem.name,
                    imageUrl: imageDraftUrl.trim() || undefined,
                  })}
                  alt={imageModalItem.name}
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                />
                <div className="flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        setImageError('');
                        setImagePasteHint('');
                        const res = await readImageFromNavigatorClipboard();
                        if (res.imageUrl) {
                          setImageDraftUrl(res.imageUrl);
                          setImagePasteHint('Image pasted from clipboard!');
                        } else if (res.hint) {
                          setImagePasteHint(res.hint);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" />
                      Paste Image
                    </button>
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0B2545] hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" />
                      Upload Photo
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          setImageError('');
                          setImagePasteHint('');
                          try {
                            const compressed = await compressProductImageFile(file);
                            setImageDraftUrl(compressed);
                          } catch {
                            setImageError('Could not load selected image file.');
                          }
                        }}
                      />
                    </label>
                  </div>
                  {imageDraftUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setImageDraftUrl('');
                        setImagePasteHint('');
                      }}
                      className="block text-[11px] font-semibold text-rose-600 hover:underline"
                    >
                      Reset to Default Category Photo
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Paste Copied Image (Ctrl+V) or Image URL
                </label>
                <input
                  type="text"
                  value={imageDraftUrl.startsWith('data:') ? '' : imageDraftUrl}
                  onChange={(e) => {
                    setImageDraftUrl(e.target.value);
                    setImagePasteHint('');
                  }}
                  placeholder={
                    imageDraftUrl.startsWith('data:')
                      ? 'Pasted/uploaded photo ready to save (Ctrl+V to replace)'
                      : 'Press Ctrl+V to paste image, or paste https://... URL'
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>

              {imagePasteHint && (
                <p className="text-xs text-emerald-700 font-semibold">{imagePasteHint}</p>
              )}

              {imageError && (
                <p className="text-xs text-rose-600 font-medium">{imageError}</p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setImageModalItemId(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const { id, ...rest } = imageModalItem;
                    saveItem(
                      { ...rest, imageUrl: imageDraftUrl.trim() || undefined },
                      id,
                    );
                    setFailedImageIds((prev) => {
                      if (!(id in prev)) return prev;
                      const next = { ...prev };
                      delete next[id];
                      return next;
                    });
                    setImageModalItemId(null);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#EA580C] hover:bg-orange-700 rounded-lg"
                >
                  Save Image
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Add / Configure Secondary & Tertiary Units Modal */}
      {unitModalItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <h3 className="text-sm font-bold text-[#0B2545]">Configure Billing Units</h3>
              <button
                type="button"
                onClick={() => setUnitModalItemId(null)}
                aria-label="Close billing units modal"
                className="p-1 text-slate-500 hover:text-slate-900 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div>
                <p className="text-xs font-bold text-slate-900">{unitModalItem.name}</p>
                <p className="text-[11px] font-mono-num text-slate-500">
                  Primary Unit: {unitModalItem.unit} · {formatINR(unitModalItem.retailPrice)}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Secondary Unit
                  </label>
                  <select
                    value={unitDraftSecondary}
                    onChange={(e) => {
                      const next = e.target.value as UnitType;
                      setUnitDraftSecondary(next);
                      if (unitDraftTertiary === next) {
                        setUnitDraftTertiary('');
                        setUnitDraftTertiaryPerSec('');
                      }
                    }}
                    className="w-full px-2.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg"
                  >
                    {allUnits
                      .filter((u) => u !== unitModalItem.unit)
                      .map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    1 {unitModalItem.unit} = ? {unitDraftSecondary}
                  </label>
                  <input
                    type="number"
                    min="2"
                    step="any"
                    value={unitDraftConversion}
                    onChange={(e) => {
                      setUnitDraftConversion(e.target.value);
                      setUnitDraftError('');
                    }}
                    className="w-full px-2.5 py-2 text-xs font-mono-num font-bold text-slate-900 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { unit: 'GM' as UnitType, conv: 1000, label: '1000 GM' },
                  { unit: 'ML' as UnitType, conv: 1000, label: '1000 ML' },
                  { unit: 'KG' as UnitType, conv: 5, label: '5 KG' },
                  { unit: 'PCS' as UnitType, conv: 12, label: '12 PCS' },
                  { unit: 'PCS' as UnitType, conv: 10, label: '10 PCS' },
                ]
                  .filter((p) => p.unit !== unitModalItem.unit)
                  .map((p) => (
                    <button
                      key={`${p.unit}-${p.conv}`}
                      type="button"
                      onClick={() => {
                        setUnitDraftSecondary(p.unit);
                        setUnitDraftConversion(String(p.conv));
                        if (unitDraftTertiary === p.unit) {
                          setUnitDraftTertiary('');
                          setUnitDraftTertiaryPerSec('');
                        }
                        setUnitDraftError('');
                      }}
                      className="px-2 py-1 text-[10px] font-mono-num font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded border border-slate-200"
                    >
                      {p.label}
                    </button>
                  ))}
              </div>

              {/* Optional Tertiary Unit */}
              <div className="pt-2.5 border-t border-slate-200 grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Tertiary Unit (Opt.)
                  </label>
                  <select
                    value={unitDraftTertiary}
                    onChange={(e) => {
                      setUnitDraftTertiary(e.target.value as UnitType | '');
                      setUnitDraftError('');
                    }}
                    className="w-full px-2.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="">None</option>
                    {allUnits
                      .filter((u) => u !== unitModalItem.unit && u !== unitDraftSecondary)
                      .map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    1 {unitDraftSecondary} = ? {unitDraftTertiary || 'Unit'}
                  </label>
                  <input
                    type="number"
                    min="2"
                    step="any"
                    disabled={!unitDraftTertiary}
                    value={unitDraftTertiaryPerSec}
                    onChange={(e) => {
                      setUnitDraftTertiaryPerSec(e.target.value);
                      setUnitDraftError('');
                    }}
                    placeholder="e.g. 10"
                    className="w-full px-2.5 py-2 text-xs font-mono-num font-bold text-slate-900 border border-slate-200 rounded-lg disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>
              </div>

              {/* Inline Add Custom Unit */}
              <div className="pt-2.5 border-t border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-600">Add Custom Unit</label>
                  <select
                    value={unitDraftCustomTarget}
                    onChange={(e) =>
                      setUnitDraftCustomTarget(e.target.value as 'secondary' | 'tertiary')
                    }
                    className="h-6 px-1.5 text-[10px] font-semibold border border-slate-200 rounded bg-slate-50 text-slate-700"
                  >
                    <option value="secondary">as Secondary</option>
                    <option value="tertiary">as Tertiary</option>
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={unitDraftNewCustom}
                    onChange={(e) => setUnitDraftNewCustom(e.target.value.toUpperCase())}
                    placeholder="e.g. TIN, JAR, BORA"
                    maxLength={12}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const clean = normalizeCustomUnit(unitDraftNewCustom);
                        if (!clean) return;
                        if (!allUnits.includes(clean)) {
                          updateShopSettings({
                            customUnits: [
                              ...customUnits.filter((u) => !DEFAULT_UNITS.includes(u)),
                              clean,
                            ],
                          });
                        }
                        if (clean === unitModalItem.unit) {
                          setUnitDraftError('Custom unit must differ from primary unit.');
                          return;
                        }
                        if (unitDraftCustomTarget === 'secondary') {
                          setUnitDraftSecondary(clean);
                          if (unitDraftTertiary === clean) {
                            setUnitDraftTertiary('');
                            setUnitDraftTertiaryPerSec('');
                          }
                        } else if (clean !== unitDraftSecondary) {
                          setUnitDraftTertiary(clean);
                        }
                        setUnitDraftNewCustom('');
                        setUnitDraftError('');
                      }
                    }}
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono-num uppercase border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B2545]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = normalizeCustomUnit(unitDraftNewCustom);
                      if (!clean) return;
                      if (!allUnits.includes(clean)) {
                        updateShopSettings({
                          customUnits: [
                            ...customUnits.filter((u) => !DEFAULT_UNITS.includes(u)),
                            clean,
                          ],
                        });
                      }
                      if (clean === unitModalItem.unit) {
                        setUnitDraftError('Custom unit must differ from primary unit.');
                        return;
                      }
                      if (unitDraftCustomTarget === 'secondary') {
                        setUnitDraftSecondary(clean);
                        if (unitDraftTertiary === clean) {
                          setUnitDraftTertiary('');
                          setUnitDraftTertiaryPerSec('');
                        }
                      } else if (clean !== unitDraftSecondary) {
                        setUnitDraftTertiary(clean);
                      }
                      setUnitDraftNewCustom('');
                      setUnitDraftError('');
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0B2545] hover:bg-slate-800 rounded-lg inline-flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>
              </div>

              {Number(unitDraftConversion) > 1 && (
                <div className="text-[11px] font-mono-num text-[#0B2545] bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 space-y-0.5">
                  <p>
                    1 {unitModalItem.unit} = {Number(unitDraftConversion)} {unitDraftSecondary} ·{' '}
                    <span className="font-bold">
                      {formatINR(
                        round2(
                          (pricingTier === 'wholesale'
                            ? unitModalItem.wholesalePrice
                            : unitModalItem.retailPrice) / Number(unitDraftConversion),
                        ),
                      )}
                      /{unitDraftSecondary}
                    </span>
                  </p>
                  {unitDraftTertiary && Number(unitDraftTertiaryPerSec) > 1 && (
                    <p className="text-emerald-800">
                      1 {unitModalItem.unit} ={' '}
                      {round2(Number(unitDraftConversion) * Number(unitDraftTertiaryPerSec))}{' '}
                      {unitDraftTertiary} ·{' '}
                      <span className="font-bold">
                        {formatINR(
                          round2(
                            (pricingTier === 'wholesale'
                              ? unitModalItem.wholesalePrice
                              : unitModalItem.retailPrice) /
                              (Number(unitDraftConversion) * Number(unitDraftTertiaryPerSec)),
                          ),
                        )}
                        /{unitDraftTertiary}
                      </span>
                    </p>
                  )}
                </div>
              )}

              {unitDraftError && (
                <p className="text-xs text-rose-600 font-medium">{unitDraftError}</p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setUnitModalItemId(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const conv = Number(unitDraftConversion) || 0;
                    if (unitDraftSecondary === unitModalItem.unit) {
                      setUnitDraftError('Secondary unit must differ from primary unit.');
                      return;
                    }
                    if (conv <= 1) {
                      setUnitDraftError('Secondary conversion factor must be greater than 1.');
                      return;
                    }
                    const tertPerSec = Number(unitDraftTertiaryPerSec) || 0;
                    const hasTert = Boolean(unitDraftTertiary);
                    if (hasTert && tertPerSec <= 1) {
                      setUnitDraftError('Tertiary conversion factor must be greater than 1.');
                      return;
                    }
                    const totalTert = hasTert ? round2(conv * tertPerSec) : undefined;
                    const targetMode: BillingUnitMode = hasTert ? 'tertiary' : 'secondary';
                    const { id, ...rest } = unitModalItem;
                    saveItem(
                      {
                        ...rest,
                        secondaryUnit: unitDraftSecondary,
                        conversionRate: conv,
                        tertiaryUnit: hasTert ? (unitDraftTertiary as UnitType) : undefined,
                        tertiaryConversionRate: totalTert,
                      },
                      id,
                    );
                    setCardUnitModes((prev) => ({ ...prev, [id]: targetMode }));
                    toggleCartUnitMode(id, targetMode);
                    setUnitModalItemId(null);
                  }}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-[#EA580C] hover:bg-orange-700 rounded-lg"
                >
                  Save &amp; Use {unitDraftTertiary && Number(unitDraftTertiaryPerSec) > 1 ? unitDraftTertiary : unitDraftSecondary}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
