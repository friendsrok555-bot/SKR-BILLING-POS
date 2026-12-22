import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { BillingUnitMode, Godown, InventoryItem, UnitType } from '../types/pos';
import { BulkItemPatch, usePosStore } from '../contexts/PosStoreContext';
import { formatINR, getAllUnits, round2 } from '../utils/posMath';

interface DraftRow {
  name: string;
  unit: UnitType;
  secondaryUnit: UnitType | '';
  conversionRate: string;
  tertiaryUnit: UnitType | '';
  tertiaryConversionRate: string;
  mrp: string;
  retailPrice: string;
  wholesalePrice: string;
  unitCost: string;
  stockQty: string;
  stockUnitMode: BillingUnitMode;
  lowStockThreshold: string;
}

type MassActionType =
  | 'retail_pct_inc'
  | 'retail_pct_dec'
  | 'retail_add'
  | 'retail_set'
  | 'wholesale_pct_inc'
  | 'wholesale_set'
  | 'mrp_set'
  | 'stock_add'
  | 'stock_deduct'
  | 'stock_set'
  | 'unit_set'
  | 'secondary_unit_set'
  | 'tertiary_unit_set'
  | 'threshold_set';

interface BulkItemStockEditorProps {
  items: InventoryItem[];
  godowns: Godown[];
  defaultGodownId: string;
  canSeeCost: boolean;
  onSaveBulk: (
    patches: BulkItemPatch[],
    reasonNote?: string,
  ) => { updatedCount: number; stockChangedCount: number };
  onSavedNotice: (msg: string) => void;
}

function getGodownQty(it: InventoryItem, godownId: string, defaultGodownId: string): number {
  if (it.godownStock && godownId in it.godownStock) {
    return round2(it.godownStock[godownId] ?? 0);
  }
  return godownId === defaultGodownId ? round2(it.stockQty) : 0;
}

function getDraftStockFactor(draft: DraftRow): number {
  if (draft.stockUnitMode === 'secondary' && draft.secondaryUnit) {
    const r = Number(draft.conversionRate) || 0;
    return r > 0 ? r : 1;
  }
  if (draft.stockUnitMode === 'tertiary' && draft.tertiaryUnit) {
    const r = Number(draft.tertiaryConversionRate) || 0;
    return r > 0 ? r : 1;
  }
  return 1;
}

function getDraftPrimaryQty(draft: DraftRow): number {
  const entered = Math.max(0, Number(draft.stockQty) || 0);
  const factor = getDraftStockFactor(draft);
  return round2(entered / factor);
}

function getDraftStockUnitLabel(draft: DraftRow): string {
  if (draft.stockUnitMode === 'secondary' && draft.secondaryUnit) return draft.secondaryUnit;
  if (draft.stockUnitMode === 'tertiary' && draft.tertiaryUnit) return draft.tertiaryUnit;
  return draft.unit;
}

function itemToDraft(
  it: InventoryItem,
  targetGodownId: string,
  defaultGodownId: string,
): DraftRow {
  return {
    name: it.name,
    unit: it.unit,
    secondaryUnit: it.secondaryUnit || '',
    conversionRate: it.secondaryUnit && it.conversionRate ? String(it.conversionRate) : '',
    tertiaryUnit: it.tertiaryUnit || '',
    tertiaryConversionRate:
      it.tertiaryUnit && it.tertiaryConversionRate ? String(it.tertiaryConversionRate) : '',
    mrp: String(it.mrp),
    retailPrice: String(it.retailPrice),
    wholesalePrice: String(it.wholesalePrice),
    unitCost: String(it.unitCost),
    stockQty: String(getGodownQty(it, targetGodownId, defaultGodownId)),
    stockUnitMode: 'primary',
    lowStockThreshold: String(it.lowStockThreshold),
  };
}

function isRowModified(
  it: InventoryItem,
  draft: DraftRow | undefined,
  targetGodownId: string,
  defaultGodownId: string,
): boolean {
  if (!draft) return false;
  const baseQty = getGodownQty(it, targetGodownId, defaultGodownId);
  const baseSecUnit = it.secondaryUnit || '';
  const baseSecRate = baseSecUnit && it.conversionRate ? round2(it.conversionRate) : 0;
  const draftSecRate = draft.secondaryUnit ? round2(Math.max(0, Number(draft.conversionRate) || 0)) : 0;
  const baseTertUnit = it.tertiaryUnit || '';
  const baseTertRate =
    baseTertUnit && it.tertiaryConversionRate ? round2(it.tertiaryConversionRate) : 0;
  const draftTertRate = draft.tertiaryUnit
    ? round2(Math.max(0, Number(draft.tertiaryConversionRate) || 0))
    : 0;
  return (
    draft.name.trim() !== it.name.trim() ||
    draft.unit !== it.unit ||
    draft.secondaryUnit !== baseSecUnit ||
    draftSecRate !== baseSecRate ||
    draft.tertiaryUnit !== baseTertUnit ||
    draftTertRate !== baseTertRate ||
    round2(Number(draft.mrp) || 0) !== round2(it.mrp) ||
    round2(Number(draft.retailPrice) || 0) !== round2(it.retailPrice) ||
    round2(Number(draft.wholesalePrice) || 0) !== round2(it.wholesalePrice) ||
    round2(Number(draft.unitCost) || 0) !== round2(it.unitCost) ||
    getDraftPrimaryQty(draft) !== baseQty ||
    round2(Math.max(0, Number(draft.lowStockThreshold) || 0)) !== round2(it.lowStockThreshold)
  );
}

export function BulkItemStockEditor({
  items,
  godowns,
  defaultGodownId,
  canSeeCost,
  onSaveBulk,
  onSavedNotice,
}: BulkItemStockEditorProps) {
  const { dbState } = usePosStore();
  const allUnitsForBulk = useMemo(
    () => getAllUnits(dbState.shop.customUnits),
    [dbState.shop.customUnits],
  );
  const [targetGodownId, setTargetGodownId] = useState<string>(defaultGodownId);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'low' | 'zero' | 'modified'>('all');
  const [drafts, setDrafts] = useState<Record<string, DraftRow>>({});
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [auditNote, setAuditNote] = useState('');

  // Mass apply toolbar state
  const [massAction, setMassAction] = useState<MassActionType>('retail_pct_inc');
  const [massValue, setMassValue] = useState('5');
  const [massUnit, setMassUnit] = useState<UnitType | ''>('PCS');

  const modifiedIds = useMemo(() => {
    const out = new Set<string>();
    for (const it of items) {
      if (isRowModified(it, drafts[it.id], targetGodownId, defaultGodownId)) {
        out.add(it.id);
      }
    }
    return out;
  }, [items, drafts, targetGodownId, defaultGodownId]);

  const stockChangedCount = useMemo(() => {
    let count = 0;
    for (const it of items) {
      const d = drafts[it.id];
      if (!d) continue;
      const baseQty = getGodownQty(it, targetGodownId, defaultGodownId);
      const nextQty = getDraftPrimaryQty(d);
      if (nextQty !== baseQty) count += 1;
    }
    return count;
  }, [items, drafts, targetGodownId, defaultGodownId]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      const gdnQty = getGodownQty(it, targetGodownId, defaultGodownId);
      if (statusFilter === 'low' && it.stockQty > it.lowStockThreshold) return false;
      if (statusFilter === 'zero' && gdnQty > 0) return false;
      if (statusFilter === 'modified' && !modifiedIds.has(it.id)) return false;

      if (q) {
        return (
          it.name.toLowerCase().includes(q) ||
          it.barcode.toLowerCase().includes(q) ||
          it.sku.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, search, statusFilter, targetGodownId, defaultGodownId, modifiedIds]);

  function getRowDraft(it: InventoryItem): DraftRow {
    return drafts[it.id] || itemToDraft(it, targetGodownId, defaultGodownId);
  }

  function updateCell<K extends keyof DraftRow>(it: InventoryItem, field: K, value: DraftRow[K]) {
    const base = drafts[it.id] || itemToDraft(it, targetGodownId, defaultGodownId);
    const updatedRow: DraftRow = {
      ...base,
      [field]: value,
    };
    if (field === 'secondaryUnit' && value === '') {
      if (base.stockUnitMode === 'secondary') {
        const primaryVal = getDraftPrimaryQty(base);
        updatedRow.stockUnitMode = 'primary';
        updatedRow.stockQty = String(primaryVal);
      }
      updatedRow.conversionRate = '';
    }
    if (field === 'tertiaryUnit' && value === '') {
      if (base.stockUnitMode === 'tertiary') {
        const primaryVal = getDraftPrimaryQty(base);
        updatedRow.stockUnitMode = 'primary';
        updatedRow.stockQty = String(primaryVal);
      }
      updatedRow.tertiaryConversionRate = '';
    }
    setDrafts((prev) => ({
      ...prev,
      [it.id]: updatedRow,
    }));
    // Auto-tick checkbox when editing a row; untick if reverted back to original values
    const dirty = isRowModified(it, updatedRow, targetGodownId, defaultGodownId);
    setSelectedIds((prev) => {
      const has = prev.has(it.id);
      if (dirty && !has) {
        const next = new Set(prev);
        next.add(it.id);
        return next;
      }
      if (!dirty && has) {
        const next = new Set(prev);
        next.delete(it.id);
        return next;
      }
      return prev;
    });
  }

  function changeStockUnitMode(it: InventoryItem, nextMode: BillingUnitMode) {
    const base = drafts[it.id] || itemToDraft(it, targetGodownId, defaultGodownId);
    if (base.stockUnitMode === nextMode) return;
    if (nextMode === 'secondary' && !base.secondaryUnit) return;
    if (nextMode === 'tertiary' && !base.tertiaryUnit) return;
    // Convert current displayed stockQty via primary unit so physical stock stays identical
    const primaryVal = getDraftPrimaryQty(base);
    const nextDraft: DraftRow = { ...base, stockUnitMode: nextMode };
    const nextFactor = getDraftStockFactor(nextDraft);
    nextDraft.stockQty = String(round2(primaryVal * nextFactor));
    setDrafts((prev) => ({
      ...prev,
      [it.id]: nextDraft,
    }));
  }

  function resetRow(itemId: string) {
    setDrafts((prev) => {
      if (!(itemId in prev)) return prev;
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    setSelectedIds((prev) => {
      if (!prev.has(itemId)) return prev;
      const next = new Set(prev);
      next.delete(itemId);
      return next;
    });
  }

  function handleGodownSwitch(nextGodownId: string) {
    if (Object.keys(drafts).length > 0) {
      setDrafts((prev) => {
        const next: Record<string, DraftRow> = {};
        for (const it of items) {
          if (prev[it.id]) {
            const factor = getDraftStockFactor(prev[it.id]);
            next[it.id] = {
              ...prev[it.id],
              stockQty: String(round2(getGodownQty(it, nextGodownId, defaultGodownId) * factor)),
            };
          }
        }
        return next;
      });
    }
    setTargetGodownId(nextGodownId);
  }

  const allFilteredSelected =
    filteredItems.length > 0 && filteredItems.every((it) => selectedIds.has(it.id));

  function toggleSelectAllFiltered() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const it of filteredItems) next.delete(it.id);
      } else {
        for (const it of filteredItems) next.add(it.id);
      }
      return next;
    });
  }

  function toggleSelectRow(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleMassApply() {
    if (selectedIds.size === 0) return;
    const numVal = Number(massValue) || 0;

    setDrafts((prev) => {
      const next = { ...prev };
      for (const it of items) {
        if (!selectedIds.has(it.id)) continue;
        const cur = next[it.id] || itemToDraft(it, targetGodownId, defaultGodownId);
        const updated = { ...cur };

        const curRetail = Number(cur.retailPrice) || 0;
        const curWholesale = Number(cur.wholesalePrice) || 0;
        const curStock = Number(cur.stockQty) || 0;

        switch (massAction) {
          case 'retail_pct_inc':
            updated.retailPrice = String(round2(curRetail * (1 + numVal / 100)));
            break;
          case 'retail_pct_dec':
            updated.retailPrice = String(round2(Math.max(0, curRetail * (1 - numVal / 100))));
            break;
          case 'retail_add':
            updated.retailPrice = String(round2(Math.max(0, curRetail + numVal)));
            break;
          case 'retail_set':
            updated.retailPrice = String(round2(Math.max(0, numVal)));
            break;
          case 'wholesale_pct_inc':
            updated.wholesalePrice = String(round2(curWholesale * (1 + numVal / 100)));
            break;
          case 'wholesale_set':
            updated.wholesalePrice = String(round2(Math.max(0, numVal)));
            break;
          case 'mrp_set':
            updated.mrp = String(round2(Math.max(0, numVal)));
            break;
          case 'stock_add':
            updated.stockQty = String(round2(Math.max(0, curStock + Math.abs(numVal))));
            break;
          case 'stock_deduct':
            updated.stockQty = String(round2(Math.max(0, curStock - Math.abs(numVal))));
            break;
          case 'stock_set':
            updated.stockQty = String(round2(Math.max(0, numVal)));
            break;
          case 'unit_set':
            if (massUnit) updated.unit = massUnit;
            break;
          case 'secondary_unit_set':
            updated.secondaryUnit = massUnit;
            if (!massUnit) {
              if (updated.stockUnitMode === 'secondary') {
                updated.stockQty = String(getDraftPrimaryQty(updated));
                updated.stockUnitMode = 'primary';
              }
              updated.conversionRate = '';
            }
            break;
          case 'tertiary_unit_set':
            updated.tertiaryUnit = massUnit;
            if (!massUnit) {
              if (updated.stockUnitMode === 'tertiary') {
                updated.stockQty = String(getDraftPrimaryQty(updated));
                updated.stockUnitMode = 'primary';
              }
              updated.tertiaryConversionRate = '';
            }
            break;
          case 'threshold_set':
            updated.lowStockThreshold = String(round2(Math.max(0, numVal)));
            break;
        }

        next[it.id] = updated;
      }
      return next;
    });
  }

  function handleSaveAll() {
    if (modifiedIds.size === 0) return;
    const patches: BulkItemPatch[] = [];
    for (const it of items) {
      if (!modifiedIds.has(it.id)) continue;
      const d = drafts[it.id];
      if (!d) continue;
      const secRateNum = round2(Math.max(0, Number(d.conversionRate) || 0));
      const tertRateNum = round2(Math.max(0, Number(d.tertiaryConversionRate) || 0));
      patches.push({
        id: it.id,
        name: d.name.trim() || it.name,
        unit: d.unit,
        secondaryUnit: d.secondaryUnit,
        conversionRate: d.secondaryUnit ? (secRateNum > 0 ? secRateNum : 1) : 0,
        tertiaryUnit: d.tertiaryUnit,
        tertiaryConversionRate: d.tertiaryUnit ? (tertRateNum > 0 ? tertRateNum : 1) : 0,
        mrp: round2(Math.max(0, Number(d.mrp) || 0)),
        retailPrice: round2(Math.max(0, Number(d.retailPrice) || 0)),
        wholesalePrice: round2(Math.max(0, Number(d.wholesalePrice) || 0)),
        unitCost: canSeeCost ? round2(Math.max(0, Number(d.unitCost) || 0)) : undefined,
        lowStockThreshold: round2(Math.max(0, Number(d.lowStockThreshold) || 0)),
        targetGodownId,
        newGodownQty: getDraftPrimaryQty(d),
      });
    }

    const res = onSaveBulk(patches, auditNote.trim() || undefined);
    setDrafts({});
    setSelectedIds(new Set());
    setAuditNote('');
    onSavedNotice(
      `Saved bulk updates for ${res.updatedCount} item(s)${
        res.stockChangedCount > 0
          ? ` including ${res.stockChangedCount} stock adjustment(s) logged to audit trail`
          : ''
      }.`,
    );
  }

  const saveHandlerRef = useRef<() => void>(() => {});
  saveHandlerRef.current = handleSaveAll;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveHandlerRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeGodown = godowns.find((g) => g.id === targetGodownId) || godowns[0];

  return (
    <div className="space-y-4">
      {/* Filter & Mass Apply Toolbar (Compact Single-Line Rows) */}
      <div className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-2">
        <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-[180px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search item, barcode, or SKU..."
                className="w-full h-8 pl-8 pr-2.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2545]"
              />
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
                Godown:
              </span>
              <select
                value={targetGodownId}
                onChange={(e) => handleGodownSwitch(e.target.value)}
                aria-label="Target Godown for Stock Editing"
                className="h-8 px-2 text-xs font-semibold border border-slate-200 rounded-lg bg-slate-50 text-[#0B2545]"
              >
                {godowns.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg shrink-0">
            {(
              [
                { id: 'all', label: `All (${items.length})` },
                { id: 'low', label: 'Low' },
                { id: 'zero', label: 'Zero' },
                { id: 'modified', label: `Edited (${modifiedIds.size})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap transition-colors ${
                  statusFilter === f.id
                    ? 'bg-[#0B2545] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Mass Apply Toolbar — Single Line */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 text-xs min-w-0">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 whitespace-nowrap shrink-0">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#0B2545]" />
              Bulk Apply ({selectedIds.size}):
            </span>

            <select
              value={massAction}
              onChange={(e) => {
                setMassAction(e.target.value as MassActionType);
                setMassValue('5');
              }}
              aria-label="Bulk Action Type"
              className="h-8 px-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 shrink-0"
            >
              <optgroup label="Pricing">
                <option value="retail_pct_inc">Sale Price: +%</option>
                <option value="retail_pct_dec">Sale Price: -%</option>
                <option value="retail_add">Sale Price: +₹</option>
                <option value="retail_set">Sale Price: Set ₹</option>
                <option value="wholesale_pct_inc">Wholesale: +%</option>
                <option value="wholesale_set">Wholesale: Set ₹</option>
                <option value="mrp_set">MRP: Set ₹</option>
              </optgroup>
              <optgroup label="Stock & Unit">
                <option value="stock_add">Stock: + Add</option>
                <option value="stock_deduct">Stock: - Deduct</option>
                <option value="stock_set">Stock: Set Exact</option>
                <option value="threshold_set">Min Alert: Set</option>
                <option value="unit_set">Primary Unit: Set</option>
                <option value="secondary_unit_set">Secondary Unit: Set</option>
                <option value="tertiary_unit_set">Tertiary Unit: Set</option>
              </optgroup>
            </select>

            {massAction === 'unit_set' ||
            massAction === 'secondary_unit_set' ||
            massAction === 'tertiary_unit_set' ? (
              <select
                value={massUnit}
                onChange={(e) => setMassUnit(e.target.value as UnitType | '')}
                className="h-8 px-2 text-xs font-mono-num border border-slate-300 rounded-lg bg-white shrink-0"
              >
                {massAction !== 'unit_set' && <option value="">None</option>}
                {getAllUnits(allUnitsForBulk).map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="number"
                step="any"
                value={massValue}
                onChange={(e) => setMassValue(e.target.value)}
                placeholder="Value"
                className="w-20 h-8 px-2 text-xs font-mono-num border border-slate-300 rounded-lg shrink-0"
              />
            )}

            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={handleMassApply}
              className="inline-flex items-center gap-1 h-8 px-3 text-[11px] font-semibold text-white bg-[#0B2545] hover:bg-slate-800 rounded-lg disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
              Apply ({selectedIds.size || 0})
            </button>

            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="h-8 px-2.5 text-[11px] text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg whitespace-nowrap shrink-0"
              >
                Clear
              </button>
            )}
          </div>

          <div className="text-[11px] text-slate-500 whitespace-nowrap shrink-0">
            Click any cell to edit · Tab to move
          </div>
        </div>
      </div>

      {/* Desktop Single-Line Full-Width Grid (No Horizontal Sliding) */}
      <div className="hidden lg:block bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full table-fixed text-left border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
            <tr>
              <th className="py-2 px-1 w-7 text-center">
                <input
                  type="checkbox"
                  checked={allFilteredSelected}
                  onChange={toggleSelectAllFiltered}
                  aria-label="Select all filtered items"
                  className="w-3.5 h-3.5 accent-[#0B2545] rounded cursor-pointer align-middle"
                />
              </th>
              <th
                className={`py-2 px-1 whitespace-nowrap ${
                  canSeeCost ? 'w-[16%]' : 'w-[20%]'
                }`}
              >
                Item Name
              </th>
              <th className="py-2 px-1 w-[7%] whitespace-nowrap">Primary</th>
              <th className="py-2 px-1 w-[12%] whitespace-nowrap" title="Secondary Unit & Qty per 1 Primary">
                Secondary (×)
              </th>
              <th className="py-2 px-1 w-[12%] whitespace-nowrap" title="Tertiary Unit & Qty per 1 Primary">
                Tertiary (×)
              </th>
              <th className="py-2 px-1 w-[6.5%] text-right whitespace-nowrap">MRP</th>
              <th className="py-2 px-1 w-[7.5%] text-right whitespace-nowrap">Sale</th>
              <th className="py-2 px-1 w-[7%] text-right whitespace-nowrap">W.Sale</th>
              {canSeeCost && (
                <th className="py-2 px-1 w-[6.5%] text-right whitespace-nowrap">Cost</th>
              )}
              <th
                className="py-2 px-1 w-[13%] text-right whitespace-nowrap truncate"
                title={`Stock in ${activeGodown?.name || 'POS'} (Primary / Secondary / Tertiary)`}
              >
                Stock ({activeGodown?.code || 'POS'})
              </th>
              <th className="py-2 px-1 w-[5.5%] text-right whitespace-nowrap">Min</th>
              <th className="py-2 px-1 w-8 text-center whitespace-nowrap">↺</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {filteredItems.map((it) => {
              const d = getRowDraft(it);
              const dirty = modifiedIds.has(it.id);
              const selected = selectedIds.has(it.id);
              const baseQty = getGodownQty(it, targetGodownId, defaultGodownId);
              const draftPrimaryQty = getDraftPrimaryQty(d);
              const qtyDelta = round2(draftPrimaryQty - baseQty);
              const stockUnitLabel = getDraftStockUnitLabel(d);
              const retailMargin =
                canSeeCost && Number(d.retailPrice) > 0 && Number(d.unitCost) > 0
                  ? round2(Number(d.retailPrice) - Number(d.unitCost))
                  : null;
              const baseSecUnit = it.secondaryUnit || '';
              const baseSecRate = baseSecUnit && it.conversionRate ? round2(it.conversionRate) : 0;
              const draftSecRate = d.secondaryUnit
                ? round2(Math.max(0, Number(d.conversionRate) || 0))
                : 0;
              const baseTertUnit = it.tertiaryUnit || '';
              const baseTertRate =
                baseTertUnit && it.tertiaryConversionRate ? round2(it.tertiaryConversionRate) : 0;
              const draftTertRate = d.tertiaryUnit
                ? round2(Math.max(0, Number(d.tertiaryConversionRate) || 0))
                : 0;

              return (
                <tr
                  key={it.id}
                  className={`transition-colors ${
                    dirty
                      ? 'bg-amber-50/40'
                      : selected
                        ? 'bg-slate-50/80'
                        : 'hover:bg-slate-50/50'
                  }`}
                >
                  <td className="py-1.5 px-1 text-center align-middle">
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => toggleSelectRow(it.id)}
                      aria-label={`Select ${it.name}`}
                      className="w-3.5 h-3.5 accent-[#0B2545] rounded cursor-pointer align-middle"
                    />
                  </td>

                  <td className="py-1.5 px-1 align-middle">
                    <input
                      type="text"
                      value={d.name}
                      onChange={(e) => updateCell(it, 'name', e.target.value)}
                      title={it.barcode ? `${d.name} · Barcode: ${it.barcode}` : d.name}
                      aria-label={`${it.name} name`}
                      className={`w-full min-w-0 h-8 px-1.5 text-xs font-semibold text-slate-900 border rounded-md ${
                        d.name.trim() !== it.name.trim()
                          ? 'border-amber-400 bg-amber-50/70'
                          : 'border-slate-200 bg-white focus:border-[#0B2545]'
                      }`}
                    />
                  </td>

                  <td className="py-1.5 px-1 align-middle">
                    <select
                      value={d.unit}
                      onChange={(e) => updateCell(it, 'unit', e.target.value as UnitType)}
                      aria-label={`${it.name} primary unit`}
                      className={`w-full min-w-0 h-8 px-0.5 text-[11px] font-mono-num font-semibold border rounded-md ${
                        d.unit !== it.unit
                          ? 'border-amber-400 bg-amber-50/70'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      {getAllUnits([...allUnitsForBulk, d.unit]).map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </td>

                  <td className="py-1.5 px-1 align-middle">
                    <div className="flex items-center gap-0.5 min-w-0">
                      <select
                        value={d.secondaryUnit}
                        onChange={(e) =>
                          updateCell(it, 'secondaryUnit', e.target.value as UnitType | '')
                        }
                        aria-label={`${it.name} secondary unit`}
                        className={`flex-1 min-w-0 h-8 px-0.5 text-[11px] font-mono-num border rounded-md ${
                          d.secondaryUnit !== baseSecUnit
                            ? 'border-amber-400 bg-amber-50/70'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <option value="">None</option>
                        {getAllUnits([...allUnitsForBulk, ...(d.secondaryUnit ? [d.secondaryUnit] : [])]).map(
                          (u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ),
                        )}
                      </select>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        disabled={!d.secondaryUnit}
                        value={d.conversionRate}
                        onChange={(e) => updateCell(it, 'conversionRate', e.target.value)}
                        placeholder="×"
                        title={
                          d.secondaryUnit
                            ? `1 ${d.unit} = ${d.conversionRate || '?'} ${d.secondaryUnit}`
                            : 'Pick a secondary unit first'
                        }
                        aria-label={`${it.name} secondary conversion rate`}
                        className={`w-12 shrink-0 h-8 px-1 text-right text-[11px] font-mono-num border rounded-md disabled:bg-slate-100 disabled:text-slate-300 ${
                          draftSecRate !== baseSecRate
                            ? 'border-amber-400 bg-amber-50/70'
                            : 'border-slate-200 bg-white focus:border-[#0B2545]'
                        }`}
                      />
                    </div>
                  </td>

                  <td className="py-1.5 px-1 align-middle">
                    <div className="flex items-center gap-0.5 min-w-0">
                      <select
                        value={d.tertiaryUnit}
                        onChange={(e) =>
                          updateCell(it, 'tertiaryUnit', e.target.value as UnitType | '')
                        }
                        aria-label={`${it.name} tertiary unit`}
                        className={`flex-1 min-w-0 h-8 px-0.5 text-[11px] font-mono-num border rounded-md ${
                          d.tertiaryUnit !== baseTertUnit
                            ? 'border-amber-400 bg-amber-50/70'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <option value="">None</option>
                        {getAllUnits([...allUnitsForBulk, ...(d.tertiaryUnit ? [d.tertiaryUnit] : [])]).map(
                          (u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ),
                        )}
                      </select>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        disabled={!d.tertiaryUnit}
                        value={d.tertiaryConversionRate}
                        onChange={(e) => updateCell(it, 'tertiaryConversionRate', e.target.value)}
                        placeholder="×"
                        title={
                          d.tertiaryUnit
                            ? `1 ${d.unit} = ${d.tertiaryConversionRate || '?'} ${d.tertiaryUnit}`
                            : 'Pick a tertiary unit first'
                        }
                        aria-label={`${it.name} tertiary conversion rate`}
                        className={`w-12 shrink-0 h-8 px-1 text-right text-[11px] font-mono-num border rounded-md disabled:bg-slate-100 disabled:text-slate-300 ${
                          draftTertRate !== baseTertRate
                            ? 'border-amber-400 bg-amber-50/70'
                            : 'border-slate-200 bg-white focus:border-[#0B2545]'
                        }`}
                      />
                    </div>
                  </td>

                  <td className="py-1.5 px-1 align-middle">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={d.mrp}
                      onChange={(e) => updateCell(it, 'mrp', e.target.value)}
                      aria-label={`${it.name} MRP`}
                      className={`w-full min-w-0 h-8 px-1 text-right text-xs font-mono-num border rounded-md ${
                        round2(Number(d.mrp) || 0) !== round2(it.mrp)
                          ? 'border-amber-400 bg-amber-50/70'
                          : 'border-slate-200 bg-white focus:border-[#0B2545]'
                      }`}
                    />
                  </td>

                  <td className="py-1.5 px-1 align-middle">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={d.retailPrice}
                      onChange={(e) => updateCell(it, 'retailPrice', e.target.value)}
                      title={
                        retailMargin !== null
                          ? `Margin: ${retailMargin >= 0 ? '+' : ''}${formatINR(retailMargin, 0)}`
                          : undefined
                      }
                      aria-label={`${it.name} retail price`}
                      className={`w-full min-w-0 h-8 px-1 text-right text-xs font-mono-num font-bold border rounded-md ${
                        round2(Number(d.retailPrice) || 0) !== round2(it.retailPrice)
                          ? 'border-amber-400 bg-amber-50/70'
                          : 'border-slate-200 bg-white focus:border-[#0B2545]'
                      }`}
                    />
                  </td>

                  <td className="py-1.5 px-1 align-middle">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={d.wholesalePrice}
                      onChange={(e) => updateCell(it, 'wholesalePrice', e.target.value)}
                      aria-label={`${it.name} wholesale price`}
                      className={`w-full min-w-0 h-8 px-1 text-right text-xs font-mono-num border rounded-md ${
                        round2(Number(d.wholesalePrice) || 0) !== round2(it.wholesalePrice)
                          ? 'border-amber-400 bg-amber-50/70'
                          : 'border-slate-200 bg-white focus:border-[#0B2545]'
                      }`}
                    />
                  </td>

                  {canSeeCost && (
                    <td className="py-1.5 px-1 align-middle">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={d.unitCost}
                        onChange={(e) => updateCell(it, 'unitCost', e.target.value)}
                        aria-label={`${it.name} purchase cost`}
                        className={`w-full min-w-0 h-8 px-1 text-right text-xs font-mono-num border rounded-md ${
                          round2(Number(d.unitCost) || 0) !== round2(it.unitCost)
                            ? 'border-amber-400 bg-amber-50/70'
                            : 'border-slate-200 bg-white focus:border-[#0B2545]'
                        }`}
                      />
                    </td>
                  )}

                  <td className="py-1.5 px-1 align-middle">
                    <div className="flex items-center gap-0.5 min-w-0">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={d.stockQty}
                        onChange={(e) => updateCell(it, 'stockQty', e.target.value)}
                        title={`= ${draftPrimaryQty} ${d.unit} (Was ${baseQty} ${it.unit}${
                          qtyDelta !== 0 ? ` · ${qtyDelta > 0 ? '+' : ''}${qtyDelta}` : ''
                        })`}
                        aria-label={`${it.name} stock qty in ${stockUnitLabel}`}
                        className={`flex-1 min-w-0 h-8 px-1 text-right text-xs font-mono-num font-bold border rounded-md ${
                          qtyDelta !== 0
                            ? 'border-amber-400 bg-amber-50/70 text-[#0B2545]'
                            : draftPrimaryQty <= Number(d.lowStockThreshold || 0)
                              ? 'border-rose-200 bg-rose-50/40 text-rose-700'
                              : 'border-slate-200 bg-white text-slate-900'
                        }`}
                      />
                      <select
                        value={d.stockUnitMode}
                        onChange={(e) =>
                          changeStockUnitMode(it, e.target.value as BillingUnitMode)
                        }
                        aria-label={`${it.name} stock unit`}
                        title="Choose Primary, Secondary, or Tertiary unit for stock qty"
                        className="w-[54px] shrink-0 h-8 px-0.5 text-[10px] font-mono-num font-semibold border border-slate-200 rounded-md bg-slate-50 text-slate-700"
                      >
                        <option value="primary">{d.unit}</option>
                        {d.secondaryUnit && (
                          <option value="secondary">{d.secondaryUnit}</option>
                        )}
                        {d.tertiaryUnit && (
                          <option value="tertiary">{d.tertiaryUnit}</option>
                        )}
                      </select>
                    </div>
                  </td>

                  <td className="py-1.5 px-1 align-middle">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={d.lowStockThreshold}
                      onChange={(e) => updateCell(it, 'lowStockThreshold', e.target.value)}
                      aria-label={`${it.name} min stock threshold`}
                      className={`w-full min-w-0 h-8 px-1 text-right text-xs font-mono-num border rounded-md ${
                        round2(Math.max(0, Number(d.lowStockThreshold) || 0)) !==
                        round2(it.lowStockThreshold)
                          ? 'border-amber-400 bg-amber-50/70'
                          : 'border-slate-200 bg-white focus:border-[#0B2545]'
                      }`}
                    />
                  </td>

                  <td className="py-1.5 px-1 text-center align-middle">
                    {dirty ? (
                      <button
                        type="button"
                        onClick={() => resetRow(it.id)}
                        title="Revert row edits"
                        className="p-1 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-md inline-flex items-center justify-center"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </td>
                </tr>
              );
            })}

            {filteredItems.length === 0 && (
              <tr>
                <td
                  colSpan={canSeeCost ? 12 : 11}
                  className="py-10 text-center text-xs text-slate-500 space-y-2"
                >
                  <p>No inventory items match your current filter.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setStatusFilter('all');
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-[#0B2545] border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    Reset Filters
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Tablet / Mobile Stacked Cards (No Horizontal Sliding) */}
      <div className="lg:hidden space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={allFilteredSelected}
              onChange={toggleSelectAllFiltered}
              className="w-3.5 h-3.5 accent-[#0B2545] rounded"
            />
            Select all ({filteredItems.length})
          </label>
        </div>

        {filteredItems.map((it) => {
          const d = getRowDraft(it);
          const dirty = modifiedIds.has(it.id);
          const selected = selectedIds.has(it.id);
          const baseQty = getGodownQty(it, targetGodownId, defaultGodownId);
          const draftPrimaryQty = getDraftPrimaryQty(d);
          const qtyDelta = round2(draftPrimaryQty - baseQty);

          return (
            <div
              key={it.id}
              className={`bg-white border rounded-xl p-3 space-y-2.5 ${
                dirty
                  ? 'border-amber-400 bg-amber-50/30'
                  : selected
                    ? 'border-[#0B2545]'
                    : 'border-slate-200'
              }`}
            >
              <div className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={() => toggleSelectRow(it.id)}
                  aria-label={`Select ${it.name}`}
                  className="mt-2 w-3.5 h-3.5 accent-[#0B2545] rounded shrink-0"
                />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <input
                    type="text"
                    value={d.name}
                    onChange={(e) => updateCell(it, 'name', e.target.value)}
                    aria-label={`${it.name} name`}
                    className="w-full h-8 px-2.5 text-xs font-semibold text-slate-900 border border-slate-200 rounded-lg bg-white"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5 uppercase">
                        Primary Unit
                      </label>
                      <select
                        value={d.unit}
                        onChange={(e) => updateCell(it, 'unit', e.target.value as UnitType)}
                        aria-label={`${it.name} primary unit`}
                        className="w-full h-7 px-2 text-[11px] font-mono-num font-semibold border border-slate-200 rounded-lg bg-white"
                      >
                        {getAllUnits([...allUnitsForBulk, d.unit]).map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5 uppercase">
                        Secondary (×)
                      </label>
                      <div className="flex items-center gap-1">
                        <select
                          value={d.secondaryUnit}
                          onChange={(e) =>
                            updateCell(it, 'secondaryUnit', e.target.value as UnitType | '')
                          }
                          aria-label={`${it.name} secondary unit`}
                          className="flex-1 min-w-0 h-7 px-1 text-[11px] font-mono-num border border-slate-200 rounded-lg bg-white"
                        >
                          <option value="">None</option>
                          {getAllUnits([
                            ...allUnitsForBulk,
                            ...(d.secondaryUnit ? [d.secondaryUnit] : []),
                          ]).map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          disabled={!d.secondaryUnit}
                          value={d.conversionRate}
                          onChange={(e) => updateCell(it, 'conversionRate', e.target.value)}
                          placeholder="×"
                          aria-label={`${it.name} secondary conversion rate`}
                          className="w-12 shrink-0 h-7 px-1 text-right text-[11px] font-mono-num border border-slate-200 rounded-lg bg-white disabled:bg-slate-100"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5 uppercase">
                        Tertiary (×)
                      </label>
                      <div className="flex items-center gap-1">
                        <select
                          value={d.tertiaryUnit}
                          onChange={(e) =>
                            updateCell(it, 'tertiaryUnit', e.target.value as UnitType | '')
                          }
                          aria-label={`${it.name} tertiary unit`}
                          className="flex-1 min-w-0 h-7 px-1 text-[11px] font-mono-num border border-slate-200 rounded-lg bg-white"
                        >
                          <option value="">None</option>
                          {getAllUnits([
                            ...allUnitsForBulk,
                            ...(d.tertiaryUnit ? [d.tertiaryUnit] : []),
                          ]).map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          disabled={!d.tertiaryUnit}
                          value={d.tertiaryConversionRate}
                          onChange={(e) => updateCell(it, 'tertiaryConversionRate', e.target.value)}
                          placeholder="×"
                          aria-label={`${it.name} tertiary conversion rate`}
                          className="w-12 shrink-0 h-7 px-1 text-right text-[11px] font-mono-num border border-slate-200 rounded-lg bg-white disabled:bg-slate-100"
                        />
                      </div>
                    </div>
                  </div>
                </div>
                {dirty && (
                  <button
                    type="button"
                    onClick={() => resetRow(it.id)}
                    title="Revert row edits"
                    className="p-1.5 text-slate-500 hover:text-rose-700 rounded-lg shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5 uppercase">
                    MRP (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={d.mrp}
                    onChange={(e) => updateCell(it, 'mrp', e.target.value)}
                    className="w-full h-8 px-2 text-right text-xs font-mono-num border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5 uppercase">
                    Sale (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={d.retailPrice}
                    onChange={(e) => updateCell(it, 'retailPrice', e.target.value)}
                    className="w-full h-8 px-2 text-right text-xs font-mono-num font-bold border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5 uppercase">
                    W.Sale (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={d.wholesalePrice}
                    onChange={(e) => updateCell(it, 'wholesalePrice', e.target.value)}
                    className="w-full h-8 px-2 text-right text-xs font-mono-num border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                {canSeeCost && (
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5 uppercase">
                      Cost (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={d.unitCost}
                      onChange={(e) => updateCell(it, 'unitCost', e.target.value)}
                      className="w-full h-8 px-2 text-right text-xs font-mono-num border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5 uppercase">
                    Stock ({draftPrimaryQty} {d.unit}
                    {qtyDelta !== 0 ? ` · ${qtyDelta > 0 ? '+' : ''}${qtyDelta}` : ''})
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={d.stockQty}
                      onChange={(e) => updateCell(it, 'stockQty', e.target.value)}
                      aria-label={`${it.name} stock qty`}
                      className="flex-1 min-w-0 h-8 px-2 text-right text-xs font-mono-num font-bold border border-slate-200 rounded-lg bg-white"
                    />
                    <select
                      value={d.stockUnitMode}
                      onChange={(e) =>
                        changeStockUnitMode(it, e.target.value as BillingUnitMode)
                      }
                      aria-label={`${it.name} stock unit`}
                      className="w-16 shrink-0 h-8 px-1 text-[11px] font-mono-num font-semibold border border-slate-200 rounded-lg bg-slate-50 text-slate-700"
                    >
                      <option value="primary">{d.unit}</option>
                      {d.secondaryUnit && (
                        <option value="secondary">{d.secondaryUnit}</option>
                      )}
                      {d.tertiaryUnit && (
                        <option value="tertiary">{d.tertiaryUnit}</option>
                      )}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5 uppercase">
                    Min Alert
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={d.lowStockThreshold}
                    onChange={(e) => updateCell(it, 'lowStockThreshold', e.target.value)}
                    className="w-full h-8 px-2 text-right text-xs font-mono-num border border-slate-200 rounded-lg bg-white"
                  />
                </div>
              </div>
            </div>
          );
        })}

        {filteredItems.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500 space-y-2">
            <p>No inventory items match your current filter.</p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
              }}
              className="px-3 py-1.5 text-xs font-semibold text-[#0B2545] border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Save / Discard Action Bar — Single Line */}
      <div className="bg-white border border-slate-200 rounded-xl px-3 py-2.5 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2">
        <div className="text-xs text-slate-600 whitespace-nowrap truncate">
          {modifiedIds.size === 0 ? (
            <span>No unsaved edits · Edit prices, units, or stock directly above</span>
          ) : (
            <span className="text-slate-900 font-semibold font-mono-num">
              {modifiedIds.size} item(s) modified · {stockChangedCount} stock change(s) ready to save
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {modifiedIds.size > 0 && (
            <>
              <input
                type="text"
                value={auditNote}
                onChange={(e) => setAuditNote(e.target.value)}
                placeholder="Revision note (optional)"
                className="h-8 px-2.5 text-xs border border-slate-300 rounded-lg w-48"
              />
              <button
                type="button"
                onClick={() => {
                  setDrafts({});
                  setAuditNote('');
                }}
                className="inline-flex items-center gap-1 h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                Discard
              </button>
            </>
          )}

          <button
            type="button"
            disabled={modifiedIds.size === 0}
            onClick={handleSaveAll}
            title="Save Bulk Changes (Ctrl+S)"
            aria-keyshortcuts="Control+S Meta+S"
            className="inline-flex items-center gap-1.5 h-8 px-4 text-xs font-semibold text-white bg-[#EA580C] hover:bg-orange-700 rounded-lg disabled:opacity-40 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Bulk Changes ({modifiedIds.size})</span>
            <kbd className="ml-1 px-1 py-0.5 text-[10px] font-mono-num font-medium leading-none rounded bg-white/20 text-white">
              Ctrl+S
            </kbd>
          </button>
        </div>
      </div>
    </div>
  );
}
