import React, { useEffect, useRef, useState } from 'react';
import { Camera, ScanBarcode, Search, X } from 'lucide-react';
import { InventoryItem } from '../types/accounting';
import { formatINR } from '../utils/indianGst';

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  items: InventoryItem[];
  onSelectBarcode: (barcode: string, matchedItem?: InventoryItem) => void;
}

interface BarcodeDetectorResult {
  rawValue: string;
}

interface BarcodeDetectorInstance {
  detect: (source: HTMLVideoElement) => Promise<BarcodeDetectorResult[]>;
}

export function BarcodeScannerModal({
  open,
  onClose,
  items,
  onSelectBarcode,
}: BarcodeScannerModalProps) {
  const [manualCode, setManualCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setManualCode('');
      setCameraError('');
      setTimeout(() => inputRef.current?.focus(), 60);
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [open]);

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }

  async function startCamera() {
    setCameraError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const DetectorCtor = (window as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorInstance })
        .BarcodeDetector;
      if (!DetectorCtor) {
        setCameraError('Live camera preview is active, but automatic BarcodeDetector is unavailable in this browser. Type or use a USB scanner above.');
        return;
      }

      const detector = new DetectorCtor({
        formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'qr_code'],
      });

      const scanLoop = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const results = await detector.detect(videoRef.current);
          if (results.length > 0 && results[0].rawValue) {
            const code = results[0].rawValue.trim();
            const matched = items.find((i) => i.barcode === code || i.sku === code);
            stopCamera();
            onSelectBarcode(code, matched);
            onClose();
            return;
          }
        } catch {
          // ignore frame detection errors
        }
        if (streamRef.current) {
          requestAnimationFrame(scanLoop);
        }
      };
      requestAnimationFrame(scanLoop);
    } catch {
      setCameraError('Unable to access camera. Check browser permissions or enter barcode manually.');
    }
  }

  if (!open) return null;

  const trimmed = manualCode.trim();
  const matchedPreview = trimmed
    ? items.find(
        (i) =>
          i.barcode?.toLowerCase() === trimmed.toLowerCase() ||
          i.sku?.toLowerCase() === trimmed.toLowerCase(),
      )
    : undefined;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed) return;
    onSelectBarcode(trimmed, matchedPreview);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <ScanBarcode className="w-5 h-5 text-emerald-700" />
            <h3 className="text-base font-semibold text-slate-900">Barcode Scanner</h3>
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
          <form onSubmit={handleSubmit} className="space-y-3">
            <label className="block text-xs font-medium text-slate-600">
              Scan with USB/Bluetooth Scanner or Type Barcode / SKU
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={inputRef}
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="e.g. 8901234500011"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 font-mono-num"
                />
              </div>
              <button
                type="submit"
                disabled={!trimmed}
                className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-40 whitespace-nowrap"
              >
                Use Code
              </button>
            </div>
          </form>

          {matchedPreview && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-slate-900">{matchedPreview.name}</p>
                <p className="text-xs text-slate-600 font-mono-num">
                  Stock: {matchedPreview.stockQty} {matchedPreview.unit} · {formatINR(matchedPreview.salePrice)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onSelectBarcode(matchedPreview.barcode || trimmed, matchedPreview);
                  onClose();
                }}
                className="px-3 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded-md hover:bg-emerald-800"
              >
                Select
              </button>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">Webcam Barcode Reader</span>
              <button
                type="button"
                onClick={cameraActive ? stopCamera : startCamera}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
              >
                <Camera className="w-3.5 h-3.5" />
                {cameraActive ? 'Stop Camera' : 'Start Camera'}
              </button>
            </div>

            {cameraActive && (
              <video
                ref={videoRef}
                muted
                playsInline
                className="w-full h-44 object-cover rounded-lg border border-slate-200 bg-slate-950"
              />
            )}

            {cameraError && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                {cameraError}
              </p>
            )}
          </div>

          {items.some((i) => i.barcode) && (
            <div className="pt-2 border-t border-slate-100">
              <p className="text-xs font-medium text-slate-500 mb-2">Quick Tap Existing Barcodes</p>
              <div className="max-h-32 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {items
                  .filter((i) => i.barcode)
                  .slice(0, 6)
                  .map((it) => (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => {
                        onSelectBarcode(it.barcode || '', it);
                        onClose();
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center justify-between gap-2"
                    >
                      <span className="text-xs font-medium text-slate-800 truncate">{it.name}</span>
                      <span className="text-xs font-mono-num text-slate-500 shrink-0">{it.barcode}</span>
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
