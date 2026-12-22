import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  MapPin,
  Minus,
  Package,
  Phone,
  Plus,
  Search,
  ShoppingBag,
  Store,
  Truck,
  X,
} from 'lucide-react';
import { QrCodeCanvas } from './QrCodeCanvas';
import { usePosStore } from '../contexts/PosStoreContext';
import { OnlineOrder } from '../types/pos';
import { buildUpiUri, buildWhatsAppLink, formatINR, round2 } from '../utils/posMath';

interface CustomerStorefrontProps {
  previewMode?: boolean;
  onExitPreview?: () => void;
}

export function CustomerStorefront({
  previewMode = false,
  onExitPreview,
}: CustomerStorefrontProps) {
  const { dbState, placeOnlineOrder } = usePosStore();
  const { shop, items, onlineStore } = dbState;

  const storeCfg = onlineStore || {
    published: true,
    slug: 'digital-dukaan',
    tagline: shop.tagline || 'Fresh Daily Groceries & Essentials',
    minOrderAmount: 0,
    deliveryFee: 0,
    freeDeliveryAbove: 499,
    acceptPickup: true,
    acceptDelivery: true,
    acceptCod: true,
    acceptUpi: true,
    hiddenItemIds: [],
  };

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [bag, setBag] = useState<Record<string, number>>({});
  const [bagOpen, setBagOpen] = useState(false);

  // Checkout fields
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [fulfillmentType, setFulfillmentType] = useState<'delivery' | 'pickup'>(
    storeCfg.acceptDelivery ? 'delivery' : 'pickup',
  );
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'upi'>(
    storeCfg.acceptUpi ? 'upi' : 'cod',
  );
  const [notes, setNotes] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [placedOrder, setPlacedOrder] = useState<OnlineOrder | null>(null);

  const visibleCatalog = useMemo(() => {
    const hidden = new Set(storeCfg.hiddenItemIds || []);
    return items.filter((it) => !hidden.has(it.id));
  }, [items, storeCfg.hiddenItemIds]);

  const categories = useMemo(() => {
    const cats = Array.from(new Set(visibleCatalog.map((i) => i.category))).sort();
    return ['All', ...cats];
  }, [visibleCatalog]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleCatalog.filter((it) => {
      if (selectedCategory !== 'All' && it.category !== selectedCategory) return false;
      if (q) {
        return (
          it.name.toLowerCase().includes(q) ||
          it.aliases.toLowerCase().includes(q) ||
          it.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [visibleCatalog, selectedCategory, search]);

  const bagItems = useMemo(() => {
    return Object.entries(bag)
      .filter(([, qty]) => qty > 0)
      .map(([itemId, qty]) => {
        const item = visibleCatalog.find((i) => i.id === itemId);
        return item ? { item, qty } : null;
      })
      .filter((x): x is { item: (typeof visibleCatalog)[number]; qty: number } => Boolean(x));
  }, [bag, visibleCatalog]);

  const bagCount = bagItems.reduce((s, l) => s + l.qty, 0);
  const subtotal = round2(
    bagItems.reduce((s, l) => s + l.qty * l.item.retailPrice, 0),
  );
  const deliveryFee =
    fulfillmentType === 'delivery' && subtotal > 0 && subtotal < storeCfg.freeDeliveryAbove
      ? round2(storeCfg.deliveryFee || 0)
      : 0;
  const grandTotal = round2(subtotal + deliveryFee);

  const updateBagQty = (itemId: string, nextQty: number) => {
    setBag((prev) => {
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return { ...prev, [itemId]: nextQty };
    });
  };

  const handlePlaceOrder = (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError('');
    if (bagItems.length === 0) {
      setCheckoutError('Please add at least one item to your bag.');
      return;
    }
    if (subtotal < storeCfg.minOrderAmount) {
      setCheckoutError(`Minimum order value is ${formatINR(storeCfg.minOrderAmount)}.`);
      return;
    }
    if (!customerName.trim() || !customerPhone.trim()) {
      setCheckoutError('Please enter your name and mobile number.');
      return;
    }
    if (fulfillmentType === 'delivery' && !deliveryAddress.trim()) {
      setCheckoutError('Please enter your delivery address.');
      return;
    }

    const order = placeOnlineOrder({
      customerName,
      customerPhone,
      deliveryAddress,
      fulfillmentType,
      paymentMethod,
      notes,
      items: bagItems.map((b) => ({ itemId: b.item.id, qty: b.qty })),
    });
    if (order) {
      setPlacedOrder(order);
      setBag({});
      setBagOpen(false);
    }
  };

  if (!storeCfg.published && !previewMode) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
            <Store className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-[#0B2545]">{shop.name}</h1>
          <p className="text-xs text-slate-600">
            This online storefront is currently paused by the store owner. Please call{' '}
            <span className="font-mono-num font-semibold">{shop.phone}</span> to place an order directly.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Slim Announcement Bar */}
      {storeCfg.announcementBanner && (
        <div className="bg-[#0B2545] text-white text-xs text-center py-2 px-4 font-medium">
          {storeCfg.announcementBanner}
        </div>
      )}

      {/* Storefront Sticky Top Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {previewMode && onExitPreview && (
              <button
                type="button"
                onClick={onExitPreview}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-[#0B2545] rounded-lg whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Admin
              </button>
            )}
            <div className="w-9 h-9 rounded-lg bg-[#EA580C] text-white flex items-center justify-center shrink-0">
              <Store className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-[#0B2545] truncate">
                {shop.name}
              </h1>
              <p className="text-[11px] text-slate-500 truncate">
                {shop.phone} · Digital Dukaan
              </p>
            </div>
          </div>

          <div className="hidden md:block flex-1 max-w-md">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search groceries, dal, oil, atta, snacks..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-100 border border-transparent focus:border-[#0B2545] focus:bg-white rounded-lg focus:outline-none"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setBagOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#EA580C] hover:bg-orange-700 rounded-lg whitespace-nowrap shrink-0"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Bag ({bagCount})</span>
            {subtotal > 0 && (
              <span className="font-mono-num border-l border-white/30 pl-2">
                {formatINR(subtotal, 0)}
              </span>
            )}
          </button>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6 flex-1">
        {/* Post-Order Confirmation Banner */}
        {placedOrder && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <span>
                  Order {placedOrder.orderNumber} Confirmed — Sent to {shop.name}!
                </span>
              </div>
              <p className="text-xs text-emerald-900">
                {placedOrder.items.length} items · Total{' '}
                <span className="font-mono-num font-bold">
                  {formatINR(placedOrder.grandTotal)}
                </span>{' '}
                ·{' '}
                {placedOrder.fulfillmentType === 'pickup'
                  ? 'Store Self-Pickup'
                  : `Delivery to ${placedOrder.deliveryAddress}`}
              </p>
              <div className="pt-1 flex flex-wrap gap-2">
                <a
                  href={buildWhatsAppLink(
                    shop.phone,
                    `Hi ${shop.name}, I just placed online order ${placedOrder.orderNumber} for ${formatINR(placedOrder.grandTotal)} (${placedOrder.customerName}, ${placedOrder.customerPhone}).`,
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg"
                >
                  Send Confirmation on WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => setPlacedOrder(null)}
                  className="px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:underline"
                >
                  Continue Shopping
                </button>
              </div>
            </div>

            {placedOrder.paymentMethod === 'upi' && shop.upiId && (
              <div className="bg-white border border-emerald-200 rounded-lg p-3 flex items-center gap-3 shrink-0">
                <QrCodeCanvas
                  value={buildUpiUri(shop, placedOrder.grandTotal, placedOrder.orderNumber)}
                  size={76}
                  alt="UPI Order Payment QR"
                />
                <div className="text-xs">
                  <p className="font-bold text-[#0B2545]">Scan &amp; Pay UPI</p>
                  <p className="text-[11px] text-slate-500 font-mono-num">{shop.upiId}</p>
                  <p className="font-mono-num font-bold text-emerald-700 mt-0.5">
                    {formatINR(placedOrder.grandTotal)}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Storefront Hero Strip */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <h2 className="text-xl sm:text-2xl font-bold text-[#0B2545] tracking-tight">
              {storeCfg.tagline}
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#EA580C]" />
                {shop.address}
              </span>
              <span className="inline-flex items-center gap-1 font-mono-num">
                <Phone className="w-3.5 h-3.5 text-[#EA580C]" />
                {shop.phone}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs border-t md:border-t-0 pt-3 md:pt-0 border-slate-100 shrink-0">
            <div>
              <span className="text-slate-400 block text-[11px]">Min. Order</span>
              <span className="font-mono-num font-bold text-[#0B2545]">
                {storeCfg.minOrderAmount > 0
                  ? formatINR(storeCfg.minOrderAmount, 0)
                  : 'No Minimum'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block text-[11px]">Delivery</span>
              <span className="font-mono-num font-bold text-emerald-700">
                Free &gt; {formatINR(storeCfg.freeDeliveryAbove, 0)}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block text-[11px]">Payment</span>
              <span className="font-semibold text-[#0B2545]">
                {[storeCfg.acceptUpi && 'UPI', storeCfg.acceptCod && 'COD']
                  .filter(Boolean)
                  .join(' / ')}
              </span>
            </div>
          </div>
        </section>

        {/* Mobile Search + Category Filter Tabs */}
        <div className="space-y-3">
          <div className="md:hidden relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search items..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                  selectedCategory === cat
                    ? 'bg-[#0B2545] text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Product Catalog Grid */}
        {filteredItems.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
            No items match your search right now.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredItems.map((it) => {
              const qtyInBag = bag[it.id] || 0;
              const inStock = it.stockQty > 0;
              const savings = round2(Math.max(0, it.mrp - it.retailPrice));
              return (
                <div
                  key={it.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-slate-300 transition-colors"
                >
                  <div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>{it.category}</span>
                      <span
                        className={`font-semibold ${
                          inStock ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {inStock ? `In Stock (${it.stockQty} ${it.unit})` : 'Out of Stock'}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 mt-1.5 leading-snug">
                      {it.name}
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Pack Unit: {it.unit} · HSN {it.hsnCode}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-end justify-between gap-2">
                    <div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-base font-bold font-mono-num text-[#0B2545]">
                          {formatINR(it.retailPrice)}
                        </span>
                        {it.mrp > it.retailPrice && (
                          <span className="text-xs font-mono-num text-slate-400 line-through">
                            {formatINR(it.mrp, 0)}
                          </span>
                        )}
                      </div>
                      {savings > 0 && (
                        <p className="text-[11px] font-semibold text-emerald-700">
                          Save {formatINR(savings, 0)}
                        </p>
                      )}
                    </div>

                    {!inStock ? (
                      <span className="px-3 py-1.5 text-xs font-semibold text-slate-400 bg-slate-100 rounded-lg">
                        Unavailable
                      </span>
                    ) : qtyInBag === 0 ? (
                      <button
                        type="button"
                        onClick={() => updateBagQty(it.id, 1)}
                        className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-[#EA580C] hover:bg-orange-700 rounded-lg whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add
                      </button>
                    ) : (
                      <div className="inline-flex items-center border border-[#0B2545] rounded-lg overflow-hidden">
                        <button
                          type="button"
                          onClick={() => updateBagQty(it.id, qtyInBag - 1)}
                          className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-[#0B2545]"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-3 py-1.5 text-xs font-mono-num font-bold text-[#0B2545] bg-white">
                          {qtyInBag}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateBagQty(it.id, qtyInBag + 1)}
                          className="px-2.5 py-1.5 bg-[#0B2545] hover:bg-slate-800 text-white"
                          aria-label="Increase quantity"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      <footer className="bg-white border-t border-slate-200 py-4 px-4 sm:px-6 text-xs text-slate-500">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>
            © {shop.name} · {shop.address}
          </span>
          {!previewMode && (
            <a
              href={window.location.pathname}
              className="text-[#0B2545] font-semibold hover:underline"
            >
              Store Owner Dashboard
            </a>
          )}
        </div>
      </footer>

      {/* Slide-Over Bag & Checkout Drawer */}
      {bagOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end">
          <div className="w-full max-w-md bg-white h-full flex flex-col shadow-xl">
            <div className="px-4 py-3.5 bg-[#0B2545] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-orange-400" />
                <h3 className="text-sm font-bold">Your Order Bag ({bagCount})</h3>
              </div>
              <button
                type="button"
                onClick={() => setBagOpen(false)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {bagItems.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400 space-y-2">
                  <Package className="w-8 h-8 mx-auto text-slate-300" />
                  <p>Your shopping bag is empty. Add items from the catalog.</p>
                </div>
              ) : (
                <>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {bagItems.map(({ item, qty }) => (
                      <div
                        key={item.id}
                        className="p-3 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">{item.name}</p>
                          <p className="text-[11px] text-slate-500 font-mono-num">
                            {formatINR(item.retailPrice)} / {item.unit}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="inline-flex items-center border border-slate-200 rounded">
                            <button
                              type="button"
                              onClick={() => updateBagQty(item.id, qty - 1)}
                              className="px-2 py-1 hover:bg-slate-100"
                            >
                              -
                            </button>
                            <span className="px-2 font-mono-num font-bold">{qty}</span>
                            <button
                              type="button"
                              onClick={() => updateBagQty(item.id, qty + 1)}
                              className="px-2 py-1 hover:bg-slate-100"
                            >
                              +
                            </button>
                          </div>
                          <span className="font-mono-num font-bold text-slate-900 w-16 text-right">
                            {formatINR(item.retailPrice * qty)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Totals Summary */}
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Items Subtotal</span>
                      <span className="font-mono-num">{formatINR(subtotal)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Delivery Charges</span>
                      <span className="font-mono-num">
                        {deliveryFee === 0 ? 'FREE' : formatINR(deliveryFee)}
                      </span>
                    </div>
                    <div className="flex justify-between font-bold text-sm text-[#0B2545] pt-1.5 border-t border-slate-200">
                      <span>Total Payable</span>
                      <span className="font-mono-num">{formatINR(grandTotal)}</span>
                    </div>
                  </div>

                  {/* Checkout Form */}
                  <form id="dukaan-checkout-form" onSubmit={handlePlaceOrder} className="space-y-3 text-xs">
                    <h4 className="font-bold text-[#0B2545]">Customer &amp; Delivery Details</h4>

                    {checkoutError && (
                      <div className="bg-rose-50 border border-rose-200 text-rose-800 px-3 py-2 rounded-lg">
                        {checkoutError}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      {storeCfg.acceptDelivery && (
                        <button
                          type="button"
                          onClick={() => setFulfillmentType('delivery')}
                          className={`py-2 px-2 rounded-lg font-semibold border flex items-center justify-center gap-1.5 ${
                            fulfillmentType === 'delivery'
                              ? 'bg-[#0B2545] text-white border-[#0B2545]'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          <Truck className="w-3.5 h-3.5" />
                          Home Delivery
                        </button>
                      )}
                      {storeCfg.acceptPickup && (
                        <button
                          type="button"
                          onClick={() => setFulfillmentType('pickup')}
                          className={`py-2 px-2 rounded-lg font-semibold border flex items-center justify-center gap-1.5 ${
                            fulfillmentType === 'pickup'
                              ? 'bg-[#0B2545] text-white border-[#0B2545]'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          <Store className="w-3.5 h-3.5" />
                          Store Pickup
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Your Name *"
                        className="px-3 py-2 border border-slate-200 rounded-lg"
                      />
                      <input
                        type="tel"
                        required
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="Mobile No. *"
                        className="px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                      />
                    </div>

                    {fulfillmentType === 'delivery' && (
                      <textarea
                        rows={2}
                        required
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        placeholder="Complete Delivery Address / Flat / Landmark *"
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                      />
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      {storeCfg.acceptUpi && (
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('upi')}
                          className={`py-2 rounded-lg font-semibold border ${
                            paymentMethod === 'upi'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          Pay via UPI / QR
                        </button>
                      )}
                      {storeCfg.acceptCod && (
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('cod')}
                          className={`py-2 rounded-lg font-semibold border ${
                            paymentMethod === 'cod'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          Cash on Delivery
                        </button>
                      )}
                    </div>

                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Delivery instructions (optional)"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </form>
                </>
              )}
            </div>

            {bagItems.length > 0 && (
              <div className="p-4 border-t border-slate-200 bg-white">
                <button
                  type="submit"
                  form="dukaan-checkout-form"
                  className="w-full py-2.5 text-xs font-bold text-white bg-[#EA580C] hover:bg-orange-700 rounded-lg"
                >
                  Place Order · {formatINR(grandTotal)}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
