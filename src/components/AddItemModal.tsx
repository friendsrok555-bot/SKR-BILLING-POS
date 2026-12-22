import React, { useEffect, useMemo, useState } from 'react';
import { ClipboardPaste, Plus, Search, Settings, Upload, X } from 'lucide-react';
import { InventoryItem, UnitType } from '../types/pos';
import { usePosStore } from '../contexts/PosStoreContext';
import {
  DEFAULT_UNITS,
  formatINR,
  getAllUnits,
  getGstSuggestionByHsn,
  normalizeCustomUnit,
  round2,
  todayISO,
} from '../utils/posMath';
import {
  compressProductImageFile,
  extractImageFromClipboardData,
  extractImageUrlFromTextOrHtml,
  getProductImage,
  readImageFromNavigatorClipboard,
} from '../utils/productImages';

const GST_SLABS = [0, 5, 12, 18, 28];

export interface AddItemModalProps {
  open: boolean;
  editingItem?: InventoryItem | null;
  canSeeCost?: boolean;
  initialName?: string;
  initialTab?: 'pricing' | 'stock' | 'image';
  onClose: () => void;
  onSaveItem: (item: Omit<InventoryItem, 'id'>, editId?: string) => string;
  onSaved?: (savedId: string, itemName: string) => void;
}

export function AddItemModal({
  open,
  editingItem = null,
  canSeeCost = true,
  initialName = '',
  initialTab,
  onClose,
  onSaveItem,
  onSaved,
}: AddItemModalProps) {
  const { dbState, updateShopSettings } = usePosStore();
  const customUnits = dbState.shop.customUnits || [];
  const allUnits = useMemo(
    () =>
      getAllUnits([
        ...customUnits,
        ...(editingItem
          ? [editingItem.unit, editingItem.secondaryUnit || '', editingItem.tertiaryUnit || '']
          : []),
      ]),
    [customUnits, editingItem],
  );

  const [activeTab, setActiveTab] = useState<'pricing' | 'stock' | 'image'>('stock');
  const [itemType, setItemType] = useState<'product' | 'service'>('product');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [unitPickerOpen, setUnitPickerOpen] = useState(false);
  const [newCustomUnit, setNewCustomUnit] = useState('');
  const [customUnitTarget, setCustomUnitTarget] = useState<'primary' | 'secondary' | 'tertiary'>('primary');
  const [formError, setFormError] = useState('');
  const [imagePasteNotice, setImagePasteNotice] = useState('');

  // Top Fields
  const [name, setName] = useState('');
  const [hsnCode, setHsnCode] = useState('');
  const [barcode, setBarcode] = useState('');
  const [unit, setUnit] = useState<UnitType>('PCS');
  const [secondaryUnit, setSecondaryUnit] = useState<UnitType | ''>('');
  const [conversionRate, setConversionRate] = useState('');
  const [tertiaryUnit, setTertiaryUnit] = useState<UnitType | ''>('');
  const [tertiaryPerSecondary, setTertiaryPerSecondary] = useState('');

  // Pricing Tab
  const [retailPrice, setRetailPrice] = useState('');
  const [wholesalePrice, setWholesalePrice] = useState('');
  const [mrp, setMrp] = useState('');
  const [gstRate, setGstRate] = useState<number>(5);
  const [category, setCategory] = useState('Staples');
  const [aliases, setAliases] = useState('');
  const [unitPriceDraft, setUnitPriceDraft] = useState<{
    role: string;
    field: 'sale' | 'wholesale' | 'mrp' | 'cost';
    value: string;
  } | null>(null);

  // Stock Tab (exact fields shown in reference screenshot)
  const [stockQty, setStockQty] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [asOfDate, setAsOfDate] = useState(todayISO());
  const [lowStockThreshold, setLowStockThreshold] = useState('5');
  const [location, setLocation] = useState('');

  // Advanced Batch/Serial & Image Tab
  const [sku, setSku] = useState('');
  const [batchNo, setBatchNo] = useState('B-01');
  const [expiryDate, setExpiryDate] = useState('2027-06-30');
  const [serialInputText, setSerialInputText] = useState('');
  const [imageUrl, setImageUrl] = useState('');

  useEffect(() => {
    if (!open) return;
    setFormError('');
    setImagePasteNotice('');
    setUnitPickerOpen(false);
    setNewCustomUnit('');
    setUnitPriceDraft(null);
    if (editingItem) {
      setItemType(editingItem.itemType || 'product');
      setName(editingItem.name);
      setHsnCode(editingItem.hsnCode || '');
      setBarcode(editingItem.barcode || '');
      setSku(editingItem.sku || '');
      setUnit(editingItem.unit);
      setSecondaryUnit(editingItem.secondaryUnit || '');
      setConversionRate(editingItem.conversionRate ? String(editingItem.conversionRate) : '');
      setTertiaryUnit(editingItem.tertiaryUnit || '');
      if (editingItem.tertiaryUnit && editingItem.tertiaryConversionRate) {
        const secConv =
          editingItem.secondaryUnit && (editingItem.conversionRate ?? 0) > 1
            ? Number(editingItem.conversionRate)
            : 1;
        setTertiaryPerSecondary(
          String(round2(editingItem.tertiaryConversionRate / secConv)),
        );
      } else {
        setTertiaryPerSecondary('');
      }
      setRetailPrice(String(editingItem.retailPrice));
      setWholesalePrice(String(editingItem.wholesalePrice));
      setMrp(String(editingItem.mrp));
      setGstRate(editingItem.gstRate);
      setCategory(editingItem.category || 'Staples');
      setAliases(editingItem.aliases || '');
      setStockQty(String(editingItem.stockQty));
      setUnitCost(String(editingItem.unitCost));
      setAsOfDate(editingItem.mfgDate || todayISO());
      setLowStockThreshold(String(editingItem.lowStockThreshold));
      setLocation(editingItem.location || '');
      setBatchNo(editingItem.batchNo || 'B-01');
      setExpiryDate(editingItem.expiryDate || '2027-06-30');
      setSerialInputText((editingItem.serialNumbers || []).join(', '));
      setImageUrl(editingItem.imageUrl || '');
      setActiveTab(initialTab || 'pricing');
    } else {
      setItemType('product');
      setName(initialName);
      setHsnCode('');
      setBarcode('');
      setSku(`SKU-${Math.floor(1000 + Math.random() * 9000)}`);
      setUnit('PCS');
      setSecondaryUnit('');
      setConversionRate('');
      setTertiaryUnit('');
      setTertiaryPerSecondary('');
      setRetailPrice('');
      setWholesalePrice('');
      setMrp('');
      setGstRate(5);
      setCategory('Staples');
      setAliases('');
      setStockQty('0');
      setUnitCost('');
      setAsOfDate(todayISO());
      setLowStockThreshold('5');
      setLocation('');
      setBatchNo('B-01');
      setExpiryDate('2027-06-30');
      setSerialInputText('');
      setImageUrl('');
      setActiveTab(initialTab || 'stock');
    }
  }, [open, editingItem, initialName, initialTab]);

  // Direct Ctrl+V / Cmd+V image paste anywhere inside the modal
  useEffect(() => {
    if (!open) return;
    const handleWindowPaste = async (e: ClipboardEvent) => {
      const blob = extractImageFromClipboardData(e.clipboardData);
      if (blob) {
        e.preventDefault();
        setFormError('');
        try {
          const compressed = await compressProductImageFile(blob);
          setImageUrl(compressed);
          setActiveTab('image');
          setImagePasteNotice('Image pasted from clipboard!');
        } catch {
          setFormError('Could not read pasted image from clipboard.');
        }
        return;
      }
      if (activeTab === 'image' && e.clipboardData) {
        const htmlOrText =
          e.clipboardData.getData('text/html') || e.clipboardData.getData('text/plain');
        const extractedUrl = extractImageUrlFromTextOrHtml(htmlOrText);
        if (extractedUrl) {
          e.preventDefault();
          setImageUrl(extractedUrl);
          setImagePasteNotice('Image URL pasted!');
        }
      }
    };
    window.addEventListener('paste', handleWindowPaste);
    return () => window.removeEventListener('paste', handleWindowPaste);
  }, [open, activeTab]);

  if (!open) return null;

  const secConvNum = Number(conversionRate) || 0;
  const hasSecondaryCfg = Boolean(secondaryUnit) && secondaryUnit !== unit && secConvNum > 1;
  const tertPerSecNum = Number(tertiaryPerSecondary) || 0;
  const totalTertConvNum = hasSecondaryCfg ? round2(secConvNum * tertPerSecNum) : tertPerSecNum;
  const hasTertiaryCfg =
    Boolean(tertiaryUnit) &&
    tertiaryUnit !== unit &&
    (!hasSecondaryCfg || tertiaryUnit !== secondaryUnit) &&
    tertPerSecNum > 1 &&
    totalTertConvNum > 1;

  const retailNum = Number(retailPrice) || 0;
  const wholesaleNum = Number(wholesalePrice) || 0;
  const mrpNum = Number(mrp) || 0;
  const costNum = Number(unitCost) || 0;

  const unitPriceRows: Array<{
    role: string;
    label: UnitType;
    factor: number;
    relation: string;
  }> = [{ role: 'Primary', label: unit, factor: 1, relation: `Base unit` }];
  if (hasSecondaryCfg && secondaryUnit) {
    unitPriceRows.push({
      role: 'Secondary',
      label: secondaryUnit as UnitType,
      factor: secConvNum,
      relation: `1 ${unit} = ${secConvNum} ${secondaryUnit}`,
    });
  }
  if (hasTertiaryCfg && tertiaryUnit) {
    unitPriceRows.push({
      role: 'Tertiary',
      label: tertiaryUnit as UnitType,
      factor: totalTertConvNum,
      relation: `1 ${unit} = ${totalTertConvNum} ${tertiaryUnit}`,
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    if (!name.trim()) {
      setFormError('Item Name is required.');
      return;
    }

    const parsedCost = Number(unitCost) || 0;
    const parsedRetail =
      retailPrice.trim() !== '' ? Number(retailPrice) || 0 : parsedCost > 0 ? round2(parsedCost * 1.15) : 0;
    const parsedWholesale =
      wholesalePrice.trim() !== '' ? Number(wholesalePrice) || 0 : parsedRetail;
    const parsedMrp = mrp.trim() !== '' ? Number(mrp) || 0 : parsedRetail;

    const convVal = Number(conversionRate);
    const hasSecondary = Boolean(secondaryUnit) && secondaryUnit !== unit && convVal > 1;
    const tertInputVal = Number(tertiaryPerSecondary);
    const totalTertConv = hasSecondary ? round2(convVal * tertInputVal) : tertInputVal;
    const hasTertiary =
      Boolean(tertiaryUnit) &&
      tertiaryUnit !== unit &&
      (!hasSecondary || tertiaryUnit !== secondaryUnit) &&
      tertInputVal > 1 &&
      totalTertConv > 1;
    const parsedSerials = serialInputText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const savedId = onSaveItem(
      {
        name: name.trim(),
        aliases: aliases.trim(),
        sku: sku.trim() || `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
        barcode: barcode.trim(),
        hsnCode: hsnCode.trim() || '2106',
        category: category.trim() || (itemType === 'service' ? 'Services' : 'General'),
        unit,
        secondaryUnit: hasSecondary ? (secondaryUnit as UnitType) : undefined,
        conversionRate: hasSecondary ? convVal : undefined,
        tertiaryUnit: hasTertiary ? (tertiaryUnit as UnitType) : undefined,
        tertiaryConversionRate: hasTertiary ? totalTertConv : undefined,
        gstRate: Number(gstRate) || 0,
        mrp: parsedMrp,
        retailPrice: parsedRetail,
        wholesalePrice: parsedWholesale,
        unitCost: parsedCost,
        stockQty: itemType === 'service' ? 0 : Number(stockQty) || 0,
        lowStockThreshold: itemType === 'service' ? 0 : Number(lowStockThreshold) || 0,
        batchNo: batchNo.trim() || 'B-01',
        mfgDate: asOfDate || undefined,
        expiryDate: itemType === 'service' ? '' : expiryDate,
        serialNumbers: parsedSerials.length > 0 ? parsedSerials : undefined,
        godownStock: editingItem?.godownStock,
        imageUrl: imageUrl.trim() || undefined,
        itemType,
        location: location.trim() || undefined,
      },
      editingItem?.id,
    );

    onSaved?.(savedId, name.trim());
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl w-full max-w-3xl shadow-2xl border border-slate-200 flex flex-col max-h-[92vh]">
        {/* Modal Header: Add Item + Product/Service Toggle + Settings & Close */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <h3 className="text-lg font-bold text-slate-900">
              {editingItem ? 'Edit Item' : 'Add Item'}
            </h3>

            {/* Product <-> Service Switch matching screenshot */}
            <div className="flex items-center gap-2.5 text-xs font-semibold select-none">
              <button
                type="button"
                onClick={() => setItemType('product')}
                className={itemType === 'product' ? 'text-[#0078FF]' : 'text-slate-400 hover:text-slate-700'}
              >
                Product
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={itemType === 'service'}
                aria-label="Toggle Product or Service"
                onClick={() => setItemType((t) => (t === 'product' ? 'service' : 'product'))}
                className="relative inline-flex h-5 w-10 items-center rounded-full bg-[#0078FF] transition-colors focus:outline-none"
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                    itemType === 'service' ? 'translate-x-1' : 'translate-x-5'
                  }`}
                />
              </button>
              <button
                type="button"
                onClick={() => setItemType('service')}
                className={itemType === 'service' ? 'text-[#0078FF]' : 'text-slate-400 hover:text-slate-700'}
              >
                Service
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              title="Batch, Expiry & Serial settings"
              className={`p-1.5 rounded-md ${
                showAdvanced
                  ? 'bg-slate-200 text-slate-900'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto flex flex-col">
          <div className="px-6 pt-5 pb-4 space-y-5 flex-1">
            {formError && (
              <div className="px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md">
                {formError}
              </div>
            )}

            {/* Top Floating-Label Inputs matching screenshot */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-center">
              {/* Item Name */}
              <div className="sm:col-span-5 relative">
                <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] font-medium text-slate-500">
                  Item Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. ATTA 1KG"
                  className="w-full h-10 px-3 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md focus:border-[#0078FF] focus:outline-none"
                />
              </div>

              {/* Item HSN */}
              <div className="sm:col-span-4 relative">
                <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] font-medium text-slate-500">
                  Item HSN
                </label>
                <input
                  type="text"
                  value={hsnCode}
                  onChange={(e) => {
                    const val = e.target.value;
                    setHsnCode(val);
                    const suggested = getGstSuggestionByHsn(val);
                    if (suggested !== null) setGstRate(suggested);
                  }}
                  placeholder="Item HSN"
                  className="w-full h-10 pl-3 pr-8 text-xs font-mono-num text-slate-900 bg-white border border-slate-300 rounded-md focus:border-[#0078FF] focus:outline-none"
                />
                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
              </div>

              {/* Select Unit Light-Blue Button */}
              <div className="sm:col-span-3 relative">
                <button
                  type="button"
                  onClick={() => setUnitPickerOpen((v) => !v)}
                  className="w-full h-10 px-2.5 text-xs font-semibold text-[#0078FF] bg-sky-100 hover:bg-sky-200/80 rounded-md transition-colors whitespace-nowrap truncate"
                >
                  {unit
                    ? `Unit: ${[unit, secondaryUnit, tertiaryUnit].filter(Boolean).join(' / ')}`
                    : 'Select Unit'}
                </button>

                {unitPickerOpen && (
                  <div className="absolute right-0 top-full mt-1.5 w-72 bg-white border border-slate-200 rounded-lg shadow-xl p-3 z-30 space-y-2.5 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Primary Unit</label>
                      <select
                        value={unit}
                        onChange={(e) => setUnit(e.target.value as UnitType)}
                        className="w-full h-8 px-2 border border-slate-300 rounded bg-white"
                      >
                        {allUnits.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">
                        Secondary Unit (Optional)
                      </label>
                      <select
                        value={secondaryUnit}
                        onChange={(e) => {
                          const next = e.target.value as UnitType | '';
                          setSecondaryUnit(next);
                          if (next && next === tertiaryUnit) {
                            setTertiaryUnit('');
                            setTertiaryPerSecondary('');
                          }
                        }}
                        className="w-full h-8 px-2 border border-slate-300 rounded bg-white"
                      >
                        <option value="">None</option>
                        {allUnits.filter((u) => u !== unit).map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                    {secondaryUnit && (
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">
                          1 {unit} = ? {secondaryUnit}
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="any"
                          value={conversionRate}
                          onChange={(e) => setConversionRate(e.target.value)}
                          placeholder="e.g. 10"
                          className="w-full h-8 px-2 font-mono-num border border-slate-300 rounded"
                        />
                        {hasSecondaryCfg && retailNum > 0 && (
                          <p className="mt-1 text-[11px] font-mono-num text-emerald-700 font-semibold">
                            Sale: {formatINR(round2(retailNum / secConvNum))}/{secondaryUnit}
                          </p>
                        )}
                      </div>
                    )}
                    <div className="pt-1.5 border-t border-slate-100">
                      <label className="block font-semibold text-slate-600 mb-1">
                        Tertiary Unit (Optional)
                      </label>
                      <select
                        value={tertiaryUnit}
                        onChange={(e) => setTertiaryUnit(e.target.value as UnitType | '')}
                        className="w-full h-8 px-2 border border-slate-300 rounded bg-white"
                      >
                        <option value="">None</option>
                        {allUnits.filter((u) => u !== unit && u !== secondaryUnit).map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                    {tertiaryUnit && (
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">
                          1 {secondaryUnit || unit} = ? {tertiaryUnit}
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="any"
                          value={tertiaryPerSecondary}
                          onChange={(e) => setTertiaryPerSecondary(e.target.value)}
                          placeholder="e.g. 10"
                          className="w-full h-8 px-2 font-mono-num border border-slate-300 rounded"
                        />
                        {hasTertiaryCfg && (
                          <p className="mt-1 text-[11px] font-mono-num text-slate-500">
                            {hasSecondaryCfg
                              ? `1 ${unit} = ${secConvNum} ${secondaryUnit} = ${totalTertConvNum} ${tertiaryUnit}`
                              : `1 ${unit} = ${totalTertConvNum} ${tertiaryUnit}`}
                            {retailNum > 0 && (
                              <span className="block text-emerald-700 font-semibold">
                                Sale: {formatINR(round2(retailNum / totalTertConvNum))}/
                                {tertiaryUnit}
                              </span>
                            )}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Inline Add Custom Unit */}
                    <div className="pt-2 border-t border-slate-100 space-y-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <label className="font-semibold text-slate-700">Add Custom Unit</label>
                        <select
                          value={customUnitTarget}
                          onChange={(e) =>
                            setCustomUnitTarget(
                              e.target.value as 'primary' | 'secondary' | 'tertiary',
                            )
                          }
                          aria-label="Apply custom unit to"
                          className="h-6 px-1 text-[10px] font-semibold border border-slate-200 rounded bg-slate-50 text-slate-700"
                        >
                          <option value="primary">as Primary</option>
                          <option value="secondary">as Secondary</option>
                          <option value="tertiary">as Tertiary</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={newCustomUnit}
                          onChange={(e) => setNewCustomUnit(e.target.value.toUpperCase())}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const clean = normalizeCustomUnit(newCustomUnit);
                              if (!clean) return;
                              if (!allUnits.includes(clean)) {
                                updateShopSettings({
                                  customUnits: [
                                    ...customUnits.filter((u) => !DEFAULT_UNITS.includes(u)),
                                    clean,
                                  ],
                                });
                              }
                              if (customUnitTarget === 'primary') {
                                setUnit(clean);
                                if (secondaryUnit === clean) setSecondaryUnit('');
                                if (tertiaryUnit === clean) setTertiaryUnit('');
                              } else if (customUnitTarget === 'secondary' && clean !== unit) {
                                setSecondaryUnit(clean);
                                if (tertiaryUnit === clean) setTertiaryUnit('');
                              } else if (
                                customUnitTarget === 'tertiary' &&
                                clean !== unit &&
                                clean !== secondaryUnit
                              ) {
                                setTertiaryUnit(clean);
                              }
                              setNewCustomUnit('');
                            }
                          }}
                          placeholder="e.g. TIN, JAR, BORA"
                          maxLength={12}
                          className="flex-1 min-w-0 h-8 px-2 text-xs font-mono-num uppercase border border-slate-300 rounded focus:border-[#0078FF] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const clean = normalizeCustomUnit(newCustomUnit);
                            if (!clean) return;
                            if (!allUnits.includes(clean)) {
                              updateShopSettings({
                                customUnits: [
                                  ...customUnits.filter((u) => !DEFAULT_UNITS.includes(u)),
                                  clean,
                                ],
                              });
                            }
                            if (customUnitTarget === 'primary') {
                              setUnit(clean);
                              if (secondaryUnit === clean) setSecondaryUnit('');
                              if (tertiaryUnit === clean) setTertiaryUnit('');
                            } else if (customUnitTarget === 'secondary' && clean !== unit) {
                              setSecondaryUnit(clean);
                              if (tertiaryUnit === clean) setTertiaryUnit('');
                            } else if (
                              customUnitTarget === 'tertiary' &&
                              clean !== unit &&
                              clean !== secondaryUnit
                            ) {
                              setTertiaryUnit(clean);
                            }
                            setNewCustomUnit('');
                          }}
                          className="h-8 px-2.5 inline-flex items-center gap-1 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold rounded shrink-0"
                        >
                          <Plus className="w-3 h-3" />
                          Add
                        </button>
                      </div>
                      {customUnits.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {customUnits.map((cu) => (
                            <span
                              key={cu}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-mono-num font-semibold text-slate-700"
                            >
                              {cu}
                              <button
                                type="button"
                                aria-label={`Remove custom unit ${cu}`}
                                onClick={() => {
                                  updateShopSettings({
                                    customUnits: customUnits.filter((u) => u !== cu),
                                  });
                                }}
                                className="text-slate-400 hover:text-rose-600"
                              >
                                <X className="w-2.5 h-2.5" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setUnitPickerOpen(false)}
                      className="w-full h-7 bg-[#0078FF] text-white font-semibold rounded"
                    >
                      Done
                    </button>
                  </div>
                )}
              </div>

              {/* Barcode No. (Manual Only) */}
              <div className="sm:col-span-5 relative">
                <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] font-medium text-slate-500">
                  Barcode No. (Optional)
                </label>
                <input
                  type="text"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  placeholder="Enter barcode manually (optional)"
                  className="w-full h-10 px-3 text-xs font-mono-num text-slate-900 bg-white border border-slate-300 rounded-md focus:border-[#0078FF] focus:outline-none"
                />
              </div>
            </div>

            {/* Underlined Tabs: Pricing | Stock | Item Image */}
            <div className="border-b border-slate-200 flex items-center gap-6 text-xs font-semibold">
              {(
                [
                  { id: 'pricing', label: 'Pricing' },
                  { id: 'stock', label: 'Stock' },
                  { id: 'image', label: 'Item Image' },
                ] as const
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`pb-2.5 px-1 border-b-2 transition-colors ${
                      active
                        ? 'border-[#DC2626] text-[#DC2626]'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* TAB 1: PRICING */}
            {activeTab === 'pricing' && (
              <div className="space-y-4 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="relative">
                    <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] font-medium text-slate-500">
                      Sale Price / {unit} (Retail ₹) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={retailPrice}
                      onChange={(e) => setRetailPrice(e.target.value)}
                      placeholder="0.00"
                      className="w-full h-10 px-3 text-xs font-mono-num border border-slate-300 rounded-md focus:border-[#0078FF] focus:outline-none"
                    />
                  </div>

                  <div className="relative">
                    <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] font-medium text-slate-500">
                      Wholesale Price / {unit} (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={wholesalePrice}
                      onChange={(e) => setWholesalePrice(e.target.value)}
                      placeholder="0.00"
                      className="w-full h-10 px-3 text-xs font-mono-num border border-slate-300 rounded-md focus:border-[#0078FF] focus:outline-none"
                    />
                  </div>

                  <div className="relative">
                    <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] font-medium text-slate-500">
                      MRP / {unit} (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={mrp}
                      onChange={(e) => setMrp(e.target.value)}
                      placeholder="0.00"
                      className="w-full h-10 px-3 text-xs font-mono-num border border-slate-300 rounded-md focus:border-[#0078FF] focus:outline-none"
                    />
                  </div>

                  {canSeeCost && (
                    <div className="relative">
                      <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] font-medium text-slate-500">
                        Purchase Price / {unit} (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={unitCost}
                        onChange={(e) => setUnitCost(e.target.value)}
                        placeholder="0.00"
                        className="w-full h-10 px-3 text-xs font-mono-num border border-slate-300 rounded-md focus:border-[#0078FF] focus:outline-none"
                      />
                    </div>
                  )}

                  <div className="relative">
                    <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] font-medium text-slate-500">
                      Taxes (GST %)
                    </label>
                    <select
                      value={gstRate}
                      onChange={(e) => setGstRate(Number(e.target.value))}
                      className="w-full h-10 px-3 text-xs font-mono-num border border-slate-300 rounded-md bg-white focus:border-[#0078FF] focus:outline-none"
                    >
                      {GST_SLABS.map((g) => (
                        <option key={g} value={g}>
                          GST@{g}%
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="relative">
                    <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] font-medium text-slate-500">
                      Category
                    </label>
                    <input
                      type="text"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      placeholder="e.g. Staples"
                      className="w-full h-10 px-3 text-xs border border-slate-300 rounded-md focus:border-[#0078FF] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Live Sale Price Per Unit / Pack / Piece Breakdown */}
                {unitPriceRows.length > 1 && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg overflow-hidden">
                    <div className="px-3 py-2 border-b border-slate-200 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-700">
                        Sale Price Per Unit / Pack
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Edit any rate to auto-update price per {unit}
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide border-b border-slate-200">
                            <th className="py-1.5 px-3 text-left">Unit</th>
                            <th className="py-1.5 px-2 text-left">Conversion</th>
                            <th className="py-1.5 px-2 text-right">Sale Price</th>
                            <th className="py-1.5 px-2 text-right">Wholesale</th>
                            <th className="py-1.5 px-2 text-right">MRP</th>
                            {canSeeCost && (
                              <th className="py-1.5 px-3 text-right">Purchase</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70">
                          {unitPriceRows.map((row) => {
                            const perUnitSale = retailNum > 0 ? round2(retailNum / row.factor) : 0;
                            const perUnitWholesale =
                              wholesaleNum > 0 ? round2(wholesaleNum / row.factor) : 0;
                            const perUnitMrp = mrpNum > 0 ? round2(mrpNum / row.factor) : 0;
                            const perUnitCost = costNum > 0 ? round2(costNum / row.factor) : 0;
                            const renderRateInput = (
                              field: 'sale' | 'wholesale' | 'mrp' | 'cost',
                              perUnitVal: number,
                              setBaseVal: (val: string) => void,
                              label: string,
                              inputClass: string,
                            ) => {
                              const isEditing =
                                unitPriceDraft?.role === row.role &&
                                unitPriceDraft?.field === field;
                              return (
                                <div className="inline-flex items-center justify-end gap-1">
                                  <span className="text-[11px] text-slate-400">₹</span>
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    aria-label={`${label} per ${row.label}`}
                                    value={
                                      isEditing
                                        ? unitPriceDraft.value
                                        : perUnitVal > 0
                                          ? perUnitVal
                                          : ''
                                    }
                                    placeholder="0.00"
                                    onFocus={(e) => {
                                      setUnitPriceDraft({
                                        role: row.role,
                                        field,
                                        value: perUnitVal > 0 ? String(perUnitVal) : '',
                                      });
                                      e.currentTarget.select();
                                    }}
                                    onBlur={() => setUnitPriceDraft(null)}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setUnitPriceDraft({ role: row.role, field, value: val });
                                      if (val.trim() === '') {
                                        setBaseVal('');
                                        return;
                                      }
                                      const parsed = Number(val);
                                      if (Number.isFinite(parsed) && parsed >= 0) {
                                        setBaseVal(String(round2(parsed * row.factor)));
                                      }
                                    }}
                                    className={`w-20 h-7 px-2 text-right font-mono-num bg-white border border-slate-300 rounded focus:border-[#0078FF] focus:outline-none ${inputClass}`}
                                  />
                                </div>
                              );
                            };
                            return (
                              <tr key={row.role} className="bg-white/70">
                                <td className="py-1.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                                  {row.label}{' '}
                                  <span className="font-normal text-[10px] text-slate-400">
                                    · {row.role}
                                  </span>
                                </td>
                                <td className="py-1.5 px-2 font-mono-num text-[11px] text-slate-500 whitespace-nowrap">
                                  {row.relation}
                                </td>
                                <td className="py-1.5 px-2 text-right whitespace-nowrap">
                                  {renderRateInput(
                                    'sale',
                                    perUnitSale,
                                    setRetailPrice,
                                    'Sale price',
                                    'font-bold text-emerald-800',
                                  )}
                                </td>
                                <td className="py-1.5 px-2 text-right whitespace-nowrap">
                                  {renderRateInput(
                                    'wholesale',
                                    perUnitWholesale,
                                    setWholesalePrice,
                                    'Wholesale price',
                                    'font-medium text-slate-800',
                                  )}
                                </td>
                                <td className="py-1.5 px-2 text-right whitespace-nowrap">
                                  {renderRateInput(
                                    'mrp',
                                    perUnitMrp,
                                    setMrp,
                                    'MRP',
                                    'text-slate-700',
                                  )}
                                </td>
                                {canSeeCost && (
                                  <td className="py-1.5 px-3 text-right whitespace-nowrap">
                                    {renderRateInput(
                                      'cost',
                                      perUnitCost,
                                      setUnitCost,
                                      'Purchase price',
                                      'text-slate-700',
                                    )}
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <div className="relative">
                  <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] font-medium text-slate-500">
                    Regional Search Aliases (Hindi / Marathi)
                  </label>
                  <input
                    type="text"
                    value={aliases}
                    onChange={(e) => setAliases(e.target.value)}
                    placeholder="e.g. atta, gehu, wheat flour"
                    className="w-full h-10 px-3 text-xs border border-slate-300 rounded-md focus:border-[#0078FF] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* TAB 2: STOCK (exact layout matching screenshot) */}
            {activeTab === 'stock' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                <div className="relative">
                  <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] font-medium text-slate-500">
                    Opening Quantity
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={stockQty}
                    onChange={(e) => setStockQty(e.target.value)}
                    placeholder="0"
                    className="w-full h-10 px-3 text-xs font-mono-num border border-slate-300 rounded-md focus:border-[#0078FF] focus:outline-none"
                  />
                </div>

                <div className="relative">
                  <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] font-medium text-slate-500">
                    At Price
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    placeholder="0"
                    className="w-full h-10 px-3 text-xs font-mono-num border border-slate-300 rounded-md focus:border-[#0078FF] focus:outline-none"
                  />
                </div>

                <div className="relative">
                  <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] font-medium text-slate-500">
                    As Of Date
                  </label>
                  <input
                    type="date"
                    value={asOfDate}
                    onChange={(e) => setAsOfDate(e.target.value)}
                    className="w-full h-10 px-3 text-xs font-mono-num border border-slate-300 rounded-md focus:border-[#0078FF] focus:outline-none"
                  />
                </div>

                <div className="relative">
                  <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] font-medium text-slate-500">
                    Min Stock To Maintain
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={lowStockThreshold}
                    onChange={(e) => setLowStockThreshold(e.target.value)}
                    placeholder="5"
                    className="w-full h-10 px-3 text-xs font-mono-num border border-slate-300 rounded-md focus:border-[#0078FF] focus:outline-none"
                  />
                </div>

                <div className="relative">
                  <label className="absolute -top-2 left-2.5 px-1 bg-white text-[10px] font-medium text-[#0078FF]">
                    Location
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Shelf / Rack / Godown"
                    className="w-full h-10 px-3 text-xs border-2 border-[#0078FF] rounded-md focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* TAB 3: ITEM IMAGE */}
            {activeTab === 'image' && (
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
                  setFormError('');
                  try {
                    const compressed = await compressProductImageFile(file);
                    setImageUrl(compressed);
                    setImagePasteNotice('Image added!');
                  } catch {
                    setFormError('Failed to read dropped image.');
                  }
                }}
                className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50"
              >
                <img
                  src={getProductImage({
                    category,
                    name: name || 'Item',
                    imageUrl: imageUrl.trim() || undefined,
                  })}
                  alt={name || 'Product preview'}
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                />
                <div className="flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        setFormError('');
                        setImagePasteNotice('');
                        const res = await readImageFromNavigatorClipboard();
                        if (res.imageUrl) {
                          setImageUrl(res.imageUrl);
                          setImagePasteNotice('Image pasted from clipboard!');
                        } else if (res.hint) {
                          setImagePasteNotice(res.hint);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" />
                      Paste Image
                    </button>
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0078FF] hover:bg-blue-700 rounded-md cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      Upload Item Image
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          setFormError('');
                          setImagePasteNotice('');
                          try {
                            const compressed = await compressProductImageFile(file);
                            setImageUrl(compressed);
                          } catch {
                            setFormError('Failed to read image file.');
                          }
                        }}
                      />
                    </label>
                    {imageUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setImageUrl('');
                          setImagePasteNotice('');
                        }}
                        className="px-3 py-2 text-xs font-semibold text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                      >
                        Reset Default
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={imageUrl.startsWith('data:') ? '' : imageUrl}
                    onChange={(e) => {
                      setImageUrl(e.target.value);
                      setImagePasteNotice('');
                    }}
                    placeholder={
                      imageUrl.startsWith('data:')
                        ? 'Image ready to save (Ctrl+V to replace or paste URL)'
                        : 'Press Ctrl+V to paste copied image, drop file, or paste image URL...'
                    }
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md"
                  />
                  {imagePasteNotice && (
                    <p className="text-[11px] font-semibold text-emerald-700">{imagePasteNotice}</p>
                  )}
                </div>
              </div>
            )}

            {/* Collapsible Batch / Expiry / Serial Settings (via Gear Icon) */}
            {showAdvanced && (
              <div className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">SKU</label>
                  <input
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    className="w-full h-8 px-2 font-mono-num border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Batch No.
                  </label>
                  <input
                    type="text"
                    value={batchNo}
                    onChange={(e) => setBatchNo(e.target.value)}
                    className="w-full h-8 px-2 font-mono-num border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Expiry Date
                  </label>
                  <input
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full h-8 px-2 font-mono-num border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Serial / IMEI Nos
                  </label>
                  <input
                    type="text"
                    value={serialInputText}
                    onChange={(e) => setSerialInputText(e.target.value)}
                    placeholder="Comma-separated"
                    className="w-full h-8 px-2 font-mono-num border border-slate-300 rounded-md"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Bottom Action Bar with Blue Save Button */}
          <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-2 bg-white rounded-b-xl">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 px-10 text-xs font-semibold text-white bg-[#0078FF] hover:bg-blue-700 rounded-md shadow-xs"
            >
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
