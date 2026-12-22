import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Cloud,
  FileSpreadsheet,
  Image as ImageIcon,
  Palette,
  Printer,
  RotateCcw,
  Save,
  Store,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { usePosStore } from '../contexts/PosStoreContext';
import { useColorTheme } from '../contexts/ThemeContext';
import { QrCodeCanvas } from '../components/QrCodeCanvas';
import { buildUpiUri } from '../utils/posMath';
import { INVOICE_THEMES } from '../utils/invoiceThemes';
import { resizeLogoFileToDataUrl } from '../utils/shareCardImage';
import { DocNumberConfig, InvoiceThemeId } from '../types/pos';
import {
  CompaniesFyPanel,
  ImportTallyPanel,
  StaffGpsPanel,
  SyncBackupsSecurityPanel,
} from '../components/ShopUtilitiesPanels';

export type SettingsTab = 'profile' | 'print' | 'companies' | 'staff' | 'sync' | 'utilities';

const INDIAN_STATES = [
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '07', name: 'Delhi' },
  { code: '24', name: 'Gujarat' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '36', name: 'Telangana' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '19', name: 'West Bengal' },
  { code: '08', name: 'Rajasthan' },
  { code: '23', name: 'Madhya Pradesh' },
];

const DEFAULT_PREFIXES: DocNumberConfig = {
  estimate: 'EST',
  proforma: 'PI',
  sale_order: 'SO',
  delivery_challan: 'DC',
  credit_note: 'CN',
  non_gst_bill: 'NG',
  purchase_order: 'PO',
  debit_note: 'DN',
};

export function ShopSettingsView({
  requestedTab,
}: {
  requestedTab?: SettingsTab;
}) {
  const {
    dbState,
    activeCompany,
    updateShopSettings,
    resetToSeedData,
  } = usePosStore();

  const {
    themeId,
    customAccent,
    theme,
    themes,
    setThemeId,
    setCustomAccent,
  } = useColorTheme();

  const [tab, setTab] = useState<SettingsTab>(requestedTab || 'profile');
  const [form, setForm] = useState(dbState.shop);
  const [printerGroup, setPrinterGroup] = useState<'thermal' | 'regular'>(() => {
    const fmt = dbState.shop.paperFormat;
    return fmt === 'A4' || fmt === 'A5' ? 'regular' : 'thermal';
  });
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const sigInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (requestedTab) setTab(requestedTab);
  }, [requestedTab]);

  useEffect(() => {
    setForm(dbState.shop);
    const fmt = dbState.shop.paperFormat;
    if (fmt === 'A4' || fmt === 'A5') setPrinterGroup('regular');
    else if (fmt === '58mm' || fmt === '80mm') setPrinterGroup('thermal');
  }, [dbState.shop]);

  function handleFeedback(msg: string, isError = false) {
    if (isError) {
      setErrorMsg(msg);
      setNotice('');
    } else {
      setNotice(msg);
      setErrorMsg('');
    }
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setNotice('');
    setErrorMsg('');
    updateShopSettings({
      ...form,
      gstin: form.gstin.trim().toUpperCase(),
      nextInvoiceNo: Math.max(1, Number(form.nextInvoiceNo) || 1),
    });
    setNotice('Shop profile, invoice theme, logo/signature, prefixes, and UPI QR settings saved.');
  }

  function handleThemeChange(themeId: InvoiceThemeId) {
    const meta = INVOICE_THEMES.find((t) => t.id === themeId);
    setForm((prev) => ({
      ...prev,
      invoiceTheme: themeId,
      paperFormat: meta?.format || prev.paperFormat || '58mm',
      thermalWidth:
        meta?.format === '58mm' || meta?.format === '80mm'
          ? meta.format
          : prev.thermalWidth,
    }));
  }

  async function handleImageUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'logoDataUrl' | 'signatureDataUrl',
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (field === 'logoDataUrl') {
      try {
        const resized = await resizeLogoFileToDataUrl(file);
        setForm((prev) => ({ ...prev, logoDataUrl: resized }));
        return;
      } catch {
        // Fall through to FileReader fallback
      }
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setForm((prev) => ({ ...prev, [field]: dataUrl }));
    };
    reader.readAsDataURL(file);
  }

  const docPrefixes: DocNumberConfig = { ...DEFAULT_PREFIXES, ...(form.docPrefixes || {}) };

  return (
    <div className="space-y-5 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Settings, Multi-Company, Staff Access, Sync & Utilities
          </h2>
          <p className="text-xs text-slate-500 font-mono-num">
            Active Book: {activeCompany.name} ({activeCompany.financialYear})
          </p>
        </div>
      </div>

      {/* Settings Sub-Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-1.5 flex items-center gap-1 overflow-x-auto">
        {(
          [
            { id: 'profile', label: 'Store & Colour Themes', icon: Store },
            { id: 'print', label: 'Print, Logo & Invoice Themes', icon: Printer },
            { id: 'companies', label: 'Companies & FY', icon: Building2 },
            { id: 'staff', label: 'Staff Roles, Access & Audit', icon: Users },
            { id: 'sync', label: 'Multi-Device Sync & Security', icon: Cloud },
            { id: 'utilities', label: 'Excel Import & Tally XML', icon: FileSpreadsheet },
          ] as Array<{
            id: SettingsTab;
            label: string;
            icon: React.ComponentType<{ className?: string }>;
          }>
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setNotice('');
                setErrorMsg('');
              }}
              style={
                active
                  ? { backgroundColor: theme.accent, color: theme.accentText }
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? ''
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs rounded-xl px-4 py-3 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-xl px-4 py-3">
          {errorMsg}
        </div>
      )}

      {tab === 'companies' && <CompaniesFyPanel onFeedback={handleFeedback} />}
      {tab === 'staff' && <StaffGpsPanel onFeedback={handleFeedback} />}
      {tab === 'sync' && <SyncBackupsSecurityPanel onFeedback={handleFeedback} />}
      {tab === 'utilities' && <ImportTallyPanel onFeedback={handleFeedback} />}

      {tab === 'print' && (
        <form onSubmit={handleSave} className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Print Layout, Header Logo & Brand Customization
                </h3>
                <p className="text-xs text-slate-500">
                  Choose Regular Printer (A4/A5) or Thermal Printer (58mm/80mm), enable Header Logo & Digital Signature, and pick your invoice theme.
                </p>
              </div>
              <button
                type="submit"
                style={{ backgroundColor: theme.accent, color: theme.accentText }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg hover:opacity-90"
              >
                <Save className="w-3.5 h-3.5" />
                Save Print Settings
              </button>
            </div>

            {/* Printer Type Switcher: Thermal vs Regular (A4/A5) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Select Printer Type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPrinterGroup('thermal');
                      const currentIsThermal = INVOICE_THEMES.some(
                        (t) =>
                          t.id === form.invoiceTheme &&
                          (t.format === '58mm' || t.format === '80mm'),
                      );
                      if (!currentIsThermal) handleThemeChange('thermal_classic');
                    }}
                    className={`p-3 text-left rounded-xl border transition-colors ${
                      printerGroup === 'thermal'
                        ? 'border-[#0B2545] bg-[#0B2545] text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <p className="text-xs font-bold">Thermal Printer</p>
                    <p
                      className={`text-[11px] mt-0.5 ${
                        printerGroup === 'thermal' ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      2-inch (58mm) & 3-inch (80mm) rolls
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPrinterGroup('regular');
                      const currentIsRegular = INVOICE_THEMES.some(
                        (t) =>
                          t.id === form.invoiceTheme &&
                          (t.format === 'A4' || t.format === 'A5'),
                      );
                      if (!currentIsRegular) handleThemeChange('a4_vyapar_blue');
                    }}
                    className={`p-3 text-left rounded-xl border transition-colors ${
                      printerGroup === 'regular'
                        ? 'border-[#0B2545] bg-[#0B2545] text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <p className="text-xs font-bold">Regular Printer</p>
                    <p
                      className={`text-[11px] mt-0.5 ${
                        printerGroup === 'regular' ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      A4 Full-Page & A5 Half-Page sheets
                    </p>
                  </button>
                </div>

                {printerGroup === 'thermal' && (
                  <div className="pt-2">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Thermal Roll Width
                    </label>
                    <div className="flex gap-2">
                      {(['58mm', '80mm'] as const).map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => setForm({ ...form, thermalWidth: w, paperFormat: w })}
                          className={`flex-1 h-8 rounded-lg text-xs font-mono-num font-semibold border ${
                            form.thermalWidth === w
                              ? 'bg-orange-600 text-white border-orange-600'
                              : 'bg-white text-slate-700 border-slate-300'
                          }`}
                        >
                          {w} ({w === '58mm' ? '2-inch' : '3-inch'})
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Header Settings Checkboxes & Text Size */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <p className="text-xs font-semibold text-slate-900">
                  Header & Branding Settings
                </p>
                <div className="space-y-2 text-xs">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={form.showLogoOnThermal !== false}
                      onChange={(e) =>
                        setForm({ ...form, showLogoOnThermal: e.target.checked })
                      }
                      className="w-4 h-4 rounded accent-[#0B2545]"
                    />
                    <span className="font-medium text-slate-800">
                      Show Company Logo in Thermal Header (58mm / 80mm)
                    </span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={form.showLogoOnRegular !== false}
                      onChange={(e) =>
                        setForm({ ...form, showLogoOnRegular: e.target.checked })
                      }
                      className="w-4 h-4 rounded accent-[#0B2545]"
                    />
                    <span className="font-medium text-slate-800">
                      Show Company Logo in Regular Invoice Header (A4 / A5)
                    </span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={form.showSignatureOnPrint !== false}
                      onChange={(e) =>
                        setForm({ ...form, showSignatureOnPrint: e.target.checked })
                      }
                      className="w-4 h-4 rounded accent-[#0B2545]"
                    />
                    <span className="font-medium text-slate-800">
                      Show Authorised Digital Signature on Invoices
                    </span>
                  </label>
                </div>

                <div className="pt-1">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Custom Receipt / Invoice Text Size
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'compact', label: 'Compact' },
                        { id: 'normal', label: 'Normal' },
                        { id: 'large', label: 'Large' },
                      ] as const
                    ).map((sz) => {
                      const active = (form.printTextSize || 'normal') === sz.id;
                      return (
                        <button
                          key={sz.id}
                          type="button"
                          onClick={() => setForm({ ...form, printTextSize: sz.id })}
                          className={`py-1.5 text-xs font-semibold rounded-lg border ${
                            active
                              ? 'bg-[#0B2545] text-white border-[#0B2545]'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {sz.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Company Logo & Digital Signature Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="border border-slate-200 rounded-xl p-4 space-y-2.5 bg-slate-50/70">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">
                    Company Logo (Gallery / Camera)
                  </span>
                  {form.logoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, logoDataUrl: undefined })}
                      className="inline-flex items-center gap-1 text-[11px] text-rose-700 hover:underline"
                    >
                      <Trash2 className="w-3 h-3" />
                      Remove
                    </button>
                  )}
                </div>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImageUpload(e, 'logoDataUrl')}
                  className="hidden"
                />
                {form.logoDataUrl ? (
                  <img
                    src={form.logoDataUrl}
                    alt="Company Logo"
                    className="h-14 object-contain border border-slate-200 rounded-lg bg-white px-2.5 py-1"
                  />
                ) : (
                  <p className="text-[11px] text-slate-500">
                    No custom logo uploaded yet. Upload your shop logo so it prints on bills, quotations & WhatsApp cards.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-orange-600" />
                  {form.logoDataUrl ? 'Change Logo' : 'Add Logo'}
                </button>
              </div>

              <div className="border border-slate-200 rounded-xl p-4 space-y-2.5 bg-slate-50/70">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">
                    Authorised Digital Signature
                  </span>
                  {form.signatureDataUrl && (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, signatureDataUrl: undefined })}
                      className="inline-flex items-center gap-1 text-[11px] text-rose-700 hover:underline"
                    >
                      <Trash2 className="w-3 h-3" />
                      Remove
                    </button>
                  )}
                </div>
                <input
                  ref={sigInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImageUpload(e, 'signatureDataUrl')}
                  className="hidden"
                />
                {form.signatureDataUrl ? (
                  <img
                    src={form.signatureDataUrl}
                    alt="Digital Signature"
                    className="h-14 object-contain border border-slate-200 rounded-lg bg-white px-2.5 py-1"
                  />
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Upload a transparent or white-background signature for invoices and estimates.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => sigInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {form.signatureDataUrl ? 'Change Signature' : 'Upload Signature'}
                </button>
              </div>
            </div>

            {/* 14 Invoice Themes Grid */}
            <div className="space-y-2.5 pt-2 border-t border-slate-200">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-900">
                  {printerGroup === 'thermal'
                    ? 'Thermal Receipt Themes (58mm / 80mm)'
                    : 'Regular Printer Themes (A4 / A5)'}
                </p>
                <span className="text-[11px] text-slate-500">
                  14 total themes across Thermal & Regular paper
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {INVOICE_THEMES.filter((t) =>
                  printerGroup === 'thermal'
                    ? t.format === '58mm' || t.format === '80mm'
                    : t.format === 'A4' || t.format === 'A5',
                ).map((t) => {
                  const selected = (form.invoiceTheme || 'thermal_classic') === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleThemeChange(t.id)}
                      className={`text-left p-3 rounded-xl border transition-colors ${
                        selected
                          ? 'border-[#0B2545] bg-slate-50 ring-1 ring-[#0B2545]'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">{t.name}</span>
                        <span className="px-1.5 py-0.5 text-[10px] font-mono-num font-semibold rounded bg-slate-100 text-slate-700">
                          {t.format}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">{t.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </form>
      )}

      {tab === 'profile' && (
        <>
          {/* App Colour Theme Options Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span
                  style={{ backgroundColor: theme.accentSoft, color: theme.accent }}
                  className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                >
                  <Palette className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    App Colour Theme Options
                  </h3>
                  <p className="text-xs text-slate-500">
                    Choose a colour palette for the sidebar, workspace canvas, charts, and billing buttons.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 text-xs">
                <label className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-medium text-slate-700 cursor-pointer">
                  <span>Custom Accent:</span>
                  <input
                    type="color"
                    value={theme.accent}
                    onChange={(e) => setCustomAccent(e.target.value)}
                    aria-label="Custom app accent colour"
                    className="w-6 h-5 p-0 border border-slate-300 rounded cursor-pointer bg-white"
                  />
                  <span className="font-mono-num text-[11px] text-slate-600">
                    {theme.accent}
                  </span>
                </label>
                {customAccent && (
                  <button
                    type="button"
                    onClick={() => setCustomAccent(null)}
                    className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    Reset Accent
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {themes.map((t) => {
                const selected = themeId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setThemeId(t.id)}
                    style={
                      selected
                        ? { borderColor: theme.accent, backgroundColor: theme.accentSoft }
                        : undefined
                    }
                    className={`text-left rounded-xl border p-3 transition-colors space-y-2.5 ${
                      selected
                        ? 'ring-1'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                    }`}
                  >
                    {/* Mini Interface Swatch Preview */}
                    <div
                      style={{ backgroundColor: t.canvasBg }}
                      className="h-14 rounded-lg border border-slate-200 overflow-hidden flex"
                    >
                      <div
                        style={{ backgroundColor: t.sidebarBg }}
                        className="w-8 h-full p-1.5 flex flex-col justify-between shrink-0"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-sm block"
                          style={{ backgroundColor: t.primary }}
                        />
                        <div className="space-y-1">
                          <span
                            className="block h-1 rounded-full opacity-70"
                            style={{ backgroundColor: t.sidebarMuted }}
                          />
                          <span
                            className="block h-1 rounded-full opacity-50"
                            style={{ backgroundColor: t.sidebarMuted }}
                          />
                        </div>
                      </div>
                      <div className="flex-1 flex flex-col">
                        <div className="h-5 bg-white border-b border-slate-200 px-1.5 flex items-center justify-end gap-1">
                          <span
                            className="w-5 h-2 rounded-full"
                            style={{ backgroundColor: t.primary }}
                          />
                          <span
                            className="w-5 h-2 rounded-full"
                            style={{ backgroundColor: t.accent }}
                          />
                        </div>
                        <div className="flex-1 p-1.5 flex items-center gap-1.5">
                          <span className="flex-1 h-full rounded bg-white border border-slate-200" />
                          <span className="w-6 h-full rounded bg-white border border-slate-200" />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{t.name}</p>
                        <p className="text-[11px] text-slate-500 truncate">{t.subtitle}</p>
                      </div>
                      {selected && (
                        <span
                          style={{ backgroundColor: theme.accent, color: theme.accentText }}
                          className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Store Details & Invoice Customization Form */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Store Profile & Counter Setup
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="block font-medium text-slate-600 mb-1">
                  Store / Business Name
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                  required
                />
              </div>

              <div>
                <label className="block font-medium text-slate-600 mb-1">Receipt Tagline</label>
                <input
                  type="text"
                  value={form.tagline}
                  onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                  className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-600 mb-1">Store Address</label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-600 mb-1">Phone Number</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full h-9 px-3 font-mono-num border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-600 mb-1">GSTIN (15-char)</label>
                <input
                  type="text"
                  maxLength={15}
                  value={form.gstin}
                  onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                  className="w-full h-9 px-3 font-mono-num border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-600 mb-1">State</label>
                <select
                  value={form.stateCode}
                  onChange={(e) => {
                    const found = INDIAN_STATES.find((s) => s.code === e.target.value);
                    setForm({
                      ...form,
                      stateCode: e.target.value,
                      stateName: found?.name || form.stateName,
                    });
                  }}
                  className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg"
                >
                  {INDIAN_STATES.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.code} — {st.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-600 mb-1">UPI ID (Dynamic QR)</label>
                <input
                  type="text"
                  value={form.upiId}
                  onChange={(e) => setForm({ ...form, upiId: e.target.value })}
                  placeholder="yourstore@okicici"
                  className="w-full h-9 px-3 font-mono-num border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-600 mb-1">Default Counter ID</label>
                <select
                  value={form.counterId || 'Counter-1'}
                  onChange={(e) => setForm({ ...form, counterId: e.target.value })}
                  className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg font-mono-num"
                >
                  {['Counter-1', 'Counter-2', 'Counter-3', 'Counter-4'].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-600 mb-1">
                  Default POS Godown
                </label>
                <select
                  value={form.defaultGodownId || dbState.godowns?.[0]?.id || 'gdn_main'}
                  onChange={(e) => setForm({ ...form, defaultGodownId: e.target.value })}
                  className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg"
                >
                  {(dbState.godowns || []).map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-600 mb-1">
                  Thermal Printer Width
                </label>
                <div className="flex gap-2">
                  {(['58mm', '80mm'] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setForm({ ...form, thermalWidth: w })}
                      className={`flex-1 h-9 rounded-lg font-mono-num font-semibold border ${
                        form.thermalWidth === w
                          ? 'bg-[#0B2545] text-white border-[#0B2545]'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {w} ({w === '58mm' ? '2-inch' : '3-inch'})
                    </button>
                  ))}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-600 mb-1">
                  Default Billing Mode (Quick POS &amp; Touch POS)
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, defaultBillingMode: 'non_gst' })}
                    className={`flex-1 h-9 rounded-lg font-semibold border ${
                      (form.defaultBillingMode ?? 'non_gst') === 'non_gst'
                        ? 'bg-[#0B2545] text-white border-[#0B2545]'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Without GST (Non-GST Bill)
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, defaultBillingMode: 'gst' })}
                    className={`flex-1 h-9 rounded-lg font-semibold border ${
                      form.defaultBillingMode === 'gst'
                        ? 'bg-[#0B2545] text-white border-[#0B2545]'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    With GST (Tax Invoice)
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* 14 Themes, Logo, Signature & Terms */}
          <div className="pt-4 border-t border-slate-200 space-y-3.5 text-xs">
            <h3 className="text-sm font-semibold text-slate-900">
              Invoice Customization (14 Thermal & A4/A5 Themes, Logo & Signature)
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-600 mb-1">
                  Default Invoice Print Theme (6 Thermal + 8 A4/A5)
                </label>
                <select
                  value={form.invoiceTheme || 'thermal_classic'}
                  onChange={(e) => handleThemeChange(e.target.value as InvoiceThemeId)}
                  className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg font-medium"
                >
                  <optgroup label="Thermal Themes (2-inch 58mm / 3-inch 80mm)">
                    {INVOICE_THEMES.filter((t) => t.format === '58mm' || t.format === '80mm').map(
                      (t) => (
                        <option key={t.id} value={t.id}>
                          [{t.format}] {t.name} — {t.description}
                        </option>
                      ),
                    )}
                  </optgroup>
                  <optgroup label="A4 & A5 Full-Page / Half-Page Invoice Themes">
                    {INVOICE_THEMES.filter((t) => t.format === 'A4' || t.format === 'A5').map(
                      (t) => (
                        <option key={t.id} value={t.id}>
                          [{t.format}] {t.name} — {t.description}
                        </option>
                      ),
                    )}
                  </optgroup>
                </select>
              </div>

              {/* Business Logo Upload */}
              <div className="border border-slate-200 rounded-lg p-3 space-y-2 bg-slate-50/70">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">Business Logo</span>
                  {form.logoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, logoDataUrl: undefined })}
                      className="inline-flex items-center gap-1 text-[11px] text-rose-700 hover:underline"
                    >
                      <Trash2 className="w-3 h-3" />
                      Remove
                    </button>
                  )}
                </div>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImageUpload(e, 'logoDataUrl')}
                  className="hidden"
                />
                {form.logoDataUrl ? (
                  <img
                    src={form.logoDataUrl}
                    alt="Business Logo"
                    className="h-12 object-contain border border-slate-200 rounded bg-white px-2 py-1"
                  />
                ) : null}
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  {form.logoDataUrl ? 'Change Logo' : 'Upload Logo'}
                </button>
              </div>

              {/* Digital Signature Upload */}
              <div className="border border-slate-200 rounded-lg p-3 space-y-2 bg-slate-50/70">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">Authorised Digital Signature</span>
                  {form.signatureDataUrl && (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, signatureDataUrl: undefined })}
                      className="inline-flex items-center gap-1 text-[11px] text-rose-700 hover:underline"
                    >
                      <Trash2 className="w-3 h-3" />
                      Remove
                    </button>
                  )}
                </div>
                <input
                  ref={sigInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImageUpload(e, 'signatureDataUrl')}
                  className="hidden"
                />
                {form.signatureDataUrl ? (
                  <img
                    src={form.signatureDataUrl}
                    alt="Digital Signature"
                    className="h-12 object-contain border border-slate-200 rounded bg-white px-2 py-1"
                  />
                ) : null}
                <button
                  type="button"
                  onClick={() => sigInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {form.signatureDataUrl ? 'Change Signature' : 'Upload Signature'}
                </button>
              </div>

              <div>
                <label className="block font-medium text-slate-600 mb-1">
                  Custom Invoice Field 1 Label
                </label>
                <input
                  type="text"
                  value={form.customField1Label || ''}
                  onChange={(e) => setForm({ ...form, customField1Label: e.target.value })}
                  placeholder="e.g. Salesman Name"
                  className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-600 mb-1">
                  Custom Invoice Field 2 Label
                </label>
                <input
                  type="text"
                  value={form.customField2Label || ''}
                  onChange={(e) => setForm({ ...form, customField2Label: e.target.value })}
                  placeholder="e.g. PO Reference / Delivery Slot"
                  className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-600 mb-1">
                  Invoice Terms & Conditions
                </label>
                <textarea
                  rows={2}
                  value={form.termsAndConditions || ''}
                  onChange={(e) => setForm({ ...form, termsAndConditions: e.target.value })}
                  placeholder="Goods once sold will not be taken back..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-600 mb-1">
                  Receipt Footer Message
                </label>
                <input
                  type="text"
                  value={form.receiptFooter}
                  onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
                  className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Customer Loyalty Program */}
          <div className="pt-4 border-t border-slate-200 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Customer Loyalty Points Program
              </h3>
              <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.loyaltyEnabled !== false}
                  onChange={(e) => setForm({ ...form, loyaltyEnabled: e.target.checked })}
                  className="w-4 h-4 accent-orange-600"
                />
                Enable Loyalty Points
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block font-medium text-slate-600 mb-1">
                  Points Earned per ₹100 Spent
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={form.loyaltyEarnPer100 ?? 2}
                  onChange={(e) =>
                    setForm({ ...form, loyaltyEarnPer100: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full h-9 px-3 font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">
                  Redemption Value per Point (₹)
                </label>
                <input
                  type="number"
                  min="0.1"
                  step="any"
                  value={form.loyaltyPointValue ?? 1}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      loyaltyPointValue: Math.max(0.1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full h-9 px-3 font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Document Numbering Prefixes */}
          <div className="pt-4 border-t border-slate-200 space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-slate-900">
              Automatic Bill & Document Numbering
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label className="block font-medium text-slate-600 mb-1">Tax Inv Prefix</label>
                <input
                  type="text"
                  value={form.invoicePrefix}
                  onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })}
                  className="w-full h-9 px-2.5 font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Next Bill #</label>
                <input
                  type="number"
                  min="1"
                  value={form.nextInvoiceNo}
                  onChange={(e) => setForm({ ...form, nextInvoiceNo: Number(e.target.value) })}
                  className="w-full h-9 px-2.5 font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
              {(
                [
                  ['non_gst_bill', 'Non-GST'],
                  ['estimate', 'Estimate'],
                  ['proforma', 'Proforma'],
                  ['sale_order', 'Sale Order'],
                  ['delivery_challan', 'Challan'],
                  ['credit_note', 'Credit Note'],
                  ['purchase_order', 'PO Prefix'],
                  ['debit_note', 'Debit Note'],
                ] as Array<[keyof DocNumberConfig, string]>
              ).map(([key, label]) => (
                <div key={key}>
                  <label className="block font-medium text-slate-600 mb-1">{label}</label>
                  <input
                    type="text"
                    value={docPrefixes[key]}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        docPrefixes: { ...docPrefixes, [key]: e.target.value.toUpperCase() },
                      })
                    }
                    className="w-full h-9 px-2.5 font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              style={{ backgroundColor: theme.primary, color: theme.primaryText }}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold hover:opacity-90 rounded-lg"
            >
              <Save className="w-4 h-4" />
              Save Store & Invoice Settings
            </button>
          </div>
        </div>

        {/* Right: Dynamic UPI QR & Branding Preview */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col items-center justify-center text-center space-y-3">
            <p className="text-xs font-semibold text-slate-900">Live Counter UPI QR Preview</p>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
              <QrCodeCanvas value={buildUpiUri(form, 100, 'TEST')} size={160} />
            </div>
            <p className="text-xs font-mono-num font-semibold text-[#0B2545]">
              {form.upiId || 'store@upi'}
            </p>
            <p className="text-[11px] text-slate-500">
              Scannable with GPay, PhonePe, Paytm, and BHIM for exact bill settlement amounts.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
            <p className="font-semibold text-slate-900">Selected Theme Summary</p>
            {(() => {
              const t =
                INVOICE_THEMES.find((x) => x.id === (form.invoiceTheme || 'thermal_classic')) ||
                INVOICE_THEMES[0];
              return (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                  <p className="font-bold text-[#0B2545]">{t.name}</p>
                  <p className="font-mono-num text-[11px] text-slate-500">
                    Paper Size: {t.format} · Counter: {form.counterId || 'Counter-1'}
                  </p>
                  <p className="text-slate-600">{t.description}</p>
                </div>
              );
            })()}
          </div>
        </div>
      </form>

          {/* Sample Data Reset */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Reset Active Book to Demo Seed Data</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Restores the 15 sample FMCG/Kirana items, 4 customers, 3 suppliers, and sample transactions for this company book.
              </p>
            </div>
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg shrink-0"
              >
                <RotateCcw className="w-4 h-4" />
                Reset Sample Data
              </button>
            ) : (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    resetToSeedData();
                    setConfirmReset(false);
                    setNotice(
                      'Reset store to default 15 sample items, 4 customers, 3 suppliers & sample docs.',
                    );
                  }}
                  className="px-3 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
