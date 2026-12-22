import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BillingMode,
  BillingUnitMode,
  InventoryItem,
  PosInvoice,
  PricingTier,
  SplitPayment,
  TaxMode,
} from '../types/pos';
import { usePosStore } from '../contexts/PosStoreContext';
import {
  computeBillSummary,
  computeCartLine,
  formatINR,
  getDefaultBillingUnitMode,
  resolveUnitOption,
  round2,
} from '../utils/posMath';
import { CustomerPartyPicker } from './CustomerPartyPicker';

type EditPayMode = 'cash' | 'udhar';

interface EditDraftLine {
  key: string;
  itemId: string;
  adhocItem?: InventoryItem;
  qty: number;
  customRate?: number;
  customName?: string;
  customItemNote?: string;
  billingUnitMode: BillingUnitMode;
  serialNo?: string;
}

export interface EditBillModalProps {
  invoice: PosInvoice | null;
  onClose: () => void;
  onSaved?: (updated: PosInvoice) => void;
}

function inferUnitMode(item: InventoryItem, convFactor?: number, unit?: string): BillingUnitMode {
  const { hasSecondary, hasTertiary } = resolveUnitOption(item, 'primary');
  if (hasTertiary && (item.tertiaryUnit === unit || (convFactor && Math.abs(convFactor - (item.tertiaryConversionRate || 0)) < 0.01))) {
    return 'tertiary';
  }
  if (hasSecondary && (item.secondaryUnit === unit || (convFactor && Math.abs(convFactor - (item.conversionRate || 0)) < 0.01))) {
    return 'secondary';
  }
  return 'primary';
}

function inferInitialPayMode(inv: PosInvoice): EditPayMode {
  const s = inv.splitPayment;
  if (s.cash <= 0 && s.udhar > 0) return 'udhar';
  return 'cash';
}

function buildInitialLines(invoice: PosInvoice, items: InventoryItem[]): EditDraftLine[] {
  return invoice.lineItems.map((li, idx) => {
    const matched = items.find((i) => i.id === li.itemId);
    if (matched) {
      return {
        key: `${li.itemId}_${idx}`,
        itemId: matched.id,
        qty: Math.abs(li.qty) || 1,
        customRate: li.rate,
        customName: li.name !== matched.name ? li.name : undefined,
        customItemNote: li.customItemNote,
        billingUnitMode: inferUnitMode(matched, li.unitConversionFactor, li.unit),
        serialNo: li.serialNo,
      };
    }
    const adhoc: InventoryItem = {
      id: li.itemId || `adhoc_edit_${idx}`,
      name: li.name,
      aliases: '',
      sku: 'ADHOC',
      barcode: '',
      hsnCode: li.hsnCode || '',
      category: 'General',
      unit: li.unit || 'PCS',
      gstRate: li.gstRate || 0,
      mrp: li.mrp || li.rate,
      retailPrice: li.rate,
      wholesalePrice: li.rate,
      unitCost: li.unit_cost_at_sale || 0,
      stockQty: 0,
      lowStockThreshold: 0,
      batchNo: li.batchNo || 'B-01',
      expiryDate: '',
    };
    return {
      key: `${adhoc.id}_${idx}`,
      itemId: adhoc.id,
      adhocItem: adhoc,
      qty: Math.abs(li.qty) || 1,
      customRate: li.rate,
      customName: li.name,
      customItemNote: li.customItemNote,
      billingUnitMode: 'primary',
      serialNo: li.serialNo,
    };
  });
}

export function EditBillModal({ invoice, onClose, onSaved }: EditBillModalProps) {
  const { dbState, updateSaleInvoice, saveParty, savePartyCustomRates } = usePosStore();
  const { items, parties, shop } = dbState;
  const customers = useMemo(() => parties.filter((p) => p.kind === 'customer'), [parties]);

  const [partyId, setPartyId] = useState<string>(() => invoice?.partyId || 'pty_walkin');
  const [walkInName, setWalkInName] = useState<string>(() =>
    invoice?.partyId === 'pty_walkin' && invoice.partyName !== 'Walk-in Customer'
      ? invoice.partyName
      : '',
  );
  const [walkInPhone, setWalkInPhone] = useState<string>(() =>
    invoice?.partyId === 'pty_walkin' ? invoice.partyPhone || '' : '',
  );
  const [invoiceDate, setInvoiceDate] = useState<string>(
    () => invoice?.invoiceDate || new Date().toISOString().slice(0, 10),
  );
  const [pricingTier, setPricingTier] = useState<PricingTier>(
    () => invoice?.pricingTier || 'retail',
  );
  const [billDiscountPct, setBillDiscountPct] = useState<number>(
    () => invoice?.billDiscountPct || 0,
  );
  const [payMode, setPayMode] = useState<EditPayMode>(() =>
    invoice ? inferInitialPayMode(invoice) : 'cash',
  );
  const [paidAmountDraft, setPaidAmountDraft] = useState<string>(() => {
    if (!invoice) return '0';
    const paid = round2(Math.max(0, invoice.grandTotal - (invoice.splitPayment.udhar || 0)));
    return String(paid);
  });
  const [paidTouched, setPaidTouched] = useState(false);

  const [lines, setLines] = useState<EditDraftLine[]>(() =>
    invoice ? buildInitialLines(invoice, items) : [],
  );
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
  const [rateDrafts, setRateDrafts] = useState<Record<string, string>>({});
  const [amountDrafts, setAmountDrafts] = useState<Record<string, string>>({});
  const [itemSearch, setItemSearch] = useState('');
  const [savePartyRates, setSavePartyRates] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const selectedParty = useMemo(
    () => parties.find((p) => p.id === partyId),
    [parties, partyId],
  );

  const billingMode: BillingMode =
    invoice?.docType === 'non_gst_bill' ? 'non_gst' : invoice?.billingMode || 'gst';
  const taxMode: TaxMode = invoice?.taxMode || 'inclusive';
  const gstSupplyType = invoice?.gstSupplyType || 'intra';

  const resolvedLines = useMemo(() => {
    return lines
      .map((line) => {
        const base = line.adhocItem ?? items.find((i) => i.id === line.itemId);
        if (!base) return null;
        const unitInfo = resolveUnitOption(base, line.billingUnitMode);
        const computed = computeCartLine(
          base,
          line.qty,
          pricingTier,
          gstSupplyType,
          billDiscountPct,
          line.customRate,
          line.customName,
          billingMode,
          taxMode,
          line.customItemNote,
          unitInfo.mode,
          line.serialNo,
        );
        return { line, item: base, unitInfo, computed };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [lines, items, pricingTier, gstSupplyType, billDiscountPct, billingMode, taxMode]);

  const rawGross = useMemo(
    () => resolvedLines.reduce((s, r) => s + r.line.qty * r.computed.rate, 0),
    [resolvedLines],
  );

  const summary = useMemo(
    () =>
      computeBillSummary(
        resolvedLines.map((r) => r.computed),
        rawGross,
        billDiscountPct,
      ),
    [resolvedLines, rawGross, billDiscountPct],
  );

  const effectivePaid = useMemo(() => {
    if (payMode === 'udhar' && !paidTouched) return 0;
    if (!paidTouched) return summary.grandTotal;
    const parsed = Number(paidAmountDraft);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return round2(Math.min(summary.grandTotal, parsed));
  }, [payMode, paidTouched, paidAmountDraft, summary.grandTotal]);

  const balanceDue = round2(Math.max(0, summary.grandTotal - effectivePaid));
  const deltaFromOriginal = invoice ? round2(summary.grandTotal - invoice.grandTotal) : 0;

  useEffect(() => {
    if (!open || !invoice) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const lower = e.key.toLowerCase();
      if (lower === 'c') {
        e.preventDefault();
        setPayMode('cash');
        setPaidTouched(true);
        setPaidAmountDraft(String(summary.grandTotal));
      } else if (lower === 'k') {
        e.preventDefault();
        setPayMode('udhar');
        setPaidTouched(true);
        setPaidAmountDraft('0');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, invoice, summary.grandTotal]);

  const filteredAddItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    if (!q) return [];
    return items
      .filter(
        (it) =>
          it.name.toLowerCase().includes(q) ||
          it.aliases.toLowerCase().includes(q) ||
          it.barcode.toLowerCase().includes(q) ||
          it.sku.toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [items, itemSearch]);

  if (!invoice) return null;

  function addItem(it: InventoryItem) {
    const mode = getDefaultBillingUnitMode(it, pricingTier);
    const partyCustom = selectedParty?.customPrices?.[it.id];
    const conv = resolveUnitOption(it, mode).convFactor;
    const baseRate =
      partyCustom !== undefined
        ? partyCustom
        : pricingTier === 'wholesale'
          ? it.wholesalePrice
          : it.retailPrice;
    const unitRate = conv > 1 ? round2(baseRate / conv) : baseRate;

    setLines((prev) => {
      const existingIdx = prev.findIndex((l) => !l.adhocItem && l.itemId === it.id && l.billingUnitMode === mode);
      if (existingIdx >= 0) {
        return prev.map((l, idx) =>
          idx === existingIdx ? { ...l, qty: Number((l.qty + 1).toFixed(3)) } : l,
        );
      }
      return [
        ...prev,
        {
          key: `${it.id}_${Date.now()}`,
          itemId: it.id,
          qty: 1,
          customRate: unitRate,
          billingUnitMode: mode,
        },
      ];
    });
    setItemSearch('');
  }

  function updateLine(key: string, patch: Partial<EditDraftLine>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  function handleSaveSingleRate(item: InventoryItem, unitRate: number, unitMode: BillingUnitMode) {
    if (!partyId || partyId === 'pty_walkin' || item.id.startsWith('adhoc_')) return;
    const conv = resolveUnitOption(item, unitMode).convFactor;
    savePartyCustomRates(partyId, { [item.id]: round2(unitRate * conv) });
  }

  function handleAmountChange(
    lineKey: string,
    lineQty: number,
    targetLineTotal: number,
    gstRate: number,
  ) {
    if (lineQty <= 0 || !Number.isFinite(targetLineTotal) || targetLineTotal < 0) return;
    const gstFactor =
      billingMode === 'gst' && taxMode === 'exclusive' && gstRate > 0 ? 1 + gstRate / 100 : 1;
    const billDiscFactor = Math.max(0.0001, 1 - Math.min(100, Math.max(0, billDiscountPct)) / 100);
    const nextRate = round2(targetLineTotal / gstFactor / (lineQty * billDiscFactor));
    updateLine(lineKey, { customRate: nextRate });
  }

  function handleSave() {
    if (!invoice) return;
    if (resolvedLines.length === 0) {
      setErrorMsg('Bill must have at least one item.');
      return;
    }
    if (balanceDue > 0 && partyId === 'pty_walkin' && !walkInName.trim()) {
      setErrorMsg('Select a registered customer for Credit / Balance due.');
      return;
    }
    const split: SplitPayment = {
      cash: effectivePaid,
      upi: 0,
      card: 0,
      udhar: balanceDue,
    };

    const updated = updateSaleInvoice(invoice.id, {
      cartLines: resolvedLines.map((r) => ({
        item: r.item,
        qty: r.line.qty,
        customRate: r.line.customRate,
        customName: r.line.customName,
        customItemNote: r.line.customItemNote,
        billingUnitMode: r.unitInfo.mode,
        serialNo: r.line.serialNo,
      })),
      partyId,
      partyNameOverride: partyId === 'pty_walkin' ? walkInName : undefined,
      partyPhoneOverride: partyId === 'pty_walkin' ? walkInPhone : undefined,
      invoiceDate,
      pricingTier,
      gstSupplyType,
      billingMode,
      taxMode,
      billDiscountPct,
      splitPayment: split,
      cashTendered: effectivePaid,
      termsAndConditions: invoice.termsAndConditions,
    });

    if (savePartyRates && partyId !== 'pty_walkin') {
      const rateMap: Record<string, number> = {};
      for (const r of resolvedLines) {
        if (!r.item.id.startsWith('adhoc_') && r.line.customRate !== undefined) {
          rateMap[r.item.id] = round2(r.line.customRate * r.unitInfo.convFactor);
        }
      }
      if (Object.keys(rateMap).length > 0) {
        savePartyCustomRates(partyId, rateMap);
      }
    }

    if (updated) {
      onSaved?.(updated);
    }
    onClose();
  }

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/65 flex items-center justify-center p-2 sm:p-4 no-print">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 bg-[#0B2545] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold truncate">
              Edit Bill · {invoice.invoiceNumber}
            </h3>
            <p className="text-[11px] text-slate-300 font-mono-num">
              Original: {formatINR(invoice.grandTotal)}
              {deltaFromOriginal !== 0 && (
                <span className="ml-2 text-amber-300 font-semibold">
                  ({deltaFromOriginal > 0 ? '+' : ''}
                  {formatINR(deltaFromOriginal)})
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit bill modal"
            className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
          {errorMsg && (
            <div className="px-3 py-2 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg font-medium">
              {errorMsg}
            </div>
          )}

          {/* Customer & Bill Meta */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Customer
              </label>
              <CustomerPartyPicker
                customers={customers}
                selectedPartyId={partyId}
                walkInPartyName={walkInName}
                walkInPartyPhone={walkInPhone}
                defaultStateCode={shop.stateCode}
                onSelectParty={(id) => {
                  setPartyId(id);
                  const found = customers.find((c) => c.id === id);
                  if (found?.segment === 'wholesale') setPricingTier('wholesale');
                  else if (found?.segment === 'retail') setPricingTier('retail');
                }}
                onChangeWalkInParty={(n, p) => {
                  setWalkInName(n);
                  setWalkInPhone(p || '');
                }}
                onSaveNewParty={(data) => saveParty(data)}
                onUpdateParty={(data, id) => saveParty(data, id)}
                compact
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Bill Date
              </label>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="w-full h-9 px-2.5 font-mono-num border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Price Tier
              </label>
              <select
                value={pricingTier}
                onChange={(e) => setPricingTier(e.target.value as PricingTier)}
                className="w-full h-9 px-2 border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="retail">Retail</option>
                <option value="wholesale">Wholesale</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Bill Disc %
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                value={billDiscountPct || ''}
                placeholder="0"
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) =>
                  setBillDiscountPct(Math.min(100, Math.max(0, Number(e.target.value) || 0)))
                }
                className="w-full h-9 px-2.5 text-right font-mono-num border border-slate-300 rounded-lg bg-white"
              />
            </div>
          </div>

          {/* Search & Add Missed Item */}
          <div className="relative">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
                placeholder="Search & add item to this bill..."
                className="w-full h-9 pl-8 pr-3 border border-slate-300 rounded-lg bg-slate-50 focus:bg-white focus:border-[#0078FF] focus:outline-none text-xs"
              />
            </div>
            {filteredAddItems.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-xl z-20 max-h-52 overflow-y-auto divide-y divide-slate-100">
                {filteredAddItems.map((it) => {
                  const defMode = getDefaultBillingUnitMode(it, pricingTier);
                  const uInfo = resolveUnitOption(it, defMode);
                  const rawRate = pricingTier === 'wholesale' ? it.wholesalePrice : it.retailPrice;
                  const unitRate = uInfo.convFactor > 1 ? round2(rawRate / uInfo.convFactor) : rawRate;
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => addItem(it)}
                      className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-blue-50"
                    >
                      <span className="font-semibold text-slate-900 truncate">{it.name}</span>
                      <span className="font-mono-num text-slate-600 shrink-0 ml-2 inline-flex items-center gap-1">
                        {formatINR(unitRate)}/{uInfo.unit}
                        <Plus className="w-3.5 h-3.5 text-blue-600" />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Editable Lines Table */}
          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-xs min-w-[600px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                  <th className="py-2 px-3 text-left">Item</th>
                  <th className="py-2 px-2 text-center w-20">Qty</th>
                  <th className="py-2 px-2 text-center w-24">Unit</th>
                  <th className="py-2 px-2 text-right w-28">Rate (₹)</th>
                  <th className="py-2 px-2 text-right w-28">Amount (₹)</th>
                  <th className="py-2 px-2 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {resolvedLines.map(({ line, item, unitInfo, computed }) => {
                  const isAdhoc = item.id.startsWith('adhoc_');
                  const effRate = line.customRate ?? computed.rate;
                  const primaryEquiv = round2(effRate * unitInfo.convFactor);
                  const savedPartyRate = selectedParty?.customPrices?.[item.id];
                  const isSavedMatch =
                    savedPartyRate !== undefined && Math.abs(savedPartyRate - primaryEquiv) < 0.01;

                  return (
                    <tr key={line.key} className="hover:bg-slate-50/60">
                      <td className="py-2 px-3 font-medium text-slate-900">
                        <div className="truncate max-w-[210px]">
                          {line.customName || item.name}
                        </div>
                        {billingMode === 'gst' && computed.gstRate > 0 && (
                          <span className="text-[10px] text-slate-400 font-mono-num">
                            GST {computed.gstRate}%
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={qtyDrafts[line.key] ?? String(line.qty)}
                          onFocus={(e) => {
                            setQtyDrafts((p) => ({ ...p, [line.key]: String(line.qty) }));
                            e.currentTarget.select();
                          }}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (!/^\d*\.?\d{0,3}$/.test(raw)) return;
                            setQtyDrafts((p) => ({ ...p, [line.key]: raw }));
                            if (raw === '' || raw === '.') return;
                            const parsed = Number(raw);
                            if (Number.isFinite(parsed) && parsed > 0) {
                              updateLine(line.key, { qty: parsed });
                            }
                          }}
                          onBlur={() =>
                            setQtyDrafts((p) => {
                              const next = { ...p };
                              delete next[line.key];
                              return next;
                            })
                          }
                          className="w-16 h-8 px-1.5 text-center font-mono-num border border-slate-300 rounded bg-white"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        {unitInfo.hasMultiUnit ? (
                          <select
                            value={unitInfo.mode}
                            onChange={(e) => {
                              const nextMode = e.target.value as BillingUnitMode;
                              const nextInfo = resolveUnitOption(item, nextMode);
                              const tierBase =
                                selectedParty?.customPrices?.[item.id] ??
                                (pricingTier === 'wholesale'
                                  ? item.wholesalePrice
                                  : item.retailPrice);
                              const nextRate =
                                nextInfo.convFactor > 1
                                  ? round2(tierBase / nextInfo.convFactor)
                                  : tierBase;
                              updateLine(line.key, {
                                billingUnitMode: nextMode,
                                customRate: nextRate,
                              });
                            }}
                            className="w-full h-8 px-1 text-[11px] font-mono-num font-semibold border border-slate-300 rounded bg-white"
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
                          <span className="font-mono-num text-[11px] font-semibold text-slate-600">
                            {unitInfo.unit}
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={rateDrafts[line.key] ?? String(effRate)}
                            onFocus={(e) => {
                              setRateDrafts((p) => ({ ...p, [line.key]: String(effRate) }));
                              e.currentTarget.select();
                            }}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (!/^\d*\.?\d{0,2}$/.test(raw)) return;
                              setRateDrafts((p) => ({ ...p, [line.key]: raw }));
                              if (raw === '' || raw === '.') return;
                              const parsed = Number(raw);
                              if (Number.isFinite(parsed) && parsed >= 0) {
                                updateLine(line.key, { customRate: parsed });
                              }
                            }}
                            onBlur={() =>
                              setRateDrafts((p) => {
                                const next = { ...p };
                                delete next[line.key];
                                return next;
                              })
                            }
                            className="w-20 h-8 px-1.5 text-right font-mono-num border border-slate-300 rounded bg-white"
                          />
                          {partyId !== 'pty_walkin' && !isAdhoc && (
                            <button
                              type="button"
                              onClick={() => handleSaveSingleRate(item, effRate, unitInfo.mode)}
                              title={
                                isSavedMatch
                                  ? `Saved party rate: ₹${primaryEquiv}/${item.unit}`
                                  : `Save ₹${primaryEquiv}/${item.unit} as rate for ${selectedParty?.name || 'Party'}`
                              }
                              className={`p-1 rounded ${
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
                          )}
                        </div>
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={amountDrafts[line.key] ?? computed.lineTotal.toFixed(2)}
                          onFocus={(e) => {
                            setAmountDrafts((p) => ({
                              ...p,
                              [line.key]: computed.lineTotal.toFixed(2),
                            }));
                            e.currentTarget.select();
                          }}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (!/^\d*\.?\d{0,2}$/.test(raw)) return;
                            setAmountDrafts((p) => ({ ...p, [line.key]: raw }));
                            if (raw === '' || raw === '.') return;
                            const parsed = Number(raw);
                            if (Number.isFinite(parsed) && parsed >= 0) {
                              handleAmountChange(line.key, line.qty, parsed, computed.gstRate);
                            }
                          }}
                          onBlur={() =>
                            setAmountDrafts((p) => {
                              const next = { ...p };
                              delete next[line.key];
                              return next;
                            })
                          }
                          className="w-24 h-8 px-1.5 text-right font-mono-num font-bold text-slate-900 border border-slate-300 rounded bg-white"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            setLines((prev) => prev.filter((l) => l.key !== line.key))
                          }
                          aria-label={`Remove ${item.name}`}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {resolvedLines.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-400">
                      No items in this bill. Search above to add an item.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Payment & Totals */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Payment Mode
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'cash', label: 'Cash', keyHint: 'Alt+C' },
                      { id: 'udhar', label: 'Credit', keyHint: 'Alt+K' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      title={`${m.label} (${m.keyHint})`}
                      aria-keyshortcuts={m.keyHint}
                      onClick={() => {
                        setPayMode(m.id);
                        setPaidTouched(true);
                        setPaidAmountDraft(m.id === 'udhar' ? '0' : String(summary.grandTotal));
                      }}
                      className={`h-8 rounded text-[11px] font-semibold border inline-flex items-center justify-center gap-1.5 ${
                        payMode === m.id
                          ? 'bg-[#0B2545] text-white border-[#0B2545]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span>{m.label}</span>
                      <kbd
                        className={`px-1 py-0.5 text-[9px] font-mono-num font-medium leading-none rounded ${
                          payMode === m.id
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {m.keyHint}
                      </kbd>
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between gap-3">
                <label className="text-[11px] font-semibold text-slate-600">
                  Amount Received (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={paidTouched ? paidAmountDraft : String(effectivePaid)}
                  onFocus={(e) => {
                    setPaidTouched(true);
                    setPaidAmountDraft(String(effectivePaid));
                    e.currentTarget.select();
                  }}
                  onChange={(e) => {
                    setPaidTouched(true);
                    setPaidAmountDraft(e.target.value);
                  }}
                  className="w-32 h-8 px-2 text-right font-mono-num font-bold border border-slate-300 rounded bg-white"
                />
              </div>
              {partyId !== 'pty_walkin' && (
                <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-blue-800 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={savePartyRates}
                    onChange={(e) => setSavePartyRates(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-blue-700"
                  />
                  <span>Save updated item rates for {selectedParty?.name || 'Party'}</span>
                </label>
              )}
            </div>

            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono-num">{formatINR(summary.subtotal)}</span>
              </div>
              {billingMode === 'gst' && (
                <div className="flex justify-between text-slate-600">
                  <span>GST Total</span>
                  <span className="font-mono-num">{formatINR(summary.taxTotal)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>Round Off</span>
                <span className="font-mono-num">
                  {summary.roundOff >= 0 ? `+${summary.roundOff}` : summary.roundOff}
                </span>
              </div>
              <div className="pt-1.5 border-t border-slate-200 flex justify-between items-baseline">
                <span className="font-bold text-slate-900">New Bill Total</span>
                <span className="text-lg font-bold font-mono-num text-[#0B2545]">
                  {formatINR(summary.grandTotal)}
                </span>
              </div>
              <div className="flex justify-between text-[11px] font-mono-num">
                <span className="text-slate-500">
                  {payMode === 'udhar' ? 'Balance (Credit)' : 'Balance / Credit Due'}
                </span>
                <span className={balanceDue > 0 ? 'font-bold text-rose-700' : 'text-emerald-700 font-semibold'}>
                  {formatINR(balanceDue)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-white flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg"
          >
            Save Changes
          </button>
        </div>
      </div>
    </div>
  );
}
