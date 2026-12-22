import React, { useMemo, useState } from 'react';
import {
  BellRing,
  Check,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Gift,
  Image as ImageIcon,
  IndianRupee,
  Loader2,
  MessageCircle,
  MessageSquare,
  Plus,
  Printer,
  Receipt,
  Search,
  Share2,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { isPostedFinancialSale, usePosStore } from '../contexts/PosStoreContext';
import {
  CustomerSegment,
  Party,
  PartyKind,
  PosInvoice,
  ReminderSchedule,
  SalesDocType,
} from '../types/pos';
import {
  buildSmsLink,
  buildUpiUri,
  buildWhatsAppLink,
  computeNextReminderDate,
  downloadCsvFile,
  formatDateTimeIN,
  formatINR,
  getPaidAmountFromSplit,
  round2,
  todayISO,
} from '../utils/posMath';
import { generatePartyStatementPdf } from '../utils/partyStatementPdf';
import {
  copyPngBlobToClipboard,
  downloadBlobFile,
  generatePaymentReminderImage,
  openWhatsAppHref,
  shareBillImageOnWhatsApp,
} from '../utils/shareCardImage';
import { SALES_DOC_LABELS } from '../utils/invoiceThemes';
import { ThermalReceiptModal } from '../components/ThermalReceiptModal';
import { QrCodeCanvas } from '../components/QrCodeCanvas';

const DEFAULT_GROUPS = [
  'VIP Regular',
  'Housing Society',
  'HoReCa / Mess',
  'Kirana Reseller',
  'Wholesale Buyer',
  'FMCG Distributor',
  'Mandi / Grains',
  'Dairy & Cold Chain',
];

const SCHEDULE_LABELS: Record<ReminderSchedule, string> = {
  none: 'Manual Only',
  weekly: 'Every 7 Days',
  biweekly: 'Every 15 Days',
  monthly: 'Monthly',
};

export function KhataPartiesView() {
  const {
    dbState,
    activeStaff,
    saveParty,
    deleteParty,
    markPartyReminded,
    recordKhataPayment,
    collectInvoicePayment,
  } = usePosStore();
  const { parties, invoices, purchases, khataTxns, items, shop } = dbState;

  const [tab, setTab] = useState<'customer' | 'supplier' | 'reminders'>('customer');
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [confirmDeletePartyId, setConfirmDeletePartyId] = useState<string | null>(null);

  // Add / Edit Party Profile modal
  const [partyModalOpen, setPartyModalOpen] = useState(false);
  const [editingParty, setEditingParty] = useState<Party | null>(null);
  const [partyKind, setPartyKind] = useState<PartyKind>('customer');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [segment, setSegment] = useState<CustomerSegment>('udhar');
  const [groupName, setGroupName] = useState('');
  const [gstin, setGstin] = useState('');
  const [stateCode, setStateCode] = useState('27');
  const [address, setAddress] = useState('');
  const [openingBal, setOpeningBal] = useState('0');
  const [openingType, setOpeningType] = useState<'receivable' | 'payable'>('receivable');
  const [creditLimit, setCreditLimit] = useState('5000');
  const [loyaltyPts, setLoyaltyPts] = useState('0');
  const [reminderSched, setReminderSched] = useState<ReminderSchedule>('none');
  const [customPrices, setCustomPrices] = useState<Record<string, number>>({});
  const [pricePickerItemId, setPricePickerItemId] = useState('');
  const [pricePickerRate, setPricePickerRate] = useState('');

  // Record Payment modal
  const [payParty, setPayParty] = useState<Party | null>(null);
  const [payAmt, setPayAmt] = useState('');
  const [payMode, setPayMode] = useState<'cash' | 'upi' | 'bank' | 'card' | 'cheque'>('upi');
  const [payChequeNo, setPayChequeNo] = useState('');
  const [payNote, setPayNote] = useState('');

  // WhatsApp / SMS + PDF / Image Reminder modal
  const [waParty, setWaParty] = useState<Party | null>(null);
  const [waMsg, setWaMsg] = useState('');
  const [waLoading, setWaLoading] = useState(false);
  const [pdfGenerating, setPdfGenerating] = useState(false);
  const [imgGenerating, setImgGenerating] = useState(false);
  const [reminderPreviewUrl, setReminderPreviewUrl] = useState<string>('');
  const [pdfNotice, setPdfNotice] = useState('');
  const [copied, setCopied] = useState(false);
  const [imgCopied, setImgCopied] = useState(false);

  // Party Bills & Statement modal
  const [billsPartyId, setBillsPartyId] = useState<string | null>(null);
  const [billsModalTab, setBillsModalTab] = useState<'bills' | 'ledger' | 'pricing'>('bills');
  const [previewInvoice, setPreviewInvoice] = useState<PosInvoice | null>(null);
  const [inlineDueInvId, setInlineDueInvId] = useState<string | null>(null);
  const [inlineDueAmt, setInlineDueAmt] = useState('');
  const [inlineDueMode, setInlineDueMode] = useState<'cash' | 'upi' | 'card' | 'bank' | 'cheque'>(
    'cash',
  );
  const [inlineChequeNo, setInlineChequeNo] = useState('');

  const today = todayISO();

  const billsParty = useMemo(
    () => parties.find((p) => p.id === billsPartyId) || null,
    [parties, billsPartyId],
  );

  const partyBillCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of invoices) {
      map.set(inv.partyId, (map.get(inv.partyId) ?? 0) + 1);
    }
    for (const pur of purchases) {
      map.set(pur.supplierId, (map.get(pur.supplierId) ?? 0) + 1);
    }
    return map;
  }, [invoices, purchases]);

  const distinctGroups = useMemo(() => {
    const set = new Set<string>();
    for (const p of parties) {
      if (p.groupName?.trim()) set.add(p.groupName.trim());
    }
    return Array.from(set).sort();
  }, [parties]);

  const scheduledDueParties = useMemo(() => {
    return parties
      .filter((p) => p.kind === 'customer' && p.currentBalance > 0)
      .sort((a, b) => {
        const aDue = a.nextReminderDate && a.nextReminderDate <= today ? 0 : 1;
        const bDue = b.nextReminderDate && b.nextReminderDate <= today ? 0 : 1;
        if (aDue !== bDue) return aDue - bDue;
        return b.currentBalance - a.currentBalance;
      });
  }, [parties, today]);

  const overdueReminderCount = useMemo(
    () =>
      scheduledDueParties.filter(
        (p) => p.nextReminderDate && p.nextReminderDate <= today,
      ).length,
    [scheduledDueParties, today],
  );

  const selectedPartyInvoices = useMemo(() => {
    if (!billsParty || billsParty.kind !== 'customer') return [];
    return invoices.filter((inv) => inv.partyId === billsParty.id);
  }, [billsParty, invoices]);

  const selectedPartyPurchases = useMemo(() => {
    if (!billsParty || billsParty.kind !== 'supplier') return [];
    return purchases.filter((pur) => pur.supplierId === billsParty.id);
  }, [billsParty, purchases]);

  const selectedPartyKhata = useMemo(() => {
    if (!billsParty) return [];
    return khataTxns.filter((tx) => tx.partyId === billsParty.id);
  }, [billsParty, khataTxns]);

  const filtered = useMemo(() => {
    if (tab === 'reminders') return [];
    const q = search.trim().toLowerCase();
    return parties.filter((p) => {
      if (p.kind !== tab) return false;
      if (groupFilter !== 'all' && (p.groupName || '') !== groupFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.phone || '').includes(q) ||
        (p.gstin || '').toLowerCase().includes(q) ||
        (p.groupName || '').toLowerCase().includes(q)
      );
    });
  }, [parties, tab, groupFilter, search]);

  const totalToCollect = useMemo(
    () => parties.filter((p) => p.currentBalance > 0).reduce((s, p) => s + p.currentBalance, 0),
    [parties],
  );
  const totalToPay = useMemo(
    () =>
      parties
        .filter((p) => p.currentBalance < 0)
        .reduce((s, p) => s + Math.abs(p.currentBalance), 0),
    [parties],
  );
  const totalLoyaltyPool = useMemo(
    () => parties.reduce((s, p) => s + (p.loyaltyPoints ?? 0), 0),
    [parties],
  );

  function openNewPartyModal() {
    const kind: PartyKind = tab === 'supplier' ? 'supplier' : 'customer';
    setEditingParty(null);
    setPartyKind(kind);
    setName('');
    setPhone('');
    setSegment(kind === 'supplier' ? 'wholesale' : 'udhar');
    setGroupName(kind === 'supplier' ? 'FMCG Distributor' : 'VIP Regular');
    setGstin('');
    setStateCode(shop.stateCode || '27');
    setAddress('');
    setOpeningBal('0');
    setOpeningType(kind === 'supplier' ? 'payable' : 'receivable');
    setCreditLimit(kind === 'supplier' ? '50000' : '5000');
    setLoyaltyPts('0');
    setReminderSched('none');
    setCustomPrices({});
    setPricePickerItemId(items[0]?.id || '');
    setPricePickerRate('');
    setPartyModalOpen(true);
  }

  function openEditPartyModal(p: Party) {
    setEditingParty(p);
    setPartyKind(p.kind);
    setName(p.name);
    setPhone(p.phone);
    setSegment(p.segment);
    setGroupName(p.groupName || '');
    setGstin(p.gstin || '');
    setStateCode(p.stateCode || '27');
    setAddress(p.address || '');
    const ob = p.openingBalance ?? 0;
    setOpeningBal(String(Math.abs(ob)));
    setOpeningType(ob < 0 || (ob === 0 && p.kind === 'supplier') ? 'payable' : 'receivable');
    setCreditLimit(String(p.creditLimit || 0));
    setLoyaltyPts(String(p.loyaltyPoints ?? 0));
    setReminderSched(p.reminderSchedule || 'none');
    setCustomPrices({ ...(p.customPrices || {}) });
    setPricePickerItemId(items[0]?.id || '');
    setPricePickerRate('');
    setPartyModalOpen(true);
  }

  function addCustomPriceRow() {
    if (!pricePickerItemId) return;
    const rate = round2(Number(pricePickerRate) || 0);
    if (rate <= 0) return;
    setCustomPrices((prev) => ({ ...prev, [pricePickerItemId]: rate }));
    setPricePickerRate('');
  }

  function handleSaveParty(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const rawOpening = round2(Math.max(0, Number(openingBal) || 0));
    const signedOpening = openingType === 'payable' ? -rawOpening : rawOpening;

    // Keep currentBalance synced with openingBalance delta on edits
    const prevOpening = editingParty?.openingBalance ?? 0;
    const nextCurrentBalance = editingParty
      ? round2(editingParty.currentBalance + (signedOpening - prevOpening))
      : signedOpening;

    saveParty(
      {
        kind: partyKind,
        segment: partyKind === 'supplier' ? 'wholesale' : segment,
        groupName: groupName.trim() || undefined,
        name: name.trim(),
        phone: phone.trim(),
        gstin: gstin.trim().toUpperCase() || undefined,
        stateCode: stateCode.trim() || '27',
        address: address.trim() || undefined,
        openingBalance: signedOpening,
        creditLimit: round2(Math.max(0, Number(creditLimit) || 0)),
        currentBalance: nextCurrentBalance,
        customPrices: Object.keys(customPrices).length > 0 ? customPrices : undefined,
        loyaltyPoints:
          partyKind === 'customer' ? Math.max(0, Math.floor(Number(loyaltyPts) || 0)) : undefined,
        reminderSchedule: partyKind === 'customer' ? reminderSched : undefined,
        nextReminderDate:
          partyKind === 'customer'
            ? editingParty?.reminderSchedule === reminderSched && editingParty?.nextReminderDate
              ? editingParty.nextReminderDate
              : computeNextReminderDate(reminderSched, today)
            : undefined,
        lastRemindedAt: editingParty?.lastRemindedAt,
      },
      editingParty?.id,
    );
    setPartyModalOpen(false);
    setEditingParty(null);
  }

  function handleSaveKhataPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payParty) return;
    const amt = Number(payAmt) || 0;
    if (amt <= 0) return;
    recordKhataPayment({
      partyId: payParty.id,
      type: payParty.kind === 'supplier' ? 'payment_out' : 'payment_in',
      amount: amt,
      mode: payMode,
      chequeNo: payMode === 'cheque' ? payChequeNo : undefined,
      date: todayISO(),
      note:
        payNote.trim() ||
        (payMode === 'cheque' && payChequeNo.trim()
          ? `Cheque #${payChequeNo.trim()} settlement`
          : 'Khata settlement'),
    });
    setPayParty(null);
    setPayAmt('');
    setPayChequeNo('');
    setPayNote('');
  }

  function buildReminderText(party: Party): string {
    return `Namaste ${party.name},\nGentle reminder from ${shop.name}: Your current Udhar khata balance is ${formatINR(party.currentBalance)}.\nPlease settle at your earliest convenience via UPI: ${shop.upiId}.\nThank you!`;
  }

  function openReminderModal(party: Party) {
    setWaParty(party);
    setCopied(false);
    setImgCopied(false);
    setPdfNotice('');
    setReminderPreviewUrl('');
    const initialMsg = buildReminderText(party);
    setWaMsg(initialMsg);
    void refreshReminderPreview(party, initialMsg);
  }

  async function refreshReminderPreview(party: Party, msgText: string) {
    try {
      const rendered = await generatePaymentReminderImage({
        party,
        shop,
        message: msgText,
        invoices,
      });
      setReminderPreviewUrl(rendered.dataUrl);
    } catch {
      setReminderPreviewUrl('');
    }
  }

  async function draftAiReminder() {
    if (!waParty) return;
    setWaLoading(true);
    try {
      const res = await fetch('/api/ai/payment-followup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeName: shop.name,
          upiId: shop.upiId,
          partyName: waParty.name,
          balanceDue: waParty.currentBalance,
          tone: 'polite',
          lang: 'en',
        }),
      });
      const data = await res.json();
      if (res.ok && data.message) setWaMsg(data.message);
    } finally {
      setWaLoading(false);
    }
  }

  async function handleDownloadPartyPdf(party: Party) {
    setPdfGenerating(true);
    setPdfNotice('');
    try {
      const { doc, filename } = await generatePartyStatementPdf({
        party,
        shop,
        invoices,
        purchases,
        khataTxns,
      });
      doc.save(filename);
      setPdfNotice(`Saved ${filename}`);
    } finally {
      setPdfGenerating(false);
    }
  }

  async function handleAttachPdfAndSend(channel: 'whatsapp' | 'sms' | 'share') {
    if (!waParty) return;
    setPdfGenerating(true);
    setPdfNotice('');
    try {
      const { doc, filename, file } = await generatePartyStatementPdf({
        party: waParty,
        shop,
        invoices,
        purchases,
        khataTxns,
      });

      if (
        channel === 'share' &&
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        navigator.canShare?.({ files: [file] })
      ) {
        await navigator.share({
          title: `${waParty.name} — Payment Reminder & Statement`,
          text: waMsg,
          files: [file],
        });
        markPartyReminded(waParty.id);
        setPdfNotice(`Shared ${filename} with reminder.`);
        return;
      }

      // Download PDF statement cleanly so user can attach it directly in WhatsApp / SMS
      doc.save(filename);
      markPartyReminded(waParty.id);
      setPdfNotice(`Downloaded ${filename} for attachment.`);

      const href =
        channel === 'sms'
          ? buildSmsLink(waParty.phone, waMsg)
          : buildWhatsAppLink(waParty.phone, waMsg);
      const a = document.createElement('a');
      a.href = href;
      if (channel !== 'sms') {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      a.click();
    } finally {
      setPdfGenerating(false);
    }
  }

  async function handleReminderImageAction(
    mode: 'download' | 'copy' | 'share' | 'whatsapp',
  ) {
    if (!waParty) return;
    setImgGenerating(true);
    setPdfNotice('');
    try {
      const rendered = await generatePaymentReminderImage({
        party: waParty,
        shop,
        message: waMsg,
        invoices,
      });
      setReminderPreviewUrl(rendered.dataUrl);

      if (mode === 'download') {
        downloadBlobFile(rendered.blob, rendered.filename);
        setPdfNotice(`Saved reminder card ${rendered.filename}`);
        return;
      }

      if (mode === 'copy') {
        const ok = await copyPngBlobToClipboard(rendered.blob);
        if (ok) {
          setImgCopied(true);
          setTimeout(() => setImgCopied(false), 2000);
          setPdfNotice('Reminder card image copied! Paste (Ctrl+V) directly into WhatsApp chat.');
        } else {
          downloadBlobFile(rendered.blob, rendered.filename);
          setPdfNotice(`Clipboard image copy unavailable here — saved ${rendered.filename} instead.`);
        }
        return;
      }

      if (
        mode === 'share' &&
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        navigator.canShare?.({ files: [rendered.file] })
      ) {
        await navigator.share({
          title: `${waParty.name} — Payment Reminder`,
          text: waMsg,
          files: [rendered.file],
        });
        markPartyReminded(waParty.id);
        setPdfNotice(`Shared reminder image ${rendered.filename}.`);
        return;
      }

      if (
        mode === 'whatsapp' &&
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        navigator.canShare?.({ files: [rendered.file] })
      ) {
        try {
          await navigator.share({
            title: `${waParty.name} — Payment Reminder`,
            text: waMsg,
            files: [rendered.file],
          });
          markPartyReminded(waParty.id);
          setPdfNotice(`Shared reminder image ${rendered.filename}.`);
          return;
        } catch {
          // Fall through to download + WhatsApp link if share was dismissed
        }
      }

      // Copy to clipboard when possible + download PNG + open WhatsApp Web/App
      const copiedOk = await copyPngBlobToClipboard(rendered.blob);
      downloadBlobFile(rendered.blob, rendered.filename);
      markPartyReminded(waParty.id);
      setPdfNotice(
        copiedOk
          ? `Downloaded ${rendered.filename} & copied image to clipboard — paste or attach in WhatsApp!`
          : `Downloaded ${rendered.filename} — attach the image in the WhatsApp chat.`,
      );
      openWhatsAppHref(buildWhatsAppLink(waParty.phone, waMsg));
    } finally {
      setImgGenerating(false);
    }
  }

  function exportPartyBillsCsv() {
    if (!billsParty) return;
    if (billsParty.kind === 'customer') {
      downloadCsvFile(
        `${billsParty.name.replace(/\s+/g, '_')}_bills.csv`,
        ['Bill #', 'Date', 'Items', 'Bill Total', 'Cash', 'UPI', 'Card', 'Bank', 'Cheque', 'Udhar Due'],
        selectedPartyInvoices.map((inv) => [
          inv.invoiceNumber,
          inv.invoiceDate,
          inv.lineItems.map((l) => `${l.name} (${l.qty} ${l.unit})`).join('; '),
          inv.grandTotal,
          inv.splitPayment.cash,
          inv.splitPayment.upi,
          inv.splitPayment.card,
          inv.splitPayment.bank || 0,
          inv.splitPayment.cheque || 0,
          inv.splitPayment.udhar,
        ]),
      );
    } else {
      downloadCsvFile(
        `${billsParty.name.replace(/\s+/g, '_')}_purchase_bills.csv`,
        ['Purchase Bill #', 'Date', 'Items', 'Bill Total', 'Paid', 'Credit Due'],
        selectedPartyPurchases.map((pur) => [
          pur.invoiceNumber,
          pur.invoiceDate,
          pur.items.map((l) => `${l.name} (${l.qty} ${l.unit})`).join('; '),
          pur.grandTotal,
          pur.paidAmount,
          round2(Math.max(0, pur.grandTotal - pur.paidAmount)),
        ]),
      );
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Party Ledger (Khata), Custom Pricing & Payment Collection
          </h2>
          <p className="text-xs text-slate-500 font-mono-num">
            Udhar to Collect: {formatINR(totalToCollect)} · Supplier Payables:{' '}
            {formatINR(totalToPay)}
            {shop.loyaltyEnabled !== false ? ` · Loyalty Pool: ${totalLoyaltyPool} pts` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={openNewPartyModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 rounded-lg hover:bg-orange-700 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Add {tab === 'supplier' ? 'Supplier' : 'Customer'}
        </button>
      </div>

      {/* Tabs & Search / Group Filter */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('customer')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${
              tab === 'customer' ? 'bg-[#0B2545] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Customers & Udhar ({parties.filter((p) => p.kind === 'customer').length})
          </button>
          <button
            type="button"
            onClick={() => setTab('supplier')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${
              tab === 'supplier' ? 'bg-[#0B2545] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Suppliers ({parties.filter((p) => p.kind === 'supplier').length})
          </button>
          <button
            type="button"
            onClick={() => setTab('reminders')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${
              tab === 'reminders'
                ? 'bg-orange-600 text-white'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            <BellRing className="w-3.5 h-3.5" />
            Payment Reminders ({scheduledDueParties.length})
            {overdueReminderCount > 0 && (
              <span
                className={`px-1.5 py-0.5 text-[10px] font-mono-num rounded ${
                  tab === 'reminders'
                    ? 'bg-white/20 text-white'
                    : 'bg-rose-100 text-rose-800'
                }`}
              >
                {overdueReminderCount} Due
              </span>
            )}
          </button>
        </div>

        {tab !== 'reminders' && (
          <div className="flex flex-wrap items-center gap-2 flex-1 lg:justify-end">
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              aria-label="Filter by Party Group"
              className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="all">All Party Groups</option>
              {distinctGroups.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, phone, GSTIN, group..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
        )}
      </div>

      {/* TAB 1 & 2: Customers / Suppliers + Khata Activity */}
      {tab !== 'reminders' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Vyapar-Style Mobile Party Cards (md:hidden) */}
          <div className="md:hidden space-y-2.5">
            {filtered.map((p) => {
              const billCount = partyBillCounts.get(p.id) ?? 0;
              const customCount = Object.keys(p.customPrices || {}).length;
              return (
                <article
                  key={p.id}
                  className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setBillsPartyId(p.id);
                      setBillsModalTab('bills');
                      setInlineDueInvId(null);
                    }}
                    className="w-full flex items-start justify-between gap-3 text-left"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-slate-900 truncate">{p.name}</p>
                      <p className="text-[11px] text-slate-500 font-mono-num truncate mt-0.5">
                        {p.phone || 'No phone'}
                        <span aria-hidden="true"> · </span>
                        {billCount} bills
                        {tab === 'customer' && p.id !== 'pty_walkin'
                          ? ` · ${p.loyaltyPoints ?? 0} pts`
                          : ''}
                        {customCount > 0 ? ` · ${customCount} rates` : ''}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={`text-sm font-mono-num font-bold ${
                          p.currentBalance > 0
                            ? 'text-emerald-700'
                            : p.currentBalance < 0
                              ? 'text-rose-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {p.currentBalance !== 0
                          ? formatINR(Math.abs(p.currentBalance), 0)
                          : '₹0'}
                      </p>
                      <p className="text-[10px] font-semibold text-slate-400">
                        {p.currentBalance > 0
                          ? "You'll Get"
                          : p.currentBalance < 0
                            ? "You'll Give"
                            : 'Settled'}
                      </p>
                    </div>
                  </button>

                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setBillsPartyId(p.id);
                        setBillsModalTab('bills');
                        setInlineDueInvId(null);
                      }}
                      className="h-9 px-2.5 rounded-lg bg-slate-100 text-slate-800 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Ledger
                    </button>
                    {p.id !== 'pty_walkin' && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditPartyModal(p)}
                          className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPayParty(p);
                            setPayAmt(String(Math.abs(p.currentBalance) || ''));
                            setPayMode('upi');
                            setPayChequeNo('');
                          }}
                          className="h-9 px-2.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <IndianRupee className="w-3.5 h-3.5" />
                          {p.kind === 'supplier' ? 'Pay' : 'Receive'}
                        </button>
                      </>
                    )}
                    {p.currentBalance > 0 && (
                      <button
                        type="button"
                        onClick={() => openReminderModal(p)}
                        className="h-9 px-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Remind
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
            {filtered.length === 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl py-8 text-center text-xs text-slate-400">
                No matching parties found.
              </div>
            )}
          </div>

          {/* Parties Table (Desktop unchanged) */}
          <div className="hidden md:block lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[740px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Party & Group</th>
                    <th className="py-2.5 px-3 text-center">Bills</th>
                    {tab === 'customer' && <th className="py-2.5 px-3 text-center">Loyalty</th>}
                    <th className="py-2.5 px-3 text-right">Limit</th>
                    <th className="py-2.5 px-3 text-right">Balance</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map((p) => {
                    const billCount = partyBillCounts.get(p.id) ?? 0;
                    const customCount = Object.keys(p.customPrices || {}).length;
                    const overLimit = p.creditLimit > 0 && p.currentBalance > p.creditLimit;
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => {
                              setBillsPartyId(p.id);
                              setBillsModalTab('bills');
                              setInlineDueInvId(null);
                            }}
                            className="text-left group"
                          >
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-[#0B2545] group-hover:text-orange-600 group-hover:underline">
                                {p.name}
                              </span>
                              {p.groupName && (
                                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                                  {p.groupName}
                                </span>
                              )}
                              {customCount > 0 && (
                                <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-orange-50 text-orange-800 border border-orange-200">
                                  {customCount} Custom Rates
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 font-mono-num">
                              {p.phone || 'No phone'}
                              {p.gstin ? ` · ${p.gstin}` : ''}
                              {p.openingBalance
                                ? ` · Op: ${formatINR(p.openingBalance, 0)}`
                                : ''}
                            </p>
                          </button>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setBillsPartyId(p.id);
                              setBillsModalTab('bills');
                              setInlineDueInvId(null);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-mono-num font-semibold text-[#0B2545] bg-slate-100 hover:bg-slate-200 rounded"
                          >
                            <Receipt className="w-3 h-3" />
                            {billCount}
                          </button>
                        </td>
                        {tab === 'customer' && (
                          <td className="py-3 px-3 text-center font-mono-num text-xs">
                            {p.id === 'pty_walkin' ? (
                              <span className="text-slate-400">-</span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                <Gift className="w-3 h-3" />
                                {p.loyaltyPoints ?? 0}
                              </span>
                            )}
                          </td>
                        )}
                        <td className="py-3 px-3 text-right font-mono-num text-xs">
                          <span className={overLimit ? 'text-rose-700 font-bold' : 'text-slate-600'}>
                            {p.creditLimit > 0 ? formatINR(p.creditLimit, 0) : '-'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-bold whitespace-nowrap">
                          {p.currentBalance > 0 ? (
                            <span className="text-orange-700">{formatINR(p.currentBalance)} Due</span>
                          ) : p.currentBalance < 0 ? (
                            <span className="text-rose-700">
                              {formatINR(Math.abs(p.currentBalance))} Pay
                            </span>
                          ) : (
                            <span className="text-emerald-700">Settled</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setBillsPartyId(p.id);
                                setBillsModalTab('bills');
                                setInlineDueInvId(null);
                              }}
                              title="Bills, Ledger & PDF Statement"
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-[#0B2545] bg-slate-100 rounded-md hover:bg-slate-200 whitespace-nowrap"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              Ledger
                            </button>
                            {p.id !== 'pty_walkin' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditPartyModal(p)}
                                  title="Edit Profile, Opening Balance & Custom Item Rates"
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPayParty(p);
                                    setPayAmt(String(Math.abs(p.currentBalance) || ''));
                                    setPayMode('upi');
                                    setPayChequeNo('');
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                                >
                                  <IndianRupee className="w-3.5 h-3.5" />
                                  {p.kind === 'supplier' ? 'Pay' : 'Receive'}
                                </button>
                                {activeStaff.permissions.deleteDocs &&
                                  (confirmDeletePartyId === p.id ? (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          deleteParty(p.id);
                                          setConfirmDeletePartyId(null);
                                          if (billsPartyId === p.id) setBillsPartyId(null);
                                        }}
                                        className="px-2 py-1 text-[11px] font-semibold bg-rose-600 text-white rounded-md"
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeletePartyId(null)}
                                        className="px-1.5 py-1 text-[11px] text-slate-600 bg-slate-100 rounded-md"
                                      >
                                        No
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeletePartyId(p.id)}
                                      title={`Delete ${p.name}`}
                                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  ))}
                              </>
                            )}
                            {p.currentBalance > 0 && (
                              <button
                                type="button"
                                onClick={() => openReminderModal(p)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 whitespace-nowrap"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                Remind
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Khata Ledger Activity */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
              <h3 className="text-xs font-semibold text-slate-900">Recent Khata Entries</h3>
            </div>
            <div className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto">
              {khataTxns.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">No khata entries yet.</p>
              ) : (
                khataTxns.slice(0, 25).map((tx) => (
                  <div key={tx.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">{tx.partyName}</p>
                      <p className="text-slate-500 truncate font-mono-num">
                        {tx.note} · {tx.date} · {tx.mode.toUpperCase()}
                        {tx.chequeNo ? ` #${tx.chequeNo}` : ''}
                      </p>
                    </div>
                    <span
                      className={`font-mono-num font-semibold shrink-0 ${
                        tx.type === 'payment_in'
                          ? 'text-emerald-700'
                          : tx.type === 'udhar_bill'
                            ? 'text-orange-700'
                            : 'text-rose-700'
                      }`}
                    >
                      {tx.type === 'payment_in' ? '-' : '+'}
                      {formatINR(tx.amount, 0)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : (
        /* TAB 3: Automated & Scheduled Payment Reminders Hub */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Scheduled & One-Click Payment Reminders (WhatsApp, SMS & PDF Statements)
              </h3>
              <p className="text-xs text-slate-500">
                Configure automatic reminder cycles and send WhatsApp or SMS payment reminders with downloadable PDF account statements
              </p>
            </div>
            <span className="text-xs font-mono-num font-semibold text-orange-700">
              Total Receivable: {formatINR(totalToCollect)}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-3 text-right">Due Balance</th>
                  <th className="py-2.5 px-3">Schedule</th>
                  <th className="py-2.5 px-3">Next Due Date</th>
                  <th className="py-2.5 px-3">Last Reminded</th>
                  <th className="py-2.5 px-4 text-right">One-Click Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {scheduledDueParties.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                      All customer Khata accounts are settled!
                    </td>
                  </tr>
                ) : (
                  scheduledDueParties.map((p) => {
                    const isOverdue = Boolean(p.nextReminderDate && p.nextReminderDate <= today);
                    const sched = p.reminderSchedule || 'none';
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">{p.name}</p>
                          <p className="text-xs font-mono-num text-slate-500">
                            {p.phone || 'No phone'} {p.groupName ? `· ${p.groupName}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-bold text-orange-700">
                          {formatINR(p.currentBalance)}
                        </td>
                        <td className="py-3 px-3">
                          <select
                            value={sched}
                            onChange={(e) =>
                              markPartyReminded(p.id, e.target.value as ReminderSchedule)
                            }
                            className="px-2 py-1 text-xs border border-slate-200 rounded-md bg-white text-slate-800"
                          >
                            {(Object.keys(SCHEDULE_LABELS) as ReminderSchedule[]).map((k) => (
                              <option key={k} value={k}>
                                {SCHEDULE_LABELS[k]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-3 text-xs font-mono-num">
                          {p.nextReminderDate ? (
                            <span
                              className={
                                isOverdue ? 'font-bold text-rose-700' : 'text-slate-700'
                              }
                            >
                              {p.nextReminderDate}
                              {isOverdue ? ' (Due)' : ''}
                            </span>
                          ) : (
                            <span className="text-slate-400">Manual</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs font-mono-num text-slate-500">
                          {p.lastRemindedAt ? formatDateTimeIN(p.lastRemindedAt) : 'Never'}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDownloadPartyPdf(p)}
                              disabled={pdfGenerating}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0B2545] bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" />
                              PDF
                            </button>
                            <button
                              type="button"
                              onClick={() => openReminderModal(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              WhatsApp / SMS
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Party Bills, Khata Ledger, Custom Pricing & PDF Statement Modal */}
      {billsParty && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 bg-[#0B2545] text-white flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold">{billsParty.name} — Party Ledger & Statement</h3>
                <p className="text-xs text-slate-300 font-mono-num">
                  {billsParty.kind === 'supplier' ? 'Supplier' : 'Customer'} ·{' '}
                  {billsParty.phone || 'No phone'}
                  {billsParty.groupName ? ` · ${billsParty.groupName}` : ''}
                  {billsParty.gstin ? ` · GSTIN ${billsParty.gstin}` : ''}
                  {billsParty.address ? ` · ${billsParty.address}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {billsParty.id !== 'pty_walkin' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = billsParty;
                      setBillsPartyId(null);
                      openEditPartyModal(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white text-[#0B2545] hover:bg-slate-100 rounded-lg whitespace-nowrap"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit Party
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDownloadPartyPdf(billsParty)}
                  disabled={pdfGenerating}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-orange-600 hover:bg-orange-700 text-white rounded-lg whitespace-nowrap"
                >
                  {pdfGenerating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileText className="w-3.5 h-3.5" />
                  )}
                  PDF Statement
                </button>
                <button
                  type="button"
                  onClick={exportPartyBillsCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/20 text-white rounded-lg whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() => setBillsPartyId(null)}
                  className="p-1.5 text-slate-300 hover:text-white rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Party Summary Strip */}
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex flex-wrap items-center gap-5 font-mono-num">
                <div>
                  <span className="text-slate-500 font-sans block">Opening Balance</span>
                  <span className="font-bold text-slate-800">
                    {formatINR(billsParty.openingBalance ?? 0)}
                  </span>
                </div>
                {billsParty.kind === 'customer' ? (
                  <>
                    <div>
                      <span className="text-slate-500 font-sans block">Total Billed</span>
                      <span className="font-bold text-slate-900">
                        {formatINR(
                          selectedPartyInvoices
                            .filter((i) => isPostedFinancialSale(i))
                            .reduce((s, i) => s + i.grandTotal, 0),
                        )}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 font-sans block">Current Udhar Due</span>
                      <span className="font-bold text-orange-700">
                        {formatINR(Math.max(0, billsParty.currentBalance))}
                      </span>
                    </div>
                    {billsParty.id !== 'pty_walkin' && (
                      <div>
                        <span className="text-slate-500 font-sans block">Loyalty Points</span>
                        <span className="font-bold text-emerald-700">
                          {billsParty.loyaltyPoints ?? 0} pts
                        </span>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div>
                      <span className="text-slate-500 font-sans block">Total Purchased</span>
                      <span className="font-bold text-slate-900">
                        {formatINR(selectedPartyPurchases.reduce((s, p) => s + p.grandTotal, 0))}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 font-sans block">Payable Balance</span>
                      <span className="font-bold text-rose-700">
                        {formatINR(Math.abs(billsParty.currentBalance))}
                      </span>
                    </div>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => setBillsModalTab('bills')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md ${
                    billsModalTab === 'bills' ? 'bg-white text-[#0B2545] shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Bills ({billsParty.kind === 'customer' ? selectedPartyInvoices.length : selectedPartyPurchases.length})
                </button>
                <button
                  type="button"
                  onClick={() => setBillsModalTab('ledger')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md ${
                    billsModalTab === 'ledger' ? 'bg-white text-[#0B2545] shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Khata Ledger ({selectedPartyKhata.length})
                </button>
                <button
                  type="button"
                  onClick={() => setBillsModalTab('pricing')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md ${
                    billsModalTab === 'pricing' ? 'bg-white text-[#0B2545] shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Custom Rates ({Object.keys(billsParty.customPrices || {}).length})
                </button>
              </div>
            </div>

            {/* Modal Content */}
            <div className="flex-1 overflow-y-auto p-5">
              {pdfNotice && (
                <div className="mb-3 flex items-center justify-between gap-2 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                  <span>{pdfNotice}</span>
                  <button
                    type="button"
                    onClick={() => setPdfNotice('')}
                    className="text-emerald-700 hover:text-emerald-950 font-semibold"
                  >
                    Dismiss
                  </button>
                </div>
              )}
              {billsModalTab === 'bills' && billsParty.kind === 'customer' && (
                <div className="space-y-3">
                  {selectedPartyInvoices.length === 0 ? (
                    <p className="py-10 text-center text-xs text-slate-500">
                      No sales bills found for {billsParty.name} yet.
                    </p>
                  ) : (
                    selectedPartyInvoices.map((inv) => {
                      const posted = isPostedFinancialSale(inv);
                      const dt: SalesDocType =
                        inv.docType || (inv.isReturn ? 'credit_note' : 'tax_invoice');
                      const paidAmt = getPaidAmountFromSplit(inv.splitPayment);
                      const dueAmt = inv.splitPayment.udhar;
                      const isInlinePay = inlineDueInvId === inv.id;

                      return (
                        <div
                          key={inv.id}
                          className="border border-slate-200 rounded-xl p-4 space-y-2.5 bg-white"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono-num font-bold text-sm text-[#0B2545]">
                                  {inv.invoiceNumber}
                                </span>
                                <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-slate-100 text-slate-700">
                                  {SALES_DOC_LABELS[dt].badge}
                                </span>
                                <span className="text-xs text-slate-500 font-mono-num">
                                  {formatDateTimeIN(inv.createdAt)}
                                </span>
                                {(inv.loyaltyPointsEarned || 0) > 0 && (
                                  <span className="text-[10px] font-mono-num font-semibold text-emerald-700">
                                    +{inv.loyaltyPointsEarned} pts
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-600 mt-0.5">
                                {inv.lineItems
                                  .map((l) => `${l.name} (${l.qty} ${l.unit} × ₹${l.rate})`)
                                  .join(' · ')}
                              </p>
                            </div>

                            <div className="flex items-center gap-3">
                              <div className="text-right font-mono-num">
                                <p className="text-sm font-bold text-slate-900">
                                  {formatINR(inv.grandTotal)}
                                </p>
                                {!posted ? (
                                  <p className="text-[11px] font-medium text-amber-700">
                                    {inv.convertedToInvoiceNumber
                                      ? `Converted → ${inv.convertedToInvoiceNumber}`
                                      : SALES_DOC_LABELS[dt].badge}
                                  </p>
                                ) : !inv.isReturn && dueAmt > 0 ? (
                                  <p className="text-[11px] font-semibold text-orange-700">
                                    Paid {formatINR(paidAmt)} · Due {formatINR(dueAmt)}
                                  </p>
                                ) : (
                                  <p className="text-[11px] font-medium text-emerald-700">
                                    {inv.isReturn ? 'Credit Note / Return' : 'Fully Paid'}
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5">
                                {posted && !inv.isReturn && dueAmt > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInlineDueInvId(isInlinePay ? null : inv.id);
                                      setInlineDueAmt(String(dueAmt));
                                      setInlineDueMode('upi');
                                      setInlineChequeNo('');
                                    }}
                                    className="px-2.5 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg"
                                  >
                                    Pay Due
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={imgGenerating}
                                  onClick={async () => {
                                    setImgGenerating(true);
                                    try {
                                      const notice = await shareBillImageOnWhatsApp({
                                        invoice: inv,
                                        shop,
                                        partyPhone: inv.partyPhone || billsParty.phone,
                                      });
                                      setPdfNotice(notice);
                                    } finally {
                                      setImgGenerating(false);
                                    }
                                  }}
                                  title="Share Bill in Image (PNG) format on WhatsApp"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  WA Image
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPreviewInvoice(inv)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  Receipt
                                </button>
                              </div>
                            </div>
                          </div>

                          {isInlinePay && (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                const amt = round2(Math.max(0, Number(inlineDueAmt) || 0));
                                if (amt <= 0) return;
                                collectInvoicePayment({
                                  invoiceId: inv.id,
                                  amount: amt,
                                  mode: inlineDueMode,
                                  chequeNo: inlineDueMode === 'cheque' ? inlineChequeNo : undefined,
                                });
                                setInlineDueInvId(null);
                              }}
                              className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-2 bg-orange-50/50 p-2.5 rounded-lg"
                            >
                              <span className="text-xs font-medium text-slate-700">
                                Collect Partial / Full Due:
                              </span>
                              <input
                                type="number"
                                min="1"
                                max={dueAmt}
                                step="any"
                                value={inlineDueAmt}
                                onChange={(e) => setInlineDueAmt(e.target.value)}
                                className="w-24 px-2 py-1 text-xs font-mono-num border border-slate-300 rounded bg-white"
                                required
                              />
                              <select
                                value={inlineDueMode}
                                onChange={(e) =>
                                  setInlineDueMode(
                                    e.target.value as 'cash' | 'upi' | 'card' | 'bank' | 'cheque',
                                  )
                                }
                                className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                              >
                                <option value="cash">Cash</option>
                                <option value="upi">UPI</option>
                                <option value="card">Card</option>
                                <option value="bank">Bank Transfer</option>
                                <option value="cheque">Cheque</option>
                              </select>
                              {inlineDueMode === 'cheque' && (
                                <input
                                  type="text"
                                  value={inlineChequeNo}
                                  onChange={(e) => setInlineChequeNo(e.target.value)}
                                  placeholder="Cheque #"
                                  className="w-28 px-2 py-1 text-xs font-mono-num border border-slate-300 rounded bg-white"
                                />
                              )}
                              <button
                                type="submit"
                                className="px-3 py-1 text-xs font-semibold text-white bg-[#0B2545] rounded hover:bg-slate-800"
                              >
                                Save Payment
                              </button>
                            </form>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {billsModalTab === 'bills' && billsParty.kind === 'supplier' && (
                <div className="space-y-3">
                  {selectedPartyPurchases.length === 0 ? (
                    <p className="py-10 text-center text-xs text-slate-500">
                      No purchase bills recorded for {billsParty.name} yet.
                    </p>
                  ) : (
                    selectedPartyPurchases.map((pur) => {
                      const due = round2(Math.max(0, pur.grandTotal - pur.paidAmount));
                      return (
                        <div key={pur.id} className="border border-slate-200 rounded-xl p-4 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <span className="font-mono-num font-bold text-sm text-[#0B2545]">
                                {pur.invoiceNumber}
                              </span>
                              <span className="ml-2 text-xs text-slate-500 font-mono-num">
                                {pur.invoiceDate}
                              </span>
                              <p className="text-xs text-slate-600 mt-0.5">
                                {pur.items
                                  .map((l) => `${l.name} (${l.qty} ${l.unit} @ ₹${l.purchaseRate})`)
                                  .join(' · ')}
                              </p>
                            </div>
                            <div className="text-right font-mono-num">
                              <p className="text-sm font-bold text-slate-900">
                                {formatINR(pur.grandTotal)}
                              </p>
                              <p className="text-[11px] text-slate-600">
                                Paid {formatINR(pur.paidAmount)} ·{' '}
                                <span
                                  className={due > 0 ? 'text-rose-700 font-semibold' : 'text-emerald-700'}
                                >
                                  {due > 0 ? `Due ${formatINR(due)}` : 'Settled'}
                                </span>
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {billsModalTab === 'ledger' && (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {selectedPartyKhata.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">
                      No Khata payment or credit entries for {billsParty.name}.
                    </p>
                  ) : (
                    selectedPartyKhata.map((tx) => (
                      <div key={tx.id} className="px-4 py-3 flex items-center justify-between text-xs">
                        <div>
                          <p className="font-semibold text-slate-900">{tx.note}</p>
                          <p className="text-slate-500 font-mono-num">
                            {tx.date} · {tx.mode.toUpperCase()}
                            {tx.chequeNo ? ` #${tx.chequeNo}` : ''}
                          </p>
                        </div>
                        <span
                          className={`font-mono-num font-bold ${
                            tx.type === 'payment_in'
                              ? 'text-emerald-700'
                              : tx.type === 'udhar_bill'
                                ? 'text-orange-700'
                                : 'text-rose-700'
                          }`}
                        >
                          {tx.type === 'payment_in' ? '-' : '+'}
                          {formatINR(tx.amount)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}

              {billsModalTab === 'pricing' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-600">
                      Special negotiated rates automatically applied in Quick POS when{' '}
                      <strong>{billsParty.name}</strong> is billed:
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const target = billsParty;
                        setBillsPartyId(null);
                        openEditPartyModal(target);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B2545] rounded-lg hover:bg-slate-800"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit Custom Rates
                    </button>
                  </div>

                  {Object.keys(billsParty.customPrices || {}).length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500 border border-slate-200 rounded-xl">
                      No party-specific custom item rates configured yet. Click &quot;Edit Custom Rates&quot; to set fixed item prices.
                    </p>
                  ) : (
                    <table className="w-full text-left border border-slate-200 rounded-xl overflow-hidden text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                          <th className="py-2 px-3">Item</th>
                          <th className="py-2 px-3 text-right">Standard Retail</th>
                          <th className="py-2 px-3 text-right">Standard Wholesale</th>
                          <th className="py-2 px-3 text-right">Party Special Rate</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {Object.entries(billsParty.customPrices || {}).map(([itemId, specialRate]) => {
                          const it = items.find((i) => i.id === itemId);
                          if (!it) return null;
                          return (
                            <tr key={itemId}>
                              <td className="py-2 px-3 font-medium text-slate-900">{it.name}</td>
                              <td className="py-2 px-3 text-right font-mono-num text-slate-500">
                                {formatINR(it.retailPrice)}
                              </td>
                              <td className="py-2 px-3 text-right font-mono-num text-slate-500">
                                {formatINR(it.wholesalePrice)}
                              </td>
                              <td className="py-2 px-3 text-right font-mono-num font-bold text-orange-700">
                                {formatINR(specialRate)}/{it.unit}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Complete Party Profile Modal */}
      {partyModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-[#0B2545] text-white">
              <h3 className="text-base font-semibold">
                {editingParty
                  ? `Edit ${partyKind === 'customer' ? 'Customer' : 'Supplier'} Profile`
                  : `Add ${partyKind === 'customer' ? 'Customer' : 'Supplier'}`}
              </h3>
              <button
                type="button"
                onClick={() => setPartyModalOpen(false)}
                className="p-1 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveParty} className="p-5 space-y-4 overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Party Name *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    Phone (WhatsApp & SMS)
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-600 mb-1">Party Group</label>
                  <input
                    type="text"
                    list="party-group-suggestions"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    placeholder="e.g. VIP Regular, HoReCa, Distributor"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                  <datalist id="party-group-suggestions">
                    {Array.from(new Set([...DEFAULT_GROUPS, ...distinctGroups])).map((g) => (
                      <option key={g} value={g} />
                    ))}
                  </datalist>
                </div>

                {partyKind === 'customer' && (
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Pricing Segment</label>
                    <select
                      value={segment}
                      onChange={(e) => setSegment(e.target.value as CustomerSegment)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="retail">Retail</option>
                      <option value="wholesale">Wholesale</option>
                      <option value="udhar">Udhar Account</option>
                    </select>
                  </div>
                )}

                <div>
                  <label className="block font-medium text-slate-600 mb-1">State Code (GST)</label>
                  <input
                    type="text"
                    maxLength={2}
                    value={stateCode}
                    onChange={(e) => setStateCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="27"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-600 mb-1">GSTIN (Optional)</label>
                  <input
                    type="text"
                    maxLength={15}
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-600 mb-1">Credit Limit (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={creditLimit}
                    onChange={(e) => setCreditLimit(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    Opening Balance (₹)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={openingBal}
                      onChange={(e) => setOpeningBal(e.target.value)}
                      className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                    />
                    <select
                      value={openingType}
                      onChange={(e) =>
                        setOpeningType(e.target.value as 'receivable' | 'payable')
                      }
                      className="px-2 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="receivable">To Collect (+)</option>
                      <option value="payable">To Pay (-)</option>
                    </select>
                  </div>
                </div>

                {partyKind === 'customer' && (
                  <>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">
                        Loyalty Points Balance
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={loyaltyPts}
                        onChange={(e) => setLoyaltyPts(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">
                        Auto Payment Reminder Cycle
                      </label>
                      <select
                        value={reminderSched}
                        onChange={(e) => setReminderSched(e.target.value as ReminderSchedule)}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                      >
                        {(Object.keys(SCHEDULE_LABELS) as ReminderSchedule[]).map((k) => (
                          <option key={k} value={k}>
                            {SCHEDULE_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}

                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-600 mb-1">Address / Area</label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Shop / Flat address, City"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {/* Party-Wise Custom Item Pricing Editor */}
              <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-orange-600" />
                    Party-Wise Custom Item Pricing
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Overrides Retail/Wholesale rate in Quick POS
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={pricePickerItemId}
                    onChange={(e) => setPricePickerItemId(e.target.value)}
                    className="flex-1 min-w-[180px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} (Std ₹{it.retailPrice}/{it.unit})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={pricePickerRate}
                    onChange={(e) => setPricePickerRate(e.target.value)}
                    placeholder="Custom ₹"
                    className="w-28 px-2.5 py-1.5 text-xs font-mono-num border border-slate-300 rounded-lg bg-white"
                  />
                  <button
                    type="button"
                    onClick={addCustomPriceRow}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0B2545] rounded-lg hover:bg-slate-800"
                  >
                    Set Rate
                  </button>
                </div>

                {Object.keys(customPrices).length > 0 && (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white overflow-hidden">
                    {Object.entries(customPrices).map(([itemId, specialRate]) => {
                      const it = items.find((i) => i.id === itemId);
                      if (!it) return null;
                      return (
                        <div
                          key={itemId}
                          className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-medium text-slate-800 truncate">{it.name}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono-num font-bold text-orange-700">
                              {formatINR(specialRate)}/{it.unit}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setCustomPrices((prev) => {
                                  const next = { ...prev };
                                  delete next[itemId];
                                  return next;
                                })
                              }
                              className="p-1 text-slate-400 hover:text-rose-600"
                              title="Remove custom rate"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPartyModalOpen(false)}
                  className="px-4 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold text-white bg-orange-600 rounded-lg hover:bg-orange-700"
                >
                  {editingParty ? 'Update Party Profile' : 'Save Party'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Payment Modal (5 Payment Modes + Dynamic UPI QR) */}
      {payParty && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-[#0B2545] text-white">
              <h3 className="text-base font-semibold">
                {payParty.kind === 'supplier' ? 'Pay Supplier' : 'Collect Udhar Payment'}
              </h3>
              <button
                type="button"
                onClick={() => setPayParty(null)}
                className="p-1 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveKhataPayment} className="p-5 space-y-3.5">
              <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex justify-between">
                <span className="font-medium text-slate-900">{payParty.name}</span>
                <span className="font-mono-num font-semibold">
                  Balance: {formatINR(Math.abs(payParty.currentBalance))}
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Amount (₹) *</label>
                <input
                  type="number"
                  required
                  min="1"
                  step="any"
                  value={payAmt}
                  onChange={(e) => setPayAmt(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Payment Mode</label>
                <div className="grid grid-cols-5 gap-1.5">
                  {(['cash', 'upi', 'bank', 'card', 'cheque'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPayMode(m)}
                      className={`py-2 text-[11px] font-semibold rounded-lg border uppercase ${
                        payMode === m
                          ? 'bg-[#0B2545] text-white border-[#0B2545]'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {payMode === 'cheque' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Cheque Number / Bank Name
                  </label>
                  <input
                    type="text"
                    value={payChequeNo}
                    onChange={(e) => setPayChequeNo(e.target.value)}
                    placeholder="e.g. 448910 · HDFC"
                    className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                  />
                </div>
              )}

              {payMode === 'upi' && payParty.kind === 'customer' && Number(payAmt) > 0 && shop.upiId && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-col items-center gap-1.5">
                  <QrCodeCanvas
                    value={buildUpiUri(shop, Number(payAmt) || 0, `KHATA-${payParty.name.slice(0, 10)}`)}
                    size={128}
                    alt="Khata UPI Payment QR"
                  />
                  <span className="text-[11px] font-mono-num text-slate-600">
                    Scan to pay {formatINR(Number(payAmt) || 0)} to {shop.upiId}
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Note / Reference</label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="e.g. Paid via NEFT / PhonePe / Cash"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayParty(null)}
                  className="px-4 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg"
                >
                  Save Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* WhatsApp & SMS Payment Reminder Modal with Image Card & PDF Statement */}
      {waParty && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-[#0B2545] text-white shrink-0">
              <div>
                <h3 className="text-base font-semibold">Payment Reminder (Image Card & PDF)</h3>
                <p className="text-xs text-slate-300 font-mono-num">
                  {waParty.name} · Due {formatINR(waParty.currentBalance)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWaParty(null)}
                className="p-1 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-slate-600">Schedule:</span>
                  <select
                    value={waParty.reminderSchedule || 'none'}
                    onChange={(e) =>
                      markPartyReminded(waParty.id, e.target.value as ReminderSchedule)
                    }
                    className="px-2 py-1 text-xs border border-slate-200 rounded bg-white font-medium"
                  >
                    {(Object.keys(SCHEDULE_LABELS) as ReminderSchedule[]).map((k) => (
                      <option key={k} value={k}>
                        {SCHEDULE_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={draftAiReminder}
                  disabled={waLoading}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded-md font-medium text-slate-800"
                >
                  {waLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-orange-600" />
                  )}
                  Draft with AI
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">Reminder Message</span>
                    <button
                      type="button"
                      onClick={() => void refreshReminderPreview(waParty, waMsg)}
                      className="text-[11px] font-medium text-[#0B2545] hover:underline"
                    >
                      Refresh Card Image
                    </button>
                  </div>
                  <textarea
                    rows={6}
                    value={waMsg}
                    onChange={(e) => setWaMsg(e.target.value)}
                    onBlur={() => void refreshReminderPreview(waParty, waMsg)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(waMsg);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1800);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50"
                    >
                      {copied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copied ? 'Text Copied' : 'Copy Text'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openWhatsAppHref(buildWhatsAppLink(waParty.phone, waMsg))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Text Only
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1">
                      <ImageIcon className="w-3.5 h-3.5 text-orange-600" />
                      Reminder Image Card (with UPI QR)
                    </span>
                  </div>
                  <div className="border border-slate-200 rounded-xl bg-slate-50 p-2 flex items-center justify-center min-h-[175px]">
                    {reminderPreviewUrl ? (
                      <img
                        src={reminderPreviewUrl}
                        alt={`${waParty.name} Payment Reminder Card`}
                        className="w-full h-auto max-h-56 object-contain rounded-lg border border-slate-200 bg-white"
                      />
                    ) : (
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Generating reminder card...
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {pdfNotice && (
                <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                  {pdfNotice}
                </p>
              )}

              {/* Share as Image Section */}
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 space-y-2">
                <p className="text-xs font-semibold text-emerald-950 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-emerald-700" />
                  Share Reminder as Image (PNG)
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleReminderImageAction('download')}
                    disabled={imgGenerating}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Image
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReminderImageAction('copy')}
                    disabled={imgGenerating}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    {imgCopied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {imgCopied ? 'Image Copied' : 'Copy Image'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReminderImageAction('share')}
                    disabled={imgGenerating}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0B2545] bg-white border border-slate-200 hover:bg-slate-100 rounded-lg"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Share Image
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReminderImageAction('whatsapp')}
                    disabled={imgGenerating}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                  >
                    {imgGenerating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <MessageCircle className="w-3.5 h-3.5" />
                    )}
                    WhatsApp + Image
                  </button>
                </div>
              </div>

              {/* Share PDF Statement Section */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => handleDownloadPartyPdf(waParty)}
                  disabled={pdfGenerating}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  PDF Statement Only
                </button>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleAttachPdfAndSend('share')}
                    disabled={pdfGenerating}
                    title="Share PDF Statement + Reminder via system share sheet"
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0B2545] bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Share PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAttachPdfAndSend('sms')}
                    disabled={pdfGenerating}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-[#0B2545] hover:bg-slate-800 rounded-lg"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    SMS + PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAttachPdfAndSend('whatsapp')}
                    disabled={pdfGenerating}
                    className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded-lg"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    WhatsApp + PDF
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <ThermalReceiptModal
        invoice={previewInvoice}
        shop={shop}
        partyPhone={
          previewInvoice
            ? previewInvoice.partyPhone ||
              parties.find((p) => p.id === previewInvoice.partyId)?.phone
            : undefined
        }
        onClose={() => setPreviewInvoice(null)}
      />
    </div>
  );
}
