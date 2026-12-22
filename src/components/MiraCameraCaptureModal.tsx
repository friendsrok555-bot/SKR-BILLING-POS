import React, { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, Sparkles, Upload, X } from 'lucide-react';

interface MiraCameraCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onCaptureFile: (file: File) => void;
}

export function MiraCameraCaptureModal({
  open,
  onClose,
  onCaptureFile,
}: MiraCameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraError, setCameraError] = useState('');
  const [capturedDataUrl, setCapturedDataUrl] = useState('');
  const [starting, setStarting] = useState(false);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const startCamera = async () => {
    setCameraError('');
    setCapturedDataUrl('');
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Live camera is unavailable in this browser. Use Upload / Phone Camera below.');
      return;
    }
    setStarting(true);
    stopStream();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch {
      setCameraError(
        'Camera access was blocked or no camera was detected. Click "Use Device Camera / File" below.',
      );
    } finally {
      setStarting(false);
    }
  };

  useEffect(() => {
    if (!open) {
      stopStream();
      setCapturedDataUrl('');
      setCameraError('');
      return;
    }
    void startCamera();
    return () => {
      stopStream();
    };
  }, [open]);

  if (!open) return null;

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    setCapturedDataUrl(dataUrl);
    stopStream();
  };

  const handleUsePhoto = async () => {
    if (!capturedDataUrl) return;
    const res = await fetch(capturedDataUrl);
    const blob = await res.blob();
    const file = new File([blob], `purchase-bill-${Date.now()}.jpg`, { type: 'image/jpeg' });
    onCaptureFile(file);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden shadow-xl">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Take Photo of Purchase Bill</h3>
            <p className="text-xs text-slate-500">
              Hold the bill flat in bright light so party, items, HSN &amp; GST are crisp
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
            aria-label="Close camera"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 bg-slate-950">
          {capturedDataUrl ? (
            <div className="relative flex items-center justify-center bg-black rounded-lg overflow-hidden max-h-[60vh]">
              <img
                src={capturedDataUrl}
                alt="Captured purchase bill"
                className="max-h-[60vh] w-auto object-contain"
              />
            </div>
          ) : cameraError ? (
            <div className="py-12 px-6 text-center space-y-3 bg-slate-900 rounded-lg border border-slate-800">
              <Camera className="w-9 h-9 text-slate-400 mx-auto" />
              <p className="text-xs text-slate-200 max-w-md mx-auto">{cameraError}</p>
              <button
                type="button"
                onClick={() => fallbackInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-white text-slate-900 hover:bg-slate-100 rounded-lg"
              >
                <Upload className="w-3.5 h-3.5" />
                Use Device Camera / File
              </button>
            </div>
          ) : (
            <div className="relative flex items-center justify-center bg-black rounded-lg overflow-hidden min-h-[280px] max-h-[60vh]">
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full max-h-[60vh] object-contain"
              />
              {starting && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-xs text-white">
                  Starting camera...
                </div>
              )}
            </div>
          )}

          <input
            ref={fallbackInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                onCaptureFile(f);
                onClose();
              }
            }}
          />
        </div>

        <div className="px-5 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => fallbackInputRef.current?.click()}
            className="px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg border border-slate-200 inline-flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            Choose Image Instead
          </button>

          <div className="flex items-center gap-2">
            {capturedDataUrl ? (
              <>
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retake
                </button>
                <button
                  type="button"
                  onClick={() => void handleUsePhoto()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Scan with Mira AI
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={Boolean(cameraError) || starting}
                onClick={handleSnap}
                className="px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg inline-flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5" />
                Capture Photo
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
