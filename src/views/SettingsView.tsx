import React from 'react';
import { Building2, Check, Cloud, Download, Edit3, Plus } from 'lucide-react';
import { Business, Expense, InventoryItem, Invoice, Language, Party, Payment } from '../types/accounting';

interface SettingsViewProps {
  lang: Language;
  onChangeLang: (lang: Language) => Promise<void>;
  businesses: Business[];
  activeBusiness: Business;
  onSelectBusiness: (id: string) => Promise<void>;
  onCreateBusiness: () => void;
  onEditBusiness: (b: Business) => void;
  parties: Party[];
  items: InventoryItem[];
  invoices: Invoice[];
  expenses: Expense[];
  payments: Payment[];
}

export function SettingsView({
  lang,
  onChangeLang,
  businesses,
  activeBusiness,
  onSelectBusiness,
  onCreateBusiness,
  onEditBusiness,
  parties,
  items,
  invoices,
  expenses,
  payments,
}: SettingsViewProps) {
  function handleCloudBackupDownload() {
    const payload = {
      exportedAt: new Date().toISOString(),
      business: activeBusiness,
      parties,
      items,
      invoices,
      expenses,
      payments,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeBusiness.name.replace(/\s+/g, '_')}_backup.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Business Profiles, Language & Cloud Backup</h2>
        <p className="text-xs text-slate-500">
          Manage multiple Indian GST businesses, switch English/Hindi, and download offline JSON backups
        </p>
      </div>

      {/* Multi-Business Manager */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-slate-700" />
            <h3 className="text-sm font-semibold text-slate-900">Your Businesses ({businesses.length})</h3>
          </div>
          <button
            type="button"
            onClick={onCreateBusiness}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Another Business
          </button>
        </div>

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
          {businesses.map((b) => {
            const isActive = b.id === activeBusiness.id;
            return (
              <div key={b.id} className="p-4 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">{b.name}</p>
                  <p className="text-xs text-slate-500 font-mono-num">
                    {b.gstin || 'Unregistered'} · {b.stateName} ({b.stateCode}) · Prefix {b.invoicePrefix}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onEditBusiness(b)}
                    className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                    title="Edit Business Details"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  {isActive ? (
                    <span className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 rounded-lg">
                      <Check className="w-3.5 h-3.5" />
                      Active
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSelectBusiness(b.id)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                    >
                      Switch
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Language & Cloud Backup */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Language / भाषा</h3>
          <p className="text-xs text-slate-500">
            Switch interface labels and AI assistant responses between English and Hindi.
          </p>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => onChangeLang('en')}
              className={`px-4 py-1.5 text-xs font-medium rounded-md ${
                lang === 'en' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => onChangeLang('hi')}
              className={`px-4 py-1.5 text-xs font-medium rounded-md ${
                lang === 'hi' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              हिन्दी (Hindi)
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-emerald-700" />
            <h3 className="text-sm font-semibold text-slate-900">Cloud Sync & Offline Backup</h3>
          </div>
          <p className="text-xs text-slate-500">
            All invoices, parties, stock, and expenses are encrypted and backed up in Cloud Firestore in real time.
          </p>
          <button
            type="button"
            onClick={handleCloudBackupDownload}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200"
          >
            <Download className="w-4 h-4" />
            Download Complete JSON Backup
          </button>
        </div>
      </div>
    </div>
  );
}
