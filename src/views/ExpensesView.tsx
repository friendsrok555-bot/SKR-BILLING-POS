import React, { useMemo, useState } from 'react';
import { Edit3, Loader2, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import { Expense } from '../types/accounting';
import { EXPENSE_CATEGORIES, formatDateIN, formatINR, todayISO } from '../utils/indianGst';

interface ExpensesViewProps {
  expenses: Expense[];
  onSaveExpense: (
    input: Omit<Expense, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'>,
    existingId?: string,
  ) => Promise<string>;
  onDeleteExpense: (id: string) => Promise<void>;
}

export function ExpensesView({ expenses, onSaveExpense, onDeleteExpense }: ExpensesViewProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>('Office Supplies');
  const [amount, setAmount] = useState('');
  const [gstAmount, setGstAmount] = useState('0');
  const [itcEligible, setItcEligible] = useState(true);
  const [expenseDate, setExpenseDate] = useState(todayISO());
  const [paymentMode, setPaymentMode] = useState<'cash' | 'upi' | 'bank' | 'card'>('upi');
  const [vendorName, setVendorName] = useState('');
  const [notes, setNotes] = useState('');
  const [aiCategorized, setAiCategorized] = useState(false);
  const [aiReason, setAiReason] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses
      .filter((e) => {
        if (!q) return true;
        return (
          e.title.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q) ||
          (e.vendorName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
  }, [expenses, search]);

  const totals = useMemo(() => {
    const total = expenses.reduce((acc, e) => acc + e.amount, 0);
    const itc = expenses.filter((e) => e.itcEligible).reduce((acc, e) => acc + e.gstAmount, 0);
    return { total, itc };
  }, [expenses]);

  function openNew() {
    setEditing(null);
    setTitle('');
    setCategory('Office Supplies');
    setAmount('');
    setGstAmount('0');
    setItcEligible(true);
    setExpenseDate(todayISO());
    setPaymentMode('upi');
    setVendorName('');
    setNotes('');
    setAiCategorized(false);
    setAiReason('');
    setError('');
    setModalOpen(true);
  }

  function openEdit(exp: Expense) {
    setEditing(exp);
    setTitle(exp.title);
    setCategory(exp.category);
    setAmount(String(exp.amount));
    setGstAmount(String(exp.gstAmount));
    setItcEligible(exp.itcEligible);
    setExpenseDate(exp.expenseDate);
    setPaymentMode(exp.paymentMode);
    setVendorName(exp.vendorName || '');
    setNotes(exp.notes || '');
    setAiCategorized(exp.aiCategorized);
    setAiReason('');
    setError('');
    setModalOpen(true);
  }

  async function runAiCategorize() {
    if (!title.trim()) {
      setError('Enter an expense description/title first so AI can categorize it.');
      return;
    }
    setAiLoading(true);
    setError('');
    try {
      const res = await fetch('/api/ai/categorize-expense', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          vendorName: vendorName.trim(),
          amount: Number(amount) || 0,
          notes: notes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI categorization failed');
      if (data.category) setCategory(data.category);
      if (typeof data.suggestedGstAmount === 'number') setGstAmount(String(data.suggestedGstAmount));
      if (typeof data.itcEligible === 'boolean') setItcEligible(data.itcEligible);
      if (data.reasoning) setAiReason(data.reasoning);
      setAiCategorized(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI categorization failed');
    } finally {
      setAiLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError('Expense title is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSaveExpense(
        {
          title: title.trim(),
          category,
          amount: Number(amount) || 0,
          gstAmount: Number(gstAmount) || 0,
          itcEligible,
          expenseDate,
          paymentMode,
          vendorName: vendorName.trim() || undefined,
          notes: notes.trim() || undefined,
          aiCategorized,
        },
        editing?.id,
      );
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save expense');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Expenses & GST Input Credit</h2>
          <p className="text-xs text-slate-500 font-mono-num">
            Total Outflow: {formatINR(totals.total)} · Eligible GST ITC: {formatINR(totals.itc)}
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add Expense
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-3">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search expense title, category, or vendor..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-600">No expenses logged yet.</p>
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
            >
              <Plus className="w-4 h-4" />
              Log First Expense
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[700px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Expense</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Mode</th>
                  <th className="py-2.5 px-3 text-right">GST (ITC)</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{exp.title}</p>
                      {exp.vendorName && <p className="text-xs text-slate-500">{exp.vendorName}</p>}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 font-mono-num">
                      {formatDateIN(exp.expenseDate)}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-700">
                      {exp.category}
                      {exp.aiCategorized ? ' · AI' : ''}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 uppercase">{exp.paymentMode}</td>
                    <td className="py-3 px-3 text-right font-mono-num text-xs">
                      <span className={exp.itcEligible ? 'text-emerald-700' : 'text-slate-500'}>
                        {formatINR(exp.gstAmount)} {exp.itcEligible ? '(ITC)' : ''}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono-num font-semibold text-slate-900">
                      {formatINR(exp.amount)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(exp)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteExpense(exp.id)}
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
                {editing ? 'Edit Expense' : 'Record Business Expense'}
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
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Expense Description *</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Delhivery Freight Charges or JioFiber Monthly Bill"
                    className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={runAiCategorize}
                    disabled={aiLoading}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap"
                  >
                    {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    AI Categorize
                  </button>
                </div>
              </div>

              {aiReason && (
                <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
                  AI Note: {aiReason}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Vendor Name</label>
                  <input
                    type="text"
                    value={vendorName}
                    onChange={(e) => setVendorName(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Total Amount (₹) *</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="any"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">GST Paid Inside Bill (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={gstAmount}
                    onChange={(e) => setGstAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Date</label>
                  <input
                    type="date"
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Payment Mode</label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as 'cash' | 'upi' | 'bank' | 'card')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="upi">UPI</option>
                    <option value="cash">Cash</option>
                    <option value="bank">Bank Transfer</option>
                    <option value="card">Card</option>
                  </select>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={itcEligible}
                  onChange={(e) => setItcEligible(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700"
                />
                Eligible for GST Input Tax Credit (ITC)
              </label>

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
                  Save Expense
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
