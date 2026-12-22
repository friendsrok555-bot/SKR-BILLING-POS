import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ImagePlus,
  Loader2,
  MessageCircle,
  Pencil,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import { InvoiceThemeId, PosInvoice, ShopSettings } from '../types/pos';
import { usePosStore } from '../contexts/PosStoreContext';
import {
  buildUpiUri,
  buildWhatsAppLink,
  formatDateTimeIN,
  formatINR,
  getPaidAmountFromSplit,
  round2,
} from '../utils/posMath';
import {
  buildBillWhatsAppText,
  downloadBlobFile,
  generateBillImage,
  getShopInitials,
  openWhatsAppHref,
  resizeLogoFileToDataUrl,
  shareBillImageOnWhatsApp,
} from '../utils/shareCardImage';
import { INVOICE_THEMES, SALES_DOC_LABELS, getThemeMeta } from '../utils/invoiceThemes';
import { QrCodeCanvas } from './QrCodeCanvas';
import { EditBillModal } from './EditBillModal';
import { handleSpaceAsTab } from '../utils/keyboardNav';

function formatDateDDMMYYYY(raw: string): string {
  if (!raw) return '';
  const d = new Date(raw.length === 10 ? `${raw}T00:00:00` : raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

interface ThermalReceiptModalProps {
  invoice: PosInvoice | null;
  shop: ShopSettings;
  partyPhone?: string;
  onClose: () => void;
}

export function ThermalReceiptModal({
  invoice: propInvoice,
  shop,
  partyPhone,
  onClose,
}: ThermalReceiptModalProps) {
  const { dbState, updateShopSettings } = usePosStore();
  const activeShop = dbState.shop || shop;
  const modalRef = useRef<HTMLDivElement | null>(null);
  const [selectedThemeId, setSelectedThemeId] = useState<InvoiceThemeId>(
    activeShop.invoiceTheme || 'thermal_classic',
  );
  const [sharingImg, setSharingImg] = useState(false);
  const [shareNotice, setShareNotice] = useState('');
  const [editingBill, setEditingBill] = useState(false);

  const invoice = useMemo(
    () =>
      propInvoice ? dbState.invoices.find((i) => i.id === propInvoice.id) ?? propInvoice : null,
    [propInvoice, dbState.invoices],
  );

  useEffect(() => {
    if (propInvoice) {
      setSelectedThemeId(activeShop.invoiceTheme || 'thermal_classic');
      setShareNotice('');
      setEditingBill(false);
    }
  }, [propInvoice, activeShop.invoiceTheme]);

  useEffect(() => {
    if (!invoice || editingBill) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (
        e.key === 'Escape' ||
        e.key === 'F1' ||
        (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'c')
      ) {
        e.preventDefault();
        onClose();
      } else if (e.key === 'Enter' || e.key === 'F9') {
        e.preventDefault();
        window.print();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [invoice, editingBill, onClose]);

  const theme = useMemo(() => getThemeMeta(selectedThemeId), [selectedThemeId]);
  const isSheet = theme.format === 'A4' || theme.format === 'A5';

  const hsnSummary = useMemo(() => {
    if (!invoice) return [];
    const map = new Map<
      string,
      { hsn: string; gstRate: number; taxable: number; cgst: number; sgst: number; igst: number }
    >();
    for (const li of invoice.lineItems) {
      const key = `${li.hsnCode}_${li.gstRate}`;
      const curr = map.get(key) ?? {
        hsn: li.hsnCode || '-',
        gstRate: li.gstRate,
        taxable: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
      };
      curr.taxable = round2(curr.taxable + li.taxableAmount);
      curr.cgst = round2(curr.cgst + li.cgst);
      curr.sgst = round2(curr.sgst + li.sgst);
      curr.igst = round2(curr.igst + li.igst);
      map.set(key, curr);
    }
    return Array.from(map.values());
  }, [invoice]);

  if (!invoice) return null;

  const docType = invoice.docType || (invoice.isReturn ? 'credit_note' : 'tax_invoice');
  const docMeta = SALES_DOC_LABELS[docType] || SALES_DOC_LABELS.tax_invoice;
  const isNonGst = invoice.billingMode === 'non_gst' || docType === 'non_gst_bill';
  const isQuoteOrChallan =
    docType === 'estimate' ||
    docType === 'proforma' ||
    docType === 'sale_order' ||
    docType === 'delivery_challan';

  const upiAmount = invoice.splitPayment.upi > 0 ? invoice.splitPayment.upi : invoice.grandTotal;
  const upiUri = buildUpiUri(activeShop, upiAmount, invoice.invoiceNumber);

  const currentBal =
    invoice.currentBalance !== undefined ? invoice.currentBalance : invoice.splitPayment.udhar;
  const prevBal =
    invoice.previousBalance !== undefined
      ? invoice.previousBalance
      : currentBal - invoice.splitPayment.udhar;

  const hasTransport =
    invoice.transportDetails &&
    (invoice.transportDetails.transporter ||
      invoice.transportDetails.vehicleNo ||
      invoice.transportDetails.lrNo ||
      invoice.transportDetails.ewayBillNo ||
      invoice.transportDetails.placeOfSupply);

  const termsText = invoice.termsAndConditions ?? activeShop.termsAndConditions ?? '';

  const showLogo = isSheet
    ? activeShop.showLogoOnRegular !== false
    : activeShop.showLogoOnThermal !== false;
  const showSignature = activeShop.showSignatureOnPrint !== false;
  const printSize = activeShop.printTextSize || 'normal';
  const thermalTextClass =
    printSize === 'compact'
      ? 'text-[10px]'
      : printSize === 'large'
        ? 'text-[12px]'
        : 'text-[11px]';
  const sheetTextClass =
    printSize === 'compact'
      ? 'text-[11px]'
      : printSize === 'large'
        ? 'text-sm'
        : 'text-xs';

  const printWidthClass =
    theme.format === 'A4'
      ? 'width-a4 max-w-[794px]'
      : theme.format === 'A5'
        ? 'width-a5 max-w-[560px]'
        : theme.format === '80mm'
          ? 'width-80mm max-w-[340px]'
          : 'max-w-[300px]';

  const currentThemeIdx = INVOICE_THEMES.findIndex((t) => t.id === selectedThemeId);
  const stepTheme = (delta: -1 | 1) => {
    const idx = currentThemeIdx >= 0 ? currentThemeIdx : 0;
    const nextIdx = (idx + delta + INVOICE_THEMES.length) % INVOICE_THEMES.length;
    setSelectedThemeId(INVOICE_THEMES[nextIdx].id);
  };

  const totalQty = round2(invoice.lineItems.reduce((s, li) => s + li.qty, 0));
  const paidAmt = getPaidAmountFromSplit(invoice.splitPayment);
  const friendlyDocHeading =
    isNonGst && (docType === 'tax_invoice' || docType === 'non_gst_bill')
      ? 'Cash / Supply Bill'
      : docType === 'tax_invoice'
        ? 'Tax Invoice'
        : docType === 'estimate'
          ? 'Estimate / Quotation'
          : docType === 'proforma'
            ? 'Proforma Invoice'
            : docType === 'sale_order'
              ? 'Sale Order'
              : docType === 'delivery_challan'
                ? 'Delivery Challan'
                : 'Credit Note';

  const resolvedPartyPhone = invoice.partyPhone || partyPhone || '';
  const billWaText = buildBillWhatsAppText(invoice, activeShop);

  function handleShareBillTextWhatsApp() {
    if (!invoice) return;
    openWhatsAppHref(buildWhatsAppLink(resolvedPartyPhone, billWaText));
    setShareNotice(`Opened WhatsApp bill share for ${invoice.partyName}.`);
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await resizeLogoFileToDataUrl(file);
      updateShopSettings({ logoDataUrl: dataUrl });
      setShareNotice('Company logo updated on receipts & WhatsApp bill images.');
    } catch {
      setShareNotice('Could not read logo image. Please try another PNG/JPG file.');
    }
  }

  async function handleBillImageAction(mode: 'download' | 'whatsapp') {
    if (!invoice) return;
    setSharingImg(true);
    setShareNotice('');
    try {
      if (mode === 'download') {
        const rendered = await generateBillImage({
          invoice,
          shop: activeShop,
          partyPhone: resolvedPartyPhone,
        });
        downloadBlobFile(rendered.blob, rendered.filename);
        setShareNotice(`Saved bill image ${rendered.filename}`);
        return;
      }

      const notice = await shareBillImageOnWhatsApp({
        invoice,
        shop: activeShop,
        partyPhone: resolvedPartyPhone,
      });
      setShareNotice(notice);
    } finally {
      setSharingImg(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div
        ref={modalRef}
        onKeyDown={(e) => handleSpaceAsTab(e, modalRef.current)}
        className={`bg-white border border-slate-200 rounded-xl w-full ${
          isSheet ? 'max-w-4xl' : 'max-w-xl'
        } max-h-[94vh] flex flex-col overflow-hidden transition-all`}
      >
        {/* Modal Toolbar */}
        <div className="flex flex-col border-b border-slate-200 no-print">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {docMeta.label} · {theme.name}
              </h3>
              <p className="text-xs text-slate-500 font-mono-num">
                {invoice.invoiceNumber} · Enter: Print · Alt+C / Esc: Close
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedThemeId}
                onChange={(e) => setSelectedThemeId(e.target.value as InvoiceThemeId)}
                aria-label="Invoice Theme"
                className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-800"
              >
                <optgroup label="Thermal Themes (2-inch / 3-inch)">
                  {INVOICE_THEMES.filter((t) => t.format === '58mm' || t.format === '80mm').map((t) => (
                    <option key={t.id} value={t.id}>
                      [{t.format}] {t.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="A4 & A5 Invoice Themes">
                  {INVOICE_THEMES.filter((t) => t.format === 'A4' || t.format === 'A5').map((t) => (
                    <option key={t.id} value={t.id}>
                      [{t.format}] {t.name}
                    </option>
                  ))}
                </optgroup>
              </select>
              <label
                title="Enable or disable Company Logo in header for this print format"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer select-none"
              >
                <input
                  type="checkbox"
                  checked={showLogo}
                  onChange={(e) =>
                    updateShopSettings(
                      isSheet
                        ? { showLogoOnRegular: e.target.checked }
                        : { showLogoOnThermal: e.target.checked },
                    )
                  }
                  className="w-3.5 h-3.5 rounded accent-[#0B2545]"
                />
                <span>Logo</span>
              </label>
              <label
                title={activeShop.logoDataUrl ? 'Change Company Logo' : 'Upload Company Logo'}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5 text-orange-600" />
                <span>{activeShop.logoDataUrl ? 'Change Logo' : 'Add Logo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => handleBillImageAction('whatsapp')}
                disabled={sharingImg}
                title="Share Bill Card Image directly on WhatsApp"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
              >
                {sharingImg ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Share2 className="w-3.5 h-3.5" />
                )}
                WhatsApp Image
              </button>
              <button
                type="button"
                onClick={handleShareBillTextWhatsApp}
                title="Send bill summary as WhatsApp text message"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WA Text
              </button>
              <button
                type="button"
                onClick={() => handleBillImageAction('download')}
                disabled={sharingImg}
                title="Download Bill as PNG Image"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" />
                PNG
              </button>
              {!invoice.isReturn && (
                <button
                  type="button"
                  onClick={() => setEditingBill(true)}
                  title="Edit items, qty, rate, customer, or payment mode"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B2545] bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit Bill
                </button>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-orange-600 rounded-lg hover:bg-orange-700"
              >
                <Printer className="w-3.5 h-3.5" />
                Print ({theme.format})
              </button>
              <button
                type="button"
                onClick={onClose}
                title="Close & return to POS (Alt+C / Esc)"
                aria-keyshortcuts="Alt+C Escape F1"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          {shareNotice && (
            <div className="px-5 py-2 bg-emerald-50 border-t border-emerald-100 text-xs text-emerald-800">
              {shareNotice}
            </div>
          )}
        </div>

        {/* Printable Document Surface */}
        <div className="relative flex-1 overflow-y-auto p-5 bg-slate-100 flex flex-col items-center">
          <div className="w-full max-w-[880px] flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => stepTheme(-1)}
              title="Previous Invoice Theme"
              aria-label="Previous Invoice Theme"
              className="hidden sm:inline-flex w-9 h-9 rounded-full bg-white border border-slate-300 shadow-sm items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-50 shrink-0 no-print"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            {!isSheet ? (
              /* ==================== THERMAL (58mm / 80mm) ==================== */
              <div
                className={`thermal-print-area ${printWidthClass} w-full bg-white border border-slate-300 shadow-sm px-4 py-5 font-sans ${thermalTextClass} leading-snug text-slate-900 h-fit`}
              >
                {/* Top Centered Logo & Business Details */}
                <div
                  className={`text-center pb-2.5 border-b border-dashed border-slate-700 ${
                    selectedThemeId === 'thermal_bold_header' ||
                    selectedThemeId === 'thermal_wholesale_lot'
                      ? `${theme.headerBgClass} mb-2`
                      : ''
                  }`}
                >
                  {showLogo &&
                    (activeShop.logoDataUrl ? (
                      <img
                        src={activeShop.logoDataUrl}
                        alt="Company Logo"
                        className="h-24 max-w-[190px] w-auto mx-auto mb-2.5 rounded bg-white p-0.5 object-contain"
                      />
                    ) : (
                      <div className="w-16 h-16 mx-auto mb-2.5 rounded-full border-2 border-slate-900 bg-white text-slate-900 flex items-center justify-center font-extrabold text-xl tracking-wider">
                        {getShopInitials(activeShop.name)}
                      </div>
                    ))}
                  <p className="font-bold text-xs uppercase tracking-wide">{activeShop.name}</p>
                  {selectedThemeId !== 'thermal_minimal' && activeShop.address && (
                    <p className="text-[10px] opacity-90 mt-0.5">{activeShop.address}</p>
                  )}
                  {selectedThemeId !== 'thermal_minimal' && (
                    <p className="text-[10px] opacity-90">
                      State: {activeShop.stateName} ({activeShop.stateCode})
                    </p>
                  )}
                  <p className="text-[10px] opacity-90 font-mono-num">Ph.No.: {activeShop.phone}</p>
                  {activeShop.gstin && !isNonGst && (
                    <p className="text-[10px] font-semibold font-mono-num">
                      GSTIN: {activeShop.gstin}
                    </p>
                  )}
                </div>

                {/* Centered Document Heading + Party Left / Date & Invoice No Right */}
                <div className="pt-2 pb-2 border-b border-dashed border-slate-700">
                  <p className="text-center font-bold text-[11px] mb-1.5">{friendlyDocHeading}</p>
                  <div className="flex items-start justify-between gap-2 text-[10px]">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 break-words">{invoice.partyName}</p>
                      {resolvedPartyPhone && (
                        <p className="text-[9.5px] text-slate-700 font-mono-num">
                          Ph: {resolvedPartyPhone}
                        </p>
                      )}
                      {invoice.partyGstin && !isNonGst && (
                        <p className="text-[9.5px] text-slate-700 font-mono-num">
                          GSTIN: {invoice.partyGstin}
                        </p>
                      )}
                      {invoice.customFields?.map((cf, i) =>
                        cf.value ? (
                          <p key={i} className="text-[9.5px] text-slate-700">
                            {cf.label}: {cf.value}
                          </p>
                        ) : null,
                      )}
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p>Date: {formatDateDDMMYYYY(invoice.invoiceDate || invoice.createdAt)}</p>
                      <p className="font-medium">Invoice No: {invoice.invoiceNumber}</p>
                    </div>
                  </div>
                  {hasTransport && (
                    <div className="pt-1 text-[9px] text-slate-700">
                      {invoice.transportDetails?.transporter && (
                        <span>Tr: {invoice.transportDetails.transporter} </span>
                      )}
                      {invoice.transportDetails?.vehicleNo && (
                        <span>Veh: {invoice.transportDetails.vehicleNo}</span>
                      )}
                    </div>
                  )}
                </div>

                {/* 5-Column Spaced Item Table with Dashed Line After Every Item */}
                <table className="w-full border-collapse text-[10px] mt-1">
                  <thead>
                    <tr className="border-b border-dashed border-slate-700 text-slate-900">
                      <th className="py-1.5 pr-1 text-left font-bold w-4">#</th>
                      <th className="py-1.5 pr-2 text-left font-bold">Name</th>
                      <th className="py-1.5 px-1.5 text-center font-bold whitespace-nowrap">Qty</th>
                      <th className="py-1.5 px-1.5 text-right font-bold whitespace-nowrap">
                        Price
                      </th>
                      <th className="py-1.5 pl-1.5 text-right font-bold whitespace-nowrap">
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoice.lineItems.map((li, i) => (
                      <tr key={i} className="thermal-item-row align-top">
                        <td className="py-1.5 pr-1 border-b border-dashed border-slate-800 text-left tabular-nums">
                          {i + 1}
                        </td>
                        <td className="py-1.5 pr-2 border-b border-dashed border-slate-800 text-left">
                          <div className="font-medium leading-tight break-words uppercase">
                            {li.name}
                          </div>
                          {selectedThemeId !== 'thermal_minimal' && li.mrp > 0 && (
                            <div className="text-[9px] text-slate-600 mt-0.5 tabular-nums">
                              MRP: {li.mrp.toFixed(1)}
                              {(selectedThemeId === 'thermal_gst_box' ||
                                selectedThemeId === 'thermal_wholesale_lot') &&
                              !isNonGst
                                ? ` · HSN ${li.hsnCode} (${li.gstRate}%)`
                                : ''}
                            </div>
                          )}
                          {li.customItemNote && (
                            <div className="text-[9px] italic text-slate-600">
                              {li.customItemNote}
                            </div>
                          )}
                        </td>
                        <td className="py-1.5 px-1.5 border-b border-dashed border-slate-800 text-center whitespace-nowrap tabular-nums">
                          {li.qty} {li.unit}
                        </td>
                        <td className="py-1.5 px-1.5 border-b border-dashed border-slate-800 text-right whitespace-nowrap tabular-nums">
                          {li.rate.toFixed(2)}
                        </td>
                        <td className="py-1.5 pl-1.5 border-b border-dashed border-slate-800 text-right whitespace-nowrap tabular-nums font-medium">
                          {li.lineTotal.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-dashed border-slate-700 font-bold text-slate-900">
                      <td colSpan={2} className="pt-1.5 pb-1 text-left">
                        Total
                      </td>
                      <td className="pt-1.5 pb-1 px-1.5 text-center whitespace-nowrap tabular-nums">
                        {totalQty}
                      </td>
                      <td className="pt-1.5 pb-1" />
                      <td className="pt-1.5 pb-1 pl-1.5 text-right whitespace-nowrap tabular-nums">
                        {invoice.grandTotal.toFixed(2)}
                      </td>
                    </tr>
                  </tfoot>
                </table>

                {/* Colon-Aligned Total / Received / Balance / You Saved Summary */}
                <div className="ml-auto w-[72%] text-[10px] tabular-nums space-y-0.5 pt-0.5 pb-1.5">
                  <div className="grid grid-cols-[1fr_14px_auto] items-center font-bold">
                    <span>Total</span>
                    <span className="text-center">:</span>
                    <span className="text-right">{invoice.grandTotal.toFixed(2)}</span>
                  </div>
                  {!isNonGst &&
                    invoice.taxTotal > 0 &&
                    (selectedThemeId === 'thermal_gst_box' ||
                      selectedThemeId === 'thermal_wholesale_lot') && (
                      <div className="grid grid-cols-[1fr_14px_auto] items-center text-slate-700">
                        <span>Incl. GST</span>
                        <span className="text-center">:</span>
                        <span className="text-right">{invoice.taxTotal.toFixed(2)}</span>
                      </div>
                    )}
                  {invoice.billDiscountAmount > 0 && (
                    <div className="grid grid-cols-[1fr_14px_auto] items-center text-slate-700">
                      <span>Discount</span>
                      <span className="text-center">:</span>
                      <span className="text-right">-{invoice.billDiscountAmount.toFixed(2)}</span>
                    </div>
                  )}
                  {!isQuoteOrChallan && (
                    <>
                      <div className="grid grid-cols-[1fr_14px_auto] items-center">
                        <span>Received</span>
                        <span className="text-center">:</span>
                        <span className="text-right">{paidAmt.toFixed(2)}</span>
                      </div>
                      <div className="grid grid-cols-[1fr_14px_auto] items-center">
                        <span>Balance</span>
                        <span className="text-center">:</span>
                        <span className="text-right">{invoice.splitPayment.udhar.toFixed(2)}</span>
                      </div>
                    </>
                  )}
                </div>

                {invoice.totalMrpSavings > 0 && (
                  <div className="border-t border-b border-dashed border-slate-700 py-1.5 my-1">
                    <div className="ml-auto w-[72%] grid grid-cols-[1fr_14px_auto] items-center text-[10px] font-bold tabular-nums">
                      <span>You Saved</span>
                      <span className="text-center">:</span>
                      <span className="text-right">{invoice.totalMrpSavings.toFixed(2)}</span>
                    </div>
                  </div>
                )}

                {invoice.totalMrpSavings <= 0 && (
                  <div className="border-b border-dashed border-slate-700 my-1" />
                )}

                {(selectedThemeId === 'thermal_gst_box' ||
                  selectedThemeId === 'thermal_wholesale_lot') &&
                  !isNonGst &&
                  hsnSummary.length > 0 && (
                    <div className="border border-slate-300 p-1.5 my-2 text-[9px]">
                      <p className="font-bold border-b border-slate-300 pb-0.5 mb-1">
                        HSN Tax Summary
                      </p>
                      {hsnSummary.map((h, idx) => (
                        <div key={idx} className="flex justify-between">
                          <span>
                            {h.hsn} ({h.gstRate}%)
                          </span>
                          <span>
                            Taxable {h.taxable.toFixed(2)} · Tax {(h.cgst + h.sgst + h.igst).toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                {!isQuoteOrChallan && (invoice.splitPayment.udhar > 0 || prevBal !== 0) && (
                  <div className="text-[9.5px] space-y-0.5 border-b border-dashed border-slate-400 py-1.5 mb-1.5 tabular-nums">
                    <div className="flex justify-between">
                      <span>Previous Balance</span>
                      <span>{formatINR(prevBal)}</span>
                    </div>
                    <div className="flex justify-between font-bold">
                      <span>Current Balance</span>
                      <span>{formatINR(currentBal)}</span>
                    </div>
                  </div>
                )}

                {activeShop.upiId && !invoice.isReturn && !isQuoteOrChallan && (
                  <div className="flex flex-col items-center py-2 space-y-1">
                    <QrCodeCanvas value={upiUri} size={88} alt="Receipt UPI QR" />
                    <p className="text-[9px] text-slate-600">Scan & Pay: {activeShop.upiId}</p>
                  </div>
                )}

                {showSignature && activeShop.signatureDataUrl && (
                  <div className="text-right pt-2 border-t border-dashed border-slate-300">
                    <img
                      src={activeShop.signatureDataUrl}
                      alt="Authorized Signatory"
                      className="h-8 ml-auto object-contain"
                    />
                    <p className="text-[9px]">Authorised Signatory</p>
                  </div>
                )}

                <p className="text-center text-[9px] text-slate-600 pt-1">
                  {termsText || activeShop.receiptFooter}
                </p>
              </div>
            ) : (
            /* ==================== A4 / A5 SHEET THEMES ==================== */
            <div
              className={`thermal-print-area ${printWidthClass} w-full bg-white border ${theme.borderClass} rounded-lg overflow-hidden text-slate-900 ${sheetTextClass} h-fit shadow-sm`}
            >
              {/* Header */}
              <div className={`p-5 flex items-start justify-between gap-4 ${theme.headerBgClass}`}>
                <div className="flex items-start gap-3.5">
                  {showLogo &&
                    (activeShop.logoDataUrl ? (
                      <img
                        src={activeShop.logoDataUrl}
                        alt="Business Logo"
                        className="h-14 w-14 rounded-lg bg-white p-1 object-contain shrink-0"
                      />
                    ) : (
                      <div className="h-14 w-14 rounded-lg bg-white text-[#0B2545] border border-slate-200 flex items-center justify-center font-extrabold text-lg tracking-wider shrink-0">
                        {getShopInitials(activeShop.name)}
                      </div>
                    ))}
                  <div>
                    <h2 className="text-lg font-bold tracking-tight uppercase">{activeShop.name}</h2>
                    {activeShop.tagline && <p className="text-[11px] opacity-85">{activeShop.tagline}</p>}
                    <p className="text-[11px] opacity-90 mt-1">{activeShop.address}</p>
                    <p className="text-[11px] opacity-90 font-mono-num">
                      Ph: {activeShop.phone}
                      {activeShop.gstin && !isNonGst ? ` · GSTIN: ${activeShop.gstin}` : ''}
                      {` · State: ${activeShop.stateCode} (${activeShop.stateName})`}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-base font-extrabold tracking-wide uppercase">
                    {isNonGst && docType === 'tax_invoice'
                      ? SALES_DOC_LABELS.non_gst_bill.title
                      : docMeta.title}
                  </p>
                  <p className="text-xs font-mono-num font-bold mt-1">{invoice.invoiceNumber}</p>
                  <p className="text-[11px] opacity-85 font-mono-num">
                    {formatDateTimeIN(invoice.createdAt)}
                  </p>
                  {invoice.convertedFromNumber && (
                    <p className="text-[10px] opacity-85 font-mono-num">
                      Ref: {invoice.convertedFromNumber}
                    </p>
                  )}
                </div>
              </div>

              <div className="p-5 space-y-4">
                {/* Bill To + Transport / Custom Meta */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border border-slate-200 rounded-lg p-3 bg-slate-50/70">
                  <div className="space-y-0.5">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Bill To / Party</p>
                    <p className="text-sm font-bold text-slate-900">{invoice.partyName}</p>
                    {invoice.partyAddress && (
                      <p className="text-[11px] text-slate-600">{invoice.partyAddress}</p>
                    )}
                    {invoice.partyPhone && (
                      <p className="text-[11px] font-mono-num text-slate-600">Ph: {invoice.partyPhone}</p>
                    )}
                    {invoice.partyGstin && !isNonGst && (
                      <p className="text-[11px] font-mono-num font-semibold text-slate-800">
                        GSTIN: {invoice.partyGstin}
                      </p>
                    )}
                  </div>

                  <div className="space-y-0.5 sm:text-right text-[11px] font-mono-num text-slate-700">
                    <p>
                      Tier: <strong className="uppercase">{invoice.pricingTier}</strong> ·{' '}
                      <span>{invoice.counterId || 'Counter-1'}</span>
                    </p>
                    {!isNonGst && (
                      <p>
                        Tax Mode: <strong className="capitalize">{invoice.taxMode || 'inclusive'}</strong> (
                        {invoice.gstSupplyType === 'inter' ? 'IGST' : 'CGST+SGST'})
                      </p>
                    )}
                    {invoice.validUntil && <p>Valid Until: {invoice.validUntil}</p>}
                    {invoice.transportDetails?.transporter && (
                      <p>Transporter: {invoice.transportDetails.transporter}</p>
                    )}
                    {invoice.transportDetails?.vehicleNo && (
                      <p>Vehicle No: {invoice.transportDetails.vehicleNo}</p>
                    )}
                    {invoice.transportDetails?.lrNo && <p>LR No: {invoice.transportDetails.lrNo}</p>}
                    {invoice.transportDetails?.ewayBillNo && (
                      <p>E-Way Bill: {invoice.transportDetails.ewayBillNo}</p>
                    )}
                    {invoice.customFields?.map((cf, i) =>
                      cf.value ? (
                        <p key={i}>
                          {cf.label}: <strong>{cf.value}</strong>
                        </p>
                      ) : null,
                    )}
                  </div>
                </div>

                {/* Line Items Table */}
                <table className="w-full text-left border-collapse border border-slate-300">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 text-[11px] font-bold text-slate-700">
                      <th className="py-2 px-2 border-r border-slate-200 w-8 text-center">#</th>
                      <th className="py-2 px-2.5 border-r border-slate-200">Item Description</th>
                      {!isNonGst && (
                        <th className="py-2 px-2 border-r border-slate-200 w-20">HSN/SAC</th>
                      )}
                      <th className="py-2 px-2 border-r border-slate-200 text-right w-20">Qty</th>
                      <th className="py-2 px-2 border-r border-slate-200 text-right w-20">Rate</th>
                      {!isNonGst && (
                        <th className="py-2 px-2 border-r border-slate-200 text-right w-16">GST %</th>
                      )}
                      <th className="py-2 px-2.5 text-right w-24">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-500 text-[11px]">
                    {invoice.lineItems.map((li, i) => (
                      <tr key={i}>
                        <td className="py-2 px-2 border-r border-slate-200 text-center font-mono-num">
                          {i + 1}
                        </td>
                        <td className="py-2 px-2.5 border-r border-slate-200">
                          <p className="font-semibold text-slate-900">{li.name}</p>
                          <p className="text-[10px] text-slate-500 font-mono-num">
                            MRP ₹{li.mrp}
                            {li.batchNo ? ` · Batch ${li.batchNo}` : ''}
                            {li.customItemNote ? ` · ${li.customItemNote}` : ''}
                          </p>
                        </td>
                        {!isNonGst && (
                          <td className="py-2 px-2 border-r border-slate-200 font-mono-num">
                            {li.hsnCode}
                          </td>
                        )}
                        <td className="py-2 px-2 border-r border-slate-200 text-right font-mono-num">
                          {li.qty} {li.unit}
                        </td>
                        <td className="py-2 px-2 border-r border-slate-200 text-right font-mono-num">
                          {li.rate.toFixed(2)}
                        </td>
                        {!isNonGst && (
                          <td className="py-2 px-2 border-r border-slate-200 text-right font-mono-num">
                            {li.gstRate}%
                          </td>
                        )}
                        <td className="py-2 px-2.5 text-right font-mono-num font-semibold">
                          {li.lineTotal.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* HSN Tax Summary + Totals Grid */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  <div className="md:col-span-7 space-y-3">
                    {!isNonGst && hsnSummary.length > 0 && (
                      <table className="w-full text-left border border-slate-200 text-[10px] font-mono-num">
                        <thead>
                          <tr className="bg-slate-100 border-b border-slate-200 text-slate-700">
                            <th className="py-1.5 px-2">HSN/SAC</th>
                            <th className="py-1.5 px-2 text-right">Taxable</th>
                            {invoice.gstSupplyType === 'inter' ? (
                              <th className="py-1.5 px-2 text-right">IGST</th>
                            ) : (
                              <>
                                <th className="py-1.5 px-2 text-right">CGST</th>
                                <th className="py-1.5 px-2 text-right">SGST</th>
                              </>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {hsnSummary.map((h, i) => (
                            <tr key={i}>
                              <td className="py-1 px-2">
                                {h.hsn} ({h.gstRate}%)
                              </td>
                              <td className="py-1 px-2 text-right">{h.taxable.toFixed(2)}</td>
                              {invoice.gstSupplyType === 'inter' ? (
                                <td className="py-1 px-2 text-right">{h.igst.toFixed(2)}</td>
                              ) : (
                                <>
                                  <td className="py-1 px-2 text-right">{h.cgst.toFixed(2)}</td>
                                  <td className="py-1 px-2 text-right">{h.sgst.toFixed(2)}</td>
                                </>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}

                    {termsText && (
                      <div className="text-[10px] text-slate-600 border border-slate-200 rounded p-2.5">
                        <p className="font-bold text-slate-800 mb-0.5">Terms & Conditions</p>
                        <p className="whitespace-pre-line">{termsText}</p>
                      </div>
                    )}
                  </div>

                  <div className="md:col-span-5 border border-slate-300 rounded-lg p-3 space-y-1.5 text-xs font-mono-num bg-slate-50">
                    <div className="flex justify-between">
                      <span>{isNonGst ? 'Sub Total' : 'Taxable Value'}</span>
                      <span>{formatINR(invoice.subtotal)}</span>
                    </div>
                    {!isNonGst &&
                      (invoice.gstSupplyType === 'inter' ? (
                        <div className="flex justify-between">
                          <span>IGST</span>
                          <span>{formatINR(invoice.igstTotal)}</span>
                        </div>
                      ) : (
                        <>
                          <div className="flex justify-between">
                            <span>CGST</span>
                            <span>{formatINR(invoice.cgstTotal)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>SGST</span>
                            <span>{formatINR(invoice.sgstTotal)}</span>
                          </div>
                        </>
                      ))}
                    {invoice.billDiscountAmount > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span>Discount ({invoice.billDiscountPct}%)</span>
                        <span>-{formatINR(invoice.billDiscountAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-slate-500">
                      <span>Round Off</span>
                      <span>{invoice.roundOff.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-sm font-bold text-slate-900 pt-1.5 border-t border-slate-300">
                      <span>GRAND TOTAL</span>
                      <span>{formatINR(invoice.grandTotal)}</span>
                    </div>
                    {invoice.totalMrpSavings > 0 && (
                      <div className="text-[11px] font-semibold text-emerald-700 text-right">
                        You Saved: {formatINR(invoice.totalMrpSavings)}
                      </div>
                    )}
                    {!isQuoteOrChallan && (
                      <div className="pt-1.5 border-t border-slate-200 text-[11px] space-y-0.5">
                        <div className="flex justify-between">
                          <span>Paid Now</span>
                          <span>{formatINR(getPaidAmountFromSplit(invoice.splitPayment))}</span>
                        </div>
                        {(invoice.splitPayment.bank || 0) > 0 && (
                          <div className="flex justify-between text-[10px] text-slate-600">
                            <span>Bank Transfer</span>
                            <span>{formatINR(invoice.splitPayment.bank || 0)}</span>
                          </div>
                        )}
                        {(invoice.splitPayment.cheque || 0) > 0 && (
                          <div className="flex justify-between text-[10px] text-slate-600">
                            <span>
                              Cheque{invoice.splitPayment.chequeNo ? ` (#${invoice.splitPayment.chequeNo})` : ''}
                            </span>
                            <span>{formatINR(invoice.splitPayment.cheque || 0)}</span>
                          </div>
                        )}
                        {(invoice.splitPayment.loyaltyRedeemed || 0) > 0 && (
                          <div className="flex justify-between text-[10px] text-emerald-700">
                            <span>Loyalty Redeemed ({invoice.loyaltyPointsRedeemed || 0} pts)</span>
                            <span>-{formatINR(invoice.splitPayment.loyaltyRedeemed || 0)}</span>
                          </div>
                        )}
                        <div className="flex justify-between">
                          <span>Previous Balance</span>
                          <span>{formatINR(prevBal)}</span>
                        </div>
                        <div className="flex justify-between font-bold text-orange-700">
                          <span>Current Balance</span>
                          <span>{formatINR(currentBal)}</span>
                        </div>
                        {(invoice.loyaltyPointsEarned !== undefined ||
                          invoice.loyaltyPointsRedeemed !== undefined) && (
                          <div className="flex justify-between text-[10px] text-slate-600 pt-0.5 border-t border-slate-200">
                            <span>Loyalty Earned: +{invoice.loyaltyPointsEarned || 0} pts</span>
                            <span>Balance: {invoice.loyaltyBalanceAfter ?? 0} pts</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Bottom QR + Signature Row */}
                <div className="pt-3 border-t border-slate-200 flex items-end justify-between gap-4">
                  <div className="flex items-center gap-3">
                    {activeShop.upiId && !invoice.isReturn && !isQuoteOrChallan && (
                      <>
                        <QrCodeCanvas value={upiUri} size={76} alt="UPI Payment QR" />
                        <div className="text-[10px]">
                          <p className="font-bold text-slate-800">Scan to Pay via UPI</p>
                          <p className="font-mono-num text-slate-600">{activeShop.upiId}</p>
                        </div>
                      </>
                    )}
                  </div>
                  <div className="text-right">
                    {showSignature && activeShop.signatureDataUrl ? (
                      <img
                        src={activeShop.signatureDataUrl}
                        alt="Digital Signature"
                        className="h-12 ml-auto object-contain mb-1"
                      />
                    ) : (
                      <div className="h-10" />
                    )}
                    <p className="text-[11px] font-semibold border-t border-slate-300 pt-1 px-2">
                      For {activeShop.name} · Authorised Signatory
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

            <button
              type="button"
              onClick={() => stepTheme(1)}
              title="Next Invoice Theme"
              aria-label="Next Invoice Theme"
              className="hidden sm:inline-flex w-9 h-9 rounded-full bg-white border border-slate-300 shadow-sm items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-50 shrink-0 no-print"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      {editingBill && (
        <EditBillModal
          invoice={invoice}
          onClose={() => setEditingBill(false)}
          onSaved={(updated) => {
            setShareNotice(
              `Bill ${updated.invoiceNumber} updated · New Total ${formatINR(updated.grandTotal)}`,
            );
          }}
        />
      )}
    </div>
  );
}
