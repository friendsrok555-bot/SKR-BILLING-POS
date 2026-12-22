import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Loader2, MessageSquare, Sparkles, X } from 'lucide-react';
import { Business, Invoice, Language } from '../types/accounting';
import { buildWhatsAppLink, formatDateIN, formatINR } from '../utils/indianGst';

interface WhatsAppReminderModalProps {
  open: boolean;
  onClose: () => void;
  invoice: Invoice | null;
  business: Business;
  lang: Language;
}

export function WhatsAppReminderModal({
  open,
  onClose,
  invoice,
  business,
  lang,
}: WhatsAppReminderModalProps) {
  const [message, setMessage] = useState('');
  const [tone, setTone] = useState<'polite' | 'firm'>('polite');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open && invoice) {
      const upiLine = business.upiId ? `\nUPI ID: ${business.upiId}` : '';
      const defaultMsg =
        lang === 'hi'
          ? `नमस्ते ${invoice.partyName},\n${business.name} की ओर से आपका इनवॉइस ${invoice.invoiceNumber} (दिनांक ${formatDateIN(invoice.invoiceDate)}) के लिए ${formatINR(invoice.balanceDue)} बकाया है। कृपया शीघ्र भुगतान करें।${upiLine}\nधन्यवाद!`
          : `Hello ${invoice.partyName},\nGentle reminder from ${business.name}: Invoice ${invoice.invoiceNumber} dated ${formatDateIN(invoice.invoiceDate)} has a pending balance of ${formatINR(invoice.balanceDue)}. Please settle at your earliest convenience.${upiLine}\nThank you!`;
      setMessage(defaultMsg);
      setError('');
      setCopied(false);
    }
  }, [open, invoice, business, lang]);

  if (!open || !invoice) return null;

  async function generateAiFollowup() {
    if (!invoice) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/ai/payment-followup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: business.name,
          upiId: business.upiId || '',
          partyName: invoice.partyName,
          invoiceNumber: invoice.invoiceNumber,
          invoiceDate: invoice.invoiceDate,
          dueDate: invoice.dueDate || '',
          balanceDue: invoice.balanceDue,
          lang,
          tone,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate AI reminder');
      if (data.message) setMessage(data.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not draft reminder');
    } finally {
      setLoading(false);
    }
  }

  async function copyMessage() {
    await navigator.clipboard.writeText(message);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const waHref = buildWhatsAppLink(invoice.partyPhone, message);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <MessageSquare className="w-5 h-5 text-emerald-700" />
            <h3 className="text-base font-semibold text-slate-900">WhatsApp Share & Payment Reminder</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
            <span>
              {invoice.partyName} · {invoice.invoiceNumber}
            </span>
            <span className="font-mono-num font-semibold text-slate-900">
              Due: {formatINR(invoice.balanceDue)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setTone('polite')}
                className={`px-3 py-1 text-xs font-medium rounded-md ${
                  tone === 'polite' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Polite Follow-Up
              </button>
              <button
                type="button"
                onClick={() => setTone('firm')}
                className={`px-3 py-1 text-xs font-medium rounded-md ${
                  tone === 'firm' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Firm Overdue
              </button>
            </div>

            <button
              type="button"
              onClick={generateAiFollowup}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              Draft with AI
            </button>
          </div>

          <textarea
            rows={5}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />

          {error && <p className="text-xs text-rose-700">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={copyMessage}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copied' : 'Copy Text'}
            </button>
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
            >
              <ExternalLink className="w-4 h-4" />
              Open WhatsApp
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
