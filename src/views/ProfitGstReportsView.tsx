import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Boxes,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Landmark,
  Loader2,
  Printer,
  Receipt,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import { isPostedFinancialSale, usePosStore } from '../contexts/PosStoreContext';
import {
  BUILTIN_REPORTS_CATALOG,
  REPORT_CATEGORIES,
  ReportCategoryId,
  generateBuiltinReport,
} from '../utils/businessReportsEngine';
import { downloadCsvFile, formatINR, round2, todayISO } from '../utils/posMath';

interface AiInsightResponse {
  headline: string;
  insights: Array<{ title: string; detail: string; action: string }>;
}

const CATEGORY_ICON: Record<
  ReportCategoryId,
  React.ComponentType<{ className?: string }>
> = {
  profit: BarChart3,
  transactions: Receipt,
  party: Users,
  stock: Boxes,
  gst: FileSpreadsheet,
  accounting: Landmark,
};

export function ProfitGstReportsView() {
  const { dbState } = usePosStore();
  const { invoices, items, parties, shop } = dbState;

  const [activeReportId, setActiveReportId] = useState<string>('bill_profit');
  const [expandedCats, setExpandedCats] = useState<Record<ReportCategoryId, boolean>>({
    profit: true,
    transactions: true,
    party: true,
    stock: true,
    gst: true,
    accounting: true,
  });
  const [catalogSearch, setCatalogSearch] = useState('');
  const [rowSearch, setRowSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedPartyId, setSelectedPartyId] = useState<string>(
    parties.find((p) => p.id !== 'pty_walkin')?.id || parties[0]?.id || '',
  );

  // AI Margin Insights state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiData, setAiData] = useState<AiInsightResponse | null>(null);

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return BUILTIN_REPORTS_CATALOG;
    return BUILTIN_REPORTS_CATALOG.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.subtitle.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q),
    );
  }, [catalogSearch]);

  const generated = useMemo(
    () =>
      generateBuiltinReport(dbState, activeReportId, {
        fromDate,
        toDate,
        selectedPartyId,
      }),
    [dbState, activeReportId, fromDate, toDate, selectedPartyId],
  );

  const visibleRows = useMemo(() => {
    const q = rowSearch.trim().toLowerCase();
    if (!q) return generated.rows;
    return generated.rows.filter((row) =>
      Object.values(row).some((val) => String(val ?? '').toLowerCase().includes(q)),
    );
  }, [generated.rows, rowSearch]);

  const applyDatePreset = (preset: 'all' | 'today' | 'month' | '30d') => {
    const today = todayISO();
    if (preset === 'all') {
      setFromDate('');
      setToDate('');
    } else if (preset === 'today') {
      setFromDate(today);
      setToDate(today);
    } else if (preset === 'month') {
      setFromDate(`${today.slice(0, 7)}-01`);
      setToDate(today);
    } else {
      const d = new Date();
      d.setDate(d.getDate() - 30);
      setFromDate(d.toISOString().slice(0, 10));
      setToDate(today);
    }
  };

  const handleExportCsv = () => {
    const headers = generated.columns.map((c) => c.label);
    const rows = visibleRows.map((row) =>
      generated.columns.map((col) => row[col.key] ?? ''),
    );
    if (generated.totalsRow && !rowSearch.trim()) {
      rows.push(generated.columns.map((col) => generated.totalsRow?.[col.key] ?? ''));
    }
    const rangeTag = fromDate || toDate ? `${fromDate || 'start'}_${toDate || 'now'}` : 'all';
    downloadCsvFile(`${generated.id}_${rangeTag}.csv`, headers, rows);
  };

  async function generateAiInsights() {
    setAiLoading(true);
    setAiError('');
    try {
      const posted = invoices.filter((inv) => {
        if (!isPostedFinancialSale(inv)) return false;
        if (fromDate && inv.invoiceDate < fromDate) return false;
        if (toDate && inv.invoiceDate > toDate) return false;
        return true;
      });
      const totalSales = round2(posted.reduce((s, inv) => s + inv.grandTotal, 0));
      const totalCost = round2(posted.reduce((s, inv) => s + inv.totalCostOfGoods, 0));
      const netProfit = round2(posted.reduce((s, inv) => s + inv.totalProfit, 0));
      const marginPct = totalSales > 0 ? round2((netProfit / totalSales) * 100) : 0;

      const itemProfitReport = generateBuiltinReport(dbState, 'item_profit', {
        fromDate,
        toDate,
      });

      const lowStock = items
        .filter((it) => it.stockQty <= it.lowStockThreshold)
        .map((it) => ({ name: it.name, stock: it.stockQty, unit: it.unit }));
      const udharPending = parties
        .filter((p) => p.currentBalance > 0)
        .map((p) => ({ name: p.name, due: p.currentBalance }));

      const res = await fetch('/api/ai/business-insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          metrics: {
            totalSales,
            totalCost,
            netProfit,
            marginPct,
            topProfitItems: itemProfitReport.rows.slice(0, 5),
            lowStock,
            udharPending,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to generate AI insights.');
      setAiData(json);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to load AI insights.');
    } finally {
      setAiLoading(false);
    }
  }

  const formatCell = (
    value: string | number | undefined,
    format?: 'text' | 'inr' | 'pct' | 'num',
  ): string => {
    if (value === undefined || value === null || value === '') return '—';
    if (typeof value === 'string') return value;
    if (format === 'inr') return formatINR(value);
    if (format === 'pct') return `${value.toFixed(1)}%`;
    if (format === 'num') return Number.isInteger(value) ? String(value) : value.toFixed(2);
    return String(value);
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0B2545]">
            Business Reports &amp; Analytics
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {BUILTIN_REPORTS_CATALOG.length} built-in live reports · Profit, Registers, Party Ageing, Stock, GST &amp; Accounts
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-xs">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'today', label: 'Today' },
                { id: 'month', label: 'Month' },
                { id: '30d', label: '30D' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyDatePreset(p.id)}
                className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 font-medium border-r last:border-r-0 border-slate-200 whitespace-nowrap"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              aria-label="From date"
              className="font-mono-num text-slate-800 focus:outline-none"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label="To date"
              className="font-mono-num text-slate-800 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B2545] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#EA580C] hover:bg-orange-700 rounded-lg whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print A4
          </button>

          <button
            type="button"
            onClick={generateAiInsights}
            disabled={aiLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B2545] hover:bg-slate-800 rounded-lg disabled:opacity-60 whitespace-nowrap"
          >
            {aiLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-orange-400" />
            )}
            AI Insights
          </button>
        </div>
      </div>

      {/* AI Insights Box */}
      {aiError && (
        <div className="no-print bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-xl px-4 py-3">
          {aiError}
        </div>
      )}

      {aiData && (
        <div className="no-print bg-[#0B2545] text-white rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-orange-300">
              <Sparkles className="w-4 h-4" />
              <span>{aiData.headline || 'Retail Profit & Inventory Analyst'}</span>
            </div>
            <button
              type="button"
              onClick={() => setAiData(null)}
              className="text-xs text-slate-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {aiData.insights.map((ins, i) => (
              <div
                key={i}
                className="bg-white/10 border border-white/15 rounded-lg p-3 space-y-1"
              >
                <p className="text-xs font-semibold text-white">{ins.title}</p>
                <p className="text-[11px] text-slate-200 leading-relaxed">{ins.detail}</p>
                <p className="text-[11px] font-medium text-orange-300 pt-1">{ins.action}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Split Workspace: Left 52-Report Directory + Right Active Report Sheet */}
      <div className="flex flex-col lg:flex-row gap-4 items-start">
        {/* Left Report Catalog Sidebar */}
        <aside className="no-print w-full lg:w-72 shrink-0 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-3 border-b border-slate-200">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder={`Search ${BUILTIN_REPORTS_CATALOG.length} reports...`}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B2545]"
              />
            </div>
          </div>

          <div className="max-h-[70vh] overflow-y-auto divide-y divide-slate-100">
            {REPORT_CATEGORIES.map((cat) => {
              const itemsInCat = filteredCatalog.filter((r) => r.category === cat.id);
              if (itemsInCat.length === 0) return null;
              const Icon = CATEGORY_ICON[cat.id];
              const isOpen = catalogSearch.trim() ? true : expandedCats[cat.id];
              return (
                <div key={cat.id}>
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedCats((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }))
                    }
                    className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-[#0B2545] hover:bg-slate-50"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                      <span className="truncate">{cat.label}</span>
                    </span>
                    <span className="flex items-center gap-1.5 text-[11px] font-mono-num text-slate-400 shrink-0">
                      {itemsInCat.length}
                      {isOpen ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                    </span>
                  </button>

                  {isOpen && (
                    <div className="px-2 pb-2 space-y-0.5">
                      {itemsInCat.map((rep) => {
                        const active = activeReportId === rep.id;
                        return (
                          <button
                            key={rep.id}
                            type="button"
                            onClick={() => {
                              setActiveReportId(rep.id);
                              setRowSearch('');
                            }}
                            className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition-colors truncate ${
                              active
                                ? 'bg-[#0B2545] text-white font-semibold'
                                : 'text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {rep.title}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>

        {/* Right Active Report Canvas (Printable A4) */}
        <section className="thermal-print-area width-a4 flex-1 min-w-0 w-full bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          {/* Print Shop Header & Report Title */}
          <div className="border-b border-slate-200 pb-3 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div>
              <p className="text-[11px] font-medium text-slate-500">
                {shop.name} · GSTIN: {shop.gstin || 'Unregistered'}
              </p>
              <h3 className="text-lg font-bold text-[#0B2545] mt-0.5">{generated.title}</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {generated.subtitle}
                {' · '}
                <span className="font-mono-num">
                  {fromDate || toDate
                    ? `${fromDate || 'Beginning'} to ${toDate || 'Today'}`
                    : `As of ${todayISO()}`}
                </span>
              </p>
            </div>

            {generated.summaryChips.length > 0 && (
              <div className="flex flex-wrap items-center gap-4 text-xs">
                {generated.summaryChips.map((chip, idx) => (
                  <div key={idx} className="text-right">
                    <span className="block text-[11px] text-slate-400">{chip.label}</span>
                    <span
                      className={`font-mono-num font-bold text-sm ${
                        chip.tone === 'positive'
                          ? 'text-emerald-700'
                          : chip.tone === 'negative'
                            ? 'text-rose-700'
                            : 'text-[#0B2545]'
                      }`}
                    >
                      {chip.value}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Contextual Report Controls (Party Selector + Table Filter) */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {activeReportId === 'party_statement' && (
                <select
                  value={selectedPartyId}
                  onChange={(e) => setSelectedPartyId(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-medium text-slate-800"
                >
                  {parties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.kind})
                    </option>
                  ))}
                </select>
              )}
              <span className="text-xs text-slate-500 font-mono-num">
                Showing {visibleRows.length} of {generated.rows.length} rows
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={rowSearch}
                onChange={(e) => setRowSearch(e.target.value)}
                placeholder="Filter rows..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg w-56"
              />
            </div>
          </div>

          {/* Data Grid */}
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  {generated.columns.map((col) => (
                    <th
                      key={col.key}
                      className={`px-3 py-2.5 font-semibold whitespace-nowrap ${
                        col.align === 'right' ? 'text-right' : 'text-left'
                      }`}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={Math.max(1, generated.columns.length)}
                      className="px-4 py-10 text-center text-slate-400"
                    >
                      No matching records found for the selected report &amp; date range.
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      {generated.columns.map((col) => {
                        const raw = row[col.key];
                        const isNumeric = col.align === 'right';
                        const isNegativeNum = typeof raw === 'number' && raw < 0;
                        return (
                          <td
                            key={col.key}
                            className={`px-3 py-2.5 ${
                              isNumeric
                                ? `text-right font-mono-num whitespace-nowrap ${
                                    isNegativeNum ? 'text-rose-700 font-semibold' : 'text-slate-900'
                                  }`
                                : 'text-left text-slate-800'
                            }`}
                          >
                            {formatCell(raw, col.format)}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>

              {generated.totalsRow && visibleRows.length > 0 && !rowSearch.trim() && (
                <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-[#0B2545]">
                  <tr>
                    {generated.columns.map((col) => (
                      <td
                        key={col.key}
                        className={`px-3 py-2.5 whitespace-nowrap ${
                          col.align === 'right' ? 'text-right font-mono-num' : 'text-left'
                        }`}
                      >
                        {formatCell(generated.totalsRow?.[col.key], col.format)}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
