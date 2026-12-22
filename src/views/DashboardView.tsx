import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Boxes,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Globe,
  Keyboard,
  Landmark,
  LayoutGrid,
  PackageCheck,
  PackagePlus,
  Receipt,
  ScanLine,
  Settings,
  ShoppingCart,
} from 'lucide-react';
import { isPostedFinancialSale, usePosStore } from '../contexts/PosStoreContext';
import { useColorTheme } from '../contexts/ThemeContext';
import { StaffPermissions } from '../types/pos';
import { computeFinancialStatements } from '../utils/accountingEngine';
import { formatINR } from '../utils/posMath';
import { MobileVyaparHome } from '../components/MobileVyaparHome';

export type DashboardTargetScreen =
  | 'dashboard'
  | 'pos'
  | 'touch_pos'
  | 'sales'
  | 'inventory'
  | 'parties'
  | 'purchase'
  | 'accounting'
  | 'reports'
  | 'dukaan'
  | 'settings';

interface DashboardViewProps {
  permissions: StaffPermissions;
  onNavigate: (screen: DashboardTargetScreen) => void;
  onScanPurchaseBill?: () => void;
  mobileMode?: 'home' | 'dashboard';
  onOpenCreateMenu?: () => void;
}

type SaleRangeOption = 'this_month' | 'last_30' | 'this_week' | 'today';

interface QuickKeyItem {
  keyLabel: string;
  keyCode: string;
  label: string;
  screen: DashboardTargetScreen;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  allowed: boolean;
}

function toLocalIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatAxisINR(val: number): string {
  if (val <= 0) return '0';
  if (val >= 100000) {
    const lac = val / 100000;
    return `${Number.isInteger(lac) ? lac : lac.toFixed(1)}L`;
  }
  if (val >= 1000) {
    const k = val / 1000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return String(Math.round(val));
}

function buildSmoothPaths(points: Array<{ x: number; y: number }>, baselineY: number) {
  if (points.length === 0) return { line: '', area: '' };
  if (points.length === 1) {
    const p = points[0];
    return {
      line: `M ${p.x} ${p.y}`,
      area: `M ${p.x} ${baselineY} L ${p.x} ${p.y} L ${p.x} ${baselineY} Z`,
    };
  }

  let line = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = Math.min(baselineY, Math.max(8, p1.y + (p2.y - p0.y) / 6));
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = Math.min(baselineY, Math.max(8, p2.y - (p3.y - p1.y) / 6));

    line += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }

  const first = points[0];
  const last = points[points.length - 1];
  const area = `${line} L ${last.x.toFixed(2)} ${baselineY.toFixed(2)} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`;

  return { line, area };
}

export function DashboardView({
  permissions,
  onNavigate,
  onScanPurchaseBill,
  mobileMode = 'home',
  onOpenCreateMenu,
}: DashboardViewProps) {
  const { dbState } = usePosStore();
  const { theme } = useColorTheme();
  const { items, invoices, purchases, parties, khataTxns = [], accountingEntries = [] } = dbState;

  const canSeeProfit = permissions.viewProfitReports || permissions.viewPurchaseCost;
  const [saleRange, setSaleRange] = useState<SaleRangeOption>('this_month');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [txnFilter, setTxnFilter] = useState<'all' | 'sale' | 'purchase' | 'payment' | 'expense'>('all');
  const [showAllTxns, setShowAllTxns] = useState(false);
  const [showProfit, setShowProfit] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('kiranasetu_dashboard_show_profit');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const showProfitSeries = canSeeProfit && showProfit;

  function toggleShowProfit() {
    setShowProfit((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('kiranasetu_dashboard_show_profit', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  const quickKeys: QuickKeyItem[] = useMemo(
    () => [
      { keyLabel: 'F1', keyCode: 'F1', label: 'Sale Invoice', screen: 'pos', icon: ShoppingCart, allowed: true },
      { keyLabel: 'F2', keyCode: 'F2', label: 'Touch POS', screen: 'touch_pos', icon: LayoutGrid, allowed: true },
      { keyLabel: 'F3', keyCode: 'F3', label: 'Invoices', screen: 'sales', icon: Receipt, allowed: true },
      { keyLabel: 'F4', keyCode: 'F4', label: 'Items', screen: 'inventory', icon: Boxes, allowed: true },
      { keyLabel: 'F5', keyCode: 'F5', label: 'Parties', screen: 'parties', icon: BookOpen, allowed: true },
      { keyLabel: 'F6', keyCode: 'F6', label: 'Purchase', screen: 'purchase', icon: PackagePlus, allowed: permissions.viewPurchaseCost },
      { keyLabel: 'F7', keyCode: 'F7', label: 'Cash & Bank', screen: 'accounting', icon: Landmark, allowed: permissions.manageAccounting },
      { keyLabel: 'F8', keyCode: 'F8', label: 'Reports', screen: 'reports', icon: BarChart3, allowed: permissions.viewProfitReports },
      { keyLabel: 'F9', keyCode: 'F9', label: 'Dukaan', screen: 'dukaan', icon: Globe, allowed: true },
      { keyLabel: 'F10', keyCode: 'F10', label: 'Settings', screen: 'settings', icon: Settings, allowed: permissions.manageSettings },
    ],
    [permissions],
  );

  const visibleQuickKeys = useMemo(
    () => quickKeys.filter((qk) => qk.allowed),
    [quickKeys],
  );

  // Live keyboard shortcuts F1..F10
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const matched = visibleQuickKeys.find((qk) => qk.keyCode === e.key);
      if (matched) {
        e.preventDefault();
        onNavigate(matched.screen);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visibleQuickKeys, onNavigate]);

  // Core KPI metrics & right summary rail figures
  const metrics = useMemo(() => {
    const now = new Date();
    const todayIso = toLocalIso(now);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthStartIso = toLocalIso(monthStart);

    const receivableParties = parties.filter((p) => p.currentBalance > 0.01);
    const receivableTotal = receivableParties.reduce((s, p) => s + p.currentBalance, 0);

    const payableParties = parties.filter((p) => p.currentBalance < -0.01);
    const payableTotal = payableParties.reduce((s, p) => s + Math.abs(p.currentBalance), 0);

    const allStatements = computeFinancialStatements(dbState);
    const monthStatements = computeFinancialStatements(dbState, monthStartIso, todayIso);

    const monthPurchases = purchases
      .filter(
        (p) =>
          p.docType !== 'purchase_order' &&
          p.invoiceDate >= monthStartIso &&
          p.invoiceDate <= todayIso,
      )
      .reduce((s, p) => s + (p.docType === 'debit_note' ? -p.grandTotal : p.grandTotal), 0);

    const lowStockItems = items
      .filter((it) => it.stockQty <= it.lowStockThreshold)
      .sort((a, b) => a.stockQty - b.stockQty)
      .slice(0, 4);

    return {
      receivableTotal,
      receivablePartyCount: receivableParties.length,
      payableTotal,
      payablePartyCount: payableParties.length,
      cashInHand: allStatements.totalCashInHand,
      stockValue: allStatements.balanceSheet.assets.closingStockValue,
      monthExpenses: monthStatements.pnl.expensesTotal,
      monthPurchases,
      lowStockItems,
      totalLowStockCount: items.filter((it) => it.stockQty <= it.lowStockThreshold).length,
    };
  }, [dbState, items, parties, purchases]);

  // Total Sale Area Chart series + previous-period comparison
  const saleChart = useMemo(() => {
    const posted = invoices.filter(isPostedFinancialSale);
    const now = new Date();
    const todayIso = toLocalIso(now);

    let startDate: Date;
    let endDate: Date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let prevStart: Date;
    let prevEnd: Date;
    let periodLabel = 'last month';

    if (saleRange === 'this_month') {
      startDate = new Date(now.getFullYear(), now.getMonth(), 1);
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      endDate = lastDay;
      prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      prevEnd = new Date(now.getFullYear(), now.getMonth(), 0);
      periodLabel = 'last month';
    } else if (saleRange === 'last_30') {
      startDate = new Date(endDate);
      startDate.setDate(endDate.getDate() - 29);
      prevEnd = new Date(startDate);
      prevEnd.setDate(startDate.getDate() - 1);
      prevStart = new Date(prevEnd);
      prevStart.setDate(prevEnd.getDate() - 29);
      periodLabel = 'previous 30 days';
    } else if (saleRange === 'this_week') {
      startDate = new Date(endDate);
      startDate.setDate(endDate.getDate() - 6);
      prevEnd = new Date(startDate);
      prevEnd.setDate(startDate.getDate() - 1);
      prevStart = new Date(prevEnd);
      prevStart.setDate(prevEnd.getDate() - 6);
      periodLabel = 'last week';
    } else {
      startDate = new Date(endDate);
      prevStart = new Date(endDate);
      prevStart.setDate(endDate.getDate() - 1);
      prevEnd = new Date(prevStart);
      periodLabel = 'yesterday';
    }

    const days: Array<{ iso: string; label: string; amount: number; profit: number }> = [];
    const cursor = new Date(startDate);
    while (cursor <= endDate) {
      const iso = toLocalIso(cursor);
      const label =
        saleRange === 'this_week'
          ? cursor.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' })
          : cursor.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      const dayInvs = posted.filter((inv) => inv.invoiceDate === iso);
      const daySum = dayInvs.reduce(
        (s, inv) => s + (inv.isReturn ? -Math.abs(inv.grandTotal) : inv.grandTotal),
        0,
      );
      const dayProfit = dayInvs.reduce(
        (s, inv) =>
          s + (inv.isReturn ? -Math.abs(inv.totalProfit || 0) : inv.totalProfit || 0),
        0,
      );
      days.push({ iso, label, amount: Math.max(0, daySum), profit: dayProfit });
      cursor.setDate(cursor.getDate() + 1);
    }

    // For Today, pad into 5 intraday slots up to current bill breakdown or single-day timeline
    const chartPoints =
      saleRange === 'today'
        ? (() => {
            const slots = ['09 AM', '12 PM', '03 PM', '06 PM', '09 PM'];
            const todayInvs = posted.filter((inv) => inv.invoiceDate === todayIso);
            const todayTotal = todayInvs.reduce(
              (s, inv) => s + (inv.isReturn ? -Math.abs(inv.grandTotal) : inv.grandTotal),
              0,
            );
            const todayProfit = todayInvs.reduce(
              (s, inv) =>
                s + (inv.isReturn ? -Math.abs(inv.totalProfit || 0) : inv.totalProfit || 0),
              0,
            );
            const buckets = [0, 0, 0, 0, 0];
            const profitBuckets = [0, 0, 0, 0, 0];
            for (const inv of todayInvs) {
              const hr = new Date(inv.createdAt).getHours();
              const idx = hr < 11 ? 0 : hr < 14 ? 1 : hr < 17 ? 2 : hr < 20 ? 3 : 4;
              buckets[idx] += inv.isReturn ? -Math.abs(inv.grandTotal) : inv.grandTotal;
              profitBuckets[idx] += inv.isReturn
                ? -Math.abs(inv.totalProfit || 0)
                : inv.totalProfit || 0;
            }
            const hasBuckets = buckets.some((v) => v !== 0) || profitBuckets.some((v) => v !== 0);
            return slots.map((label, idx) => ({
              iso: todayIso,
              label,
              amount: hasBuckets
                ? Math.max(0, buckets[idx])
                : idx === 2
                  ? Math.max(0, todayTotal)
                  : 0,
              profit: hasBuckets ? profitBuckets[idx] : idx === 2 ? todayProfit : 0,
            }));
          })()
        : days;

    const sIso = toLocalIso(startDate);
    const eIso = toLocalIso(endDate);
    const currentInvs = posted.filter((inv) => inv.invoiceDate >= sIso && inv.invoiceDate <= eIso);
    const currentTotal = currentInvs.reduce(
      (s, inv) => s + (inv.isReturn ? -Math.abs(inv.grandTotal) : inv.grandTotal),
      0,
    );
    const currentProfitTotal = currentInvs.reduce(
      (s, inv) =>
        s + (inv.isReturn ? -Math.abs(inv.totalProfit || 0) : inv.totalProfit || 0),
      0,
    );
    const marginPct =
      currentTotal > 0 ? Math.round((currentProfitTotal / currentTotal) * 100) : 0;

    const psIso = toLocalIso(prevStart);
    const peIso = toLocalIso(prevEnd);
    const prevTotal = posted
      .filter((inv) => inv.invoiceDate >= psIso && inv.invoiceDate <= peIso)
      .reduce((s, inv) => s + (inv.isReturn ? -Math.abs(inv.grandTotal) : inv.grandTotal), 0);

    const pctDiff =
      prevTotal > 0
        ? Math.round(((currentTotal - prevTotal) / prevTotal) * 100)
        : currentTotal > 0
          ? 100
          : 0;

    const rawMax = Math.max(
      1000,
      ...chartPoints.map((d) =>
        Math.max(d.amount, showProfitSeries ? Math.max(0, d.profit) : 0),
      ),
    );
    const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
    const niceStep = Math.ceil((rawMax / 5) / (magnitude / 2)) * (magnitude / 2) || 200;
    const yMax = niceStep * 5;

    // SVG coordinate space
    const svgW = 700;
    const svgH = 225;
    const padL = 44;
    const padR = 16;
    const padT = 14;
    const padB = 28;
    const plotW = svgW - padL - padR;
    const plotH = svgH - padT - padB;
    const baselineY = padT + plotH;

    const coords = chartPoints.map((pt, i) => {
      const x =
        chartPoints.length === 1
          ? padL + plotW / 2
          : padL + (i / (chartPoints.length - 1)) * plotW;
      const y = baselineY - Math.min(1, pt.amount / yMax) * plotH;
      const profitY = baselineY - Math.min(1, Math.max(0, pt.profit) / yMax) * plotH;
      return { ...pt, x, y, profitY };
    });

    const { line, area } = buildSmoothPaths(coords, baselineY);
    const { line: profitLine, area: profitArea } = buildSmoothPaths(
      coords.map((c) => ({ x: c.x, y: c.profitY })),
      baselineY,
    );
    const yTicks = [0, 1, 2, 3, 4, 5].map((step) => ({
      val: step * niceStep,
      y: baselineY - (step / 5) * plotH,
    }));

    const xLabelStep = chartPoints.length > 12 ? 3 : chartPoints.length > 8 ? 2 : 1;

    return {
      currentTotal,
      currentProfitTotal,
      marginPct,
      prevTotal,
      pctDiff,
      periodLabel,
      coords,
      line,
      area,
      profitLine,
      profitArea,
      yTicks,
      xLabelStep,
      svgW,
      svgH,
      padL,
      padR,
      baselineY,
    };
  }, [invoices, saleRange, showProfitSeries]);

  const activePoint =
    hoveredIdx !== null && saleChart.coords[hoveredIdx] ? saleChart.coords[hoveredIdx] : null;

  const recentTransactions = useMemo(() => {
    type TxnRow = {
      id: string;
      kind: 'sale' | 'purchase' | 'payment' | 'expense';
      typeLabel: string;
      partyOrTitle: string;
      refNo: string;
      date: string;
      sortKey: string;
      modeLabel: string;
      amount: number;
      isInflow: boolean;
      target: DashboardTargetScreen;
      balanceNote?: string;
      invoiceId?: string;
      isReturn?: boolean;
    };
    const rows: TxnRow[] = [];

    for (const inv of invoices.filter(isPostedFinancialSale)) {
      const creditDue = inv.splitPayment?.udhar || 0;
      const isRet = Boolean(inv.isReturn);
      rows.push({
        id: `inv-${inv.id}`,
        kind: 'sale',
        typeLabel: isRet ? 'Sale Return' : 'Sale',
        partyOrTitle: inv.partyName || 'Walk-in Customer',
        refNo: inv.invoiceNumber,
        date: inv.invoiceDate,
        sortKey: inv.createdAt || inv.invoiceDate,
        modeLabel: creditDue > 0.01 ? 'Credit' : 'Cash',
        amount: Math.abs(inv.grandTotal),
        isInflow: !isRet,
        target: 'sales',
        balanceNote: !isRet && creditDue > 0.01 ? `Due ${formatINR(creditDue, 0)}` : undefined,
        invoiceId: inv.id,
        isReturn: isRet,
      });
    }

    if (permissions.viewPurchaseCost) {
      for (const pur of purchases) {
        if (pur.docType === 'purchase_order') continue;
        const isRet = pur.docType === 'debit_note';
        const due = Math.max(0, pur.grandTotal - (pur.paidAmount || 0));
        rows.push({
          id: `pur-${pur.id}`,
          kind: 'purchase',
          typeLabel: isRet ? 'Purchase Return' : 'Purchase',
          partyOrTitle: pur.supplierName || 'Supplier',
          refNo: pur.invoiceNumber || '—',
          date: pur.invoiceDate,
          sortKey: pur.createdAt || pur.invoiceDate,
          modeLabel: due > 0.01 ? 'Credit' : 'Cash',
          amount: Math.abs(pur.grandTotal),
          isInflow: isRet,
          target: 'purchase',
          balanceNote: !isRet && due > 0.01 ? `Due ${formatINR(due, 0)}` : undefined,
        });
      }
    }

    for (const kt of khataTxns) {
      if (kt.type !== 'payment_in' && kt.type !== 'payment_out') continue;
      const isIn = kt.type === 'payment_in';
      rows.push({
        id: `khata-${kt.id}`,
        kind: 'payment',
        typeLabel: isIn ? 'Payment In' : 'Payment Out',
        partyOrTitle: kt.partyName || 'Party',
        refNo: kt.note ? kt.note.slice(0, 24) : '—',
        date: kt.date,
        sortKey: kt.date,
        modeLabel: kt.mode === 'credit' ? 'Credit' : kt.mode.toUpperCase(),
        amount: Math.abs(kt.amount),
        isInflow: isIn,
        target: 'parties',
      });
    }

    if (permissions.manageAccounting) {
      for (const entry of accountingEntries) {
        const isInc = entry.entryType === 'other_income';
        rows.push({
          id: `acc-${entry.id}`,
          kind: 'expense',
          typeLabel: isInc ? 'Other Income' : 'Expense',
          partyOrTitle: entry.title || entry.vendorOrSource || entry.category,
          refNo: entry.billRef || entry.category,
          date: entry.date,
          sortKey: entry.createdAt || entry.date,
          modeLabel: entry.paymentMode.toUpperCase(),
          amount: Math.abs(entry.amount),
          isInflow: isInc,
          target: 'accounting',
        });
      }
    }

    rows.sort((a, b) => (b.sortKey > a.sortKey ? 1 : b.sortKey < a.sortKey ? -1 : 0));
    return rows;
  }, [invoices, purchases, khataTxns, accountingEntries, permissions.viewPurchaseCost, permissions.manageAccounting]);

  const filteredTxns = useMemo(
    () => (txnFilter === 'all' ? recentTransactions : recentTransactions.filter((t) => t.kind === txnFilter)),
    [recentTransactions, txnFilter],
  );
  const visibleTxns = showAllTxns ? filteredTxns.slice(0, 40) : filteredTxns.slice(0, 8);

  const mostUsedReports: Array<{
    title: string;
    subtitle: string;
    target: DashboardTargetScreen;
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
  }> = [
    {
      title: 'Sale Report',
      subtitle: 'Bill-wise GST & sales',
      target: permissions.viewProfitReports ? 'reports' : 'sales',
      icon: FileSpreadsheet,
      accent: 'text-blue-600 bg-blue-50',
    },
    {
      title: 'Party Statement',
      subtitle: 'Customer & supplier khata',
      target: 'parties',
      icon: BookOpen,
      accent: 'text-emerald-600 bg-emerald-50',
    },
    {
      title: 'Day Book & P&L',
      subtitle: 'Cashflow & expenses',
      target: permissions.manageAccounting ? 'accounting' : 'sales',
      icon: Landmark,
      accent: 'text-indigo-600 bg-indigo-50',
    },
    {
      title: 'Stock Summary',
      subtitle: 'Valuation & low stock',
      target: 'inventory',
      icon: PackageCheck,
      accent: 'text-amber-600 bg-amber-50',
    },
  ];

  return (
    <>
      <div className="lg:hidden">
        <MobileVyaparHome
          mode={mobileMode}
          permissions={permissions}
          onNavigate={onNavigate}
          onScanPurchaseBill={onScanPurchaseBill}
          onOpenCreateMenu={onOpenCreateMenu}
          metrics={metrics}
          saleRange={saleRange}
          onSaleRangeChange={(next) => {
            setSaleRange(next);
            setHoveredIdx(null);
          }}
          canSeeProfit={canSeeProfit}
          showProfit={showProfit}
          showProfitSeries={showProfitSeries}
          onToggleShowProfit={toggleShowProfit}
          saleChart={saleChart}
          recentTransactions={recentTransactions}
          mostUsedReports={mostUsedReports}
        />
      </div>
      <div className="hidden lg:block space-y-4">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN (8/12): Total Receivable + Total Payable, Total Sale Chart, Most Used Reports */}
        <div className="xl:col-span-8 space-y-4">
          {/* Top 2 Receivable & Payable Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => onNavigate('parties')}
              className="text-left bg-white border border-slate-200 hover:border-emerald-300 rounded-xl p-5 transition-colors flex flex-col justify-between min-h-[124px]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-500">Total Receivable</p>
                  <p className="text-2xl font-bold font-mono-num text-slate-900 mt-1">
                    {formatINR(metrics.receivableTotal, 0)}
                  </p>
                </div>
                <span className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                  <ArrowDown className="w-4 h-4" />
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-3">
                From{' '}
                <span className="font-semibold text-slate-800 font-mono-num">
                  {metrics.receivablePartyCount}{' '}
                  {metrics.receivablePartyCount === 1 ? 'Party' : 'Parties'}
                </span>
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('parties')}
              className="text-left bg-white border border-slate-200 hover:border-rose-300 rounded-xl p-5 transition-colors flex flex-col justify-between min-h-[124px]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-500">Total Payable</p>
                  <p className="text-2xl font-bold font-mono-num text-slate-900 mt-1">
                    {formatINR(metrics.payableTotal, 0)}
                  </p>
                </div>
                <span className="w-8 h-8 rounded-full bg-rose-100 text-rose-500 flex items-center justify-center shrink-0">
                  <ArrowUp className="w-4 h-4" />
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-3">
                From{' '}
                <span className="font-semibold text-slate-800 font-mono-num">
                  {metrics.payablePartyCount}{' '}
                  {metrics.payablePartyCount === 1 ? 'Party' : 'Parties'}
                </span>
              </p>
            </button>
          </div>

          {/* Total Sale & Profit Area Chart Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
              <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: theme.accent }}
                    />
                    <p className="text-xs font-medium text-slate-500">Total Sale</p>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-2.5 mt-1">
                    <span className="text-2xl font-bold font-mono-num text-slate-900">
                      {formatINR(saleChart.currentTotal, 0)}
                    </span>
                    {saleChart.prevTotal > 0 ? (
                      <span
                        className={`text-xs font-semibold font-mono-num ${
                          saleChart.pctDiff >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {Math.abs(saleChart.pctDiff)}%{' '}
                        {saleChart.pctDiff >= 0 ? 'more than' : 'less than'}{' '}
                        {saleChart.periodLabel}
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-slate-500">
                        {saleRange.replace('_', ' ')}
                      </span>
                    )}
                  </div>
                </div>

                {showProfitSeries && (
                  <div className="border-l border-slate-200 pl-5">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                      <p className="text-xs font-medium text-slate-500">Total Profit</p>
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2 mt-1">
                      <span
                        className={`text-2xl font-bold font-mono-num ${
                          saleChart.currentProfitTotal >= 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {formatINR(saleChart.currentProfitTotal, 0)}
                      </span>
                      <span
                        className={`text-xs font-semibold font-mono-num ${
                          saleChart.currentProfitTotal >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {saleChart.marginPct}% margin
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activePoint && (
                  <span
                    style={{
                      backgroundColor: theme.accentSoft,
                      borderColor: theme.accentBorder,
                      color: theme.accent,
                    }}
                    className="px-2.5 py-1 rounded-md border text-xs font-mono-num font-semibold whitespace-nowrap"
                  >
                    {activePoint.label} · Sale: {formatINR(activePoint.amount, 0)}
                    {showProfitSeries && (
                      <span
                        className={
                          activePoint.profit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }
                      >
                        {' '}
                        · Profit: {formatINR(activePoint.profit, 0)}
                      </span>
                    )}
                  </span>
                )}
                {canSeeProfit && (
                  <button
                    type="button"
                    onClick={toggleShowProfit}
                    className={`h-8 px-2.5 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                      showProfit
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                    title={showProfit ? 'Hide profit from graph' : 'Show profit in graph'}
                  >
                    {showProfit ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Hide Profit</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Show Profit</span>
                      </>
                    )}
                  </button>
                )}
                <select
                  aria-label="Select sales timeframe"
                  value={saleRange}
                  onChange={(e) => {
                    setSaleRange(e.target.value as SaleRangeOption);
                    setHoveredIdx(null);
                  }}
                  className="h-8 px-3 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/70 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="this_month">This Month</option>
                  <option value="last_30">Last 30 Days</option>
                  <option value="this_week">This Week</option>
                  <option value="today">Today</option>
                </select>
              </div>
            </div>

            <div className="w-full overflow-hidden">
              <svg
                viewBox={`0 0 ${saleChart.svgW} ${saleChart.svgH}`}
                className="w-full h-60 select-none"
                role="img"
                aria-label={showProfitSeries ? 'Total Sale and Profit trend chart' : 'Total Sale trend chart'}
                onMouseLeave={() => setHoveredIdx(null)}
              >
                <defs>
                  <linearGradient id="vyaparSaleArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={theme.accent} stopOpacity="0.28" />
                    <stop offset="100%" stopColor={theme.accent} stopOpacity="0.01" />
                  </linearGradient>
                  <linearGradient id="vyaparProfitArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#059669" stopOpacity="0.26" />
                    <stop offset="100%" stopColor="#059669" stopOpacity="0.01" />
                  </linearGradient>
                </defs>

                {/* Horizontal Gridlines & Y-Axis Labels */}
                {saleChart.yTicks.map((tick) => (
                  <g key={tick.val}>
                    <line
                      x1={saleChart.padL}
                      y1={tick.y}
                      x2={saleChart.svgW - saleChart.padR}
                      y2={tick.y}
                      stroke="#E2E8F0"
                      strokeWidth="1"
                    />
                    <text
                      x={saleChart.padL - 8}
                      y={tick.y + 3.5}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px] font-mono-num"
                    >
                      {formatAxisINR(tick.val)}
                    </text>
                  </g>
                ))}

                {/* Filled Area & Smooth Accent Line — Sale */}
                {saleChart.area && <path d={saleChart.area} fill="url(#vyaparSaleArea)" />}
                {saleChart.line && (
                  <path
                    d={saleChart.line}
                    fill="none"
                    stroke={theme.accent}
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                )}

                {/* Filled Area & Smooth Emerald Line — Profit */}
                {showProfitSeries && saleChart.profitArea && (
                  <path d={saleChart.profitArea} fill="url(#vyaparProfitArea)" />
                )}
                {showProfitSeries && saleChart.profitLine && (
                  <path
                    d={saleChart.profitLine}
                    fill="none"
                    stroke="#059669"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                )}

                {/* Hover Crosshair & Active Points */}
                {activePoint && (
                  <g className="pointer-events-none">
                    <line
                      x1={activePoint.x}
                      y1={14}
                      x2={activePoint.x}
                      y2={saleChart.baselineY}
                      stroke={theme.accent}
                      strokeOpacity="0.45"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                    <circle
                      cx={activePoint.x}
                      cy={activePoint.y}
                      r="4.5"
                      fill={theme.accent}
                      stroke="#FFFFFF"
                      strokeWidth="2"
                    />
                    {showProfitSeries && (
                      <circle
                        cx={activePoint.x}
                        cy={activePoint.profitY}
                        r="4.5"
                        fill="#059669"
                        stroke="#FFFFFF"
                        strokeWidth="2"
                      />
                    )}
                  </g>
                )}

                {/* X-Axis Labels + Invisible Hover Hit Columns */}
                {saleChart.coords.map((pt, i) => {
                  const showLabel =
                    i === 0 ||
                    i === saleChart.coords.length - 1 ||
                    i % saleChart.xLabelStep === 0;
                  const colWidth =
                    saleChart.coords.length > 1
                      ? (saleChart.svgW - saleChart.padL - saleChart.padR) /
                        saleChart.coords.length
                      : 60;
                  return (
                    <g key={`${pt.iso}-${pt.label}`}>
                      {showLabel && (
                        <text
                          x={pt.x}
                          y={saleChart.svgH - 8}
                          textAnchor="middle"
                          className="fill-slate-400 text-[10px] font-mono-num"
                        >
                          {pt.label}
                        </text>
                      )}
                      <rect
                        x={pt.x - colWidth / 2}
                        y={0}
                        width={Math.max(12, colWidth)}
                        height={saleChart.svgH}
                        fill="transparent"
                        className="cursor-crosshair"
                        onMouseEnter={() => setHoveredIdx(i)}
                      />
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          {/* Most Used Reports */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Most Used Reports</h2>
              <button
                type="button"
                onClick={() =>
                  onNavigate(permissions.viewProfitReports ? 'reports' : 'sales')
                }
                style={{ color: theme.accent }}
                className="text-xs font-semibold hover:underline whitespace-nowrap shrink-0"
              >
                View All
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {mostUsedReports.map((rep) => {
                const Icon = rep.icon;
                return (
                  <button
                    key={rep.title}
                    type="button"
                    onClick={() => onNavigate(rep.target)}
                    className="text-left p-3 rounded-lg border border-slate-200 hover:border-slate-300 hover:bg-slate-50/70 transition-colors flex items-start justify-between gap-2 group"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${rep.accent}`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {rep.title}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">{rep.subtitle}</p>
                      </div>
                    </div>
                    <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 shrink-0 mt-0.5" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* F1-F10 Quick Keys */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <Keyboard className="w-4 h-4" style={{ color: theme.accent }} />
                <span>Quick Keys</span>
                <span className="text-slate-400 font-normal">
                  · Press function key or tap to open
                </span>
              </div>
              <span className="text-[11px] text-slate-500 font-mono-num">
                Alt+D returns Home
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {visibleQuickKeys.map((qk) => {
                const Icon = qk.icon;
                return (
                  <button
                    key={qk.keyCode}
                    type="button"
                    onClick={() => onNavigate(qk.screen)}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 hover:border-slate-300 text-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <kbd
                      style={{
                        backgroundColor: theme.isLightSidebar ? theme.primary : theme.sidebarBg,
                        color: theme.isLightSidebar ? theme.primaryText : theme.sidebarText,
                      }}
                      className="px-1.5 py-0.5 text-[10px] font-mono-num font-bold rounded shrink-0"
                    >
                      {qk.keyLabel}
                    </kbd>
                    <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: theme.accent }} />
                    <span className="text-xs font-semibold truncate">{qk.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (4/12): Vertical Business Summary Rail */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
          {/* Low Stocks Items */}
          <div className="p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="text-xs font-semibold text-slate-600 hover:text-blue-600"
              >
                Low Stocks Items
              </button>
              <span className="text-[11px] text-slate-400">As of Now</span>
            </div>
            {metrics.lowStockItems.length === 0 ? (
              <p className="text-xs text-emerald-700 font-medium">All items sufficiently stocked</p>
            ) : (
              <div className="space-y-1.5">
                {metrics.lowStockItems.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => onNavigate('inventory')}
                    className="w-full flex items-center justify-between gap-3 text-left hover:bg-slate-50 rounded px-1 py-0.5 -mx-1"
                  >
                    <span className="text-xs font-medium text-slate-800 truncate">
                      {it.name}
                    </span>
                    <span className="text-xs font-bold font-mono-num text-rose-600 shrink-0">
                      {it.stockQty}
                    </span>
                  </button>
                ))}
                {metrics.totalLowStockCount > metrics.lowStockItems.length && (
                  <button
                    type="button"
                    onClick={() => onNavigate('inventory')}
                    className="text-[11px] font-semibold text-blue-600 hover:underline pt-0.5"
                  >
                    View all {metrics.totalLowStockCount} low stock items
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Cash In Hand */}
          <button
            type="button"
            onClick={() =>
              onNavigate(permissions.manageAccounting ? 'accounting' : 'sales')
            }
            className="w-full text-left p-5 hover:bg-slate-50/70 transition-colors block"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Cash In Hand</span>
              <span className="text-[11px] text-slate-400">As of Now</span>
            </div>
            <p className="text-xl font-bold font-mono-num text-slate-900 mt-1.5">
              {formatINR(metrics.cashInHand, 0)}
            </p>
          </button>

          {/* Stock Value */}
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="w-full text-left p-5 hover:bg-slate-50/70 transition-colors block"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Stock Value</span>
              <span className="text-[11px] text-slate-400">As of Now</span>
            </div>
            <p className="text-xl font-bold font-mono-num text-slate-900 mt-1.5">
              {formatINR(metrics.stockValue, 0)}
            </p>
          </button>

          {/* Expenses */}
          <button
            type="button"
            onClick={() =>
              onNavigate(permissions.manageAccounting ? 'accounting' : 'reports')
            }
            className="w-full text-left p-5 hover:bg-slate-50/70 transition-colors block"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Expenses</span>
              <span className="text-[11px] text-slate-400">This Month</span>
            </div>
            <p className="text-xl font-bold font-mono-num text-slate-900 mt-1.5">
              {formatINR(metrics.monthExpenses, 0)}
            </p>
          </button>

          {/* Purchases + Scan & Record Shortcut */}
          <div className="p-5 hover:bg-slate-50/70 transition-colors space-y-2.5">
            <button
              type="button"
              onClick={() =>
                onNavigate(permissions.viewPurchaseCost ? 'purchase' : 'reports')
              }
              className="w-full text-left block"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">Purchases</span>
                <span className="text-[11px] text-slate-400">This Month</span>
              </div>
              <p className="text-xl font-bold font-mono-num text-slate-900 mt-1.5">
                {formatINR(metrics.monthPurchases, 0)}
              </p>
            </button>
            {permissions.viewPurchaseCost && onScanPurchaseBill && (
              <button
                type="button"
                onClick={onScanPurchaseBill}
                style={{ color: theme.accent, borderColor: theme.accentBorder }}
                className="w-full h-8 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-white border rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <ScanLine className="w-3.5 h-3.5" />
                Scan &amp; Record Bill (Mira AI)
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Recent Transactions Section */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4" style={{ color: theme.accent }} />
            <h2 className="text-sm font-bold text-slate-900">Recent Transactions</h2>
            <span className="text-xs font-mono-num text-slate-400">
              ({filteredTxns.length})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'sale', label: 'Sales' },
                  ...(permissions.viewPurchaseCost
                    ? [{ id: 'purchase', label: 'Purchases' }]
                    : []),
                  { id: 'payment', label: 'Payments' },
                  ...(permissions.manageAccounting
                    ? [{ id: 'expense', label: 'Expenses' }]
                    : []),
                ] as Array<{ id: typeof txnFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setTxnFilter(tab.id);
                    setShowAllTxns(false);
                  }}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap transition-colors ${
                    txnFilter === tab.id
                      ? 'bg-[#0B2545] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                onNavigate(
                  txnFilter === 'purchase' && permissions.viewPurchaseCost
                    ? 'purchase'
                    : txnFilter === 'payment'
                      ? 'parties'
                      : txnFilter === 'expense' && permissions.manageAccounting
                        ? 'accounting'
                        : 'sales',
                )
              }
              style={{ color: theme.accent }}
              className="text-xs font-semibold hover:underline whitespace-nowrap shrink-0"
            >
              Open Full List
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-2.5 px-4 whitespace-nowrap">Date</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Type</th>
                <th className="py-2.5 px-3">Party / Description</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Ref / Bill #</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Mode</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleTxns.map((tx) => (
                <tr
                  key={tx.id}
                  onClick={() => onNavigate(tx.target)}
                  className="hover:bg-slate-50/80 cursor-pointer transition-colors"
                >
                  <td className="py-2.5 px-4 font-mono-num text-slate-500 whitespace-nowrap">
                    {tx.date}
                  </td>
                  <td className="py-2.5 px-3 font-semibold whitespace-nowrap text-slate-800">
                    {tx.typeLabel}
                  </td>
                  <td className="py-2.5 px-3 font-medium text-slate-900 max-w-[260px] truncate">
                    {tx.partyOrTitle}
                  </td>
                  <td className="py-2.5 px-3 font-mono-num text-slate-500 whitespace-nowrap max-w-[160px] truncate">
                    {tx.refNo}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className="font-mono-num text-[11px] font-medium text-slate-600">
                      {tx.modeLabel}
                    </span>
                    {tx.balanceNote && (
                      <span className="ml-1.5 text-[11px] font-mono-num font-semibold text-amber-700">
                        · {tx.balanceNote}
                      </span>
                    )}
                  </td>
                  <td
                    className={`py-2.5 px-4 text-right font-mono-num font-bold whitespace-nowrap ${
                      tx.isInflow ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {tx.isInflow ? '+' : '−'}
                    {formatINR(tx.amount, 0)}
                  </td>
                </tr>
              ))}
              {visibleTxns.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-slate-400">
                    No transactions recorded yet for this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {filteredTxns.length > 8 && (
          <div className="px-5 py-2.5 border-t border-slate-100 bg-slate-50/50 flex justify-center">
            <button
              type="button"
              onClick={() => setShowAllTxns((v) => !v)}
              style={{ color: theme.accent }}
              className="text-xs font-semibold hover:underline"
            >
              {showAllTxns
                ? 'Show Fewer'
                : `Show More (${Math.min(40, filteredTxns.length) - 8} more)`}
            </button>
          </div>
        )}
      </div>
      </div>
    </>
  );
}
