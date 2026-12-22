import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Download,
  IndianRupee,
  MessageSquare,
  Mic,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { Business, DocType, Invoice, Language } from '../types/accounting';
import { formatDateIN, formatINR } from '../utils/indianGst';
import { downloadInvoicePdf } from '../utils/pdfInvoice';

interface InvoicesViewProps {
  lang: Language;
  business: Business;
  invoices: Invoice[];
  initialFilterType?: DocType | 'all';
  onNewInvoice: (docType: DocType) => void;
  onOpenVoice: () => void;
  onRecordPayment: (inv: Invoice) => void;
  onOpenWhatsApp: (inv: Invoice) => void;
  onConvertEstimate: (inv: Invoice) => Promise<void>;
  onDeleteInvoice: (id: string) => Promise<void>;
}

export function InvoicesView({
  business,
  invoices,
  initialFilterType = 'all',
  onNewInvoice,
  onOpenVoice,
  onRecordPayment,
  onOpenWhatsApp,
  onConvertEstimate,
  onDeleteInvoice,
}: InvoicesViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<DocType | 'all'>(initialFilterType);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices
      .filter((inv) => {
        if (typeFilter !== 'all' && inv.docType !== typeFilter) return false;
        if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
        if (q) {
          return (
            inv.invoiceNumber.toLowerCase().includes(q) ||
            inv.partyName.toLowerCase().includes(q) ||
            (inv.partyGstin || '').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
  }, [invoices, search, typeFilter, statusFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {initialFilterType === 'purchase' ? 'Purchase Bills & ITC' : 'Sales Invoices, Purchases & Estimates'}
          </h2>
          <p className="text-xs text-slate-500">
            GST-compliant invoicing with automatic CGST/SGST or IGST calculation and PDF export
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onOpenVoice}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Mic className="w-4 h-4 text-emerald-700" />
            Voice AI Bill
          </button>
          <button
            type="button"
            onClick={() => onNewInvoice(initialFilterType === 'purchase' ? 'purchase' : 'sale')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {initialFilterType === 'purchase' ? 'New Purchase Bill' : 'New GST Invoice'}
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice number, party name, or GSTIN..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'sale', 'purchase', 'estimate'] as const).map((tVal) => (
              <button
                key={tVal}
                type="button"
                onClick={() => setTypeFilter(tVal)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize whitespace-nowrap ${
                  typeFilter === tVal ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {tVal === 'all' ? 'All' : tVal === 'sale' ? 'Sales' : tVal === 'purchase' ? 'Purchases' : 'Estimates'}
              </button>
            ))}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">All Status</option>
            <option value="paid">Paid</option>
            <option value="partial">Partial</option>
            <option value="unpaid">Unpaid</option>
            <option value="overdue">Overdue</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-600">No invoices match the selected filters.</p>
            <button
              type="button"
              onClick={() => onNewInvoice(typeFilter === 'purchase' ? 'purchase' : 'sale')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
            >
              <Plus className="w-4 h-4" />
              Create First Bill
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Invoice</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Party</th>
                  <th className="py-2.5 px-3 text-right">Taxable</th>
                  <th className="py-2.5 px-3 text-right">GST</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3 text-right">Balance</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 font-mono-num">{inv.invoiceNumber}</p>
                      <p className="text-xs text-slate-500 capitalize">
                        {inv.docType} · {inv.isInterState ? 'IGST' : 'CGST+SGST'}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 font-mono-num">
                      {formatDateIN(inv.invoiceDate)}
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-medium text-slate-900">{inv.partyName}</p>
                      <p className="text-xs text-slate-500 font-mono-num">
                        {inv.partyGstin || `State ${inv.placeOfSupplyStateCode}`}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right font-mono-num text-slate-700">
                      {formatINR(inv.subtotal)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-num text-slate-600">
                      {formatINR(inv.taxTotal)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-num font-semibold text-slate-900">
                      {formatINR(inv.grandTotal)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-num text-amber-700">
                      {formatINR(inv.balanceDue)}
                    </td>
                    <td className="py-3 px-3 text-xs font-medium">
                      <span
                        className={
                          inv.status === 'paid'
                            ? 'text-emerald-700'
                            : inv.status === 'overdue'
                              ? 'text-rose-700'
                              : 'text-amber-700'
                        }
                      >
                        {inv.status.charAt(0).toUpperCase() + inv.status.slice(1)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => downloadInvoicePdf(inv, business)}
                          title="Download PDF"
                          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenWhatsApp(inv)}
                          title="WhatsApp Share & Reminder"
                          className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg"
                        >
                          <MessageSquare className="w-4 h-4" />
                        </button>
                        {inv.docType === 'estimate' && (
                          <button
                            type="button"
                            onClick={() => onConvertEstimate(inv)}
                            title="Convert Estimate to Tax Invoice"
                            className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg"
                          >
                            <ArrowRightLeft className="w-4 h-4" />
                          </button>
                        )}
                        {inv.docType !== 'estimate' && inv.status !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => onRecordPayment(inv)}
                            title="Record Payment"
                            className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg"
                          >
                            <IndianRupee className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteInvoice(inv.id)}
                          title="Delete"
                          className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
