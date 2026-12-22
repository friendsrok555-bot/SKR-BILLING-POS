import React, { useRef, useState } from 'react';
import { Loader2, Mic, Square, Sparkles, X } from 'lucide-react';
import { DocType, InventoryItem, Language, Party, PaymentMode } from '../types/accounting';

export interface VoiceInvoiceDraft {
  docType: DocType;
  matchedPartyId?: string;
  partyName: string;
  paymentMode: PaymentMode;
  notes?: string;
  items: Array<{
    matchedItemId?: string;
    name: string;
    qty: number;
    rate?: number;
    gstRate?: number;
    discountPct?: number;
  }>;
}

interface VoiceInvoiceModalProps {
  open: boolean;
  onClose: () => void;
  items: InventoryItem[];
  parties: Party[];
  lang: Language;
  onApplyDraft: (draft: VoiceInvoiceDraft) => void;
}

export function VoiceInvoiceModal({
  open,
  onClose,
  items,
  parties,
  lang,
  onApplyDraft,
}: VoiceInvoiceModalProps) {
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [commandText, setCommandText] = useState('');
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  if (!open) return null;

  async function startRecording() {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        await processAudioBlob(blob, recorder.mimeType || 'audio/webm');
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError('Microphone permission denied or unavailable. You can type your billing command below.');
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  }

  async function processAudioBlob(blob: Blob, mimeType: string) {
    setProcessing(true);
    setError('');
    try {
      const arrayBuf = await blob.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const audioBase64 = btoa(binary);
      await callVoiceApi({ audioBase64, mimeType });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process voice recording.');
      setProcessing(false);
    }
  }

  async function callVoiceApi(payload: { audioBase64?: string; mimeType?: string; transcriptText?: string }) {
    setProcessing(true);
    setError('');
    try {
      const res = await fetch('/api/ai/voice-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          lang,
          catalogItems: items.map((i) => ({
            id: i.id,
            name: i.name,
            salePrice: i.salePrice,
            gstRate: i.gstRate,
            hsnCode: i.hsnCode,
            unit: i.unit,
          })),
          parties: parties.map((p) => ({ id: p.id, name: p.name, type: p.type })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not parse voice invoice');
      }
      setTranscript(data.transcript || '');
      if (data.draft) {
        onApplyDraft(data.draft as VoiceInvoiceDraft);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Voice invoice request failed.');
    } finally {
      setProcessing(false);
    }
  }

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commandText.trim()) return;
    await callVoiceApi({ transcriptText: commandText.trim() });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-emerald-700" />
            <h3 className="text-base font-semibold text-slate-900">
              {lang === 'hi' ? 'बोलकर AI GST बिल बनाएं' : 'Voice AI Invoice Creator'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-center space-y-3">
            <p className="text-xs text-slate-600">
              {lang === 'hi'
                ? 'माइक दबाकर बोलें: जैसे "Aarav Retail को 5 Wireless Mouse और 2 USB-C Hub का UPI बिल बनाओ"'
                : 'Speak in English, Hindi, or Hinglish: e.g. "Create GST bill for Aarav Retail for 4 Wireless Mouse and 2 USB-C Hub paid via UPI"'}
            </p>
            <button
              type="button"
              disabled={processing}
              onClick={recording ? stopRecording : startRecording}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                recording
                  ? 'bg-rose-600 text-white hover:bg-rose-700'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              } disabled:opacity-50`}
            >
              {processing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Processing Audio...
                </>
              ) : recording ? (
                <>
                  <Square className="w-4 h-4" />
                  Stop & Generate Invoice
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" />
                  Start Voice Recording
                </>
              )}
            </button>
          </div>

          <form onSubmit={handleTextSubmit} className="space-y-2.5">
            <label className="block text-xs font-medium text-slate-600">
              Or Type Natural-Language Billing Prompt
            </label>
            <textarea
              rows={3}
              value={commandText}
              onChange={(e) => setCommandText(e.target.value)}
              placeholder="e.g. Bill Aarav Retail Enterprises for 3 Wireless Mouse and 1 Office Monitor on credit"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  setCommandText('Bill Aarav Retail Enterprises for 5 Wireless Mouse and 2 USB-C Multiport Hub via UPI')
                }
                className="text-xs text-emerald-700 hover:underline"
              >
                Try sample prompt
              </button>
              <button
                type="submit"
                disabled={processing || !commandText.trim()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-40"
              >
                {processing && <Loader2 className="w-4 h-4 animate-spin" />}
                Generate Draft
              </button>
            </div>
          </form>

          {transcript && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
              <span className="font-medium">Heard:</span> {transcript}
            </div>
          )}

          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
