import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  Building2,
  Check,
  ChevronRight,
  FileCheck2,
  FileMinus2,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Globe,
  Home,
  ImagePlus,
  Landmark,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  Menu,
  PackagePlus,
  Palette,
  Plus,
  Receipt,
  ScanLine,
  Search,
  Settings,
  ShoppingCart,
  Sparkles,
  Store,
  Truck,
  UserCheck,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { PosScreen } from '../App';
import type { ColorThemeId, ColorThemePalette } from '../utils/colorThemes';
import type { InventoryItem, ShopSettings, StaffPermissions } from '../types/pos';
import { getShopInitials } from '../utils/shareCardImage';
import { formatINR } from '../utils/posMath';
import { PWAInstallButton } from './PWAInstallButton';

type ShellTheme = ColorThemePalette & {
  primaryText: '#FFFFFF' | '#0F172A';
  accentText: '#FFFFFF' | '#0F172A';
};

export interface MobileSearchResult {
  id: string;
  title: string;
  subtitle: string;
  meta: string;
  screen: PosScreen;
}

interface MobileTopBarProps {
  shop: ShopSettings;
  activeLabel: string;
  activeScreen: PosScreen;
  financialYear: string;
  theme: ShellTheme;
  canCreateBills: boolean;
  lowStockCount?: number;
  lowStockItems?: InventoryItem[];
  searchOpen: boolean;
  searchQuery: string;
  searchResults: MobileSearchResult[];
  onToggleSearch: () => void;
  onChangeSearch: (q: string) => void;
  onSelectSearchResult: (screen: PosScreen) => void;
  onOpenMenu: () => void;
  onOpenCreate: () => void;
  onOpenSettings?: () => void;
  onOpenItems?: () => void;
  onLock: () => void;
}

export function MobileTopBar({
  shop,
  activeLabel,
  activeScreen,
  theme,
  lowStockCount = 0,
  lowStockItems = [],
  searchOpen,
  searchQuery,
  searchResults,
  onToggleSearch,
  onChangeSearch,
  onSelectSearchResult,
  onOpenMenu,
  onOpenSettings,
  onOpenItems,
  onLock,
}: MobileTopBarProps) {
  const [alertsOpen, setAlertsOpen] = useState(false);

  return (
    <div className="lg:hidden sticky top-0 z-30 shrink-0 bg-white border-b border-slate-100">
      <header className="h-[54px] px-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open business menu"
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left py-1 pr-1 rounded-xl active:bg-slate-50"
        >
          {shop.logoDataUrl ? (
            <img
              src={shop.logoDataUrl}
              alt={shop.name}
              className="w-8 h-8 rounded-full border border-slate-200 bg-white object-contain shrink-0"
            />
          ) : (
            <span
              style={{ backgroundColor: theme.primary, color: theme.primaryText }}
              className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0"
            >
              {activeScreen === 'dashboard' ? (
                <Store className="w-4 h-4" />
              ) : (
                getShopInitials(shop.name)
              )}
            </span>
          )}
          <span className="text-[15px] font-bold tracking-tight text-slate-900 truncate uppercase leading-tight">
            {activeScreen === 'dashboard' ? shop.name : activeLabel}
          </span>
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          {activeScreen !== 'dashboard' && (
            <button
              type="button"
              onClick={onToggleSearch}
              aria-label="Search transactions, parties, or items"
              className="w-9 h-9 rounded-full inline-flex items-center justify-center text-slate-600 active:bg-slate-100"
            >
              {searchOpen ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
            </button>
          )}

          {/* Low-Stock Alerts Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setAlertsOpen((v) => !v)}
              aria-label="Stock alerts"
              className="w-9 h-9 rounded-full inline-flex items-center justify-center text-slate-700 active:bg-slate-100 relative"
            >
              <Bell className="w-[19px] h-[19px]" />
              {lowStockCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-600 ring-2 ring-white" />
              )}
            </button>

            {alertsOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setAlertsOpen(false)}
                />
                <div className="fixed right-3 top-[58px] w-72 max-w-[calc(100vw-24px)] z-50 bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">
                      Alerts ({lowStockCount})
                    </span>
                    <button
                      type="button"
                      onClick={() => setAlertsOpen(false)}
                      aria-label="Close alerts"
                      className="p-1 text-slate-400"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {lowStockCount === 0 ? (
                    <div className="px-3.5 py-5 text-center text-xs text-slate-500">
                      All items are sufficiently stocked.
                    </div>
                  ) : (
                    <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                      {lowStockItems.slice(0, 6).map((it) => (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => {
                            setAlertsOpen(false);
                            onOpenItems?.();
                          }}
                          className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 active:bg-slate-50"
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                            <span className="text-xs font-semibold text-slate-800 truncate">
                              {it.name}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono-num font-bold text-rose-600 shrink-0">
                            {it.stockQty} {it.unit}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="px-3 py-2 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAlertsOpen(false);
                        onOpenItems?.();
                      }}
                      className="text-[11px] font-semibold text-[#0070E0]"
                    >
                      View Inventory
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAlertsOpen(false);
                        onLock();
                      }}
                      className="text-[11px] font-semibold text-slate-600 inline-flex items-center gap-1"
                    >
                      <Lock className="w-3 h-3" />
                      Lock
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => (onOpenSettings ? onOpenSettings() : onOpenMenu())}
            aria-label="Settings"
            className="w-9 h-9 rounded-full inline-flex items-center justify-center text-slate-700 active:bg-slate-100"
          >
            <Settings className="w-[19px] h-[19px]" />
          </button>
        </div>
      </header>

      {searchOpen && (
        <div className="px-3 pb-2.5 bg-white border-t border-slate-100">
          <div className="relative pt-2">
            <Search className="w-4 h-4 text-[#0070E0] absolute left-3 top-[calc(50%+4px)] -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => onChangeSearch(e.target.value)}
              placeholder="Search bills, parties, or items..."
              className="w-full h-10 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0070E0]"
            />
          </div>
          {searchQuery.trim() && (
            <div className="mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg max-h-64 overflow-y-auto divide-y divide-slate-100">
              {searchResults.length === 0 ? (
                <p className="px-3 py-3 text-xs text-slate-500">
                  No matching invoices, parties, or items
                </p>
              ) : (
                searchResults.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => onSelectSearchResult(res.screen)}
                    className="w-full px-3 py-2.5 text-left flex items-center justify-between gap-3 active:bg-slate-50 text-xs"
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
      )}
    </div>
  );
}

interface MobileBottomNavProps {
  activeScreen: PosScreen;
  mobileHomeMode: 'home' | 'dashboard';
  lowStockCount: number;
  theme: ShellTheme;
  permissions: StaffPermissions;
  onSelectHome: () => void;
  onSelectDashboard: () => void;
  onSelectItems: () => void;
  onSelectParties: () => void;
  onOpenMenu: () => void;
}

export function MobileBottomNav({
  activeScreen,
  mobileHomeMode,
  lowStockCount,
  onSelectHome,
  onSelectDashboard,
  onSelectItems,
  onOpenMenu,
}: MobileBottomNavProps) {
  const isHome =
    (activeScreen === 'dashboard' && mobileHomeMode === 'home') ||
    activeScreen === 'parties';
  const isDash = activeScreen === 'dashboard' && mobileHomeMode === 'dashboard';
  const isItems = activeScreen === 'inventory';

  const tabs: Array<{
    id: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    active: boolean;
    onClick: () => void;
    badge?: number;
  }> = [
    { id: 'home', label: 'HOME', icon: Home, active: isHome, onClick: onSelectHome },
    {
      id: 'dash',
      label: 'DASHBOARD',
      icon: LayoutDashboard,
      active: isDash,
      onClick: onSelectDashboard,
    },
    {
      id: 'items',
      label: 'ITEMS',
      icon: Boxes,
      active: isItems,
      onClick: onSelectItems,
      badge: lowStockCount > 0 ? lowStockCount : undefined,
    },
    {
      id: 'menu',
      label: 'MENU',
      icon: Menu,
      active: !isHome && !isDash && !isItems,
      onClick: onOpenMenu,
    },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 pb-[env(safe-area-inset-bottom)]"
    >
      <div className="h-[58px] grid grid-cols-4 items-center">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={tab.onClick}
              className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                tab.active
                  ? 'text-[#0070E0] font-bold'
                  : 'text-slate-500 font-semibold'
              }`}
            >
              <span className="relative inline-flex items-center justify-center">
                <Icon className="w-[21px] h-[21px]" />
                {tab.badge !== undefined && (
                  <span className="absolute -top-1 -right-2 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[#E11D48] text-white text-[9px] font-mono-num font-bold inline-flex items-center justify-center leading-none">
                    {tab.badge > 99 ? '99' : tab.badge}
                  </span>
                )}
              </span>
              <span className="text-[10px] leading-tight tracking-wide truncate max-w-full px-1">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

interface MobileAddSaleFabProps {
  visible: boolean;
  label?: string;
  onAddSale: () => void;
}

export function MobileAddSaleFab({
  visible,
  label = 'Add New Sale',
  onAddSale,
}: MobileAddSaleFabProps) {
  if (!visible) return null;
  return (
    <button
      type="button"
      onClick={onAddSale}
      className="lg:hidden fixed left-1/2 -translate-x-1/2 bottom-[calc(70px+env(safe-area-inset-bottom))] z-30 h-11 px-5 rounded-full bg-[#E11D48] text-white shadow-lg shadow-rose-900/25 inline-flex items-center gap-1.5 text-[13px] font-bold active:scale-[0.97] transition-transform whitespace-nowrap"
    >
      <Plus className="w-4 h-4 stroke-[2.75]" />
      <span>{label}</span>
    </button>
  );
}

interface MobileCreateSheetProps {
  open: boolean;
  theme: ShellTheme;
  permissions: StaffPermissions;
  onClose: () => void;
  onNavigate: (screen: PosScreen) => void;
  onScanPurchaseBill?: () => void;
  onSelectPaymentIn?: () => void;
  onSelectPaymentOut?: () => void;
}

export function MobileCreateSheet({
  open,
  permissions,
  onClose,
  onNavigate,
  onScanPurchaseBill,
  onSelectPaymentIn,
  onSelectPaymentOut,
}: MobileCreateSheetProps) {
  if (!open) return null;

  const go = (screen: PosScreen) => {
    onClose();
    onNavigate(screen);
  };

  type GridItem = {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    onClick: () => void;
  };

  const saleItems: GridItem[] = [
    ...(permissions.createBills !== false
      ? [
          { label: 'Sale invoices', icon: FilePlus2, onClick: () => go('pos') },
          {
            label: 'Payment-In',
            icon: ArrowDownLeft,
            onClick: () => {
              onClose();
              if (onSelectPaymentIn) onSelectPaymentIn();
              else onNavigate('parties');
            },
          },
          { label: 'Cr. Note/ Sale Return', icon: FileMinus2, onClick: () => go('sales') },
          { label: 'Sale Order', icon: FileText, onClick: () => go('pos') },
          { label: 'Estimate/ Quotation', icon: FileSpreadsheet, onClick: () => go('pos') },
          { label: 'Delivery Challan', icon: Truck, onClick: () => go('pos') },
          { label: 'Mobile POS', icon: LayoutGrid, onClick: () => go('touch_pos') },
        ]
      : [
          { label: 'Sale Invoices', icon: Receipt, onClick: () => go('sales') },
        ]),
  ];

  const purchaseItems: GridItem[] = permissions.viewPurchaseCost
    ? [
        { label: 'Purchase', icon: ShoppingCart, onClick: () => go('purchase') },
        {
          label: 'Payment-Out',
          icon: ArrowUpRight,
          onClick: () => {
            onClose();
            if (onSelectPaymentOut) onSelectPaymentOut();
            else onNavigate('purchase');
          },
        },
        { label: 'Dr. Note/ Purchase Return', icon: FileCheck2, onClick: () => go('purchase') },
        { label: 'Purchase Order', icon: PackagePlus, onClick: () => go('purchase') },
        ...(onScanPurchaseBill
          ? [
              {
                label: 'Scan Bill AI',
                icon: ScanLine,
                onClick: () => {
                  onClose();
                  onScanPurchaseBill();
                },
              },
            ]
          : []),
      ]
    : [];

  const otherItems: GridItem[] = [
    ...(permissions.manageAccounting
      ? [
          { label: 'Expenses', icon: Wallet, onClick: () => go('accounting') },
        ]
      : []),
    ...(permissions.manageParties !== false
      ? [
          { label: 'Party To Party Transfer', icon: ArrowLeftRight, onClick: () => go('parties') },
        ]
      : []),
  ];

  const sections: Array<{ title: string; items: GridItem[] }> = [
    { title: 'Sale Transactions', items: saleItems },
    { title: 'Purchase Transactions', items: purchaseItems },
    { title: 'Other Transactions', items: otherItems },
  ].filter((s) => s.items.length > 0);

  return (
    <div className="lg:hidden fixed inset-0 z-50 flex flex-col items-center justify-center px-3 pb-[env(safe-area-inset-bottom)]">
      <div
        className="absolute inset-0 bg-slate-900/55 backdrop-blur-[1px]"
        onClick={onClose}
      />

      <div className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl max-h-[78dvh] overflow-y-auto p-4 space-y-5">
        {sections.map((sec) => (
          <div key={sec.title} className="space-y-3">
            <h2 className="text-[13px] font-bold text-slate-900">{sec.title}</h2>
            <div className="grid grid-cols-4 gap-x-2 gap-y-4">
              {sec.items.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.onClick}
                    className="flex flex-col items-center justify-start gap-1.5 text-center active:scale-95 transition-transform"
                  >
                    <span className="w-12 h-12 rounded-xl bg-[#EEF6FD] text-[#0070E0] inline-flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </span>
                    <span className="text-[10.5px] font-medium text-slate-700 leading-tight line-clamp-2">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Centered dark circular X close button (Vyapar style) */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close transaction menu"
        className="relative mt-4 w-12 h-12 rounded-full bg-[#1E293B] text-white shadow-xl inline-flex items-center justify-center active:scale-95 transition-transform"
      >
        <X className="w-5 h-5" />
      </button>
    </div>
  );
}

interface MobileMenuSheetProps {
  open: boolean;
  shop: ShopSettings;
  activeScreen: PosScreen;
  activeStaffName: string;
  activeStaffRole: string;
  permissions: StaffPermissions;
  todaySalesTotal: number;
  lowStockCount: number;
  pendingChequesCount: number;
  pendingOnlineOrders: number;
  isOnline: boolean;
  liveSyncActive: boolean;
  companies: Array<{ id: string; name: string; financialYear: string }>;
  activeCompanyId: string;
  theme: ShellTheme;
  themeId: ColorThemeId;
  themes: ColorThemePalette[];
  onClose: () => void;
  onNavigate: (screen: PosScreen) => void;
  onOpenSettingsTab: (tab: 'profile' | 'print') => void;
  onUploadLogo: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSwitchCompany: (id: string) => void;
  onOpenStaffSwitcher: () => void;
  onSelectTheme: (id: ColorThemeId) => void;
  onLock: () => void;
}

export function MobileMenuSheet({
  open,
  shop,
  activeScreen,
  activeStaffName,
  activeStaffRole,
  permissions,
  todaySalesTotal,
  lowStockCount,
  pendingChequesCount,
  pendingOnlineOrders,
  isOnline,
  liveSyncActive,
  companies,
  activeCompanyId,
  theme,
  themeId,
  themes,
  onClose,
  onNavigate,
  onOpenSettingsTab,
  onUploadLogo,
  onSwitchCompany,
  onOpenStaffSwitcher,
  onSelectTheme,
  onLock,
}: MobileMenuSheetProps) {
  if (!open) return null;

  const go = (screen: PosScreen) => {
    onClose();
    onNavigate(screen);
  };

  const allModules: Array<{
    id: PosScreen;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
    allowed: boolean;
  }> = [
    {
      id: 'sales',
      label: 'Sale Invoices',
      subtitle: 'Bills, returns & credit notes',
      icon: Receipt,
      allowed:
        permissions.createBills !== false ||
        permissions.viewProfitReports ||
        permissions.manageAccounting,
    },
    {
      id: 'touch_pos',
      label: 'Touch Counter POS',
      subtitle: 'Fast grid billing',
      icon: LayoutGrid,
      allowed: permissions.createBills !== false,
    },
    {
      id: 'inventory',
      label: 'Items & Stock',
      subtitle: 'Catalog, bulk edit & alerts',
      icon: Boxes,
      badge: lowStockCount > 0 ? `${lowStockCount} low` : undefined,
      allowed: true,
    },
    {
      id: 'parties',
      label: 'Parties & Khata',
      subtitle: 'Customers, suppliers & dues',
      icon: BookOpen,
      allowed: permissions.manageParties !== false,
    },
    {
      id: 'purchase',
      label: 'Purchase & Expense',
      subtitle: 'Purchase bills & OCR scan',
      icon: PackagePlus,
      allowed: permissions.viewPurchaseCost,
    },
    {
      id: 'accounting',
      label: 'Cash & Bank',
      subtitle: 'Day book, cheques & expenses',
      icon: Landmark,
      badge: pendingChequesCount > 0 ? `${pendingChequesCount}` : undefined,
      allowed: permissions.manageAccounting,
    },
    {
      id: 'reports',
      label: 'Reports & GST',
      subtitle: 'GSTR, Profit & Loss, Stock',
      icon: BarChart3,
      allowed: permissions.viewProfitReports,
    },
    {
      id: 'dukaan',
      label: 'Online Store (Dukaan)',
      subtitle: 'Share catalog & orders',
      icon: Globe,
      badge: pendingOnlineOrders > 0 ? `${pendingOnlineOrders} new` : undefined,
      allowed: true,
    },
    {
      id: 'assistant',
      label: 'AI Assistant',
      subtitle: 'Ask about sales, GST & dues',
      icon: Sparkles,
      allowed: true,
    },
    {
      id: 'settings',
      label: 'Utilities & Settings',
      subtitle: 'Profile, logo, print & backup',
      icon: Settings,
      allowed: permissions.manageSettings,
    },
  ];
  const modules = allModules.filter((m) => m.allowed);

  return (
    <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end">
      <div
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-[1px]"
        onClick={onClose}
      />
      <div className="relative bg-[#EAF2F8] rounded-t-3xl max-h-[90dvh] flex flex-col shadow-2xl pb-[env(safe-area-inset-bottom)]">
        <div className="bg-white rounded-t-3xl pt-2.5 pb-3 px-4 border-b border-slate-200 shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mb-2.5" />
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {shop.logoDataUrl ? (
                <img
                  src={shop.logoDataUrl}
                  alt={shop.name}
                  className="w-11 h-11 rounded-full border border-slate-200 bg-white p-0.5 object-contain shrink-0"
                />
              ) : (
                <div
                  style={{ backgroundColor: theme.primary, color: theme.primaryText }}
                  className="w-11 h-11 rounded-full flex items-center justify-center font-bold text-sm shrink-0"
                >
                  {getShopInitials(shop.name)}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate uppercase">
                  {shop.name}
                </p>
                <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  {isOnline ? (
                    <Wifi className="w-3 h-3 text-emerald-600 shrink-0" />
                  ) : (
                    <WifiOff className="w-3 h-3 text-amber-600 shrink-0" />
                  )}
                  <span className="truncate">
                    {isOnline ? (liveSyncActive ? 'Live Sync' : 'Online') : 'Offline'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num font-semibold text-slate-700">
                    Today {formatINR(todaySalesTotal, 0)}
                  </span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              className="w-9 h-9 rounded-full inline-flex items-center justify-center text-slate-500 active:bg-slate-100 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {permissions.manageSettings && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <label className="h-9 px-3 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer active:bg-slate-200">
                <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                <span>{shop.logoDataUrl ? 'Change Logo' : 'Add Logo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    onUploadLogo(e);
                    onClose();
                  }}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettingsTab('profile');
                }}
                className="h-9 px-3 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 active:bg-slate-200"
              >
                <Settings className="w-3.5 h-3.5 shrink-0" />
                <span>Business Info</span>
              </button>
            </div>
          )}
        </div>

        <div className="p-3 space-y-3 overflow-y-auto">
          <PWAInstallButton variant="card" />

          {companies.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-3 flex items-center gap-2.5">
              <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
              <select
                value={activeCompanyId}
                onChange={(e) => onSwitchCompany(e.target.value)}
                aria-label="Switch Company"
                className="flex-1 text-xs font-semibold text-slate-800 bg-transparent focus:outline-none"
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.financialYear})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
            {modules.map((m) => {
              const Icon = m.icon;
              const active = activeScreen === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => go(m.id)}
                  className={`w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left min-h-[54px] ${
                    active ? 'bg-blue-50/60' : 'active:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-[#EEF6FD] text-[#0070E0]'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{m.label}</p>
                      <p className="text-[11px] text-slate-500 truncate">{m.subtitle}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {m.badge && (
                      <span className="text-[11px] font-mono-num font-semibold text-rose-600">
                        {m.badge}
                      </span>
                    )}
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </div>
                </button>
              );
            })}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-3 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 px-0.5">
              <Palette className="w-3.5 h-3.5 text-[#0070E0]" />
              <span>Colour Theme</span>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              {themes.map((t) => {
                const selected = t.id === themeId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTheme(t.id)}
                    className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 shrink-0 whitespace-nowrap ${
                      selected
                        ? 'border-slate-900 bg-slate-100 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: t.primary }}
                    />
                    <span>{t.name}</span>
                    {selected && <Check className="w-3.5 h-3.5" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pb-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenStaffSwitcher();
              }}
              className="h-11 px-3 rounded-2xl bg-white border border-slate-200 text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-2 active:bg-slate-50"
            >
              <UserCheck className="w-4 h-4 shrink-0 text-slate-600" />
              <span className="truncate">
                {activeStaffName.split(' ')[0]} · {activeStaffRole}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onLock();
              }}
              className="h-11 px-3 rounded-2xl bg-white border border-rose-200 text-xs font-bold text-rose-700 inline-flex items-center justify-center gap-2 active:bg-rose-50"
            >
              <Lock className="w-4 h-4 shrink-0" />
              <span>Lock Counter</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
