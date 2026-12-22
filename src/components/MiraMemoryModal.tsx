import React, { useMemo, useState } from 'react';
import { Brain, Search, Trash2, X } from 'lucide-react';
import { MiraPurchaseMemory } from '../types/pos';

interface MiraMemoryModalProps {
  open: boolean;
  memory: MiraPurchaseMemory;
  onClose: () => void;
  onDeleteRule: (kind: 'supplier' | 'item', ruleId: string) => void;
  onClearAll: () => void;
}

export function MiraMemoryModal({
  open,
  memory,
  onClose,
  onDeleteRule,
  onClearAll,
}: MiraMemoryModalProps) {
  const [query, setQuery] = useState('');

  const filteredSuppliers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return memory.supplierRules;
    return memory.supplierRules.filter(
      (r) =>
        r.rawSupplierPattern.toLowerCase().includes(q) ||
        r.mappedSupplierName.toLowerCase().includes(q) ||
        (r.supplierGstin || '').toLowerCase().includes(q),
    );
  }, [memory.supplierRules, query]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return memory.itemRules;
    return memory.itemRules.filter(
      (r) =>
        r.rawItemPattern.toLowerCase().includes(q) ||
        r.mappedItemName.toLowerCase().includes(q) ||
        (r.hsnCode || '').toLowerCase().includes(q),
    );
  }, [memory.itemRules, query]);

  if (!open) return null;

  const totalRules = memory.supplierRules.length + memory.itemRules.length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Brain className="w-4 h-4 text-slate-900 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Mira AI Learned Corrections ({totalRules})
              </h3>
              <p className="text-xs text-slate-500">
                Mira AI remembers every party, item, HSN, GST &amp; unit correction you save and applies it on future bills
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
            aria-label="Close memory modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search remembered supplier or item..."
              className="w-full h-8 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-500"
            />
          </div>
          {totalRules > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 border border-rose-200 rounded-md"
            >
              Reset All Memory
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {totalRules === 0 ? (
            <div className="py-10 text-center space-y-1.5">
              <p className="font-semibold text-slate-700">No saved corrections yet</p>
              <p className="text-slate-500 max-w-md mx-auto">
                Scan a purchase bill with Mira AI, correct any party, item link, HSN, GST %, or unit, and save. Mira AI will remember it automatically for next time.
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <h4 className="font-bold text-slate-800">
                  Supplier &amp; Tax Rules ({filteredSuppliers.length})
                </h4>
                {filteredSuppliers.length === 0 ? (
                  <p className="text-slate-400">No supplier rules match your search.</p>
                ) : (
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                    {filteredSuppliers.map((rule) => (
                      <div
                        key={rule.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">
                            {rule.rawSupplierPattern} → {rule.mappedSupplierName}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono-num">
                            {rule.supplierGstin || 'No GSTIN'} · Tax:{' '}
                            {rule.preferredTaxMode === 'inclusive' ? 'With Tax' : 'Without Tax'} ·
                            Applied {rule.appliedCount}×
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteRule('supplier', rule.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded"
                          title="Forget rule"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-slate-800">
                  Item, HSN &amp; GST Rules ({filteredItems.length})
                </h4>
                {filteredItems.length === 0 ? (
                  <p className="text-slate-400">No item rules match your search.</p>
                ) : (
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                    {filteredItems.map((rule) => (
                      <div
                        key={rule.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">
                            {rule.rawItemPattern} → {rule.mappedItemName}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono-num">
                            HSN {rule.hsnCode || '—'} · GST {rule.gstRate ?? 0}% · Unit{' '}
                            {rule.unit || 'PCS'}
                            {rule.qtyMultiplier ? ` · Qty ×${rule.qtyMultiplier}` : ''} · Applied{' '}
                            {rule.appliedCount}×
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteRule('item', rule.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded"
                          title="Forget rule"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
