import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { Business, Expense, InventoryItem, Invoice, Party, Payment } from '../types/accounting';
import { formatDateIN, formatINR, round2 } from '../utils/indianGst';
import { downloadCsv } from '../utils/pdfInvoice';

interface ReportsViewProps {
  business: Business;
  invoices: Invoice[];
  expenses: Expense[];
  items: InventoryItem[];
  parties: Party[];
  payments: Payment[];
}

export function ReportsView({
  business,
  invoices,
  expenses,
  items,
  parties,
  payments,
}: ReportsViewProps) {
  const [activeReport, setActiveReport] = useState<'pnl' | 'gstr1' | 'gstr3b' | 'hsn'>('pnl');

  const reportData = useMemo(() => {
    const sales = invoices.filter((i) => i.docType === 'sale');
    const purchases = invoices.filter((i) => i.docType === 'purchase');

    const salesTaxable = sales.reduce((a, b) => a + b.subtotal, 0);
    const purchasesTaxable = purchases.reduce((a, b) => a + b.subtotal, 0);
    const expensesNet = expenses.reduce((a, e) => a + (e.amount - (e.itcEligible ? e.gstAmount : 0)), 0);
    const closingStockVal = items.reduce((a, it) => a + Math.max(0, it.stockQty) * it.purchasePrice, 0);

    const grossProfit = round2(salesTaxable - purchasesTaxable);
    const netProfit = round2(grossProfit - expensesNet);

    // GSTR-1 Breakdown
    const b2bSales = sales.filter((s) => Boolean(s.partyGstin));
    const b2cSales = sales.filter((s) => !s.partyGstin);
    const outCgst = sales.reduce((a, b) => a + b.cgstTotal, 0);
    const outSgst = sales.reduce((a, b) => a + b.sgstTotal, 0);
    const outIgst = sales.reduce((a, b) => a + b.igstTotal, 0);

    // GSTR-3B ITC
    const inCgst = purchases.reduce((a, b) => a + b.cgstTotal, 0);
    const inSgst = purchases.reduce((a, b) => a + b.sgstTotal, 0);
    const inIgst = purchases.reduce((a, b) => a + b.igstTotal, 0);
    const expItc = expenses.filter((e) => e.itcEligible).reduce((a, b) => a + b.gstAmount, 0);
    const totalOutputTax = round2(outCgst + outSgst + outIgst);
    const totalInputItc = round2(inCgst + inSgst + inIgst + expItc);
    const netTaxPayable = round2(Math.max(0, totalOutputTax - totalInputItc));

    // HSN Summary across sales
    const hsnMap = new Map<
      string,
      { hsn: string; qty: number; taxable: number; cgst: number; sgst: number; igst: number; total: number }
    >();
    for (const inv of sales) {
      for (const li of inv.lineItems) {
        const key = li.hsnCode || 'UNSPECIFIED';
        const cur = hsnMap.get(key) ?? { hsn: key, qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 };
        cur.qty += li.qty;
        cur.taxable = round2(cur.taxable + li.taxableAmount);
        cur.cgst = round2(cur.cgst + li.cgst);
        cur.sgst = round2(cur.sgst + li.sgst);
        cur.igst = round2(cur.igst + li.igst);
        cur.total = round2(cur.total + li.total);
        hsnMap.set(key, cur);
      }
    }

    // Expense breakdown
    const expByCategory = new Map<string, number>();
    for (const exp of expenses) {
      expByCategory.set(exp.category, round2((expByCategory.get(exp.category) ?? 0) + exp.amount));
    }

    return {
      sales,
      purchases,
      salesTaxable,
      purchasesTaxable,
      expensesNet,
      closingStockVal,
      grossProfit,
      netProfit,
      b2bSales,
      b2cSales,
      outCgst,
      outSgst,
      outIgst,
      inCgst,
      inSgst,
      inIgst,
      expItc,
      totalOutputTax,
      totalInputItc,
      netTaxPayable,
      hsnRows: Array.from(hsnMap.values()),
      expByCategory: Array.from(expByCategory.entries()),
    };
  }, [invoices, expenses, items]);

  function exportActiveCsv() {
    if (activeReport === 'gstr1') {
      downloadCsv(
        `${business.name.replace(/\s+/g, '_')}_GSTR1.csv`,
        ['Invoice No', 'Date', 'Party', 'Party GSTIN', 'Place of Supply', 'Taxable', 'CGST', 'SGST', 'IGST', 'Invoice Total'],
        reportData.sales.map((s) => [
          s.invoiceNumber,
          formatDateIN(s.invoiceDate),
          s.partyName,
          s.partyGstin || 'B2C',
          s.placeOfSupplyStateCode,
          s.subtotal,
          s.cgstTotal,
          s.sgstTotal,
          s.igstTotal,
          s.grandTotal,
        ]),
      );
    } else if (activeReport === 'hsn') {
      downloadCsv(
        `${business.name.replace(/\s+/g, '_')}_HSN_Summary.csv`,
        ['HSN Code', 'Total Qty', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Value'],
        reportData.hsnRows.map((r) => [r.hsn, r.qty, r.taxable, r.cgst, r.sgst, r.igst, r.total]),
      );
    } else {
      downloadCsv(
        `${business.name.replace(/\s+/g, '_')}_PnL_Summary.csv`,
        ['Line Item', 'Amount (INR)'],
        [
          ['Sales Revenue (Excl. GST)', reportData.salesTaxable],
          ['Purchase Cost (Excl. GST)', reportData.purchasesTaxable],
          ['Gross Profit', reportData.grossProfit],
          ['Operating Expenses (Net of ITC)', reportData.expensesNet],
          ['Net Profit', reportData.netProfit],
          ['Closing Stock Valuation', reportData.closingStockVal],
        ],
      );
    }
  }

  function downloadJsonBackup() {
    const backup = {
      exportedAt: new Date().toISOString(),
      business,
      parties,
      items,
      invoices,
      expenses,
      payments,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${business.name.replace(/\s+/g, '_')}_cloud_backup.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Business, Profit & Loss, and GST Reports</h2>
          <p className="text-xs text-slate-500">
            CA-ready GSTR-1, GSTR-3B tax liability, HSN summary, and P&L statements
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={downloadJsonBackup}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Cloud Backup (JSON)
          </button>
          <button
            type="button"
            onClick={exportActiveCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit flex-wrap">
        {[
          { id: 'pnl', label: 'Profit & Loss' },
          { id: 'gstr1', label: 'GSTR-1 (Sales)' },
          { id: 'gstr3b', label: 'GSTR-3B (Tax & ITC)' },
          { id: 'hsn', label: 'HSN Summary' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveReport(tab.id as typeof activeReport)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              activeReport === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeReport === 'pnl' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-100">
              Profit & Loss Statement (Excl. GST)
            </h3>
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600">Sales Revenue (Taxable Value)</span>
                <span className="font-mono-num font-medium text-slate-900">{formatINR(reportData.salesTaxable)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Less: Purchases Cost</span>
                <span className="font-mono-num text-rose-700">- {formatINR(reportData.purchasesTaxable)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-100 font-medium">
                <span className="text-slate-800">Gross Profit</span>
                <span className="font-mono-num">{formatINR(reportData.grossProfit)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Less: Operating Expenses (Net of ITC)</span>
                <span className="font-mono-num text-rose-700">- {formatINR(reportData.expensesNet)}</span>
              </div>
              <div className="flex justify-between pt-2.5 border-t border-slate-200 text-base font-semibold">
                <span className="text-slate-900">Net Profit / (Loss)</span>
                <span className={`font-mono-num ${reportData.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {formatINR(reportData.netProfit)}
                </span>
              </div>
              <div className="flex justify-between text-xs text-slate-500 pt-2">
                <span>Closing Stock Asset Valuation (at Purchase Cost)</span>
                <span className="font-mono-num">{formatINR(reportData.closingStockVal)}</span>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-100">
              Expense Breakdown by Category
            </h3>
            {reportData.expByCategory.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">No expenses recorded yet.</p>
            ) : (
              <div className="space-y-2.5">
                {reportData.expByCategory.map(([cat, amt]) => (
                  <div key={cat} className="flex justify-between text-sm">
                    <span className="text-slate-600">{cat}</span>
                    <span className="font-mono-num font-medium text-slate-900">{formatINR(amt)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeReport === 'gstr1' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-4 bg-slate-50">
            <div>
              <p className="text-xs text-slate-500">B2B Invoices</p>
              <p className="text-base font-semibold font-mono-num text-slate-900">{reportData.b2bSales.length}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">B2C Invoices</p>
              <p className="text-base font-semibold font-mono-num text-slate-900">{reportData.b2cSales.length}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Outward Taxable</p>
              <p className="text-base font-semibold font-mono-num text-slate-900">{formatINR(reportData.salesTaxable)}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Total Output GST</p>
              <p className="text-base font-semibold font-mono-num text-emerald-700">{formatINR(reportData.totalOutputTax)}</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[740px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Invoice #</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Customer / GSTIN</th>
                  <th className="py-2.5 px-3">POS</th>
                  <th className="py-2.5 px-3 text-right">Taxable</th>
                  <th className="py-2.5 px-3 text-right">CGST</th>
                  <th className="py-2.5 px-3 text-right">SGST</th>
                  <th className="py-2.5 px-3 text-right">IGST</th>
                  <th className="py-2.5 px-4 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {reportData.sales.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 px-4 font-mono-num font-medium text-slate-900">{s.invoiceNumber}</td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-600">{formatDateIN(s.invoiceDate)}</td>
                    <td className="py-2.5 px-3">
                      <span className="text-slate-900 font-medium">{s.partyName}</span>
                      <span className="block text-[11px] text-slate-500 font-mono-num">{s.partyGstin || 'B2C'}</span>
                    </td>
                    <td className="py-2.5 px-3 font-mono-num">{s.placeOfSupplyStateCode}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{formatINR(s.subtotal)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{formatINR(s.cgstTotal)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{formatINR(s.sgstTotal)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{formatINR(s.igstTotal)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold">{formatINR(s.grandTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeReport === 'gstr3b' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 max-w-2xl space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-100">
            GSTR-3B Monthly Tax Liability & ITC Summary
          </h3>
          <div className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">3.1 Outward Supplies Tax (CGST + SGST + IGST)</span>
              <span className="font-mono-num font-medium text-slate-900">{formatINR(reportData.totalOutputTax)}</span>
            </div>
            <div className="pl-4 space-y-1 text-xs text-slate-500">
              <div className="flex justify-between">
                <span>CGST Output</span>
                <span className="font-mono-num">{formatINR(reportData.outCgst)}</span>
              </div>
              <div className="flex justify-between">
                <span>SGST Output</span>
                <span className="font-mono-num">{formatINR(reportData.outSgst)}</span>
              </div>
              <div className="flex justify-between">
                <span>IGST Output</span>
                <span className="font-mono-num">{formatINR(reportData.outIgst)}</span>
              </div>
            </div>

            <div className="flex justify-between pt-2 border-t border-slate-100">
              <span className="text-slate-600">4. Eligible Input Tax Credit (Purchases + Expenses)</span>
              <span className="font-mono-num font-medium text-emerald-700">- {formatINR(reportData.totalInputItc)}</span>
            </div>
            <div className="pl-4 space-y-1 text-xs text-slate-500">
              <div className="flex justify-between">
                <span>Purchase Bills ITC (CGST/SGST/IGST)</span>
                <span className="font-mono-num">{formatINR(reportData.inCgst + reportData.inSgst + reportData.inIgst)}</span>
              </div>
              <div className="flex justify-between">
                <span>Eligible Business Expense ITC</span>
                <span className="font-mono-num">{formatINR(reportData.expItc)}</span>
              </div>
            </div>

            <div className="flex justify-between pt-3 border-t border-slate-200 text-base font-semibold">
              <span className="text-slate-900">Net GST Cash Payable</span>
              <span className="font-mono-num text-slate-900">{formatINR(reportData.netTaxPayable)}</span>
            </div>
          </div>
        </div>
      )}

      {activeReport === 'hsn' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[650px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">HSN / SAC Code</th>
                  <th className="py-2.5 px-3 text-right">Total Qty</th>
                  <th className="py-2.5 px-3 text-right">Taxable Value</th>
                  <th className="py-2.5 px-3 text-right">CGST</th>
                  <th className="py-2.5 px-3 text-right">SGST</th>
                  <th className="py-2.5 px-3 text-right">IGST</th>
                  <th className="py-2.5 px-4 text-right">Total Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {reportData.hsnRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                      No sales line items available yet.
                    </td>
                  </tr>
                ) : (
                  reportData.hsnRows.map((r) => (
                    <tr key={r.hsn}>
                      <td className="py-3 px-4 font-mono-num font-medium text-slate-900">{r.hsn}</td>
                      <td className="py-3 px-3 text-right font-mono-num">{r.qty}</td>
                      <td className="py-3 px-3 text-right font-mono-num">{formatINR(r.taxable)}</td>
                      <td className="py-3 px-3 text-right font-mono-num">{formatINR(r.cgst)}</td>
                      <td className="py-3 px-3 text-right font-mono-num">{formatINR(r.sgst)}</td>
                      <td className="py-3 px-3 text-right font-mono-num">{formatINR(r.igst)}</td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold">{formatINR(r.total)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
