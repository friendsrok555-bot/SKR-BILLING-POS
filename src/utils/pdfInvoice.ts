import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Business, Invoice } from '../types/accounting';
import { formatDateIN, getStateName, numberToIndianWords } from './indianGst';

function formatPdfCurrency(amount: number): string {
  const value = Number.isFinite(amount) ? amount : 0;
  return `Rs. ${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)}`;
}

export function downloadInvoicePdf(invoice: Invoice, business: Business): void {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();

  const heading =
    invoice.docType === 'sale'
      ? 'TAX INVOICE'
      : invoice.docType === 'purchase'
        ? 'PURCHASE BILL'
        : 'ESTIMATE / QUOTATION';

  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 82, 'F');

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(17);
  pdf.text(business.name, 40, 34);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  const companyLine = [
    business.gstin ? `GSTIN: ${business.gstin}` : 'Unregistered Business',
    `State: ${business.stateName} (${business.stateCode})`,
    business.phone ? `Tel: ${business.phone}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  pdf.text(companyLine, 40, 52);
  if (business.address) {
    pdf.text(business.address.slice(0, 90), 40, 66);
  }

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.text(heading, pageW - 40, 36, { align: 'right' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.text(`Invoice #: ${invoice.invoiceNumber}`, pageW - 40, 52, { align: 'right' });
  pdf.text(`Date: ${formatDateIN(invoice.invoiceDate)}`, pageW - 40, 66, { align: 'right' });

  pdf.setTextColor(15, 23, 42);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(40, 96, pageW - 80, 66, 4, 4);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.text(invoice.docType === 'purchase' ? 'SUPPLIER' : 'BILLED TO', 52, 114);
  pdf.setFontSize(11);
  pdf.text(invoice.partyName, 52, 130);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  const partyLine = [
    invoice.partyGstin ? `GSTIN: ${invoice.partyGstin}` : 'Consumer / Unregistered',
    invoice.partyPhone ? `Ph: ${invoice.partyPhone}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  pdf.text(partyLine, 52, 146);

  pdf.setFont('helvetica', 'bold');
  pdf.text('PLACE OF SUPPLY', pageW - 210, 114);
  pdf.setFont('helvetica', 'normal');
  pdf.text(
    `${getStateName(invoice.placeOfSupplyStateCode)} (${invoice.placeOfSupplyStateCode})`,
    pageW - 210,
    130,
  );
  pdf.text(
    invoice.isInterState ? 'Inter-State Supply (IGST)' : 'Intra-State Supply (CGST + SGST)',
    pageW - 210,
    146,
  );

  const columns = invoice.isInterState
    ? [['#', 'Description', 'HSN', 'Qty', 'Rate', 'Disc%', 'Taxable', 'IGST', 'Amount']]
    : [['#', 'Description', 'HSN', 'Qty', 'Rate', 'Disc%', 'Taxable', 'CGST', 'SGST', 'Amount']];

  const rows = invoice.lineItems.map((li, index) => {
    const common = [
      String(index + 1),
      li.name,
      li.hsnCode || '-',
      `${li.qty} ${li.unit}`,
      li.rate.toFixed(2),
      `${li.discountPct}%`,
      li.taxableAmount.toFixed(2),
    ];
    if (invoice.isInterState) {
      return [...common, `${li.igst.toFixed(2)} (${li.gstRate}%)`, li.total.toFixed(2)];
    }
    return [...common, li.cgst.toFixed(2), li.sgst.toFixed(2), li.total.toFixed(2)];
  });

  autoTable(pdf, {
    startY: 178,
    head: columns,
    body: rows,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 5, textColor: [15, 23, 42] },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    margin: { left: 40, right: 40 },
  });

  const tableEnd = (pdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 340;
  const startBottom = tableEnd + 22;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.text('Amount in Words:', 40, startBottom);
  pdf.setFont('helvetica', 'normal');
  pdf.text(numberToIndianWords(invoice.grandTotal), 40, startBottom + 14, { maxWidth: 260 });

  if (business.upiId || business.bankDetails) {
    pdf.setFont('helvetica', 'bold');
    pdf.text('Payment Info:', 40, startBottom + 46);
    pdf.setFont('helvetica', 'normal');
    if (business.upiId) pdf.text(`UPI: ${business.upiId}`, 40, startBottom + 60);
    if (business.bankDetails) pdf.text(business.bankDetails, 40, startBottom + 74, { maxWidth: 260 });
  }

  const summary: Array<[string, string]> = [
    ['Taxable Subtotal', formatPdfCurrency(invoice.subtotal)],
    ...(invoice.isInterState
      ? [['IGST', formatPdfCurrency(invoice.igstTotal)] as [string, string]]
      : [
          ['CGST', formatPdfCurrency(invoice.cgstTotal)] as [string, string],
          ['SGST', formatPdfCurrency(invoice.sgstTotal)] as [string, string],
        ]),
    ['Round Off', formatPdfCurrency(invoice.roundOff)],
    ['Grand Total', formatPdfCurrency(invoice.grandTotal)],
    ['Paid', formatPdfCurrency(invoice.paidAmount)],
    ['Balance Due', formatPdfCurrency(invoice.balanceDue)],
  ];

  let sy = startBottom;
  summary.forEach(([k, v]) => {
    const bold = k === 'Grand Total';
    pdf.setFont('helvetica', bold ? 'bold' : 'normal');
    pdf.setFontSize(bold ? 10.5 : 9);
    pdf.text(k, pageW - 210, sy);
    pdf.text(v, pageW - 40, sy, { align: 'right' });
    sy += 17;
  });

  pdf.setDrawColor(203, 213, 225);
  pdf.line(pageW - 190, sy + 36, pageW - 40, sy + 36);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.text(`Authorized Signatory - ${business.name}`, pageW - 115, sy + 50, { align: 'center' });

  pdf.save(`${invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    return str.includes(',') || str.includes('"') || str.includes('\n')
      ? `"${str.replace(/"/g, '""')}"`
      : str;
  };
  const content = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
