import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  Loader2,
  Plus,
  ScanBarcode,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { InventoryItem, Invoice, Language } from '../types/accounting';
import { formatINR, GST_RATES } from '../utils/indianGst';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';

interface InventoryViewProps {
  lang: Language;
  items: InventoryItem[];
  invoices: Invoice[];
  onSaveItem: (
    input: Omit<InventoryItem, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'>,
    existingId?: string,
  ) => Promise<string>;
  onDeleteItem: (id: string) => Promise<void>;
}

interface StockPredictionResult {
  summary: string;
  recommendations: Array<{
    itemId?: string;
    itemName: string;
    urgency: 'critical' | 'soon' | 'healthy';
    estimatedDaysLeft: number;
    recommendedReorderQty: number;
    reason: string;
  }>;
}

export function InventoryView({
  lang,
  items,
  invoices,
  onSaveItem,
  onDeleteItem,
}: InventoryViewProps) {
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [editing, setEditing] = useState<InventoryItem | null>(null);

  // Item form
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [hsnCode, setHsnCode] = useState('');
  const [unit, setUnit] = useState('PCS');
  const [category, setCategory] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [gstRate, setGstRate] = useState(18);
  const [stockQty, setStockQty] = useState('');
  const [lowStockThreshold, setLowStockThreshold] = useState('5');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // AI Stock Prediction
  const [prediction, setPrediction] = useState<StockPredictionResult | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiError, setAiError] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (stockFilter === 'low' && it.stockQty > it.lowStockThreshold) return false;
      if (q) {
        return (
          it.name.toLowerCase().includes(q) ||
          (it.barcode || '').toLowerCase().includes(q) ||
          (it.sku || '').toLowerCase().includes(q) ||
          (it.hsnCode || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, search, stockFilter]);

  const totalStockValue = useMemo(
    () => items.reduce((acc, it) => acc + Math.max(0, it.stockQty) * it.purchasePrice, 0),
    [items],
  );

  function openNew(prefillBarcode = '') {
    setEditing(null);
    setName('');
    setSku('');
    setBarcode(prefillBarcode);
    setHsnCode('');
    setUnit('PCS');
    setCategory('');
    setSalePrice('');
    setPurchasePrice('');
    setGstRate(18);
    setStockQty('0');
    setLowStockThreshold('5');
    setFormError('');
    setModalOpen(true);
  }

  function openEdit(it: InventoryItem) {
    setEditing(it);
    setName(it.name);
    setSku(it.sku || '');
    setBarcode(it.barcode || '');
    setHsnCode(it.hsnCode || '');
    setUnit(it.unit || 'PCS');
    setCategory(it.category || '');
    setSalePrice(String(it.salePrice));
    setPurchasePrice(String(it.purchasePrice));
    setGstRate(it.gstRate);
    setStockQty(String(it.stockQty));
    setLowStockThreshold(String(it.lowStockThreshold));
    setFormError('');
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Item name is required.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await onSaveItem(
        {
          name: name.trim(),
          sku: sku.trim() || undefined,
          barcode: barcode.trim() || undefined,
          hsnCode: hsnCode.trim() || undefined,
          unit: unit.trim() || 'PCS',
          category: category.trim() || undefined,
          salePrice: Number(salePrice) || 0,
          purchasePrice: Number(purchasePrice) || 0,
          gstRate: Number(gstRate) || 0,
          stockQty: Number(stockQty) || 0,
          lowStockThreshold: Number(lowStockThreshold) || 0,
        },
        editing?.id,
      );
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save item');
    } finally {
      setSaving(false);
    }
  }

  async function runStockPrediction() {
    setLoadingAi(true);
    setAiError('');
    try {
      const recentSales = invoices
        .filter((inv) => inv.docType === 'sale')
        .flatMap((inv) =>
          inv.lineItems.map((li) => ({
            date: inv.invoiceDate,
            itemId: li.itemId,
            name: li.name,
            qty: li.qty,
          })),
        );
      const res = await fetch('/api/ai/stock-prediction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lang,
          items: items.map((i) => ({
            id: i.id,
            name: i.name,
            stockQty: i.stockQty,
            lowStockThreshold: i.lowStockThreshold,
            purchasePrice: i.purchasePrice,
            salePrice: i.salePrice,
          })),
          recentSales,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to predict stock');
      setPrediction(data);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Stock prediction failed');
    } finally {
      setLoadingAi(false);
    }
  }

  function handleBarcodeScan(code: string, matched?: InventoryItem) {
    if (matched) {
      openEdit(matched);
    } else {
      openNew(code);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Inventory, HSN & Barcode Tracking</h2>
          <p className="text-xs text-slate-500 font-mono-num">
            {items.length} SKUs · Stock Cost Value {formatINR(totalStockValue)}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={runStockPrediction}
            disabled={loadingAi || items.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            {loadingAi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 text-emerald-700" />}
            AI Stock Prediction
          </button>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <ScanBarcode className="w-4 h-4" />
            Scan Barcode
          </button>
          <button
            type="button"
            onClick={() => openNew()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Item
          </button>
        </div>
      </div>

      {aiError && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700">
          {aiError}
        </div>
      )}

      {prediction && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">AI Smart Stock Forecast</h3>
              <p className="text-xs text-slate-600 mt-1">{prediction.summary}</p>
            </div>
            <button
              type="button"
              onClick={() => setPrediction(null)}
              className="p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
            {prediction.recommendations.slice(0, 6).map((rec, i) => (
              <div key={i} className="border border-slate-200 rounded-lg p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900 truncate">{rec.itemName}</p>
                  <span
                    className={`text-[11px] font-medium shrink-0 ${
                      rec.urgency === 'critical'
                        ? 'text-rose-700'
                        : rec.urgency === 'soon'
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                    }`}
                  >
                    {rec.urgency.toUpperCase()}
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-mono-num">
                  ~{rec.estimatedDaysLeft}d left · Reorder +{rec.recommendedReorderQty}
                </p>
                <p className="text-xs text-slate-600">{rec.reason}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search item name, HSN code, SKU, or barcode..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setStockFilter('all')}
            className={`px-3 py-1 text-xs font-medium rounded-md ${
              stockFilter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            All Items
          </button>
          <button
            type="button"
            onClick={() => setStockFilter('low')}
            className={`px-3 py-1 text-xs font-medium rounded-md ${
              stockFilter === 'low' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Low Stock Only
          </button>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-600">No inventory items found.</p>
            <button
              type="button"
              onClick={() => openNew()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
            >
              <Plus className="w-4 h-4" />
              Add First Product
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Item Name</th>
                  <th className="py-2.5 px-3">Barcode / SKU</th>
                  <th className="py-2.5 px-3">HSN</th>
                  <th className="py-2.5 px-3 text-right">Sale Price</th>
                  <th className="py-2.5 px-3 text-right">Purchase</th>
                  <th className="py-2.5 px-3 text-right">GST %</th>
                  <th className="py-2.5 px-3 text-right">Stock</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((it) => {
                  const isLow = it.stockQty <= it.lowStockThreshold;
                  return (
                    <tr key={it.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{it.name}</p>
                        {it.category && <p className="text-xs text-slate-500">{it.category}</p>}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 font-mono-num">
                        {it.barcode || it.sku || '-'}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 font-mono-num">
                        {it.hsnCode || '-'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num text-slate-900">
                        {formatINR(it.salePrice)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num text-slate-600">
                        {formatINR(it.purchasePrice)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num text-slate-600">
                        {it.gstRate}%
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num">
                        <span className={isLow ? 'text-rose-700 font-semibold inline-flex items-center gap-1' : 'text-slate-900'}>
                          {isLow && <AlertTriangle className="w-3.5 h-3.5" />}
                          {it.stockQty} {it.unit}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(it)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteItem(it.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Item Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                {editing ? 'Edit Inventory Item' : 'Add New Product / Service'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Item Name *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Wireless Barcode Scanner"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Barcode</label>
                  <input
                    type="text"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    placeholder="Enter barcode manually (optional)"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">HSN / SAC Code</label>
                  <input
                    type="text"
                    value={hsnCode}
                    onChange={(e) => setHsnCode(e.target.value)}
                    placeholder="8471"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Sale Price (₹) *</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="any"
                    value={salePrice}
                    onChange={(e) => setSalePrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Purchase Price (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={purchasePrice}
                    onChange={(e) => setPurchasePrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">GST Slab (%)</label>
                  <select
                    value={gstRate}
                    onChange={(e) => setGstRate(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-mono-num"
                  >
                    {GST_RATES.map((r) => (
                      <option key={r} value={r}>
                        {r}% GST
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Unit</label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {['PCS', 'BOX', 'KG', 'GM', 'LTR', 'MTR', 'SET', 'HRS'].map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Current Stock Qty</label>
                  <input
                    type="number"
                    step="any"
                    value={stockQty}
                    onChange={(e) => setStockQty(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Low Stock Alert At</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={lowStockThreshold}
                    onChange={(e) => setLowStockThreshold(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
              </div>
              {formError && <p className="text-xs text-rose-700">{formError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  Save Item
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        items={items}
        onSelectBarcode={handleBarcodeScan}
      />
    </div>
  );
}
