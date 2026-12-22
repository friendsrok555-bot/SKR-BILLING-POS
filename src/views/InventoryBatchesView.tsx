import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Barcode,
  Boxes,
  CheckCircle2,
  ClipboardEdit,
  Download,
  Edit3,
  Factory,
  FileSpreadsheet,
  PackagePlus,
  Plus,
  Search,
  Trash2,
  Upload,
  Warehouse,
  X,
} from 'lucide-react';
import { usePosStore } from '../contexts/PosStoreContext';
import {
  BomComponent,
  InventoryItem,
  StockAdjustmentReason,
  UnitType,
} from '../types/pos';
import { formatINR, round2, todayISO } from '../utils/posMath';
import { getProductImage } from '../utils/productImages';
import {
  downloadItemsExcelTemplate,
  parseItemsSpreadsheet,
  parseItemsText,
} from '../utils/excelBulkImport';
import { BarcodeStickersModal } from '../components/BarcodeStickersModal';
import { AddItemModal } from '../components/AddItemModal';
import { BulkItemStockEditor } from '../components/BulkItemStockEditor';

type InventorySubTab = 'catalog' | 'bulk_edit' | 'adjustments' | 'godowns' | 'bom' | 'alerts';

const UNITS: UnitType[] = ['PCS', 'PACK', 'BAG', 'KG', 'GM', 'LTR', 'ML', 'BOX'];

const ADJUSTMENT_REASONS: Array<{ id: StockAdjustmentReason; label: string; sign: -1 | 1 }> = [
  { id: 'damaged', label: 'Damaged Goods (-)', sign: -1 },
  { id: 'expired', label: 'Expired Stock (-)', sign: -1 },
  { id: 'lost', label: 'Lost / Shrinkage (-)', sign: -1 },
  { id: 'audit', label: 'Audit Correction (+)', sign: 1 },
  { id: 'opening', label: 'Opening / Restock (+)', sign: 1 },
  { id: 'other', label: 'Other Adjustment (-)', sign: -1 },
];

export function InventoryBatchesView({
  onNavigateToPurchase,
}: {
  onNavigateToPurchase?: () => void;
}) {
  const {
    dbState,
    activeStaff,
    saveItem,
    deleteItem,
    bulkImportItems,
    bulkUpdateItemsAndStock,
    recordStockAdjustment,
    saveGodown,
    transferGodownStock,
    saveBomRecipe,
    deleteBomRecipe,
    recordProductionEntry,
  } = usePosStore();
  const canSeeCost = activeStaff.permissions.viewPurchaseCost;
  const canEditStock = activeStaff.permissions.editStock;

  const { items, shop } = dbState;
  const godowns = dbState.godowns || [];
  const stockAdjustments = dbState.stockAdjustments || [];
  const stockTransfers = dbState.stockTransfers || [];
  const bomRecipes = dbState.bomRecipes || [];
  const productionEntries = dbState.productionEntries || [];
  const defaultGodownId = shop.defaultGodownId || godowns[0]?.id || 'gdn_main';

  const [subTab, setSubTab] = useState<InventorySubTab>('catalog');
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Catalog filters & modals
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<
    'all' | 'low' | 'expiring' | 'multi_unit' | 'serials'
  >('all');
  const [godownFilter, setGodownFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalInitialTab, setModalInitialTab] = useState<'pricing' | 'stock' | 'image' | undefined>(
    undefined,
  );
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [stickerModalOpen, setStickerModalOpen] = useState(false);
  const [stickerTarget, setStickerTarget] = useState<InventoryItem | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importMode, setImportMode] = useState<'file' | 'paste'>('file');
  const [pasteText, setPasteText] = useState('');
  const [importError, setImportError] = useState('');
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const importFileRef = useRef<HTMLInputElement | null>(null);

  // Stock Adjustment state
  const [adjItemId, setAdjItemId] = useState(items[0]?.id || '');
  const [adjGodownId, setAdjGodownId] = useState(defaultGodownId);
  const [adjReason, setAdjReason] = useState<StockAdjustmentReason>('damaged');
  const [adjDirection, setAdjDirection] = useState<'deduct' | 'add'>('deduct');
  const [adjQty, setAdjQty] = useState('1');
  const [adjSerial, setAdjSerial] = useState('');
  const [adjDate, setAdjDate] = useState(todayISO());
  const [adjNote, setAdjNote] = useState('');

  // Godown & Transfer state
  const [newGdnName, setNewGdnName] = useState('');
  const [newGdnCode, setNewGdnCode] = useState('');
  const [newGdnLoc, setNewGdnLoc] = useState('');
  const [trfItemId, setTrfItemId] = useState(items[0]?.id || '');
  const [trfFromId, setTrfFromId] = useState(godowns[0]?.id || 'gdn_main');
  const [trfToId, setTrfToId] = useState(godowns[1]?.id || godowns[0]?.id || 'gdn_back');
  const [trfQty, setTrfQty] = useState('5');
  const [trfDate, setTrfDate] = useState(todayISO());
  const [trfNote, setTrfNote] = useState('');

  // BOM & Manufacturing state
  const [bomName, setBomName] = useState('');
  const [bomFinishedId, setBomFinishedId] = useState(items[0]?.id || '');
  const [bomOutputQty, setBomOutputQty] = useState('10');
  const [bomOverhead, setBomOverhead] = useState('25');
  const [bomComps, setBomComps] = useState<Array<{ itemId: string; qty: number }>>([
    { itemId: items[1]?.id || items[0]?.id || '', qty: 5 },
  ]);
  const [prodRecipeId, setProdRecipeId] = useState(bomRecipes[0]?.id || '');
  const [prodBatches, setProdBatches] = useState('1');
  const [prodGodownId, setProdGodownId] = useState(defaultGodownId);
  const [prodDate, setProdDate] = useState(todayISO());
  const [prodNote, setProdNote] = useState('');

  const isExpiringSoon = (expDate: string) => {
    if (!expDate) return false;
    const diffDays = (new Date(expDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
    return diffDays <= 30;
  };

  function getItemGodownQty(it: InventoryItem, gdnId: string): number {
    if (it.godownStock && gdnId in it.godownStock) {
      return round2(it.godownStock[gdnId] ?? 0);
    }
    return gdnId === defaultGodownId ? it.stockQty : 0;
  }

  const lowStockItems = useMemo(
    () => items.filter((it) => it.stockQty <= it.lowStockThreshold),
    [items],
  );
  const expiringSoonItems = useMemo(
    () => items.filter((it) => isExpiringSoon(it.expiryDate)),
    [items],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (filterMode === 'low' && it.stockQty > it.lowStockThreshold) return false;
      if (filterMode === 'expiring' && !isExpiringSoon(it.expiryDate)) return false;
      if (
        filterMode === 'multi_unit' &&
        (!it.secondaryUnit || (it.conversionRate ?? 1) <= 1) &&
        (!it.tertiaryUnit || (it.tertiaryConversionRate ?? 1) <= 1)
      ) {
        return false;
      }
      if (filterMode === 'serials' && (!it.serialNumbers || it.serialNumbers.length === 0)) {
        return false;
      }
      if (q) {
        const serialMatch = (it.serialNumbers || []).some((sn) => sn.toLowerCase().includes(q));
        return (
          it.name.toLowerCase().includes(q) ||
          it.aliases.toLowerCase().includes(q) ||
          it.barcode.toLowerCase().includes(q) ||
          it.batchNo.toLowerCase().includes(q) ||
          serialMatch
        );
      }
      return true;
    });
  }, [items, search, filterMode]);

  const totalStockCost = useMemo(
    () => items.reduce((s, it) => s + Math.max(0, it.stockQty) * it.unitCost, 0),
    [items],
  );

  function clearMessages() {
    setNotice('');
    setErrorMsg('');
  }

  function openNew() {
    setEditing(null);
    setModalInitialTab(undefined);
    setModalOpen(true);
  }

  function openEdit(it: InventoryItem, tab?: 'pricing' | 'stock' | 'image') {
    setEditing(it);
    setModalInitialTab(tab);
    setModalOpen(true);
  }

  const pastePreview = useMemo(() => {
    if (!pasteText.trim()) return { items: [], skippedRows: 0, warnings: [] };
    return parseItemsText(pasteText);
  }, [pasteText]);

  async function handleInventoryFileImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError('');
    setImportWarnings([]);
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseItemsSpreadsheet(buf);
      setImportWarnings(parsed.warnings);
      if (parsed.items.length === 0) {
        setImportError(
          parsed.warnings[0] ||
            `No valid items found in "${file.name}". Ensure your sheet has an "Item Name" or "Name" column.`,
        );
        return;
      }
      const count = bulkImportItems(parsed.items);
      clearMessages();
      setNotice(
        `Imported ${count} item(s) from "${file.name}"${
          parsed.detectedSheet ? ` (${parsed.detectedSheet})` : ''
        }.${parsed.skippedRows > 0 ? ` (${parsed.skippedRows} row(s) skipped)` : ''}`,
      );
      setImportModalOpen(false);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to read spreadsheet file.');
    } finally {
      e.target.value = '';
    }
  }

  function handlePasteImportSubmit() {
    setImportError('');
    setImportWarnings([]);
    const parsed = parseItemsText(pasteText);
    setImportWarnings(parsed.warnings);
    if (parsed.items.length === 0) {
      setImportError(parsed.warnings[0] || 'No valid item rows found to import.');
      return;
    }
    const count = bulkImportItems(parsed.items);
    clearMessages();
    setNotice(
      `Imported ${count} item(s) from pasted list.${
        parsed.skippedRows > 0 ? ` (${parsed.skippedRows} row(s) skipped)` : ''
      }`,
    );
    setPasteText('');
    setImportModalOpen(false);
  }

  function handleAdjustmentSubmit(e: React.FormEvent) {
    e.preventDefault();
    clearMessages();
    const qtyNum = Math.abs(Number(adjQty) || 0);
    if (qtyNum <= 0) {
      setErrorMsg('Adjustment quantity must be greater than 0.');
      return;
    }
    const delta = adjDirection === 'deduct' ? -qtyNum : qtyNum;
    const res = recordStockAdjustment({
      itemId: adjItemId,
      godownId: adjGodownId,
      reason: adjReason,
      qtyDelta: delta,
      serialNo: adjSerial,
      note: adjNote,
      date: adjDate,
    });
    if (!res) {
      setErrorMsg('Select a valid item and godown to record adjustment.');
      return;
    }
    setNotice(
      `Recorded ${res.reason} adjustment for ${res.itemName} (${delta > 0 ? '+' : ''}${delta}). New stock: ${res.newQty}.`,
    );
    setAdjQty('1');
    setAdjSerial('');
    setAdjNote('');
  }

  function handleAddGodown(e: React.FormEvent) {
    e.preventDefault();
    clearMessages();
    if (!newGdnName.trim()) return;
    const created = saveGodown({
      name: newGdnName.trim(),
      code: (newGdnCode.trim() || newGdnName.trim().slice(0, 5)).toUpperCase(),
      location: newGdnLoc.trim() || 'Branch Storage',
    });
    setNotice(`Added godown "${created.name}" (${created.code}).`);
    setNewGdnName('');
    setNewGdnCode('');
    setNewGdnLoc('');
  }

  function handleTransferSubmit(e: React.FormEvent) {
    e.preventDefault();
    clearMessages();
    if (trfFromId === trfToId) {
      setErrorMsg('Source and destination godowns must be different.');
      return;
    }
    const qtyNum = Number(trfQty) || 0;
    const item = items.find((i) => i.id === trfItemId);
    if (!item || qtyNum <= 0) {
      setErrorMsg('Enter a valid item and transfer quantity.');
      return;
    }
    const avail = getItemGodownQty(item, trfFromId);
    if (qtyNum > avail) {
      setErrorMsg(`Only ${avail} ${item.unit} available in the source godown.`);
      return;
    }
    const rec = transferGodownStock({
      itemId: trfItemId,
      fromGodownId: trfFromId,
      toGodownId: trfToId,
      qty: qtyNum,
      note: trfNote,
      date: trfDate,
    });
    if (rec) {
      setNotice(
        `Transferred ${rec.qty} ${rec.unit} of ${rec.itemName} from ${rec.fromGodownName} to ${rec.toGodownName}.`,
      );
      setTrfNote('');
    }
  }

  function handleSaveBom(e: React.FormEvent) {
    e.preventDefault();
    clearMessages();
    const finished = items.find((i) => i.id === bomFinishedId);
    if (!bomName.trim() || !finished) {
      setErrorMsg('Enter recipe name and select a finished product.');
      return;
    }
    const validComps: BomComponent[] = bomComps
      .map((c) => {
        const found = items.find((i) => i.id === c.itemId);
        if (!found || c.qty <= 0 || found.id === finished.id) return null;
        return { itemId: found.id, itemName: found.name, qty: c.qty, unit: found.unit };
      })
      .filter((x): x is BomComponent => x !== null);

    if (validComps.length === 0) {
      setErrorMsg('Add at least one valid raw material component (different from finished item).');
      return;
    }

    saveBomRecipe({
      name: bomName.trim(),
      finishedItemId: finished.id,
      finishedItemName: finished.name,
      outputQty: Math.max(0.1, Number(bomOutputQty) || 1),
      outputUnit: finished.unit,
      overheadCost: Math.max(0, Number(bomOverhead) || 0),
      components: validComps,
    });
    setNotice(`Saved BOM recipe "${bomName.trim()}".`);
    setBomName('');
  }

  function handleRunProduction(e: React.FormEvent) {
    e.preventDefault();
    clearMessages();
    const targetRecipeId = prodRecipeId || bomRecipes[0]?.id;
    if (!targetRecipeId) {
      setErrorMsg('Create or select a BOM recipe first.');
      return;
    }
    const entry = recordProductionEntry({
      recipeId: targetRecipeId,
      batchesProduced: Math.max(0.1, Number(prodBatches) || 1),
      godownId: prodGodownId,
      date: prodDate,
      note: prodNote,
    });
    if (!entry) {
      setErrorMsg('Unable to record production entry.');
      return;
    }
    setNotice(
      `Produced ${entry.outputQtyProduced} ${entry.outputUnit} of ${entry.finishedItemName} (Unit cost ${formatINR(entry.unitCostProduced)}). Raw materials deducted.`,
    );
    setProdNote('');
  }

  return (
    <div className="space-y-5">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Inventory, Multi-Unit, Godowns & Manufacturing
          </h2>
          <p className="text-xs text-slate-500 font-mono-num">
            {items.length} SKUs · {godowns.length} Godowns
            {canSeeCost ? ` · Stock Valuation: ${formatINR(totalStockCost)}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setStickerTarget(items[0] || null);
              setStickerModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Barcode className="w-4 h-4 text-[#0B2545]" />
            Barcode Generator
          </button>
          {canEditStock && (
            <button
              type="button"
              onClick={() => {
                clearMessages();
                setSubTab('bulk_edit');
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border whitespace-nowrap ${
                subTab === 'bulk_edit'
                  ? 'bg-[#0B2545] text-white border-[#0B2545]'
                  : 'text-[#0B2545] bg-white border-slate-200 hover:bg-slate-50'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4" />
              Bulk Item & Stock Edit
            </button>
          )}
          {canEditStock && (
            <button
              type="button"
              onClick={() => {
                setImportError('');
                setImportWarnings([]);
                setImportModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap"
            >
              <Upload className="w-4 h-4 text-emerald-700" />
              Import Items (Excel/CSV)
            </button>
          )}
          {canEditStock && (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#EA580C] rounded-lg hover:bg-orange-700 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Item
            </button>
          )}
        </div>
      </div>

      {/* Low-Stock Alert Strip */}
      {(lowStockItems.length > 0 || expiringSoonItems.length > 0) &&
        subTab !== 'alerts' && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <strong>Stock Alerts:</strong> {lowStockItems.length} item(s) below reorder threshold
                {expiringSoonItems.length > 0
                  ? ` · ${expiringSoonItems.length} item(s) expiring within 30 days`
                  : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSubTab('alerts')}
              className="px-3 py-1 font-semibold bg-amber-900 text-white rounded-md hover:bg-amber-950 whitespace-nowrap"
            >
              Review Alerts ({lowStockItems.length + expiringSoonItems.length})
            </button>
          </div>
        )}

      {/* Sub-view Workspace Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-1.5 flex items-center gap-1 overflow-x-auto">
        {(
          [
            { id: 'catalog', label: 'Catalog & Batches', icon: Boxes },
            ...(canEditStock
              ? [{ id: 'bulk_edit' as const, label: 'Bulk Item & Stock Edit', icon: FileSpreadsheet }]
              : []),
            { id: 'adjustments', label: 'Stock Adjustments', icon: ClipboardEdit },
            { id: 'godowns', label: 'Godowns & Transfers', icon: Warehouse },
            { id: 'bom', label: 'Manufacturing / BOM', icon: Factory },
            {
              id: 'alerts',
              label: `Low-Stock Alerts (${lowStockItems.length})`,
              icon: AlertTriangle,
            },
          ] as Array<{
            id: InventorySubTab;
            label: string;
            icon: React.ComponentType<{ className?: string }>;
          }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                clearMessages();
                setSubTab(tab.id);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-[#0B2545] text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs rounded-xl px-4 py-3 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-xl px-4 py-3">
          {errorMsg}
        </div>
      )}

      {/* TAB 1: CATALOG, BATCHES, MULTI-UNIT & SERIALS */}
      {subTab === 'catalog' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row gap-2 flex-1">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search item, alias, batch, barcode, or IMEI/serial..."
                  className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <select
                value={godownFilter}
                onChange={(e) => setGodownFilter(e.target.value)}
                aria-label="Filter Stock by Godown"
                className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-800"
              >
                <option value="all">All Godowns Combined</option>
                {godowns.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg flex-wrap">
              {[
                { id: 'all', label: 'All' },
                { id: 'low', label: 'Low Stock' },
                { id: 'expiring', label: 'Expiring Soon' },
                { id: 'multi_unit', label: 'Multi-Unit' },
                { id: 'serials', label: 'Serial / IMEI' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterMode(f.id as typeof filterMode)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                    filterMode === f.id ? 'bg-[#0B2545] text-white' : 'text-slate-600'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Vyapar-Style Mobile Item Cards (md:hidden) */}
          <div className="md:hidden space-y-2.5">
            {filtered.map((it) => {
              const qtyShown =
                godownFilter === 'all' ? it.stockQty : getItemGodownQty(it, godownFilter);
              const low = it.stockQty <= it.lowStockThreshold;
              const expSoon = isExpiringSoon(it.expiryDate);
              const hasConv = Boolean(it.secondaryUnit) && (it.conversionRate ?? 1) > 1;
              const secQty = hasConv ? round2(qtyShown * (it.conversionRate || 1)) : 0;
              const hasTert = Boolean(it.tertiaryUnit) && (it.tertiaryConversionRate ?? 1) > 1;
              const tertQty = hasTert ? round2(qtyShown * (it.tertiaryConversionRate || 1)) : 0;

              return (
                <article
                  key={it.id}
                  className="bg-white border border-slate-200 rounded-2xl p-3 space-y-2.5"
                >
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => openEdit(it, 'image')}
                      className="shrink-0 rounded-xl overflow-hidden border border-slate-200 bg-white"
                    >
                      <img
                        src={getProductImage(it)}
                        alt={it.name}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 object-cover"
                      />
                    </button>

                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{it.name}</p>
                      <p className="text-[11px] text-slate-500 font-mono-num truncate">
                        Sale {formatINR(it.retailPrice, 0)}
                        <span aria-hidden="true"> · </span>
                        W: {formatINR(it.wholesalePrice, 0)}
                        {canSeeCost ? ` · Cost ${formatINR(it.unitCost, 0)}` : ''}
                      </p>
                      <p
                        className={`text-[11px] font-mono-num mt-0.5 truncate ${
                          expSoon ? 'text-rose-700 font-semibold' : 'text-slate-400'
                        }`}
                      >
                        {it.barcode ? `${it.barcode} · ` : ''}MRP {formatINR(it.mrp, 0)}
                        {it.expiryDate ? ` · Exp ${it.expiryDate}` : ''}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={`text-sm font-mono-num font-bold inline-flex items-center gap-1 ${
                          low ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {low && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                        {qtyShown} {it.unit}
                      </p>
                      {(hasConv || hasTert) && (
                        <p className="text-[10px] font-mono-num text-slate-500">
                          {hasConv ? `${secQty} ${it.secondaryUnit}` : ''}
                          {hasConv && hasTert ? ' · ' : ''}
                          {hasTert ? `${tertQty} ${it.tertiaryUnit}` : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-1.5">
                    {canEditStock && (
                      <button
                        type="button"
                        onClick={() => {
                          setAdjItemId(it.id);
                          setSubTab('adjustments');
                        }}
                        className="h-9 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 active:bg-slate-100"
                      >
                        <ClipboardEdit className="w-3.5 h-3.5" />
                        <span>Adjust</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setStickerTarget(it);
                        setStickerModalOpen(true);
                      }}
                      className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 active:bg-slate-50"
                    >
                      <Barcode className="w-3.5 h-3.5" />
                      <span>Label</span>
                    </button>
                    {canEditStock && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEdit(it)}
                          className="h-9 px-2.5 rounded-lg border border-blue-200 bg-blue-50 text-[11px] font-semibold text-blue-700 inline-flex items-center gap-1 active:bg-blue-100"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteItem(it.id)}
                          aria-label={`Delete ${it.name}`}
                          className="w-9 h-9 rounded-lg text-slate-400 hover:text-rose-700 active:bg-rose-50 inline-flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
            {filtered.length === 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl py-8 text-center text-xs text-slate-400">
                No matching inventory items found.
              </div>
            )}
          </div>

          <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[960px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Item, Barcode & Aliases</th>
                    <th className="py-2.5 px-3">Batch, Mfg & Expiry</th>
                    <th className="py-2.5 px-3">Units / Conversion</th>
                    <th className="py-2.5 px-3 text-right">MRP</th>
                    <th className="py-2.5 px-3 text-right">Retail / W.Sale</th>
                    {canSeeCost && <th className="py-2.5 px-3 text-right">Cost</th>}
                    <th className="py-2.5 px-3 text-right">
                      {godownFilter === 'all' ? 'Total Stock' : 'Godown Stock'}
                    </th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map((it) => {
                    const qtyShown =
                      godownFilter === 'all' ? it.stockQty : getItemGodownQty(it, godownFilter);
                    const low = it.stockQty <= it.lowStockThreshold;
                    const expSoon = isExpiringSoon(it.expiryDate);
                    const hasConv = Boolean(it.secondaryUnit) && (it.conversionRate ?? 1) > 1;
                    const secQty = hasConv ? round2(qtyShown * (it.conversionRate || 1)) : 0;
                    const hasTert = Boolean(it.tertiaryUnit) && (it.tertiaryConversionRate ?? 1) > 1;
                    const tertQty = hasTert ? round2(qtyShown * (it.tertiaryConversionRate || 1)) : 0;

                    return (
                      <tr key={it.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => openEdit(it, 'image')}
                              title="Click to paste or upload item image"
                              className="shrink-0 rounded-lg overflow-hidden border border-slate-200 bg-white hover:ring-2 hover:ring-[#0078FF] transition-all"
                            >
                              <img
                                src={getProductImage(it)}
                                alt={it.name}
                                referrerPolicy="no-referrer"
                                className="w-10 h-10 object-cover"
                              />
                            </button>
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900">{it.name}</p>
                              <p className="text-xs text-slate-500 font-mono-num">
                                {it.barcode ? `${it.barcode} · ` : ''}HSN {it.hsnCode} ({it.gstRate}%)
                                {it.aliases ? ` · ${it.aliases}` : ''}
                              </p>
                              {it.serialNumbers && it.serialNumbers.length > 0 && (
                                <p className="text-[11px] text-[#0B2545] font-mono-num mt-0.5">
                                  Serials ({it.serialNumbers.length}):{' '}
                                  {it.serialNumbers.slice(0, 2).join(', ')}
                                  {it.serialNumbers.length > 2
                                    ? ` +${it.serialNumbers.length - 2}`
                                    : ''}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs font-mono-num">
                          <p className="text-slate-800">{it.batchNo}</p>
                          {it.mfgDate && (
                            <p className="text-[11px] text-slate-400">Mfg: {it.mfgDate}</p>
                          )}
                          <p className={expSoon ? 'text-rose-700 font-semibold' : 'text-slate-500'}>
                            Exp: {it.expiryDate}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-xs font-mono-num">
                          <p className="font-semibold text-slate-800">{it.unit}</p>
                          {hasConv || hasTert ? (
                            <div className="space-y-0.5 text-[11px] text-[#0B2545]">
                              {hasConv && (
                                <p>
                                  1 {it.unit} = {it.conversionRate} {it.secondaryUnit} (
                                  {formatINR(it.retailPrice / (it.conversionRate || 1))}/
                                  {it.secondaryUnit})
                                </p>
                              )}
                              {hasTert && (
                                <p>
                                  1 {it.unit} = {it.tertiaryConversionRate} {it.tertiaryUnit} (
                                  {formatINR(it.retailPrice / (it.tertiaryConversionRate || 1))}/
                                  {it.tertiaryUnit})
                                </p>
                              )}
                            </div>
                          ) : (
                            <p className="text-[11px] text-slate-400">Single unit</p>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-slate-500">
                          {formatINR(it.mrp, 0)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num">
                          <span className="font-semibold text-slate-900">
                            {formatINR(it.retailPrice, 0)}
                          </span>
                          <span className="text-xs text-slate-500 block">
                            W: {formatINR(it.wholesalePrice, 0)}
                          </span>
                        </td>
                        {canSeeCost && (
                          <td className="py-3 px-3 text-right font-mono-num text-slate-600">
                            {formatINR(it.unitCost)}
                          </td>
                        )}
                        <td className="py-3 px-3 text-right font-mono-num">
                          <span
                            className={
                              low
                                ? 'text-rose-700 font-bold inline-flex items-center gap-1'
                                : 'text-slate-900 font-semibold'
                            }
                          >
                            {low && <AlertTriangle className="w-3.5 h-3.5" />}
                            {qtyShown} {it.unit}
                          </span>
                          {hasConv && (
                            <span className="text-[11px] text-slate-500 block">
                              = {secQty} {it.secondaryUnit}
                            </span>
                          )}
                          {hasTert && (
                            <span className="text-[11px] text-slate-500 block">
                              = {tertQty} {it.tertiaryUnit}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1">
                            {canEditStock && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjItemId(it.id);
                                  setSubTab('adjustments');
                                }}
                                title="Manual Stock Adjustment"
                                className="p-1.5 text-slate-600 hover:text-orange-700 hover:bg-orange-50 rounded-lg"
                              >
                                <ClipboardEdit className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setStickerTarget(it);
                                setStickerModalOpen(true);
                              }}
                              title="Print Barcode Labels"
                              className="p-1.5 text-slate-600 hover:text-[#0B2545] hover:bg-slate-100 rounded-lg"
                            >
                              <Barcode className="w-4 h-4" />
                            </button>
                            {canEditStock && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEdit(it)}
                                  title="Edit Item & Units"
                                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteItem(it.id)}
                                  title="Delete Item"
                                  className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={canSeeCost ? 8 : 7} className="py-8 text-center text-xs text-slate-400">
                        No matching inventory items found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1B: BULK ITEM & STOCK EDITOR */}
      {subTab === 'bulk_edit' && canEditStock && (
        <BulkItemStockEditor
          items={items}
          godowns={godowns}
          defaultGodownId={defaultGodownId}
          canSeeCost={canSeeCost}
          onSaveBulk={bulkUpdateItemsAndStock}
          onSavedNotice={(msg) => {
            clearMessages();
            setNotice(msg);
          }}
        />
      )}

      {/* TAB 2: MANUAL STOCK ADJUSTMENTS (DAMAGED / EXPIRED / LOST / AUDIT) */}
      {subTab === 'adjustments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleAdjustmentSubmit}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit"
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Record Manual Stock Adjustment
              </h3>
              <p className="text-xs text-slate-500">
                Deduct damaged, expired, or lost goods, or record physical audit counts
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-600 mb-1">Inventory Item</label>
                <select
                  value={adjItemId}
                  onChange={(e) => setAdjItemId(e.target.value)}
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
                >
                  {items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name} (Stock: {it.stockQty} {it.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Godown</label>
                  <select
                    value={adjGodownId}
                    onChange={(e) => setAdjGodownId(e.target.value)}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {godowns.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-600 mb-1">Reason</label>
                  <select
                    value={adjReason}
                    onChange={(e) => {
                      const nextReason = e.target.value as StockAdjustmentReason;
                      setAdjReason(nextReason);
                      const meta = ADJUSTMENT_REASONS.find((r) => r.id === nextReason);
                      if (meta) setAdjDirection(meta.sign < 0 ? 'deduct' : 'add');
                    }}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {ADJUSTMENT_REASONS.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Action</label>
                  <div className="flex p-0.5 bg-slate-100 rounded-lg h-9">
                    <button
                      type="button"
                      onClick={() => setAdjDirection('deduct')}
                      className={`flex-1 rounded text-[11px] font-semibold ${
                        adjDirection === 'deduct'
                          ? 'bg-rose-600 text-white'
                          : 'text-slate-600'
                      }`}
                    >
                      Deduct
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdjDirection('add')}
                      className={`flex-1 rounded text-[11px] font-semibold ${
                        adjDirection === 'add'
                          ? 'bg-emerald-700 text-white'
                          : 'text-slate-600'
                      }`}
                    >
                      Add
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Quantity</label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={adjQty}
                    onChange={(e) => setAdjQty(e.target.value)}
                    className="w-full h-9 px-2.5 font-mono-num border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Date</label>
                  <input
                    type="date"
                    value={adjDate}
                    onChange={(e) => setAdjDate(e.target.value)}
                    className="w-full h-9 px-2 font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-600 mb-1">
                  IMEI / Serial # (Optional)
                </label>
                <input
                  type="text"
                  value={adjSerial}
                  onChange={(e) => setAdjSerial(e.target.value)}
                  placeholder="Enter serial number to add/remove..."
                  className="w-full h-9 px-2.5 font-mono-num border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-600 mb-1">Note / Remarks</label>
                <input
                  type="text"
                  value={adjNote}
                  onChange={(e) => setAdjNote(e.target.value)}
                  placeholder="e.g. Rat damage in storeroom / shelf breakage"
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 text-xs font-semibold text-white bg-[#EA580C] hover:bg-orange-700 rounded-lg"
            >
              Save Stock Adjustment
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Stock Adjustment Audit Trail ({stockAdjustments.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-semibold">Date</th>
                    <th className="text-left px-3 py-2.5 font-semibold">Item & Godown</th>
                    <th className="text-left px-3 py-2.5 font-semibold">Reason</th>
                    <th className="text-right px-3 py-2.5 font-semibold">Change</th>
                    <th className="text-right px-4 py-2.5 font-semibold">New Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stockAdjustments.map((adj) => (
                    <tr key={adj.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono-num text-slate-600">{adj.date}</td>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-slate-900">{adj.itemName}</p>
                        <p className="text-[11px] text-slate-500">
                          {adj.godownName} · {adj.note}
                          {adj.serialNo ? ` · S/N ${adj.serialNo}` : ''}
                        </p>
                      </td>
                      <td className="px-3 py-2.5 capitalize font-medium text-slate-700">
                        {adj.reason}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono-num font-bold ${
                          adj.qtyDelta < 0 ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {adj.qtyDelta > 0 ? '+' : ''}
                        {adj.qtyDelta}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono-num font-semibold text-slate-900">
                        {adj.newQty}
                      </td>
                    </tr>
                  ))}
                  {stockAdjustments.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        No manual stock adjustments recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MULTI-GODOWN & INTER-GODOWN STORE TRANSFERS */}
      {subTab === 'godowns' && (
        <div className="space-y-5">
          {/* Godown Summary Cards + Add Godown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-3">
              {godowns.map((g) => {
                const gdnUnits = items.reduce((s, it) => s + getItemGodownQty(it, g.id), 0);
                const gdnValue = items.reduce(
                  (s, it) => s + Math.max(0, getItemGodownQty(it, g.id)) * it.unitCost,
                  0,
                );
                return (
                  <div
                    key={g.id}
                    className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono-num font-bold text-[#0B2545]">{g.code}</span>
                      <span className="text-slate-400">
                        {g.isDefault ? 'Default POS' : 'Warehouse'}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900">{g.name}</p>
                    <p className="text-[11px] text-slate-500">{g.location}</p>
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs font-mono-num">
                      <span className="text-slate-600">{round2(gdnUnits)} units</span>
                      <span className="font-bold text-slate-900">
                        {canSeeCost ? formatINR(gdnValue, 0) : 'Stocked'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleAddGodown}
              className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-2.5 text-xs"
            >
              <p className="font-semibold text-slate-900">Add New Warehouse / Godown</p>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={newGdnName}
                  onChange={(e) => setNewGdnName(e.target.value)}
                  placeholder="Godown Name"
                  className="col-span-2 h-8 px-2.5 border border-slate-300 rounded-lg"
                  required
                />
                <input
                  type="text"
                  value={newGdnCode}
                  onChange={(e) => setNewGdnCode(e.target.value.toUpperCase())}
                  placeholder="Code"
                  maxLength={8}
                  className="h-8 px-2 font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newGdnLoc}
                  onChange={(e) => setNewGdnLoc(e.target.value)}
                  placeholder="Location / Floor"
                  className="flex-1 h-8 px-2.5 border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  className="px-3 h-8 font-semibold text-white bg-[#0B2545] hover:bg-slate-800 rounded-lg whitespace-nowrap"
                >
                  + Add
                </button>
              </div>
            </form>
          </div>

          {/* Transfer Form + History */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={handleTransferSubmit}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3.5 text-xs h-fit"
            >
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-[#EA580C]" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Inter-Godown Stock Transfer
                </h3>
              </div>

              <div>
                <label className="block font-medium text-slate-600 mb-1">Select Item</label>
                <select
                  value={trfItemId}
                  onChange={(e) => setTrfItemId(e.target.value)}
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
                >
                  {items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name} (Total: {it.stockQty} {it.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">From Godown</label>
                  <select
                    value={trfFromId}
                    onChange={(e) => setTrfFromId(e.target.value)}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {godowns.map((g) => {
                      const selItem = items.find((i) => i.id === trfItemId);
                      const avail = selItem ? getItemGodownQty(selItem, g.id) : 0;
                      return (
                        <option key={g.id} value={g.id}>
                          {g.name} ({avail})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-600 mb-1">To Godown</label>
                  <select
                    value={trfToId}
                    onChange={(e) => setTrfToId(e.target.value)}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {godowns.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Transfer Qty</label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={trfQty}
                    onChange={(e) => setTrfQty(e.target.value)}
                    className="w-full h-9 px-2.5 font-mono-num border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Date</label>
                  <input
                    type="date"
                    value={trfDate}
                    onChange={(e) => setTrfDate(e.target.value)}
                    className="w-full h-9 px-2.5 font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-600 mb-1">Transfer Note</label>
                <input
                  type="text"
                  value={trfNote}
                  onChange={(e) => setTrfNote(e.target.value)}
                  placeholder="e.g. Shelf restocking before evening rush"
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 text-xs font-semibold text-white bg-[#EA580C] hover:bg-orange-700 rounded-lg"
              >
                Transfer Stock Now
              </button>
            </form>

            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Godown-Wise Item Stock Matrix
                  </h3>
                </div>
                <div className="overflow-x-auto max-h-64">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                      <tr>
                        <th className="text-left px-4 py-2 font-semibold">Item</th>
                        {godowns.map((g) => (
                          <th key={g.id} className="text-right px-3 py-2 font-semibold">
                            {g.code}
                          </th>
                        ))}
                        <th className="text-right px-4 py-2 font-semibold">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono-num">
                      {items.map((it) => (
                        <tr key={it.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2 font-sans font-medium text-slate-900">
                            {it.name}
                          </td>
                          {godowns.map((g) => (
                            <td key={g.id} className="px-3 py-2 text-right text-slate-700">
                              {getItemGodownQty(it, g.id)}
                            </td>
                          ))}
                          <td className="px-4 py-2 text-right font-bold text-[#0B2545]">
                            {it.stockQty} {it.unit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Recent Stock Transfers ({stockTransfers.length})
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="text-left px-4 py-2 font-semibold">Date</th>
                        <th className="text-left px-3 py-2 font-semibold">Item</th>
                        <th className="text-left px-3 py-2 font-semibold">Route</th>
                        <th className="text-right px-4 py-2 font-semibold">Qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {stockTransfers.map((tr) => (
                        <tr key={tr.id}>
                          <td className="px-4 py-2 font-mono-num text-slate-600">{tr.date}</td>
                          <td className="px-3 py-2 font-medium text-slate-900">{tr.itemName}</td>
                          <td className="px-3 py-2 text-slate-600">
                            {tr.fromGodownName} → {tr.toGodownName}
                          </td>
                          <td className="px-4 py-2 text-right font-mono-num font-semibold text-[#0B2545]">
                            {tr.qty} {tr.unit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: MANUFACTURING / BILL OF MATERIALS (BOM) */}
      {subTab === 'bom' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Run Production Form */}
            <form
              onSubmit={handleRunProduction}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3.5 text-xs h-fit"
            >
              <div className="flex items-center gap-2">
                <Factory className="w-4 h-4 text-[#EA580C]" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Record Manufacturing / Production Entry
                </h3>
              </div>
              <p className="text-slate-500">
                Consumes raw material stock per BOM recipe and adds finished goods with updated weighted-average cost.
              </p>

              <div>
                <label className="block font-medium text-slate-600 mb-1">BOM Recipe</label>
                <select
                  value={prodRecipeId || bomRecipes[0]?.id || ''}
                  onChange={(e) => setProdRecipeId(e.target.value)}
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
                >
                  {bomRecipes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} → {r.outputQty} {r.outputUnit} {r.finishedItemName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Batches</label>
                  <input
                    type="number"
                    min="0.1"
                    step="any"
                    value={prodBatches}
                    onChange={(e) => setProdBatches(e.target.value)}
                    className="w-full h-9 px-2.5 font-mono-num border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Godown</label>
                  <select
                    value={prodGodownId}
                    onChange={(e) => setProdGodownId(e.target.value)}
                    className="w-full h-9 px-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {godowns.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.code}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Date</label>
                  <input
                    type="date"
                    value={prodDate}
                    onChange={(e) => setProdDate(e.target.value)}
                    className="w-full h-9 px-2 font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-600 mb-1">Production Note</label>
                <input
                  type="text"
                  value={prodNote}
                  onChange={(e) => setProdNote(e.target.value)}
                  placeholder="Batch run remarks..."
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={bomRecipes.length === 0}
                className="w-full py-2.5 text-xs font-semibold text-white bg-[#EA580C] hover:bg-orange-700 rounded-lg disabled:opacity-40"
              >
                Consume Raw Materials & Produce Stock
              </button>
            </form>

            {/* Create New BOM Recipe */}
            <form
              onSubmit={handleSaveBom}
              className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3.5 text-xs"
            >
              <h3 className="text-sm font-semibold text-slate-900">Create Bill of Materials (BOM) Recipe</h3>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-5">
                  <label className="block font-medium text-slate-600 mb-1">Recipe / Bundle Name</label>
                  <input
                    type="text"
                    value={bomName}
                    onChange={(e) => setBomName(e.target.value)}
                    placeholder="e.g. 5kg Festive Atta + Dal Kit"
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block font-medium text-slate-600 mb-1">Finished Goods Item</label>
                  <select
                    value={bomFinishedId}
                    onChange={(e) => setBomFinishedId(e.target.value)}
                    className="w-full h-9 px-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} ({it.unit})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-3 grid grid-cols-2 gap-1.5">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Output Qty</label>
                    <input
                      type="number"
                      min="0.1"
                      step="any"
                      value={bomOutputQty}
                      onChange={(e) => setBomOutputQty(e.target.value)}
                      className="w-full h-9 px-2 font-mono-num border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Overhead ₹</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={bomOverhead}
                      onChange={(e) => setBomOverhead(e.target.value)}
                      className="w-full h-9 px-2 font-mono-num border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">Raw Material Ingredients</span>
                  <button
                    type="button"
                    onClick={() =>
                      setBomComps((prev) => [...prev, { itemId: items[0]?.id || '', qty: 1 }])
                    }
                    className="text-orange-700 font-semibold hover:underline"
                  >
                    + Add Ingredient
                  </button>
                </div>
                {bomComps.map((c, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={c.itemId}
                      onChange={(e) =>
                        setBomComps((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, itemId: e.target.value } : row)),
                        )
                      }
                      className="flex-1 h-8 px-2 border border-slate-300 rounded-lg bg-white"
                    >
                      {items.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.name} (Stock: {it.stockQty} {it.unit})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      value={c.qty}
                      onChange={(e) =>
                        setBomComps((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, qty: Number(e.target.value) || 0 } : row,
                          ),
                        )
                      }
                      className="w-24 h-8 px-2 text-right font-mono-num border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setBomComps((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))
                      }
                      className="p-1 text-slate-400 hover:text-rose-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0B2545] hover:bg-slate-800 rounded-lg"
              >
                Save BOM Recipe
              </button>
            </form>
          </div>

          {/* Active BOM Recipes + Production History */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Saved BOM Recipes ({bomRecipes.length})
              </h3>
              <div className="divide-y divide-slate-100">
                {bomRecipes.map((r) => {
                  const rmCost = round2(
                    r.components.reduce((s, comp) => {
                      const it = items.find((i) => i.id === comp.itemId);
                      return s + comp.qty * (it?.unitCost ?? 0);
                    }, 0),
                  );
                  const totalCost = round2(rmCost + (r.overheadCost || 0));
                  return (
                    <div key={r.id} className="py-3 space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-slate-900">{r.name}</p>
                        <button
                          type="button"
                          onClick={() => deleteBomRecipe(r.id)}
                          className="text-rose-700 hover:underline text-[11px]"
                        >
                          Remove
                        </button>
                      </div>
                      <p className="text-slate-600">
                        Produces:{' '}
                        <span className="font-mono-num font-semibold text-[#0B2545]">
                          {r.outputQty} {r.outputUnit}
                        </span>{' '}
                        {r.finishedItemName} · Est. Unit Cost:{' '}
                        <span className="font-mono-num font-semibold">
                          {formatINR(r.outputQty > 0 ? totalCost / r.outputQty : 0)}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Materials: {r.components.map((c) => `${c.qty} ${c.unit} ${c.itemName}`).join(' + ')}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">
                  Production History ({productionEntries.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="text-left px-4 py-2 font-semibold">Date</th>
                      <th className="text-left px-3 py-2 font-semibold">Finished Item</th>
                      <th className="text-right px-3 py-2 font-semibold">Produced</th>
                      <th className="text-right px-4 py-2 font-semibold">Unit Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {productionEntries.map((pe) => (
                      <tr key={pe.id}>
                        <td className="px-4 py-2 font-mono-num text-slate-600">{pe.date}</td>
                        <td className="px-3 py-2 font-medium text-slate-900">
                          {pe.finishedItemName}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num font-semibold text-emerald-700">
                          +{pe.outputQtyProduced} {pe.outputUnit}
                        </td>
                        <td className="px-4 py-2 text-right font-mono-num text-slate-800">
                          {formatINR(pe.unitCostProduced)}
                        </td>
                      </tr>
                    ))}
                    {productionEntries.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-400">
                          No production runs recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: LOW-STOCK & EXPIRY ALERTS */}
      {subTab === 'alerts' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Automated Reorder & Expiry Alerts ({lowStockItems.length} Low Stock ·{' '}
                {expiringSoonItems.length} Expiring Soon)
              </h3>
              <p className="text-xs text-slate-500">
                Items below minimum reorder threshold or expiring within 30 days
              </p>
            </div>
            {onNavigateToPurchase && (
              <button
                type="button"
                onClick={onNavigateToPurchase}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B2545] hover:bg-slate-800 rounded-lg"
              >
                <PackagePlus className="w-4 h-4" />
                Open Purchase Order / Entry
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="text-left px-4 py-2.5 font-semibold">Item</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Alert Status</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Current Stock</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Min Threshold</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Suggested Reorder</th>
                  <th className="text-right px-4 py-2.5 font-semibold">Quick Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items
                  .filter((it) => it.stockQty <= it.lowStockThreshold || isExpiringSoon(it.expiryDate))
                  .map((it) => {
                    const isLow = it.stockQty <= it.lowStockThreshold;
                    const expSoon = isExpiringSoon(it.expiryDate);
                    const suggestedOrder = Math.max(
                      10,
                      Math.ceil(it.lowStockThreshold * 2 - it.stockQty),
                    );
                    return (
                      <tr key={it.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{it.name}</p>
                          <p className="text-[11px] font-mono-num text-slate-500">
                            Batch {it.batchNo} · Exp {it.expiryDate}
                          </p>
                        </td>
                        <td className="px-3 py-3 font-medium">
                          {isLow && (
                            <span className="text-rose-700 block">
                              Low Stock (Short {round2(Math.max(0, it.lowStockThreshold - it.stockQty))}{' '}
                              {it.unit})
                            </span>
                          )}
                          {expSoon && (
                            <span className="text-amber-700 block">
                              Expiring Soon ({it.expiryDate})
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-mono-num font-bold text-rose-700">
                          {it.stockQty} {it.unit}
                        </td>
                        <td className="px-3 py-3 text-right font-mono-num text-slate-600">
                          {it.lowStockThreshold} {it.unit}
                        </td>
                        <td className="px-3 py-3 text-right font-mono-num font-semibold text-[#0B2545]">
                          {isLow ? `${suggestedOrder} ${it.unit}` : '—'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {isLow && (
                              <button
                                type="button"
                                onClick={() => {
                                  const res = recordStockAdjustment({
                                    itemId: it.id,
                                    godownId: defaultGodownId,
                                    reason: 'opening',
                                    qtyDelta: suggestedOrder,
                                    note: `Quick restock +${suggestedOrder} ${it.unit}`,
                                    date: todayISO(),
                                  });
                                  if (res) {
                                    setNotice(
                                      `Restocked ${it.name} (+${suggestedOrder} ${it.unit}). New total: ${res.newQty}.`,
                                    );
                                  }
                                }}
                                className="px-2.5 py-1 font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded"
                              >
                                + Restock {suggestedOrder}
                              </button>
                            )}
                            {expSoon && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjItemId(it.id);
                                  setAdjReason('expired');
                                  setAdjDirection('deduct');
                                  setSubTab('adjustments');
                                }}
                                className="px-2.5 py-1 font-semibold border border-rose-200 text-rose-700 hover:bg-rose-50 rounded"
                              >
                                Write-off Expired
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Vyapar-style Add / Edit Item Modal */}
      <AddItemModal
        open={modalOpen}
        editingItem={editing}
        initialTab={modalInitialTab}
        canSeeCost={canSeeCost}
        onClose={() => setModalOpen(false)}
        onSaveItem={saveItem}
        onSaved={(_, itemName) =>
          setNotice(`${editing ? 'Updated' : 'Added'} "${itemName}" in inventory.`)
        }
      />

      <BarcodeStickersModal
        open={stickerModalOpen}
        onClose={() => setStickerModalOpen(false)}
        items={items}
        initialItem={stickerTarget}
        shopName={shop.name}
        onSaveCustomBarcode={(targetItem, newCode) => {
          const { id, ...rest } = targetItem;
          saveItem({ ...rest, barcode: newCode }, id);
        }}
      />

      {/* Bulk Import More Items Modal (Excel/CSV Upload or Multi-Line Paste) */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Import More Items into Inventory
                </h3>
                <p className="text-[11px] text-slate-500">
                  Upload any Excel / CSV / Vyapar sheet or paste multiple rows at once
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200/60"
                aria-label="Close import modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                <button
                  type="button"
                  onClick={() => {
                    setImportError('');
                    setImportMode('file');
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    importMode === 'file' ? 'bg-[#0B2545] text-white' : 'text-slate-600'
                  }`}
                >
                  Upload Excel / CSV File
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportError('');
                    setImportMode('paste');
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    importMode === 'paste' ? 'bg-[#0B2545] text-white' : 'text-slate-600'
                  }`}
                >
                  Quick Paste Multiple Items
                </button>
              </div>

              {importMode === 'file' ? (
                <div className="space-y-3">
                  <div className="p-4 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50/70 text-center space-y-3">
                    <FileSpreadsheet className="w-8 h-8 text-emerald-700 mx-auto" />
                    <div className="space-y-1">
                      <p className="font-semibold text-slate-900">
                        Select .xlsx, .xls, .csv, .tsv, or .ods spreadsheet
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Automatically detects headers across sheets (even with company title rows above the table). Existing item names update rates & stock; new names are added cleanly.
                      </p>
                    </div>
                    <input
                      ref={importFileRef}
                      type="file"
                      accept=".xlsx,.xls,.csv,.tsv,.ods,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                      onChange={handleInventoryFileImport}
                      className="hidden"
                    />
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => importFileRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#0B2545] hover:bg-[#133863] rounded-lg"
                      >
                        <Upload className="w-4 h-4" />
                        Choose File & Import
                      </button>
                      <button
                        type="button"
                        onClick={downloadItemsExcelTemplate}
                        className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                      >
                        <Download className="w-4 h-4" />
                        Download Template
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-[11px] text-slate-600">
                    Paste rows directly from Excel / Google Sheets (with or without headers), or enter one item per line as:{' '}
                    <span className="font-mono-num font-semibold text-slate-900">
                      Item Name, Sale Price, Stock Qty, Unit, MRP
                    </span>
                  </p>
                  <textarea
                    rows={7}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder={`Tata Salt 1Kg, 28, 50, PACK, 30\nAashirvaad Atta 5Kg, 225, 20, BAG, 240\nParle-G 100g, 10, 120, PCS, 10`}
                    className="w-full p-3 text-xs font-mono-num border border-slate-300 rounded-xl focus:outline-none focus:border-[#0B2545]"
                  />
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-slate-500 font-mono-num">
                      {pastePreview.items.length} ready to import
                    </span>
                    <button
                      type="button"
                      disabled={pastePreview.items.length === 0}
                      onClick={handlePasteImportSubmit}
                      className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#EA580C] hover:bg-orange-700 rounded-lg disabled:opacity-40"
                    >
                      <Upload className="w-4 h-4" />
                      Import {pastePreview.items.length || 0} Item(s)
                    </button>
                  </div>
                </div>
              )}

              {importError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-3 text-[11px]">
                  {importError}
                </div>
              )}

              {importWarnings.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-[11px] text-amber-900 space-y-1 max-h-28 overflow-y-auto">
                  {importWarnings.map((w, idx) => (
                    <p key={idx}>{w}</p>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
