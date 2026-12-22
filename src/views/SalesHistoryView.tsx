import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  IndianRupee,
  Loader2,
  MessageCircle,
  Pencil,
  Printer,
  RotateCcw,
  Search,
  Share2,
  X,
} from 'lucide-react';
import { isPostedFinancialSale, usePosStore } from '../contexts/PosStoreContext';
import { PosInvoice, SalesDocType } from '../types/pos';
import {
  buildUpiUri,
  formatDateTimeIN,
  formatINR,
  getPaidAmountFromSplit,
  round2,
} from '../utils/posMath';
import { shareBillImageOnWhatsApp } from '../utils/shareCardImage';
import { SALES_DOC_LABELS } from '../utils/invoiceThemes';
import { ThermalReceiptModal } from '../components/ThermalReceiptModal';
import { EditBillModal } from '../components/EditBillModal';
import { QrCodeCanvas } from '../components/QrCodeCanvas';

type DocFilterId = 'all' | 'dues' | SalesDocType;

const DOC_FILTER_TABS: Array<{ id: DocFilterId; label: string }> = [
  { id: 'all', label: 'All Docs' },
  { id: 'tax_invoice', label: 'Tax Invoices' },
  { id: 'non_gst_bill', label: 'Non-GST' },
  { id: 'estimate', label: 'Estimates' },
  { id: 'proforma', label: 'Proforma' },
  { id: 'sale_order', label: 'Sale Orders' },
  { id: 'delivery_challan', label: 'Challans' },
  { id: 'credit_note', label: 'Credit Notes' },
  { id: 'dues', label: 'Partial Dues' },
];

export function SalesHistoryView({ onRecallToPos }: { onRecallToPos: () => void }) {
  const {
    dbState,
    activeStaff,
    createReturnInvoice,
    convertSalesDocToInvoice,
    removeHeldCart,
    collectInvoicePayment,
  } = usePosStore();
  const canSeeProfit = activeStaff.permissions.viewProfitReports;
  const { invoices, heldCarts, parties, shop } = dbState;

  const [search, setSearch] = useState('');
  const [partyFilter, setPartyFilter] = useState<string>('all');
  const [docFilter, setDocFilter] = useState<DocFilterId>('all');
  const [previewInvoice, setPreviewInvoice] = useState<PosInvoice | null>(null);
  const [editingInvoice, setEditingInvoice] = useState<PosInvoice | null>(null);
  const [sharingBillId, setSharingBillId] = useState<string | null>(null);
  const [shareBillNotice, setShareBillNotice] = useState('');

  // Collect Partial / Due Payment modal state
  const [dueInvoice, setDueInvoice] = useState<PosInvoice | null>(null);
  const [duePayAmt, setDuePayAmt] = useState('');
  const [duePayMode, setDuePayMode] = useState<'cash' | 'upi' | 'card' | 'bank' | 'cheque'>('upi');
  const [dueChequeNo, setDueChequeNo] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (partyFilter !== 'all' && inv.partyId !== partyFilter) return false;
      const dt: SalesDocType = inv.docType || (inv.isReturn ? 'credit_note' : 'tax_invoice');
      if (docFilter === 'dues') {
        if (!isPostedFinancialSale(inv) || inv.isReturn || inv.splitPayment.udhar <= 0) return false;
      } else if (docFilter !== 'all') {
        if (dt !== docFilter) return false;
      }
      if (q) {
        return (
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.partyName.toLowerCase().includes(q) ||
          (inv.counterId || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [invoices, search, partyFilter, docFilter]);

  function openCollectDueModal(inv: PosInvoice) {
    setDueInvoice(inv);
    setDuePayAmt(String(inv.splitPayment.udhar));
    setDuePayMode('upi');
    setDueChequeNo('');
  }

  function handleCollectDueSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!dueInvoice) return;
    const amt = round2(Math.max(0, Number(duePayAmt) || 0));
    if (amt <= 0) return;
    collectInvoicePayment({
      invoiceId: dueInvoice.id,
      amount: amt,
      mode: duePayMode,
      chequeNo: duePayMode === 'cheque' ? dueChequeNo : undefined,
    });
    setDueInvoice(null);
    setDuePayAmt('');
    setDueChequeNo('');
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Sales Documents, Quotations, Challans & Partial Dues
          </h2>
          <p className="text-xs text-slate-500">
            Print 58mm/80mm/A4/A5 invoices, share Bill PNG images on WhatsApp, convert quotes/challans, collect partial dues, or issue Credit Notes
          </p>
        </div>
      </div>

      {shareBillNotice && (
        <div className="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5 text-xs text-emerald-900">
          <span>{shareBillNotice}</span>
          <button
            type="button"
            onClick={() => setShareBillNotice('')}
            className="text-emerald-700 hover:text-emerald-950 font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

      {heldCarts.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-amber-900">
              Held / Parked Bills ({heldCarts.length}/5)
            </h3>
            <button
              type="button"
              onClick={onRecallToPos}
              className="text-xs font-medium text-[#0B2545] hover:underline"
            >
              Go to Quick POS to Recall
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {heldCarts.map((hc) => (
              <div
                key={hc.id}
                className="bg-white border border-amber-300 rounded-lg px-3 py-2 text-xs flex items-center gap-3"
              >
                <span className="font-semibold text-slate-900">{hc.label}</span>
                <span className="text-slate-500 font-mono-num">
                  {hc.lines.length} items · {hc.createdAt}
                </span>
                <button
                  type="button"
                  onClick={() => removeHeldCart(hc.id)}
                  className="text-rose-700 hover:underline"
                >
                  Discard
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search & Filter */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search doc number, party, or counter..."
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B2545]"
            />
          </div>
          <select
            value={partyFilter}
            onChange={(e) => setPartyFilter(e.target.value)}
            aria-label="Filter by Party"
            className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-800"
          >
            <option value="all">All Parties</option>
            {parties
              .filter((p) => p.kind === 'customer')
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg flex-wrap">
          {DOC_FILTER_TABS.map((tVal) => (
            <button
              key={tVal.id}
              type="button"
              onClick={() => setDocFilter(tVal.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                docFilter === tVal.id
                  ? 'bg-[#0B2545] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tVal.label}
            </button>
          ))}
        </div>
      </div>

      {/* Vyapar-Style Mobile Sale Invoice Cards (md:hidden) */}
      <div className="md:hidden space-y-2.5">
        {filtered.map((inv) => {
          const dt: SalesDocType = inv.docType || (inv.isReturn ? 'credit_note' : 'tax_invoice');
          const posted = isPostedFinancialSale(inv);
          const docMeta = SALES_DOC_LABELS[dt];
          const dueAmt = inv.splitPayment.udhar;
          const canConvert = !posted && !inv.convertedToInvoiceId;

          return (
            <article
              key={inv.id}
              className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5"
            >
              <button
                type="button"
                onClick={() => setPreviewInvoice(inv)}
                className="w-full flex items-start justify-between gap-3 text-left"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900 truncate">{inv.partyName}</p>
                  <p className="text-[11px] text-slate-500 font-mono-num truncate mt-0.5">
                    {inv.invoiceNumber}
                    <span aria-hidden="true"> · </span>
                    {docMeta.badge}
                    <span aria-hidden="true"> · </span>
                    {formatDateTimeIN(inv.createdAt)}
                  </p>
                  <p className="text-[11px] mt-0.5 font-medium">
                    {posted ? (
                      !inv.isReturn && dueAmt > 0 ? (
                        <span className="text-amber-700 font-mono-num font-semibold">
                          Due {formatINR(dueAmt, 0)}
                        </span>
                      ) : (
                        <span className="text-emerald-700">
                          {inv.isReturn ? 'Return Credit' : 'Paid'}
                        </span>
                      )
                    ) : inv.convertedToInvoiceNumber ? (
                      <span className="text-emerald-700">
                        Converted → {inv.convertedToInvoiceNumber}
                      </span>
                    ) : (
                      <span className="text-amber-700">Open {docMeta.badge}</span>
                    )}
                    {canSeeProfit && posted && (
                      <span className="ml-2 text-slate-400 font-mono-num">
                        · Profit {formatINR(inv.totalProfit, 0)}
                      </span>
                    )}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <p
                    className={`text-sm font-mono-num font-bold ${
                      inv.isReturn ? 'text-rose-700' : 'text-slate-900'
                    }`}
                  >
                    {formatINR(inv.grandTotal, 0)}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {inv.lineItems.length} items
                  </p>
                </div>
              </button>

              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-end gap-1.5">
                {canConvert && (
                  <button
                    type="button"
                    onClick={() => {
                      const converted = convertSalesDocToInvoice(inv.id);
                      if (converted) setPreviewInvoice(converted);
                    }}
                    className="h-9 px-2.5 rounded-lg bg-[#0B2545] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    Convert
                  </button>
                )}
                {posted && !inv.isReturn && dueAmt > 0 && (
                  <button
                    type="button"
                    onClick={() => openCollectDueModal(inv)}
                    className="h-9 px-2.5 rounded-lg bg-orange-600 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    <IndianRupee className="w-3.5 h-3.5" />
                    Pay Due
                  </button>
                )}
                <button
                  type="button"
                  disabled={sharingBillId === inv.id}
                  onClick={async () => {
                    const partyPhone =
                      inv.partyPhone ||
                      parties.find((p) => p.id === inv.partyId)?.phone ||
                      '';
                    setSharingBillId(inv.id);
                    try {
                      const notice = await shareBillImageOnWhatsApp({
                        invoice: inv,
                        shop,
                        partyPhone,
                      });
                      setShareBillNotice(notice);
                    } finally {
                      setSharingBillId(null);
                    }
                  }}
                  className="h-9 px-2.5 rounded-lg bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-60"
                >
                  {sharingBillId === inv.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5" />
                  )}
                  Share
                </button>
                {!inv.isReturn && (
                  <button
                    type="button"
                    onClick={() => setEditingInvoice(inv)}
                    className="h-9 px-2.5 rounded-lg bg-amber-50 border border-amber-300 text-[#0B2545] text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewInvoice(inv)}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
                {posted &&
                  !inv.isReturn &&
                  !invoices.some((r) => r.returnedFromId === inv.id) && (
                    <button
                      type="button"
                      onClick={() => {
                        const ret = createReturnInvoice(inv);
                        setPreviewInvoice(ret);
                      }}
                      className="h-9 px-2.5 rounded-lg border border-rose-200 text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Return
                    </button>
                  )}
              </div>
            </article>
          );
        })}
        {filtered.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl py-8 text-center text-xs text-slate-400">
            No matching sales documents found.
          </div>
        )}
      </div>

      {/* Documents Table (Desktop unchanged) */}
      <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[920px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">Document #</th>
                <th className="py-2.5 px-3">Date & Counter</th>
                <th className="py-2.5 px-3">Party</th>
                <th className="py-2.5 px-3">Payment / Conversion Status</th>
                <th className="py-2.5 px-3 text-right">Total</th>
                {canSeeProfit && <th className="py-2.5 px-3 text-right">Profit (₹)</th>}
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.map((inv) => {
                const dt: SalesDocType = inv.docType || (inv.isReturn ? 'credit_note' : 'tax_invoice');
                const posted = isPostedFinancialSale(inv);
                const docMeta = SALES_DOC_LABELS[dt];
                const paidAmt = getPaidAmountFromSplit(inv.splitPayment);
                const dueAmt = inv.splitPayment.udhar;
                const splitParts = [
                  inv.splitPayment.cash > 0 ? `Cash ₹${inv.splitPayment.cash}` : '',
                  inv.splitPayment.upi > 0 ? `UPI ₹${inv.splitPayment.upi}` : '',
                  inv.splitPayment.card > 0 ? `Card ₹${inv.splitPayment.card}` : '',
                  (inv.splitPayment.bank || 0) > 0 ? `Bank ₹${inv.splitPayment.bank}` : '',
                  (inv.splitPayment.cheque || 0) > 0
                    ? `Chq ₹${inv.splitPayment.cheque}${inv.splitPayment.chequeNo ? ` (#${inv.splitPayment.chequeNo})` : ''}`
                    : '',
                  (inv.splitPayment.loyaltyRedeemed || 0) > 0
                    ? `Pts -₹${inv.splitPayment.loyaltyRedeemed}`
                    : '',
                  dueAmt > 0 ? `Due ₹${dueAmt}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ');

                const canConvert = !posted && !inv.convertedToInvoiceId;

                return (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="font-mono-num font-semibold text-slate-900">
                          {inv.invoiceNumber}
                        </p>
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-semibold rounded ${
                            dt === 'credit_note'
                              ? 'bg-rose-100 text-rose-800'
                              : dt === 'non_gst_bill'
                                ? 'bg-slate-200 text-slate-800'
                                : posted
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {docMeta.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 capitalize">
                        {inv.pricingTier} · {inv.lineItems.length} items
                        {inv.taxMode === 'exclusive' ? ' · Tax-Excl' : ''}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-xs font-mono-num text-slate-600">
                      <p>{formatDateTimeIN(inv.createdAt)}</p>
                      <p className="text-[10px] text-slate-400">
                        {inv.counterId || 'Counter-1'}
                        {inv.convertedFromNumber ? ` · From ${inv.convertedFromNumber}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-900">{inv.partyName}</td>
                    <td className="py-3 px-3 text-xs font-mono-num">
                      {posted ? (
                        <>
                          <p className="text-slate-700">{splitParts || '-'}</p>
                          {!inv.isReturn && dueAmt > 0 && (
                            <p className="text-[11px] font-semibold text-orange-700 mt-0.5">
                              {paidAmt > 0
                                ? `Partial Paid · Due ${formatINR(dueAmt)}`
                                : `Unpaid · Due ${formatINR(dueAmt)}`}
                            </p>
                          )}
                          {!inv.isReturn && dueAmt <= 0 && (
                            <p className="text-[11px] font-medium text-emerald-700 mt-0.5">
                              Fully Paid
                            </p>
                          )}
                        </>
                      ) : inv.convertedToInvoiceNumber ? (
                        <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded">
                          Converted → {inv.convertedToInvoiceNumber}
                        </span>
                      ) : (
                        <span className="text-[11px] text-amber-700 font-medium">
                          Draft / Open {docMeta.badge}
                          {inv.validUntil ? ` · Valid ${inv.validUntil}` : ''}
                        </span>
                      )}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono-num font-semibold ${
                        inv.isReturn ? 'text-rose-700' : 'text-slate-900'
                      }`}
                    >
                      {formatINR(inv.grandTotal)}
                    </td>
                    {canSeeProfit && (
                      <td className="py-3 px-3 text-right font-mono-num text-emerald-700 font-medium">
                        {posted ? formatINR(inv.totalProfit) : '—'}
                      </td>
                    )}
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                        {canConvert && (
                          <button
                            type="button"
                            onClick={() => {
                              const converted = convertSalesDocToInvoice(inv.id);
                              if (converted) setPreviewInvoice(converted);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#0B2545] rounded-md hover:bg-slate-800"
                          >
                            <ArrowRightLeft className="w-3 h-3" />
                            Convert to Tax Invoice
                          </button>
                        )}
                        {posted && !inv.isReturn && dueAmt > 0 && (
                          <button
                            type="button"
                            onClick={() => openCollectDueModal(inv)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-orange-600 rounded-md hover:bg-orange-700"
                          >
                            <IndianRupee className="w-3 h-3" />
                            Pay Due
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={sharingBillId === inv.id}
                          onClick={async () => {
                            const partyPhone =
                              inv.partyPhone ||
                              parties.find((p) => p.id === inv.partyId)?.phone ||
                              '';
                            setSharingBillId(inv.id);
                            try {
                              const notice = await shareBillImageOnWhatsApp({
                                invoice: inv,
                                shop,
                                partyPhone,
                              });
                              setShareBillNotice(notice);
                            } finally {
                              setSharingBillId(null);
                            }
                          }}
                          title="Share Bill in Image (PNG) format on WhatsApp"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-60"
                        >
                          {sharingBillId === inv.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Share2 className="w-3.5 h-3.5" />
                          )}
                          <MessageCircle className="w-3 h-3" />
                          WA Image
                        </button>
                        {!inv.isReturn && (
                          <button
                            type="button"
                            onClick={() => setEditingInvoice(inv)}
                            title="Edit items, qty, rate, customer, or payment mode"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#0B2545] bg-amber-50 border border-amber-300 rounded-md hover:bg-amber-100"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPreviewInvoice(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Print
                        </button>
                        {posted &&
                          !inv.isReturn &&
                          !invoices.some((r) => r.returnedFromId === inv.id) && (
                            <button
                              type="button"
                              onClick={() => {
                                const ret = createReturnInvoice(inv);
                                setPreviewInvoice(ret);
                              }}
                              title="Issue Full Sales Return / Credit Note & Restore Stock"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-700 border border-rose-200 rounded-md hover:bg-rose-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Return
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-slate-400">
                    No matching sales documents found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Partial / Due Collection Modal */}
      {dueInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#0B2545] text-white">
              <div>
                <h3 className="text-sm font-semibold">Collect Partial / Due Payment</h3>
                <p className="text-[11px] text-slate-300 font-mono-num">
                  {dueInvoice.invoiceNumber} · {dueInvoice.partyName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDueInvoice(null)}
                className="p-1 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCollectDueSubmit} className="p-5 space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 grid grid-cols-3 gap-2 text-xs font-mono-num">
                <div>
                  <span className="text-slate-500 block font-sans">Bill Total</span>
                  <span className="font-semibold text-slate-900">
                    {formatINR(dueInvoice.grandTotal)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block font-sans">Paid So Far</span>
                  <span className="font-semibold text-emerald-700">
                    {formatINR(getPaidAmountFromSplit(dueInvoice.splitPayment))}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block font-sans">Due Balance</span>
                  <span className="font-bold text-orange-700">
                    {formatINR(dueInvoice.splitPayment.udhar)}
                  </span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-700">Amount Paying Now (₹)</label>
                  <div className="flex gap-1.5">
                    {[0.25, 0.5, 1].map((frac) => (
                      <button
                        key={frac}
                        type="button"
                        onClick={() =>
                          setDuePayAmt(String(round2(dueInvoice.splitPayment.udhar * frac)))
                        }
                        className="px-2 py-0.5 text-[10px] font-mono-num font-semibold bg-slate-100 hover:bg-slate-200 rounded text-slate-700"
                      >
                        {frac === 1 ? 'Full' : `${frac * 100}%`}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  min="1"
                  max={dueInvoice.splitPayment.udhar}
                  step="any"
                  value={duePayAmt}
                  onChange={(e) => setDuePayAmt(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Payment Mode</label>
                <div className="grid grid-cols-5 gap-1.5">
                  {(['cash', 'upi', 'card', 'bank', 'cheque'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDuePayMode(m)}
                      className={`py-2 text-xs font-semibold rounded-lg border uppercase ${
                        duePayMode === m
                          ? 'bg-[#0B2545] text-white border-[#0B2545]'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {duePayMode === 'cheque' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Cheque Number / Bank Reference
                  </label>
                  <input
                    type="text"
                    value={dueChequeNo}
                    onChange={(e) => setDueChequeNo(e.target.value)}
                    placeholder="e.g. 448910 · SBI"
                    className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              {duePayMode === 'upi' && Number(duePayAmt) > 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-col items-center gap-1.5">
                  <QrCodeCanvas
                    value={buildUpiUri(shop, Number(duePayAmt) || 0, dueInvoice.invoiceNumber)}
                    size={128}
                    alt="UPI Due Payment QR"
                  />
                  <span className="text-[11px] font-mono-num text-slate-600">
                    Scan to pay {formatINR(Number(duePayAmt) || 0)} to {shop.upiId}
                  </span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDueInvoice(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg"
                >
                  Record Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ThermalReceiptModal
        invoice={previewInvoice}
        shop={shop}
        partyPhone={
          previewInvoice
            ? previewInvoice.partyPhone ||
              parties.find((p) => p.id === previewInvoice.partyId)?.phone
            : undefined
        }
        onClose={() => setPreviewInvoice(null)}
      />

      {editingInvoice && (
        <EditBillModal
          invoice={editingInvoice}
          onClose={() => setEditingInvoice(null)}
          onSaved={(updated) => {
            setShareBillNotice(
              `Updated ${updated.invoiceNumber} · New Total ${formatINR(updated.grandTotal)}`,
            );
          }}
        />
      )}
    </div>
  );
}
