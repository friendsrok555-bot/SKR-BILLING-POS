import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Megaphone,
  MessageCircle,
  PackageCheck,
  Printer,
  QrCode,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  Store,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { QrCodeCanvas } from '../components/QrCodeCanvas';
import { CustomerStorefront } from '../components/CustomerStorefront';
import { usePosStore } from '../contexts/PosStoreContext';
import { OnlineOrderStatus } from '../types/pos';
import { buildWhatsAppLink, formatDateTimeIN, formatINR } from '../utils/posMath';

type DukaanTab = 'orders' | 'catalog' | 'whatsapp' | 'card';
type CampaignTemplateType = 'offer' | 'festival' | 'business_card' | 'custom';

export function OnlineStoreMarketingView() {
  const {
    dbState,
    updateOnlineStoreConfig,
    toggleOnlineItemVisibility,
    updateOnlineOrderStatus,
    convertOnlineOrderToInvoice,
    logMarketingCampaign,
  } = usePosStore();

  const { shop, items, parties, onlineStore, onlineOrders = [], marketingCampaigns = [] } = dbState;
  const storeCfg = onlineStore || {
    published: false,
    slug: 'my-dukaan',
    tagline: shop.tagline,
    announcementBanner: '',
    minOrderAmount: 0,
    deliveryFee: 0,
    freeDeliveryAbove: 499,
    acceptPickup: true,
    acceptDelivery: true,
    acceptCod: true,
    acceptUpi: true,
    hiddenItemIds: [],
  };

  const [tab, setTab] = useState<DukaanTab>('orders');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  const storeUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/?dukaan=1';
    return `${window.location.origin}${window.location.pathname}?dukaan=1&store=${encodeURIComponent(
      storeCfg.slug || 'dukaan',
    )}`;
  }, [storeCfg.slug]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(storeUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
      showNotice('Online Store link copied to clipboard!');
    } catch {
      showNotice('Copy failed — use the link bar directly.');
    }
  };

  // --- Orders State ---
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OnlineOrderStatus>('all');
  const filteredOrders = useMemo(() => {
    if (orderStatusFilter === 'all') return onlineOrders;
    return onlineOrders.filter((o) => o.status === orderStatusFilter);
  }, [onlineOrders, orderStatusFilter]);

  const pendingOrdersCount = onlineOrders.filter((o) => o.status === 'pending').length;

  // --- Catalog Visibility Search ---
  const [catalogSearch, setCatalogSearch] = useState('');
  const filteredCatalogItems = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q),
    );
  }, [items, catalogSearch]);

  // --- Bulk WhatsApp Marketing Studio ---
  const customersWithPhone = useMemo(
    () => parties.filter((p) => p.kind === 'customer' && p.id !== 'pty_walkin' && p.phone.trim()),
    [parties],
  );
  const [segmentFilter, setSegmentFilter] = useState<'all' | 'retail' | 'wholesale' | 'udhar'>('all');
  const [selectedPartyIds, setSelectedPartyIds] = useState<string[]>(() =>
    parties
      .filter((p) => p.kind === 'customer' && p.id !== 'pty_walkin' && p.phone.trim())
      .map((p) => p.id),
  );
  const [campaignTitle, setCampaignTitle] = useState('Weekend Kirana Savings Offer');
  const [templateType, setTemplateType] = useState<CampaignTemplateType>('offer');
  const [campaignMessage, setCampaignMessage] = useState(
    `Namaste {name}!\n\nFresh groceries, pulses & staples are now available with special savings at *${shop.name}*.\n\nOrder online in 1 click:\n${storeUrl}\n\nPay via UPI: ${shop.upiId}\nCall: ${shop.phone}`,
  );
  const [sentQueueIds, setSentQueueIds] = useState<string[]>([]);

  const applyTemplate = (type: CampaignTemplateType) => {
    setTemplateType(type);
    if (type === 'offer') {
      setCampaignTitle('Weekend Maha-Bachat Grocery Offer');
      setCampaignMessage(
        `Namaste {name}!\n\n*Weekend Maha-Bachat Offer at ${shop.name}*:\n- Up to 10% OFF on Staples, Atta & Cooking Oils\n- Free Home Delivery above ₹${storeCfg.freeDeliveryAbove}\n\nBrowse & order online:\n${storeUrl}`,
      );
    } else if (type === 'festival') {
      setCampaignTitle('Festive Greetings & Special Hamper');
      setCampaignMessage(
        `Warm Festive Greetings to you and your family, {name}!\n\nWishing you joy & prosperity from *${shop.name}*.\nOrder festive sweets, dry fruits & pooja essentials directly from our Digital Dukaan:\n${storeUrl}`,
      );
    } else if (type === 'business_card') {
      setCampaignTitle('Digital Business Card Share');
      setCampaignMessage(
        `*${shop.name}*\n${storeCfg.tagline}\n\nAddress: ${shop.address}\nPhone: ${shop.phone}\nUPI ID: ${shop.upiId}\nGSTIN: ${shop.gstin || 'Registered Store'}\n\nOrder Online Anytime:\n${storeUrl}`,
      );
    }
  };

  const visibleCustomers = useMemo(() => {
    if (segmentFilter === 'all') return customersWithPhone;
    return customersWithPhone.filter((c) => c.segment === segmentFilter);
  }, [customersWithPhone, segmentFilter]);

  const selectedRecipients = useMemo(
    () => customersWithPhone.filter((c) => selectedPartyIds.includes(c.id)),
    [customersWithPhone, selectedPartyIds],
  );

  const toggleRecipient = (id: string) => {
    setSelectedPartyIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleLaunchCampaign = () => {
    if (selectedRecipients.length === 0 || !campaignMessage.trim()) return;
    logMarketingCampaign({
      title: campaignTitle.trim() || 'WhatsApp Broadcast',
      channel: 'whatsapp',
      templateType,
      message: campaignMessage.trim(),
      recipientCount: selectedRecipients.length,
      recipientNames: selectedRecipients.map((r) => r.name),
    });
    setSentQueueIds([]);
    showNotice(
      `Campaign logged for ${selectedRecipients.length} customers. Click Send next to each customer below to open WhatsApp.`,
    );
  };

  const personalizeMsg = (customerName: string) =>
    campaignMessage.replace(/\{name\}/gi, customerName);

  // Business card copy text
  const businessCardText = `${shop.name}\n${storeCfg.tagline}\nAddress: ${shop.address}\nPhone: ${shop.phone}\nUPI: ${shop.upiId}\nOnline Store: ${storeUrl}`;

  if (previewOpen) {
    return (
      <CustomerStorefront
        previewMode
        onExitPreview={() => setPreviewOpen(false)}
      />
    );
  }

  const hiddenSet = new Set(storeCfg.hiddenItemIds || []);
  const publishedCount = Math.max(0, items.length - hiddenSet.size);

  return (
    <div className="space-y-4">
      {notice && (
        <div className="no-print bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice('')} className="text-emerald-700">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top Digital Dukaan Banner & One-Click Publish Controls */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-bold text-[#0B2545]">
              Digital Dukaan &amp; WhatsApp Marketing
            </h2>
            <span
              className={`px-2 py-0.5 text-[11px] font-bold rounded ${
                storeCfg.published
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {storeCfg.published ? 'STORE LIVE' : 'PAUSED'}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            {publishedCount} of {items.length} catalog items visible · Incoming customer orders sync directly to your POS dashboard
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <code className="px-2.5 py-1 bg-slate-100 border border-slate-200 rounded-lg text-[11px] font-mono-num text-slate-700 max-w-md truncate">
              {storeUrl}
            </code>
            <button
              type="button"
              onClick={handleCopyUrl}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg whitespace-nowrap"
            >
              {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedUrl ? 'Copied' : 'Copy Link'}
            </button>
            <a
              href={buildWhatsAppLink(
                '',
                `Shop online from *${shop.name}*! Browse prices & order directly:\n${storeUrl}`,
              )}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Share Store
            </a>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-50 text-[#0B2545] rounded-lg whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            Preview Storefront
          </button>
          <a
            href={storeUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-[#0B2545] rounded-lg whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open Store Tab
          </a>
          <button
            type="button"
            onClick={() => {
              const next = !storeCfg.published;
              updateOnlineStoreConfig({ published: next });
              showNotice(
                next
                  ? 'Your Digital Dukaan is now LIVE! Share the link with customers.'
                  : 'Online storefront paused.',
              );
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white rounded-lg whitespace-nowrap ${
              storeCfg.published
                ? 'bg-[#0B2545] hover:bg-slate-800'
                : 'bg-[#EA580C] hover:bg-orange-700'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            {storeCfg.published ? 'Pause Online Store' : 'Publish Online Store'}
          </button>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="no-print flex flex-wrap items-center gap-1.5">
        {(
          [
            {
              id: 'orders',
              label: 'Online Orders',
              icon: ShoppingBag,
              badge: pendingOrdersCount,
            },
            { id: 'catalog', label: 'Catalog & Store Setup', icon: Store },
            { id: 'whatsapp', label: 'Bulk WhatsApp & Greetings', icon: Megaphone },
            { id: 'card', label: 'Digital Business Card', icon: QrCode },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                active
                  ? 'bg-[#0B2545] text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
              {'badge' in t && t.badge > 0 && (
                <span
                  className={`px-1.5 py-0.5 text-[10px] rounded font-mono-num ${
                    active ? 'bg-[#EA580C] text-white' : 'bg-orange-100 text-[#EA580C]'
                  }`}
                >
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ==================== TAB 1: ONLINE ORDERS ==================== */}
      {tab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'pending', 'accepted', 'ready', 'converted', 'cancelled'] as const).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setOrderStatusFilter(st)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize whitespace-nowrap ${
                      orderStatusFilter === st
                        ? 'bg-[#EA580C] text-white'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {st} (
                    {st === 'all'
                      ? onlineOrders.length
                      : onlineOrders.filter((o) => o.status === st).length}
                    )
                  </button>
                ),
              )}
            </div>
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="text-xs font-semibold text-[#0B2545] hover:underline"
            >
              Place Test Order via Storefront →
            </button>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
              <ShoppingBag className="w-8 h-8 mx-auto text-slate-300" />
              <p className="text-xs text-slate-500">
                No online orders in this status. Share your Digital Dukaan link so customers can place orders directly here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num font-bold text-sm text-[#0B2545]">
                            {ord.orderNumber}
                          </span>
                          <span
                            className={`px-2 py-0.5 text-[10px] font-bold rounded uppercase ${
                              ord.status === 'pending'
                                ? 'bg-amber-100 text-amber-800'
                                : ord.status === 'accepted'
                                  ? 'bg-blue-100 text-blue-800'
                                  : ord.status === 'ready'
                                    ? 'bg-indigo-100 text-indigo-800'
                                    : ord.status === 'converted'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {ord.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {formatDateTimeIN(ord.createdAt)} ·{' '}
                          {ord.fulfillmentType === 'pickup' ? 'Store Pickup' : 'Home Delivery'} ·{' '}
                          {ord.paymentMethod.toUpperCase()}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-base font-bold font-mono-num text-[#0B2545]">
                          {formatINR(ord.grandTotal)}
                        </p>
                        <p className="text-[11px] text-slate-500">{ord.items.length} items</p>
                      </div>
                    </div>

                    <div className="text-xs space-y-0.5">
                      <p className="font-semibold text-slate-900">
                        {ord.customerName} ·{' '}
                        <span className="font-mono-num text-slate-600">{ord.customerPhone}</span>
                      </p>
                      <p className="text-slate-600">{ord.deliveryAddress}</p>
                      {ord.notes && (
                        <p className="text-[11px] text-amber-800 bg-amber-50 px-2 py-1 rounded mt-1">
                          Note: {ord.notes}
                        </p>
                      )}
                    </div>

                    <div className="bg-slate-50 border border-slate-100 rounded-lg p-2.5 space-y-1 text-xs">
                      {ord.items.map((li, idx) => (
                        <div key={idx} className="flex justify-between gap-2">
                          <span className="text-slate-700 truncate">
                            {li.name} × {li.qty} {li.unit}
                          </span>
                          <span className="font-mono-num font-semibold text-slate-900 shrink-0">
                            {formatINR(li.lineTotal)}
                          </span>
                        </div>
                      ))}
                      {ord.deliveryFee > 0 && (
                        <div className="flex justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-200">
                          <span>Delivery Fee</span>
                          <span className="font-mono-num">{formatINR(ord.deliveryFee)}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Order Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <a
                      href={buildWhatsAppLink(
                        ord.customerPhone,
                        `Hi ${ord.customerName}, thank you for your order ${ord.orderNumber} (${formatINR(ord.grandTotal)}) with ${shop.name}! Status: ${ord.status.toUpperCase()}.`,
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp Customer
                    </a>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {ord.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              updateOnlineOrderStatus(ord.id, 'accepted');
                              showNotice(`Order ${ord.orderNumber} accepted.`);
                            }}
                            className="px-2.5 py-1.5 text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg whitespace-nowrap"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => updateOnlineOrderStatus(ord.id, 'cancelled')}
                            className="px-2.5 py-1.5 text-[11px] font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg whitespace-nowrap"
                          >
                            Cancel
                          </button>
                        </>
                      )}

                      {ord.status === 'accepted' && (
                        <button
                          type="button"
                          onClick={() => {
                            updateOnlineOrderStatus(ord.id, 'ready');
                            showNotice(`Order ${ord.orderNumber} marked ready.`);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg whitespace-nowrap"
                        >
                          <Truck className="w-3 h-3" />
                          Mark Ready
                        </button>
                      )}

                      {ord.status !== 'converted' && ord.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => {
                            const inv = convertOnlineOrderToInvoice(ord.id);
                            if (inv) {
                              showNotice(
                                `Converted ${ord.orderNumber} into Tax Invoice ${inv.invoiceNumber}!`,
                              );
                            }
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-bold bg-[#EA580C] hover:bg-orange-700 text-white rounded-lg whitespace-nowrap"
                        >
                          <PackageCheck className="w-3.5 h-3.5" />
                          Convert to Tax Invoice
                        </button>
                      )}

                      {ord.status === 'converted' && ord.convertedInvoiceNumber && (
                        <span className="px-2.5 py-1 text-[11px] font-mono-num font-bold text-emerald-800 bg-emerald-50 rounded-lg">
                          Billed: {ord.convertedInvoiceNumber}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: CATALOG & STORE SETUP ==================== */}
      {tab === 'catalog' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          {/* Storefront Configuration */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-[#0B2545]">Storefront Settings</h3>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Store URL Slug</label>
              <input
                type="text"
                value={storeCfg.slug}
                onChange={(e) =>
                  updateOnlineStoreConfig({
                    slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
                  })
                }
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Storefront Tagline</label>
              <input
                type="text"
                value={storeCfg.tagline}
                onChange={(e) => updateOnlineStoreConfig({ tagline: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Announcement Strip
              </label>
              <input
                type="text"
                value={storeCfg.announcementBanner || ''}
                onChange={(e) => updateOnlineStoreConfig({ announcementBanner: e.target.value })}
                placeholder="Free delivery above ₹499!"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Min Order ₹</label>
                <input
                  type="number"
                  min="0"
                  value={storeCfg.minOrderAmount}
                  onChange={(e) =>
                    updateOnlineStoreConfig({ minOrderAmount: Number(e.target.value) || 0 })
                  }
                  className="w-full px-2.5 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Delivery ₹</label>
                <input
                  type="number"
                  min="0"
                  value={storeCfg.deliveryFee}
                  onChange={(e) =>
                    updateOnlineStoreConfig({ deliveryFee: Number(e.target.value) || 0 })
                  }
                  className="w-full px-2.5 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Free Above ₹</label>
                <input
                  type="number"
                  min="0"
                  value={storeCfg.freeDeliveryAbove}
                  onChange={(e) =>
                    updateOnlineStoreConfig({ freeDeliveryAbove: Number(e.target.value) || 0 })
                  }
                  className="w-full px-2.5 py-2 border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              {(
                [
                  { key: 'acceptDelivery', label: 'Accept Home Delivery Orders' },
                  { key: 'acceptPickup', label: 'Accept Store Self-Pickup' },
                  { key: 'acceptUpi', label: 'Accept UPI / QR Payments' },
                  { key: 'acceptCod', label: 'Accept Cash on Delivery (COD)' },
                ] as const
              ).map((opt) => (
                <label key={opt.key} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(storeCfg[opt.key])}
                    onChange={(e) => updateOnlineStoreConfig({ [opt.key]: e.target.checked })}
                    className="rounded border-slate-300"
                  />
                  <span className="font-medium text-slate-700">{opt.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Catalog Visibility Toggle Table */}
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0B2545]">
                  Published Catalog ({publishedCount}/{items.length} Live)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Show or hide inventory items on your public Digital Dukaan storefront
                </p>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="Search catalog items..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg w-52"
                />
              </div>
            </div>

            <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-semibold">Item Name</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Category</th>
                    <th className="text-right px-4 py-2.5 font-semibold">MRP</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Online Price</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Stock</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Store Visibility</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCatalogItems.map((it) => {
                    const isHidden = hiddenSet.has(it.id);
                    return (
                      <tr key={it.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-semibold text-slate-900">{it.name}</td>
                        <td className="px-4 py-2.5 text-slate-600">{it.category}</td>
                        <td className="px-4 py-2.5 text-right font-mono-num text-slate-400">
                          {formatINR(it.mrp)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num font-bold text-[#0B2545]">
                          {formatINR(it.retailPrice)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num text-slate-700">
                          {it.stockQty} {it.unit}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => toggleOnlineItemVisibility(it.id)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg whitespace-nowrap ${
                              isHidden
                                ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            {isHidden ? (
                              <>
                                <EyeOff className="w-3 h-3" />
                                Hidden
                              </>
                            ) : (
                              <>
                                <Eye className="w-3 h-3" />
                                Published
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: BULK WHATSAPP & GREETINGS ==================== */}
      {tab === 'whatsapp' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left: Campaign Composer */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0B2545]">
                  Promotional Offers, Greetings &amp; Broadcast Composer
                </h3>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'offer', label: 'Promotional Offer' },
                    { id: 'festival', label: 'Festival Greeting' },
                    { id: 'business_card', label: 'Digital Business Card' },
                    { id: 'custom', label: 'Custom Message' },
                  ] as const
                ).map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl.id)}
                    className={`px-3 py-1.5 rounded-lg font-semibold border whitespace-nowrap ${
                      templateType === tpl.id
                        ? 'bg-[#0B2545] text-white border-[#0B2545]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Campaign Name</label>
                <input
                  type="text"
                  value={campaignTitle}
                  onChange={(e) => setCampaignTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700">
                    WhatsApp Message (supports <code className="font-mono-num">{'{name}'}</code>)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setCampaignMessage((m) => `${m}\nOrder Online: ${storeUrl}`)
                    }
                    className="text-[11px] font-semibold text-[#EA580C] hover:underline"
                  >
                    + Insert Store Link
                  </button>
                </div>
                <textarea
                  rows={6}
                  value={campaignMessage}
                  onChange={(e) => setCampaignMessage(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg leading-relaxed"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <span className="text-slate-500">
                  Selected audience:{' '}
                  <strong className="text-[#0B2545] font-mono-num">
                    {selectedRecipients.length} customers
                  </strong>
                </span>
                <button
                  type="button"
                  disabled={selectedRecipients.length === 0 || !campaignMessage.trim()}
                  onClick={handleLaunchCampaign}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#EA580C] hover:bg-orange-700 disabled:opacity-50 text-white font-bold rounded-lg whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  Prepare Bulk WhatsApp Queue ({selectedRecipients.length})
                </button>
              </div>
            </div>

            {/* Right: Audience Selection & Bulk Send Queue */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0B2545] flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-[#EA580C]" />
                  Target Customer List
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedPartyIds(visibleCustomers.map((c) => c.id))}
                    className="text-[11px] font-semibold text-[#0B2545] hover:underline"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPartyIds([])}
                    className="text-[11px] font-semibold text-slate-500 hover:underline"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1">
                {(['all', 'retail', 'wholesale', 'udhar'] as const).map((seg) => (
                  <button
                    key={seg}
                    type="button"
                    onClick={() => setSegmentFilter(seg)}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold capitalize ${
                      segmentFilter === seg
                        ? 'bg-[#0B2545] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {seg}
                  </button>
                ))}
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {visibleCustomers.map((cust) => {
                  const checked = selectedPartyIds.includes(cust.id);
                  const sent = sentQueueIds.includes(cust.id);
                  return (
                    <div
                      key={cust.id}
                      className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50"
                    >
                      <label className="flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRecipient(cust.id)}
                          className="rounded border-slate-300"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">{cust.name}</p>
                          <p className="text-[11px] text-slate-500 font-mono-num">
                            {cust.phone} · {cust.segment}
                          </p>
                        </div>
                      </label>

                      <a
                        href={buildWhatsAppLink(cust.phone, personalizeMsg(cust.name))}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() =>
                          setSentQueueIds((prev) =>
                            prev.includes(cust.id) ? prev : [...prev, cust.id],
                          )
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg whitespace-nowrap shrink-0 ${
                          sent
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        }`}
                      >
                        <MessageCircle className="w-3 h-3" />
                        {sent ? 'Sent' : 'Send'}
                      </a>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Campaign History */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B2545]">
                Sent WhatsApp Campaigns ({marketingCampaigns.length})
              </h3>
            </div>
            <div className="divide-y divide-slate-100">
              {marketingCampaigns.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No WhatsApp broadcast campaigns logged yet.
                </div>
              ) : (
                marketingCampaigns.map((cmp) => (
                  <div
                    key={cmp.id}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5 max-w-2xl">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">{cmp.title}</span>
                        <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-slate-100 text-slate-600 rounded uppercase">
                          {cmp.templateType.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-slate-600 line-clamp-2">{cmp.message}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono-num font-bold text-[#0B2545]">
                        {cmp.recipientCount} recipients
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {formatDateTimeIN(cmp.sentAt)}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: DIGITAL BUSINESS CARD ==================== */}
      {tab === 'card' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Printable Digital Visiting Card */}
          <div className="thermal-print-area width-a5 bg-[#0B2545] text-white rounded-2xl p-6 space-y-5 shadow-sm border border-[#0B2545]">
            <div className="flex items-start justify-between gap-4 border-b border-white/15 pb-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 text-orange-400 text-xs font-semibold">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Digital Business Card</span>
                </div>
                <h3 className="text-xl font-bold tracking-tight text-white">{shop.name}</h3>
                <p className="text-xs text-slate-300">{storeCfg.tagline}</p>
              </div>
              <div className="w-11 h-11 rounded-xl bg-[#EA580C] flex items-center justify-center shrink-0">
                <Store className="w-6 h-6 text-white" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="space-y-2">
                <div>
                  <span className="text-slate-400 block text-[11px]">Phone / WhatsApp Orders</span>
                  <span className="font-mono-num font-bold text-sm text-white">{shop.phone}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Store Address</span>
                  <span className="text-slate-200 leading-relaxed">{shop.address}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">UPI Payment ID</span>
                  <span className="font-mono-num font-semibold text-orange-300">{shop.upiId}</span>
                </div>
                {shop.gstin && (
                  <div>
                    <span className="text-slate-400 block text-[11px]">GSTIN</span>
                    <span className="font-mono-num text-slate-200">{shop.gstin}</span>
                  </div>
                )}
              </div>

              <div className="bg-white text-slate-900 rounded-xl p-3 flex flex-col items-center justify-center text-center gap-2">
                <QrCodeCanvas value={storeUrl} size={112} alt="Digital Dukaan QR Code" />
                <span className="text-[11px] font-bold text-[#0B2545]">
                  Scan to Order Online
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-white/15 flex items-center justify-between text-[11px] text-slate-300">
              <span>Home Delivery &amp; Counter Pickup Available</span>
              <span className="font-mono-num text-orange-300">UPI / Cash Accepted</span>
            </div>
          </div>

          {/* Share Controls */}
          <div className="no-print bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-[#0B2545]">
              Share Your Digital Business Card
            </h3>
            <p className="text-slate-600 leading-relaxed">
              Print this card with the scannable QR code for your billing counter, or share it directly with customers on WhatsApp so they can browse your catalog and place repeat orders anytime.
            </p>

            <div className="flex flex-wrap gap-2">
              <a
                href={buildWhatsAppLink('', businessCardText)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4" />
                Share Card on WhatsApp
              </a>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(businessCardText);
                    showNotice('Digital business card text copied!');
                  } catch {
                    showNotice('Unable to copy text.');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold rounded-lg whitespace-nowrap"
              >
                <Copy className="w-4 h-4" />
                Copy Card Text
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B2545] hover:bg-slate-800 text-white font-semibold rounded-lg whitespace-nowrap"
              >
                <Printer className="w-4 h-4" />
                Print Counter QR Card
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-[#0B2545]">
                <CreditCard className="w-3.5 h-3.5 text-[#EA580C]" />
                <span>WhatsApp Card Message Preview</span>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-[11px] text-slate-600 leading-relaxed">
                {businessCardText}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
