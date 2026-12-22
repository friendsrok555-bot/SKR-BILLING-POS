import React, { useEffect, useState } from 'react';
import { IndianRupee, Loader2, X } from 'lucide-react';
import { Invoice, Party } from '../types/accounting';
import { formatINR, todayISO } from '../utils/indianGst';

interface PaymentModalProps {
  open: boolean;
  onClose: () => void;
  invoice?: Invoice | null;
  party?: Party | null;
  parties: Party[];
  onSavePayment: (input: {
    partyId: string;
    partyName: string;
    invoiceId?: string;
    invoiceNumber?: string;
    type: 'in' | 'out';
    amount: number;
    paymentDate: string;
    mode: 'cash' | 'upi' | 'bank' | 'card' | 'cheque';
    reference?: string;
    notes?: string;
  }) => Promise<void>;
}

export function PaymentModal({
  open,
  onClose,
  invoice,
  party,
  parties,
  onSavePayment,
}: PaymentModalProps) {
  const [selectedPartyId, setSelectedPartyId] = useState('');
  const [type, setType] = useState<'in' | 'out'>('in');
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [mode, setMode] = useState<'cash' | 'upi' | 'bank' | 'card' | 'cheque'>('upi');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setPaymentDate(todayISO());
    setReference('');
    setNotes('');
    if (invoice) {
      setSelectedPartyId(invoice.partyId);
      setType(invoice.docType === 'purchase' ? 'out' : 'in');
      setAmount(String(invoice.balanceDue || invoice.grandTotal));
    } else if (party) {
      setSelectedPartyId(party.id);
      setType(party.currentBalance < 0 || party.type === 'supplier' ? 'out' : 'in');
      setAmount(String(Math.abs(party.currentBalance) || ''));
    } else {
      setSelectedPartyId(parties[0]?.id || '');
      setType('in');
      setAmount('');
    }
  }, [open, invoice, party, parties]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!num || num <= 0) {
      setError('Enter a valid positive payment amount.');
      return;
    }
    const p = parties.find((x) => x.id === selectedPartyId);
    if (!p && !invoice) {
      setError('Please select a party.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSavePayment({
        partyId: p?.id || invoice!.partyId,
        partyName: p?.name || invoice!.partyName,
        invoiceId: invoice?.id,
        invoiceNumber: invoice?.invoiceNumber,
        type,
        amount: num,
        paymentDate,
        mode,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <IndianRupee className="w-5 h-5 text-emerald-700" />
            <h3 className="text-base font-semibold text-slate-900">Record Payment</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {invoice && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs flex justify-between">
              <span className="text-slate-600">Invoice {invoice.invoiceNumber}</span>
              <span className="font-mono-num font-semibold text-slate-900">
                Balance: {formatINR(invoice.balanceDue)}
              </span>
            </div>
          )}

          {!invoice && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Type</label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as 'in' | 'out')}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="in">Payment In (Received)</option>
                  <option value="out">Payment Out (Paid)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Party</label>
                <select
                  value={selectedPartyId}
                  onChange={(e) => setSelectedPartyId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {parties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Amount (₹) *</label>
              <input
                type="number"
                required
                min="0.01"
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Payment Date</label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Payment Mode</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as 'cash' | 'upi' | 'bank' | 'card' | 'cheque')}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
                <option value="bank">NEFT / IMPS / RTGS</option>
                <option value="card">Card</option>
                <option value="cheque">Cheque</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">UTR / Reference</label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="UPI Ref / Chq #"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
              />
            </div>
          </div>

          {error && <p className="text-xs text-rose-700">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Record Payment
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
