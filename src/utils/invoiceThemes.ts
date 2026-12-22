import { InvoiceThemeId, PaperFormat, SalesDocType } from '../types/pos';

export interface InvoiceThemeMeta {
  id: InvoiceThemeId;
  name: string;
  format: PaperFormat;
  accentHex: string;
  headerBgClass: string;
  headerTextClass: string;
  borderClass: string;
  badgeClass: string;
  description: string;
}

export const INVOICE_THEMES: InvoiceThemeMeta[] = [
  // 6 Thermal Themes (58mm / 80mm)
  {
    id: 'thermal_classic',
    name: 'Thermal Classic Kirana',
    format: '58mm',
    accentHex: '#0f172a',
    headerBgClass: 'bg-white border-b border-dashed border-slate-400',
    headerTextClass: 'text-slate-900',
    borderClass: 'border-slate-400',
    badgeClass: 'bg-slate-900 text-white',
    description: 'Compact 2-inch receipt with dashed dividers & UPI QR',
  },
  {
    id: 'thermal_bold_header',
    name: 'Thermal Bold Banner',
    format: '80mm',
    accentHex: '#0B2545',
    headerBgClass: 'bg-[#0B2545] text-white p-2 rounded',
    headerTextClass: 'text-white',
    borderClass: 'border-[#0B2545]',
    badgeClass: 'bg-[#0B2545] text-white',
    description: '3-inch inverted high-contrast header for busy counters',
  },
  {
    id: 'thermal_gst_box',
    name: 'Thermal GST Boxed',
    format: '80mm',
    accentHex: '#1e293b',
    headerBgClass: 'bg-slate-100 border border-slate-400 p-2',
    headerTextClass: 'text-slate-900',
    borderClass: 'border-slate-400',
    badgeClass: 'bg-slate-800 text-white',
    description: 'Boxed HSN + CGST/SGST/IGST summary on 3-inch paper',
  },
  {
    id: 'thermal_savings_promo',
    name: 'Thermal Savings Highlight',
    format: '58mm',
    accentHex: '#EA580C',
    headerBgClass: 'bg-orange-50 border-b-2 border-orange-500 p-2',
    headerTextClass: 'text-orange-950',
    borderClass: 'border-orange-400',
    badgeClass: 'bg-[#EA580C] text-white',
    description: 'Highlights MRP discount & customer savings banner',
  },
  {
    id: 'thermal_wholesale_lot',
    name: 'Thermal Wholesale Lot',
    format: '80mm',
    accentHex: '#0f766e',
    headerBgClass: 'bg-teal-900 text-white p-2',
    headerTextClass: 'text-white',
    borderClass: 'border-teal-600',
    badgeClass: 'bg-teal-800 text-white',
    description: 'Includes Batch No, HSN & Party Balance for wholesale',
  },
  {
    id: 'thermal_minimal',
    name: 'Thermal Ultra Fast',
    format: '58mm',
    accentHex: '#334155',
    headerBgClass: 'border-b border-slate-300 pb-1.5',
    headerTextClass: 'text-slate-900',
    borderClass: 'border-slate-300',
    badgeClass: 'bg-slate-700 text-white',
    description: 'Paper-saving fast slip for walk-in rush hours',
  },

  // 8 A4 & A5 Invoice Themes
  {
    id: 'a4_vyapar_blue',
    name: 'Vyapar Deep Blue Pro (A4)',
    format: 'A4',
    accentHex: '#0B2545',
    headerBgClass: 'bg-[#0B2545] text-white',
    headerTextClass: 'text-white',
    borderClass: 'border-[#0B2545]',
    badgeClass: 'bg-[#0B2545] text-white',
    description: 'Full A4 GST invoice with HSN tax table, logo & signature',
  },
  {
    id: 'a4_saffron_modern',
    name: 'Saffron Retail Modern (A4)',
    format: 'A4',
    accentHex: '#EA580C',
    headerBgClass: 'bg-[#EA580C] text-white',
    headerTextClass: 'text-white',
    borderClass: 'border-orange-500',
    badgeClass: 'bg-[#EA580C] text-white',
    description: 'Modern saffron accent invoice with MRP savings & QR',
  },
  {
    id: 'a4_tally_classic',
    name: 'Tally Accounting Grid (A4)',
    format: 'A4',
    accentHex: '#111827',
    headerBgClass: 'bg-slate-100 border-b-2 border-slate-900 text-slate-900',
    headerTextClass: 'text-slate-900',
    borderClass: 'border-slate-900',
    badgeClass: 'bg-slate-900 text-white',
    description: 'Classic boxed B2B accounting grid with full HSN summary',
  },
  {
    id: 'a4_gst_detailed',
    name: 'GST Tax Compliance (A4)',
    format: 'A4',
    accentHex: '#1d4ed8',
    headerBgClass: 'bg-blue-900 text-white',
    headerTextClass: 'text-white',
    borderClass: 'border-blue-700',
    badgeClass: 'bg-blue-800 text-white',
    description: 'Detailed CGST/SGST/IGST per-HSN compliance layout',
  },
  {
    id: 'a4_wholesale_dispatch',
    name: 'Wholesale & Transport (A4)',
    format: 'A4',
    accentHex: '#0f766e',
    headerBgClass: 'bg-teal-800 text-white',
    headerTextClass: 'text-white',
    borderClass: 'border-teal-700',
    badgeClass: 'bg-teal-800 text-white',
    description: 'Features Transporter, Vehicle No, LR No & E-Way Bill',
  },
  {
    id: 'a4_minimal_executive',
    name: 'Executive Minimalist (A4)',
    format: 'A4',
    accentHex: '#334155',
    headerBgClass: 'bg-white border-b-2 border-slate-800 text-slate-900',
    headerTextClass: 'text-slate-900',
    borderClass: 'border-slate-300',
    badgeClass: 'bg-slate-800 text-white',
    description: 'Clean executive white typography for corporate clients',
  },
  {
    id: 'a5_compact_bill',
    name: 'A5 Half-Page Tax Invoice',
    format: 'A5',
    accentHex: '#0B2545',
    headerBgClass: 'bg-[#0B2545] text-white',
    headerTextClass: 'text-white',
    borderClass: 'border-[#0B2545]',
    badgeClass: 'bg-[#0B2545] text-white',
    description: 'Half-A4 compact GST invoice ideal for counter laser printers',
  },
  {
    id: 'a5_estimate_pro',
    name: 'A5 Quotation / Challan',
    format: 'A5',
    accentHex: '#b45309',
    headerBgClass: 'bg-amber-700 text-white',
    headerTextClass: 'text-white',
    borderClass: 'border-amber-600',
    badgeClass: 'bg-amber-700 text-white',
    description: 'Half-page layout tuned for estimates, orders & challans',
  },
];

export const SALES_DOC_LABELS: Record<SalesDocType, { label: string; title: string; badge: string }> = {
  tax_invoice: { label: 'Tax Invoice (GST)', title: 'TAX INVOICE', badge: 'GST Bill' },
  non_gst_bill: { label: 'Non-GST Bill', title: 'BILL OF SUPPLY / MEMO', badge: 'Non-GST' },
  estimate: { label: 'Estimate / Quotation', title: 'ESTIMATE / QUOTATION', badge: 'Estimate' },
  proforma: { label: 'Proforma Invoice', title: 'PROFORMA INVOICE', badge: 'Proforma' },
  sale_order: { label: 'Sale Order', title: 'SALE ORDER', badge: 'Sale Order' },
  delivery_challan: { label: 'Delivery Challan', title: 'DELIVERY CHALLAN', badge: 'Challan' },
  credit_note: { label: 'Sale Return / Credit Note', title: 'CREDIT NOTE / RETURN', badge: 'Credit Note' },
};

export function getThemeMeta(id?: InvoiceThemeId): InvoiceThemeMeta {
  return INVOICE_THEMES.find((t) => t.id === id) || INVOICE_THEMES[0];
}
