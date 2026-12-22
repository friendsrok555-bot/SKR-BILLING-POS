import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import { KhataTransaction, Party, PosInvoice, PurchaseRecord, ShopSettings } from '../types/pos';
import { buildUpiUri, getPaidAmountFromSplit, round2, todayISO } from './posMath';

interface LedgerRow {
  date: string;
  ref: string;
  particulars: string;
  debit: number; // increases receivable / decreases payable
  credit: number; // reduces receivable / payment in
  balance: number;
}

function fmtPdfINR(val: number): string {
  const safe = Number.isFinite(val) ? val : 0;
  return `Rs. ${safe.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export async function generatePartyStatementPdf(params: {
  party: Party;
  shop: ShopSettings;
  invoices: PosInvoice[];
  purchases: PurchaseRecord[];
  khataTxns: KhataTransaction[];
}): Promise<{ doc: jsPDF; filename: string; file: File }> {
  const { party, shop, invoices, purchases, khataTxns } = params;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  // Header Band
  doc.setFillColor(11, 37, 69); // #0B2545
  doc.rect(0, 0, 210, 32, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text(shop.name || 'KiranaSetu POS', 14, 13);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`${shop.address} | Ph: ${shop.phone}`, 14, 19);
  if (shop.gstin) {
    doc.text(`GSTIN: ${shop.gstin} | State: ${shop.stateCode} (${shop.stateName})`, 14, 25);
  }

  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('PARTY KHATA STATEMENT', 196, 14, { align: 'right' });
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Statement Date: ${todayISO()}`, 196, 21, { align: 'right' });

  // Party Info Box
  doc.setTextColor(15, 23, 42);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, 38, 132, 28, 2, 2, 'FD');

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(party.name, 18, 45);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Type: ${party.kind.toUpperCase()} (${party.segment.toUpperCase()})${party.groupName ? ` | Group: ${party.groupName}` : ''}`,
    18,
    51,
  );
  doc.text(
    `Phone: ${party.phone || '-'} | GSTIN: ${party.gstin || 'Unregistered'}`,
    18,
    56,
  );
  doc.text(
    `Credit Limit: ${party.creditLimit > 0 ? fmtPdfINR(party.creditLimit) : 'None'}${party.kind === 'customer' ? ` | Loyalty Pts: ${party.loyaltyPoints ?? 0}` : ''}`,
    18,
    61,
  );

  // Closing Balance Summary Box
  const absBal = Math.abs(party.currentBalance);
  doc.setFillColor(party.currentBalance > 0 ? 255 : 240, party.currentBalance > 0 ? 247 : 253, party.currentBalance > 0 ? 237 : 244);
  doc.roundedRect(150, 38, 46, 28, 2, 2, 'FD');
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text(
    party.currentBalance > 0
      ? 'NET RECEIVABLE (DUE)'
      : party.currentBalance < 0
        ? 'NET PAYABLE'
        : 'SETTLED BALANCE',
    173,
    46,
    { align: 'center' },
  );
  doc.setFontSize(12);
  doc.setTextColor(party.currentBalance > 0 ? 194 : 21, party.currentBalance > 0 ? 65 : 128, party.currentBalance > 0 ? 12 : 61);
  doc.text(fmtPdfINR(absBal), 173, 56, { align: 'center' });
  doc.setTextColor(15, 23, 42);

  // Build Ledger Rows chronologically
  const rawEvents: Array<{ date: string; ref: string; particulars: string; debit: number; credit: number }> = [];

  if (party.kind === 'customer') {
    for (const inv of invoices.filter((i) => i.partyId === party.id && (!i.docType || i.docType === 'tax_invoice' || i.docType === 'non_gst_bill' || i.docType === 'credit_note'))) {
      const paidNow = getPaidAmountFromSplit(inv.splitPayment);
      rawEvents.push({
        date: inv.invoiceDate,
        ref: inv.invoiceNumber,
        particulars: inv.isReturn
          ? `Credit Note / Return (${inv.lineItems.length} items)`
          : `Sale Bill (${inv.lineItems.length} items)${paidNow > 0 ? ` — Paid ${fmtPdfINR(paidNow)}` : ''}`,
        debit: inv.isReturn ? 0 : inv.grandTotal,
        credit: inv.isReturn ? Math.abs(inv.grandTotal) : paidNow,
      });
    }
  } else {
    for (const pur of purchases.filter((p) => p.supplierId === party.id && p.docType !== 'purchase_order')) {
      rawEvents.push({
        date: pur.invoiceDate,
        ref: pur.invoiceNumber,
        particulars:
          pur.docType === 'debit_note'
            ? `Debit Note / Return (${pur.items.length} items)`
            : `Purchase Bill (${pur.items.length} items) — Paid ${fmtPdfINR(pur.paidAmount)}`,
        debit: pur.docType === 'debit_note' ? pur.grandTotal : pur.paidAmount,
        credit: pur.docType === 'debit_note' ? 0 : pur.grandTotal,
      });
    }
  }

  for (const tx of khataTxns.filter((t) => t.partyId === party.id && (t.type === 'payment_in' || t.type === 'payment_out'))) {
    rawEvents.push({
      date: tx.date,
      ref: tx.mode.toUpperCase() + (tx.chequeNo ? ` #${tx.chequeNo}` : ''),
      particulars: tx.note || (tx.type === 'payment_in' ? 'Payment Received' : 'Payment Made'),
      debit: tx.type === 'payment_out' ? tx.amount : 0,
      credit: tx.type === 'payment_in' ? tx.amount : 0,
    });
  }

  rawEvents.sort((a, b) => a.date.localeCompare(b.date));

  const openingBal = round2(party.openingBalance ?? 0);
  let running = openingBal;
  const rows: LedgerRow[] = [
    {
      date: '-',
      ref: 'OPENING',
      particulars: 'Opening Balance Carried Forward',
      debit: openingBal > 0 ? openingBal : 0,
      credit: openingBal < 0 ? Math.abs(openingBal) : 0,
      balance: openingBal,
    },
  ];

  for (const ev of rawEvents) {
    running = round2(running + ev.debit - ev.credit);
    rows.push({ ...ev, balance: running });
  }

  autoTable(doc, {
    startY: 72,
    head: [['Date', 'Ref / Mode', 'Particulars', 'Debit (+)', 'Credit (-)', 'Balance']],
    body: rows.map((r) => [
      r.date,
      r.ref,
      r.particulars,
      r.debit > 0 ? fmtPdfINR(r.debit) : '-',
      r.credit > 0 ? fmtPdfINR(r.credit) : '-',
      fmtPdfINR(r.balance),
    ]),
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [11, 37, 69], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  // Footer with UPI QR for payment if receivable > 0
  const finalY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 120) + 10;
  if (party.currentBalance > 0 && shop.upiId && finalY < 255) {
    try {
      const upiUri = buildUpiUri(shop, party.currentBalance, `KHATA-${party.name.slice(0, 12)}`);
      const qrDataUrl = await QRCode.toDataURL(upiUri, { width: 120, margin: 1 });
      doc.addImage(qrDataUrl, 'PNG', 14, finalY, 26, 26);
      doc.setFontSize(9);
      doc.setFont('helvetica', 'bold');
      doc.text('Scan & Pay Outstanding Balance via UPI', 44, finalY + 7);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.text(`UPI ID: ${shop.upiId}`, 44, finalY + 13);
      doc.text(`Amount Due: ${fmtPdfINR(party.currentBalance)}`, 44, finalY + 19);
    } catch {
      // ignore QR fallback
    }
  }

  const filename = `${party.name.replace(/[^a-zA-Z0-9]+/g, '_')}_Statement_${todayISO()}.pdf`;
  const blob = doc.output('blob');
  const file = new File([blob], filename, { type: 'application/pdf' });

  return { doc, filename, file };
}
