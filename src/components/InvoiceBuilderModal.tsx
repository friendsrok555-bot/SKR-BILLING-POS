import React, { useEffect, useState } from 'react';
import { Loader2, Plus, ScanBarcode, Trash2, X } from 'lucide-react';
import {
  Business,
  DocType,
  InventoryItem,
  InvoiceLineItem,
  InvoiceStatus,
  Party,
  PaymentMode,
} from '../types/accounting';
import {
  addDaysISO,
  computeInvoiceTotals,
  computeLineItem,
  formatINR,
  GST_RATES,
  INDIAN_STATES,
  round2,
  todayISO,
} from '../utils/indianGst';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { VoiceInvoiceDraft } from './VoiceInvoiceModal';

interface DraftLine {
  itemId?: string;
  name: string;
  hsnCode: string;
  qty: number;
  unit: string;
  rate: number;
  discountPct: number;
  gstRate: number;
}

interface InvoiceBuilderModalProps {
  open: boolean;
  onClose: () => void;
  business: Business;
  parties: Party[];
  items: InventoryItem[];
  defaultDocType?: DocType;
  voiceDraft?: VoiceInvoiceDraft | null;
  onQuickCreateParty: (name: string, type: 'customer' | 'supplier', stateCode: string) => Promise<string>;
  onSaveInvoice: (payload: {
    docType: DocType;
    invoiceNumber: string;
    invoiceDate: string;
    dueDate?: string;
    partyId: string;
    partyName: string;
    partyPhone?: string;
    partyGstin?: string;
    placeOfSupplyStateCode: string;
    isInterState: boolean;
    lineItems: InvoiceLineItem[];
    subtotal: number;
    discountTotal: number;
    cgstTotal: number;
    sgstTotal: number;
    igstTotal: number;
    taxTotal: number;
    roundOff: number;
    grandTotal: number;
    paidAmount: number;
    balanceDue: number;
    status: InvoiceStatus;
    paymentMode: PaymentMode;
    notes?: string;
  }) => Promise<void>;
}

export function InvoiceBuilderModal({
  open,
  onClose,
  business,
  parties,
  items,
  defaultDocType = 'sale',
  voiceDraft,
  onQuickCreateParty,
  onSaveInvoice,
}: InvoiceBuilderModalProps) {
  const [docType, setDocType] = useState<DocType>(defaultDocType);
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState(addDaysISO(todayISO(), 15));
  const [partyId, setPartyId] = useState('');
  const [newPartyName, setNewPartyName] = useState('');
  const [placeOfSupply, setPlaceOfSupply] = useState(business.stateCode);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('cash');
  const [paidAmountInput, setPaidAmountInput] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    const typeToUse = voiceDraft?.docType ?? defaultDocType;
    setDocType(typeToUse);
    const today = todayISO();
    setInvoiceDate(today);
    setDueDate(addDaysISO(today, 15));

    if (typeToUse === 'sale') {
      setInvoiceNumber(`${business.invoicePrefix}-${String(business.nextInvoiceNo || 1).padStart(4, '0')}`);
    } else if (typeToUse === 'estimate') {
      setInvoiceNumber(`EST-${String(Math.floor(100 + Math.random() * 900))}`);
    } else {
      setInvoiceNumber(`PUR-${String(Math.floor(1000 + Math.random() * 9000))}`);
    }

    if (voiceDraft) {
      const matchedP =
        parties.find((p) => p.id === voiceDraft.matchedPartyId) ||
        parties.find((p) => p.name.toLowerCase().includes(voiceDraft.partyName.toLowerCase()));
      if (matchedP) {
        setPartyId(matchedP.id);
        setNewPartyName('');
        setPlaceOfSupply(matchedP.stateCode);
      } else {
        setPartyId('__new__');
        setNewPartyName(voiceDraft.partyName || 'Walk-in Customer');
        setPlaceOfSupply(business.stateCode);
      }
      setPaymentMode(voiceDraft.paymentMode === 'credit' ? 'credit' : 'cash');
      setNotes(voiceDraft.notes || '');
      const draftLines: DraftLine[] = voiceDraft.items.map((vi) => {
        const cat =
          items.find((i) => i.id === vi.matchedItemId) ||
          items.find((i) => i.name.toLowerCase().includes(vi.name.toLowerCase()));
        return {
          itemId: cat?.id,
          name: cat?.name || vi.name,
          hsnCode: cat?.hsnCode || '',
          qty: vi.qty || 1,
          unit: cat?.unit || 'PCS',
          rate: vi.rate ?? (typeToUse === 'purchase' ? cat?.purchasePrice : cat?.salePrice) ?? 0,
          discountPct: vi.discountPct ?? 0,
          gstRate: vi.gstRate ?? cat?.gstRate ?? 18,
        };
      });
      setLines(
        draftLines.length > 0
          ? draftLines
          : [{ name: '', hsnCode: '', qty: 1, unit: 'PCS', rate: 0, discountPct: 0, gstRate: 18 }],
      );
      setPaidAmountInput('');
    } else {
      const firstParty =
        parties.find((p) => (typeToUse === 'purchase' ? p.type !== 'customer' : p.type !== 'supplier')) ||
        parties[0];
      if (firstParty) {
        setPartyId(firstParty.id);
        setNewPartyName('');
        setPlaceOfSupply(firstParty.stateCode);
      } else {
        setPartyId('__new__');
        setNewPartyName('');
        setPlaceOfSupply(business.stateCode);
      }
      setPaymentMode('upi');
      setNotes('');
      setPaidAmountInput('');
      setLines([{ name: '', hsnCode: '', qty: 1, unit: 'PCS', rate: 0, discountPct: 0, gstRate: 18 }]);
    }
  }, [open, defaultDocType, voiceDraft, business, parties, items]);

  if (!open) return null;

  const isInterState = placeOfSupply !== business.stateCode;
  const computedLines = lines
    .filter((l) => l.name.trim() !== '')
    .map((l) =>
      computeLineItem({
        itemId: l.itemId,
        name: l.name,
        hsnCode: l.hsnCode,
        qty: l.qty,
        unit: l.unit,
        rate: l.rate,
        discountPct: l.discountPct,
        gstRate: l.gstRate,
        isInterState,
      }),
    );
  const totals = computeInvoiceTotals(computedLines);

  const defaultPaid = paymentMode === 'credit' || docType === 'estimate' ? 0 : totals.grandTotal;
  const paidAmount =
    paidAmountInput !== ''
      ? Math.min(totals.grandTotal, Math.max(0, round2(Number(paidAmountInput) || 0)))
      : defaultPaid;
  const balanceDue = round2(Math.max(0, totals.grandTotal - paidAmount));
  const status: InvoiceStatus =
    balanceDue <= 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid';

  function handleSelectParty(id: string) {
    setPartyId(id);
    const p = parties.find((x) => x.id === id);
    if (p) {
      setPlaceOfSupply(p.stateCode);
    }
  }

  function handleSelectCatalogItem(index: number, itemId: string) {
    const it = items.find((i) => i.id === itemId);
    if (!it) return;
    setLines((prev) =>
      prev.map((l, idx) =>
        idx === index
          ? {
              itemId: it.id,
              name: it.name,
              hsnCode: it.hsnCode || '',
              qty: l.qty || 1,
              unit: it.unit,
              rate: docType === 'purchase' ? it.purchasePrice : it.salePrice,
              discountPct: l.discountPct,
              gstRate: it.gstRate,
            }
          : l,
      ),
    );
  }

  function handleBarcodeScanned(_code: string, matched?: InventoryItem) {
    if (!matched) {
      setError(`No inventory item found with barcode "${_code}". Add it in Inventory first.`);
      return;
    }
    setLines((prev) => {
      const existingIdx = prev.findIndex((l) => l.itemId === matched.id);
      if (existingIdx >= 0) {
        return prev.map((l, i) => (i === existingIdx ? { ...l, qty: l.qty + 1 } : l));
      }
      const emptyIdx = prev.findIndex((l) => !l.name.trim());
      const newLine: DraftLine = {
        itemId: matched.id,
        name: matched.name,
        hsnCode: matched.hsnCode || '',
        qty: 1,
        unit: matched.unit,
        rate: docType === 'purchase' ? matched.purchasePrice : matched.salePrice,
        discountPct: 0,
        gstRate: matched.gstRate,
      };
      if (emptyIdx >= 0) {
        return prev.map((l, i) => (i === emptyIdx ? newLine : l));
      }
      return [...prev, newLine];
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (computedLines.length === 0) {
      setError('Add at least one item to generate the invoice.');
      return;
    }
    if (partyId === '__new__' && !newPartyName.trim()) {
      setError('Enter a party name or select an existing party.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      let resolvedPartyId = partyId;
      let resolvedPartyName = '';
      let resolvedPhone = '';
      let resolvedGstin = '';

      if (partyId === '__new__') {
        resolvedPartyName = newPartyName.trim();
        resolvedPartyId = await onQuickCreateParty(
          resolvedPartyName,
          docType === 'purchase' ? 'supplier' : 'customer',
          placeOfSupply,
        );
      } else {
        const p = parties.find((x) => x.id === partyId);
        if (!p) throw new Error('Selected party not found.');
        resolvedPartyName = p.name;
        resolvedPhone = p.phone || '';
        resolvedGstin = p.gstin || '';
      }

      await onSaveInvoice({
        docType,
        invoiceNumber: invoiceNumber.trim() || 'INV-0001',
        invoiceDate,
        dueDate,
        partyId: resolvedPartyId,
        partyName: resolvedPartyName,
        partyPhone: resolvedPhone || undefined,
        partyGstin: resolvedGstin || undefined,
        placeOfSupplyStateCode: placeOfSupply,
        isInterState,
        lineItems: computedLines,
        ...totals,
        paidAmount,
        balanceDue,
        status,
        paymentMode,
        notes: notes.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save invoice.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[94vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-white">
          <div className="flex items-center gap-3 flex-wrap">
            <h3 className="text-base font-semibold text-slate-900">GST Invoice & Voucher Builder</h3>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['sale', 'purchase', 'estimate'] as DocType[]).map((dt) => (
                <button
                  key={dt}
                  type="button"
                  onClick={() => setDocType(dt)}
                  className={`px-3 py-1 text-xs font-medium rounded-md capitalize ${
                    docType === dt ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {dt === 'sale' ? 'Sales Invoice' : dt === 'purchase' ? 'Purchase Bill' : 'Estimate'}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Header Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {docType === 'purchase' ? 'Supplier' : 'Customer / Party'} *
              </label>
              <select
                value={partyId}
                onChange={(e) => handleSelectParty(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.stateCode})
                  </option>
                ))}
                <option value="__new__">+ Quick Add New Party</option>
              </select>
              {partyId === '__new__' && (
                <input
                  type="text"
                  value={newPartyName}
                  onChange={(e) => setNewPartyName(e.target.value)}
                  placeholder="Enter new party name"
                  className="mt-2 w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Place of Supply (GST)</label>
              <select
                value={placeOfSupply}
                onChange={(e) => setPlaceOfSupply(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} - {s.name}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-slate-500">
                {isInterState ? 'Inter-State · IGST applies' : 'Intra-State · CGST + SGST applies'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Invoice Number *</label>
              <input
                type="text"
                required
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Date</label>
                <input
                  type="date"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Due Date</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>
          </div>

          {/* Line Items */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h4 className="text-sm font-semibold text-slate-900">Line Items</h4>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                >
                  <ScanBarcode className="w-3.5 h-3.5" />
                  Scan Barcode
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      { name: '', hsnCode: '', qty: 1, unit: 'PCS', rate: 0, discountPct: 0, gstRate: 18 },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Row
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse min-w-[780px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="py-2 px-3 w-56">Item / Product</th>
                    <th className="py-2 px-2 w-24">HSN</th>
                    <th className="py-2 px-2 w-20 text-right">Qty</th>
                    <th className="py-2 px-2 w-24 text-right">Rate (₹)</th>
                    <th className="py-2 px-2 w-20 text-right">Disc %</th>
                    <th className="py-2 px-2 w-24 text-right">GST %</th>
                    <th className="py-2 px-3 w-28 text-right">Amount (₹)</th>
                    <th className="py-2 px-2 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {lines.map((line, idx) => {
                    const calc = line.name.trim()
                      ? computeLineItem({ ...line, isInterState })
                      : null;
                    return (
                      <tr key={idx}>
                        <td className="p-2 space-y-1">
                          <select
                            value={line.itemId || ''}
                            onChange={(e) => handleSelectCatalogItem(idx, e.target.value)}
                            className="w-full px-2 py-1 text-xs border border-slate-200 rounded bg-slate-50"
                          >
                            <option value="">-- Pick from Inventory --</option>
                            {items.map((it) => (
                              <option key={it.id} value={it.id}>
                                {it.name} (Stk: {it.stockQty})
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={line.name}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, name: e.target.value } : l)),
                              )
                            }
                            placeholder="Item description"
                            className="w-full px-2 py-1 text-xs border border-slate-200 rounded"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={line.hsnCode}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, hsnCode: e.target.value } : l)),
                              )
                            }
                            placeholder="8471"
                            className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded font-mono-num"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={line.qty}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, qty: Number(e.target.value) || 0 } : l,
                                ),
                              )
                            }
                            className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded text-right font-mono-num"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={line.rate}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, rate: Number(e.target.value) || 0 } : l,
                                ),
                              )
                            }
                            className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded text-right font-mono-num"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="any"
                            value={line.discountPct}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, discountPct: Number(e.target.value) || 0 } : l,
                                ),
                              )
                            }
                            className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded text-right font-mono-num"
                          />
                        </td>
                        <td className="p-2">
                          <select
                            value={line.gstRate}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, gstRate: Number(e.target.value) } : l,
                                ),
                              )
                            }
                            className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded bg-white text-right font-mono-num"
                          >
                            {GST_RATES.map((r) => (
                              <option key={r} value={r}>
                                {r}%
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2 text-right font-mono-num text-xs font-semibold text-slate-900">
                          {calc ? formatINR(calc.total) : '₹0.00'}
                        </td>
                        <td className="p-2 text-center">
                          {lines.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1 text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Payment & Tax Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Payment Mode</label>
                  <select
                    value={paymentMode}
                    onChange={(e) => {
                      const mode = e.target.value as PaymentMode;
                      setPaymentMode(mode);
                      if (mode === 'credit') setPaidAmountInput('0');
                      else setPaidAmountInput('');
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="cash">Cash</option>
                    <option value="credit">Credit</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Amount Received (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={paidAmountInput !== '' ? paidAmountInput : String(defaultPaid)}
                    onChange={(e) => setPaidAmountInput(e.target.value)}
                    disabled={docType === 'estimate'}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
              </div>
              {docType !== 'estimate' && (
                <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono-num">
                  <span className="font-semibold text-slate-600">
                    {paymentMode === 'credit' ? 'Balance (Credit)' : 'Balance Due'}
                  </span>
                  <span className={balanceDue > 0 ? 'font-bold text-amber-700' : 'font-semibold text-emerald-700'}>
                    {formatINR(balanceDue)}
                  </span>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Notes / Terms</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Delivery note, warranty, or payment terms..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Taxable Subtotal</span>
                <span className="font-mono-num">{formatINR(totals.subtotal)}</span>
              </div>
              {isInterState ? (
                <div className="flex justify-between text-slate-600">
                  <span>IGST</span>
                  <span className="font-mono-num">{formatINR(totals.igstTotal)}</span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between text-slate-600">
                    <span>CGST</span>
                    <span className="font-mono-num">{formatINR(totals.cgstTotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>SGST</span>
                    <span className="font-mono-num">{formatINR(totals.sgstTotal)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between text-slate-500 text-xs">
                <span>Round Off</span>
                <span className="font-mono-num">{formatINR(totals.roundOff)}</span>
              </div>
              <div className="pt-2 border-t border-slate-200 flex justify-between font-semibold text-base text-slate-900">
                <span>Grand Total</span>
                <span className="font-mono-num">{formatINR(totals.grandTotal)}</span>
              </div>
              <div className="flex justify-between text-xs text-slate-600 pt-1">
                <span>Balance Due</span>
                <span className="font-mono-num font-semibold text-amber-700">{formatINR(balanceDue)}</span>
              </div>
            </div>
          </div>

          {error && <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">{error}</p>}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Save {docType === 'sale' ? 'GST Invoice' : docType === 'purchase' ? 'Purchase Bill' : 'Estimate'}
            </button>
          </div>
        </form>
      </div>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        items={items}
        onSelectBarcode={handleBarcodeScanned}
      />
    </div>
  );
}
