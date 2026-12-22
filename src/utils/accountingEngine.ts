import { BankAccount, PosDatabase } from '../types/pos';
import { isPostedFinancialSale } from '../contexts/PosStoreContext';
import { round2 } from './posMath';

export interface ComputedAccountBalance {
  account: BankAccount;
  inflow: number;
  outflow: number;
  currentBalance: number;
}

export interface DayBookRow {
  id: string;
  date: string;
  voucherType:
    | 'Sales'
    | 'Credit Note'
    | 'Purchase'
    | 'Debit Note'
    | 'Khata In'
    | 'Khata Out'
    | 'Expense'
    | 'Other Income'
    | 'Transfer'
    | 'Cheque';
  refNo: string;
  particulars: string;
  modeOrAccount: string;
  inflow: number;
  outflow: number;
}

export interface TrialBalanceRow {
  ledgerName: string;
  group: 'Asset' | 'Liability' | 'Income' | 'Expense' | 'Capital';
  debit: number;
  credit: number;
}

export interface FinancialStatementsBundle {
  accountBalances: ComputedAccountBalance[];
  totalCashInHand: number;
  totalBankBalance: number;
  totalLoanLiability: number;
  pendingInwardCheques: number;
  pendingOutwardCheques: number;
  pnl: {
    grossSales: number;
    salesReturns: number;
    netSalesTaxable: number;
    cogs: number;
    grossProfit: number;
    grossMarginPct: number;
    otherIncomeTotal: number;
    otherIncomeByCategory: Array<{ category: string; amount: number }>;
    expensesTotal: number;
    gstExpensesTotal: number;
    nonGstExpensesTotal: number;
    expensesByCategory: Array<{ category: string; amount: number; gstAmount: number }>;
    netProfit: number;
  };
  balanceSheet: {
    assets: {
      cashInHand: number;
      bankBalances: number;
      pendingChequesInHand: number;
      sundryDebtors: number;
      closingStockValue: number;
      inputGstCredit: number;
      totalAssets: number;
    };
    liabilitiesAndEquity: {
      sundryCreditors: number;
      loanAccounts: number;
      pendingChequesIssued: number;
      outputGstPayable: number;
      openingCapital: number;
      retainedProfit: number;
      totalLiabilitiesAndEquity: number;
    };
  };
  cashflow: {
    cashSalesAndCollections: number;
    otherIncomeCashIn: number;
    purchaseCashOut: number;
    expensesCashOut: number;
    operatingCashflow: number;
    loanRepaymentsAndDraws: number;
    financingCashflow: number;
    openingCashAndBank: number;
    netCashflow: number;
    closingCashAndBank: number;
  };
  dayBook: DayBookRow[];
  trialBalance: {
    rows: TrialBalanceRow[];
    totalDebit: number;
    totalCredit: number;
  };
}

function isInvoiceLinkedKhataNote(note: string): boolean {
  return note.startsWith('Partial payment for ') || note.startsWith('Due cleared for ');
}

export function computeFinancialStatements(
  db: PosDatabase,
  fromDate = '',
  toDate = '',
): FinancialStatementsBundle {
  const accounts: BankAccount[] = db.bankAccounts || [];
  const transfers = db.accountTransfers || [];
  const cheques = db.cheques || [];
  const entries = db.accountingEntries || [];

  const defaultCashId =
    accounts.find((a) => a.type === 'cash')?.id || 'acc_cash';
  const defaultBankId =
    accounts.find((a) => a.type === 'bank' && a.isDefault)?.id ||
    accounts.find((a) => a.type === 'bank')?.id ||
    'acc_hdfc';

  const inRange = (d: string) => {
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  };

  // 1. Live Account Balances (Cash, Bank Accounts, Loan Accounts)
  const accFlow = new Map<string, { inflow: number; outflow: number }>();
  for (const acc of accounts) {
    accFlow.set(acc.id, { inflow: 0, outflow: 0 });
  }
  const addAccIn = (id: string, amt: number) => {
    if (amt <= 0) return;
    const curr = accFlow.get(id);
    if (curr) curr.inflow = round2(curr.inflow + amt);
  };
  const addAccOut = (id: string, amt: number) => {
    if (amt <= 0) return;
    const curr = accFlow.get(id);
    if (curr) curr.outflow = round2(curr.outflow + amt);
  };

  for (const inv of db.invoices) {
    if (!isPostedFinancialSale(inv)) continue;
    if (toDate && inv.invoiceDate > toDate) continue;
    if (inv.isReturn) {
      const cashRefund = Math.max(0, inv.splitPayment.cash || 0);
      const bankRefund = Math.max(
        0,
        (inv.splitPayment.upi || 0) +
          (inv.splitPayment.card || 0) +
          (inv.splitPayment.bank || 0),
      );
      addAccOut(defaultCashId, cashRefund);
      addAccOut(defaultBankId, bankRefund);
    } else {
      addAccIn(defaultCashId, inv.splitPayment.cash || 0);
      addAccIn(
        defaultBankId,
        (inv.splitPayment.upi || 0) +
          (inv.splitPayment.card || 0) +
          (inv.splitPayment.bank || 0),
      );
    }
  }

  for (const tx of db.khataTxns) {
    if (toDate && tx.date > toDate) continue;
    if (isInvoiceLinkedKhataNote(tx.note)) continue; // already accounted inside inv.splitPayment
    if (tx.type === 'payment_in') {
      if (tx.mode === 'cash') addAccIn(defaultCashId, tx.amount);
      else if (tx.mode === 'upi' || tx.mode === 'bank' || tx.mode === 'card') {
        addAccIn(defaultBankId, tx.amount);
      }
    } else if (tx.type === 'payment_out') {
      if (tx.mode === 'cash') addAccOut(defaultCashId, tx.amount);
      else if (tx.mode === 'upi' || tx.mode === 'bank' || tx.mode === 'card') {
        addAccOut(defaultBankId, tx.amount);
      }
    }
  }

  for (const pur of db.purchases) {
    if (pur.docType === 'purchase_order' || pur.docType === 'debit_note') continue;
    if (toDate && pur.invoiceDate > toDate) continue;
    if (pur.paidAmount > 0) {
      addAccOut(defaultBankId, pur.paidAmount);
    }
  }

  for (const ent of entries) {
    if (toDate && ent.date > toDate) continue;
    if (ent.entryType === 'expense') {
      addAccOut(ent.accountId, ent.amount);
    } else {
      addAccIn(ent.accountId, ent.amount);
    }
  }

  for (const trf of transfers) {
    if (toDate && trf.date > toDate) continue;
    const fromAcc = accounts.find((a) => a.id === trf.fromAccountId);
    const toAcc = accounts.find((a) => a.id === trf.toAccountId);
    if (fromAcc?.type === 'loan') {
      // Drawing down loan increases loan liability
      addAccIn(fromAcc.id, trf.amount);
    } else {
      addAccOut(trf.fromAccountId, trf.amount);
    }
    if (toAcc?.type === 'loan') {
      // Repaying loan reduces loan liability
      addAccOut(toAcc.id, trf.amount);
    } else {
      addAccIn(trf.toAccountId, trf.amount);
    }
  }

  for (const chq of cheques) {
    if (chq.status !== 'cleared') continue;
    const effDate = chq.clearedDate || chq.issueDate;
    if (toDate && effDate > toDate) continue;
    if (chq.direction === 'inward') {
      addAccIn(chq.depositAccountId || defaultBankId, chq.amount);
    } else {
      addAccOut(chq.depositAccountId || defaultBankId, chq.amount);
    }
  }

  const accountBalances: ComputedAccountBalance[] = accounts.map((acc) => {
    const fl = accFlow.get(acc.id) || { inflow: 0, outflow: 0 };
    const curr = round2(acc.openingBalance + fl.inflow - fl.outflow);
    return {
      account: acc,
      inflow: fl.inflow,
      outflow: fl.outflow,
      currentBalance: curr,
    };
  });

  const totalCashInHand = round2(
    accountBalances
      .filter((b) => b.account.type === 'cash')
      .reduce((s, b) => s + b.currentBalance, 0),
  );
  const totalBankBalance = round2(
    accountBalances
      .filter((b) => b.account.type === 'bank')
      .reduce((s, b) => s + b.currentBalance, 0),
  );
  const totalLoanLiability = round2(
    accountBalances
      .filter((b) => b.account.type === 'loan')
      .reduce((s, b) => s + Math.max(0, b.currentBalance), 0),
  );

  const pendingInwardCheques = round2(
    cheques
      .filter((c) => c.status === 'pending' && c.direction === 'inward')
      .reduce((s, c) => s + c.amount, 0),
  );
  const pendingOutwardCheques = round2(
    cheques
      .filter((c) => c.status === 'pending' && c.direction === 'outward')
      .reduce((s, c) => s + c.amount, 0),
  );

  // 2. Profit & Loss Statement (respects fromDate..toDate filter)
  const rangedInvoices = db.invoices.filter(
    (inv) => isPostedFinancialSale(inv) && inRange(inv.invoiceDate),
  );
  const rangedEntries = entries.filter((e) => inRange(e.date));
  const rangedPurchases = db.purchases.filter(
    (p) => p.docType !== 'purchase_order' && inRange(p.invoiceDate),
  );

  const grossSales = round2(
    rangedInvoices.filter((i) => !i.isReturn).reduce((s, i) => s + i.subtotal, 0),
  );
  const salesReturns = round2(
    rangedInvoices.filter((i) => i.isReturn).reduce((s, i) => s + Math.abs(i.subtotal), 0),
  );
  const netSalesTaxable = round2(grossSales - salesReturns);
  const cogs = round2(rangedInvoices.reduce((s, i) => s + i.totalCostOfGoods, 0));
  const grossProfit = round2(netSalesTaxable - cogs);
  const grossMarginPct =
    netSalesTaxable > 0 ? round2((grossProfit / netSalesTaxable) * 100) : 0;

  const incCatMap = new Map<string, number>();
  const expCatMap = new Map<string, { amount: number; gstAmount: number }>();
  let otherIncomeTotal = 0;
  let expensesTotal = 0;
  let gstExpensesTotal = 0;
  let nonGstExpensesTotal = 0;

  for (const ent of rangedEntries) {
    if (ent.entryType === 'other_income') {
      otherIncomeTotal = round2(otherIncomeTotal + ent.taxableAmount);
      incCatMap.set(
        ent.category,
        round2((incCatMap.get(ent.category) ?? 0) + ent.taxableAmount),
      );
    } else {
      expensesTotal = round2(expensesTotal + ent.taxableAmount);
      if (ent.isGstEligible) gstExpensesTotal = round2(gstExpensesTotal + ent.taxableAmount);
      else nonGstExpensesTotal = round2(nonGstExpensesTotal + ent.taxableAmount);
      const prev = expCatMap.get(ent.category) || { amount: 0, gstAmount: 0 };
      expCatMap.set(ent.category, {
        amount: round2(prev.amount + ent.taxableAmount),
        gstAmount: round2(prev.gstAmount + ent.gstAmount),
      });
    }
  }

  const netProfit = round2(grossProfit + otherIncomeTotal - expensesTotal);

  // 3. Balance Sheet (All-Time up to toDate)
  const allInvoicesToDate = db.invoices.filter(
    (inv) => isPostedFinancialSale(inv) && (!toDate || inv.invoiceDate <= toDate),
  );
  const allPurchasesToDate = db.purchases.filter(
    (p) => p.docType !== 'purchase_order' && (!toDate || p.invoiceDate <= toDate),
  );
  const allEntriesToDate = entries.filter((e) => !toDate || e.date <= toDate);

  const outputGstAll = round2(allInvoicesToDate.reduce((s, i) => s + i.taxTotal, 0));
  const purchaseGstAll = round2(
    allPurchasesToDate.reduce((s, p) => {
      const sign = p.docType === 'debit_note' ? -1 : 1;
      const tax = p.items.reduce(
        (ls, li) => ls + round2(li.qty * li.purchaseRate * (li.gstRate / 100)),
        0,
      );
      return s + sign * tax;
    }, 0),
  );
  const expenseGstAll = round2(
    allEntriesToDate
      .filter((e) => e.entryType === 'expense' && e.isGstEligible)
      .reduce((s, e) => s + e.gstAmount, 0),
  );
  const netGst = round2(outputGstAll - (purchaseGstAll + expenseGstAll));
  const inputGstCredit = netGst < 0 ? round2(Math.abs(netGst)) : 0;
  const outputGstPayable = netGst > 0 ? netGst : 0;

  const sundryDebtors = round2(
    db.parties
      .filter((p) => p.currentBalance > 0)
      .reduce((s, p) => s + p.currentBalance, 0),
  );
  const sundryCreditors = round2(
    db.parties
      .filter((p) => p.currentBalance < 0)
      .reduce((s, p) => s + Math.abs(p.currentBalance), 0),
  );
  const closingStockValue = round2(
    db.items.reduce((s, it) => s + Math.max(0, it.stockQty) * Math.max(0, it.unitCost), 0),
  );

  const totalAssets = round2(
    totalCashInHand +
      totalBankBalance +
      pendingInwardCheques +
      sundryDebtors +
      closingStockValue +
      inputGstCredit,
  );

  // All-time P&L for Retained Earnings balance
  const allNetSales = round2(allInvoicesToDate.reduce((s, i) => s + i.subtotal, 0));
  const allCogs = round2(allInvoicesToDate.reduce((s, i) => s + i.totalCostOfGoods, 0));
  const allOtherInc = round2(
    allEntriesToDate
      .filter((e) => e.entryType === 'other_income')
      .reduce((s, e) => s + e.taxableAmount, 0),
  );
  const allExpenses = round2(
    allEntriesToDate
      .filter((e) => e.entryType === 'expense')
      .reduce((s, e) => s + e.taxableAmount, 0),
  );
  const allRetainedProfit = round2(allNetSales - allCogs + allOtherInc - allExpenses);

  const nonCapitalLiabilities = round2(
    sundryCreditors + totalLoanLiability + pendingOutwardCheques + outputGstPayable,
  );
  const openingCapital = round2(totalAssets - nonCapitalLiabilities - allRetainedProfit);
  const totalLiabilitiesAndEquity = round2(
    nonCapitalLiabilities + openingCapital + allRetainedProfit,
  );

  // 4. Cashflow Statement (Ranged)
  const cashSalesAndCollections = round2(
    rangedInvoices
      .filter((i) => !i.isReturn)
      .reduce(
        (s, i) =>
          s +
          (i.splitPayment.cash || 0) +
          (i.splitPayment.upi || 0) +
          (i.splitPayment.card || 0) +
          (i.splitPayment.bank || 0),
        0,
      ) +
      db.khataTxns
        .filter(
          (tx) =>
            inRange(tx.date) &&
            tx.type === 'payment_in' &&
            !isInvoiceLinkedKhataNote(tx.note) &&
            tx.mode !== 'cheque',
        )
        .reduce((s, tx) => s + tx.amount, 0) +
      cheques
        .filter(
          (c) =>
            c.status === 'cleared' &&
            c.direction === 'inward' &&
            inRange(c.clearedDate || c.issueDate),
        )
        .reduce((s, c) => s + c.amount, 0),
  );
  const otherIncomeCashIn = round2(
    rangedEntries
      .filter((e) => e.entryType === 'other_income')
      .reduce((s, e) => s + e.amount, 0),
  );
  const purchaseCashOut = round2(
    rangedPurchases
      .filter((p) => p.docType !== 'debit_note')
      .reduce((s, p) => s + p.paidAmount, 0) +
      db.khataTxns
        .filter((tx) => inRange(tx.date) && tx.type === 'payment_out' && tx.mode !== 'cheque')
        .reduce((s, tx) => s + tx.amount, 0) +
      cheques
        .filter(
          (c) =>
            c.status === 'cleared' &&
            c.direction === 'outward' &&
            inRange(c.clearedDate || c.issueDate),
        )
        .reduce((s, c) => s + c.amount, 0),
  );
  const expensesCashOut = round2(
    rangedEntries
      .filter((e) => e.entryType === 'expense')
      .reduce((s, e) => s + e.amount, 0),
  );
  const operatingCashflow = round2(
    cashSalesAndCollections + otherIncomeCashIn - purchaseCashOut - expensesCashOut,
  );

  const loanRepaymentsAndDraws = round2(
    transfers
      .filter((t) => inRange(t.date))
      .reduce((s, t) => {
        const fromLoan = accounts.find((a) => a.id === t.fromAccountId)?.type === 'loan';
        const toLoan = accounts.find((a) => a.id === t.toAccountId)?.type === 'loan';
        if (fromLoan && !toLoan) return s + t.amount;
        if (toLoan && !fromLoan) return s - t.amount;
        return s;
      }, 0),
  );
  const financingCashflow = loanRepaymentsAndDraws;
  const netCashflow = round2(operatingCashflow + financingCashflow);
  const openingCashAndBank = round2(
    accounts
      .filter((a) => a.type === 'cash' || a.type === 'bank')
      .reduce((s, a) => s + a.openingBalance, 0),
  );
  const closingCashAndBank = round2(totalCashInHand + totalBankBalance);

  // 5. Day Book (Unified Transaction Register)
  const dayBook: DayBookRow[] = [];

  for (const inv of rangedInvoices) {
    dayBook.push({
      id: `db_${inv.id}`,
      date: inv.invoiceDate,
      voucherType: inv.isReturn ? 'Credit Note' : 'Sales',
      refNo: inv.invoiceNumber,
      particulars: `${inv.partyName} (${inv.lineItems.length} items)`,
      modeOrAccount: inv.isReturn
        ? 'Credit Note'
        : inv.splitPayment.udhar > 0
          ? 'Split / Udhar'
          : inv.splitPayment.upi > 0
            ? 'UPI'
            : inv.splitPayment.cash > 0
              ? 'Cash'
              : 'Bank / Card',
      inflow: inv.isReturn ? 0 : inv.grandTotal,
      outflow: inv.isReturn ? Math.abs(inv.grandTotal) : 0,
    });
  }

  for (const pur of rangedPurchases) {
    const isDn = pur.docType === 'debit_note';
    dayBook.push({
      id: `db_${pur.id}`,
      date: pur.invoiceDate,
      voucherType: isDn ? 'Debit Note' : 'Purchase',
      refNo: pur.invoiceNumber,
      particulars: `${pur.supplierName} (${pur.items.length} items)`,
      modeOrAccount: `Paid ${pur.paidAmount > 0 ? `₹${pur.paidAmount}` : 'Credit'}`,
      inflow: isDn ? pur.grandTotal : 0,
      outflow: isDn ? 0 : pur.grandTotal,
    });
  }

  for (const tx of db.khataTxns) {
    if (!inRange(tx.date) || tx.type === 'udhar_bill' || tx.type === 'purchase_credit') continue;
    dayBook.push({
      id: `db_${tx.id}`,
      date: tx.date,
      voucherType: tx.type === 'payment_in' ? 'Khata In' : 'Khata Out',
      refNo: tx.mode.toUpperCase() + (tx.chequeNo ? ` #${tx.chequeNo}` : ''),
      particulars: `${tx.partyName} — ${tx.note}`,
      modeOrAccount: tx.mode.toUpperCase(),
      inflow: tx.type === 'payment_in' ? tx.amount : 0,
      outflow: tx.type === 'payment_out' ? tx.amount : 0,
    });
  }

  for (const ent of rangedEntries) {
    dayBook.push({
      id: `db_${ent.id}`,
      date: ent.date,
      voucherType: ent.entryType === 'expense' ? 'Expense' : 'Other Income',
      refNo: ent.billRef || ent.category,
      particulars: `${ent.title}${ent.vendorOrSource ? ` (${ent.vendorOrSource})` : ''}`,
      modeOrAccount: ent.accountName,
      inflow: ent.entryType === 'other_income' ? ent.amount : 0,
      outflow: ent.entryType === 'expense' ? ent.amount : 0,
    });
  }

  for (const trf of transfers) {
    if (!inRange(trf.date)) continue;
    dayBook.push({
      id: `db_${trf.id}`,
      date: trf.date,
      voucherType: 'Transfer',
      refNo: trf.reference || 'TRF',
      particulars: `${trf.fromAccountName} -> ${trf.toAccountName}`,
      modeOrAccount: trf.note,
      inflow: trf.amount,
      outflow: trf.amount,
    });
  }

  dayBook.sort((a, b) => b.date.localeCompare(a.date));

  // 6. Trial Balance (Debits === Credits)
  const trialRows: TrialBalanceRow[] = [];
  for (const ab of accountBalances) {
    if (ab.account.type === 'loan') {
      trialRows.push({
        ledgerName: ab.account.name,
        group: 'Liability',
        debit: ab.currentBalance < 0 ? Math.abs(ab.currentBalance) : 0,
        credit: ab.currentBalance >= 0 ? ab.currentBalance : 0,
      });
    } else {
      trialRows.push({
        ledgerName: ab.account.name,
        group: 'Asset',
        debit: ab.currentBalance >= 0 ? ab.currentBalance : 0,
        credit: ab.currentBalance < 0 ? Math.abs(ab.currentBalance) : 0,
      });
    }
  }
  if (pendingInwardCheques > 0) {
    trialRows.push({
      ledgerName: 'Cheques in Hand (Uncleared)',
      group: 'Asset',
      debit: pendingInwardCheques,
      credit: 0,
    });
  }
  if (pendingOutwardCheques > 0) {
    trialRows.push({
      ledgerName: 'Cheques Issued (Uncleared)',
      group: 'Liability',
      debit: 0,
      credit: pendingOutwardCheques,
    });
  }
  trialRows.push({
    ledgerName: 'Sundry Debtors (Customer Receivables)',
    group: 'Asset',
    debit: sundryDebtors,
    credit: 0,
  });
  trialRows.push({
    ledgerName: 'Sundry Creditors (Supplier Payables)',
    group: 'Liability',
    debit: 0,
    credit: sundryCreditors,
  });
  trialRows.push({
    ledgerName: 'Closing Inventory Stock',
    group: 'Asset',
    debit: closingStockValue,
    credit: 0,
  });
  if (inputGstCredit > 0) {
    trialRows.push({
      ledgerName: 'GST Input Credit Receivable',
      group: 'Asset',
      debit: inputGstCredit,
      credit: 0,
    });
  }
  if (outputGstPayable > 0) {
    trialRows.push({
      ledgerName: 'GST Output Tax Payable',
      group: 'Liability',
      debit: 0,
      credit: outputGstPayable,
    });
  }
  trialRows.push({
    ledgerName: "Proprietor's Opening Capital & Reserves",
    group: 'Capital',
    debit: openingCapital < 0 ? Math.abs(openingCapital) : 0,
    credit: openingCapital >= 0 ? openingCapital : 0,
  });
  trialRows.push({
    ledgerName: 'Sales Account (Net of Returns)',
    group: 'Income',
    debit: allNetSales < 0 ? Math.abs(allNetSales) : 0,
    credit: allNetSales >= 0 ? allNetSales : 0,
  });
  if (allOtherInc > 0) {
    trialRows.push({
      ledgerName: 'Other Non-Sales Income',
      group: 'Income',
      debit: 0,
      credit: allOtherInc,
    });
  }
  trialRows.push({
    ledgerName: 'Cost of Goods Sold (COGS)',
    group: 'Expense',
    debit: allCogs >= 0 ? allCogs : 0,
    credit: allCogs < 0 ? Math.abs(allCogs) : 0,
  });

  // Group all-time expenses by head for Trial Balance
  const allExpByHead = new Map<string, number>();
  for (const e of allEntriesToDate.filter((x) => x.entryType === 'expense')) {
    allExpByHead.set(e.category, round2((allExpByHead.get(e.category) ?? 0) + e.taxableAmount));
  }
  for (const [cat, amt] of allExpByHead.entries()) {
    trialRows.push({
      ledgerName: `Expense: ${cat}`,
      group: 'Expense',
      debit: amt,
      credit: 0,
    });
  }

  const totalDebit = round2(trialRows.reduce((s, r) => s + r.debit, 0));
  const totalCredit = round2(trialRows.reduce((s, r) => s + r.credit, 0));

  return {
    accountBalances,
    totalCashInHand,
    totalBankBalance,
    totalLoanLiability,
    pendingInwardCheques,
    pendingOutwardCheques,
    pnl: {
      grossSales,
      salesReturns,
      netSalesTaxable,
      cogs,
      grossProfit,
      grossMarginPct,
      otherIncomeTotal,
      otherIncomeByCategory: Array.from(incCatMap.entries()).map(([category, amount]) => ({
        category,
        amount,
      })),
      expensesTotal,
      gstExpensesTotal,
      nonGstExpensesTotal,
      expensesByCategory: Array.from(expCatMap.entries()).map(([category, v]) => ({
        category,
        amount: v.amount,
        gstAmount: v.gstAmount,
      })),
      netProfit,
    },
    balanceSheet: {
      assets: {
        cashInHand: totalCashInHand,
        bankBalances: totalBankBalance,
        pendingChequesInHand: pendingInwardCheques,
        sundryDebtors,
        closingStockValue,
        inputGstCredit,
        totalAssets,
      },
      liabilitiesAndEquity: {
        sundryCreditors,
        loanAccounts: totalLoanLiability,
        pendingChequesIssued: pendingOutwardCheques,
        outputGstPayable,
        openingCapital,
        retainedProfit: allRetainedProfit,
        totalLiabilitiesAndEquity,
      },
    },
    cashflow: {
      cashSalesAndCollections,
      otherIncomeCashIn,
      purchaseCashOut,
      expensesCashOut,
      operatingCashflow,
      loanRepaymentsAndDraws,
      financingCashflow,
      openingCashAndBank,
      netCashflow,
      closingCashAndBank,
    },
    dayBook,
    trialBalance: {
      rows: trialRows,
      totalDebit,
      totalCredit,
    },
  };
}
