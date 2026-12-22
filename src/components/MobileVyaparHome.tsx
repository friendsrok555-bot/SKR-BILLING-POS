import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  Bell,
  BookOpen,
  ChevronRight,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Filter,
  Forward,
  Landmark,
  Loader2,
  MoreVertical,
  PackageCheck,
  Pencil,
  Plus,
  Printer,
  ReceiptText,
  ScanLine,
  Search,
  Settings,
  UserPlus,
  X,
} from 'lucide-react';
import { usePosStore } from '../contexts/PosStoreContext';
import { useColorTheme } from '../contexts/ThemeContext';
import type { InventoryItem, Party, PosInvoice, StaffPermissions } from '../types/pos';
import { formatINR, todayISO } from '../utils/posMath';
import { shareBillImageOnWhatsApp } from '../utils/shareCardImage';
import { ThermalReceiptModal } from './ThermalReceiptModal';
import { EditBillModal } from './EditBillModal';
import { PWAInstallButton } from './PWAInstallButton';
import type { DashboardTargetScreen } from '../views/DashboardView';

export type MobileTxnFilter = 'all' | 'sale' | 'purchase' | 'payment' | 'expense';
export type MobileSaleRangeOption = 'this_month' | 'last_30' | 'this_week' | 'today';

export interface MobileHomeTxnRow {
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
}

export interface MobileChartCoord {
  iso: string;
  label: string;
  amount: number;
  profit: number;
  x: number;
  y: number;
  profitY: number;
}

export interface MobileSaleChartData {
  currentTotal: number;
  currentProfitTotal: number;
  marginPct: number;
  prevTotal: number;
  pctDiff: number;
  periodLabel: string;
  coords: MobileChartCoord[];
  line: string;
  area: string;
  profitLine: string;
  profitArea: string;
  yTicks: Array<{ val: number; y: number }>;
  xLabelStep: number;
  svgW: number;
  svgH: number;
  padL: number;
  padR: number;
  baselineY: number;
}

interface MobileVyaparHomeProps {
  mode: 'home' | 'dashboard';
  permissions: StaffPermissions;
  onNavigate: (screen: DashboardTargetScreen) => void;
  onScanPurchaseBill?: () => void;
  onOpenCreateMenu?: () => void;
  metrics: {
    receivableTotal: number;
    receivablePartyCount: number;
    payableTotal: number;
    payablePartyCount: number;
    cashInHand: number;
    stockValue: number;
    monthExpenses: number;
    monthPurchases: number;
    lowStockItems: InventoryItem[];
    totalLowStockCount: number;
  };
  saleRange: MobileSaleRangeOption;
  onSaleRangeChange: (next: MobileSaleRangeOption) => void;
  canSeeProfit: boolean;
  showProfit: boolean;
  showProfitSeries: boolean;
  onToggleShowProfit: () => void;
  saleChart: MobileSaleChartData;
  recentTransactions: MobileHomeTxnRow[];
  mostUsedReports: Array<{
    title: string;
    subtitle: string;
    target: DashboardTargetScreen;
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
  }>;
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

function formatShortVyaparDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const day = String(d.getDate()).padStart(2, '0');
  const mon = d.toLocaleDateString('en-IN', { month: 'short' });
  const yr = String(d.getFullYear()).slice(-2);
  return `${day} ${mon}, ${yr}`;
}

function formatRs(val: number, decimals = 2): string {
  const num = Number.isFinite(val) ? Math.abs(val) : 0;
  return `Rs ${num.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

function parseBalanceFromNote(note?: string): number {
  if (!note) return 0;
  const cleaned = note.replace(/[^\d.]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export function MobileVyaparHome({
  mode,
  permissions,
  onNavigate,
  onScanPurchaseBill,
  onOpenCreateMenu,
  metrics,
  saleRange,
  onSaleRangeChange,
  canSeeProfit,
  showProfit,
  showProfitSeries,
  onToggleShowProfit,
  saleChart,
  recentTransactions,
  mostUsedReports,
}: MobileVyaparHomeProps) {
  const { dbState, saveParty, recordKhataPayment } = usePosStore();
  const { theme } = useColorTheme();
  const { invoices, purchases, khataTxns = [], parties, shop } = dbState;

  const [homeTab, setHomeTab] = useState<'transactions' | 'parties'>('transactions');
  const [txnFilter, setTxnFilter] = useState<MobileTxnFilter>('all');
  const [txnSearch, setTxnSearch] = useState('');
  const [txnFilterOpen, setTxnFilterOpen] = useState(false);
  const [showAllTxns, setShowAllTxns] = useState(false);

  const [partyFilter, setPartyFilter] = useState<
    'all' | 'customer' | 'supplier' | 'collect' | 'pay'
  >('all');
  const [partySearch, setPartySearch] = useState('');
  const [partyFilterOpen, setPartyFilterOpen] = useState(false);

  const [selectedPartyDetail, setSelectedPartyDetail] = useState<Party | null>(null);
  const [partyTxnSearch, setPartyTxnSearch] = useState('');

  // Quick Add Party Modal
  const [addPartyOpen, setAddPartyOpen] = useState(false);
  const [newPartyName, setNewPartyName] = useState('');
  const [newPartyPhone, setNewPartyPhone] = useState('');
  const [newPartyKind, setNewPartyKind] = useState<'customer' | 'supplier'>('customer');
  const [newPartyGstin, setNewPartyGstin] = useState('');

  // Quick Take Payment Modal (inside Party Details)
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<'cash' | 'upi' | 'bank'>('cash');
  const [payNote, setPayNote] = useState('');

  const [chartActiveIdx, setChartActiveIdx] = useState<number | null>(null);

  const [previewInvoice, setPreviewInvoice] = useState<PosInvoice | null>(null);
  const [editingInvoice, setEditingInvoice] = useState<PosInvoice | null>(null);
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [toastNote, setToastNote] = useState('');

  const showToast = (msg: string) => {
    setToastNote(msg);
    setTimeout(() => setToastNote(''), 3000);
  };

  // Keep selectedPartyDetail synced with live store updates
  const livePartyDetail = useMemo(() => {
    if (!selectedPartyDetail) return null;
    return parties.find((p) => p.id === selectedPartyDetail.id) || selectedPartyDetail;
  }, [selectedPartyDetail, parties]);

  const invoiceById = useMemo(() => {
    const map = new Map<string, PosInvoice>();
    for (const inv of invoices) {
      map.set(inv.id, inv);
    }
    return map;
  }, [invoices]);

  const filteredTxns = useMemo(() => {
    const q = txnSearch.trim().toLowerCase();
    return recentTransactions.filter((t) => {
      if (txnFilter !== 'all' && t.kind !== txnFilter) return false;
      if (!q) return true;
      return (
        t.partyOrTitle.toLowerCase().includes(q) ||
        t.refNo.toLowerCase().includes(q) ||
        t.typeLabel.toLowerCase().includes(q) ||
        t.modeLabel.toLowerCase().includes(q)
      );
    });
  }, [recentTransactions, txnFilter, txnSearch]);

  const visibleTxns = showAllTxns ? filteredTxns.slice(0, 50) : filteredTxns.slice(0, 20);

  const filteredParties = useMemo(() => {
    const q = partySearch.trim().toLowerCase();
    return parties
      .filter((p) => {
        if (partyFilter === 'customer' && p.kind !== 'customer') return false;
        if (partyFilter === 'supplier' && p.kind !== 'supplier') return false;
        if (partyFilter === 'collect' && p.currentBalance <= 0.01) return false;
        if (partyFilter === 'pay' && p.currentBalance >= -0.01) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.phone || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Math.abs(b.currentBalance) - Math.abs(a.currentBalance));
  }, [parties, partyFilter, partySearch]);

  // Transactions for the currently opened Party Details screen
  const partyDetailTxns = useMemo(() => {
    if (!livePartyDetail) return [];
    const nameLower = livePartyDetail.name.trim().toLowerCase();
    const q = partyTxnSearch.trim().toLowerCase();

    type PartyTxnCard = {
      id: string;
      typeLabel: string;
      refNo: string;
      date: string;
      dueDate?: string;
      status: 'PAID' | 'UNPAID' | 'USED';
      total: number;
      balance: number;
      invoice?: PosInvoice;
      target: DashboardTargetScreen;
      sortKey: string;
    };

    const rows: PartyTxnCard[] = [];

    for (const inv of invoices) {
      if (
        inv.partyId === livePartyDetail.id ||
        (inv.partyName || '').trim().toLowerCase() === nameLower
      ) {
        const due = inv.splitPayment?.udhar || 0;
        const isRet = Boolean(inv.isReturn);
        rows.push({
          id: `pinv-${inv.id}`,
          typeLabel: isRet ? 'Credit Note' : 'Sale',
          refNo: inv.invoiceNumber,
          date: inv.invoiceDate,
          dueDate: inv.validUntil,
          status: due > 0.01 && !isRet ? 'UNPAID' : 'PAID',
          total: Math.abs(inv.grandTotal),
          balance: isRet ? 0 : Math.max(0, due),
          invoice: inv,
          target: 'sales',
          sortKey: inv.createdAt || inv.invoiceDate,
        });
      }
    }

    if (permissions.viewPurchaseCost) {
      for (const pur of purchases) {
        if (
          pur.supplierId === livePartyDetail.id ||
          (pur.supplierName || '').trim().toLowerCase() === nameLower
        ) {
          const isRet = pur.docType === 'debit_note';
          const due = Math.max(0, pur.grandTotal - (pur.paidAmount || 0));
          rows.push({
            id: `ppur-${pur.id}`,
            typeLabel: isRet
              ? 'Debit Note'
              : pur.docType === 'purchase_order'
                ? 'Purchase Order'
                : 'Purchase',
            refNo: pur.invoiceNumber || '',
            date: pur.invoiceDate,
            status: due > 0.01 && !isRet ? 'UNPAID' : 'PAID',
            total: Math.abs(pur.grandTotal),
            balance: isRet ? 0 : due,
            target: 'purchase',
            sortKey: pur.createdAt || pur.invoiceDate,
          });
        }
      }
    }

    for (const kt of khataTxns) {
      if (kt.type !== 'payment_in' && kt.type !== 'payment_out') continue;
      if (
        kt.partyId === livePartyDetail.id ||
        (kt.partyName || '').trim().toLowerCase() === nameLower
      ) {
        rows.push({
          id: `pkt-${kt.id}`,
          typeLabel: kt.type === 'payment_in' ? 'Payment-In' : 'Payment-Out',
          refNo: kt.note ? kt.note.slice(0, 12) : '',
          date: kt.date,
          status: 'USED',
          total: Math.abs(kt.amount),
          balance: 0,
          target: 'parties',
          sortKey: kt.date,
        });
      }
    }

    rows.sort((a, b) => (b.sortKey > a.sortKey ? 1 : b.sortKey < a.sortKey ? -1 : 0));

    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.typeLabel.toLowerCase().includes(q) ||
        r.refNo.toLowerCase().includes(q) ||
        r.date.includes(q),
    );
  }, [livePartyDetail, invoices, purchases, khataTxns, partyTxnSearch, permissions.viewPurchaseCost]);

  const activePoint =
    chartActiveIdx !== null && saleChart.coords[chartActiveIdx]
      ? saleChart.coords[chartActiveIdx]
      : null;

  async function handleShareInvoice(inv: PosInvoice) {
    setSharingId(inv.id);
    try {
      const partyPhone = parties.find((p) => p.id === inv.partyId)?.phone || '';
      const message = await shareBillImageOnWhatsApp({
        invoice: inv,
        shop,
        partyPhone,
      });
      if (message) showToast(message);
    } catch {
      showToast('Could not share bill right now.');
    } finally {
      setSharingId(null);
    }
  }

  function handleSaveQuickParty(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newPartyName.trim();
    if (!trimmed) return;
    saveParty({
      name: trimmed.toUpperCase(),
      kind: newPartyKind,
      segment: newPartyKind === 'supplier' ? 'wholesale' : 'retail',
      phone: newPartyPhone.trim(),
      gstin: newPartyGstin.trim().toUpperCase(),
      stateCode: shop.stateCode || '27',
      openingBalance: 0,
      currentBalance: 0,
      creditLimit: 0,
      address: '',
    });
    setNewPartyName('');
    setNewPartyPhone('');
    setNewPartyGstin('');
    setAddPartyOpen(false);
    showToast(`Party "${trimmed.toUpperCase()}" added`);
  }

  function handleTakePaymentSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!livePartyDetail) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    const isSupplier = livePartyDetail.currentBalance < -0.01 || (livePartyDetail.kind === 'supplier' && livePartyDetail.currentBalance <= 0);
    recordKhataPayment({
      partyId: livePartyDetail.id,
      type: isSupplier ? 'payment_out' : 'payment_in',
      amount: amt,
      mode: payMode,
      date: todayISO(),
      note: payNote.trim() || (isSupplier ? 'Payment-Out' : 'Payment-In'),
    });
    setPayAmount('');
    setPayNote('');
    setPayModalOpen(false);
    showToast(`${isSupplier ? 'Payment-Out' : 'Payment-In'} ${formatRs(amt)} recorded`);
  }

  function handleSendPartyWhatsApp(kind: 'reminder' | 'statement') {
    if (!livePartyDetail) return;
    const bal = livePartyDetail.currentBalance || 0;
    const msg =
      kind === 'reminder'
        ? `Hello ${livePartyDetail.name}, friendly reminder from ${shop.name}: pending balance is ${formatRs(bal)}. Thank you!`
        : `Account Statement from ${shop.name}\nParty: ${livePartyDetail.name}\nBalance: ${
            bal > 0.01
              ? `${formatRs(bal)} (Receivable)`
              : bal < -0.01
                ? `${formatRs(bal)} (Payable)`
                : 'Rs 0.00 (Settled)'
          }\nTransactions: ${partyDetailTxns.length}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(msg).catch(() => {});
    }
    showToast(
      kind === 'reminder'
        ? 'Reminder copied to clipboard'
        : 'Statement summary copied to clipboard',
    );
  }

  // Dashboard Tab View (4-tab bottom bar -> DASHBOARD)
  if (mode === 'dashboard') {
    return (
      <div className="-mx-3 -mt-3 px-3 pt-3 pb-6 min-h-[calc(100dvh-116px)] bg-[#EAF2F8] space-y-3">
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('parties')}
            className="text-left bg-white rounded-2xl p-3.5 shadow-xs active:scale-[0.99] transition-transform"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-500 truncate">To Collect</span>
              <span className="w-6 h-6 rounded-full bg-emerald-50 text-emerald-600 inline-flex items-center justify-center shrink-0">
                <ArrowDown className="w-3.5 h-3.5" />
              </span>
            </div>
            <p className="text-lg font-bold font-mono-num text-emerald-700 mt-1 truncate">
              {formatINR(metrics.receivableTotal, 0)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              {metrics.receivablePartyCount}{' '}
              {metrics.receivablePartyCount === 1 ? 'Party' : 'Parties'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('parties')}
            className="text-left bg-white rounded-2xl p-3.5 shadow-xs active:scale-[0.99] transition-transform"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-500 truncate">To Pay</span>
              <span className="w-6 h-6 rounded-full bg-rose-50 text-[#E11D48] inline-flex items-center justify-center shrink-0">
                <ArrowUp className="w-3.5 h-3.5" />
              </span>
            </div>
            <p className="text-lg font-bold font-mono-num text-[#E11D48] mt-1 truncate">
              {formatINR(metrics.payableTotal, 0)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              {metrics.payablePartyCount}{' '}
              {metrics.payablePartyCount === 1 ? 'Party' : 'Parties'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate(permissions.manageAccounting ? 'accounting' : 'sales')}
            className="text-left bg-white rounded-2xl p-3.5 shadow-xs active:scale-[0.99] transition-transform"
          >
            <span className="text-[11px] font-medium text-slate-500">Cash In Hand</span>
            <p className="text-lg font-bold font-mono-num text-slate-900 mt-1 truncate">
              {formatINR(metrics.cashInHand, 0)}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">As of now</p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="text-left bg-white rounded-2xl p-3.5 shadow-xs active:scale-[0.99] transition-transform"
          >
            <span className="text-[11px] font-medium text-slate-500">Stock Value</span>
            <p className="text-lg font-bold font-mono-num text-slate-900 mt-1 truncate">
              {formatINR(metrics.stockValue, 0)}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">Inventory total</p>
          </button>
        </div>

        {/* Sale & Profit Chart Card */}
        <section className="bg-white rounded-2xl p-4 shadow-xs space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500">Total Sale</p>
              <p className="text-xl font-bold font-mono-num text-slate-900 leading-tight mt-0.5">
                {formatINR(saleChart.currentTotal, 0)}
              </p>
              {saleChart.prevTotal > 0 ? (
                <p
                  className={`text-[11px] font-semibold font-mono-num mt-0.5 ${
                    saleChart.pctDiff >= 0 ? 'text-emerald-600' : 'text-[#E11D48]'
                  }`}
                >
                  {Math.abs(saleChart.pctDiff)}% {saleChart.pctDiff >= 0 ? 'up' : 'down'} vs{' '}
                  {saleChart.periodLabel}
                </p>
              ) : (
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {saleRange.replace('_', ' ')}
                </p>
              )}
            </div>

            <select
              aria-label="Select mobile sales timeframe"
              value={saleRange}
              onChange={(e) => {
                onSaleRangeChange(e.target.value as MobileSaleRangeOption);
                setChartActiveIdx(null);
              }}
              className="h-9 px-2.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0070E0] shrink-0"
            >
              <option value="this_month">This Month</option>
              <option value="last_30">Last 30D</option>
              <option value="this_week">This Week</option>
              <option value="today">Today</option>
            </select>
          </div>

          {canSeeProfit && (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="min-w-0">
                {showProfitSeries ? (
                  <p className="text-xs text-slate-600">
                    Profit{' '}
                    <span
                      className={`font-mono-num font-bold ${
                        saleChart.currentProfitTotal >= 0
                          ? 'text-emerald-700'
                          : 'text-[#E11D48]'
                      }`}
                    >
                      {formatINR(saleChart.currentProfitTotal, 0)}
                    </span>
                    <span className="text-slate-400"> · </span>
                    <span className="font-mono-num text-[11px] font-semibold text-slate-600">
                      {saleChart.marginPct}% margin
                    </span>
                  </p>
                ) : (
                  <p className="text-xs text-slate-400">Profit hidden from graph</p>
                )}
              </div>
              <button
                type="button"
                onClick={onToggleShowProfit}
                className={`h-8 px-2.5 inline-flex items-center gap-1.5 text-[11px] font-semibold rounded-lg border whitespace-nowrap shrink-0 ${
                  showProfit
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-white border-slate-200 text-slate-600'
                }`}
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
            </div>
          )}

          {activePoint && (
            <div
              style={{
                backgroundColor: theme.accentSoft,
                borderColor: theme.accentBorder,
                color: theme.accent,
              }}
              className="px-2.5 py-1.5 rounded-lg border text-[11px] font-mono-num font-semibold flex items-center justify-between gap-2"
            >
              <span>{activePoint.label}</span>
              <span>
                Sale {formatINR(activePoint.amount, 0)}
                {showProfitSeries && (
                  <span
                    className={
                      activePoint.profit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }
                  >
                    {' '}
                    · Profit {formatINR(activePoint.profit, 0)}
                  </span>
                )}
              </span>
            </div>
          )}

          <div className="w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${saleChart.svgW} ${saleChart.svgH}`}
              className="w-full h-48 select-none"
              role="img"
              aria-label={
                showProfitSeries ? 'Sale and Profit trend chart' : 'Sale trend chart'
              }
              onMouseLeave={() => setChartActiveIdx(null)}
            >
              <defs>
                <linearGradient id="mobSaleArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={theme.accent} stopOpacity="0.28" />
                  <stop offset="100%" stopColor={theme.accent} stopOpacity="0.02" />
                </linearGradient>
                <linearGradient id="mobProfitArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#059669" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#059669" stopOpacity="0.02" />
                </linearGradient>
              </defs>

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
                    y={tick.y + 4}
                    textAnchor="end"
                    className="fill-slate-400 text-[13px] font-mono-num"
                  >
                    {formatAxisINR(tick.val)}
                  </text>
                </g>
              ))}

              {saleChart.area && <path d={saleChart.area} fill="url(#mobSaleArea)" />}
              {saleChart.line && (
                <path
                  d={saleChart.line}
                  fill="none"
                  stroke={theme.accent}
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              )}

              {showProfitSeries && saleChart.profitArea && (
                <path d={saleChart.profitArea} fill="url(#mobProfitArea)" />
              )}
              {showProfitSeries && saleChart.profitLine && (
                <path
                  d={saleChart.profitLine}
                  fill="none"
                  stroke="#059669"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              )}

              {activePoint && (
                <g className="pointer-events-none">
                  <line
                    x1={activePoint.x}
                    y1={14}
                    x2={activePoint.x}
                    y2={saleChart.baselineY}
                    stroke={theme.accent}
                    strokeOpacity="0.45"
                    strokeDasharray="4 4"
                    strokeWidth="1.5"
                  />
                  <circle
                    cx={activePoint.x}
                    cy={activePoint.y}
                    r="6"
                    fill={theme.accent}
                    stroke="#FFF"
                    strokeWidth="2.5"
                  />
                  {showProfitSeries && (
                    <circle
                      cx={activePoint.x}
                      cy={activePoint.profitY}
                      r="6"
                      fill="#059669"
                      stroke="#FFF"
                      strokeWidth="2.5"
                    />
                  )}
                </g>
              )}

              {saleChart.coords.map((pt, i) => {
                const showLabel =
                  i === 0 ||
                  i === saleChart.coords.length - 1 ||
                  (saleChart.coords.length <= 7
                    ? true
                    : i % Math.max(2, saleChart.xLabelStep * 2) === 0);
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
                        y={saleChart.svgH - 6}
                        textAnchor="middle"
                        className="fill-slate-400 text-[12px] font-mono-num"
                      >
                        {pt.label}
                      </text>
                    )}
                    <rect
                      x={pt.x - colWidth / 2}
                      y={0}
                      width={Math.max(18, colWidth)}
                      height={saleChart.svgH}
                      fill="transparent"
                      onClick={() => setChartActiveIdx(chartActiveIdx === i ? null : i)}
                      onMouseEnter={() => setChartActiveIdx(i)}
                    />
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() =>
              onNavigate(permissions.manageAccounting ? 'accounting' : 'reports')
            }
            className="text-left bg-white rounded-2xl p-3.5 shadow-xs"
          >
            <span className="text-[11px] font-medium text-slate-500">Expenses · Month</span>
            <p className="text-base font-bold font-mono-num text-slate-900 mt-1">
              {formatINR(metrics.monthExpenses, 0)}
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              onNavigate(permissions.viewPurchaseCost ? 'purchase' : 'reports')
            }
            className="text-left bg-white rounded-2xl p-3.5 shadow-xs"
          >
            <span className="text-[11px] font-medium text-slate-500">Purchases · Month</span>
            <p className="text-base font-bold font-mono-num text-slate-900 mt-1">
              {formatINR(metrics.monthPurchases, 0)}
            </p>
          </button>
        </div>

        {permissions.viewPurchaseCost && onScanPurchaseBill && (
          <button
            type="button"
            onClick={onScanPurchaseBill}
            className="w-full min-h-[46px] px-4 bg-white border border-[#0070E0]/30 text-[#0070E0] rounded-2xl shadow-xs inline-flex items-center justify-center gap-2 text-xs font-semibold active:scale-[0.99]"
          >
            <ScanLine className="w-4 h-4 shrink-0" />
            <span>Scan &amp; Record Purchase Bill</span>
          </button>
        )}

        <section className="bg-white rounded-2xl shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-900">Low Stock Items</h2>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-[#0070E0]"
            >
              {metrics.totalLowStockCount > 0 ? `View (${metrics.totalLowStockCount})` : 'Items'}
            </button>
          </div>
          {metrics.lowStockItems.length === 0 ? (
            <div className="px-4 py-4 flex items-center gap-2 text-xs text-emerald-700 font-medium">
              <PackageCheck className="w-4 h-4 shrink-0" />
              <span>All items sufficiently stocked</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {metrics.lowStockItems.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => onNavigate('inventory')}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-slate-50"
                >
                  <span className="text-xs font-semibold text-slate-800 truncate">{it.name}</span>
                  <span className="text-xs font-bold font-mono-num text-[#E11D48] shrink-0">
                    {it.stockQty} {it.unit}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white rounded-2xl shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-900">Most Used Reports</h2>
            <button
              type="button"
              onClick={() =>
                onNavigate(permissions.viewProfitReports ? 'reports' : 'sales')
              }
              className="text-xs font-semibold text-[#0070E0]"
            >
              View All
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {mostUsedReports.map((rep) => {
              const Icon = rep.icon;
              return (
                <button
                  key={rep.title}
                  type="button"
                  onClick={() => onNavigate(rep.target)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-slate-50"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${rep.accent}`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{rep.title}</p>
                      <p className="text-[11px] text-slate-500 truncate">{rep.subtitle}</p>
                    </div>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  // Full-Screen Vyapar Party Details Drill-Down (matches frame 00:20)
  if (livePartyDetail) {
    const bal = livePartyDetail.currentBalance || 0;
    const isReceivable = bal > 0.01;
    const isPayable = bal < -0.01;
    const balLabel = isReceivable
      ? `You'll Get: ${formatRs(bal)}`
      : isPayable
        ? `You'll Give: ${formatRs(bal)}`
        : 'Balance Clear: Rs 0.00';

    return (
      <div className="lg:hidden fixed inset-0 z-50 flex flex-col bg-[#EAF2F8] text-slate-900">
        {/* White Party Details Header */}
        <header className="h-[54px] px-2 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={() => {
                setSelectedPartyDetail(null);
                setPartyTxnSearch('');
              }}
              aria-label="Back to Home"
              className="w-10 h-10 inline-flex items-center justify-center rounded-full text-slate-800 active:bg-slate-100 shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-[17px] font-bold text-slate-900 truncate">Party Details</h1>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('parties')}
              aria-label="Edit party"
              className="w-10 h-10 inline-flex items-center justify-center rounded-full text-slate-600 active:bg-slate-100"
            >
              <Pencil className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('parties')}
              aria-label="More party options"
              className="w-10 h-10 inline-flex items-center justify-center rounded-full text-slate-600 active:bg-slate-100"
            >
              <MoreVertical className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 pb-24 space-y-3">
          {toastNote && (
            <div className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold shadow-sm">
              {toastNote}
            </div>
          )}

          {/* Party Header Card */}
          <section className="bg-white rounded-2xl shadow-xs overflow-hidden">
            <div className="p-3.5 flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="text-[14px] font-bold text-slate-900 uppercase truncate">
                  {livePartyDetail.name}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('parties')}
                  className="text-[12px] font-semibold text-[#0070E0] inline-flex items-center"
                >
                  {livePartyDetail.phone ? livePartyDetail.phone : 'Add Phone'}
                </button>
              </div>
              <div className="text-right shrink-0 space-y-1">
                <p
                  className={`text-[13px] font-bold font-mono-num ${
                    isReceivable
                      ? 'text-emerald-700'
                      : isPayable
                        ? 'text-[#E11D48]'
                        : 'text-slate-700'
                  }`}
                >
                  {balLabel}
                </p>
                <p className="text-[11px] text-slate-500">
                  {livePartyDetail.creditLimit > 0
                    ? `Credit Limit: ${formatRs(livePartyDetail.creditLimit, 0)}`
                    : 'No Credit Limit Set'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 divide-x divide-slate-200 border-t border-slate-100">
              <button
                type="button"
                disabled={!isReceivable}
                onClick={() => handleSendPartyWhatsApp('reminder')}
                className={`h-11 inline-flex items-center justify-center gap-1.5 text-[12.5px] font-semibold ${
                  isReceivable
                    ? 'text-[#0070E0] active:bg-blue-50'
                    : 'text-slate-300 cursor-not-allowed'
                }`}
              >
                <Bell className="w-4 h-4" />
                <span>Send Reminder</span>
              </button>
              <button
                type="button"
                onClick={() => handleSendPartyWhatsApp('statement')}
                className="h-11 inline-flex items-center justify-center gap-1.5 text-[12.5px] font-semibold text-[#0070E0] active:bg-blue-50"
              >
                <ReceiptText className="w-4 h-4" />
                <span>Send Statement</span>
              </button>
            </div>
          </section>

          {/* Search Transactions Bar */}
          <div className="bg-white rounded-xl shadow-xs flex items-center h-11 px-3 gap-2">
            <Search className="w-4 h-4 text-[#0070E0] shrink-0" />
            <input
              type="text"
              value={partyTxnSearch}
              onChange={(e) => setPartyTxnSearch(e.target.value)}
              placeholder="Search Transactions"
              className="flex-1 min-w-0 text-[13px] text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
            />
            {partyTxnSearch && (
              <button
                type="button"
                onClick={() => setPartyTxnSearch('')}
                className="p-1 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <span className="h-5 w-px bg-slate-200" />
            <Filter className="w-4 h-4 text-[#0070E0] shrink-0" />
          </div>

          {/* Party Transaction Cards */}
          <div className="space-y-2.5">
            {partyDetailTxns.map((pt) => (
              <article
                key={pt.id}
                className="bg-white rounded-2xl shadow-xs p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1.5">
                    <p className="text-[14px] font-bold text-slate-900 leading-tight">
                      {pt.typeLabel}
                    </p>
                    <span
                      className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold tracking-wide uppercase ${
                        pt.status === 'UNPAID'
                          ? 'bg-[#FEE2E2] text-[#DC2626]'
                          : 'bg-[#D1FAE5] text-[#059669]'
                      }`}
                    >
                      {pt.status}
                    </span>
                  </div>

                  <div className="text-right space-y-0.5">
                    {pt.refNo && (
                      <p className="text-[11px] font-mono-num text-slate-500">#{pt.refNo}</p>
                    )}
                    <p className="text-[11px] text-slate-500">
                      {formatShortVyaparDate(pt.date)}
                    </p>
                    {pt.dueDate && (
                      <p className="text-[11px] text-slate-400 font-mono-num">
                        Due : {pt.dueDate}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-end justify-between gap-2 pt-0.5">
                  <div className="flex items-end gap-6">
                    <div>
                      <p className="text-[11px] text-slate-400">Total</p>
                      <p className="text-[13.5px] font-bold font-mono-num text-slate-900">
                        {formatRs(pt.total)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-400">Balance</p>
                      <p className="text-[13.5px] font-bold font-mono-num text-slate-900">
                        {formatRs(pt.balance)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        pt.invoice ? setPreviewInvoice(pt.invoice) : onNavigate(pt.target)
                      }
                      aria-label="Print transaction"
                      className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-500 active:bg-slate-100"
                    >
                      <Printer className="w-[17px] h-[17px]" />
                    </button>
                    <button
                      type="button"
                      disabled={pt.invoice ? sharingId === pt.invoice.id : false}
                      onClick={() =>
                        pt.invoice
                          ? handleShareInvoice(pt.invoice)
                          : handleSendPartyWhatsApp('statement')
                      }
                      aria-label="Share transaction"
                      className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-500 active:bg-slate-100 disabled:opacity-40"
                    >
                      {pt.invoice && sharingId === pt.invoice.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Forward className="w-[17px] h-[17px]" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        pt.invoice && permissions.createBills !== false
                          ? setEditingInvoice(pt.invoice)
                          : onNavigate(pt.target)
                      }
                      aria-label="More options"
                      className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-500 active:bg-slate-100"
                    >
                      <MoreVertical className="w-[17px] h-[17px]" />
                    </button>
                  </div>
                </div>
              </article>
            ))}

            {partyDetailTxns.length === 0 && (
              <div className="bg-white rounded-2xl p-8 text-center text-xs text-slate-500 shadow-xs">
                No transactions recorded for this party yet.
              </div>
            )}
          </div>
        </div>

        {/* Sticky Vyapar Bottom Bar: Take Payment | + | Add Sale */}
        <div className="fixed bottom-0 left-0 right-0 z-20 px-3 pt-2 pb-[calc(10px+env(safe-area-inset-bottom))] bg-gradient-to-t from-[#EAF2F8] via-[#EAF2F8]/95 to-transparent flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setPayAmount(Math.abs(bal) > 0.01 ? String(Math.round(Math.abs(bal))) : '');
              setPayModalOpen(true);
            }}
            className="flex-1 h-12 rounded-full bg-[#0070E0] text-white text-[13.5px] font-bold shadow-md active:scale-[0.98] transition-transform whitespace-nowrap truncate px-3"
          >
            {isPayable ? 'Make Payment' : 'Take Payment'}
          </button>

          <button
            type="button"
            onClick={() => onOpenCreateMenu?.()}
            aria-label="Add transaction"
            className="w-12 h-12 rounded-full bg-white border-2 border-slate-300 text-[#0070E0] shadow-md inline-flex items-center justify-center shrink-0 active:scale-95 transition-transform"
          >
            <Plus className="w-6 h-6 stroke-[2.25]" />
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedPartyDetail(null);
              onNavigate('pos');
            }}
            className="flex-1 h-12 rounded-full bg-[#E11D48] text-white text-[13.5px] font-bold shadow-md active:scale-[0.98] transition-transform whitespace-nowrap truncate px-3"
          >
            Add Sale
          </button>
        </div>

        {/* Quick Payment Modal */}
        {payModalOpen && (
          <div className="fixed inset-0 z-50 flex flex-col justify-end">
            <div
              className="absolute inset-0 bg-slate-900/50"
              onClick={() => setPayModalOpen(false)}
            />
            <form
              onSubmit={handleTakePaymentSubmit}
              className="relative bg-white rounded-t-3xl p-4 pb-[calc(18px+env(safe-area-inset-bottom))] space-y-3 shadow-2xl"
            >
              <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto" />
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  {isPayable ? 'Payment-Out' : 'Payment-In'} · {livePartyDetail.name}
                </h3>
                <button
                  type="button"
                  onClick={() => setPayModalOpen(false)}
                  className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-500"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Amount (Rs)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  required
                  min="0.01"
                  step="any"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="Enter amount"
                  className="w-full h-11 px-3 border border-slate-300 rounded-xl font-mono-num font-bold text-sm focus:outline-none focus:ring-2 focus:ring-[#0070E0]"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['cash', 'upi', 'bank'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPayMode(m)}
                    className={`h-10 rounded-xl text-xs font-bold uppercase border ${
                      payMode === m
                        ? 'bg-[#0070E0] text-white border-[#0070E0]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                placeholder="Note / Reference (Optional)"
                className="w-full h-10 px-3 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#0070E0]"
              />
              <button
                type="submit"
                className="w-full h-11 rounded-xl bg-[#0070E0] text-white text-sm font-bold"
              >
                Save Payment
              </button>
            </form>
          </div>
        )}

        <ThermalReceiptModal
          invoice={previewInvoice}
          shop={shop}
          partyPhone={livePartyDetail.phone}
          onClose={() => setPreviewInvoice(null)}
        />
        <EditBillModal
          invoice={editingInvoice}
          onClose={() => setEditingInvoice(null)}
          onSaved={(updated) => {
            setEditingInvoice(null);
            setPreviewInvoice(updated);
          }}
        />
      </div>
    );
  }

  // Main Vyapar Mobile Home View (matches frames 00:14 & 00:17)
  const quickLinks =
    homeTab === 'transactions'
      ? [
          {
            label: 'Add Txn',
            icon: Plus,
            onClick: () => (onOpenCreateMenu ? onOpenCreateMenu() : onNavigate('pos')),
          },
          {
            label: 'Sale Report',
            icon: FileSpreadsheet,
            onClick: () => onNavigate(permissions.viewProfitReports ? 'reports' : 'sales'),
          },
          {
            label: 'Party Stmt',
            icon: BookOpen,
            onClick: () => setHomeTab('parties'),
          },
          {
            label: 'Show All',
            icon: ChevronRight,
            onClick: () => (onOpenCreateMenu ? onOpenCreateMenu() : onNavigate('sales')),
          },
        ]
      : [
          {
            label: 'Add Party',
            icon: UserPlus,
            onClick: () => setAddPartyOpen(true),
          },
          {
            label: 'Party State...',
            icon: ReceiptText,
            onClick: () => onNavigate('parties'),
          },
          {
            label: 'Party Settings',
            icon: Settings,
            onClick: () => onNavigate('parties'),
          },
          {
            label: 'Show All',
            icon: ChevronRight,
            onClick: () => onNavigate('parties'),
          },
        ];

  return (
    <div className="-mx-3 -mt-3 min-h-[calc(100dvh-112px)] bg-[#EAF2F8] pb-20">
      {/* White header strip holding the two rounded pill tabs */}
      <div className="bg-white px-3 pt-2.5 pb-3.5 shadow-[0_1px_0_rgba(15,23,42,0.06)]">
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setHomeTab('transactions')}
            className={`h-10 rounded-full text-[13px] font-semibold transition-all whitespace-nowrap border ${
              homeTab === 'transactions'
                ? 'bg-[#FCE7EC] border-[#E11D48] text-[#E11D48] font-bold'
                : 'bg-white border-slate-300 text-slate-500'
            }`}
          >
            Transaction Details
          </button>
          <button
            type="button"
            onClick={() => setHomeTab('parties')}
            className={`h-10 rounded-full text-[13px] font-semibold transition-all whitespace-nowrap border ${
              homeTab === 'parties'
                ? 'bg-[#FCE7EC] border-[#E11D48] text-[#E11D48] font-bold'
                : 'bg-white border-slate-300 text-slate-500'
            }`}
          >
            Party Details
          </button>
        </div>
      </div>

      <div className="px-3 pt-3 space-y-3">
        {toastNote && (
          <div className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold shadow-sm">
            {toastNote}
          </div>
        )}

        <PWAInstallButton variant="mobile_banner" />

        {/* Quick Links Card */}
        <section className="bg-white rounded-2xl shadow-xs p-3.5">
          <h2 className="text-[13px] font-bold text-slate-900 mb-3 px-0.5">Quick Links</h2>
          <div className="grid grid-cols-4 gap-2">
            {quickLinks.map((ql) => {
              const Icon = ql.icon;
              return (
                <button
                  key={ql.label}
                  type="button"
                  onClick={ql.onClick}
                  className="flex flex-col items-center justify-start gap-1.5 py-1 rounded-xl active:bg-slate-50"
                >
                  <span className="relative w-12 h-9 flex items-center justify-center">
                    <span className="absolute bottom-0 left-1 right-1 h-6 rounded-md bg-[#93C5FD]/55" />
                    <span className="relative w-9 h-9 rounded-lg bg-white border border-slate-300 text-slate-800 inline-flex items-center justify-center shadow-[0_1px_1px_rgba(15,23,42,0.06)]">
                      <Icon className="w-[18px] h-[18px]" />
                    </span>
                  </span>
                  <span className="text-[11px] font-medium text-slate-700 leading-tight text-center truncate w-full">
                    {ql.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {homeTab === 'transactions' ? (
          <>
            {/* Search Bar + Filter Funnel + More */}
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0 bg-white rounded-xl shadow-xs flex items-center h-11 px-3 gap-2">
                <Search className="w-4 h-4 text-[#0070E0] shrink-0" />
                <input
                  type="text"
                  value={txnSearch}
                  onChange={(e) => setTxnSearch(e.target.value)}
                  placeholder="Search any transaction"
                  aria-label="Search transactions"
                  className="flex-1 min-w-0 text-[13px] text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
                />
                {txnSearch && (
                  <button
                    type="button"
                    onClick={() => setTxnSearch('')}
                    aria-label="Clear search"
                    className="p-1 text-slate-400"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                <span className="h-5 w-px bg-slate-200" />
                <button
                  type="button"
                  onClick={() => setTxnFilterOpen((v) => !v)}
                  aria-label="Filter transactions"
                  className="p-1 text-[#0070E0] shrink-0"
                >
                  <Filter className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setTxnFilterOpen((v) => !v)}
                aria-label="More filters"
                className="w-10 h-11 bg-white rounded-xl shadow-xs inline-flex items-center justify-center text-slate-600 shrink-0"
              >
                <MoreVertical className="w-4 h-4" />
              </button>
            </div>

            {txnFilterOpen && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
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
                  ] as Array<{ id: MobileTxnFilter; label: string }>
                ).map((chip) => {
                  const active = txnFilter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => {
                        setTxnFilter(chip.id);
                        setShowAllTxns(false);
                      }}
                      className={`h-8 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border ${
                        active
                          ? 'bg-[#0070E0] border-[#0070E0] text-white'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Vyapar Transaction Cards */}
            <div className="space-y-2.5">
              {visibleTxns.map((tx) => {
                const linkedInv = tx.invoiceId ? invoiceById.get(tx.invoiceId) : undefined;
                const balAmt = parseBalanceFromNote(tx.balanceNote);
                const isUnpaid = balAmt > 0.01 && !tx.isReturn;
                const badgeText =
                  tx.kind === 'payment'
                    ? `${tx.typeLabel === 'Payment In' ? 'PAYIN' : 'PAYOUT'} : USED`
                    : `${tx.typeLabel.toUpperCase()} : ${isUnpaid ? 'UNPAID' : 'PAID'}`;

                return (
                  <article
                    key={tx.id}
                    className="bg-white rounded-2xl shadow-xs p-3.5 space-y-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (linkedInv) setPreviewInvoice(linkedInv);
                        else onNavigate(tx.target);
                      }}
                      className="w-full text-left flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="text-[14px] font-bold text-slate-900 uppercase truncate leading-tight">
                          {tx.partyOrTitle}
                        </p>
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold tracking-wide uppercase ${
                            isUnpaid
                              ? 'bg-[#FEE2E2] text-[#DC2626]'
                              : 'bg-[#D1FAE5] text-[#059669]'
                          }`}
                        >
                          {badgeText}
                        </span>
                      </div>

                      <div className="text-right shrink-0 space-y-0.5">
                        <p className="text-[11px] font-mono-num text-slate-500">
                          {tx.refNo && tx.refNo !== '—' ? `#${tx.refNo}` : ''}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatShortVyaparDate(tx.date)}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-end justify-between gap-2 pt-0.5">
                      <div className="flex items-end gap-6">
                        <div>
                          <p className="text-[11px] text-slate-400">Total</p>
                          <p className="text-[13.5px] font-bold font-mono-num text-slate-900">
                            {formatRs(tx.amount)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-400">Balance</p>
                          <p className="text-[13.5px] font-bold font-mono-num text-slate-900">
                            {formatRs(balAmt)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            linkedInv ? setPreviewInvoice(linkedInv) : onNavigate(tx.target)
                          }
                          aria-label="Print"
                          className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-500 active:bg-slate-100"
                        >
                          <Printer className="w-[17px] h-[17px]" />
                        </button>
                        <button
                          type="button"
                          disabled={linkedInv ? sharingId === linkedInv.id : false}
                          onClick={() =>
                            linkedInv ? handleShareInvoice(linkedInv) : onNavigate(tx.target)
                          }
                          aria-label="Share"
                          className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-500 active:bg-slate-100 disabled:opacity-40"
                        >
                          {linkedInv && sharingId === linkedInv.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Forward className="w-[17px] h-[17px]" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            linkedInv && permissions.createBills !== false
                              ? setEditingInvoice(linkedInv)
                              : onNavigate(tx.target)
                          }
                          aria-label="More options"
                          className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-500 active:bg-slate-100"
                        >
                          <MoreVertical className="w-[17px] h-[17px]" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}

              {visibleTxns.length === 0 && (
                <div className="bg-white rounded-2xl shadow-xs px-4 py-10 text-center space-y-1.5">
                  <p className="text-sm font-semibold text-slate-800">No matching transactions</p>
                  <p className="text-xs text-slate-500">
                    Tap + Add New Sale below to create a bill.
                  </p>
                </div>
              )}

              {filteredTxns.length > 20 && (
                <button
                  type="button"
                  onClick={() => setShowAllTxns((v) => !v)}
                  className="w-full h-11 bg-white rounded-2xl shadow-xs text-xs font-bold text-[#0070E0]"
                >
                  {showAllTxns
                    ? 'Show Fewer'
                    : `Show More (${Math.min(50, filteredTxns.length) - 20} more)`}
                </button>
              )}
            </div>
          </>
        ) : (
          /* Party Details Tab (exact match to frames 00:14 & 00:17) */
          <div className="space-y-3">
            {/* Search Party Bar + Filter Funnel + More */}
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0 bg-white rounded-xl shadow-xs flex items-center h-11 px-3 gap-2">
                <Search className="w-4 h-4 text-[#0070E0] shrink-0" />
                <input
                  type="text"
                  value={partySearch}
                  onChange={(e) => setPartySearch(e.target.value)}
                  placeholder="Search any party"
                  aria-label="Search parties"
                  className="flex-1 min-w-0 text-[13px] text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
                />
                {partySearch && (
                  <button
                    type="button"
                    onClick={() => setPartySearch('')}
                    aria-label="Clear search"
                    className="p-1 text-slate-400"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                <span className="h-5 w-px bg-slate-200" />
                <button
                  type="button"
                  onClick={() => setPartyFilterOpen((v) => !v)}
                  aria-label="Filter parties"
                  className="p-1 text-[#0070E0] shrink-0"
                >
                  <Filter className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setPartyFilterOpen((v) => !v)}
                aria-label="More party filters"
                className="w-10 h-11 bg-white rounded-xl shadow-xs inline-flex items-center justify-center text-slate-600 shrink-0"
              >
                <MoreVertical className="w-4 h-4" />
              </button>
            </div>

            {partyFilterOpen && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'customer', label: 'Customers' },
                    { id: 'supplier', label: 'Suppliers' },
                    { id: 'collect', label: "You'll Get" },
                    { id: 'pay', label: "You'll Give" },
                  ] as const
                ).map((f) => {
                  const active = partyFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setPartyFilter(f.id)}
                      className={`h-8 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border ${
                        active
                          ? 'bg-[#0070E0] border-[#0070E0] text-white'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Clean White Party Rows List */}
            <div className="bg-white rounded-2xl shadow-xs divide-y divide-slate-100 overflow-hidden">
              {filteredParties.map((p) => {
                const bal = p.currentBalance || 0;
                const isGet = bal > 0.01;
                const isGive = bal < -0.01;
                const lastTxn = recentTransactions.find(
                  (t) =>
                    t.partyOrTitle.trim().toLowerCase() === p.name.trim().toLowerCase(),
                );
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPartyDetail(p)}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-bold text-slate-900 uppercase truncate leading-snug">
                        {p.name}
                      </p>
                      <p className="text-[11.5px] text-slate-500 mt-0.5">
                        {lastTxn
                          ? formatShortVyaparDate(lastTxn.date)
                          : p.phone || (p.kind === 'supplier' ? 'Supplier' : 'Customer')}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={`text-[13.5px] font-bold font-mono-num leading-snug ${
                          isGet
                            ? 'text-[#059669]'
                            : isGive
                              ? 'text-[#E11D48]'
                              : 'text-slate-800'
                        }`}
                      >
                        {isGet || isGive ? formatRs(bal, 0) : 'Rs 0'}
                      </p>
                      {(isGet || isGive) && (
                        <p className="text-[11px] font-medium text-slate-600 mt-0.5">
                          {isGet ? "You'll Get" : "You'll Give"}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}

              {filteredParties.length === 0 && (
                <div className="px-4 py-10 text-center text-xs text-slate-500">
                  No parties match your search.
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Centered Floating Bright Red Pill CTA (switches by active tab!) */}
      {homeTab === 'transactions' ? (
        permissions.createBills !== false && (
          <button
            type="button"
            onClick={() => onNavigate('pos')}
            className="lg:hidden fixed left-1/2 -translate-x-1/2 bottom-[calc(70px+env(safe-area-inset-bottom))] z-30 h-11 px-5 rounded-full bg-[#E11D48] text-white shadow-lg shadow-rose-900/25 inline-flex items-center gap-1.5 text-[13px] font-bold active:scale-[0.97] transition-transform whitespace-nowrap"
          >
            <Plus className="w-4 h-4 stroke-[2.75]" />
            <span>Add New Sale</span>
          </button>
        )
      ) : (
        <button
          type="button"
          onClick={() => setAddPartyOpen(true)}
          className="lg:hidden fixed left-1/2 -translate-x-1/2 bottom-[calc(70px+env(safe-area-inset-bottom))] z-30 h-11 px-5 rounded-full bg-[#E11D48] text-white shadow-lg shadow-rose-900/25 inline-flex items-center gap-2 text-[13px] font-bold active:scale-[0.97] transition-transform whitespace-nowrap"
        >
          <UserPlus className="w-4 h-4 stroke-[2.25]" />
          <span>Add New Party</span>
        </button>
      )}

      {/* Quick Add Party Bottom Sheet */}
      {addPartyOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-slate-900/50"
            onClick={() => setAddPartyOpen(false)}
          />
          <form
            onSubmit={handleSaveQuickParty}
            className="relative bg-white rounded-t-3xl p-4 pb-[calc(18px+env(safe-area-inset-bottom))] space-y-3 shadow-2xl"
          >
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto" />
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Add New Party</h3>
              <button
                type="button"
                onClick={() => setAddPartyOpen(false)}
                className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(['customer', 'supplier'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setNewPartyKind(k)}
                  className={`h-9 rounded-xl text-xs font-bold capitalize border ${
                    newPartyKind === k
                      ? 'bg-[#0070E0] text-white border-[#0070E0]'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>
            <input
              type="text"
              required
              autoFocus
              value={newPartyName}
              onChange={(e) => setNewPartyName(e.target.value)}
              placeholder="Party Name *"
              className="w-full h-11 px-3 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0070E0]"
            />
            <input
              type="tel"
              inputMode="tel"
              value={newPartyPhone}
              onChange={(e) => setNewPartyPhone(e.target.value)}
              placeholder="Phone Number (Optional)"
              className="w-full h-11 px-3 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#0070E0]"
            />
            <input
              type="text"
              value={newPartyGstin}
              onChange={(e) => setNewPartyGstin(e.target.value)}
              placeholder="GSTIN (Optional)"
              className="w-full h-11 px-3 border border-slate-300 rounded-xl text-sm font-mono-num uppercase focus:outline-none focus:ring-2 focus:ring-[#0070E0]"
            />
            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-[#E11D48] text-white text-sm font-bold"
            >
              Save Party
            </button>
          </form>
        </div>
      )}

      <ThermalReceiptModal
        invoice={previewInvoice}
        shop={shop}
        partyPhone={
          previewInvoice
            ? parties.find((p) => p.id === previewInvoice.partyId)?.phone
            : undefined
        }
        onClose={() => setPreviewInvoice(null)}
      />

      <EditBillModal
        invoice={editingInvoice}
        onClose={() => setEditingInvoice(null)}
        onSaved={(updated) => {
          setEditingInvoice(null);
          setPreviewInvoice(updated);
        }}
      />
    </div>
  );
}
