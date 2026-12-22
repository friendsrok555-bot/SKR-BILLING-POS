import { PosDatabase } from '../types/pos';
import { isPostedFinancialSale } from '../contexts/PosStoreContext';
import { round2 } from './posMath';

function escapeXml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toTallyDate(isoDate: string): string {
  const clean = (isoDate || '').slice(0, 10).replace(/-/g, '');
  return /^\d{8}$/.test(clean) ? clean : new Date().toISOString().slice(0, 10).replace(/-/g, '');
}

export interface TallyExportStats {
  ledgerCount: number;
  salesVoucherCount: number;
  purchaseVoucherCount: number;
  receiptPaymentCount: number;
  expenseVoucherCount: number;
  totalVouchers: number;
}

export function buildTallyXml(
  dbState: PosDatabase,
  options?: { fromDate?: string; toDate?: string; companyName?: string },
): { xml: string; stats: TallyExportStats } {
  const fromDate = options?.fromDate || '2000-01-01';
  const toDate = options?.toDate || '2099-12-31';
  const companyName = escapeXml(options?.companyName || dbState.shop.name || 'KiranaSetu Store');

  const ledgerMsgs: string[] = [];
  const voucherMsgs: string[] = [];

  const coreLedgers: Array<{ name: string; parent: string }> = [
    { name: 'Cash', parent: 'Cash-in-Hand' },
    { name: 'Bank Account', parent: 'Bank Accounts' },
    { name: 'UPI Clearing A/c', parent: 'Bank Accounts' },
    { name: 'Card Settlement A/c', parent: 'Bank Accounts' },
    { name: 'Sales Accounts (GST)', parent: 'Sales Accounts' },
    { name: 'Purchase Accounts', parent: 'Purchase Accounts' },
    { name: 'CGST Output', parent: 'Duties & Taxes' },
    { name: 'SGST Output', parent: 'Duties & Taxes' },
    { name: 'IGST Output', parent: 'Duties & Taxes' },
    { name: 'Input GST Tax Credit', parent: 'Duties & Taxes' },
    { name: 'Round Off', parent: 'Indirect Expenses' },
    { name: 'Shop Operating Expenses', parent: 'Indirect Expenses' },
    { name: 'Other Business Income', parent: 'Indirect Incomes' },
  ];

  for (const lg of coreLedgers) {
    ledgerMsgs.push(`
      <TALLYMESSAGE xmlns:UDF="TallyUDF">
        <LEDGER NAME="${escapeXml(lg.name)}" ACTION="Create">
          <NAME.LIST><NAME>${escapeXml(lg.name)}</NAME></NAME.LIST>
          <PARENT>${escapeXml(lg.parent)}</PARENT>
          <ISBILLWISEON>No</ISBILLWISEON>
        </LEDGER>
      </TALLYMESSAGE>`);
  }

  for (const p of dbState.parties) {
    const parent = p.kind === 'supplier' ? 'Sundry Creditors' : 'Sundry Debtors';
    const ob = round2(p.openingBalance || 0);
    // In Tally, Debit balance is negative, Credit balance is positive in OpeningBalance tag
    const tallyOb = p.kind === 'supplier' ? Math.abs(ob) : -Math.abs(ob);
    ledgerMsgs.push(`
      <TALLYMESSAGE xmlns:UDF="TallyUDF">
        <LEDGER NAME="${escapeXml(p.name)}" ACTION="Create">
          <NAME.LIST><NAME>${escapeXml(p.name)}</NAME></NAME.LIST>
          <PARENT>${parent}</PARENT>
          <ISBILLWISEON>Yes</ISBILLWISEON>
          <PARTYGSTIN>${escapeXml(p.gstin || '')}</PARTYGSTIN>
          <LEDSTATENAME>${escapeXml(dbState.shop.stateName || 'Maharashtra')}</LEDSTATENAME>
          ${ob !== 0 ? `<OPENINGBALANCE>${tallyOb.toFixed(2)}</OPENINGBALANCE>` : ''}
        </LEDGER>
      </TALLYMESSAGE>`);
  }

  let salesVoucherCount = 0;
  let purchaseVoucherCount = 0;
  let receiptPaymentCount = 0;
  let expenseVoucherCount = 0;

  // Sales & Credit Notes
  for (const inv of dbState.invoices) {
    if (!isPostedFinancialSale(inv)) continue;
    if (inv.invoiceDate < fromDate || inv.invoiceDate > toDate) continue;

    const isCreditNote = inv.docType === 'credit_note' || inv.isReturn;
    const vchType = isCreditNote ? 'Credit Note' : 'Sales';
    const dt = toTallyDate(inv.invoiceDate);
    const total = Math.abs(round2(inv.grandTotal));
    const taxable = Math.abs(round2(inv.subtotal - inv.billDiscountAmount));
    const cgst = Math.abs(round2(inv.cgstTotal));
    const sgst = Math.abs(round2(inv.sgstTotal));
    const igst = Math.abs(round2(inv.igstTotal));
    const roundDiff = round2(total - (taxable + cgst + sgst + igst));

    const partyAmt = isCreditNote ? total : -total;
    const salesAmt = isCreditNote ? -taxable : taxable;

    const ledgerEntries: string[] = [
      `<ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>${escapeXml(inv.partyName)}</LEDGERNAME>
        <ISDEEMEDPOSITIVE>${isCreditNote ? 'No' : 'Yes'}</ISDEEMEDPOSITIVE>
        <AMOUNT>${partyAmt.toFixed(2)}</AMOUNT>
      </ALLLEDGERENTRIES.LIST>`,
      `<ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Sales Accounts (GST)</LEDGERNAME>
        <ISDEEMEDPOSITIVE>${isCreditNote ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
        <AMOUNT>${salesAmt.toFixed(2)}</AMOUNT>
      </ALLLEDGERENTRIES.LIST>`,
    ];

    if (cgst > 0) {
      ledgerEntries.push(`<ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>CGST Output</LEDGERNAME>
        <ISDEEMEDPOSITIVE>${isCreditNote ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
        <AMOUNT>${(isCreditNote ? -cgst : cgst).toFixed(2)}</AMOUNT>
      </ALLLEDGERENTRIES.LIST>`);
    }
    if (sgst > 0) {
      ledgerEntries.push(`<ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>SGST Output</LEDGERNAME>
        <ISDEEMEDPOSITIVE>${isCreditNote ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
        <AMOUNT>${(isCreditNote ? -sgst : sgst).toFixed(2)}</AMOUNT>
      </ALLLEDGERENTRIES.LIST>`);
    }
    if (igst > 0) {
      ledgerEntries.push(`<ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>IGST Output</LEDGERNAME>
        <ISDEEMEDPOSITIVE>${isCreditNote ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
        <AMOUNT>${(isCreditNote ? -igst : igst).toFixed(2)}</AMOUNT>
      </ALLLEDGERENTRIES.LIST>`);
    }
    if (Math.abs(roundDiff) >= 0.01) {
      ledgerEntries.push(`<ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Round Off</LEDGERNAME>
        <ISDEEMEDPOSITIVE>${roundDiff < 0 ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
        <AMOUNT>${(isCreditNote ? -roundDiff : roundDiff).toFixed(2)}</AMOUNT>
      </ALLLEDGERENTRIES.LIST>`);
    }

    voucherMsgs.push(`
      <TALLYMESSAGE xmlns:UDF="TallyUDF">
        <VOUCHER VCHTYPE="${vchType}" ACTION="Create">
          <DATE>${dt}</DATE>
          <VOUCHERTYPENAME>${vchType}</VOUCHERTYPENAME>
          <VOUCHERNUMBER>${escapeXml(inv.invoiceNumber)}</VOUCHERNUMBER>
          <PARTYLEDGERNAME>${escapeXml(inv.partyName)}</PARTYLEDGERNAME>
          <NARRATION>POS ${escapeXml(inv.invoiceNumber)} (${inv.lineItems.length} items)</NARRATION>
          ${ledgerEntries.join('\n')}
        </VOUCHER>
      </TALLYMESSAGE>`);
    salesVoucherCount += 1;
  }

  // Purchase Bills & Debit Notes
  for (const pur of dbState.purchases) {
    if (pur.docType === 'purchase_order') continue;
    if (pur.invoiceDate < fromDate || pur.invoiceDate > toDate) continue;
    const isDebitNote = pur.docType === 'debit_note';
    const vchType = isDebitNote ? 'Debit Note' : 'Purchase';
    const total = Math.abs(round2(pur.grandTotal));
    const dt = toTallyDate(pur.invoiceDate);

    voucherMsgs.push(`
      <TALLYMESSAGE xmlns:UDF="TallyUDF">
        <VOUCHER VCHTYPE="${vchType}" ACTION="Create">
          <DATE>${dt}</DATE>
          <VOUCHERTYPENAME>${vchType}</VOUCHERTYPENAME>
          <VOUCHERNUMBER>${escapeXml(pur.invoiceNumber)}</VOUCHERNUMBER>
          <PARTYLEDGERNAME>${escapeXml(pur.supplierName)}</PARTYLEDGERNAME>
          <NARRATION>${vchType} from ${escapeXml(pur.supplierName)}</NARRATION>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${escapeXml(pur.supplierName)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${isDebitNote ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
            <AMOUNT>${(isDebitNote ? -total : total).toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>Purchase Accounts</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${isDebitNote ? 'No' : 'Yes'}</ISDEEMEDPOSITIVE>
            <AMOUNT>${(isDebitNote ? total : -total).toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
        </VOUCHER>
      </TALLYMESSAGE>`);
    purchaseVoucherCount += 1;
  }

  // Receipts & Payments from Khata
  for (const txn of dbState.khataTxns) {
    if (txn.type !== 'payment_in' && txn.type !== 'payment_out') continue;
    if (txn.date < fromDate || txn.date > toDate) continue;
    const isReceipt = txn.type === 'payment_in';
    const vchType = isReceipt ? 'Receipt' : 'Payment';
    const amt = Math.abs(round2(txn.amount));
    const modeLedger =
      txn.mode === 'cash'
        ? 'Cash'
        : txn.mode === 'upi'
          ? 'UPI Clearing A/c'
          : txn.mode === 'card'
            ? 'Card Settlement A/c'
            : 'Bank Account';

    voucherMsgs.push(`
      <TALLYMESSAGE xmlns:UDF="TallyUDF">
        <VOUCHER VCHTYPE="${vchType}" ACTION="Create">
          <DATE>${toTallyDate(txn.date)}</DATE>
          <VOUCHERTYPENAME>${vchType}</VOUCHERTYPENAME>
          <VOUCHERNUMBER>${escapeXml(txn.id)}</VOUCHERNUMBER>
          <PARTYLEDGERNAME>${escapeXml(txn.partyName)}</PARTYLEDGERNAME>
          <NARRATION>${escapeXml(txn.note || vchType)}</NARRATION>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${escapeXml(modeLedger)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${isReceipt ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
            <AMOUNT>${(isReceipt ? -amt : amt).toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${escapeXml(txn.partyName)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${isReceipt ? 'No' : 'Yes'}</ISDEEMEDPOSITIVE>
            <AMOUNT>${(isReceipt ? amt : -amt).toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
        </VOUCHER>
      </TALLYMESSAGE>`);
    receiptPaymentCount += 1;
  }

  // Operating Expenses & Other Income
  for (const ent of dbState.accountingEntries || []) {
    if (ent.date < fromDate || ent.date > toDate) continue;
    const isExpense = ent.entryType === 'expense';
    const vchType = isExpense ? 'Payment' : 'Receipt';
    const amt = Math.abs(round2(ent.amount));
    const cashOrBank = ent.paymentMode === 'cash' ? 'Cash' : 'Bank Account';
    const headLedger = isExpense ? 'Shop Operating Expenses' : 'Other Business Income';

    voucherMsgs.push(`
      <TALLYMESSAGE xmlns:UDF="TallyUDF">
        <VOUCHER VCHTYPE="${vchType}" ACTION="Create">
          <DATE>${toTallyDate(ent.date)}</DATE>
          <VOUCHERTYPENAME>${vchType}</VOUCHERTYPENAME>
          <VOUCHERNUMBER>${escapeXml(ent.billRef || ent.id)}</VOUCHERNUMBER>
          <NARRATION>${escapeXml(`${ent.category}: ${ent.title}`)}</NARRATION>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${headLedger}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${isExpense ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
            <AMOUNT>${(isExpense ? -amt : amt).toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${cashOrBank}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${isExpense ? 'No' : 'Yes'}</ISDEEMEDPOSITIVE>
            <AMOUNT>${(isExpense ? amt : -amt).toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
        </VOUCHER>
      </TALLYMESSAGE>`);
    expenseVoucherCount += 1;
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Import Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>All Masters</REPORTNAME>
        <STATICVARIABLES>
          <SVCURRENTCOMPANY>${companyName}</SVCURRENTCOMPANY>
        </STATICVARIABLES>
      </REQUESTDESC>
      <REQUESTDATA>
        ${ledgerMsgs.join('\n')}
        ${voucherMsgs.join('\n')}
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;

  return {
    xml,
    stats: {
      ledgerCount: coreLedgers.length + dbState.parties.length,
      salesVoucherCount,
      purchaseVoucherCount,
      receiptPaymentCount,
      expenseVoucherCount,
      totalVouchers:
        salesVoucherCount + purchaseVoucherCount + receiptPaymentCount + expenseVoucherCount,
    },
  };
}
