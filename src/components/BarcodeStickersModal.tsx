import React, { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { Printer, RefreshCw, Save, X } from 'lucide-react';
import { InventoryItem, UnitType } from '../types/pos';
import { formatINR } from '../utils/posMath';

interface BarcodeStickersModalProps {
  open: boolean;
  onClose: () => void;
  items: InventoryItem[];
  initialItem?: InventoryItem | null;
  shopName?: string;
  onSaveCustomBarcode?: (item: InventoryItem, newBarcode: string) => void;
}

type BarcodeFormatType = 'CODE128' | 'EAN13';

function BarcodeSvg({ value, format }: { value: string; format: BarcodeFormatType }) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    const isEan13 = format === 'EAN13' && /^\d{12,13}$/.test(value);
    try {
      JsBarcode(svgRef.current, value, {
        format: isEan13 ? 'EAN13' : 'CODE128',
        width: 1.4,
        height: 38,
        displayValue: true,
        fontSize: 10,
        margin: 2,
      });
    } catch {
      try {
        JsBarcode(svgRef.current, value, {
          format: 'CODE128',
          width: 1.4,
          height: 38,
          displayValue: true,
          fontSize: 10,
          margin: 2,
        });
      } catch {
        // ignore invalid chars
      }
    }
  }, [value, format]);

  return <svg ref={svgRef} className="max-w-full h-auto" />;
}

function generateCustomEan13(): string {
  const body = `8909${Math.floor(10000000 + Math.random() * 89999999)}`; // 12 digits
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(body[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const check = (10 - (sum % 10)) % 10;
  return `${body}${check}`;
}

export function BarcodeStickersModal({
  open,
  onClose,
  items,
  initialItem,
  shopName,
  onSaveCustomBarcode,
}: BarcodeStickersModalProps) {
  const [labelMode, setLabelMode] = useState<'catalog' | 'custom'>('catalog');
  const [selectedId, setSelectedId] = useState(initialItem?.id || items[0]?.id || '');
  const [customBarcodeInput, setCustomBarcodeInput] = useState('');
  const [customName, setCustomName] = useState('Loose Kirana Pack 500g');
  const [customMrp, setCustomMrp] = useState('60');
  const [customRate, setCustomRate] = useState('54');
  const [customUnit, setCustomUnit] = useState<UnitType>('PACK');
  const [barcodeFormat, setBarcodeFormat] = useState<BarcodeFormatType>('CODE128');
  const [stickerLayout, setStickerLayout] = useState<'3up' | '2up' | 'shelf'>('3up');
  const [showMrp, setShowMrp] = useState(true);
  const [showExpiry, setShowExpiry] = useState(true);
  const [showShopName, setShowShopName] = useState(false);
  const [count, setCount] = useState(6);
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    if (open) {
      const target = initialItem || items[0];
      setSelectedId(target?.id || '');
      setCustomBarcodeInput(target?.barcode || target?.sku || '');
      setCount(6);
      setSavedNotice('');
    }
  }, [open, initialItem, items]);

  if (!open) return null;

  const item = items.find((i) => i.id === selectedId) || items[0];
  if (!item && labelMode === 'catalog') return null;

  const activeName = labelMode === 'custom' ? customName || 'Loose Item' : item!.name;
  const activeBarcode =
    labelMode === 'custom'
      ? customBarcodeInput.trim() || '8909000000017'
      : customBarcodeInput.trim() || item!.barcode || item!.sku || item!.id;
  const activeMrp = labelMode === 'custom' ? Number(customMrp) || 0 : item!.mrp;
  const activeRate = labelMode === 'custom' ? Number(customRate) || 0 : item!.retailPrice;
  const activeUnit = labelMode === 'custom' ? customUnit : item!.unit;
  const activeBatch = labelMode === 'catalog' ? item!.batchNo : 'LOOSE';
  const activeExpiry = labelMode === 'catalog' ? item!.expiryDate : '';

  const stickers = Array.from({ length: Math.min(36, Math.max(1, count)) });
  const canSaveToItem =
    labelMode === 'catalog' &&
    item &&
    onSaveCustomBarcode &&
    customBarcodeInput.trim() !== '' &&
    customBarcodeInput.trim() !== item.barcode;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 no-print">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Custom Barcode & Adhesive Label Generator
            </h3>
            <p className="text-xs text-slate-500">
              Generate EAN-13 / Code128 labels for unbranded, loose, or packaged inventory
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 rounded-lg hover:bg-orange-700 whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              Print Stickers
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Configuration Controls */}
        <div className="p-4 border-b border-slate-200 bg-slate-50 space-y-3 no-print text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setLabelMode('catalog');
                  if (item) setCustomBarcodeInput(item.barcode || item.sku);
                }}
                className={`px-3 py-1 font-semibold rounded-md ${
                  labelMode === 'catalog' ? 'bg-white text-[#0B2545] shadow-sm' : 'text-slate-600'
                }`}
              >
                Catalog SKU Label
              </button>
              <button
                type="button"
                onClick={() => {
                  setLabelMode('custom');
                  setCustomBarcodeInput(generateCustomEan13());
                }}
                className={`px-3 py-1 font-semibold rounded-md ${
                  labelMode === 'custom' ? 'bg-white text-[#0B2545] shadow-sm' : 'text-slate-600'
                }`}
              >
                Unbranded / Loose Item Label
              </button>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              <label className="inline-flex items-center gap-1.5 text-slate-700">
                <input
                  type="checkbox"
                  checked={showShopName}
                  onChange={(e) => setShowShopName(e.target.checked)}
                />
                Shop Name
              </label>
              <label className="inline-flex items-center gap-1.5 text-slate-700">
                <input
                  type="checkbox"
                  checked={showMrp}
                  onChange={(e) => setShowMrp(e.target.checked)}
                />
                MRP
              </label>
              <label className="inline-flex items-center gap-1.5 text-slate-700">
                <input
                  type="checkbox"
                  checked={showExpiry}
                  onChange={(e) => setShowExpiry(e.target.checked)}
                />
                Batch & Expiry
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            {labelMode === 'catalog' && item ? (
              <div className="sm:col-span-4">
                <label className="block font-medium text-slate-600 mb-1">Select Catalog Item</label>
                <select
                  value={item.id}
                  onChange={(e) => {
                    const next = items.find((i) => i.id === e.target.value);
                    setSelectedId(e.target.value);
                    if (next) setCustomBarcodeInput(next.barcode || next.sku);
                    setSavedNotice('');
                  }}
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
                >
                  {items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name} ({it.barcode || it.sku})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div className="sm:col-span-3">
                  <label className="block font-medium text-slate-600 mb-1">
                    Custom Item Name
                  </label>
                  <input
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div className="sm:col-span-2 grid grid-cols-2 gap-1.5">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">MRP</label>
                    <input
                      type="number"
                      value={customMrp}
                      onChange={(e) => setCustomMrp(e.target.value)}
                      className="w-full h-9 px-2 border border-slate-300 rounded-lg bg-white font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Rate</label>
                    <input
                      type="number"
                      value={customRate}
                      onChange={(e) => setCustomRate(e.target.value)}
                      className="w-full h-9 px-2 border border-slate-300 rounded-lg bg-white font-mono-num"
                    />
                  </div>
                </div>
              </>
            )}

            <div className={labelMode === 'catalog' ? 'sm:col-span-4' : 'sm:col-span-3'}>
              <label className="block font-medium text-slate-600 mb-1">Barcode Value</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={customBarcodeInput}
                  onChange={(e) => {
                    setCustomBarcodeInput(e.target.value);
                    setSavedNotice('');
                  }}
                  className="flex-1 h-9 px-2.5 font-mono-num border border-slate-300 rounded-lg bg-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    setCustomBarcodeInput(generateCustomEan13());
                    setBarcodeFormat('EAN13');
                    setSavedNotice('');
                  }}
                  title="Generate New Custom EAN-13 Barcode"
                  className="px-2.5 h-9 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1 font-medium text-slate-700"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Gen
                </button>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-600 mb-1">Symbology</label>
              <select
                value={barcodeFormat}
                onChange={(e) => setBarcodeFormat(e.target.value as BarcodeFormatType)}
                className="w-full h-9 px-2 border border-slate-300 rounded-lg bg-white font-mono-num"
              >
                <option value="CODE128">Code 128</option>
                <option value="EAN13">EAN-13</option>
              </select>
            </div>

            <div className="sm:col-span-2 grid grid-cols-2 gap-1.5">
              <div>
                <label className="block font-medium text-slate-600 mb-1">Layout</label>
                <select
                  value={stickerLayout}
                  onChange={(e) => setStickerLayout(e.target.value as typeof stickerLayout)}
                  className="w-full h-9 px-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="3up">3-Col</option>
                  <option value="2up">2-Col</option>
                  <option value="shelf">Shelf</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Count</label>
                <input
                  type="number"
                  min="1"
                  max="36"
                  value={count}
                  onChange={(e) => setCount(Math.min(36, Math.max(1, Number(e.target.value) || 1)))}
                  className="w-full h-9 px-2 border border-slate-300 rounded-lg font-mono-num bg-white"
                />
              </div>
            </div>
          </div>

          {labelMode === 'custom' && (
            <div className="flex items-center gap-2">
              <span className="text-slate-600 font-medium">Pack Unit:</span>
              {(['PACK', 'PCS', 'KG', 'GM', 'LTR', 'BOX'] as UnitType[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setCustomUnit(u)}
                  className={`px-2 py-0.5 rounded font-mono-num ${
                    customUnit === u ? 'bg-[#0B2545] text-white' : 'bg-white border border-slate-200'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          )}

          {canSaveToItem && (
            <div className="flex items-center justify-between bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              <span className="text-amber-900">
                Custom barcode differs from saved SKU barcode ({item.barcode}). Save to catalog?
              </span>
              <button
                type="button"
                onClick={() => {
                  onSaveCustomBarcode!(item, customBarcodeInput.trim());
                  setSavedNotice('Saved generated barcode to item catalog.');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0B2545] text-white rounded font-semibold"
              >
                <Save className="w-3 h-3" />
                Save Barcode to Item
              </button>
            </div>
          )}

          {savedNotice && <p className="text-emerald-700 font-medium">{savedNotice}</p>}
        </div>

        <div className="flex-1 overflow-y-auto p-5 bg-slate-100">
          <div
            className={`sticker-print-area grid gap-3 ${
              stickerLayout === '2up'
                ? 'grid-cols-1 sm:grid-cols-2'
                : stickerLayout === 'shelf'
                  ? 'grid-cols-1 sm:grid-cols-2'
                  : 'grid-cols-2 sm:grid-cols-3'
            }`}
          >
            {stickers.map((_, idx) => (
              <div
                key={idx}
                className={`bg-white border border-dashed border-slate-400 rounded p-2.5 flex ${
                  stickerLayout === 'shelf'
                    ? 'flex-row items-center justify-between gap-3 text-left'
                    : 'flex-col items-center text-center justify-between'
                }`}
              >
                <div className={stickerLayout === 'shelf' ? 'min-w-0 flex-1' : 'w-full'}>
                  {showShopName && shopName && (
                    <p className="text-[9px] font-semibold text-slate-500 truncate">{shopName}</p>
                  )}
                  <p className="text-[11px] font-bold text-slate-900 leading-tight line-clamp-2">
                    {activeName}
                  </p>
                  {showExpiry && (activeBatch || activeExpiry) && (
                    <p className="text-[9px] font-mono-num text-slate-500 mt-0.5">
                      Batch {activeBatch}
                      {activeExpiry ? ` · Exp ${activeExpiry}` : ''}
                    </p>
                  )}
                </div>

                <BarcodeSvg value={activeBarcode} format={barcodeFormat} />

                <div
                  className={`font-mono-num pt-1 ${
                    stickerLayout === 'shelf'
                      ? 'text-right shrink-0'
                      : 'w-full flex items-center justify-between text-[10px] border-t border-slate-200'
                  }`}
                >
                  {showMrp && (
                    <span className="text-[10px] text-slate-600 block">
                      MRP {formatINR(activeMrp, 0)}
                    </span>
                  )}
                  <span className="text-[11px] font-bold text-slate-900">
                    {formatINR(activeRate, 0)}/{activeUnit}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
