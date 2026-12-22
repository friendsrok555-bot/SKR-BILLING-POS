import React, { useMemo, useState } from 'react';
import { Edit3, IndianRupee, Loader2, Plus, Search, Trash2, X } from 'lucide-react';
import { Business, Party, PartyType } from '../types/accounting';
import { formatINR, getStateName, INDIAN_STATES, validateGstin } from '../utils/indianGst';

interface PartiesViewProps {
  business: Business;
  parties: Party[];
  onSaveParty: (
    input: Omit<Party, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'>,
    existingId?: string,
  ) => Promise<string>;
  onDeleteParty: (id: string) => Promise<void>;
  onRecordPayment: (party: Party) => void;
}

export function PartiesView({
  business,
  parties,
  onSaveParty,
  onDeleteParty,
  onRecordPayment,
}: PartiesViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | PartyType>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Party | null>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState<PartyType>('customer');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gstin, setGstin] = useState('');
  const [stateCode, setStateCode] = useState(business.stateCode);
  const [address, setAddress] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return parties.filter((p) => {
      if (typeFilter !== 'all' && p.type !== typeFilter) return false;
      if (q) {
        return (
          p.name.toLowerCase().includes(q) ||
          (p.phone || '').includes(q) ||
          (p.gstin || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [parties, search, typeFilter]);

  const totals = useMemo(() => {
    const receivable = parties.filter((p) => p.currentBalance > 0).reduce((a, b) => a + b.currentBalance, 0);
    const payable = parties.filter((p) => p.currentBalance < 0).reduce((a, b) => a + Math.abs(b.currentBalance), 0);
    return { receivable, payable };
  }, [parties]);

  function openNew() {
    setEditing(null);
    setName('');
    setType('customer');
    setPhone('');
    setEmail('');
    setGstin('');
    setStateCode(business.stateCode);
    setAddress('');
    setOpeningBalance('0');
    setError('');
    setModalOpen(true);
  }

  function openEdit(p: Party) {
    setEditing(p);
    setName(p.name);
    setType(p.type);
    setPhone(p.phone || '');
    setEmail(p.email || '');
    setGstin(p.gstin || '');
    setStateCode(p.stateCode);
    setAddress(p.address || '');
    setOpeningBalance(String(p.openingBalance));
    setError('');
    setModalOpen(true);
  }

  function handleGstinChange(val: string) {
    const upper = val.toUpperCase().slice(0, 15);
    setGstin(upper);
    const check = validateGstin(upper);
    if (check.valid && check.stateCode && INDIAN_STATES.some((s) => s.code === check.stateCode)) {
      setStateCode(check.stateCode);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Party name is required.');
      return;
    }
    const gstCheck = validateGstin(gstin);
    if (!gstCheck.valid) {
      setError('Invalid 15-character GSTIN.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const openBal = Number(openingBalance) || 0;
      const currentBal = editing
        ? editing.currentBalance + (openBal - editing.openingBalance)
        : openBal;

      await onSaveParty(
        {
          name: name.trim(),
          type,
          phone: phone.trim() || undefined,
          email: email.trim() || undefined,
          gstin: gstin.trim() || undefined,
          stateCode,
          stateName: getStateName(stateCode),
          address: address.trim() || undefined,
          openingBalance: openBal,
          currentBalance: currentBal,
        },
        editing?.id,
      );
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save party');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Customers & Suppliers (Parties)</h2>
          <p className="text-xs text-slate-500 font-mono-num">
            To Collect: {formatINR(totals.receivable)} · To Pay: {formatINR(totals.payable)}
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add Party
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer, supplier, phone, or GSTIN..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
          {(['all', 'customer', 'supplier'] as const).map((tVal) => (
            <button
              key={tVal}
              type="button"
              onClick={() => setTypeFilter(tVal)}
              className={`px-3 py-1 text-xs font-medium rounded-md capitalize ${
                typeFilter === tVal ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {tVal === 'all' ? 'All' : tVal === 'customer' ? 'Customers' : 'Suppliers'}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-600">No parties added yet.</p>
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
            >
              <Plus className="w-4 h-4" />
              Add First Customer / Supplier
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[700px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Party Name</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">GSTIN / State</th>
                  <th className="py-2.5 px-3">Phone</th>
                  <th className="py-2.5 px-3 text-right">Ledger Balance</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{p.name}</p>
                      {p.address && <p className="text-xs text-slate-500 truncate max-w-xs">{p.address}</p>}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 capitalize">{p.type}</td>
                    <td className="py-3 px-3 text-xs text-slate-600 font-mono-num">
                      {p.gstin ? `${p.gstin} · ` : ''}
                      {p.stateName || getStateName(p.stateCode)} ({p.stateCode})
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 font-mono-num">{p.phone || '-'}</td>
                    <td className="py-3 px-3 text-right font-mono-num font-semibold">
                      {p.currentBalance > 0 ? (
                        <span className="text-emerald-700">+{formatINR(p.currentBalance)} Recv</span>
                      ) : p.currentBalance < 0 ? (
                        <span className="text-rose-700">{formatINR(Math.abs(p.currentBalance))} Pay</span>
                      ) : (
                        <span className="text-slate-500">Settled</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onRecordPayment(p)}
                          title="Record Payment In/Out"
                          className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg"
                        >
                          <IndianRupee className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteParty(p.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                {editing ? 'Edit Party' : 'Add Customer / Supplier'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Party Name *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Party Type</label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as PartyType)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="customer">Customer</option>
                    <option value="supplier">Supplier</option>
                    <option value="both">Both</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Phone (WhatsApp)</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="9820011223"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">GSTIN (Optional)</label>
                  <input
                    type="text"
                    value={gstin}
                    onChange={(e) => handleGstinChange(e.target.value)}
                    placeholder="27AAACA8821D1Z2"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">State *</label>
                  <select
                    value={stateCode}
                    onChange={(e) => setStateCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {INDIAN_STATES.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} - {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Opening Balance (₹, +Recv / -Pay)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={openingBalance}
                    onChange={(e) => setOpeningBalance(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Billing Address</label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              {error && <p className="text-xs text-rose-700">{error}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  Save Party
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
