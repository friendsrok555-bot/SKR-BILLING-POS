import React, { useEffect, useRef, useState } from 'react';
import { Camera, Scale, ScanBarcode, Search, Usb, X } from 'lucide-react';
import { InventoryItem } from '../types/pos';
import { formatINR, parseWeighingScaleBarcode, round2 } from '../utils/posMath';

interface PosBarcodeScaleModalProps {
  open: boolean;
  initialTab?: 'barcode' | 'scale';
  onClose: () => void;
  items: InventoryItem[];
  onAddScannedItem: (item: InventoryItem, qty: number) => void;
  onApplyScaleWeight: (weightKg: number, targetItem?: InventoryItem) => void;
}

interface BarcodeDetectorResult {
  rawValue: string;
}

interface BarcodeDetectorInstance {
  detect: (source: HTMLVideoElement) => Promise<BarcodeDetectorResult[]>;
}

export function PosBarcodeScaleModal({
  open,
  initialTab = 'barcode',
  onClose,
  items,
  onAddScannedItem,
  onApplyScaleWeight,
}: PosBarcodeScaleModalProps) {
  const [tab, setTab] = useState<'barcode' | 'scale'>(initialTab);
  const [manualCode, setManualCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');

  // Weighing scale state
  const [scaleWeightKg, setScaleWeightKg] = useState<string>('0.500');
  const [tareKg, setTareKg] = useState<number>(0);
  const [serialConnected, setSerialConnected] = useState(false);
  const [serialStatus, setSerialStatus] = useState('');
  const [scaleItemId, setScaleItemId] = useState<string>(
    () => items.find((i) => i.unit === 'KG' || i.unit === 'LTR')?.id || items[0]?.id || '',
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  useEffect(() => {
    if (open) {
      setManualCode('');
      setCameraError('');
      setTimeout(() => {
        if (tab === 'barcode') inputRef.current?.focus();
      }, 40);
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [open, tab]);

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }

  function matchBarcodeOrScale(rawCode: string): { item?: InventoryItem; qty: number } {
    const clean = rawCode.trim();
    const scaleParsed = parseWeighingScaleBarcode(clean);
    if (scaleParsed) {
      const matched = items.find(
        (i) =>
          i.barcode.includes(scaleParsed.skuPrefix) ||
          i.sku.toLowerCase().includes(scaleParsed.skuPrefix.toLowerCase()),
      );
      return { item: matched, qty: scaleParsed.weightKg };
    }
    const matched = items.find(
      (i) =>
        i.barcode.toLowerCase() === clean.toLowerCase() ||
        i.sku.toLowerCase() === clean.toLowerCase(),
    );
    return { item: matched, qty: 1 };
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

      const DetectorCtor = (
        window as unknown as {
          BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorInstance;
        }
      ).BarcodeDetector;

      if (!DetectorCtor) {
        setCameraError(
          'Live camera preview is active, but browser BarcodeDetector is unsupported here. Use USB/Bluetooth barcode gun or type code above.',
        );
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
            const { item, qty } = matchBarcodeOrScale(results[0].rawValue);
            if (item) {
              stopCamera();
              onAddScannedItem(item, qty);
              onClose();
              return;
            }
          }
        } catch {
          // ignore frame detection errors
        }
        if (streamRef.current) requestAnimationFrame(scanLoop);
      };
      requestAnimationFrame(scanLoop);
    } catch {
      setCameraError('Unable to access camera. Check browser permissions or use USB barcode scanner.');
    }
  }

  async function connectSerialScale() {
    setSerialStatus('');
    const navSerial = (
      navigator as unknown as {
        serial?: {
          requestPort: () => Promise<{
            open: (opts: { baudRate: number }) => Promise<void>;
            readable: ReadableStream<Uint8Array> | null;
          }>;
        };
      }
    ).serial;

    if (!navSerial) {
      setSerialStatus(
        'Web Serial API requires Chrome/Edge on desktop. You can enter or tap stable weight presets below.',
      );
      return;
    }

    try {
      const port = await navSerial.requestPort();
      await port.open({ baudRate: 9600 });
      setSerialConnected(true);
      setSerialStatus('Connected to serial weighing scale at 9600 baud.');

      if (port.readable) {
        const reader = port.readable.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const match = buffer.match(/(\d+\.\d{1,3})\s*(kg|g)?/i);
          if (match) {
            const val = Number(match[1]);
            const kg = match[2]?.toLowerCase() === 'g' ? val / 1000 : val;
            setScaleWeightKg(kg.toFixed(3));
            buffer = '';
          }
        }
      }
    } catch {
      setSerialConnected(false);
      setSerialStatus('Serial scale selection cancelled or unavailable. Use manual/preset weights below.');
    }
  }

  if (!open) return null;

  const trimmed = manualCode.trim();
  const previewMatch = trimmed ? matchBarcodeOrScale(trimmed) : null;
  const netScaleKg = round2(Math.max(0.01, (Number(scaleWeightKg) || 0) - tareKg));
  const looseItems = items.filter((i) => i.unit === 'KG' || i.unit === 'GM' || i.unit === 'LTR');
  const selectedScaleItem = items.find((i) => i.id === scaleItemId) || looseItems[0];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#0B2545] text-white">
          <div className="flex items-center gap-2">
            {tab === 'barcode' ? (
              <ScanBarcode className="w-5 h-5 text-orange-400" />
            ) : (
              <Scale className="w-5 h-5 text-orange-400" />
            )}
            <h3 className="text-sm font-semibold">
              {tab === 'barcode' ? 'POS Barcode Scanner (F10)' : 'Digital Weighing Scale Integration'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-300 hover:text-white rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-3 border-b border-slate-200 flex gap-2 bg-slate-50">
          <button
            type="button"
            onClick={() => setTab('barcode')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
              tab === 'barcode'
                ? 'border-[#EA580C] text-[#0B2545]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Barcode / Weight-EAN13
          </button>
          <button
            type="button"
            onClick={() => setTab('scale')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
              tab === 'scale'
                ? 'border-[#EA580C] text-[#0B2545]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Weighing Scale (USB / Serial)
          </button>
        </div>

        {tab === 'barcode' ? (
          <div className="p-5 space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (previewMatch?.item) {
                  onAddScannedItem(previewMatch.item, previewMatch.qty);
                  onClose();
                }
              }}
              className="space-y-2.5"
            >
              <label className="block text-xs font-medium text-slate-600">
                Scan EAN-13 / Code128 / Weight-Embedded Barcode (`20xxxxxWWWWWC`) or SKU
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    ref={inputRef}
                    type="text"
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value)}
                    placeholder="Scan or type barcode..."
                    className="w-full pl-9 pr-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!previewMatch?.item}
                  className="px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg disabled:opacity-40"
                >
                  Add to Bill
                </button>
              </div>
            </form>

            {previewMatch?.item && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{previewMatch.item.name}</p>
                  <p className="text-xs text-slate-600 font-mono-num">
                    Qty: {previewMatch.qty} {previewMatch.item.unit} · Rate {formatINR(previewMatch.item.retailPrice)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (previewMatch.item) {
                      onAddScannedItem(previewMatch.item, previewMatch.qty);
                      onClose();
                    }
                  }}
                  className="px-3 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-md"
                >
                  Add Now
                </button>
              </div>
            )}

            <div className="pt-2 border-t border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">Camera Barcode Reader</span>
                <button
                  type="button"
                  onClick={cameraActive ? stopCamera : startCamera}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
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
                  className="w-full h-40 object-cover rounded-lg border border-slate-200 bg-slate-950"
                />
              )}
              {cameraError && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                  {cameraError}
                </p>
              )}
            </div>

            <div className="pt-2 border-t border-slate-200">
              <p className="text-[11px] font-medium text-slate-500 mb-2">Quick Tap Counter Barcodes</p>
              <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {items.slice(0, 6).map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => {
                      onAddScannedItem(it, 1);
                      onClose();
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-medium text-slate-800 truncate">{it.name}</span>
                    <span className="font-mono-num text-slate-500 shrink-0">{it.barcode}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="p-5 space-y-4">
            <div className="bg-[#0B2545] text-white rounded-xl p-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] text-slate-300">Live Net Weight (KG)</p>
                <p className="text-3xl font-bold font-mono-num tracking-tight">
                  {netScaleKg.toFixed(3)} <span className="text-sm font-normal text-orange-300">KG</span>
                </p>
                {tareKg > 0 && (
                  <p className="text-[11px] font-mono-num text-slate-300 mt-0.5">
                    Tare deducted: {tareKg.toFixed(3)} KG
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={connectSerialScale}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ${
                    serialConnected
                      ? 'bg-emerald-600 text-white'
                      : 'bg-orange-600 hover:bg-orange-700 text-white'
                  }`}
                >
                  <Usb className="w-3.5 h-3.5" />
                  {serialConnected ? 'Scale Connected' : 'Connect USB Scale'}
                </button>
                <button
                  type="button"
                  onClick={() => setTareKg(Number(scaleWeightKg) || 0)}
                  className="px-3 py-1 text-[11px] font-mono-num bg-white/10 hover:bg-white/20 rounded text-slate-100"
                >
                  Set Tare (Zero)
                </button>
              </div>
            </div>

            {serialStatus && (
              <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                {serialStatus}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-600 mb-1">Loose / Weight Item</label>
                <select
                  value={scaleItemId}
                  onChange={(e) => setScaleItemId(e.target.value)}
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
                >
                  {(looseItems.length > 0 ? looseItems : items).map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name} ({formatINR(it.retailPrice, 0)}/{it.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Gross Weight (KG)</label>
                <input
                  type="number"
                  step="0.005"
                  min="0.01"
                  value={scaleWeightKg}
                  onChange={(e) => setScaleWeightKg(e.target.value)}
                  className="w-full h-9 px-3 font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[0.1, 0.25, 0.5, 1, 2, 5].map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => {
                    setTareKg(0);
                    setScaleWeightKg(w.toFixed(3));
                  }}
                  className="px-2.5 py-1 text-xs font-mono-num bg-slate-100 hover:bg-slate-200 rounded-md text-slate-800"
                >
                  {w < 1 ? `${w * 1000}g` : `${w}kg`}
                </button>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onApplyScaleWeight(netScaleKg, selectedScaleItem);
                  onClose();
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg"
              >
                Add {netScaleKg.toFixed(3)} KG to Bill
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
