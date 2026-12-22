import QRCode from 'qrcode';
import { Party, PosInvoice, SalesDocType, ShopSettings } from '../types/pos';
import {
  buildUpiUri,
  buildWhatsAppLink,
  formatDateTimeIN,
  formatINR,
  getPaidAmountFromSplit,
  round2,
  todayISO,
} from './posMath';
import { SALES_DOC_LABELS } from './invoiceThemes';

export function getShopInitials(name: string): string {
  const words = (name || 'Store')
    .trim()
    .split(/\s+/)
    .filter((w) => /[a-zA-Z0-9]/.test(w));
  if (words.length === 0) return 'KS';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
}

export async function resizeLogoFileToDataUrl(file: File): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  const img = await loadImageElement(rawUrl);
  if (!img) return rawUrl;

  const maxSide = 220;
  const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawUrl;
  ctx.drawImage(img, 0, 0, targetW, targetH);
  return canvas.toDataURL('image/png');
}

export interface GeneratedShareImage {
  dataUrl: string;
  blob: Blob;
  file: File;
  filename: string;
}

export function downloadBlobFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function copyPngBlobToClipboard(blob: Blob): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== 'function' ||
    typeof ClipboardItem === 'undefined'
  ) {
    return false;
  }
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

export function openWhatsAppHref(href: string): void {
  const a = document.createElement('a');
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.click();
}

export function buildBillWhatsAppText(invoice: PosInvoice, shop: ShopSettings): string {
  const dt: SalesDocType = invoice.docType || (invoice.isReturn ? 'credit_note' : 'tax_invoice');
  const docMeta = SALES_DOC_LABELS[dt] || SALES_DOC_LABELS.tax_invoice;
  const isNonGst = invoice.billingMode === 'non_gst' || dt === 'non_gst_bill';
  const paidAmt = getPaidAmountFromSplit(invoice.splitPayment);
  const dueAmt = invoice.splitPayment.udhar;

  const paymentModes = [
    invoice.splitPayment.cash > 0 ? `Cash ${formatINR(invoice.splitPayment.cash)}` : '',
    invoice.splitPayment.upi > 0 ? `UPI ${formatINR(invoice.splitPayment.upi)}` : '',
    invoice.splitPayment.card > 0 ? `Card ${formatINR(invoice.splitPayment.card)}` : '',
    (invoice.splitPayment.bank || 0) > 0 ? `Bank ${formatINR(invoice.splitPayment.bank || 0)}` : '',
    (invoice.splitPayment.cheque || 0) > 0
      ? `Cheque ${formatINR(invoice.splitPayment.cheque || 0)}`
      : '',
  ].filter(Boolean);

  const lines: string[] = [];
  lines.push(`*${shop.name}*`);
  if (shop.phone) lines.push(`Phone: ${shop.phone}`);
  if (!isNonGst && shop.gstin) lines.push(`GSTIN: ${shop.gstin}`);
  lines.push('------------------------');
  const docLabel =
    isNonGst && dt === 'tax_invoice' ? SALES_DOC_LABELS.non_gst_bill.label : docMeta.label;
  lines.push(`${docLabel}: *${invoice.invoiceNumber}*`);
  lines.push(`Date: ${formatDateTimeIN(invoice.createdAt)}`);
  lines.push(`Customer: *${invoice.partyName}*`);
  lines.push('------------------------');
  lines.push('*Items:*');

  const maxListedItems = 20;
  invoice.lineItems.slice(0, maxListedItems).forEach((li, idx) => {
    lines.push(
      `${idx + 1}. ${li.name} (${li.qty} ${li.unit} x ${formatINR(li.rate)}) = *${formatINR(li.lineTotal)}*`,
    );
  });
  if (invoice.lineItems.length > maxListedItems) {
    lines.push(`...and ${invoice.lineItems.length - maxListedItems} more items`);
  }

  lines.push('------------------------');
  lines.push(`Subtotal: ${formatINR(invoice.subtotal)}`);
  if (invoice.billDiscountAmount > 0) {
    lines.push(`Discount: -${formatINR(invoice.billDiscountAmount)}`);
  }
  if (!isNonGst && invoice.taxTotal > 0) {
    lines.push(`GST Tax: ${formatINR(invoice.taxTotal)}`);
  }
  lines.push(`*Grand Total: ${formatINR(invoice.grandTotal)}*`);

  if (paidAmt > 0) {
    lines.push(`Paid: ${formatINR(paidAmt)}${paymentModes.length ? ` (${paymentModes.join(', ')})` : ''}`);
  }
  if (dueAmt > 0) {
    lines.push(`*Balance Due (Udhar): ${formatINR(dueAmt)}*`);
  }
  if (invoice.totalMrpSavings > 0) {
    lines.push(`You Saved: ${formatINR(invoice.totalMrpSavings)} on MRP`);
  }
  if (shop.upiId && dueAmt > 0) {
    lines.push(`Pay via UPI: ${shop.upiId}`);
  } else if (shop.upiId && dt === 'estimate') {
    lines.push(`UPI ID: ${shop.upiId}`);
  }
  lines.push('------------------------');
  lines.push(shop.receiptFooter || `Thank you for your business with ${shop.name}!`);

  return lines.join('\n');
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const rawParagraphs = (text || '').split(/\r?\n/);
  const result: string[] = [];

  for (const para of rawParagraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      result.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) result.push(current);
        // Handle ultra-long single word
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
              result.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) result.push(current);
  }
  return result;
}

async function canvasToShareImage(
  canvas: HTMLCanvasElement,
  filename: string,
): Promise<GeneratedShareImage> {
  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Failed to render PNG image'));
    }, 'image/png');
  });
  const file = new File([blob], filename, { type: 'image/png' });
  return { dataUrl, blob, file, filename };
}

async function makeQrCanvas(value: string, size: number): Promise<HTMLCanvasElement> {
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, value, {
    width: size,
    margin: 1,
    color: {
      dark: '#0B2545',
      light: '#FFFFFF',
    },
  });
  return qrCanvas;
}

function loadImageElement(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function drawShopLogoOnCanvas(
  ctx: CanvasRenderingContext2D,
  shop: ShopSettings,
  x: number,
  y: number,
  size: number,
) {
  ctx.fillStyle = '#FFFFFF';
  drawRoundRect(ctx, x, y, size, size, 12);
  ctx.fill();

  const img = await loadImageElement(shop.logoDataUrl);
  if (img && img.width > 0 && img.height > 0) {
    const pad = 5;
    const avail = size - pad * 2;
    const scale = Math.min(avail / img.width, avail / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, x + (size - dw) / 2, y + (size - dh) / 2, dw, dh);
    return;
  }

  // Fallback crisp Company Monogram emblem
  ctx.fillStyle = '#EA580C';
  drawRoundRect(ctx, x + 4, y + 4, size - 8, size - 8, 9);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${Math.round(size * 0.36)}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(getShopInitials(shop.name), x + size / 2, y + size * 0.63);
  ctx.textAlign = 'left';
}

export async function generatePaymentReminderImage(params: {
  party: Party;
  shop: ShopSettings;
  message?: string;
  invoices?: PosInvoice[];
}): Promise<GeneratedShareImage> {
  const { party, shop, message, invoices = [] } = params;
  const width = 840;
  const pad = 36;
  const innerW = width - pad * 2;

  // Measure wrapped message lines first
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) throw new Error('Canvas 2D context unavailable');

  const dueAmount = Math.max(0, party.currentBalance);
  const pendingBills = invoices
    .filter((inv) => inv.partyId === party.id && !inv.isReturn && inv.splitPayment.udhar > 0)
    .slice(0, 3);

  const noteText =
    (message || '').trim() ||
    `Namaste ${party.name}, gentle reminder from ${shop.name}: Your pending Udhar balance is ${formatINR(dueAmount)}. Please settle via UPI at your earliest convenience.`;

  mCtx.font = '500 18px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const noteLines = wrapTextLines(mCtx, noteText, innerW - 40);

  const headerH = 128;
  const partyCardH = 136;
  const billsSectionH = pendingBills.length > 0 ? 54 + pendingBills.length * 42 + 16 : 0;
  const noteBoxH = 44 + Math.max(2, noteLines.length) * 26 + 22;
  const upiSectionH = 200;
  const footerH = 44;
  const height = headerH + 24 + partyCardH + 18 + billsSectionH + (billsSectionH > 0 ? 18 : 0) + noteBoxH + 20 + upiSectionH + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  // Background
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, width, height);

  // Outer Card border
  ctx.fillStyle = '#FFFFFF';
  drawRoundRect(ctx, 12, 12, width - 24, height - 24, 18);
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top Header Banner (#0B2545)
  ctx.save();
  drawRoundRect(ctx, 12, 12, width - 24, headerH, 18);
  ctx.clip();
  ctx.fillStyle = '#0B2545';
  ctx.fillRect(12, 12, width - 24, headerH);
  // Orange bottom accent stripe
  ctx.fillStyle = '#EA580C';
  ctx.fillRect(12, 12 + headerH - 6, width - 24, 6);
  ctx.restore();

  // Company Logo & Store Title
  const logoSize = 64;
  await drawShopLogoOnCanvas(ctx, shop, pad, 34, logoSize);
  const titleX = pad + logoSize + 18;

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 26px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText((shop.name || 'Kirana Store').slice(0, 28), titleX, 60);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 14px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const shopSub = [shop.phone ? `Ph: ${shop.phone}` : '', shop.gstin ? `GSTIN: ${shop.gstin}` : '']
    .filter(Boolean)
    .join('   •   ');
  ctx.fillText(shopSub || shop.address || '', titleX, 86);
  if (shop.address && shopSub) {
    ctx.fillStyle = '#94A3B8';
    ctx.font = '400 12px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(shop.address.slice(0, 56), titleX, 108);
  }

  // Right Badge: PAYMENT REMINDER
  const badgeW = 216;
  const badgeH = 38;
  const badgeX = width - pad - badgeW;
  const badgeY = 36;
  ctx.fillStyle = '#EA580C';
  drawRoundRect(ctx, badgeX, badgeY, badgeW, badgeH, 10);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 14px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PAYMENT REMINDER', badgeX + badgeW / 2, badgeY + 24);
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 13px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(`Date: ${todayISO()}`, badgeX + badgeW / 2, badgeY + 60);
  ctx.textAlign = 'left';

  let cursorY = 12 + headerH + 22;

  // Party & Due Summary Card
  ctx.fillStyle = '#F8FAFC';
  drawRoundRect(ctx, pad, cursorY, innerW, partyCardH, 14);
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Left: Customer Info
  ctx.fillStyle = '#64748B';
  ctx.font = '700 12px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('CUSTOMER ACCOUNT', pad + 20, cursorY + 30);

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 24px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(party.name.slice(0, 28), pad + 20, cursorY + 64);

  ctx.fillStyle = '#475569';
  ctx.font = '500 15px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(
    [party.phone ? `Mobile: ${party.phone}` : '', party.gstin ? `GSTIN: ${party.gstin}` : '']
      .filter(Boolean)
      .join('  •  ') || 'Khata Customer',
    pad + 20,
    cursorY + 92,
  );
  if (party.lastRemindedAt) {
    ctx.fillStyle = '#64748B';
    ctx.font = '400 13px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`Last reminded: ${formatDateTimeIN(party.lastRemindedAt)}`, pad + 20, cursorY + 116);
  }

  // Right: Highlighted Due Amount Box
  const dueBoxW = 264;
  const dueBoxH = partyCardH - 24;
  const dueBoxX = pad + innerW - dueBoxW - 12;
  const dueBoxY = cursorY + 12;
  ctx.fillStyle = '#FFF7ED';
  drawRoundRect(ctx, dueBoxX, dueBoxY, dueBoxW, dueBoxH, 12);
  ctx.fill();
  ctx.strokeStyle = '#FDBA74';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'right';
  ctx.fillStyle = '#C2410C';
  ctx.font = '700 12px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('TOTAL PENDING DUE', dueBoxX + dueBoxW - 18, dueBoxY + 32);

  ctx.fillStyle = '#9A3412';
  ctx.font = '800 34px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(formatINR(dueAmount), dueBoxX + dueBoxW - 18, dueBoxY + 76);

  ctx.fillStyle = '#EA580C';
  ctx.font = '600 13px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('Kindly settle at earliest', dueBoxX + dueBoxW - 18, dueBoxY + 100);
  ctx.textAlign = 'left';

  cursorY += partyCardH + 18;

  // Pending Invoices Table (if any)
  if (pendingBills.length > 0) {
    ctx.fillStyle = '#FFFFFF';
    drawRoundRect(ctx, pad, cursorY, innerW, billsSectionH, 12);
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#0B2545';
    ctx.font = '700 13px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('RECENT PENDING BILLS', pad + 18, cursorY + 28);

    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(pad + 18, cursorY + 40);
    ctx.lineTo(pad + innerW - 18, cursorY + 40);
    ctx.stroke();

    let rowY = cursorY + 68;
    for (const inv of pendingBills) {
      ctx.fillStyle = '#0F172A';
      ctx.font = '700 15px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(inv.invoiceNumber, pad + 18, rowY);

      ctx.fillStyle = '#64748B';
      ctx.font = '500 14px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(inv.invoiceDate, pad + 210, rowY);
      ctx.fillText(`Bill: ${formatINR(inv.grandTotal)}`, pad + 370, rowY);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#C2410C';
      ctx.font = '700 15px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(`Due: ${formatINR(inv.splitPayment.udhar)}`, pad + innerW - 18, rowY);
      ctx.textAlign = 'left';

      rowY += 42;
    }

    cursorY += billsSectionH + 18;
  }

  // Message Note Box
  ctx.fillStyle = '#F8FAFC';
  drawRoundRect(ctx, pad, cursorY, innerW, noteBoxH, 12);
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#0B2545';
  ctx.font = '700 12px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('MESSAGE', pad + 20, cursorY + 26);

  ctx.fillStyle = '#1E293B';
  ctx.font = '500 18px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  let lineY = cursorY + 54;
  for (const line of noteLines) {
    if (line) ctx.fillText(line, pad + 20, lineY);
    lineY += 26;
  }

  cursorY += noteBoxH + 20;

  // UPI QR Payment Section
  ctx.fillStyle = '#ECFDF5';
  drawRoundRect(ctx, pad, cursorY, innerW, upiSectionH, 14);
  ctx.fill();
  ctx.strokeStyle = '#A7F3D0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const upiUri = buildUpiUri(shop, dueAmount, party.name);
  const qrSize = 156;
  const qrCanvas = await makeQrCanvas(upiUri, qrSize);
  const qrX = pad + 20;
  const qrY = cursorY + 22;

  ctx.fillStyle = '#FFFFFF';
  drawRoundRect(ctx, qrX - 6, qrY - 6, qrSize + 12, qrSize + 12, 10);
  ctx.fill();
  ctx.strokeStyle = '#D1FAE5';
  ctx.stroke();
  ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);

  const infoX = qrX + qrSize + 28;
  ctx.fillStyle = '#065F46';
  ctx.font = '700 13px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('SCAN & PAY INSTANTLY VIA UPI', infoX, cursorY + 46);

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 22px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(shop.upiId || 'Store UPI', infoX, cursorY + 84);

  ctx.fillStyle = '#334155';
  ctx.font = '500 15px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('Open GPay, PhonePe, Paytm, or BHIM and scan QR', infoX, cursorY + 118);

  ctx.fillStyle = '#047857';
  ctx.font = '600 16px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(
    `Amount Payable: ${formatINR(dueAmount)}${shop.phone ? `   •   Help: ${shop.phone}` : ''}`,
    infoX,
    cursorY + 150,
  );

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748B';
  ctx.font = '500 13px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(
    `Thank you for your business with ${shop.name}!`,
    width / 2,
    height - 24,
  );
  ctx.textAlign = 'left';

  const safeSlug = party.name.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '');
  const filename = `${safeSlug || 'Party'}_Payment_Reminder_${todayISO()}.png`;
  return canvasToShareImage(canvas, filename);
}

function formatBillDateHyphen(raw: string): string {
  if (!raw) return '';
  const d = new Date(raw.length === 10 ? `${raw}T00:00:00` : raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

function formatRsAmount(val: number): string {
  return `Rs ${val.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function twoDigitsToWords(n: number): string {
  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  if (n < 20) return ones[n] || '';
  const t = Math.floor(n / 10);
  const o = n % 10;
  return `${tens[t]}${o > 0 ? ` ${ones[o]}` : ''}`;
}

function threeDigitsToWords(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
  const parts: string[] = [];
  if (h > 0) parts.push(`${ones[h]} Hundred`);
  if (rem > 0) parts.push(`${h > 0 ? 'and ' : ''}${twoDigitsToWords(rem)}`);
  return parts.join(' ');
}

function numberToIndianWords(amount: number): string {
  const abs = Math.max(0, round2(amount));
  const rupees = Math.floor(abs);
  const paise = Math.round((abs - rupees) * 100);

  if (rupees === 0 && paise === 0) return 'Zero Rupees only';

  const parts: string[] = [];
  const crore = Math.floor(rupees / 10000000);
  const lakh = Math.floor((rupees % 10000000) / 100000);
  const thousand = Math.floor((rupees % 100000) / 1000);
  const rest = rupees % 1000;

  if (crore > 0) parts.push(`${twoDigitsToWords(crore % 100)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (rest > 0) parts.push(threeDigitsToWords(rest));

  let result = `${parts.join(' ').replace(/\s+/g, ' ').trim()} Rupees`;
  if (paise > 0) {
    result += ` and ${twoDigitsToWords(paise)} Paise`;
  }
  return `${result} only`;
}

export async function generateBillImage(params: {
  invoice: PosInvoice;
  shop: ShopSettings;
  partyPhone?: string;
}): Promise<GeneratedShareImage> {
  const { invoice, shop, partyPhone } = params;
  const width = 760;
  const pad = 34;
  const innerW = width - pad * 2;
  const fontStack =
    '"DM Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const accentGreen = '#8AC43F';

  const dt: SalesDocType = invoice.docType || (invoice.isReturn ? 'credit_note' : 'tax_invoice');
  const isNonGst = invoice.billingMode === 'non_gst' || dt === 'non_gst_bill';
  const isQuoteOrChallan =
    dt === 'estimate' ||
    dt === 'proforma' ||
    dt === 'sale_order' ||
    dt === 'delivery_challan';
  const paidAmt = getPaidAmountFromSplit(invoice.splitPayment);
  const dueAmt = invoice.splitPayment.udhar;
  const totalQty = round2(invoice.lineItems.reduce((s, li) => s + li.qty, 0));
  const resolvedPhone = invoice.partyPhone || partyPhone || '';

  const currentBal =
    invoice.currentBalance !== undefined ? invoice.currentBalance : invoice.splitPayment.udhar;
  const prevBal =
    invoice.previousBalance !== undefined
      ? invoice.previousBalance
      : round2(currentBal - invoice.splitPayment.udhar);

  const friendlyDocHeading =
    isNonGst && (dt === 'tax_invoice' || dt === 'non_gst_bill')
      ? 'Cash / Supply Bill'
      : dt === 'tax_invoice'
        ? 'Tax Invoice'
        : dt === 'estimate'
          ? 'Estimate / Quotation'
          : dt === 'proforma'
            ? 'Proforma Invoice'
            : dt === 'sale_order'
              ? 'Sale Order'
              : dt === 'delivery_challan'
                ? 'Delivery Challan'
                : 'Credit Note';

  // Payment Type description
  const activeModes: string[] = [];
  if (invoice.splitPayment.cash > 0) activeModes.push('Cash');
  if (invoice.splitPayment.upi > 0) activeModes.push('UPI');
  if (invoice.splitPayment.card > 0) activeModes.push('Card');
  if ((invoice.splitPayment.bank || 0) > 0) activeModes.push('Bank');
  if ((invoice.splitPayment.cheque || 0) > 0) activeModes.push('Cheque');
  if (dueAmt > 0 && activeModes.length === 0) activeModes.push('Credit (Udhar)');
  else if (dueAmt > 0) activeModes.push('Credit');
  const paymentTypeLabel = activeModes.length > 0 ? activeModes.join(' + ') : 'Cash';

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) throw new Error('Canvas 2D context unavailable');

  const showLogo = shop.showLogoOnRegular !== false;
  const showSignature = shop.showSignatureOnPrint !== false;
  const logoImg = showLogo ? await loadImageElement(shop.logoDataUrl) : null;
  const sigImg = showSignature ? await loadImageElement(shop.signatureDataUrl) : null;

  // Store header wrapping (right column ~ 470px max)
  const shopNameText = (shop.name || 'Kirana Store').toUpperCase();
  mCtx.font = `800 24px ${fontStack}`;
  const shopNameLines = wrapTextLines(mCtx, shopNameText, 460);

  mCtx.font = `400 14px ${fontStack}`;
  const addressLines = shop.address ? wrapTextLines(mCtx, shop.address, 460) : [];
  const showGstin = Boolean(!isNonGst && shop.gstin);

  // Table columns (innerW = 692)
  const colIdxX = pad + 8;
  const colNameX = pad + 42;
  const colNameMaxW = 246;
  const colQtyRightX = pad + 356;
  const colUnitCenterX = pad + 412;
  const colPriceRightX = pad + 550;
  const colAmtRightX = width - pad - 8;

  // Measure items cleanly
  const maxItems = 40;
  const displayedItems = invoice.lineItems.slice(0, maxItems);
  const overflowCount = Math.max(0, invoice.lineItems.length - maxItems);

  interface MeasuredRow {
    idx: number;
    nameLines: string[];
    subNote: string;
    qtyText: string;
    unitText: string;
    rateText: string;
    amtText: string;
    rowHeight: number;
  }

  mCtx.font = `600 14px ${fontStack}`;
  const measuredRows: MeasuredRow[] = displayedItems.map((li, idx) => {
    const nameLines = wrapTextLines(mCtx, (li.name || '').toUpperCase(), colNameMaxW);
    const subNote = li.customItemNote || '';
    const textH = Math.max(1, nameLines.length) * 19 + (subNote ? 16 : 0);
    const unitPretty =
      li.unit === 'PACK'
        ? 'Pac'
        : li.unit
          ? `${li.unit[0]}${li.unit.slice(1).toLowerCase()}`
          : '-';
    return {
      idx: idx + 1,
      nameLines: nameLines.length ? nameLines : ['ITEM'],
      subNote,
      qtyText: String(li.qty),
      unitText: unitPretty,
      rateText: formatRsAmount(li.rate),
      amtText: formatRsAmount(li.lineTotal),
      rowHeight: textH + 20,
    };
  });

  // Measure left column words
  const leftColW = 344;
  const colGap = 24;
  const rightColX = pad + leftColW + colGap;
  const rightColW = innerW - leftColW - colGap;

  const wordsText = numberToIndianWords(invoice.grandTotal);
  mCtx.font = `400 14px ${fontStack}`;
  const wordsLines = wrapTextLines(mCtx, wordsText, leftColW - 14);

  // Measure right column amount rows
  const amountRows: Array<{
    label: string;
    value: string;
    bold?: boolean;
    borderTop?: boolean;
    borderBottom?: boolean;
  }> = [{ label: 'Sub Total', value: formatRsAmount(invoice.subtotal) }];

  if (!isNonGst && invoice.taxTotal > 0) {
    amountRows.push({ label: 'GST Tax', value: formatRsAmount(invoice.taxTotal) });
  }
  if (invoice.billDiscountAmount > 0) {
    amountRows.push({
      label: `Discount (${invoice.billDiscountPct}%)`,
      value: `-${formatRsAmount(invoice.billDiscountAmount)}`,
    });
  }
  amountRows.push({
    label: 'Total',
    value: formatRsAmount(invoice.grandTotal),
    bold: true,
    borderTop: true,
    borderBottom: true,
  });
  if (!isQuoteOrChallan) {
    amountRows.push({ label: 'Received', value: formatRsAmount(paidAmt) });
    amountRows.push({
      label: 'Balance',
      value: formatRsAmount(dueAmt),
      borderBottom: true,
    });
  }
  if (invoice.totalMrpSavings > 0) {
    amountRows.push({
      label: 'You Saved',
      value: formatRsAmount(invoice.totalMrpSavings),
      bold: true,
    });
  }
  if (!isQuoteOrChallan) {
    amountRows.push({ label: 'Previous Balance', value: formatRsAmount(prevBal) });
    amountRows.push({ label: 'Current Balance', value: formatRsAmount(currentBal) });
  }

  // Height calculations
  const topPad = 28;
  const headerTextH =
    shopNameLines.length * 28 +
    addressLines.length * 19 +
    19 + // Phone
    19 + // State
    (showGstin ? 19 : 0);
  const headerBlockH = Math.max(92, headerTextH) + 20;
  const titleBlockH = 38;

  const partyExtraCount =
    (resolvedPhone ? 1 : 0) + (invoice.partyGstin && !isNonGst ? 1 : 0);
  const metaBlockH = Math.max(76, 52 + partyExtraCount * 20) + 18;

  const tableHeaderH = 38;
  const itemsBlockH =
    measuredRows.reduce((s, r) => s + r.rowHeight, 0) + (overflowCount > 0 ? 28 : 0);
  const tableTotalRowH = 44;

  const barH = 30;
  const showUpiQr = Boolean(shop.upiId && !invoice.isReturn && !isQuoteOrChallan);
  const leftSectionH =
    barH +
    14 +
    wordsLines.length * 20 +
    18 +
    barH +
    14 +
    24 +
    (showUpiQr ? 116 : 0);

  const amountsTableH = barH + 8 + amountRows.length * 32;
  const signatoryBlockH = 34 + (sigImg ? 64 : 52) + 26;
  const rightSectionH = amountsTableH + 22 + signatoryBlockH;

  const lowerSectionH = Math.max(leftSectionH, rightSectionH);
  const bottomPad = 28;

  const height =
    topPad +
    headerBlockH +
    titleBlockH +
    metaBlockH +
    tableHeaderH +
    itemsBlockH +
    tableTotalRowH +
    20 +
    lowerSectionH +
    bottomPad;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  // Crisp White Invoice Background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);

  let cursorY = topPad;

  // 1. Header: Logo (Left) + Store Info (Right)
  if (showLogo) {
    if (logoImg && logoImg.width > 0 && logoImg.height > 0) {
      const box = 88;
      const scale = Math.min(box / logoImg.width, box / logoImg.height);
      const dw = logoImg.width * scale;
      const dh = logoImg.height * scale;
      ctx.drawImage(logoImg, pad + (box - dw) / 2, cursorY + (box - dh) / 2, dw, dh);
    } else {
      const r = 40;
      const cx = pad + r;
      const cy = cursorY + r;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 24px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.fillText(getShopInitials(shop.name), cx, cy + 9);
      ctx.textAlign = 'left';
    }
  }

  let hdrY = cursorY + 20;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 24px ${fontStack}`;
  for (const line of shopNameLines) {
    ctx.fillText(line, width - pad, hdrY);
    hdrY += 28;
  }

  ctx.fillStyle = '#1E293B';
  ctx.font = `400 14px ${fontStack}`;
  for (const line of addressLines) {
    ctx.fillText(line, width - pad, hdrY);
    hdrY += 19;
  }
  ctx.fillText(`Phone no.: ${shop.phone}`, width - pad, hdrY);
  hdrY += 19;
  ctx.fillText(`State: ${shop.stateCode}-${shop.stateName}`, width - pad, hdrY);
  hdrY += 19;
  if (showGstin) {
    ctx.font = `600 13.5px ${fontStack}`;
    ctx.fillText(`GSTIN: ${shop.gstin}`, width - pad, hdrY);
  }
  ctx.textAlign = 'left';

  cursorY += headerBlockH;

  // 2. Centered Document Title
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 21px ${fontStack}`;
  ctx.fillText(friendlyDocHeading, width / 2, cursorY + 18);
  ctx.textAlign = 'left';
  cursorY += titleBlockH;

  // 3. Bill To (Left) & Invoice Details (Right)
  let leftY = cursorY + 14;
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 14px ${fontStack}`;
  ctx.fillText('Bill To', pad, leftY);
  leftY += 24;

  ctx.font = `700 15px ${fontStack}`;
  ctx.fillText((invoice.partyName || 'Cash Sale').toUpperCase().slice(0, 32), pad, leftY);
  leftY += 22;

  ctx.font = `400 14px ${fontStack}`;
  ctx.fillStyle = '#1E293B';
  if (resolvedPhone) {
    ctx.fillText(`Contact No.: ${resolvedPhone}`, pad, leftY);
    leftY += 20;
  }
  if (invoice.partyGstin && !isNonGst) {
    ctx.fillText(`GSTIN: ${invoice.partyGstin}`, pad, leftY);
  }

  let rightY = cursorY + 14;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 14px ${fontStack}`;
  ctx.fillText('Invoice Details', width - pad, rightY);
  rightY += 24;

  ctx.fillStyle = '#1E293B';
  ctx.font = `400 14px ${fontStack}`;
  ctx.fillText(`Invoice No.: ${invoice.invoiceNumber}`, width - pad, rightY);
  rightY += 22;
  ctx.fillText(
    `Date: ${formatBillDateHyphen(invoice.invoiceDate || invoice.createdAt)}`,
    width - pad,
    rightY,
  );
  ctx.textAlign = 'left';

  cursorY += metaBlockH;

  // 4. Green Table Header Bar
  ctx.fillStyle = accentGreen;
  ctx.fillRect(pad, cursorY, innerW, tableHeaderH);

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 14px ${fontStack}`;
  const thTextY = cursorY + 24;
  ctx.fillText('#', colIdxX, thTextY);
  ctx.fillText('Item Name', colNameX, thTextY);
  ctx.textAlign = 'right';
  ctx.fillText('Quantity', colQtyRightX, thTextY);
  ctx.textAlign = 'center';
  ctx.fillText('Unit', colUnitCenterX, thTextY);
  ctx.textAlign = 'right';
  ctx.fillText('Price/Unit', colPriceRightX, thTextY);
  ctx.fillText('Amount', colAmtRightX, thTextY);
  ctx.textAlign = 'left';

  cursorY += tableHeaderH;

  // 5. Item Rows with Dark Line After Every Item
  for (const row of measuredRows) {
    const textStartY = cursorY + 22;
    ctx.fillStyle = '#0F172A';
    ctx.font = `500 14px ${fontStack}`;
    ctx.fillText(String(row.idx), colIdxX, textStartY);

    ctx.font = `700 14px ${fontStack}`;
    let lineY = textStartY;
    for (const nl of row.nameLines) {
      ctx.fillText(nl, colNameX, lineY);
      lineY += 19;
    }
    if (row.subNote) {
      ctx.fillStyle = '#475569';
      ctx.font = `400 12px ${fontStack}`;
      ctx.fillText(row.subNote.slice(0, 34), colNameX, lineY);
    }

    ctx.fillStyle = '#0F172A';
    ctx.font = `500 14px ${fontStack}`;
    ctx.textAlign = 'right';
    ctx.fillText(row.qtyText, colQtyRightX, textStartY);
    ctx.textAlign = 'center';
    ctx.fillText(row.unitText, colUnitCenterX, textStartY);
    ctx.textAlign = 'right';
    ctx.fillText(row.rateText, colPriceRightX, textStartY);
    ctx.fillText(row.amtText, colAmtRightX, textStartY);
    ctx.textAlign = 'left';

    cursorY += row.rowHeight;
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(pad, cursorY);
    ctx.lineTo(width - pad, cursorY);
    ctx.stroke();
  }

  if (overflowCount > 0) {
    ctx.fillStyle = '#475569';
    ctx.font = `500 13px ${fontStack}`;
    ctx.fillText(`+ ${overflowCount} more item(s) on invoice`, colNameX, cursorY + 20);
    cursorY += 28;
  }

  // 6. Total Row
  const totTextY = cursorY + 28;
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 15px ${fontStack}`;
  ctx.fillText('Total', colNameX, totTextY);
  ctx.textAlign = 'right';
  ctx.fillText(String(totalQty), colQtyRightX, totTextY);
  ctx.fillText(formatRsAmount(invoice.grandTotal), colAmtRightX, totTextY);
  ctx.textAlign = 'left';

  cursorY += tableTotalRowH;
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(pad, cursorY);
  ctx.lineTo(width - pad, cursorY);
  ctx.stroke();

  cursorY += 20;

  // 7. Two-Column Lower Section
  // Left Column: Invoice Amount In Words + Payment Type + Optional UPI QR
  let leftCurY = cursorY;

  ctx.fillStyle = accentGreen;
  ctx.fillRect(pad, leftCurY, leftColW, barH);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 14px ${fontStack}`;
  ctx.fillText('Invoice Amount In Words', pad + 10, leftCurY + 20);
  leftCurY += barH + 22;

  ctx.fillStyle = '#0F172A';
  ctx.font = `400 14px ${fontStack}`;
  for (const wLine of wordsLines) {
    ctx.fillText(wLine, pad + 4, leftCurY);
    leftCurY += 20;
  }
  leftCurY += 12;

  ctx.fillStyle = accentGreen;
  ctx.fillRect(pad, leftCurY, leftColW, barH);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 14px ${fontStack}`;
  ctx.fillText('Payment Type', pad + 10, leftCurY + 20);
  leftCurY += barH + 22;

  ctx.fillStyle = '#0F172A';
  ctx.font = `500 14px ${fontStack}`;
  ctx.fillText(paymentTypeLabel, pad + 4, leftCurY);

  if (showUpiQr) {
    leftCurY += 16;
    const qrSize = 78;
    const upiAmount = invoice.splitPayment.upi > 0 ? invoice.splitPayment.upi : invoice.grandTotal;
    const upiUri = buildUpiUri(shop, upiAmount, invoice.invoiceNumber);
    const qrCanvas = await makeQrCanvas(upiUri, qrSize);
    ctx.drawImage(qrCanvas, pad + 4, leftCurY, qrSize, qrSize);
    ctx.fillStyle = '#334155';
    ctx.font = `600 12px ${fontStack}`;
    ctx.fillText('Scan & Pay via UPI', pad + qrSize + 14, leftCurY + 30);
    ctx.font = `500 12px ${fontStack}`;
    ctx.fillStyle = '#0F172A';
    ctx.fillText(shop.upiId, pad + qrSize + 14, leftCurY + 50);
  }

  // Right Column: Amounts + Authorised Signatory
  let rightCurY = cursorY;

  ctx.fillStyle = accentGreen;
  ctx.fillRect(rightColX, rightCurY, rightColW, barH);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 14px ${fontStack}`;
  ctx.fillText('Amounts', rightColX + 10, rightCurY + 20);
  rightCurY += barH + 6;

  for (const r of amountRows) {
    if (r.borderTop) {
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(rightColX, rightCurY);
      ctx.lineTo(rightColX + rightColW, rightCurY);
      ctx.stroke();
    }

    const rowTextY = rightCurY + 21;
    ctx.fillStyle = '#0F172A';
    ctx.font = `${r.bold ? '700' : '400'} 14px ${fontStack}`;
    ctx.fillText(r.label, rightColX + 8, rowTextY);
    ctx.textAlign = 'right';
    ctx.fillText(r.value, rightColX + rightColW - 8, rowTextY);
    ctx.textAlign = 'left';

    rightCurY += 32;
    if (r.borderBottom) {
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(rightColX, rightCurY);
      ctx.lineTo(rightColX + rightColW, rightCurY);
      ctx.stroke();
    }
  }

  // Signatory block under Amounts
  rightCurY += 28;
  ctx.textAlign = 'center';
  const sigCenterX = rightColX + rightColW / 2;
  ctx.fillStyle = '#0F172A';
  ctx.font = `400 14px ${fontStack}`;
  ctx.fillText(`For: ${(shop.name || 'Kirana Store').toUpperCase()}`, sigCenterX, rightCurY);
  rightCurY += 12;

  if (sigImg && sigImg.width > 0 && sigImg.height > 0) {
    const maxSigW = 160;
    const maxSigH = 54;
    const scale = Math.min(maxSigW / sigImg.width, maxSigH / sigImg.height);
    const sw = sigImg.width * scale;
    const sh = sigImg.height * scale;
    ctx.drawImage(sigImg, sigCenterX - sw / 2, rightCurY + (maxSigH - sh) / 2, sw, sh);
    rightCurY += 66;
  } else {
    rightCurY += 54;
  }

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 14px ${fontStack}`;
  ctx.fillText('Authorized Signatory', sigCenterX, rightCurY);
  ctx.textAlign = 'left';

  const safeNum = invoice.invoiceNumber.replace(/[^a-z0-9_-]+/gi, '_');
  const filename = `Bill_${safeNum}.png`;
  return canvasToShareImage(canvas, filename);
}

export async function shareBillImageOnWhatsApp(params: {
  invoice: PosInvoice;
  shop: ShopSettings;
  partyPhone?: string;
}): Promise<string> {
  const { invoice, shop, partyPhone } = params;
  const resolvedPhone = invoice.partyPhone || partyPhone || '';
  const billWaText = buildBillWhatsAppText(invoice, shop);
  const rendered = await generateBillImage({
    invoice,
    shop,
    partyPhone: resolvedPhone,
  });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    navigator.canShare?.({ files: [rendered.file] })
  ) {
    try {
      await navigator.share({
        title: `${invoice.invoiceNumber} — ${shop.name}`,
        text: billWaText,
        files: [rendered.file],
      });
      return `Shared bill image ${rendered.filename}.`;
    } catch {
      // User canceled or iframe blocked navigator.share — fall through to WhatsApp link + image download
    }
  }

  const copiedOk = await copyPngBlobToClipboard(rendered.blob);
  downloadBlobFile(rendered.blob, rendered.filename);
  openWhatsAppHref(buildWhatsAppLink(resolvedPhone, billWaText));

  return copiedOk
    ? `Bill image ${rendered.filename} copied & downloaded — paste (Ctrl+V) or attach in WhatsApp chat!`
    : `Downloaded bill image ${rendered.filename} — attach the PNG image in WhatsApp chat.`;
}
