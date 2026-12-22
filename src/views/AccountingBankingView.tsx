import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  Building2,
  CheckCircle2,
  CreditCard,
  Download,
  FileSpreadsheet,
  Landmark,
  Plus,
  Printer,
  Receipt,
  Scale,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { usePosStore } from '../contexts/PosStoreContext';
import { BankAccount, BankAccountType, ChequeStatus } from '../types/pos';
import { computeFinancialStatements } from '../utils/accountingEngine';
import { downloadCsvFile, formatINR, round2, todayISO } from '../utils/posMath';

type MainTab = 'banking' | 'cheques' | 'expenses' | 'statements';
type StatementTab = 'pnl' | 'balance_sheet' | 'cashflow' | 'daybook' | 'trial_balance';

const EXPENSE_CATEGORIES = [
  'Shop Rent',
  'Electricity & Utilities',
  'Staff Wages & Salary',
  'Freight & Transport',
  'Packaging & Supplies',
  'Repairs & Maintenance',
  'Bank & Loan Interest',
  'Misc Shop Expense',
] as const;

const OTHER_INCOME_CATEGORIES = [
  'Scrap / Carton Sale',
  'Display / Shelf Incentive',
  'Interest Received',
  'Cashback / Commission',
  'Rounding / Misc Income',
] as const;

const GST_DEFAULT_ELIGIBLE = new Set<string>([
  'Freight & Transport',
  'Packaging & Supplies',
  'Repairs & Maintenance',
]);

export function AccountingBankingView() {
  const {
    dbState,
    saveBankAccount,
    recordAccountTransfer,
    saveChequeRecord,
    updateChequeStatus,
    saveAccountingEntry,
    deleteAccountingEntry,
  } = usePosStore();

  const accounts = useMemo(() => dbState.bankAccounts || [], [dbState.bankAccounts]);
  const transfers = useMemo(() => dbState.accountTransfers || [], [dbState.accountTransfers]);
  const cheques = useMemo(() => dbState.cheques || [], [dbState.cheques]);
  const entries = useMemo(() => dbState.accountingEntries || [], [dbState.accountingEntries]);

  const cashAccount = accounts.find((a) => a.type === 'cash') || accounts[0];
  const defaultBank =
    accounts.find((a) => a.type === 'bank' && a.isDefault) ||
    accounts.find((a) => a.type === 'bank') ||
    accounts[0];

  const [mainTab, setMainTab] = useState<MainTab>('banking');
  const [statementTab, setStatementTab] = useState<StatementTab>('pnl');

  // Shared Date Range for P&L / Cashflow / Day Book / Expenses
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const bundle = useMemo(
    () => computeFinancialStatements(dbState, fromDate, toDate),
    [dbState, fromDate, toDate],
  );

  // Toast feedback
  const [notice, setNotice] = useState<string>('');
  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3000);
  };

  // --- Modals State ---
  // 1. Add / Edit Bank or Loan Account
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [editingAccId, setEditingAccId] = useState<string | undefined>(undefined);
  const [accType, setAccType] = useState<BankAccountType>('bank');
  const [accName, setAccName] = useState('');
  const [accBankName, setAccBankName] = useState('');
  const [accNumber, setAccNumber] = useState('');
  const [accIfsc, setAccIfsc] = useState('');
  const [accOpening, setAccOpening] = useState('0');
  const [accInterest, setAccInterest] = useState('9.5');
  const [accEmi, setAccEmi] = useState('0');
  const [accIsDefault, setAccIsDefault] = useState(false);

  const openAccountModal = (existing?: BankAccount) => {
    if (existing) {
      setEditingAccId(existing.id);
      setAccType(existing.type);
      setAccName(existing.name);
      setAccBankName(existing.bankName || '');
      setAccNumber(existing.accountNo || '');
      setAccIfsc(existing.ifsc || '');
      setAccOpening(String(existing.openingBalance));
      setAccInterest(String(existing.interestRate ?? 9.5));
      setAccEmi(String(existing.emiAmount ?? 0));
      setAccIsDefault(Boolean(existing.isDefault));
    } else {
      setEditingAccId(undefined);
      setAccType('bank');
      setAccName('');
      setAccBankName('');
      setAccNumber('');
      setAccIfsc('');
      setAccOpening('0');
      setAccInterest('9.5');
      setAccEmi('0');
      setAccIsDefault(false);
    }
    setShowAccountModal(true);
  };

  const handleSaveAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim()) return;
    saveBankAccount(
      {
        name: accName.trim(),
        type: accType,
        bankName: accBankName.trim() || undefined,
        accountNo: accNumber.trim() || undefined,
        ifsc: accIfsc.trim().toUpperCase() || undefined,
        openingBalance: round2(Number(accOpening) || 0),
        interestRate: accType === 'loan' ? round2(Number(accInterest) || 0) : undefined,
        emiAmount: accType === 'loan' ? round2(Number(accEmi) || 0) : undefined,
        isDefault: accType === 'bank' ? accIsDefault : undefined,
      },
      editingAccId,
    );
    setShowAccountModal(false);
    showNotice(editingAccId ? 'Account updated.' : 'New account added.');
  };

  // 2. Account Transfer / Deposit / Loan EMI Modal
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [trfFromId, setTrfFromId] = useState(cashAccount?.id || 'acc_cash');
  const [trfToId, setTrfToId] = useState(defaultBank?.id || 'acc_hdfc');
  const [trfAmount, setTrfAmount] = useState('');
  const [trfDate, setTrfDate] = useState(todayISO());
  const [trfRef, setTrfRef] = useState('');
  const [trfNote, setTrfNote] = useState('');

  const openTransferModal = (preset?: {
    fromId?: string;
    toId?: string;
    amount?: number;
    note?: string;
  }) => {
    setTrfFromId(preset?.fromId || cashAccount?.id || accounts[0]?.id || '');
    setTrfToId(preset?.toId || defaultBank?.id || accounts[1]?.id || '');
    setTrfAmount(preset?.amount ? String(preset.amount) : '');
    setTrfDate(todayISO());
    setTrfRef('');
    setTrfNote(preset?.note || '');
    setShowTransferModal(true);
  };

  const handleRecordTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = round2(Number(trfAmount) || 0);
    if (!trfFromId || !trfToId || trfFromId === trfToId || amt <= 0) return;
    const res = recordAccountTransfer({
      fromAccountId: trfFromId,
      toAccountId: trfToId,
      amount: amt,
      date: trfDate || todayISO(),
      reference: trfRef,
      note: trfNote,
    });
    if (res) {
      setShowTransferModal(false);
      showNotice(`Recorded transfer of ${formatINR(amt)}.`);
    }
  };

  // 3. Cheques Tab State & Modal
  const [chequeFilter, setChequeFilter] = useState<'all' | ChequeStatus>('all');
  const [chequeSearch, setChequeSearch] = useState('');
  const [chequeDepositMap, setChequeDepositMap] = useState<Record<string, string>>({});
  const [showChequeModal, setShowChequeModal] = useState(false);
  const [chqDir, setChqDir] = useState<'inward' | 'outward'>('inward');
  const [chqNo, setChqNo] = useState('');
  const [chqBank, setChqBank] = useState('');
  const [chqPartyId, setChqPartyId] = useState('');
  const [chqPartyName, setChqPartyName] = useState('');
  const [chqAmount, setChqAmount] = useState('');
  const [chqIssueDate, setChqIssueDate] = useState(todayISO());
  const [chqDepositAccId, setChqDepositAccId] = useState(defaultBank?.id || 'acc_hdfc');
  const [chqNote, setChqNote] = useState('');

  const filteredCheques = useMemo(() => {
    const q = chequeSearch.trim().toLowerCase();
    return cheques.filter((c) => {
      if (chequeFilter !== 'all' && c.status !== chequeFilter) return false;
      if (q) {
        return (
          c.chequeNo.toLowerCase().includes(q) ||
          c.partyName.toLowerCase().includes(q) ||
          c.bankName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [cheques, chequeFilter, chequeSearch]);

  const handleSaveCheque = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = round2(Number(chqAmount) || 0);
    const party = dbState.parties.find((p) => p.id === chqPartyId);
    const finalPartyName = party?.name || chqPartyName.trim();
    if (!chqNo.trim() || !finalPartyName || amt <= 0) return;

    saveChequeRecord({
      direction: chqDir,
      chequeNo: chqNo.trim(),
      bankName: chqBank.trim() || 'Bank',
      partyId: party?.id,
      partyName: finalPartyName,
      amount: amt,
      issueDate: chqIssueDate || todayISO(),
      depositAccountId: chqDepositAccId || defaultBank?.id || 'acc_hdfc',
      status: 'pending',
      note: chqNote.trim() || `${chqDir === 'inward' ? 'Received' : 'Issued'} cheque`,
    });
    setShowChequeModal(false);
    setChqNo('');
    setChqBank('');
    setChqPartyId('');
    setChqPartyName('');
    setChqAmount('');
    setChqNote('');
    showNotice(`Cheque #${chqNo.trim()} added to register.`);
  };

  // 4. Expenses & Other Income Tab State & Modal
  const [entryFilter, setEntryFilter] = useState<'all' | 'expense' | 'other_income'>('all');
  const [entrySearch, setEntrySearch] = useState('');
  const [showEntryModal, setShowEntryModal] = useState(false);
  const [entType, setEntType] = useState<'expense' | 'other_income'>('expense');
  const [entCategory, setEntCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [entTitle, setEntTitle] = useState('');
  const [entDate, setEntDate] = useState(todayISO());
  const [entAmount, setEntAmount] = useState('');
  const [entIsGst, setEntIsGst] = useState(false);
  const [entGstRate, setEntGstRate] = useState('18');
  const [entVendor, setEntVendor] = useState('');
  const [entBillRef, setEntBillRef] = useState('');
  const [entMode, setEntMode] = useState<'cash' | 'upi' | 'bank' | 'cheque'>('cash');
  const [entAccountId, setEntAccountId] = useState(cashAccount?.id || 'acc_cash');

  const openEntryModal = (type: 'expense' | 'other_income') => {
    setEntType(type);
    const defaultCat =
      type === 'expense' ? EXPENSE_CATEGORIES[0] : OTHER_INCOME_CATEGORIES[0];
    setEntCategory(defaultCat);
    setEntTitle('');
    setEntDate(todayISO());
    setEntAmount('');
    setEntIsGst(type === 'expense' && GST_DEFAULT_ELIGIBLE.has(defaultCat));
    setEntGstRate('18');
    setEntVendor('');
    setEntBillRef('');
    setEntMode(type === 'expense' ? 'cash' : 'bank');
    setEntAccountId(
      type === 'expense'
        ? cashAccount?.id || 'acc_cash'
        : defaultBank?.id || 'acc_hdfc',
    );
    setShowEntryModal(true);
  };

  const handleEntryCategoryChange = (cat: string) => {
    setEntCategory(cat);
    if (entType === 'expense') {
      setEntIsGst(GST_DEFAULT_ELIGIBLE.has(cat));
    }
  };

  const handleEntryModeChange = (mode: 'cash' | 'upi' | 'bank' | 'cheque') => {
    setEntMode(mode);
    if (mode === 'cash' && cashAccount) {
      setEntAccountId(cashAccount.id);
    } else if (mode !== 'cash' && defaultBank) {
      setEntAccountId(defaultBank.id);
    }
  };

  const computedEntryBreakdown = useMemo(() => {
    const total = Math.max(0, Number(entAmount) || 0);
    const rate = entIsGst ? Math.max(0, Number(entGstRate) || 0) : 0;
    if (!entIsGst || rate <= 0) {
      return { total: round2(total), taxable: round2(total), gst: 0 };
    }
    const taxable = round2(total / (1 + rate / 100));
    const gst = round2(total - taxable);
    return { total: round2(total), taxable, gst };
  }, [entAmount, entGstRate, entIsGst]);

  const handleSaveEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!entTitle.trim() || computedEntryBreakdown.total <= 0) return;
    saveAccountingEntry({
      entryType: entType,
      category: entCategory,
      title: entTitle.trim(),
      date: entDate || todayISO(),
      amount: computedEntryBreakdown.total,
      isGstEligible: entIsGst,
      gstRate: entIsGst ? Number(entGstRate) || 0 : 0,
      taxableAmount: computedEntryBreakdown.taxable,
      gstAmount: computedEntryBreakdown.gst,
      vendorOrSource: entVendor.trim() || undefined,
      billRef: entBillRef.trim() || undefined,
      paymentMode: entMode,
      accountId: entAccountId,
    });
    setShowEntryModal(false);
    showNotice(
      entType === 'expense' ? 'Expense entry logged.' : 'Other income logged.',
    );
  };

  const filteredEntries = useMemo(() => {
    const q = entrySearch.trim().toLowerCase();
    return entries.filter((ent) => {
      if (fromDate && ent.date < fromDate) return false;
      if (toDate && ent.date > toDate) return false;
      if (entryFilter !== 'all' && ent.entryType !== entryFilter) return false;
      if (q) {
        return (
          ent.title.toLowerCase().includes(q) ||
          ent.category.toLowerCase().includes(q) ||
          (ent.vendorOrSource || '').toLowerCase().includes(q) ||
          (ent.billRef || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [entries, entryFilter, entrySearch, fromDate, toDate]);

  // Day Book filters
  const [dayBookType, setDayBookType] = useState<string>('all');
  const [dayBookSearch, setDayBookSearch] = useState('');
  const filteredDayBook = useMemo(() => {
    const q = dayBookSearch.trim().toLowerCase();
    return bundle.dayBook.filter((r) => {
      if (dayBookType !== 'all' && r.voucherType !== dayBookType) return false;
      if (q) {
        return (
          r.refNo.toLowerCase().includes(q) ||
          r.particulars.toLowerCase().includes(q) ||
          r.modeOrAccount.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [bundle.dayBook, dayBookSearch, dayBookType]);

  // Preset range helper
  const applyDatePreset = (preset: 'all' | 'month' | '30d' | 'today') => {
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

  // CSV Export for active financial statement
  const handleExportStatementCsv = () => {
    const suffix = fromDate || toDate ? `${fromDate || 'start'}_to_${toDate || 'today'}` : 'all_time';
    if (statementTab === 'pnl') {
      const rows: Array<Array<string | number>> = [
        ['Gross Sales (Taxable)', bundle.pnl.grossSales],
        ['Less: Sales Returns / Credit Notes', -bundle.pnl.salesReturns],
        ['Net Sales Revenue', bundle.pnl.netSalesTaxable],
        ['Less: Cost of Goods Sold (COGS)', -bundle.pnl.cogs],
        ['Gross Profit', bundle.pnl.grossProfit],
        ['Gross Margin %', `${bundle.pnl.grossMarginPct}%`],
        ...bundle.pnl.otherIncomeByCategory.map((c) => [`Other Income: ${c.category}`, c.amount]),
        ...bundle.pnl.expensesByCategory.map((c) => [`Expense: ${c.category}`, -c.amount]),
        ['Net Profit / (Loss)', bundle.pnl.netProfit],
      ];
      downloadCsvFile(`profit_loss_${suffix}.csv`, ['Particulars', 'Amount (INR)'], rows);
    } else if (statementTab === 'balance_sheet') {
      const { assets, liabilitiesAndEquity } = bundle.balanceSheet;
      const rows: Array<Array<string | number>> = [
        ['ASSET', 'Cash in Hand', assets.cashInHand],
        ['ASSET', 'Bank Balances', assets.bankBalances],
        ['ASSET', 'Pending Cheques in Hand', assets.pendingChequesInHand],
        ['ASSET', 'Sundry Debtors (Customer Receivables)', assets.sundryDebtors],
        ['ASSET', 'Closing Inventory Stock', assets.closingStockValue],
        ['ASSET', 'Input GST Credit', assets.inputGstCredit],
        ['TOTAL', 'Total Assets', assets.totalAssets],
        ['LIABILITY', 'Sundry Creditors (Supplier Payables)', liabilitiesAndEquity.sundryCreditors],
        ['LIABILITY', 'Loan Accounts', liabilitiesAndEquity.loanAccounts],
        ['LIABILITY', 'Pending Cheques Issued', liabilitiesAndEquity.pendingChequesIssued],
        ['LIABILITY', 'Output GST Payable', liabilitiesAndEquity.outputGstPayable],
        ['EQUITY', 'Opening Capital & Reserves', liabilitiesAndEquity.openingCapital],
        ['EQUITY', 'Retained Profit', liabilitiesAndEquity.retainedProfit],
        ['TOTAL', 'Total Liabilities & Equity', liabilitiesAndEquity.totalLiabilitiesAndEquity],
      ];
      downloadCsvFile(`balance_sheet_${suffix}.csv`, ['Side', 'Particulars', 'Amount (INR)'], rows);
    } else if (statementTab === 'cashflow') {
      const cf = bundle.cashflow;
      const rows: Array<Array<string | number>> = [
        ['Operating: Cash Sales & Customer Collections', cf.cashSalesAndCollections],
        ['Operating: Other Non-Sales Income Received', cf.otherIncomeCashIn],
        ['Operating: Supplier Purchases & Payables Paid', -cf.purchaseCashOut],
        ['Operating: Operating Expenses Paid', -cf.expensesCashOut],
        ['Net Operating Cashflow', cf.operatingCashflow],
        ['Financing: Loan Drawdowns / (Repayments)', cf.loanRepaymentsAndDraws],
        ['Net Change in Cash & Bank', cf.netCashflow],
        ['Opening Cash & Bank', cf.openingCashAndBank],
        ['Closing Cash & Bank', cf.closingCashAndBank],
      ];
      downloadCsvFile(`cashflow_${suffix}.csv`, ['Activity', 'Amount (INR)'], rows);
    } else if (statementTab === 'daybook') {
      downloadCsvFile(
        `daybook_${suffix}.csv`,
        ['Date', 'Voucher Type', 'Ref #', 'Particulars', 'Mode / Account', 'Inflow', 'Outflow'],
        filteredDayBook.map((r) => [
          r.date,
          r.voucherType,
          r.refNo,
          r.particulars,
          r.modeOrAccount,
          r.inflow,
          r.outflow,
        ]),
      );
    } else {
      downloadCsvFile(
        `trial_balance_${suffix}.csv`,
        ['Ledger Account', 'Group', 'Debit', 'Credit'],
        [
          ...bundle.trialBalance.rows.map((r) => [r.ledgerName, r.group, r.debit, r.credit]),
          ['TOTAL', '', bundle.trialBalance.totalDebit, bundle.trialBalance.totalCredit],
        ],
      );
    }
  };

  const bankAccountsList = accounts.filter((a) => a.type === 'bank' || a.type === 'cash');

  return (
    <div className="space-y-4">
      {/* Feedback Toast */}
      {notice && (
        <div className="no-print bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice('')} className="text-emerald-700 hover:text-emerald-900">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top KPI Strip */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Cash in Hand</span>
            <Wallet className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-lg font-bold font-mono-num text-[#0B2545] mt-1">
            {formatINR(bundle.totalCashInHand)}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Counter Cash Drawer</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Bank Balance</span>
            <Landmark className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-lg font-bold font-mono-num text-[#0B2545] mt-1">
            {formatINR(bundle.totalBankBalance)}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Across {accounts.filter((a) => a.type === 'bank').length} bank accounts
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Pending Cheques</span>
            <CreditCard className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-lg font-bold font-mono-num text-amber-700 mt-1">
            {formatINR(bundle.pendingInwardCheques)}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {cheques.filter((c) => c.status === 'pending').length} pending
            {bundle.pendingOutwardCheques > 0
              ? ` • Issued ${formatINR(bundle.pendingOutwardCheques, 0)}`
              : ''}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Loan Liability</span>
            <Building2 className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-lg font-bold font-mono-num text-rose-700 mt-1">
            {formatINR(bundle.totalLoanLiability)}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {accounts.filter((a) => a.type === 'loan').length} active loan A/c
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Net Profit {fromDate || toDate ? '(Range)' : '(All)'}</span>
            {bundle.pnl.netProfit >= 0 ? (
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            ) : (
              <TrendingDown className="w-4 h-4 text-rose-600" />
            )}
          </div>
          <p
            className={`text-lg font-bold font-mono-num mt-1 ${
              bundle.pnl.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatINR(bundle.pnl.netProfit)}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Gross Margin {bundle.pnl.grossMarginPct}%
          </p>
        </div>
      </div>

      {/* Sub-Tabs & Date Range Filter Bar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'banking', label: 'Cash, Banks & Loans', icon: Landmark },
              {
                id: 'cheques',
                label: 'Cheque Clearance',
                icon: CreditCard,
                badge: cheques.filter((c) => c.status === 'pending').length,
              },
              { id: 'expenses', label: 'Expenses & Other Income', icon: Receipt },
              { id: 'statements', label: 'Financial Statements', icon: FileSpreadsheet },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = mainTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMainTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0B2545] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {'badge' in tab && tab.badge > 0 && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] rounded font-mono-num ${
                      active ? 'bg-[#EA580C] text-white' : 'bg-amber-200 text-amber-900'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Date Filter Controls */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'month', label: 'This Month' },
                { id: '30d', label: '30 Days' },
                { id: 'today', label: 'Today' },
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
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label="From date"
            className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs font-mono-num"
          />
          <span className="text-slate-400">to</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            aria-label="To date"
            className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs font-mono-num"
          />
        </div>
      </div>

      {/* ==================== TAB 1: CASH, BANKS & LOANS ==================== */}
      {mainTab === 'banking' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#0B2545]">
                Cash, Bank Accounts & Loan Ledgers
              </h2>
              <p className="text-xs text-slate-500">
                Live balances updated automatically from POS sales, Khata collections, purchases, cleared cheques & expenses.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openTransferModal()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0B2545] hover:bg-slate-800 rounded-lg whitespace-nowrap"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Transfer / Cash Deposit / EMI
              </button>
              <button
                type="button"
                onClick={() => openAccountModal()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#EA580C] hover:bg-orange-700 rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Bank / Loan A/c
              </button>
            </div>
          </div>

          {/* Account Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {bundle.accountBalances.map(({ account, inflow, outflow, currentBalance }) => {
              const isLoan = account.type === 'loan';
              const isCash = account.type === 'cash';
              return (
                <div
                  key={account.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                            isCash
                              ? 'bg-emerald-50 text-emerald-700'
                              : isLoan
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          {isCash ? (
                            <Banknote className="w-4 h-4" />
                          ) : isLoan ? (
                            <Building2 className="w-4 h-4" />
                          ) : (
                            <Landmark className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h3 className="text-sm font-bold text-slate-900 truncate">
                              {account.name}
                            </h3>
                            {account.isDefault && (
                              <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-blue-100 text-blue-800 rounded">
                                Default
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 truncate">
                            {account.type.toUpperCase()}
                            {account.bankName ? ` • ${account.bankName}` : ''}
                            {account.accountNo ? ` • ${account.accountNo}` : ''}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openAccountModal(account)}
                        className="text-xs font-semibold text-slate-500 hover:text-[#0B2545] px-2 py-1 rounded hover:bg-slate-100"
                      >
                        Edit
                      </button>
                    </div>

                    <div className="mt-3 pt-3 border-t border-slate-100 flex items-baseline justify-between">
                      <span className="text-xs text-slate-500">
                        {isLoan ? 'Outstanding Principal' : 'Current Balance'}
                      </span>
                      <span
                        className={`text-lg font-bold font-mono-num ${
                          isLoan
                            ? 'text-rose-700'
                            : currentBalance >= 0
                              ? 'text-[#0B2545]'
                              : 'text-rose-700'
                        }`}
                      >
                        {formatINR(currentBalance)}
                      </span>
                    </div>

                    <div className="mt-2 grid grid-cols-3 gap-2 text-[11px] bg-slate-50 rounded-lg p-2">
                      <div>
                        <span className="text-slate-400 block">Opening</span>
                        <span className="font-mono-num font-semibold text-slate-700">
                          {formatINR(account.openingBalance, 0)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">
                          {isLoan ? 'Drawn' : 'Inflow'}
                        </span>
                        <span className="font-mono-num font-semibold text-emerald-700">
                          +{formatINR(inflow, 0)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">
                          {isLoan ? 'Repaid' : 'Outflow'}
                        </span>
                        <span className="font-mono-num font-semibold text-rose-700">
                          -{formatINR(outflow, 0)}
                        </span>
                      </div>
                    </div>

                    {isLoan && (
                      <div className="mt-2 flex items-center justify-between text-[11px] text-rose-800 bg-rose-50 px-2.5 py-1.5 rounded-lg">
                        <span>Interest: {account.interestRate ?? 0}% p.a.</span>
                        <span className="font-mono-num font-semibold">
                          EMI: {formatINR(account.emiAmount ?? 0, 0)}/mo
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Quick Card Actions */}
                  <div className="flex items-center gap-2 pt-1">
                    {isCash && defaultBank && (
                      <button
                        type="button"
                        onClick={() =>
                          openTransferModal({
                            fromId: account.id,
                            toId: defaultBank.id,
                            note: 'Cash deposit to bank',
                          })
                        }
                        className="flex-1 px-2.5 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg whitespace-nowrap"
                      >
                        Deposit to Bank
                      </button>
                    )}
                    {account.type === 'bank' && cashAccount && (
                      <button
                        type="button"
                        onClick={() =>
                          openTransferModal({
                            fromId: account.id,
                            toId: cashAccount.id,
                            note: 'ATM / Bank cash withdrawal',
                          })
                        }
                        className="flex-1 px-2.5 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg whitespace-nowrap"
                      >
                        Withdraw Cash
                      </button>
                    )}
                    {isLoan && defaultBank && (
                      <button
                        type="button"
                        onClick={() =>
                          openTransferModal({
                            fromId: defaultBank.id,
                            toId: account.id,
                            amount: account.emiAmount || undefined,
                            note: `Loan EMI repayment - ${account.name}`,
                          })
                        }
                        className="flex-1 px-2.5 py-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg whitespace-nowrap"
                      >
                        Pay Loan EMI
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Contra Transfers & EMI History Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B2545]">
                Cash ↔ Bank Transfers & Loan Repayments ({transfers.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-semibold">Date</th>
                    <th className="text-left px-4 py-2.5 font-semibold">From Account</th>
                    <th className="text-left px-4 py-2.5 font-semibold">To Account</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Reference</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Note</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transfers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        No cash/bank transfers recorded yet.
                      </td>
                    </tr>
                  ) : (
                    transfers.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-mono-num text-slate-600">{t.date}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-800">{t.fromAccountName}</td>
                        <td className="px-4 py-2.5 font-medium text-[#0B2545]">{t.toAccountName}</td>
                        <td className="px-4 py-2.5 font-mono-num text-slate-500">
                          {t.reference || '—'}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">{t.note}</td>
                        <td className="px-4 py-2.5 text-right font-mono-num font-bold text-slate-900">
                          {formatINR(t.amount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: CHEQUE CLEARANCE ==================== */}
      {mainTab === 'cheques' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(['all', 'pending', 'cleared', 'bounced'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setChequeFilter(st)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize whitespace-nowrap ${
                    chequeFilter === st
                      ? 'bg-[#0B2545] text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {st} (
                  {st === 'all'
                    ? cheques.length
                    : cheques.filter((c) => c.status === st).length}
                  )
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={chequeSearch}
                  onChange={(e) => setChequeSearch(e.target.value)}
                  placeholder="Search cheque # or party..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg w-52"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowChequeModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#EA580C] hover:bg-orange-700 rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Cheque
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-semibold">Issue Date</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Type</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Cheque #</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Party & Bank</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Clearing Bank A/c</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Status</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Amount</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCheques.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                        No cheques matching filter. Cheques collected from POS or Khata appear here automatically.
                      </td>
                    </tr>
                  ) : (
                    filteredCheques.map((chq) => {
                      const selectedDepositId =
                        chequeDepositMap[chq.id] ||
                        chq.depositAccountId ||
                        defaultBank?.id ||
                        'acc_hdfc';
                      const bankOnlyAccounts = accounts.filter((a) => a.type === 'bank');
                      return (
                        <tr key={chq.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-mono-num text-slate-600">
                            {chq.issueDate}
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                                chq.direction === 'inward'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-orange-50 text-orange-700'
                              }`}
                            >
                              {chq.direction === 'inward' ? (
                                <ArrowDownLeft className="w-3 h-3" />
                              ) : (
                                <ArrowUpRight className="w-3 h-3" />
                              )}
                              {chq.direction === 'inward' ? 'Inward' : 'Outward'}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-mono-num font-bold text-slate-900">
                            #{chq.chequeNo}
                          </td>
                          <td className="px-4 py-2.5">
                            <p className="font-semibold text-slate-800">{chq.partyName}</p>
                            <p className="text-[11px] text-slate-500">
                              {chq.bankName} • {chq.note}
                            </p>
                          </td>
                          <td className="px-4 py-2.5">
                            {chq.status === 'pending' && bankOnlyAccounts.length > 0 ? (
                              <select
                                value={selectedDepositId}
                                onChange={(e) =>
                                  setChequeDepositMap((prev) => ({
                                    ...prev,
                                    [chq.id]: e.target.value,
                                  }))
                                }
                                className="px-2 py-1 border border-slate-200 rounded bg-white text-xs"
                              >
                                {bankOnlyAccounts.map((b) => (
                                  <option key={b.id} value={b.id}>
                                    {b.name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-slate-600">
                                {accounts.find((a) => a.id === chq.depositAccountId)?.name ||
                                  'Primary Bank'}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold capitalize ${
                                chq.status === 'cleared'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : chq.status === 'bounced'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {chq.status}
                              {chq.clearedDate ? ` (${chq.clearedDate})` : ''}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono-num font-bold text-slate-900">
                            {formatINR(chq.amount)}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            {chq.status === 'pending' ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateChequeStatus(chq.id, 'cleared', selectedDepositId);
                                    showNotice(
                                      `Cheque #${chq.chequeNo} cleared & bank balance updated.`,
                                    );
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded whitespace-nowrap"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  Clear
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateChequeStatus(chq.id, 'bounced');
                                    showNotice(
                                      `Cheque #${chq.chequeNo} marked bounced; party balance updated.`,
                                    );
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded whitespace-nowrap"
                                >
                                  <XCircle className="w-3 h-3" />
                                  Bounce
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">Processed</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: EXPENSES & OTHER INCOME ==================== */}
      {mainTab === 'expenses' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <p className="text-xs text-slate-500">Total Expenses (Taxable)</p>
              <p className="text-lg font-bold font-mono-num text-rose-700 mt-1">
                {formatINR(bundle.pnl.expensesTotal)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <p className="text-xs text-slate-500">GST-Eligible Expenses</p>
              <p className="text-lg font-bold font-mono-num text-[#0B2545] mt-1">
                {formatINR(bundle.pnl.gstExpensesTotal)}
              </p>
              <p className="text-[11px] text-emerald-700 font-mono-num">
                Input GST ITC:{' '}
                {formatINR(
                  bundle.pnl.expensesByCategory.reduce((s, c) => s + c.gstAmount, 0),
                )}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <p className="text-xs text-slate-500">Non-GST Expenses</p>
              <p className="text-lg font-bold font-mono-num text-slate-700 mt-1">
                {formatINR(bundle.pnl.nonGstExpensesTotal)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <p className="text-xs text-slate-500">Other Non-Sales Income</p>
              <p className="text-lg font-bold font-mono-num text-emerald-700 mt-1">
                {formatINR(bundle.pnl.otherIncomeTotal)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {(['all', 'expense', 'other_income'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setEntryFilter(f)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
                    entryFilter === f
                      ? 'bg-[#0B2545] text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {f === 'all'
                    ? 'All Entries'
                    : f === 'expense'
                      ? 'Shop Expenses'
                      : 'Other Income'}
                </button>
              ))}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={entrySearch}
                  onChange={(e) => setEntrySearch(e.target.value)}
                  placeholder="Search category, vendor, ref..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg w-52"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openEntryModal('other_income')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Log Other Income
              </button>
              <button
                type="button"
                onClick={() => openEntryModal('expense')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#EA580C] hover:bg-orange-700 rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Log Shop Expense
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-semibold">Date</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Type</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Category & Tax Head</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Title / Vendor</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Account / Mode</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Taxable</th>
                    <th className="text-right px-4 py-2.5 font-semibold">GST</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Total</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEntries.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                        No expense or non-sales income entries found for the selected filter.
                      </td>
                    </tr>
                  ) : (
                    filteredEntries.map((ent) => (
                      <tr key={ent.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-mono-num text-slate-600">{ent.date}</td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                              ent.entryType === 'expense'
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {ent.entryType === 'expense' ? 'Expense' : 'Other Income'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="font-semibold text-slate-800">{ent.category}</p>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                              ent.isGstEligible
                                ? 'bg-blue-50 text-blue-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {ent.isGstEligible ? `GST ${ent.gstRate}%` : 'Non-GST'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-slate-900">{ent.title}</p>
                          <p className="text-[11px] text-slate-500">
                            {ent.vendorOrSource || '—'}
                            {ent.billRef ? ` • Ref: ${ent.billRef}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="text-slate-800">{ent.accountName}</p>
                          <p className="text-[10px] text-slate-400 uppercase">{ent.paymentMode}</p>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num text-slate-700">
                          {formatINR(ent.taxableAmount)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num text-blue-700">
                          {ent.gstAmount > 0 ? formatINR(ent.gstAmount) : '—'}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-mono-num font-bold ${
                            ent.entryType === 'expense' ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {formatINR(ent.amount)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              deleteAccountingEntry(ent.id);
                              showNotice('Entry removed.');
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded"
                            aria-label="Delete entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: FINANCIAL STATEMENTS ==================== */}
      {mainTab === 'statements' && (
        <div className="space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'pnl', label: 'Profit & Loss' },
                  { id: 'balance_sheet', label: 'Balance Sheet' },
                  { id: 'cashflow', label: 'Cashflow Statement' },
                  { id: 'daybook', label: 'Day Book' },
                  { id: 'trial_balance', label: 'Trial Balance' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatementTab(st.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
                    statementTab === st.id
                      ? 'bg-[#EA580C] text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportStatementCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0B2545] hover:bg-slate-800 text-white rounded-lg whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                Print A4 Statement
              </button>
            </div>
          </div>

          {/* Printable A4 Container */}
          <div className="thermal-print-area width-a4 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            {/* Statement Header */}
            <div className="border-b border-slate-200 pb-3 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#0B2545]">{dbState.shop.name}</h2>
                <p className="text-xs text-slate-500">
                  {dbState.shop.address} • GSTIN: {dbState.shop.gstin || 'Unregistered'}
                </p>
              </div>
              <div className="text-right">
                <p className="text-sm font-bold text-[#0B2545] uppercase tracking-wide">
                  {statementTab === 'pnl' && 'Profit & Loss Statement'}
                  {statementTab === 'balance_sheet' && 'Balance Sheet'}
                  {statementTab === 'cashflow' && 'Cashflow Statement'}
                  {statementTab === 'daybook' && 'Day Book Register'}
                  {statementTab === 'trial_balance' && 'Trial Balance'}
                </p>
                <p className="text-xs text-slate-500 font-mono-num">
                  {fromDate || toDate
                    ? `Period: ${fromDate || 'Beginning'} to ${toDate || 'Today'}`
                    : `Auto-generated Live Ledger (Up to ${todayISO()})`}
                </p>
              </div>
            </div>

            {/* 1. PROFIT & LOSS */}
            {statementTab === 'pnl' && (
              <div className="space-y-4">
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="bg-slate-50 px-4 py-2 text-xs font-bold text-[#0B2545] border-b border-slate-200">
                    Trading Account (Sales & Direct Cost of Goods)
                  </div>
                  <div className="divide-y divide-slate-100 text-xs">
                    <div className="px-4 py-2.5 flex justify-between">
                      <span className="text-slate-700">Gross Sales (Taxable Value)</span>
                      <span className="font-mono-num font-semibold">
                        {formatINR(bundle.pnl.grossSales)}
                      </span>
                    </div>
                    <div className="px-4 py-2.5 flex justify-between">
                      <span className="text-slate-700">Less: Sales Returns / Credit Notes</span>
                      <span className="font-mono-num text-rose-700">
                        -{formatINR(bundle.pnl.salesReturns)}
                      </span>
                    </div>
                    <div className="px-4 py-2.5 flex justify-between bg-slate-50/70 font-semibold">
                      <span>Net Sales Revenue</span>
                      <span className="font-mono-num">{formatINR(bundle.pnl.netSalesTaxable)}</span>
                    </div>
                    <div className="px-4 py-2.5 flex justify-between">
                      <span className="text-slate-700">
                        Less: Cost of Goods Sold (COGS at Batch/Avg Cost)
                      </span>
                      <span className="font-mono-num text-rose-700">
                        -{formatINR(bundle.pnl.cogs)}
                      </span>
                    </div>
                    <div className="px-4 py-3 flex justify-between bg-blue-50/60 font-bold text-[#0B2545]">
                      <span>Gross Profit ({bundle.pnl.grossMarginPct}% Margin)</span>
                      <span className="font-mono-num">{formatINR(bundle.pnl.grossProfit)}</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Other Income */}
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <div className="bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-900 border-b border-slate-200 flex justify-between">
                      <span>Indirect / Non-Sales Income</span>
                      <span className="font-mono-num">
                        {formatINR(bundle.pnl.otherIncomeTotal)}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100 text-xs">
                      {bundle.pnl.otherIncomeByCategory.length === 0 ? (
                        <div className="px-4 py-4 text-slate-400">No non-sales income in period.</div>
                      ) : (
                        bundle.pnl.otherIncomeByCategory.map((c) => (
                          <div key={c.category} className="px-4 py-2 flex justify-between">
                            <span className="text-slate-700">{c.category}</span>
                            <span className="font-mono-num font-semibold text-emerald-700">
                              {formatINR(c.amount)}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Indirect Expenses */}
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <div className="bg-rose-50 px-4 py-2 text-xs font-bold text-rose-900 border-b border-slate-200 flex justify-between">
                      <span>Operating Expenses (Excl. Input GST ITC)</span>
                      <span className="font-mono-num">{formatINR(bundle.pnl.expensesTotal)}</span>
                    </div>
                    <div className="divide-y divide-slate-100 text-xs">
                      {bundle.pnl.expensesByCategory.length === 0 ? (
                        <div className="px-4 py-4 text-slate-400">No expenses logged in period.</div>
                      ) : (
                        bundle.pnl.expensesByCategory.map((c) => (
                          <div key={c.category} className="px-4 py-2 flex justify-between">
                            <span className="text-slate-700">
                              {c.category}
                              {c.gstAmount > 0 && (
                                <span className="ml-1.5 text-[10px] text-blue-600 font-mono-num">
                                  (GST ITC: {formatINR(c.gstAmount, 0)})
                                </span>
                              )}
                            </span>
                            <span className="font-mono-num font-semibold text-rose-700">
                              {formatINR(c.amount)}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {/* Net Profit Footer */}
                <div
                  className={`rounded-lg px-5 py-3.5 flex items-center justify-between border ${
                    bundle.pnl.netProfit >= 0
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                      : 'bg-rose-50 border-rose-200 text-rose-950'
                  }`}
                >
                  <div>
                    <p className="text-sm font-bold">Net Profit / (Loss)</p>
                    <p className="text-[11px] opacity-80">
                      Gross Profit + Other Income − Operating Expenses
                    </p>
                  </div>
                  <p className="text-xl font-bold font-mono-num">
                    {formatINR(bundle.pnl.netProfit)}
                  </p>
                </div>
              </div>
            )}

            {/* 2. BALANCE SHEET */}
            {statementTab === 'balance_sheet' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Liabilities & Equity */}
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <div className="bg-[#0B2545] text-white px-4 py-2 text-xs font-bold flex justify-between">
                      <span>Liabilities & Capital</span>
                      <span>Amount</span>
                    </div>
                    <div className="divide-y divide-slate-100 text-xs">
                      <div className="px-4 py-2.5 flex justify-between">
                        <span>Sundry Creditors (Supplier Payables)</span>
                        <span className="font-mono-num font-semibold">
                          {formatINR(bundle.balanceSheet.liabilitiesAndEquity.sundryCreditors)}
                        </span>
                      </div>
                      <div className="px-4 py-2.5 flex justify-between">
                        <span>Secured / Mudra Loan Accounts</span>
                        <span className="font-mono-num font-semibold">
                          {formatINR(bundle.balanceSheet.liabilitiesAndEquity.loanAccounts)}
                        </span>
                      </div>
                      <div className="px-4 py-2.5 flex justify-between">
                        <span>Pending Cheques Issued (Uncleared)</span>
                        <span className="font-mono-num font-semibold">
                          {formatINR(
                            bundle.balanceSheet.liabilitiesAndEquity.pendingChequesIssued,
                          )}
                        </span>
                      </div>
                      <div className="px-4 py-2.5 flex justify-between">
                        <span>Output GST Tax Payable (Net)</span>
                        <span className="font-mono-num font-semibold">
                          {formatINR(bundle.balanceSheet.liabilitiesAndEquity.outputGstPayable)}
                        </span>
                      </div>
                      <div className="px-4 py-2.5 flex justify-between">
                        <span>Proprietor&apos;s Opening Capital & Reserves</span>
                        <span className="font-mono-num font-semibold">
                          {formatINR(bundle.balanceSheet.liabilitiesAndEquity.openingCapital)}
                        </span>
                      </div>
                      <div className="px-4 py-2.5 flex justify-between">
                        <span>Retained Earnings / Net Profit</span>
                        <span className="font-mono-num font-semibold text-emerald-700">
                          {formatINR(bundle.balanceSheet.liabilitiesAndEquity.retainedProfit)}
                        </span>
                      </div>
                      <div className="px-4 py-3 flex justify-between bg-slate-100 font-bold text-[#0B2545]">
                        <span>Total Liabilities & Equity</span>
                        <span className="font-mono-num">
                          {formatINR(
                            bundle.balanceSheet.liabilitiesAndEquity.totalLiabilitiesAndEquity,
                          )}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Assets */}
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <div className="bg-[#0B2545] text-white px-4 py-2 text-xs font-bold flex justify-between">
                      <span>Assets</span>
                      <span>Amount</span>
                    </div>
                    <div className="divide-y divide-slate-100 text-xs">
                      <div className="px-4 py-2.5 flex justify-between">
                        <span>Cash in Hand</span>
                        <span className="font-mono-num font-semibold">
                          {formatINR(bundle.balanceSheet.assets.cashInHand)}
                        </span>
                      </div>
                      <div className="px-4 py-2.5 flex justify-between">
                        <span>Bank Balances</span>
                        <span className="font-mono-num font-semibold">
                          {formatINR(bundle.balanceSheet.assets.bankBalances)}
                        </span>
                      </div>
                      <div className="px-4 py-2.5 flex justify-between">
                        <span>Cheques in Hand (Pending Clearance)</span>
                        <span className="font-mono-num font-semibold">
                          {formatINR(bundle.balanceSheet.assets.pendingChequesInHand)}
                        </span>
                      </div>
                      <div className="px-4 py-2.5 flex justify-between">
                        <span>Sundry Debtors (Customer Udhar Receivables)</span>
                        <span className="font-mono-num font-semibold">
                          {formatINR(bundle.balanceSheet.assets.sundryDebtors)}
                        </span>
                      </div>
                      <div className="px-4 py-2.5 flex justify-between">
                        <span>Closing Inventory Stock (at Cost)</span>
                        <span className="font-mono-num font-semibold">
                          {formatINR(bundle.balanceSheet.assets.closingStockValue)}
                        </span>
                      </div>
                      <div className="px-4 py-2.5 flex justify-between">
                        <span>Input GST Credit Receivable</span>
                        <span className="font-mono-num font-semibold">
                          {formatINR(bundle.balanceSheet.assets.inputGstCredit)}
                        </span>
                      </div>
                      <div className="px-4 py-3 flex justify-between bg-slate-100 font-bold text-[#0B2545]">
                        <span>Total Assets</span>
                        <span className="font-mono-num">
                          {formatINR(bundle.balanceSheet.assets.totalAssets)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 text-xs font-semibold text-emerald-700">
                  <Scale className="w-4 h-4" />
                  <span>
                    Balance Sheet Tallied: Assets = Liabilities + Equity (
                    {formatINR(bundle.balanceSheet.assets.totalAssets)})
                  </span>
                </div>
              </div>
            )}

            {/* 3. CASHFLOW STATEMENT */}
            {statementTab === 'cashflow' && (
              <div className="space-y-4">
                <div className="border border-slate-200 rounded-lg overflow-hidden text-xs divide-y divide-slate-100">
                  <div className="bg-slate-50 px-4 py-2 font-bold text-[#0B2545]">
                    A. Cashflow from Operating Activities
                  </div>
                  <div className="px-4 py-2.5 flex justify-between">
                    <span>Cash, UPI, Bank & Cleared Cheque Collections from Sales / Khata</span>
                    <span className="font-mono-num font-semibold text-emerald-700">
                      +{formatINR(bundle.cashflow.cashSalesAndCollections)}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between">
                    <span>Other Non-Sales Income Received</span>
                    <span className="font-mono-num font-semibold text-emerald-700">
                      +{formatINR(bundle.cashflow.otherIncomeCashIn)}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between">
                    <span>Less: Cash/Bank Paid for Purchases & Suppliers</span>
                    <span className="font-mono-num font-semibold text-rose-700">
                      -{formatINR(bundle.cashflow.purchaseCashOut)}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between">
                    <span>Less: Shop Operating Expenses Paid</span>
                    <span className="font-mono-num font-semibold text-rose-700">
                      -{formatINR(bundle.cashflow.expensesCashOut)}
                    </span>
                  </div>
                  <div className="px-4 py-3 flex justify-between bg-blue-50/60 font-bold text-[#0B2545]">
                    <span>Net Cashflow from Operating Activities</span>
                    <span className="font-mono-num">
                      {formatINR(bundle.cashflow.operatingCashflow)}
                    </span>
                  </div>

                  <div className="bg-slate-50 px-4 py-2 font-bold text-[#0B2545]">
                    B. Cashflow from Financing Activities
                  </div>
                  <div className="px-4 py-2.5 flex justify-between">
                    <span>Loan Drawdowns / (Loan EMI Repayments)</span>
                    <span className="font-mono-num font-semibold">
                      {formatINR(bundle.cashflow.loanRepaymentsAndDraws)}
                    </span>
                  </div>
                  <div className="px-4 py-3 flex justify-between bg-slate-50 font-bold">
                    <span>Net Cashflow in Selected Period (A + B)</span>
                    <span
                      className={`font-mono-num ${
                        bundle.cashflow.netCashflow >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatINR(bundle.cashflow.netCashflow)}
                    </span>
                  </div>

                  <div className="bg-slate-50 px-4 py-2 font-bold text-[#0B2545]">
                    C. Cash & Bank Position Reconciliation
                  </div>
                  <div className="px-4 py-2.5 flex justify-between">
                    <span>Opening Cash & Bank Balances</span>
                    <span className="font-mono-num">
                      {formatINR(bundle.cashflow.openingCashAndBank)}
                    </span>
                  </div>
                  <div className="px-4 py-3 flex justify-between bg-emerald-50 font-bold text-emerald-950">
                    <span>Closing Cash in Hand + Bank Balances</span>
                    <span className="font-mono-num text-sm">
                      {formatINR(bundle.cashflow.closingCashAndBank)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* 4. DAY BOOK */}
            {statementTab === 'daybook' && (
              <div className="space-y-3">
                <div className="no-print flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      'all',
                      'Sales',
                      'Credit Note',
                      'Purchase',
                      'Debit Note',
                      'Khata In',
                      'Khata Out',
                      'Expense',
                      'Other Income',
                      'Transfer',
                    ].map((vt) => (
                      <button
                        key={vt}
                        type="button"
                        onClick={() => setDayBookType(vt)}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap ${
                          dayBookType === vt
                            ? 'bg-[#0B2545] text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {vt === 'all' ? 'All Vouchers' : vt}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={dayBookSearch}
                    onChange={(e) => setDayBookSearch(e.target.value)}
                    placeholder="Filter ref or particulars..."
                    className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg w-52"
                  />
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="text-left px-3 py-2 font-semibold">Date</th>
                        <th className="text-left px-3 py-2 font-semibold">Voucher</th>
                        <th className="text-left px-3 py-2 font-semibold">Ref #</th>
                        <th className="text-left px-3 py-2 font-semibold">Particulars</th>
                        <th className="text-left px-3 py-2 font-semibold">Mode / Account</th>
                        <th className="text-right px-3 py-2 font-semibold">Inflow (Dr)</th>
                        <th className="text-right px-3 py-2 font-semibold">Outflow (Cr)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredDayBook.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-6 text-center text-slate-400">
                            No transactions in this period.
                          </td>
                        </tr>
                      ) : (
                        filteredDayBook.map((row) => (
                          <tr key={row.id} className="hover:bg-slate-50">
                            <td className="px-3 py-2 font-mono-num text-slate-600">{row.date}</td>
                            <td className="px-3 py-2 font-semibold text-[#0B2545]">
                              {row.voucherType}
                            </td>
                            <td className="px-3 py-2 font-mono-num text-slate-600">{row.refNo}</td>
                            <td className="px-3 py-2 text-slate-800">{row.particulars}</td>
                            <td className="px-3 py-2 text-slate-500">{row.modeOrAccount}</td>
                            <td className="px-3 py-2 text-right font-mono-num font-semibold text-emerald-700">
                              {row.inflow > 0 ? formatINR(row.inflow) : '—'}
                            </td>
                            <td className="px-3 py-2 text-right font-mono-num font-semibold text-rose-700">
                              {row.outflow > 0 ? formatINR(row.outflow) : '—'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {filteredDayBook.length > 0 && (
                      <tfoot className="bg-slate-50 border-t border-slate-200 font-bold">
                        <tr>
                          <td colSpan={5} className="px-3 py-2.5 text-right text-[#0B2545]">
                            Total ({filteredDayBook.length} entries)
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono-num text-emerald-700">
                            {formatINR(filteredDayBook.reduce((s, r) => s + r.inflow, 0))}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono-num text-rose-700">
                            {formatINR(filteredDayBook.reduce((s, r) => s + r.outflow, 0))}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            )}

            {/* 5. TRIAL BALANCE */}
            {statementTab === 'trial_balance' && (
              <div className="space-y-3">
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-[#0B2545] text-white">
                      <tr>
                        <th className="text-left px-4 py-2.5 font-semibold">Ledger Account</th>
                        <th className="text-left px-4 py-2.5 font-semibold">Group</th>
                        <th className="text-right px-4 py-2.5 font-semibold">Debit (₹)</th>
                        <th className="text-right px-4 py-2.5 font-semibold">Credit (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bundle.trialBalance.rows.map((row) => (
                        <tr key={row.ledgerName} className="hover:bg-slate-50">
                          <td className="px-4 py-2 font-medium text-slate-900">
                            {row.ledgerName}
                          </td>
                          <td className="px-4 py-2">
                            <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-slate-100 text-slate-700">
                              {row.group}
                            </span>
                          </td>
                          <td className="px-4 py-2 text-right font-mono-num text-slate-800">
                            {row.debit > 0 ? formatINR(row.debit) : '—'}
                          </td>
                          <td className="px-4 py-2 text-right font-mono-num text-slate-800">
                            {row.credit > 0 ? formatINR(row.credit) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-[#0B2545]">
                      <tr>
                        <td colSpan={2} className="px-4 py-2.5">
                          Grand Total (Double-Entry Balanced)
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num">
                          {formatINR(bundle.trialBalance.totalDebit)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num">
                          {formatINR(bundle.trialBalance.totalCredit)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== MODAL: ADD / EDIT BANK OR LOAN ACCOUNT ==================== */}
      {showAccountModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-4 py-3 bg-[#0B2545] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {editingAccId ? 'Edit Account' : 'Add Bank / Cash / Loan Account'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAccountModal(false)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveAccount} className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Account Type</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['bank', 'loan', 'cash'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setAccType(t)}
                      className={`py-2 rounded-lg font-semibold capitalize border ${
                        accType === t
                          ? 'bg-[#0B2545] text-white border-[#0B2545]'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Account Display Name *</label>
                <input
                  type="text"
                  required
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder="e.g. ICICI Current A/c or Mudra Loan"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              {accType !== 'cash' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Bank / Lender</label>
                    <input
                      type="text"
                      value={accBankName}
                      onChange={(e) => setAccBankName(e.target.value)}
                      placeholder="e.g. HDFC Bank"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Account / Loan No.</label>
                    <input
                      type="text"
                      value={accNumber}
                      onChange={(e) => setAccNumber(e.target.value)}
                      placeholder="XXXX4521"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {accType === 'loan' ? 'Opening Principal (₹)' : 'Opening Balance (₹)'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={accOpening}
                    onChange={(e) => setAccOpening(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                {accType === 'bank' && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">IFSC Code</label>
                    <input
                      type="text"
                      value={accIfsc}
                      onChange={(e) => setAccIfsc(e.target.value)}
                      placeholder="HDFC0000142"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num uppercase"
                    />
                  </div>
                )}
                {accType === 'loan' && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Interest Rate (% p.a.)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={accInterest}
                      onChange={(e) => setAccInterest(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                    />
                  </div>
                )}
              </div>

              {accType === 'loan' && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Monthly EMI (₹)</label>
                  <input
                    type="number"
                    step="1"
                    value={accEmi}
                    onChange={(e) => setAccEmi(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
              )}

              {accType === 'bank' && (
                <label className="flex items-center gap-2 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accIsDefault}
                    onChange={(e) => setAccIsDefault(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span className="font-medium text-slate-700">
                    Set as default bank for UPI / Card / Cheque settlements
                  </span>
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAccountModal(false)}
                  className="px-3 py-2 border border-slate-200 rounded-lg font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#EA580C] hover:bg-orange-700 text-white rounded-lg font-semibold"
                >
                  Save Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: ACCOUNT TRANSFER / DEPOSIT / EMI ==================== */}
      {showTransferModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-4 py-3 bg-[#0B2545] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">Cash / Bank Transfer & Loan EMI</h3>
              <button
                type="button"
                onClick={() => setShowTransferModal(false)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRecordTransfer} className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">From Account</label>
                  <select
                    value={trfFromId}
                    onChange={(e) => setTrfFromId(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">To Account</label>
                  <select
                    value={trfToId}
                    onChange={(e) => setTrfToId(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {trfFromId === trfToId && (
                <p className="text-[11px] text-rose-600 font-semibold">
                  Source and destination accounts must be different.
                </p>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Amount (₹) *</label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="0.01"
                    value={trfAmount}
                    onChange={(e) => setTrfAmount(e.target.value)}
                    placeholder="5000"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={trfDate}
                    onChange={(e) => setTrfDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">UTR / Slip Ref (Optional)</label>
                <input
                  type="text"
                  value={trfRef}
                  onChange={(e) => setTrfRef(e.target.value)}
                  placeholder="DEP-4421 / NEFT Ref"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Note</label>
                <input
                  type="text"
                  value={trfNote}
                  onChange={(e) => setTrfNote(e.target.value)}
                  placeholder="Cash deposited to bank / Monthly EMI"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowTransferModal(false)}
                  className="px-3 py-2 border border-slate-200 rounded-lg font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={trfFromId === trfToId}
                  className="px-4 py-2 bg-[#0B2545] hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg font-semibold"
                >
                  Record Transfer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: ADD CHEQUE ==================== */}
      {showChequeModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-4 py-3 bg-[#0B2545] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">Record Inward / Outward Cheque</h3>
              <button
                type="button"
                onClick={() => setShowChequeModal(false)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCheque} className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                {(['inward', 'outward'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setChqDir(d)}
                    className={`py-2 rounded-lg font-semibold border ${
                      chqDir === d
                        ? 'bg-[#0B2545] text-white border-[#0B2545]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {d === 'inward' ? 'Inward (Received)' : 'Outward (Issued)'}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Cheque No. *</label>
                  <input
                    type="text"
                    required
                    value={chqNo}
                    onChange={(e) => setChqNo(e.target.value)}
                    placeholder="458210"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Issue Date</label>
                  <input
                    type="date"
                    value={chqIssueDate}
                    onChange={(e) => setChqIssueDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Select Party (Optional)</label>
                <select
                  value={chqPartyId}
                  onChange={(e) => {
                    setChqPartyId(e.target.value);
                    const p = dbState.parties.find((x) => x.id === e.target.value);
                    if (p) setChqPartyName(p.name);
                  }}
                  className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">-- Custom / Other Party --</option>
                  {dbState.parties
                    .filter((p) => p.id !== 'pty_walkin')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.kind})
                      </option>
                    ))}
                </select>
              </div>

              {!chqPartyId && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Party Name *</label>
                  <input
                    type="text"
                    required
                    value={chqPartyName}
                    onChange={(e) => setChqPartyName(e.target.value)}
                    placeholder="Customer or Supplier Name"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Cheque Bank Name</label>
                  <input
                    type="text"
                    value={chqBank}
                    onChange={(e) => setChqBank(e.target.value)}
                    placeholder="SBI / ICICI / HDFC"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Amount (₹) *</label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="0.01"
                    value={chqAmount}
                    onChange={(e) => setChqAmount(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Clearing Bank A/c</label>
                <select
                  value={chqDepositAccId}
                  onChange={(e) => setChqDepositAccId(e.target.value)}
                  className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {accounts
                    .filter((a) => a.type === 'bank')
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Note</label>
                <input
                  type="text"
                  value={chqNote}
                  onChange={(e) => setChqNote(e.target.value)}
                  placeholder="Bill settlement / advance"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowChequeModal(false)}
                  className="px-3 py-2 border border-slate-200 rounded-lg font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#EA580C] hover:bg-orange-700 text-white rounded-lg font-semibold"
                >
                  Save Pending Cheque
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: LOG EXPENSE / OTHER INCOME ==================== */}
      {showEntryModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-lg shadow-xl overflow-hidden">
            <div className="px-4 py-3 bg-[#0B2545] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {entType === 'expense' ? 'Log Daily Shop Expense' : 'Log Other Non-Sales Income'}
              </h3>
              <button
                type="button"
                onClick={() => setShowEntryModal(false)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEntry} className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                {(['expense', 'other_income'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setEntType(t);
                      const cat =
                        t === 'expense' ? EXPENSE_CATEGORIES[0] : OTHER_INCOME_CATEGORIES[0];
                      setEntCategory(cat);
                      setEntIsGst(t === 'expense' && GST_DEFAULT_ELIGIBLE.has(cat));
                    }}
                    className={`py-2 rounded-lg font-semibold border ${
                      entType === t
                        ? t === 'expense'
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {t === 'expense' ? 'Shop Expense' : 'Other Income'}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Category Head</label>
                  <select
                    value={entCategory}
                    onChange={(e) => handleEntryCategoryChange(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {(entType === 'expense' ? EXPENSE_CATEGORIES : OTHER_INCOME_CATEGORIES).map(
                      (c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ),
                    )}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={entDate}
                    onChange={(e) => setEntDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Title / Particulars *</label>
                <input
                  type="text"
                  required
                  value={entTitle}
                  onChange={(e) => setEntTitle(e.target.value)}
                  placeholder={
                    entType === 'expense'
                      ? 'e.g. Monthly Shop Rent / Tempo Transport'
                      : 'e.g. Corrugated Cardboard Scrap Sale'
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Total Amount (₹) *</label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="0.01"
                    value={entAmount}
                    onChange={(e) => setEntAmount(e.target.value)}
                    placeholder="1180"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">GST Tax Head</label>
                  <button
                    type="button"
                    onClick={() => setEntIsGst((v) => !v)}
                    className={`w-full py-2 px-2 rounded-lg font-semibold border ${
                      entIsGst
                        ? 'bg-blue-50 border-blue-300 text-blue-800'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    {entIsGst ? 'GST Eligible' : 'Non-GST'}
                  </button>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">GST Slab %</label>
                  <select
                    disabled={!entIsGst}
                    value={entGstRate}
                    onChange={(e) => setEntGstRate(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white disabled:opacity-50 font-mono-num"
                  >
                    {[5, 12, 18, 28].map((r) => (
                      <option key={r} value={r}>
                        {r}% GST
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {entIsGst && computedEntryBreakdown.total > 0 && (
                <div className="bg-blue-50 border border-blue-100 rounded-lg px-3 py-2 flex items-center justify-between text-[11px] text-blue-900 font-mono-num">
                  <span>Taxable: {formatINR(computedEntryBreakdown.taxable)}</span>
                  <span>Input GST (ITC): {formatINR(computedEntryBreakdown.gst)}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Vendor / Source</label>
                  <input
                    type="text"
                    value={entVendor}
                    onChange={(e) => setEntVendor(e.target.value)}
                    placeholder="e.g. MSEDCL / Raddi Buyer"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Bill / Voucher Ref</label>
                  <input
                    type="text"
                    value={entBillRef}
                    onChange={(e) => setEntBillRef(e.target.value)}
                    placeholder="RENT-NOV / LR-892"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Payment Mode</label>
                  <select
                    value={entMode}
                    onChange={(e) =>
                      handleEntryModeChange(
                        e.target.value as 'cash' | 'upi' | 'bank' | 'cheque',
                      )
                    }
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank">Bank Transfer</option>
                    <option value="cheque">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Cash / Bank Account</label>
                  <select
                    value={entAccountId}
                    onChange={(e) => setEntAccountId(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {bankAccountsList.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowEntryModal(false)}
                  className="px-3 py-2 border border-slate-200 rounded-lg font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`px-4 py-2 text-white rounded-lg font-semibold ${
                    entType === 'expense'
                      ? 'bg-[#EA580C] hover:bg-orange-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {entType === 'expense' ? 'Save Expense' : 'Save Income'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
