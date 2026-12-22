import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Boxes,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Globe,
  Home,
  ImagePlus,
  Landmark,
  LayoutGrid,
  Lock,
  Menu,
  PackagePlus,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Printer,
  Receipt,
  Search,
  Settings,
  ShoppingCart,
  Sparkles,
  Store,
  Trash2,
  UserCheck,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { isPostedFinancialSale, usePosStore } from './contexts/PosStoreContext';
import { useColorTheme } from './contexts/ThemeContext';
import { CustomerStorefront } from './components/CustomerStorefront';
import { SecurityLockOverlay, StaffSwitcherModal } from './components/SecurityLockOverlay';
import { DashboardView } from './views/DashboardView';
import { QuickPosView } from './views/QuickPosView';
import { TouchPosView } from './views/TouchPosView';
import { SalesHistoryView } from './views/SalesHistoryView';
import { InventoryBatchesView } from './views/InventoryBatchesView';
import { KhataPartiesView } from './views/KhataPartiesView';
import { PurchaseEntryView } from './views/PurchaseEntryView';
import { AccountingBankingView } from './views/AccountingBankingView';
import { ProfitGstReportsView } from './views/ProfitGstReportsView';
import { OnlineStoreMarketingView } from './views/OnlineStoreMarketingView';
import { SettingsTab, ShopSettingsView } from './views/ShopSettingsView';
import { AiAssistantView } from './views/AiAssistantView';
import { formatINR } from './utils/posMath';
import { getStaffRoleLabel } from './utils/staffRoles';
import { getShopInitials, resizeLogoFileToDataUrl } from './utils/shareCardImage';
import {
  MobileAddSaleFab,
  MobileBottomNav,
  MobileCreateSheet,
  MobileMenuSheet,
  MobileTopBar,
} from './components/MobileVyaparShell';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

export type PosScreen =
  | 'dashboard'
  | 'pos'
  | 'touch_pos'
  | 'sales'
  | 'inventory'
  | 'parties'
  | 'purchase'
  | 'accounting'
  | 'reports'
  | 'dukaan'
  | 'assistant'
  | 'settings';

export default function App() {
  const {
    dbState,
    isOnline,
    pendingSyncCount,
    companies,
    activeCompany,
    switchCompany,
    updateShopSettings,
    activeStaff,
    lockApp,
    liveSyncActive,
    joinedStore,
    accessRevokedNotice,
    clearAccessRevokedNotice,
  } = usePosStore();
  const { shop, items, invoices, parties, heldCarts } = dbState;

  const {
    themeId,
    customAccent,
    theme,
    themes,
    setThemeId,
    setCustomAccent,
  } = useColorTheme();

  const [activeScreen, setActiveScreen] = useState<PosScreen>('dashboard');
  const [purchaseScanLaunch, setPurchaseScanLaunch] = useState(false);
  const [settingsRequestedTab, setSettingsRequestedTab] = useState<SettingsTab>('profile');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileHomeMode, setMobileHomeMode] = useState<'home' | 'dashboard'>('home');
  const [mobileCreateOpen, setMobileCreateOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('kiranasetu_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const [companyMenuOpen, setCompanyMenuOpen] = useState(false);
  const [saleMenuOpen, setSaleMenuOpen] = useState(true);
  const [quickJumpQuery, setQuickJumpQuery] = useState('');
  const [quickJumpOpen, setQuickJumpOpen] = useState(false);
  const [topSearchQuery, setTopSearchQuery] = useState('');
  const [topSearchOpen, setTopSearchOpen] = useState(false);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('kiranasetu_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const quickJumpRef = useRef<HTMLInputElement | null>(null);
  const quickJumpContainerRef = useRef<HTMLDivElement | null>(null);
  const topSearchContainerRef = useRef<HTMLDivElement | null>(null);
  const themePickerRef = useRef<HTMLDivElement | null>(null);
  const companyMenuRef = useRef<HTMLDivElement | null>(null);

  const handleQuickCompanyLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const resized = await resizeLogoFileToDataUrl(file);
      updateShopSettings({ logoDataUrl: resized });
      setCompanyMenuOpen(false);
    } catch {
      // ignore invalid image files
    }
  };

  const lowStockCount = useMemo(
    () => items.filter((it) => it.stockQty <= it.lowStockThreshold).length,
    [items],
  );

  const todaySalesTotal = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return invoices
      .filter((inv) => inv.invoiceDate === today && isPostedFinancialSale(inv))
      .reduce((s, inv) => s + inv.grandTotal, 0);
  }, [invoices]);

  const pendingChequesCount = useMemo(
    () => (dbState.cheques || []).filter((c) => c.status === 'pending').length,
    [dbState.cheques],
  );

  const pendingOnlineOrders = useMemo(
    () => (dbState.onlineOrders || []).filter((o) => o.status === 'pending').length,
    [dbState.onlineOrders],
  );

  const isPublicStorefront = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('dukaan') === '1';
  }, []);

  const navItems = useMemo(() => {
    const perms = activeStaff.permissions;
    const all: Array<{
      id: PosScreen;
      label: string;
      keywords: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: string;
      allowed: boolean;
      group?: 'sale';
    }> = [
      {
        id: 'dashboard',
        label: 'Home',
        keywords: 'home dashboard overview kpi chart',
        icon: Home,
        allowed: true,
      },
      {
        id: 'parties',
        label: 'Parties',
        keywords: 'parties customers suppliers khata udhar balance',
        icon: BookOpen,
        allowed: perms.manageParties !== false,
      },
      {
        id: 'inventory',
        label: 'Items',
        keywords: 'items stock inventory batches products price',
        icon: Boxes,
        badge: lowStockCount > 0 ? `${lowStockCount}` : undefined,
        allowed: true,
      },
      {
        id: 'pos',
        label: 'Sale Invoice',
        keywords: 'sale invoice billing quick pos bill',
        icon: ShoppingCart,
        badge: heldCarts.length > 0 ? `${heldCarts.length}` : undefined,
        allowed: perms.createBills !== false,
        group: 'sale',
      },
      {
        id: 'touch_pos',
        label: 'Touch Counter POS',
        keywords: 'touch counter pos tile grid fast billing',
        icon: LayoutGrid,
        allowed: perms.createBills !== false,
        group: 'sale',
      },
      {
        id: 'sales',
        label: 'Sale Invoices',
        keywords: 'sale invoices history return credit note print',
        icon: Receipt,
        allowed: perms.createBills !== false || perms.viewProfitReports || perms.manageAccounting,
        group: 'sale',
      },
      {
        id: 'purchase',
        label: 'Purchase & Expense',
        keywords: 'purchase bills supplier ocr stock in',
        icon: PackagePlus,
        allowed: perms.viewPurchaseCost,
      },
      {
        id: 'accounting',
        label: 'Cash & Bank',
        keywords: 'cash bank accounting cheques daybook',
        icon: Landmark,
        badge: pendingChequesCount > 0 ? `${pendingChequesCount}` : undefined,
        allowed: perms.manageAccounting,
      },
      {
        id: 'reports',
        label: 'Reports',
        keywords: 'reports gst profit gstr1 p&l trial balance',
        icon: BarChart3,
        allowed: perms.viewProfitReports,
      },
      {
        id: 'dukaan',
        label: 'Grow Your Business',
        keywords: 'digital dukaan online store offers whatsapp marketing',
        icon: Globe,
        badge: pendingOnlineOrders > 0 ? `${pendingOnlineOrders}` : undefined,
        allowed: true,
      },
      {
        id: 'assistant',
        label: 'AI Assistant',
        keywords: 'ai assistant gemini chat help gst udhar stock profit',
        icon: Sparkles,
        allowed: true,
      },
      {
        id: 'settings',
        label: 'Utilities & Settings',
        keywords: 'settings utilities shop gstin print theme backup',
        icon: Settings,
        allowed: perms.manageSettings,
      },
    ];
    return all.filter((item) => item.allowed);
  }, [
    activeStaff.permissions,
    heldCarts.length,
    lowStockCount,
    pendingChequesCount,
    pendingOnlineOrders,
  ]);

  useEffect(() => {
    if (!navItems.some((item) => item.id === activeScreen)) {
      setActiveScreen('dashboard');
    }
  }, [navItems, activeScreen]);

  const quickJumpMatches = useMemo(() => {
    const q = quickJumpQuery.trim().toLowerCase();
    if (!q) return navItems;
    return navItems.filter(
      (n) => n.label.toLowerCase().includes(q) || n.keywords.toLowerCase().includes(q),
    );
  }, [navItems, quickJumpQuery]);

  const topSearchResults = useMemo(() => {
    const q = topSearchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{
      id: string;
      title: string;
      subtitle: string;
      meta: string;
      screen: PosScreen;
    }> = [];

    for (const inv of invoices) {
      if (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.partyName.toLowerCase().includes(q)
      ) {
        results.push({
          id: `inv_${inv.id}`,
          title: `${inv.invoiceNumber} · ${inv.partyName}`,
          subtitle: `Sale Invoice · ${inv.invoiceDate}`,
          meta: formatINR(inv.grandTotal),
          screen: 'sales',
        });
      }
      if (results.length >= 4) break;
    }

    for (const p of parties) {
      if (p.name.toLowerCase().includes(q) || p.phone.toLowerCase().includes(q)) {
        results.push({
          id: `pty_${p.id}`,
          title: p.name,
          subtitle: `${p.kind === 'supplier' ? 'Supplier' : 'Customer'}${p.phone ? ` · ${p.phone}` : ''}`,
          meta: p.currentBalance !== 0 ? formatINR(Math.abs(p.currentBalance), 0) : 'Settled',
          screen: 'parties',
        });
      }
      if (results.length >= 7) break;
    }

    for (const it of items) {
      if (
        it.name.toLowerCase().includes(q) ||
        it.barcode.toLowerCase().includes(q) ||
        it.sku.toLowerCase().includes(q)
      ) {
        results.push({
          id: `itm_${it.id}`,
          title: it.name,
          subtitle: `Stock: ${it.stockQty} ${it.unit} · ${it.category}`,
          meta: formatINR(it.retailPrice),
          screen: 'inventory',
        });
      }
      if (results.length >= 10) break;
    }

    return results;
  }, [topSearchQuery, invoices, parties, items]);

  useEffect(() => {
    if (!navItems.some((n) => n.id === activeScreen)) {
      setActiveScreen('dashboard');
    }
  }, [navItems, activeScreen]);

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        setActiveScreen('dashboard');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setQuickJumpOpen(true);
        quickJumpRef.current?.focus();
        quickJumpRef.current?.select();
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (
        quickJumpContainerRef.current &&
        !quickJumpContainerRef.current.contains(e.target as Node)
      ) {
        setQuickJumpOpen(false);
      }
      if (
        topSearchContainerRef.current &&
        !topSearchContainerRef.current.contains(e.target as Node)
      ) {
        setTopSearchOpen(false);
      }
      if (themePickerRef.current && !themePickerRef.current.contains(e.target as Node)) {
        setThemePickerOpen(false);
      }
      if (companyMenuRef.current && !companyMenuRef.current.contains(e.target as Node)) {
        setCompanyMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

  const activeLabel = navItems.find((n) => n.id === activeScreen)?.label ?? 'Home';

  if (isPublicStorefront) {
    return <CustomerStorefront />;
  }

  if (activeScreen === 'pos' && activeStaff.permissions.createBills !== false) {
    return (
      <div className="h-[100dvh] md:h-screen w-screen overflow-hidden bg-[#F3F5F8] text-slate-900 flex flex-col">
        <SecurityLockOverlay />
        <StaffSwitcherModal open={staffModalOpen} onClose={() => setStaffModalOpen(false)} />
        <QuickPosView
          onNavigate={(screen) => setActiveScreen(screen)}
          onClose={() => setActiveScreen('dashboard')}
        />
        <OfflineIndicator />
      </div>
    );
  }

  const saleGroupItems = navItems.filter((n) => n.group === 'sale');
  const mainBeforeSale = navItems.filter(
    (n) => !n.group && ['dashboard', 'parties', 'inventory'].includes(n.id),
  );
  const mainAfterSale = navItems.filter(
    (n) => !n.group && !['dashboard', 'parties', 'inventory'].includes(n.id),
  );

  const isSaleGroupActive = saleGroupItems.some((s) => s.id === activeScreen);

  return (
    <div
      style={{ backgroundColor: theme.canvasBg }}
      className="h-[100dvh] lg:h-screen overflow-hidden text-slate-900 flex"
    >
      <SecurityLockOverlay />
      <StaffSwitcherModal open={staffModalOpen} onClose={() => setStaffModalOpen(false)} />

      {/* Mobile Drawer Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Themed Left Sidebar (supports Minimise / Collapse & Light/Dark Sidebar themes) */}
      <aside
        style={{
          backgroundColor: theme.sidebarBg,
          color: theme.sidebarText,
          borderColor: theme.sidebarBorder,
        }}
        className={`fixed inset-y-0 left-0 z-50 ${
          sidebarCollapsed ? 'lg:w-16 w-60' : 'w-60'
        } ${
          theme.isLightSidebar ? 'border-r' : ''
        } flex flex-col transition-all duration-200 lg:static lg:translate-x-0 shrink-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand + Minimise Toggle + Open Anything (Ctrl+F) */}
        <div
          style={{ borderColor: theme.sidebarBorder }}
          className={`pt-3 pb-2.5 border-b space-y-2.5 ${
            sidebarCollapsed ? 'lg:px-2 px-3.5' : 'px-3.5'
          }`}
        >
          <div
            ref={companyMenuRef}
            className={`relative flex items-center gap-2 ${
              sidebarCollapsed ? 'lg:flex-col lg:justify-center justify-between' : 'justify-between'
            }`}
          >
            <button
              type="button"
              onClick={() => setCompanyMenuOpen((v) => !v)}
              title="My Company & Upload Logo"
              className={`flex items-center gap-2.5 min-w-0 text-left rounded-lg p-1 -m-1 transition-colors ${
                theme.isLightSidebar ? 'hover:bg-slate-100' : 'hover:bg-white/10'
              }`}
            >
              {shop.logoDataUrl ? (
                <img
                  src={shop.logoDataUrl}
                  alt={shop.name}
                  className="w-8 h-8 rounded-lg bg-white p-0.5 object-contain shrink-0 border border-slate-200"
                />
              ) : (
                <div
                  style={{ backgroundColor: theme.primary, color: theme.primaryText }}
                  className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                >
                  <Store className="w-4 h-4" />
                </div>
              )}
              <div className={`min-w-0 ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
                <div className="flex items-center gap-1">
                  <p
                    style={{ color: theme.sidebarText }}
                    className="text-xs font-bold tracking-tight truncate"
                  >
                    {shop.name}
                  </p>
                  <ChevronDown
                    style={{ color: theme.sidebarMuted }}
                    className="w-3 h-3 shrink-0"
                  />
                </div>
                <p
                  style={{ color: theme.sidebarMuted }}
                  className="text-[10px] truncate font-mono-num"
                >
                  My Company · {activeCompany.financialYear}
                </p>
              </div>
            </button>

            {companyMenuOpen && (
              <div className="absolute left-0 top-full mt-2 w-64 bg-white border border-slate-200 rounded-xl shadow-xl z-50 p-3 text-slate-900 space-y-2.5">
                <div className="flex items-center gap-2.5 pb-2 border-b border-slate-100">
                  {shop.logoDataUrl ? (
                    <img
                      src={shop.logoDataUrl}
                      alt={shop.name}
                      className="w-10 h-10 rounded-lg border border-slate-200 bg-white p-0.5 object-contain shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-[#0B2545] text-white flex items-center justify-center font-bold text-xs shrink-0">
                      {getShopInitials(shop.name)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{shop.name}</p>
                    <p className="text-[11px] text-slate-500 font-mono-num truncate">
                      {shop.gstin || activeCompany.financialYear}
                    </p>
                  </div>
                </div>

                {activeStaff.permissions.manageSettings ? (
                  <div className="space-y-1.5">
                    <label className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                      <span>{shop.logoDataUrl ? 'Change Company Logo' : 'Add Logo (Gallery / Camera)'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleQuickCompanyLogoUpload}
                        className="hidden"
                      />
                    </label>
                    {shop.logoDataUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          updateShopSettings({ logoDataUrl: undefined });
                          setCompanyMenuOpen(false);
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        Remove Logo
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsRequestedTab('print');
                        setActiveScreen('settings');
                        setCompanyMenuOpen(false);
                        setMobileNavOpen(false);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
                    >
                      <Printer className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                      Settings &gt; Print &amp; Logo
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsRequestedTab('profile');
                        setActiveScreen('settings');
                        setCompanyMenuOpen(false);
                        setMobileNavOpen(false);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
                    >
                      <Settings className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                      Business Profile &amp; Signature
                    </button>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Contact store admin to update business logo or print settings.
                  </p>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              title={sidebarCollapsed ? 'Expand Sidebar' : 'Minimise Sidebar'}
              aria-label={sidebarCollapsed ? 'Expand Sidebar' : 'Minimise Sidebar'}
              style={{ color: theme.sidebarMuted }}
              className={`hidden lg:inline-flex p-1.5 rounded-md transition-colors shrink-0 ${
                theme.isLightSidebar
                  ? 'hover:text-slate-900 hover:bg-slate-100'
                  : 'hover:text-white hover:bg-white/10'
              }`}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              style={{ color: theme.sidebarMuted }}
              className="lg:hidden p-1 hover:opacity-80"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div
            ref={quickJumpContainerRef}
            className={`relative ${sidebarCollapsed ? 'lg:hidden' : ''}`}
          >
            <Search
              style={{ color: theme.sidebarMuted }}
              className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
            />
            <input
              ref={quickJumpRef}
              type="text"
              value={quickJumpQuery}
              onFocus={() => setQuickJumpOpen(true)}
              onChange={(e) => {
                setQuickJumpQuery(e.target.value);
                setQuickJumpOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && quickJumpMatches[0]) {
                  e.preventDefault();
                  setActiveScreen(quickJumpMatches[0].id);
                  setQuickJumpOpen(false);
                  setQuickJumpQuery('');
                  setMobileNavOpen(false);
                } else if (e.key === 'Escape') {
                  setQuickJumpOpen(false);
                }
              }}
              placeholder="Open Anything (Ctrl+F)"
              aria-label="Open Anything quick navigation"
              style={{
                backgroundColor: theme.sidebarInputBg,
                borderColor: theme.sidebarBorder,
                color: theme.sidebarText,
              }}
              className={`w-full h-8 pl-8 pr-2.5 text-xs border rounded-lg focus:outline-none ${
                theme.isLightSidebar
                  ? 'placeholder:text-slate-400 focus:bg-white focus:border-slate-400'
                  : 'placeholder:text-slate-400 focus:bg-black/25 focus:border-white/30'
              }`}
            />
            {quickJumpOpen && (
              <div className="absolute left-0 right-0 mt-1 z-50 bg-slate-900 border border-slate-700 rounded-lg shadow-xl max-h-60 overflow-y-auto divide-y divide-slate-800">
                {quickJumpMatches.length === 0 ? (
                  <p className="px-3 py-2 text-[11px] text-slate-400">No matching screen</p>
                ) : (
                  quickJumpMatches.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setActiveScreen(m.id);
                        setQuickJumpOpen(false);
                        setQuickJumpQuery('');
                        setMobileNavOpen(false);
                      }}
                      className="w-full px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-2"
                    >
                      <m.icon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{m.label}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        {/* Navigation Items */}
        <nav className="flex-1 overflow-y-auto py-2 px-2 space-y-0.5">
          {mainBeforeSale.map((item) => {
            const Icon = item.icon;
            const active = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                onClick={() => {
                  setActiveScreen(item.id);
                  setMobileNavOpen(false);
                }}
                style={
                  active
                    ? {
                        backgroundColor: theme.sidebarActiveBg,
                        color: theme.sidebarActiveText,
                      }
                    : { color: theme.isLightSidebar ? '#334155' : theme.sidebarText }
                }
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'lg:justify-center lg:px-2 justify-between px-3' : 'justify-between px-3'
                } gap-2 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'font-semibold'
                    : theme.isLightSidebar
                      ? 'hover:bg-slate-100'
                      : 'opacity-85 hover:opacity-100 hover:bg-white/10'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0 opacity-85" />
                  <span className={`truncate ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
                    {item.label}
                  </span>
                </span>
                {item.badge && (
                  <span
                    className={`text-[10px] font-mono-num shrink-0 ${
                      theme.isLightSidebar ? 'text-rose-600 font-semibold' : 'text-rose-300'
                    } ${sidebarCollapsed ? 'lg:hidden' : ''}`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          {/* Grouped Sale Section (Sale Invoice, Touch Counter POS, Sale Invoices) */}
          {saleGroupItems.length > 0 && (
            <div className="pt-0.5">
              {sidebarCollapsed ? (
                <div className="hidden lg:flex flex-col space-y-0.5">
                  {saleGroupItems.map((sub) => {
                    const SubIcon = sub.icon;
                    const active = activeScreen === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        title={sub.label}
                        onClick={() => setActiveScreen(sub.id)}
                        style={
                          active
                            ? { backgroundColor: theme.primary, color: theme.primaryText }
                            : { color: theme.isLightSidebar ? '#334155' : theme.sidebarText }
                        }
                        className={`w-full flex items-center justify-center px-2 py-2 rounded-lg transition-colors ${
                          active
                            ? ''
                            : theme.isLightSidebar
                              ? 'hover:bg-slate-100'
                              : 'opacity-85 hover:opacity-100 hover:bg-white/10'
                        }`}
                      >
                        <SubIcon className="w-4 h-4 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              ) : null}

              <div className={sidebarCollapsed ? 'lg:hidden' : ''}>
                <button
                  type="button"
                  onClick={() => setSaleMenuOpen((v) => !v)}
                  style={
                    isSaleGroupActive
                      ? {
                          backgroundColor: theme.sidebarActiveBg,
                          color: theme.sidebarActiveText,
                        }
                      : { color: theme.isLightSidebar ? '#334155' : theme.sidebarText }
                  }
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    isSaleGroupActive
                      ? 'font-semibold'
                      : theme.isLightSidebar
                        ? 'hover:bg-slate-100'
                        : 'opacity-85 hover:opacity-100 hover:bg-white/10'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Receipt className="w-4 h-4 shrink-0 opacity-85" />
                    <span className="truncate">Sale</span>
                  </span>
                  {saleMenuOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 opacity-70 shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 opacity-70 shrink-0" />
                  )}
                </button>
                {saleMenuOpen && (
                  <div
                    style={{ borderColor: theme.sidebarSubBorder }}
                    className="mt-0.5 ml-4 pl-2.5 border-l space-y-0.5"
                  >
                    {saleGroupItems.map((sub) => {
                      const SubIcon = sub.icon;
                      const active = activeScreen === sub.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => {
                            setActiveScreen(sub.id);
                            setMobileNavOpen(false);
                          }}
                          style={
                            active
                              ? { backgroundColor: theme.primary, color: theme.primaryText }
                              : { color: theme.isLightSidebar ? '#475569' : theme.sidebarText }
                          }
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap ${
                            active
                              ? 'font-semibold'
                              : theme.isLightSidebar
                                ? 'hover:bg-slate-100'
                                : 'opacity-85 hover:opacity-100 hover:bg-white/10'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <SubIcon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{sub.label}</span>
                          </span>
                          {sub.badge && (
                            <span
                              className={`text-[10px] font-mono-num shrink-0 ${
                                theme.isLightSidebar ? 'text-amber-700 font-semibold' : 'text-amber-300'
                              }`}
                            >
                              {sub.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {mainAfterSale.map((item) => {
            const Icon = item.icon;
            const active = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                onClick={() => {
                  setActiveScreen(item.id);
                  setMobileNavOpen(false);
                }}
                style={
                  active
                    ? {
                        backgroundColor: theme.sidebarActiveBg,
                        color: theme.sidebarActiveText,
                      }
                    : { color: theme.isLightSidebar ? '#334155' : theme.sidebarText }
                }
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'lg:justify-center lg:px-2 justify-between px-3' : 'justify-between px-3'
                } gap-2 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'font-semibold'
                    : theme.isLightSidebar
                      ? 'hover:bg-slate-100'
                      : 'opacity-85 hover:opacity-100 hover:bg-white/10'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0 opacity-85" />
                  <span className={`truncate ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
                    {item.label}
                  </span>
                </span>
                {item.badge && (
                  <span
                    className={`text-[10px] font-mono-num shrink-0 ${
                      theme.isLightSidebar ? 'text-amber-700 font-semibold' : 'text-amber-300'
                    } ${sidebarCollapsed ? 'lg:hidden' : ''}`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Counter Summary & Company Switcher */}
        <div
          style={{ borderColor: theme.sidebarBorder }}
          className={`p-3 border-t space-y-2 text-xs ${
            sidebarCollapsed ? 'lg:hidden' : ''
          }`}
        >
          <div
            style={{ backgroundColor: theme.sidebarCardBg }}
            className="rounded-lg p-2.5 space-y-0.5"
          >
            <p style={{ color: theme.sidebarMuted }} className="text-[10px]">
              Today&apos;s Counter Sales
            </p>
            <p style={{ color: theme.sidebarText }} className="text-sm font-bold font-mono-num">
              {formatINR(todaySalesTotal)}
            </p>
          </div>
          {companies.length > 0 && (
            <div className="flex items-center gap-1.5">
              <Building2 style={{ color: theme.sidebarMuted }} className="w-3.5 h-3.5 shrink-0" />
              <select
                value={activeCompany.id}
                onChange={(e) => switchCompany(e.target.value)}
                aria-label="Switch Company or Financial Year"
                style={{
                  backgroundColor: theme.sidebarInputBg,
                  borderColor: theme.sidebarBorder,
                  color: theme.sidebarText,
                }}
                className="w-full h-7 text-[11px] border rounded px-2 py-0.5 leading-tight"
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id} className="text-slate-900 bg-white">
                    {c.name} ({c.financialYear})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-[100dvh] lg:h-screen overflow-hidden">
        {/* Vyapar-Style Mobile Top App Bar (<lg only) */}
        <MobileTopBar
          shop={shop}
          activeLabel={activeLabel}
          activeScreen={activeScreen}
          financialYear={activeCompany.financialYear}
          theme={theme}
          canCreateBills={activeStaff.permissions.createBills !== false}
          lowStockCount={lowStockCount}
          lowStockItems={items.filter((it) => it.stockQty <= it.lowStockThreshold)}
          searchOpen={mobileSearchOpen}
          searchQuery={topSearchQuery}
          searchResults={topSearchResults}
          onToggleSearch={() => setMobileSearchOpen((v) => !v)}
          onChangeSearch={(q) => setTopSearchQuery(q)}
          onSelectSearchResult={(screen) => {
            setActiveScreen(screen);
            setMobileSearchOpen(false);
          }}
          onOpenMenu={() => setMobileMenuOpen(true)}
          onOpenCreate={() => setMobileCreateOpen(true)}
          onOpenSettings={() => {
            if (activeStaff.permissions.manageSettings) {
              setSettingsRequestedTab('profile');
              setActiveScreen('settings');
            } else {
              setMobileMenuOpen(true);
            }
          }}
          onOpenItems={() => setActiveScreen('inventory')}
          onLock={lockApp}
        />

        {/* Top White Vyapar-Style Action Header (Desktop unchanged) */}
        <header className="hidden lg:flex h-14 bg-white border-b border-slate-200 px-4 sm:px-5 items-center justify-between gap-4 shrink-0 z-30">
          <div className="flex items-center gap-3 min-w-0 flex-1 max-w-xl">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 shrink-0"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              title={sidebarCollapsed ? 'Expand Sidebar' : 'Minimise Sidebar'}
              aria-label={sidebarCollapsed ? 'Expand Sidebar' : 'Minimise Sidebar'}
              className="hidden lg:inline-flex p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 shrink-0"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>

            <span className="text-sm font-bold text-[#0F172A] whitespace-nowrap shrink-0 hidden sm:inline">
              {activeLabel}
            </span>

            {/* Global Search Transactions / Items / Parties */}
            <div ref={topSearchContainerRef} className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={topSearchQuery}
                onFocus={() => setTopSearchOpen(true)}
                onChange={(e) => {
                  setTopSearchQuery(e.target.value);
                  setTopSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setTopSearchOpen(false);
                  if (e.key === 'Enter' && topSearchResults[0]) {
                    e.preventDefault();
                    setActiveScreen(topSearchResults[0].screen);
                    setTopSearchOpen(false);
                  }
                }}
                placeholder="Search Transactions, Parties, or Items..."
                aria-label="Search Transactions"
                className="w-full h-9 pl-8 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              {topSearchOpen && topSearchQuery.trim() && (
                <div className="absolute left-0 right-0 mt-1.5 z-50 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {topSearchResults.length === 0 ? (
                    <p className="px-3.5 py-3 text-xs text-slate-500">
                      No matching invoices, parties, or items
                    </p>
                  ) : (
                    topSearchResults.map((res) => (
                      <button
                        key={res.id}
                        type="button"
                        onClick={() => {
                          setActiveScreen(res.screen);
                          setTopSearchOpen(false);
                        }}
                        className="w-full px-3.5 py-2 text-left flex items-center justify-between gap-3 hover:bg-slate-50 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">{res.title}</p>
                          <p className="text-[11px] text-slate-500 truncate">{res.subtitle}</p>
                        </div>
                        <span className="font-mono-num font-bold text-slate-800 shrink-0">
                          {res.meta}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeStaff.permissions.createBills !== false && (
              <button
                type="button"
                onClick={() => setActiveScreen('pos')}
                style={{ backgroundColor: theme.primary, color: theme.primaryText }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold hover:opacity-90 rounded-full whitespace-nowrap shrink-0 transition-opacity"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Sale
              </button>
            )}

            {activeStaff.permissions.viewPurchaseCost && (
              <button
                type="button"
                onClick={() => setActiveScreen('purchase')}
                style={{ backgroundColor: theme.accent, color: theme.accentText }}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold hover:opacity-90 rounded-full whitespace-nowrap shrink-0 transition-opacity"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Purchase
              </button>
            )}

            {activeStaff.permissions.createBills !== false && (
              <button
                type="button"
                onClick={() => setActiveScreen('touch_pos')}
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg whitespace-nowrap shrink-0 transition-colors"
              >
                <LayoutGrid className="w-3.5 h-3.5 text-[#0F172A]" />
                Touch POS
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveScreen('assistant')}
              className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 border transition-colors ${
                activeScreen === 'assistant'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50'
              }`}
              title="Open Gemini AI Store Assistant"
            >
              <Sparkles
                className="w-3.5 h-3.5"
                style={{ color: activeScreen === 'assistant' ? '#FFFFFF' : theme.accent }}
              />
              <span>AI Assistant</span>
            </button>

            {lowStockCount > 0 && activeScreen !== 'inventory' && (
              <button
                type="button"
                onClick={() => setActiveScreen('inventory')}
                className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg whitespace-nowrap shrink-0"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span className="font-mono-num">{lowStockCount} Low</span>
              </button>
            )}

            {/* Install App (PWA) */}
            <PWAInstallButton variant="header" />

            {/* Quick Colour Theme Picker */}
            <div ref={themePickerRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setThemePickerOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
                title="Colour Theme Options"
                aria-label="Colour Theme Options"
              >
                <Palette className="w-3.5 h-3.5" style={{ color: theme.accent }} />
                <span className="hidden xl:inline">Theme</span>
                <span
                  className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                  style={{ backgroundColor: theme.primary }}
                />
              </button>

              {themePickerOpen && (
                <div className="absolute right-0 mt-1.5 w-72 z-50 bg-white border border-slate-200 rounded-xl shadow-xl p-2.5 space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-bold text-slate-900">Colour Theme</span>
                    {activeStaff.permissions.manageSettings && (
                      <button
                        type="button"
                        onClick={() => {
                          setThemePickerOpen(false);
                          setActiveScreen('settings');
                        }}
                        className="text-[11px] font-semibold hover:underline"
                        style={{ color: theme.accent }}
                      >
                        Settings
                      </button>
                    )}
                  </div>

                  <div className="space-y-1">
                    {themes.map((t) => {
                      const selected = themeId === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setThemeId(t.id)}
                          className={`w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 transition-colors ${
                            selected
                              ? 'bg-slate-100 border border-slate-300'
                              : 'hover:bg-slate-50 border border-transparent'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="inline-flex items-center -space-x-1 shrink-0">
                              <span
                                className="w-3.5 h-3.5 rounded-full border border-slate-300"
                                style={{ backgroundColor: t.sidebarBg }}
                              />
                              <span
                                className="w-3.5 h-3.5 rounded-full border border-white"
                                style={{ backgroundColor: t.primary }}
                              />
                              <span
                                className="w-3.5 h-3.5 rounded-full border border-white"
                                style={{ backgroundColor: t.accent }}
                              />
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 truncate">
                                {t.name}
                              </p>
                              <p className="text-[10px] text-slate-500 truncate">{t.subtitle}</p>
                            </div>
                          </div>
                          {selected && (
                            <Check className="w-3.5 h-3.5 shrink-0" style={{ color: t.accent }} />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2 px-1">
                    <label className="inline-flex items-center gap-2 text-[11px] font-medium text-slate-700 cursor-pointer">
                      <span>Custom Accent</span>
                      <input
                        type="color"
                        value={theme.accent}
                        onChange={(e) => setCustomAccent(e.target.value)}
                        aria-label="Custom accent colour"
                        className="w-6 h-5 p-0 border border-slate-300 rounded cursor-pointer bg-white"
                      />
                    </label>
                    {customAccent && (
                      <button
                        type="button"
                        onClick={() => setCustomAccent(null)}
                        className="text-[11px] font-semibold text-slate-500 hover:text-slate-900"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setStaffModalOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
              title={`Active Staff: ${activeStaff.name} (${getStaffRoleLabel(activeStaff.role)}) — Click to switch`}
            >
              <UserCheck className="w-3.5 h-3.5 text-[#0F172A]" />
              <span>{activeStaff.name.split(' ')[0]}</span>
              <span className="hidden 2xl:inline text-[10px] text-slate-400 font-medium">
                · {getStaffRoleLabel(activeStaff.role)}
              </span>
            </button>

            <span
              className={`hidden xl:inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-lg border whitespace-nowrap shrink-0 ${
                isOnline
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
              title={
                isOnline
                  ? liveSyncActive
                    ? joinedStore
                      ? `Live Cloud Sync active (${joinedStore.businessName})`
                      : 'Encrypted Live Cloud Sync active across connected devices'
                    : 'Online — sign in with Google in Settings for live multi-device sync'
                  : 'Offline mode — bills & stock saved locally'
              }
            >
              {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              {liveSyncActive && isOnline && <span className="hidden 2xl:inline">Live Sync</span>}
              {pendingSyncCount > 0 && (
                <span className="font-mono-num">{pendingSyncCount}</span>
              )}
            </span>

            <button
              type="button"
              onClick={lockApp}
              className="p-2 text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg shrink-0"
              title="Lock Counter"
              aria-label="Lock Counter"
            >
              <Lock className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Active Screen */}
        <main className="flex-1 overflow-y-auto px-3 pt-3 pb-28 lg:p-5">
          <div className="max-w-[1600px] w-full mx-auto space-y-4">
            {accessRevokedNotice && (
              <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                  <span className="font-medium">{accessRevokedNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={clearAccessRevokedNotice}
                  className="p-1 text-rose-700 hover:bg-rose-100 rounded"
                  aria-label="Dismiss notice"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
            {activeScreen === 'dashboard' && (
              <DashboardView
                permissions={activeStaff.permissions}
                onNavigate={(screen) => setActiveScreen(screen)}
                mobileMode={mobileHomeMode}
                onOpenCreateMenu={() => setMobileCreateOpen(true)}
                onScanPurchaseBill={
                  activeStaff.permissions.viewPurchaseCost
                    ? () => {
                        setPurchaseScanLaunch(true);
                        setActiveScreen('purchase');
                      }
                    : undefined
                }
              />
            )}
            {activeScreen === 'pos' && activeStaff.permissions.createBills !== false && (
              <QuickPosView
                onNavigate={(screen) => setActiveScreen(screen)}
                onClose={() => setActiveScreen('dashboard')}
              />
            )}
            {activeScreen === 'touch_pos' && activeStaff.permissions.createBills !== false && (
              <TouchPosView />
            )}
            {activeScreen === 'sales' && (
              <SalesHistoryView onRecallToPos={() => setActiveScreen('pos')} />
            )}
            {activeScreen === 'inventory' && (
              <InventoryBatchesView
                onNavigateToPurchase={
                  activeStaff.permissions.viewPurchaseCost
                    ? () => setActiveScreen('purchase')
                    : undefined
                }
              />
            )}
            {activeScreen === 'parties' && activeStaff.permissions.manageParties !== false && (
              <KhataPartiesView />
            )}
            {activeScreen === 'purchase' && activeStaff.permissions.viewPurchaseCost && (
              <PurchaseEntryView
                initialOpenScan={purchaseScanLaunch}
                onConsumedInitialScan={() => setPurchaseScanLaunch(false)}
                onClose={() => setActiveScreen('dashboard')}
              />
            )}
            {activeScreen === 'accounting' && activeStaff.permissions.manageAccounting && (
              <AccountingBankingView />
            )}
            {activeScreen === 'reports' && activeStaff.permissions.viewProfitReports && (
              <ProfitGstReportsView />
            )}
            {activeScreen === 'dukaan' && <OnlineStoreMarketingView />}
            {activeScreen === 'assistant' && <AiAssistantView />}
            {activeScreen === 'settings' && activeStaff.permissions.manageSettings && (
              <ShopSettingsView requestedTab={settingsRequestedTab} />
            )}
          </div>
        </main>
      </div>

      {/* Vyapar-Style Mobile Floating Action Button, Bottom Tabs & Sheets (<lg only) */}
      <MobileAddSaleFab
        visible={
          activeStaff.permissions.createBills !== false &&
          (activeScreen === 'inventory' ||
            activeScreen === 'parties' ||
            activeScreen === 'sales')
        }
        onAddSale={() => setActiveScreen('pos')}
      />

      <MobileBottomNav
        activeScreen={activeScreen}
        mobileHomeMode={mobileHomeMode}
        lowStockCount={lowStockCount}
        theme={theme}
        permissions={activeStaff.permissions}
        onSelectHome={() => {
          setMobileHomeMode('home');
          setActiveScreen('dashboard');
          setMobileMenuOpen(false);
          setMobileCreateOpen(false);
        }}
        onSelectDashboard={() => {
          setMobileHomeMode('dashboard');
          setActiveScreen('dashboard');
          setMobileMenuOpen(false);
          setMobileCreateOpen(false);
        }}
        onSelectItems={() => {
          setActiveScreen('inventory');
          setMobileMenuOpen(false);
          setMobileCreateOpen(false);
        }}
        onSelectParties={() => {
          setActiveScreen('parties');
          setMobileMenuOpen(false);
          setMobileCreateOpen(false);
        }}
        onOpenMenu={() => {
          setMobileCreateOpen(false);
          setMobileMenuOpen(true);
        }}
      />

      <MobileCreateSheet
        open={mobileCreateOpen}
        theme={theme}
        permissions={activeStaff.permissions}
        onClose={() => setMobileCreateOpen(false)}
        onNavigate={(screen) => setActiveScreen(screen)}
        onScanPurchaseBill={
          activeStaff.permissions.viewPurchaseCost
            ? () => {
                setPurchaseScanLaunch(true);
                setActiveScreen('purchase');
              }
            : undefined
        }
      />

      <MobileMenuSheet
        open={mobileMenuOpen}
        shop={shop}
        activeScreen={activeScreen}
        activeStaffName={activeStaff.name}
        activeStaffRole={getStaffRoleLabel(activeStaff.role)}
        permissions={activeStaff.permissions}
        todaySalesTotal={todaySalesTotal}
        lowStockCount={lowStockCount}
        pendingChequesCount={pendingChequesCount}
        pendingOnlineOrders={pendingOnlineOrders}
        isOnline={isOnline}
        liveSyncActive={liveSyncActive}
        companies={companies}
        activeCompanyId={activeCompany.id}
        theme={theme}
        themeId={themeId}
        themes={themes}
        onClose={() => setMobileMenuOpen(false)}
        onNavigate={(screen) => setActiveScreen(screen)}
        onOpenSettingsTab={(tab) => {
          setSettingsRequestedTab(tab);
          setActiveScreen('settings');
        }}
        onUploadLogo={handleQuickCompanyLogoUpload}
        onSwitchCompany={switchCompany}
        onOpenStaffSwitcher={() => setStaffModalOpen(true)}
        onSelectTheme={setThemeId}
        onLock={lockApp}
      />

      <OfflineIndicator />
    </div>
  );
}
