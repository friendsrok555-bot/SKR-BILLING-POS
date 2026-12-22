import { PosDatabase } from '../types/pos';
import { isPostedFinancialSale } from '../contexts/PosStoreContext';
import { computeFinancialStatements } from './accountingEngine';
import { round2, todayISO } from './posMath';

export type ReportCategoryId =
  | 'profit'
  | 'transactions'
  | 'party'
  | 'stock'
  | 'gst'
  | 'accounting';

export interface ReportCatalogItem {
  id: string;
  category: ReportCategoryId;
  title: string;
  subtitle: string;
}

export interface ReportColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
  format?: 'text' | 'inr' | 'pct' | 'num';
}

export interface ReportSummaryChip {
  label: string;
  value: string;
  tone?: 'neutral' | 'positive' | 'negative';
}

export interface GeneratedReport {
  id: string;
  title: string;
  subtitle: string;
  columns: ReportColumn[];
  rows: Array<Record<string, string | number>>;
  totalsRow?: Record<string, string | number>;
  summaryChips: ReportSummaryChip[];
}

export const REPORT_CATEGORIES: Array<{ id: ReportCategoryId; label: string }> = [
  { id: 'profit', label: 'Profit Analytics' },
  { id: 'transactions', label: 'Transactions & Registers' },
  { id: 'party', label: 'Party & Ageing' },
  { id: 'stock', label: 'Stock & Inventory' },
  { id: 'gst', label: 'GST & Tax' },
  { id: 'accounting', label: 'Accounting & Cash' },
];

export const BUILTIN_REPORTS_CATALOG: ReportCatalogItem[] = [
  // 1. Profit Analytics (8)
  { id: 'bill_profit', category: 'profit', title: 'Bill-Wise Profit & Loss', subtitle: 'Invoice margin using snapshotted unit_cost_at_sale' },
  { id: 'item_profit', category: 'profit', title: 'Item-Wise Profit', subtitle: 'Profitability & margin % ranked per SKU' },
  { id: 'party_profit', category: 'profit', title: 'Party-Wise Profit', subtitle: 'Net profit contribution by customer' },
  { id: 'category_profit', category: 'profit', title: 'Category-Wise Profit', subtitle: 'Margin breakdown by item category' },
  { id: 'daily_profit', category: 'profit', title: 'Day-Wise Profit Summary', subtitle: 'Daily sales, COGS, expenses & net profit' },
  { id: 'monthly_profit', category: 'profit', title: 'Month-Wise Profit Summary', subtitle: 'Monthly revenue vs cost & operating profit' },
  { id: 'counter_profit', category: 'profit', title: 'Counter-Wise POS Profit', subtitle: 'POS terminal billing & profit split' },
  { id: 'discount_mrp_savings', category: 'profit', title: 'Discount & MRP Savings', subtitle: 'Bill discounts & customer MRP savings' },

  // 2. Transactions & Registers (11)
  { id: 'sale_register', category: 'transactions', title: 'Sale Register', subtitle: 'All posted GST & Non-GST bills & credit notes' },
  { id: 'purchase_register', category: 'transactions', title: 'Purchase Register', subtitle: 'Supplier bills, paid amounts & payables' },
  { id: 'day_book', category: 'transactions', title: 'Day Book', subtitle: 'Chronological inflows & outflows across all vouchers' },
  { id: 'all_transactions', category: 'transactions', title: 'All Transactions Log', subtitle: 'Unified audit log of sales, purchases, khata, expenses & cheques' },
  { id: 'estimate_quotation_reg', category: 'transactions', title: 'Estimates & Quotations', subtitle: 'Quotes & proforma invoices with conversion status' },
  { id: 'sale_order_challan_reg', category: 'transactions', title: 'Sale Orders & Challans', subtitle: 'Dispatch challans, vehicle & order conversion register' },
  { id: 'credit_note_reg', category: 'transactions', title: 'Sale Returns / Credit Notes', subtitle: 'Returned bills & tax reversals' },
  { id: 'debit_note_reg', category: 'transactions', title: 'Purchase Returns / Debit Notes', subtitle: 'Supplier debit notes & stock returns' },
  { id: 'payment_mode_register', category: 'transactions', title: 'Payment Mode Split', subtitle: 'Collections across Cash, UPI, Card, Bank, Cheque & Udhar' },
  { id: 'counter_cash_register', category: 'transactions', title: 'Counter Cash & UPI Drawer', subtitle: 'Terminal-wise cash & digital receipts' },
  { id: 'bill_outstanding_reg', category: 'transactions', title: 'Unpaid Udhar Bills', subtitle: 'Open credit invoices pending collection' },

  // 3. Party & Ageing (9)
  { id: 'party_statement', category: 'party', title: 'Party Statement', subtitle: 'Detailed running ledger with opening balance & bills' },
  { id: 'receivable_ageing', category: 'party', title: 'Receivable Ageing', subtitle: 'Customer Udhar split across 0-15, 16-30, 31-60 & 60+ days' },
  { id: 'payable_ageing', category: 'party', title: 'Payable Ageing', subtitle: 'Supplier dues split across 0-15, 16-30, 31-60 & 60+ days' },
  { id: 'all_parties_balance', category: 'party', title: 'All Parties Balance', subtitle: 'Complete customer receivables & supplier payables list' },
  { id: 'credit_limit_watch', category: 'party', title: 'Credit Limit Watchlist', subtitle: 'Customers nearing or exceeding credit limits' },
  { id: 'party_group_summary', category: 'party', title: 'Party Group Summary', subtitle: 'Outstanding balance aggregated by party group' },
  { id: 'party_reminder_schedule', category: 'party', title: 'Payment Reminder Log', subtitle: 'Scheduled WhatsApp/SMS reminder follow-ups' },
  { id: 'loyalty_points_report', category: 'party', title: 'Customer Loyalty Points', subtitle: 'Earned, redeemed & redeemable reward point balances' },
  { id: 'party_item_rate_list', category: 'party', title: 'Party Custom Price List', subtitle: 'Negotiated party-wise SKU rates' },

  // 4. Stock & Inventory (12)
  { id: 'stock_summary', category: 'stock', title: 'Stock Summary', subtitle: 'Current SKU quantities, cost & stock valuation' },
  { id: 'stock_detail', category: 'stock', title: 'Stock Movement Detail', subtitle: 'Item-wise purchased, sold, adjusted & closing stock' },
  { id: 'item_sales_summary', category: 'stock', title: 'Item Sales Summary', subtitle: 'SKU-wise quantity sold, avg rate & GST revenue' },
  { id: 'item_purchase_summary', category: 'stock', title: 'Item Purchase Summary', subtitle: 'SKU-wise purchased qty, avg rate & total spend' },
  { id: 'low_stock_summary', category: 'stock', title: 'Low-Stock Summary', subtitle: 'Items at or below reorder threshold with deficit qty' },
  { id: 'batch_expiry_report', category: 'stock', title: 'Batch & Expiry Report', subtitle: 'Batch numbers, expiry dates & stock value at risk' },
  { id: 'stock_valuation', category: 'stock', title: 'Stock Valuation', subtitle: 'Inventory valued at Cost vs Retail vs MRP & margin potential' },
  { id: 'godown_stock_summary', category: 'stock', title: 'Godown Stock Report', subtitle: 'Warehouse-wise stock distribution across godowns' },
  { id: 'stock_adjustment_log', category: 'stock', title: 'Stock Adjustment Log', subtitle: 'Damaged, expired, lost & audit write-off entries' },
  { id: 'stock_transfer_log', category: 'stock', title: 'Godown Transfer Register', subtitle: 'Inter-warehouse stock movement log' },
  { id: 'manufacturing_bom_report', category: 'stock', title: 'Manufacturing / BOM Report', subtitle: 'Finished goods production runs & raw material cost' },
  { id: 'serial_imei_register', category: 'stock', title: 'Serial / IMEI Register', subtitle: 'Tracked serial numbers currently available in stock' },

  // 5. GST & Tax (6)
  { id: 'gstr1_summary', category: 'gst', title: 'GSTR-1 Outward Register', subtitle: 'B2B GSTIN vs B2C taxable & tax invoice breakup' },
  { id: 'gstr2_purchase_tax', category: 'gst', title: 'GSTR-2 Purchase ITC', subtitle: 'Input tax credit eligible across purchase bills' },
  { id: 'gstr3b_summary', category: 'gst', title: 'GSTR-3B Net Liability', subtitle: 'Output GST minus Purchase & Expense Input Tax Credit' },
  { id: 'hsn_sales_summary', category: 'gst', title: 'HSN-Wise GST Summary', subtitle: 'HSN code summary with CGST, SGST & IGST totals' },
  { id: 'gst_rate_slab_summary', category: 'gst', title: 'GST Rate Slab Summary', subtitle: 'Sales grouped by 0%, 5%, 12%, 18% & 28% GST slabs' },
  { id: 'non_gst_bill_register', category: 'gst', title: 'Non-GST Bill Register', subtitle: 'Composition / non-tax estimate bills issued' },

  // 6. Accounting & Cash (6)
  { id: 'cash_bank_ledger', category: 'accounting', title: 'Cash, Bank & Loan Ledger', subtitle: 'Live account inflows, outflows & current balances' },
  { id: 'expense_category_report', category: 'accounting', title: 'Expense Category Summary', subtitle: 'GST vs Non-GST expenses grouped by head' },
  { id: 'other_income_report', category: 'accounting', title: 'Other Non-Sales Income', subtitle: 'Scrap, display incentives, cashback & misc income' },
  { id: 'cheque_clearance_report', category: 'accounting', title: 'Cheque Clearance Log', subtitle: 'Pending, cleared & bounced inward/outward cheques' },
  { id: 'profit_loss_statement', category: 'accounting', title: 'Profit & Loss Statement', subtitle: 'Auto-generated trading & net profit summary' },
  { id: 'balance_sheet_trial', category: 'accounting', title: 'Balance Sheet & Trial Ledger', subtitle: 'Assets, liabilities, capital & trial balance totals' },
];

function diffDays(olderISO: string, newerISO: string): number {
  const d1 = new Date(`${olderISO}T00:00:00`).getTime();
  const d2 = new Date(`${newerISO}T00:00:00`).getTime();
  if (Number.isNaN(d1) || Number.isNaN(d2)) return 0;
  return Math.floor((d2 - d1) / (1000 * 60 * 60 * 24));
}

export function generateBuiltinReport(
  db: PosDatabase,
  reportId: string,
  options: {
    fromDate: string;
    toDate: string;
    selectedPartyId?: string;
  },
): GeneratedReport {
  const { fromDate, toDate, selectedPartyId } = options;
  const meta =
    BUILTIN_REPORTS_CATALOG.find((r) => r.id === reportId) || BUILTIN_REPORTS_CATALOG[0];

  const inRange = (d: string) => {
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  };

  const postedSales = db.invoices.filter(
    (inv) => isPostedFinancialSale(inv) && inRange(inv.invoiceDate),
  );
  const rangedAllInvoices = db.invoices.filter((inv) => inRange(inv.invoiceDate));
  const rangedPurchases = db.purchases.filter((p) => inRange(p.invoiceDate));
  const postedPurchases = rangedPurchases.filter((p) => p.docType !== 'purchase_order');
  const today = todayISO();

  const itemById = new Map(db.items.map((i) => [i.id, i]));
  const partyById = new Map(db.parties.map((p) => [p.id, p]));

  switch (reportId) {
    // ==================== 1. PROFIT ANALYTICS ====================
    case 'bill_profit': {
      const rows = postedSales.map((inv) => ({
        invNo: inv.invoiceNumber,
        date: inv.invoiceDate,
        party: inv.partyName,
        tier: inv.pricingTier,
        amount: inv.grandTotal,
        cogs: inv.totalCostOfGoods,
        profit: inv.totalProfit,
        margin: inv.grandTotal !== 0 ? round2((inv.totalProfit / inv.grandTotal) * 100) : 0,
      }));
      const totSales = round2(rows.reduce((s, r) => s + Number(r.amount), 0));
      const totCogs = round2(rows.reduce((s, r) => s + Number(r.cogs), 0));
      const totProfit = round2(rows.reduce((s, r) => s + Number(r.profit), 0));
      return {
        ...meta,
        columns: [
          { key: 'invNo', label: 'Invoice #' },
          { key: 'date', label: 'Date' },
          { key: 'party', label: 'Party' },
          { key: 'tier', label: 'Tier' },
          { key: 'amount', label: 'Bill Amount', align: 'right', format: 'inr' },
          { key: 'cogs', label: 'Cost (COGS)', align: 'right', format: 'inr' },
          { key: 'profit', label: 'Net Profit', align: 'right', format: 'inr' },
          { key: 'margin', label: 'Margin %', align: 'right', format: 'pct' },
        ],
        rows,
        totalsRow: {
          invNo: `Total (${rows.length})`,
          date: '',
          party: '',
          tier: '',
          amount: totSales,
          cogs: totCogs,
          profit: totProfit,
          margin: totSales !== 0 ? round2((totProfit / totSales) * 100) : 0,
        },
        summaryChips: [
          { label: 'Bills', value: String(rows.length) },
          { label: 'Total Sales', value: `₹${totSales.toLocaleString('en-IN')}` },
          { label: 'Total COGS', value: `₹${totCogs.toLocaleString('en-IN')}` },
          { label: 'Net Profit', value: `₹${totProfit.toLocaleString('en-IN')}`, tone: totProfit >= 0 ? 'positive' : 'negative' },
        ],
      };
    }

    case 'item_profit': {
      const map = new Map<
        string,
        { name: string; hsn: string; unit: string; qty: number; sales: number; cogs: number; profit: number }
      >();
      for (const inv of postedSales) {
        for (const l of inv.lineItems) {
          const cur = map.get(l.itemId) ?? {
            name: l.name,
            hsn: l.hsnCode,
            unit: l.unit,
            qty: 0,
            sales: 0,
            cogs: 0,
            profit: 0,
          };
          cur.qty = round2(cur.qty + l.qty);
          cur.sales = round2(cur.sales + l.lineTotal);
          cur.cogs = round2(cur.cogs + round2(l.qty * l.unit_cost_at_sale));
          cur.profit = round2(cur.profit + l.lineProfit);
          map.set(l.itemId, cur);
        }
      }
      const rows = Array.from(map.values())
        .sort((a, b) => b.profit - a.profit)
        .map((r) => ({
          ...r,
          margin: r.sales !== 0 ? round2((r.profit / r.sales) * 100) : 0,
        }));
      const totSales = round2(rows.reduce((s, r) => s + r.sales, 0));
      const totProfit = round2(rows.reduce((s, r) => s + r.profit, 0));
      return {
        ...meta,
        columns: [
          { key: 'name', label: 'Item Name' },
          { key: 'hsn', label: 'HSN' },
          { key: 'qty', label: 'Qty Sold', align: 'right', format: 'num' },
          { key: 'unit', label: 'Unit' },
          { key: 'sales', label: 'Sales Revenue', align: 'right', format: 'inr' },
          { key: 'cogs', label: 'Snapshotted COGS', align: 'right', format: 'inr' },
          { key: 'profit', label: 'Net Profit', align: 'right', format: 'inr' },
          { key: 'margin', label: 'Margin %', align: 'right', format: 'pct' },
        ],
        rows,
        totalsRow: {
          name: `Total (${rows.length} SKUs)`,
          hsn: '',
          qty: round2(rows.reduce((s, r) => s + r.qty, 0)),
          unit: '',
          sales: totSales,
          cogs: round2(rows.reduce((s, r) => s + r.cogs, 0)),
          profit: totProfit,
          margin: totSales !== 0 ? round2((totProfit / totSales) * 100) : 0,
        },
        summaryChips: [
          { label: 'Active SKUs Sold', value: String(rows.length) },
          { label: 'Sales Revenue', value: `₹${totSales.toLocaleString('en-IN')}` },
          { label: 'Item Profit', value: `₹${totProfit.toLocaleString('en-IN')}`, tone: 'positive' },
        ],
      };
    }

    case 'party_profit': {
      const map = new Map<
        string,
        { party: string; segment: string; bills: number; sales: number; cogs: number; profit: number }
      >();
      for (const inv of postedSales) {
        const p = partyById.get(inv.partyId);
        const cur = map.get(inv.partyId) ?? {
          party: inv.partyName,
          segment: p?.segment || inv.pricingTier,
          bills: 0,
          sales: 0,
          cogs: 0,
          profit: 0,
        };
        cur.bills += inv.isReturn ? 0 : 1;
        cur.sales = round2(cur.sales + inv.grandTotal);
        cur.cogs = round2(cur.cogs + inv.totalCostOfGoods);
        cur.profit = round2(cur.profit + inv.totalProfit);
        map.set(inv.partyId, cur);
      }
      const rows = Array.from(map.values())
        .sort((a, b) => b.profit - a.profit)
        .map((r) => ({
          ...r,
          margin: r.sales !== 0 ? round2((r.profit / r.sales) * 100) : 0,
        }));
      const totSales = round2(rows.reduce((s, r) => s + r.sales, 0));
      const totProfit = round2(rows.reduce((s, r) => s + r.profit, 0));
      return {
        ...meta,
        columns: [
          { key: 'party', label: 'Party Name' },
          { key: 'segment', label: 'Segment' },
          { key: 'bills', label: 'Bills', align: 'right', format: 'num' },
          { key: 'sales', label: 'Total Sales', align: 'right', format: 'inr' },
          { key: 'cogs', label: 'Cost of Goods', align: 'right', format: 'inr' },
          { key: 'profit', label: 'Net Profit', align: 'right', format: 'inr' },
          { key: 'margin', label: 'Margin %', align: 'right', format: 'pct' },
        ],
        rows,
        totalsRow: {
          party: `Total (${rows.length})`,
          segment: '',
          bills: rows.reduce((s, r) => s + r.bills, 0),
          sales: totSales,
          cogs: round2(rows.reduce((s, r) => s + r.cogs, 0)),
          profit: totProfit,
          margin: totSales !== 0 ? round2((totProfit / totSales) * 100) : 0,
        },
        summaryChips: [
          { label: 'Buying Parties', value: String(rows.length) },
          { label: 'Total Sales', value: `₹${totSales.toLocaleString('en-IN')}` },
          { label: 'Total Profit', value: `₹${totProfit.toLocaleString('en-IN')}`, tone: 'positive' },
        ],
      };
    }

    case 'category_profit': {
      const map = new Map<string, { category: string; qty: number; sales: number; cogs: number; profit: number }>();
      for (const inv of postedSales) {
        for (const l of inv.lineItems) {
          const cat = itemById.get(l.itemId)?.category || 'General';
          const cur = map.get(cat) ?? { category: cat, qty: 0, sales: 0, cogs: 0, profit: 0 };
          cur.qty = round2(cur.qty + l.qty);
          cur.sales = round2(cur.sales + l.lineTotal);
          cur.cogs = round2(cur.cogs + round2(l.qty * l.unit_cost_at_sale));
          cur.profit = round2(cur.profit + l.lineProfit);
          map.set(cat, cur);
        }
      }
      const rows = Array.from(map.values())
        .sort((a, b) => b.profit - a.profit)
        .map((r) => ({ ...r, margin: r.sales !== 0 ? round2((r.profit / r.sales) * 100) : 0 }));
      return {
        ...meta,
        columns: [
          { key: 'category', label: 'Category' },
          { key: 'qty', label: 'Units Sold', align: 'right', format: 'num' },
          { key: 'sales', label: 'Sales', align: 'right', format: 'inr' },
          { key: 'cogs', label: 'COGS', align: 'right', format: 'inr' },
          { key: 'profit', label: 'Profit', align: 'right', format: 'inr' },
          { key: 'margin', label: 'Margin %', align: 'right', format: 'pct' },
        ],
        rows,
        summaryChips: [{ label: 'Categories', value: String(rows.length) }],
      };
    }

    case 'daily_profit':
    case 'monthly_profit': {
      const isMonthly = reportId === 'monthly_profit';
      const map = new Map<
        string,
        { period: string; bills: number; sales: number; cogs: number; expenses: number; netProfit: number }
      >();
      for (const inv of postedSales) {
        const key = isMonthly ? inv.invoiceDate.slice(0, 7) : inv.invoiceDate;
        const cur = map.get(key) ?? { period: key, bills: 0, sales: 0, cogs: 0, expenses: 0, netProfit: 0 };
        cur.bills += inv.isReturn ? 0 : 1;
        cur.sales = round2(cur.sales + inv.grandTotal);
        cur.cogs = round2(cur.cogs + inv.totalCostOfGoods);
        cur.netProfit = round2(cur.sales - cur.cogs - cur.expenses);
        map.set(key, cur);
      }
      for (const ent of (db.accountingEntries || []).filter((e) => e.entryType === 'expense' && inRange(e.date))) {
        const key = isMonthly ? ent.date.slice(0, 7) : ent.date;
        const cur = map.get(key) ?? { period: key, bills: 0, sales: 0, cogs: 0, expenses: 0, netProfit: 0 };
        cur.expenses = round2(cur.expenses + ent.taxableAmount);
        cur.netProfit = round2(cur.sales - cur.cogs - cur.expenses);
        map.set(key, cur);
      }
      const rows = Array.from(map.values()).sort((a, b) => b.period.localeCompare(a.period));
      return {
        ...meta,
        columns: [
          { key: 'period', label: isMonthly ? 'Month' : 'Date' },
          { key: 'bills', label: 'Bills', align: 'right', format: 'num' },
          { key: 'sales', label: 'Sales', align: 'right', format: 'inr' },
          { key: 'cogs', label: 'COGS', align: 'right', format: 'inr' },
          { key: 'expenses', label: 'Shop Expenses', align: 'right', format: 'inr' },
          { key: 'netProfit', label: 'Net Profit', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [
          { label: isMonthly ? 'Months' : 'Active Days', value: String(rows.length) },
          {
            label: 'Period Net Profit',
            value: `₹${round2(rows.reduce((s, r) => s + r.netProfit, 0)).toLocaleString('en-IN')}`,
            tone: 'positive',
          },
        ],
      };
    }

    case 'counter_profit':
    case 'counter_cash_register': {
      const map = new Map<
        string,
        { counter: string; bills: number; cash: number; upi: number; cardBank: number; udhar: number; sales: number; profit: number }
      >();
      for (const inv of postedSales) {
        const cid = inv.counterId || db.shop.counterId || 'Counter-1';
        const cur = map.get(cid) ?? { counter: cid, bills: 0, cash: 0, upi: 0, cardBank: 0, udhar: 0, sales: 0, profit: 0 };
        cur.bills += inv.isReturn ? 0 : 1;
        cur.cash = round2(cur.cash + (inv.splitPayment.cash || 0));
        cur.upi = round2(cur.upi + (inv.splitPayment.upi || 0));
        cur.cardBank = round2(cur.cardBank + (inv.splitPayment.card || 0) + (inv.splitPayment.bank || 0));
        cur.udhar = round2(cur.udhar + (inv.splitPayment.udhar || 0));
        cur.sales = round2(cur.sales + inv.grandTotal);
        cur.profit = round2(cur.profit + inv.totalProfit);
        map.set(cid, cur);
      }
      const rows = Array.from(map.values());
      return {
        ...meta,
        columns: [
          { key: 'counter', label: 'Counter ID' },
          { key: 'bills', label: 'Bills', align: 'right', format: 'num' },
          { key: 'cash', label: 'Cash', align: 'right', format: 'inr' },
          { key: 'upi', label: 'UPI', align: 'right', format: 'inr' },
          { key: 'cardBank', label: 'Card/Bank', align: 'right', format: 'inr' },
          { key: 'udhar', label: 'Udhar', align: 'right', format: 'inr' },
          { key: 'sales', label: 'Total Sales', align: 'right', format: 'inr' },
          { key: 'profit', label: 'Profit', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [{ label: 'Active Counters', value: String(rows.length) }],
      };
    }

    case 'discount_mrp_savings': {
      const rows = postedSales.map((inv) => ({
        invNo: inv.invoiceNumber,
        date: inv.invoiceDate,
        party: inv.partyName,
        discPct: inv.billDiscountPct,
        discAmt: inv.billDiscountAmount,
        mrpSavings: inv.totalMrpSavings,
        netBill: inv.grandTotal,
      }));
      return {
        ...meta,
        columns: [
          { key: 'invNo', label: 'Invoice #' },
          { key: 'date', label: 'Date' },
          { key: 'party', label: 'Party' },
          { key: 'discPct', label: 'Bill Disc %', align: 'right', format: 'pct' },
          { key: 'discAmt', label: 'Discount ₹', align: 'right', format: 'inr' },
          { key: 'mrpSavings', label: 'MRP Savings ₹', align: 'right', format: 'inr' },
          { key: 'netBill', label: 'Net Bill', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [
          {
            label: 'Total Customer MRP Savings',
            value: `₹${round2(rows.reduce((s, r) => s + r.mrpSavings, 0)).toLocaleString('en-IN')}`,
            tone: 'positive',
          },
        ],
      };
    }

    // ==================== 2. TRANSACTIONS & REGISTERS ====================
    case 'sale_register':
    case 'non_gst_bill_register':
    case 'credit_note_reg':
    case 'bill_outstanding_reg': {
      const subset =
        reportId === 'non_gst_bill_register'
          ? postedSales.filter((i) => i.docType === 'non_gst_bill' || i.billingMode === 'non_gst')
          : reportId === 'credit_note_reg'
            ? postedSales.filter((i) => i.isReturn || i.docType === 'credit_note')
            : reportId === 'bill_outstanding_reg'
              ? postedSales.filter((i) => !i.isReturn && i.splitPayment.udhar > 0)
              : postedSales;

      const rows = subset.map((inv) => {
        const paid = round2(inv.grandTotal - inv.splitPayment.udhar);
        return {
          invNo: inv.invoiceNumber,
          date: inv.invoiceDate,
          docType: (inv.docType || 'tax_invoice').replace(/_/g, ' ').toUpperCase(),
          party: inv.partyName,
          gstin: inv.partyGstin || '—',
          taxable: inv.subtotal,
          tax: inv.taxTotal,
          paid,
          udhar: inv.splitPayment.udhar,
          total: inv.grandTotal,
        };
      });
      return {
        ...meta,
        columns: [
          { key: 'invNo', label: 'Bill #' },
          { key: 'date', label: 'Date' },
          { key: 'docType', label: 'Doc Type' },
          { key: 'party', label: 'Party' },
          { key: 'gstin', label: 'GSTIN' },
          { key: 'taxable', label: 'Taxable', align: 'right', format: 'inr' },
          { key: 'tax', label: 'GST', align: 'right', format: 'inr' },
          { key: 'paid', label: 'Paid', align: 'right', format: 'inr' },
          { key: 'udhar', label: 'Udhar Due', align: 'right', format: 'inr' },
          { key: 'total', label: 'Grand Total', align: 'right', format: 'inr' },
        ],
        rows,
        totalsRow: {
          invNo: `Total (${rows.length})`,
          date: '',
          docType: '',
          party: '',
          gstin: '',
          taxable: round2(rows.reduce((s, r) => s + r.taxable, 0)),
          tax: round2(rows.reduce((s, r) => s + r.tax, 0)),
          paid: round2(rows.reduce((s, r) => s + r.paid, 0)),
          udhar: round2(rows.reduce((s, r) => s + r.udhar, 0)),
          total: round2(rows.reduce((s, r) => s + r.total, 0)),
        },
        summaryChips: [
          { label: 'Documents', value: String(rows.length) },
          { label: 'Total Value', value: `₹${round2(rows.reduce((s, r) => s + r.total, 0)).toLocaleString('en-IN')}` },
        ],
      };
    }

    case 'estimate_quotation_reg':
    case 'sale_order_challan_reg': {
      const targetTypes =
        reportId === 'estimate_quotation_reg'
          ? ['estimate', 'proforma']
          : ['sale_order', 'delivery_challan'];
      const rows = rangedAllInvoices
        .filter((i) => i.docType && targetTypes.includes(i.docType))
        .map((i) => ({
          docNo: i.invoiceNumber,
          docType: (i.docType || '').replace(/_/g, ' ').toUpperCase(),
          date: i.invoiceDate,
          party: i.partyName,
          validOrVeh: i.validUntil || i.transportDetails?.vehicleNo || '—',
          status: i.convertedToInvoiceNumber ? `Converted (${i.convertedToInvoiceNumber})` : 'Open',
          total: i.grandTotal,
        }));
      return {
        ...meta,
        columns: [
          { key: 'docNo', label: 'Doc #' },
          { key: 'docType', label: 'Type' },
          { key: 'date', label: 'Date' },
          { key: 'party', label: 'Party' },
          { key: 'validOrVeh', label: 'Validity / Vehicle' },
          { key: 'status', label: 'Status' },
          { key: 'total', label: 'Amount', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [{ label: 'Documents', value: String(rows.length) }],
      };
    }

    case 'purchase_register':
    case 'debit_note_reg': {
      const subset =
        reportId === 'debit_note_reg'
          ? rangedPurchases.filter((p) => p.docType === 'debit_note')
          : rangedPurchases.filter((p) => p.docType !== 'purchase_order');
      const rows = subset.map((p) => ({
        billNo: p.invoiceNumber,
        date: p.invoiceDate,
        type: (p.docType || 'purchase_bill').replace(/_/g, ' ').toUpperCase(),
        supplier: p.supplierName,
        gstin: p.supplierGstin || '—',
        items: p.items.length,
        paid: p.paidAmount,
        due: round2(Math.max(0, p.grandTotal - p.paidAmount)),
        total: p.grandTotal,
      }));
      return {
        ...meta,
        columns: [
          { key: 'billNo', label: 'Bill #' },
          { key: 'date', label: 'Date' },
          { key: 'type', label: 'Type' },
          { key: 'supplier', label: 'Supplier' },
          { key: 'gstin', label: 'GSTIN' },
          { key: 'items', label: 'Lines', align: 'right', format: 'num' },
          { key: 'paid', label: 'Paid', align: 'right', format: 'inr' },
          { key: 'due', label: 'Payable Due', align: 'right', format: 'inr' },
          { key: 'total', label: 'Total', align: 'right', format: 'inr' },
        ],
        rows,
        totalsRow: {
          billNo: `Total (${rows.length})`,
          date: '',
          type: '',
          supplier: '',
          gstin: '',
          items: rows.reduce((s, r) => s + r.items, 0),
          paid: round2(rows.reduce((s, r) => s + r.paid, 0)),
          due: round2(rows.reduce((s, r) => s + r.due, 0)),
          total: round2(rows.reduce((s, r) => s + r.total, 0)),
        },
        summaryChips: [{ label: 'Records', value: String(rows.length) }],
      };
    }

    case 'day_book':
    case 'all_transactions': {
      const stmt = computeFinancialStatements(db, fromDate, toDate);
      const rows = stmt.dayBook.map((r) => ({
        date: r.date,
        voucher: r.voucherType,
        refNo: r.refNo,
        particulars: r.particulars,
        mode: r.modeOrAccount,
        inflow: r.inflow,
        outflow: r.outflow,
      }));
      const totIn = round2(rows.reduce((s, r) => s + r.inflow, 0));
      const totOut = round2(rows.reduce((s, r) => s + r.outflow, 0));
      return {
        ...meta,
        columns: [
          { key: 'date', label: 'Date' },
          { key: 'voucher', label: 'Voucher Type' },
          { key: 'refNo', label: 'Ref #' },
          { key: 'particulars', label: 'Particulars' },
          { key: 'mode', label: 'Mode / Account' },
          { key: 'inflow', label: 'Inflow (Dr)', align: 'right', format: 'inr' },
          { key: 'outflow', label: 'Outflow (Cr)', align: 'right', format: 'inr' },
        ],
        rows,
        totalsRow: {
          date: `Total (${rows.length})`,
          voucher: '',
          refNo: '',
          particulars: '',
          mode: '',
          inflow: totIn,
          outflow: totOut,
        },
        summaryChips: [
          { label: 'Entries', value: String(rows.length) },
          { label: 'Total Inflow', value: `₹${totIn.toLocaleString('en-IN')}`, tone: 'positive' },
          { label: 'Total Outflow', value: `₹${totOut.toLocaleString('en-IN')}`, tone: 'negative' },
        ],
      };
    }

    case 'payment_mode_register': {
      const totals = {
        cash: 0,
        upi: 0,
        card: 0,
        bank: 0,
        cheque: 0,
        loyalty: 0,
        udhar: 0,
      };
      for (const inv of postedSales) {
        if (inv.isReturn) continue;
        totals.cash = round2(totals.cash + (inv.splitPayment.cash || 0));
        totals.upi = round2(totals.upi + (inv.splitPayment.upi || 0));
        totals.card = round2(totals.card + (inv.splitPayment.card || 0));
        totals.bank = round2(totals.bank + (inv.splitPayment.bank || 0));
        totals.cheque = round2(totals.cheque + (inv.splitPayment.cheque || 0));
        totals.loyalty = round2(totals.loyalty + (inv.splitPayment.loyaltyRedeemed || 0));
        totals.udhar = round2(totals.udhar + (inv.splitPayment.udhar || 0));
      }
      const grand = Object.values(totals).reduce((s, v) => s + v, 0);
      const rows = [
        { mode: 'Cash', amount: totals.cash, share: grand > 0 ? round2((totals.cash / grand) * 100) : 0 },
        { mode: 'UPI / QR', amount: totals.upi, share: grand > 0 ? round2((totals.upi / grand) * 100) : 0 },
        { mode: 'Card (POS)', amount: totals.card, share: grand > 0 ? round2((totals.card / grand) * 100) : 0 },
        { mode: 'Bank Transfer / NEFT', amount: totals.bank, share: grand > 0 ? round2((totals.bank / grand) * 100) : 0 },
        { mode: 'Cheque', amount: totals.cheque, share: grand > 0 ? round2((totals.cheque / grand) * 100) : 0 },
        { mode: 'Loyalty Points Redeemed', amount: totals.loyalty, share: grand > 0 ? round2((totals.loyalty / grand) * 100) : 0 },
        { mode: 'Credit / Udhar', amount: totals.udhar, share: grand > 0 ? round2((totals.udhar / grand) * 100) : 0 },
      ];
      return {
        ...meta,
        columns: [
          { key: 'mode', label: 'Payment Mode' },
          { key: 'amount', label: 'Collected / Billed', align: 'right', format: 'inr' },
          { key: 'share', label: 'Share %', align: 'right', format: 'pct' },
        ],
        rows,
        totalsRow: { mode: 'Total Billed Collection', amount: round2(grand), share: 100 },
        summaryChips: [{ label: 'Total Billed', value: `₹${round2(grand).toLocaleString('en-IN')}` }],
      };
    }

    // ==================== 3. PARTY & AGEING ====================
    case 'party_statement': {
      const targetParty =
        db.parties.find((p) => p.id === selectedPartyId) ||
        db.parties.find((p) => p.id !== 'pty_walkin') ||
        db.parties[0];
      if (!targetParty) {
        return { ...meta, columns: [], rows: [], summaryChips: [] };
      }

      type StmtEvent = { date: string; voucher: string; ref: string; debit: number; credit: number };
      const events: StmtEvent[] = [];

      for (const inv of db.invoices) {
        if (inv.partyId !== targetParty.id || !isPostedFinancialSale(inv)) continue;
        if (inv.isReturn) {
          events.push({
            date: inv.invoiceDate,
            voucher: 'Credit Note',
            ref: inv.invoiceNumber,
            debit: 0,
            credit: Math.abs(inv.grandTotal),
          });
        } else {
          events.push({
            date: inv.invoiceDate,
            voucher: 'Sales Invoice',
            ref: inv.invoiceNumber,
            debit: inv.grandTotal,
            credit: round2(inv.grandTotal - inv.splitPayment.udhar),
          });
        }
      }

      for (const tx of db.khataTxns) {
        if (tx.partyId !== targetParty.id) continue;
        if (tx.type === 'payment_in') {
          events.push({
            date: tx.date,
            voucher: `Payment In (${tx.mode.toUpperCase()})`,
            ref: tx.note,
            debit: 0,
            credit: tx.amount,
          });
        } else if (tx.type === 'payment_out') {
          events.push({
            date: tx.date,
            voucher: `Payment Out (${tx.mode.toUpperCase()})`,
            ref: tx.note,
            debit: tx.amount,
            credit: 0,
          });
        }
      }

      events.sort((a, b) => a.date.localeCompare(b.date));
      let running = round2(targetParty.openingBalance ?? 0);
      const rows: Array<Record<string, string | number>> = [
        {
          date: 'Opening',
          voucher: 'Opening Balance',
          ref: targetParty.name,
          debit: running > 0 ? running : 0,
          credit: running < 0 ? Math.abs(running) : 0,
          balance: running,
        },
      ];
      for (const ev of events) {
        if (fromDate && ev.date < fromDate) {
          running = round2(running + ev.debit - ev.credit);
          continue;
        }
        if (toDate && ev.date > toDate) continue;
        running = round2(running + ev.debit - ev.credit);
        rows.push({
          date: ev.date,
          voucher: ev.voucher,
          ref: ev.ref,
          debit: ev.debit,
          credit: ev.credit,
          balance: running,
        });
      }
      return {
        ...meta,
        title: `Party Statement: ${targetParty.name}`,
        columns: [
          { key: 'date', label: 'Date' },
          { key: 'voucher', label: 'Voucher' },
          { key: 'ref', label: 'Ref / Particulars' },
          { key: 'debit', label: 'Debit (+)', align: 'right', format: 'inr' },
          { key: 'credit', label: 'Credit (-)', align: 'right', format: 'inr' },
          { key: 'balance', label: 'Running Bal', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [
          { label: 'Party', value: targetParty.name },
          {
            label: 'Current Balance',
            value: `₹${Math.abs(targetParty.currentBalance).toLocaleString('en-IN')} ${targetParty.currentBalance >= 0 ? 'Dr' : 'Cr'}`,
          },
        ],
      };
    }

    case 'receivable_ageing': {
      const rows = db.parties
        .filter((p) => p.currentBalance > 0)
        .map((p) => {
          let b0_15 = 0;
          let b16_30 = 0;
          let b31_60 = 0;
          let b60plus = 0;
          let allocated = 0;
          const openBills = db.invoices.filter(
            (i) => i.partyId === p.id && !i.isReturn && isPostedFinancialSale(i) && i.splitPayment.udhar > 0,
          );
          for (const b of openBills) {
            const age = diffDays(b.invoiceDate, today);
            const amt = b.splitPayment.udhar;
            allocated = round2(allocated + amt);
            if (age <= 15) b0_15 = round2(b0_15 + amt);
            else if (age <= 30) b16_30 = round2(b16_30 + amt);
            else if (age <= 60) b31_60 = round2(b31_60 + amt);
            else b60plus = round2(b60plus + amt);
          }
          const remainder = round2(Math.max(0, p.currentBalance - allocated));
          b31_60 = round2(b31_60 + remainder);
          return {
            party: p.name,
            phone: p.phone,
            b0_15,
            b16_30,
            b31_60,
            b60plus,
            total: p.currentBalance,
          };
        })
        .sort((a, b) => b.total - a.total);
      return {
        ...meta,
        columns: [
          { key: 'party', label: 'Customer' },
          { key: 'phone', label: 'Phone' },
          { key: 'b0_15', label: '0–15 Days', align: 'right', format: 'inr' },
          { key: 'b16_30', label: '16–30 Days', align: 'right', format: 'inr' },
          { key: 'b31_60', label: '31–60 Days', align: 'right', format: 'inr' },
          { key: 'b60plus', label: '60+ Days', align: 'right', format: 'inr' },
          { key: 'total', label: 'Total Receivable', align: 'right', format: 'inr' },
        ],
        rows,
        totalsRow: {
          party: `Total (${rows.length})`,
          phone: '',
          b0_15: round2(rows.reduce((s, r) => s + r.b0_15, 0)),
          b16_30: round2(rows.reduce((s, r) => s + r.b16_30, 0)),
          b31_60: round2(rows.reduce((s, r) => s + r.b31_60, 0)),
          b60plus: round2(rows.reduce((s, r) => s + r.b60plus, 0)),
          total: round2(rows.reduce((s, r) => s + r.total, 0)),
        },
        summaryChips: [
          {
            label: 'Total Receivables',
            value: `₹${round2(rows.reduce((s, r) => s + r.total, 0)).toLocaleString('en-IN')}`,
          },
        ],
      };
    }

    case 'payable_ageing': {
      const rows = db.parties
        .filter((p) => p.currentBalance < 0)
        .map((p) => {
          const totalPayable = Math.abs(p.currentBalance);
          let b0_15 = 0;
          let b16_30 = 0;
          let b31_60 = 0;
          let b60plus = 0;
          let allocated = 0;
          const openBills = db.purchases.filter(
            (b) => b.supplierId === p.id && b.docType !== 'purchase_order' && b.grandTotal > b.paidAmount,
          );
          for (const b of openBills) {
            const age = diffDays(b.invoiceDate, today);
            const amt = round2(b.grandTotal - b.paidAmount);
            allocated = round2(allocated + amt);
            if (age <= 15) b0_15 = round2(b0_15 + amt);
            else if (age <= 30) b16_30 = round2(b16_30 + amt);
            else if (age <= 60) b31_60 = round2(b31_60 + amt);
            else b60plus = round2(b60plus + amt);
          }
          const remainder = round2(Math.max(0, totalPayable - allocated));
          b31_60 = round2(b31_60 + remainder);
          return {
            supplier: p.name,
            phone: p.phone,
            b0_15,
            b16_30,
            b31_60,
            b60plus,
            total: totalPayable,
          };
        })
        .sort((a, b) => b.total - a.total);
      return {
        ...meta,
        columns: [
          { key: 'supplier', label: 'Supplier' },
          { key: 'phone', label: 'Phone' },
          { key: 'b0_15', label: '0–15 Days', align: 'right', format: 'inr' },
          { key: 'b16_30', label: '16–30 Days', align: 'right', format: 'inr' },
          { key: 'b31_60', label: '31–60 Days', align: 'right', format: 'inr' },
          { key: 'b60plus', label: '60+ Days', align: 'right', format: 'inr' },
          { key: 'total', label: 'Total Payable', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [
          {
            label: 'Total Payables',
            value: `₹${round2(rows.reduce((s, r) => s + r.total, 0)).toLocaleString('en-IN')}`,
          },
        ],
      };
    }

    case 'all_parties_balance': {
      const rows = db.parties
        .filter((p) => p.id !== 'pty_walkin')
        .map((p) => ({
          name: p.name,
          kind: p.kind.toUpperCase(),
          group: p.groupName || p.segment,
          phone: p.phone,
          opening: p.openingBalance ?? 0,
          balance: Math.abs(p.currentBalance),
          status: p.currentBalance > 0 ? 'Receivable (Dr)' : p.currentBalance < 0 ? 'Payable (Cr)' : 'Settled',
        }));
      return {
        ...meta,
        columns: [
          { key: 'name', label: 'Party Name' },
          { key: 'kind', label: 'Type' },
          { key: 'group', label: 'Group' },
          { key: 'phone', label: 'Phone' },
          { key: 'opening', label: 'Opening Bal', align: 'right', format: 'inr' },
          { key: 'balance', label: 'Current Balance', align: 'right', format: 'inr' },
          { key: 'status', label: 'Nature' },
        ],
        rows,
        summaryChips: [{ label: 'Total Parties', value: String(rows.length) }],
      };
    }

    case 'credit_limit_watch': {
      const rows = db.parties
        .filter((p) => p.creditLimit > 0 && p.currentBalance > 0)
        .map((p) => ({
          name: p.name,
          phone: p.phone,
          limit: p.creditLimit,
          due: p.currentBalance,
          utilPct: round2((p.currentBalance / p.creditLimit) * 100),
          over: round2(Math.max(0, p.currentBalance - p.creditLimit)),
        }))
        .sort((a, b) => b.utilPct - a.utilPct);
      return {
        ...meta,
        columns: [
          { key: 'name', label: 'Customer' },
          { key: 'phone', label: 'Phone' },
          { key: 'limit', label: 'Credit Limit', align: 'right', format: 'inr' },
          { key: 'due', label: 'Current Udhar', align: 'right', format: 'inr' },
          { key: 'utilPct', label: 'Used %', align: 'right', format: 'pct' },
          { key: 'over', label: 'Over Limit', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [{ label: 'Over Credit Limit', value: String(rows.filter((r) => r.over > 0).length) }],
      };
    }

    case 'party_group_summary': {
      const map = new Map<string, { group: string; count: number; receivable: number; payable: number }>();
      for (const p of db.parties) {
        const grp = p.groupName || p.segment || 'General';
        const cur = map.get(grp) ?? { group: grp, count: 0, receivable: 0, payable: 0 };
        cur.count += 1;
        if (p.currentBalance > 0) cur.receivable = round2(cur.receivable + p.currentBalance);
        if (p.currentBalance < 0) cur.payable = round2(cur.payable + Math.abs(p.currentBalance));
        map.set(grp, cur);
      }
      const rows = Array.from(map.values()).map((r) => ({ ...r, net: round2(r.receivable - r.payable) }));
      return {
        ...meta,
        columns: [
          { key: 'group', label: 'Party Group' },
          { key: 'count', label: 'Parties', align: 'right', format: 'num' },
          { key: 'receivable', label: 'Receivable', align: 'right', format: 'inr' },
          { key: 'payable', label: 'Payable', align: 'right', format: 'inr' },
          { key: 'net', label: 'Net Position', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [{ label: 'Groups', value: String(rows.length) }],
      };
    }

    case 'party_reminder_schedule': {
      const rows = db.parties
        .filter((p) => p.kind === 'customer' && (p.currentBalance > 0 || (p.reminderSchedule && p.reminderSchedule !== 'none')))
        .map((p) => ({
          name: p.name,
          phone: p.phone,
          due: p.currentBalance,
          schedule: (p.reminderSchedule || 'none').toUpperCase(),
          nextDate: p.nextReminderDate || '—',
          lastSent: p.lastRemindedAt ? p.lastRemindedAt.slice(0, 10) : 'Never',
        }));
      return {
        ...meta,
        columns: [
          { key: 'name', label: 'Customer' },
          { key: 'phone', label: 'Phone' },
          { key: 'due', label: 'Pending Due', align: 'right', format: 'inr' },
          { key: 'schedule', label: 'Frequency' },
          { key: 'nextDate', label: 'Next Reminder' },
          { key: 'lastSent', label: 'Last Reminded' },
        ],
        rows,
        summaryChips: [{ label: 'Follow-ups', value: String(rows.length) }],
      };
    }

    case 'loyalty_points_report': {
      const ptVal = Math.max(0.1, db.shop.loyaltyPointValue ?? 1);
      const rows = db.parties
        .filter((p) => p.kind === 'customer' && p.id !== 'pty_walkin')
        .map((p) => {
          const earned = db.invoices
            .filter((i) => i.partyId === p.id)
            .reduce((s, i) => s + (i.loyaltyPointsEarned || 0), 0);
          const redeemed = db.invoices
            .filter((i) => i.partyId === p.id)
            .reduce((s, i) => s + (i.loyaltyPointsRedeemed || 0), 0);
          const bal = p.loyaltyPoints ?? 0;
          return {
            name: p.name,
            phone: p.phone,
            earned,
            redeemed,
            balance: bal,
            valueInr: round2(bal * ptVal),
          };
        })
        .sort((a, b) => b.balance - a.balance);
      return {
        ...meta,
        columns: [
          { key: 'name', label: 'Customer' },
          { key: 'phone', label: 'Phone' },
          { key: 'earned', label: 'Earned Pts', align: 'right', format: 'num' },
          { key: 'redeemed', label: 'Redeemed Pts', align: 'right', format: 'num' },
          { key: 'balance', label: 'Available Pts', align: 'right', format: 'num' },
          { key: 'valueInr', label: 'Redeem Value', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [
          {
            label: 'Total Liability Value',
            value: `₹${round2(rows.reduce((s, r) => s + r.valueInr, 0)).toLocaleString('en-IN')}`,
          },
        ],
      };
    }

    case 'party_item_rate_list': {
      const rows: Array<Record<string, string | number>> = [];
      for (const p of db.parties) {
        if (!p.customPrices) continue;
        for (const [itemId, customRate] of Object.entries(p.customPrices)) {
          const it = itemById.get(itemId);
          if (!it) continue;
          rows.push({
            party: p.name,
            group: p.groupName || p.segment,
            item: it.name,
            stdRate: it.wholesalePrice,
            customRate,
          });
        }
      }
      return {
        ...meta,
        columns: [
          { key: 'party', label: 'Party' },
          { key: 'group', label: 'Group' },
          { key: 'item', label: 'Item Name' },
          { key: 'stdRate', label: 'Std Wholesale', align: 'right', format: 'inr' },
          { key: 'customRate', label: 'Party Custom Rate', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [{ label: 'Custom Rates', value: String(rows.length) }],
      };
    }

    // ==================== 4. STOCK & INVENTORY ====================
    case 'stock_summary': {
      const rows = db.items.map((it) => ({
        sku: it.sku,
        name: it.name,
        category: it.category,
        hsn: it.hsnCode,
        qty: it.stockQty,
        unit: it.unit,
        cost: it.unitCost,
        retail: it.retailPrice,
        val: round2(Math.max(0, it.stockQty) * it.unitCost),
      }));
      const totVal = round2(rows.reduce((s, r) => s + r.val, 0));
      return {
        ...meta,
        columns: [
          { key: 'sku', label: 'SKU' },
          { key: 'name', label: 'Item Name' },
          { key: 'category', label: 'Category' },
          { key: 'hsn', label: 'HSN' },
          { key: 'qty', label: 'Stock Qty', align: 'right', format: 'num' },
          { key: 'unit', label: 'Unit' },
          { key: 'cost', label: 'Unit Cost', align: 'right', format: 'inr' },
          { key: 'retail', label: 'Retail Rate', align: 'right', format: 'inr' },
          { key: 'val', label: 'Stock Value', align: 'right', format: 'inr' },
        ],
        rows,
        totalsRow: {
          sku: `Total (${rows.length})`,
          name: '',
          category: '',
          hsn: '',
          qty: round2(rows.reduce((s, r) => s + r.qty, 0)),
          unit: '',
          cost: '',
          retail: '',
          val: totVal,
        },
        summaryChips: [
          { label: 'Total SKUs', value: String(rows.length) },
          { label: 'Stock Value (Cost)', value: `₹${totVal.toLocaleString('en-IN')}` },
        ],
      };
    }

    case 'stock_detail': {
      const soldMap = new Map<string, number>();
      for (const inv of postedSales) {
        for (const l of inv.lineItems) {
          const priQty = round2(l.qty / (l.unitConversionFactor || 1));
          soldMap.set(l.itemId, round2((soldMap.get(l.itemId) ?? 0) + priQty));
        }
      }
      const purMap = new Map<string, number>();
      for (const p of postedPurchases) {
        const sign = p.docType === 'debit_note' ? -1 : 1;
        for (const l of p.items) {
          if (!l.itemId) continue;
          purMap.set(l.itemId, round2((purMap.get(l.itemId) ?? 0) + sign * l.qty));
        }
      }
      const adjMap = new Map<string, number>();
      for (const a of (db.stockAdjustments || []).filter((x) => inRange(x.date))) {
        adjMap.set(a.itemId, round2((adjMap.get(a.itemId) ?? 0) + a.qtyDelta));
      }
      const rows = db.items.map((it) => ({
        name: it.name,
        unit: it.unit,
        purchased: purMap.get(it.id) ?? 0,
        sold: soldMap.get(it.id) ?? 0,
        adjusted: adjMap.get(it.id) ?? 0,
        closing: it.stockQty,
        value: round2(Math.max(0, it.stockQty) * it.unitCost),
      }));
      return {
        ...meta,
        columns: [
          { key: 'name', label: 'Item Name' },
          { key: 'unit', label: 'Unit' },
          { key: 'purchased', label: 'Purchased', align: 'right', format: 'num' },
          { key: 'sold', label: 'Sold', align: 'right', format: 'num' },
          { key: 'adjusted', label: 'Adjusted', align: 'right', format: 'num' },
          { key: 'closing', label: 'Closing Stock', align: 'right', format: 'num' },
          { key: 'value', label: 'Closing Value', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [{ label: 'SKUs Tracked', value: String(rows.length) }],
      };
    }

    case 'item_sales_summary': {
      const map = new Map<
        string,
        { name: string; category: string; unit: string; qty: number; taxable: number; tax: number; total: number }
      >();
      for (const inv of postedSales) {
        const sign = inv.isReturn ? -1 : 1;
        for (const l of inv.lineItems) {
          const cat = itemById.get(l.itemId)?.category || 'General';
          const cur = map.get(l.itemId) ?? {
            name: l.name,
            category: cat,
            unit: l.unit,
            qty: 0,
            taxable: 0,
            tax: 0,
            total: 0,
          };
          cur.qty = round2(cur.qty + l.qty);
          cur.taxable = round2(cur.taxable + sign * l.taxableAmount);
          cur.tax = round2(cur.tax + sign * (l.cgst + l.sgst + l.igst));
          cur.total = round2(cur.total + l.lineTotal);
          map.set(l.itemId, cur);
        }
      }
      const rows = Array.from(map.values())
        .sort((a, b) => b.total - a.total)
        .map((r) => ({ ...r, avgRate: r.qty > 0 ? round2(r.total / r.qty) : 0 }));
      return {
        ...meta,
        columns: [
          { key: 'name', label: 'Item Name' },
          { key: 'category', label: 'Category' },
          { key: 'qty', label: 'Qty Sold', align: 'right', format: 'num' },
          { key: 'unit', label: 'Unit' },
          { key: 'avgRate', label: 'Avg Rate', align: 'right', format: 'inr' },
          { key: 'taxable', label: 'Taxable', align: 'right', format: 'inr' },
          { key: 'tax', label: 'GST', align: 'right', format: 'inr' },
          { key: 'total', label: 'Total Sales', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [{ label: 'Items Sold', value: String(rows.length) }],
      };
    }

    case 'item_purchase_summary': {
      const map = new Map<string, { name: string; unit: string; bills: number; qty: number; total: number }>();
      for (const p of postedPurchases) {
        const sign = p.docType === 'debit_note' ? -1 : 1;
        for (const l of p.items) {
          const key = l.itemId || l.name.toLowerCase();
          const cur = map.get(key) ?? { name: l.name, unit: l.unit, bills: 0, qty: 0, total: 0 };
          cur.bills += 1;
          cur.qty = round2(cur.qty + sign * l.qty);
          cur.total = round2(cur.total + sign * l.lineTotal);
          map.set(key, cur);
        }
      }
      const rows = Array.from(map.values()).map((r) => ({
        ...r,
        avgCost: r.qty > 0 ? round2(r.total / r.qty) : 0,
      }));
      return {
        ...meta,
        columns: [
          { key: 'name', label: 'Item Name' },
          { key: 'bills', label: 'Entries', align: 'right', format: 'num' },
          { key: 'qty', label: 'Qty Purchased', align: 'right', format: 'num' },
          { key: 'unit', label: 'Unit' },
          { key: 'avgCost', label: 'Avg Rate', align: 'right', format: 'inr' },
          { key: 'total', label: 'Purchase Value', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [{ label: 'Items Purchased', value: String(rows.length) }],
      };
    }

    case 'low_stock_summary': {
      const rows = db.items
        .filter((it) => it.stockQty <= it.lowStockThreshold)
        .map((it) => {
          const deficit = round2(Math.max(0, it.lowStockThreshold * 2 - it.stockQty));
          return {
            name: it.name,
            category: it.category,
            stock: it.stockQty,
            threshold: it.lowStockThreshold,
            unit: it.unit,
            deficit,
            estCost: round2(deficit * it.unitCost),
          };
        })
        .sort((a, b) => a.stock - b.stock);
      return {
        ...meta,
        columns: [
          { key: 'name', label: 'Item Name' },
          { key: 'category', label: 'Category' },
          { key: 'stock', label: 'In Stock', align: 'right', format: 'num' },
          { key: 'threshold', label: 'Min Level', align: 'right', format: 'num' },
          { key: 'unit', label: 'Unit' },
          { key: 'deficit', label: 'Suggested Order', align: 'right', format: 'num' },
          { key: 'estCost', label: 'Est. Reorder Cost', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [
          { label: 'Low-Stock Items', value: String(rows.length), tone: rows.length > 0 ? 'negative' : 'positive' },
        ],
      };
    }

    case 'batch_expiry_report': {
      const rows = db.items
        .map((it) => {
          const daysLeft = diffDays(today, it.expiryDate);
          return {
            name: it.name,
            batch: it.batchNo,
            mfg: it.mfgDate || '—',
            expiry: it.expiryDate,
            daysLeft,
            status: daysLeft < 0 ? 'EXPIRED' : daysLeft <= 45 ? 'NEAR EXPIRY' : 'OK',
            qty: it.stockQty,
            val: round2(Math.max(0, it.stockQty) * it.unitCost),
          };
        })
        .sort((a, b) => a.daysLeft - b.daysLeft);
      return {
        ...meta,
        columns: [
          { key: 'name', label: 'Item Name' },
          { key: 'batch', label: 'Batch #' },
          { key: 'mfg', label: 'Mfg Date' },
          { key: 'expiry', label: 'Expiry Date' },
          { key: 'daysLeft', label: 'Days Left', align: 'right', format: 'num' },
          { key: 'status', label: 'Status' },
          { key: 'qty', label: 'Stock', align: 'right', format: 'num' },
          { key: 'val', label: 'Value at Risk', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [
          { label: 'Expired / <45d', value: String(rows.filter((r) => r.daysLeft <= 45).length), tone: 'negative' },
        ],
      };
    }

    case 'stock_valuation': {
      const rows = db.items.map((it) => {
        const qty = Math.max(0, it.stockQty);
        const costVal = round2(qty * it.unitCost);
        const retailVal = round2(qty * it.retailPrice);
        const mrpVal = round2(qty * it.mrp);
        return {
          name: it.name,
          qty,
          unit: it.unit,
          costVal,
          retailVal,
          mrpVal,
          potProfit: round2(retailVal - costVal),
        };
      });
      const totCost = round2(rows.reduce((s, r) => s + r.costVal, 0));
      const totRetail = round2(rows.reduce((s, r) => s + r.retailVal, 0));
      return {
        ...meta,
        columns: [
          { key: 'name', label: 'Item Name' },
          { key: 'qty', label: 'Qty', align: 'right', format: 'num' },
          { key: 'unit', label: 'Unit' },
          { key: 'costVal', label: 'Cost Value', align: 'right', format: 'inr' },
          { key: 'retailVal', label: 'Retail Sale Value', align: 'right', format: 'inr' },
          { key: 'mrpVal', label: 'MRP Value', align: 'right', format: 'inr' },
          { key: 'potProfit', label: 'Est. Margin', align: 'right', format: 'inr' },
        ],
        rows,
        totalsRow: {
          name: 'Total Stock Valuation',
          qty: '',
          unit: '',
          costVal: totCost,
          retailVal: totRetail,
          mrpVal: round2(rows.reduce((s, r) => s + r.mrpVal, 0)),
          potProfit: round2(totRetail - totCost),
        },
        summaryChips: [
          { label: 'Cost Valuation', value: `₹${totCost.toLocaleString('en-IN')}` },
          { label: 'Retail Valuation', value: `₹${totRetail.toLocaleString('en-IN')}`, tone: 'positive' },
        ],
      };
    }

    case 'godown_stock_summary': {
      const godowns = db.godowns || [];
      const cols: ReportColumn[] = [
        { key: 'name', label: 'Item Name' },
        { key: 'unit', label: 'Unit' },
        ...godowns.map((g) => ({ key: `g_${g.id}`, label: g.code || g.name, align: 'right' as const, format: 'num' as const })),
        { key: 'total', label: 'Total Stock', align: 'right', format: 'num' },
      ];
      const rows = db.items.map((it) => {
        const row: Record<string, string | number> = { name: it.name, unit: it.unit, total: it.stockQty };
        for (const g of godowns) {
          row[`g_${g.id}`] = it.godownStock?.[g.id] ?? 0;
        }
        return row;
      });
      return {
        ...meta,
        columns: cols,
        rows,
        summaryChips: [{ label: 'Godowns', value: String(godowns.length) }],
      };
    }

    case 'stock_adjustment_log': {
      const rows = (db.stockAdjustments || [])
        .filter((a) => inRange(a.date))
        .map((a) => ({
          date: a.date,
          item: a.itemName,
          godown: a.godownName,
          reason: a.reason.toUpperCase(),
          delta: a.qtyDelta,
          prev: a.prevQty,
          next: a.newQty,
          note: a.note,
        }));
      return {
        ...meta,
        columns: [
          { key: 'date', label: 'Date' },
          { key: 'item', label: 'Item' },
          { key: 'godown', label: 'Godown' },
          { key: 'reason', label: 'Reason' },
          { key: 'delta', label: 'Qty Delta', align: 'right', format: 'num' },
          { key: 'prev', label: 'Before', align: 'right', format: 'num' },
          { key: 'next', label: 'After', align: 'right', format: 'num' },
          { key: 'note', label: 'Note' },
        ],
        rows,
        summaryChips: [{ label: 'Adjustments', value: String(rows.length) }],
      };
    }

    case 'stock_transfer_log': {
      const rows = (db.stockTransfers || [])
        .filter((t) => inRange(t.date))
        .map((t) => ({
          date: t.date,
          item: t.itemName,
          from: t.fromGodownName,
          to: t.toGodownName,
          qty: t.qty,
          unit: t.unit,
          note: t.note,
        }));
      return {
        ...meta,
        columns: [
          { key: 'date', label: 'Date' },
          { key: 'item', label: 'Item' },
          { key: 'from', label: 'From Godown' },
          { key: 'to', label: 'To Godown' },
          { key: 'qty', label: 'Qty Moved', align: 'right', format: 'num' },
          { key: 'unit', label: 'Unit' },
          { key: 'note', label: 'Note' },
        ],
        rows,
        summaryChips: [{ label: 'Transfers', value: String(rows.length) }],
      };
    }

    case 'manufacturing_bom_report': {
      const rows = (db.productionEntries || [])
        .filter((p) => inRange(p.date))
        .map((p) => ({
          date: p.date,
          recipe: p.recipeName,
          finished: p.finishedItemName,
          batches: p.batchesProduced,
          output: p.outputQtyProduced,
          unit: p.outputUnit,
          rmCost: p.rawMaterialCost,
          overhead: p.overheadCost,
          unitCost: p.unitCostProduced,
        }));
      return {
        ...meta,
        columns: [
          { key: 'date', label: 'Date' },
          { key: 'recipe', label: 'BOM Recipe' },
          { key: 'finished', label: 'Finished Good' },
          { key: 'batches', label: 'Batches', align: 'right', format: 'num' },
          { key: 'output', label: 'Output Qty', align: 'right', format: 'num' },
          { key: 'unit', label: 'Unit' },
          { key: 'rmCost', label: 'RM Cost', align: 'right', format: 'inr' },
          { key: 'overhead', label: 'Overhead', align: 'right', format: 'inr' },
          { key: 'unitCost', label: 'Unit Cost', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [{ label: 'Production Runs', value: String(rows.length) }],
      };
    }

    case 'serial_imei_register': {
      const rows: Array<Record<string, string | number>> = [];
      for (const it of db.items) {
        if (!it.serialNumbers || it.serialNumbers.length === 0) continue;
        for (const sn of it.serialNumbers) {
          rows.push({
            item: it.name,
            batch: it.batchNo,
            serialNo: sn,
            cost: it.unitCost,
            retail: it.retailPrice,
          });
        }
      }
      return {
        ...meta,
        columns: [
          { key: 'item', label: 'Item Name' },
          { key: 'batch', label: 'Batch #' },
          { key: 'serialNo', label: 'Serial / IMEI #' },
          { key: 'cost', label: 'Unit Cost', align: 'right', format: 'inr' },
          { key: 'retail', label: 'Retail Price', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [{ label: 'Tracked Serials', value: String(rows.length) }],
      };
    }

    // ==================== 5. GST & TAX ====================
    case 'gstr1_summary': {
      const rows = postedSales.map((inv) => ({
        invNo: inv.invoiceNumber,
        date: inv.invoiceDate,
        supply: inv.partyGstin && inv.partyGstin.trim().length === 15 ? 'B2B' : 'B2C',
        party: inv.partyName,
        gstin: inv.partyGstin || 'Unregistered',
        taxable: inv.subtotal,
        cgst: inv.cgstTotal,
        sgst: inv.sgstTotal,
        igst: inv.igstTotal,
        total: inv.grandTotal,
      }));
      return {
        ...meta,
        columns: [
          { key: 'invNo', label: 'Invoice #' },
          { key: 'date', label: 'Date' },
          { key: 'supply', label: 'Type' },
          { key: 'party', label: 'Party' },
          { key: 'gstin', label: 'GSTIN' },
          { key: 'taxable', label: 'Taxable', align: 'right', format: 'inr' },
          { key: 'cgst', label: 'CGST', align: 'right', format: 'inr' },
          { key: 'sgst', label: 'SGST', align: 'right', format: 'inr' },
          { key: 'igst', label: 'IGST', align: 'right', format: 'inr' },
          { key: 'total', label: 'Invoice Value', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [
          { label: 'B2B Bills', value: String(rows.filter((r) => r.supply === 'B2B').length) },
          { label: 'B2C Bills', value: String(rows.filter((r) => r.supply === 'B2C').length) },
        ],
      };
    }

    case 'gstr2_purchase_tax': {
      const rows = postedPurchases.map((p) => {
        const sign = p.docType === 'debit_note' ? -1 : 1;
        const taxable = round2(sign * p.items.reduce((s, l) => s + l.qty * l.purchaseRate, 0));
        const itc = round2(
          sign * p.items.reduce((s, l) => s + round2(l.qty * l.purchaseRate * (l.gstRate / 100)), 0),
        );
        return {
          billNo: p.invoiceNumber,
          date: p.invoiceDate,
          supplier: p.supplierName,
          gstin: p.supplierGstin || 'Unregistered',
          taxable,
          itc,
          total: round2(sign * p.grandTotal),
        };
      });
      const totItc = round2(rows.reduce((s, r) => s + r.itc, 0));
      return {
        ...meta,
        columns: [
          { key: 'billNo', label: 'Supplier Bill #' },
          { key: 'date', label: 'Date' },
          { key: 'supplier', label: 'Supplier' },
          { key: 'gstin', label: 'Supplier GSTIN' },
          { key: 'taxable', label: 'Taxable Value', align: 'right', format: 'inr' },
          { key: 'itc', label: 'Input GST (ITC)', align: 'right', format: 'inr' },
          { key: 'total', label: 'Bill Total', align: 'right', format: 'inr' },
        ],
        rows,
        totalsRow: {
          billNo: `Total (${rows.length})`,
          date: '',
          supplier: '',
          gstin: '',
          taxable: round2(rows.reduce((s, r) => s + r.taxable, 0)),
          itc: totItc,
          total: round2(rows.reduce((s, r) => s + r.total, 0)),
        },
        summaryChips: [{ label: 'Eligible Purchase ITC', value: `₹${totItc.toLocaleString('en-IN')}`, tone: 'positive' }],
      };
    }

    case 'gstr3b_summary': {
      const outputTax = round2(postedSales.reduce((s, i) => s + i.taxTotal, 0));
      const purItc = round2(
        postedPurchases.reduce((s, p) => {
          const sign = p.docType === 'debit_note' ? -1 : 1;
          return (
            s +
            sign * p.items.reduce((ls, l) => ls + round2(l.qty * l.purchaseRate * (l.gstRate / 100)), 0)
          );
        }, 0),
      );
      const expItc = round2(
        (db.accountingEntries || [])
          .filter((e) => e.entryType === 'expense' && e.isGstEligible && inRange(e.date))
          .reduce((s, e) => s + e.gstAmount, 0),
      );
      const netPayable = round2(Math.max(0, outputTax - (purItc + expItc)));
      const rows = [
        { section: '3.1(a) Outward Taxable Supplies (Sales Output GST)', taxable: round2(postedSales.reduce((s, i) => s + i.subtotal, 0)), tax: outputTax },
        { section: '4(A)(5) Eligible ITC from Purchases', taxable: round2(postedPurchases.reduce((s, p) => s + p.grandTotal, 0)), tax: -purItc },
        { section: '4(A)(5) Eligible ITC from GST Shop Expenses', taxable: 0, tax: -expItc },
        { section: '6.1 Net GST Payable in Cash / Ledger', taxable: 0, tax: netPayable },
      ];
      return {
        ...meta,
        columns: [
          { key: 'section', label: 'GSTR-3B Section' },
          { key: 'taxable', label: 'Taxable Turnover', align: 'right', format: 'inr' },
          { key: 'tax', label: 'Tax / Credit (₹)', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [
          { label: 'Output GST', value: `₹${outputTax.toLocaleString('en-IN')}` },
          { label: 'Total ITC', value: `₹${round2(purItc + expItc).toLocaleString('en-IN')}`, tone: 'positive' },
          { label: 'Net Payable', value: `₹${netPayable.toLocaleString('en-IN')}` },
        ],
      };
    }

    case 'hsn_sales_summary': {
      const map = new Map<
        string,
        { hsn: string; rate: number; qty: number; taxable: number; cgst: number; sgst: number; igst: number; total: number }
      >();
      for (const inv of postedSales) {
        const sign = inv.isReturn ? -1 : 1;
        for (const l of inv.lineItems) {
          const key = `${l.hsnCode}_${l.gstRate}`;
          const cur = map.get(key) ?? {
            hsn: l.hsnCode || '2106',
            rate: l.gstRate,
            qty: 0,
            taxable: 0,
            cgst: 0,
            sgst: 0,
            igst: 0,
            total: 0,
          };
          cur.qty = round2(cur.qty + l.qty);
          cur.taxable = round2(cur.taxable + sign * l.taxableAmount);
          cur.cgst = round2(cur.cgst + sign * l.cgst);
          cur.sgst = round2(cur.sgst + sign * l.sgst);
          cur.igst = round2(cur.igst + sign * l.igst);
          cur.total = round2(cur.total + l.lineTotal);
          map.set(key, cur);
        }
      }
      const rows = Array.from(map.values());
      return {
        ...meta,
        columns: [
          { key: 'hsn', label: 'HSN Code' },
          { key: 'rate', label: 'GST %', align: 'right', format: 'pct' },
          { key: 'qty', label: 'Total Qty', align: 'right', format: 'num' },
          { key: 'taxable', label: 'Taxable', align: 'right', format: 'inr' },
          { key: 'cgst', label: 'CGST', align: 'right', format: 'inr' },
          { key: 'sgst', label: 'SGST', align: 'right', format: 'inr' },
          { key: 'igst', label: 'IGST', align: 'right', format: 'inr' },
          { key: 'total', label: 'Total Value', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [{ label: 'Unique HSN Codes', value: String(rows.length) }],
      };
    }

    case 'gst_rate_slab_summary': {
      const map = new Map<number, { slab: string; lines: number; taxable: number; cgst: number; sgst: number; igst: number; total: number }>();
      for (const inv of postedSales) {
        const sign = inv.isReturn ? -1 : 1;
        for (const l of inv.lineItems) {
          const cur = map.get(l.gstRate) ?? {
            slab: `${l.gstRate}% GST`,
            lines: 0,
            taxable: 0,
            cgst: 0,
            sgst: 0,
            igst: 0,
            total: 0,
          };
          cur.lines += 1;
          cur.taxable = round2(cur.taxable + sign * l.taxableAmount);
          cur.cgst = round2(cur.cgst + sign * l.cgst);
          cur.sgst = round2(cur.sgst + sign * l.sgst);
          cur.igst = round2(cur.igst + sign * l.igst);
          cur.total = round2(cur.total + l.lineTotal);
          map.set(l.gstRate, cur);
        }
      }
      const rows = Array.from(map.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, v]) => v);
      return {
        ...meta,
        columns: [
          { key: 'slab', label: 'GST Slab' },
          { key: 'lines', label: 'Line Items', align: 'right', format: 'num' },
          { key: 'taxable', label: 'Taxable', align: 'right', format: 'inr' },
          { key: 'cgst', label: 'CGST', align: 'right', format: 'inr' },
          { key: 'sgst', label: 'SGST', align: 'right', format: 'inr' },
          { key: 'igst', label: 'IGST', align: 'right', format: 'inr' },
          { key: 'total', label: 'Gross Total', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [{ label: 'Active Slabs', value: String(rows.length) }],
      };
    }

    // ==================== 6. ACCOUNTING & CASH ====================
    case 'cash_bank_ledger': {
      const stmt = computeFinancialStatements(db, fromDate, toDate);
      const rows = stmt.accountBalances.map((b) => ({
        name: b.account.name,
        type: b.account.type.toUpperCase(),
        opening: b.account.openingBalance,
        inflow: b.inflow,
        outflow: b.outflow,
        current: b.currentBalance,
      }));
      return {
        ...meta,
        columns: [
          { key: 'name', label: 'Account Name' },
          { key: 'type', label: 'Type' },
          { key: 'opening', label: 'Opening', align: 'right', format: 'inr' },
          { key: 'inflow', label: 'Inflow', align: 'right', format: 'inr' },
          { key: 'outflow', label: 'Outflow', align: 'right', format: 'inr' },
          { key: 'current', label: 'Current Balance', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [
          { label: 'Cash in Hand', value: `₹${stmt.totalCashInHand.toLocaleString('en-IN')}` },
          { label: 'Bank Total', value: `₹${stmt.totalBankBalance.toLocaleString('en-IN')}` },
        ],
      };
    }

    case 'expense_category_report': {
      const map = new Map<
        string,
        { category: string; count: number; gstType: string; taxable: number; gst: number; total: number }
      >();
      for (const e of (db.accountingEntries || []).filter((x) => x.entryType === 'expense' && inRange(x.date))) {
        const cur = map.get(e.category) ?? {
          category: e.category,
          count: 0,
          gstType: e.isGstEligible ? 'GST Eligible' : 'Non-GST',
          taxable: 0,
          gst: 0,
          total: 0,
        };
        cur.count += 1;
        cur.taxable = round2(cur.taxable + e.taxableAmount);
        cur.gst = round2(cur.gst + e.gstAmount);
        cur.total = round2(cur.total + e.amount);
        map.set(e.category, cur);
      }
      const rows = Array.from(map.values()).sort((a, b) => b.total - a.total);
      return {
        ...meta,
        columns: [
          { key: 'category', label: 'Expense Head' },
          { key: 'gstType', label: 'Tax Head' },
          { key: 'count', label: 'Entries', align: 'right', format: 'num' },
          { key: 'taxable', label: 'Taxable', align: 'right', format: 'inr' },
          { key: 'gst', label: 'Input GST', align: 'right', format: 'inr' },
          { key: 'total', label: 'Total Paid', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [
          {
            label: 'Total Expenses',
            value: `₹${round2(rows.reduce((s, r) => s + r.total, 0)).toLocaleString('en-IN')}`,
            tone: 'negative',
          },
        ],
      };
    }

    case 'other_income_report': {
      const rows = (db.accountingEntries || [])
        .filter((x) => x.entryType === 'other_income' && inRange(x.date))
        .map((e) => ({
          date: e.date,
          category: e.category,
          title: e.title,
          source: e.vendorOrSource || '—',
          account: e.accountName,
          taxable: e.taxableAmount,
          total: e.amount,
        }));
      return {
        ...meta,
        columns: [
          { key: 'date', label: 'Date' },
          { key: 'category', label: 'Income Head' },
          { key: 'title', label: 'Title' },
          { key: 'source', label: 'Source' },
          { key: 'account', label: 'Credited To' },
          { key: 'taxable', label: 'Net Income', align: 'right', format: 'inr' },
          { key: 'total', label: 'Total Received', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [
          {
            label: 'Other Income Total',
            value: `₹${round2(rows.reduce((s, r) => s + r.total, 0)).toLocaleString('en-IN')}`,
            tone: 'positive',
          },
        ],
      };
    }

    case 'cheque_clearance_report': {
      const rows = (db.cheques || [])
        .filter((c) => inRange(c.issueDate))
        .map((c) => ({
          date: c.issueDate,
          dir: c.direction.toUpperCase(),
          chequeNo: `#${c.chequeNo}`,
          party: c.partyName,
          bank: c.bankName,
          status: c.status.toUpperCase(),
          clearedDate: c.clearedDate || '—',
          amount: c.amount,
        }));
      return {
        ...meta,
        columns: [
          { key: 'date', label: 'Issue Date' },
          { key: 'dir', label: 'Direction' },
          { key: 'chequeNo', label: 'Cheque #' },
          { key: 'party', label: 'Party' },
          { key: 'bank', label: 'Bank' },
          { key: 'status', label: 'Status' },
          { key: 'clearedDate', label: 'Cleared On' },
          { key: 'amount', label: 'Amount', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [
          { label: 'Pending', value: String(rows.filter((r) => r.status === 'PENDING').length) },
        ],
      };
    }

    case 'profit_loss_statement': {
      const stmt = computeFinancialStatements(db, fromDate, toDate);
      const rows: Array<Record<string, string | number>> = [
        { head: 'Gross Sales (Taxable)', group: 'Revenue', amount: stmt.pnl.grossSales },
        { head: 'Less: Sales Returns / Credit Notes', group: 'Revenue', amount: -stmt.pnl.salesReturns },
        { head: 'Less: Cost of Goods Sold (COGS)', group: 'Direct Cost', amount: -stmt.pnl.cogs },
        { head: `Gross Profit (${stmt.pnl.grossMarginPct}%)`, group: 'Trading Profit', amount: stmt.pnl.grossProfit },
        ...stmt.pnl.otherIncomeByCategory.map((c) => ({
          head: `Other Income: ${c.category}`,
          group: 'Indirect Income',
          amount: c.amount,
        })),
        ...stmt.pnl.expensesByCategory.map((c) => ({
          head: `Expense: ${c.category}`,
          group: 'Indirect Expense',
          amount: -c.amount,
        })),
        { head: 'Net Profit / (Loss)', group: 'Bottom Line', amount: stmt.pnl.netProfit },
      ];
      return {
        ...meta,
        columns: [
          { key: 'head', label: 'Account Head' },
          { key: 'group', label: 'Section' },
          { key: 'amount', label: 'Amount', align: 'right', format: 'inr' },
        ],
        rows,
        summaryChips: [
          {
            label: 'Net Profit',
            value: `₹${stmt.pnl.netProfit.toLocaleString('en-IN')}`,
            tone: stmt.pnl.netProfit >= 0 ? 'positive' : 'negative',
          },
        ],
      };
    }

    case 'balance_sheet_trial':
    default: {
      const stmt = computeFinancialStatements(db, fromDate, toDate);
      return {
        ...meta,
        columns: [
          { key: 'ledgerName', label: 'Ledger Account' },
          { key: 'group', label: 'Group' },
          { key: 'debit', label: 'Debit / Asset (₹)', align: 'right', format: 'inr' },
          { key: 'credit', label: 'Credit / Liability (₹)', align: 'right', format: 'inr' },
        ],
        rows: stmt.trialBalance.rows.map((r) => ({ ...r })),
        totalsRow: {
          ledgerName: 'Total (Balanced)',
          group: '',
          debit: stmt.trialBalance.totalDebit,
          credit: stmt.trialBalance.totalCredit,
        },
        summaryChips: [
          { label: 'Total Debit', value: `₹${stmt.trialBalance.totalDebit.toLocaleString('en-IN')}` },
          { label: 'Total Credit', value: `₹${stmt.trialBalance.totalCredit.toLocaleString('en-IN')}` },
        ],
      };
    }
  }
}
