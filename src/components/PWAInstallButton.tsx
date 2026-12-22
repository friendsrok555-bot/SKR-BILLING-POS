import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card' | 'mobile_banner';
  onAfterOpen?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  onAfterOpen,
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    return null;
  }

  const appUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/` : '';

  const isInIframe =
    typeof window !== 'undefined' && window.self !== window.top;

  async function handleAction() {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setGuideOpen(true);
    onAfterOpen?.();
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  const trigger =
    variant === 'card' ? (
      <button
        type="button"
        onClick={() => void handleAction()}
        className="w-full px-3.5 py-3 rounded-2xl bg-gradient-to-r from-[#0B2545] to-[#0070E0] text-white flex items-center justify-between gap-3 text-left shadow-sm active:opacity-95"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-white/15 inline-flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold truncate">Install App on Phone</p>
            <p className="text-[11px] text-blue-100 truncate">
              {isInstallable
                ? 'One-tap download to home screen'
                : 'Add KiranaSetu POS to your mobile'}
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-lg bg-white text-[#0B2545] text-[11px] font-bold shrink-0 inline-flex items-center gap-1">
          <Download className="w-3.5 h-3.5" />
          Install
        </span>
      </button>
    ) : variant === 'mobile_banner' ? (
      <button
        type="button"
        onClick={() => void handleAction()}
        className="w-full px-3.5 py-2.5 rounded-xl bg-[#EEF6FD] border border-[#BFDBFE] text-[#0B2545] flex items-center justify-between gap-3 text-left active:bg-blue-100"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/pwa-192x192.png"
            alt="KiranaSetu"
            className="w-8 h-8 rounded-lg shrink-0 shadow-xs"
          />
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 truncate">
              Install KiranaSetu App
            </p>
            <p className="text-[10.5px] text-slate-600 truncate">
              Full-screen mobile app · Fast &amp; offline ready
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1.5 rounded-lg bg-[#0070E0] text-white text-[11px] font-bold shrink-0 inline-flex items-center gap-1">
          <Download className="w-3.5 h-3.5" />
          Get App
        </span>
      </button>
    ) : (
      <button
        type="button"
        onClick={() => void handleAction()}
        title="Install KiranaSetu POS as a mobile or desktop app"
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#0070E0] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg whitespace-nowrap shrink-0 transition-colors"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install App</span>
      </button>
    );

  return (
    <>
      {trigger}

      {guideOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-slate-900/60 p-0 sm:p-4 backdrop-blur-[1px]"
          onClick={() => setGuideOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl p-5 pb-[calc(20px+env(safe-area-inset-bottom))] shadow-2xl space-y-4 text-slate-900"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/pwa-192x192.png"
                  alt="KiranaSetu POS"
                  className="w-11 h-11 rounded-xl border border-slate-200 shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900">
                    Install KiranaSetu POS
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Works full-screen like a native mobile app
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Close install guide"
                className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInIframe && (
              <div className="px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11.5px] text-amber-900 space-y-2">
                <p className="font-semibold">
                  Open directly in Chrome or Safari to install on your phone:
                </p>
                <a
                  href={appUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-9 rounded-lg bg-[#0B2545] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Full App Link</span>
                </a>
              </div>
            )}

            {isIOS ? (
              <ol className="space-y-2.5 text-xs text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-blue-50 text-[#0070E0] font-bold text-[11px] inline-flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Open this page in <strong>Safari</strong> and tap the{' '}
                    <Share className="w-3.5 h-3.5 inline mx-0.5 text-[#0070E0]" />{' '}
                    <strong>Share</strong> button.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-blue-50 text-[#0070E0] font-bold text-[11px] inline-flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Scroll down and tap{' '}
                    <PlusSquare className="w-3.5 h-3.5 inline mx-0.5 text-[#0070E0]" />{' '}
                    <strong>Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-blue-50 text-[#0070E0] font-bold text-[11px] inline-flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Tap <strong>Add</strong> — the KiranaSetu icon will appear on your home screen.
                  </span>
                </li>
              </ol>
            ) : isAndroid ? (
              <ol className="space-y-2.5 text-xs text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-blue-50 text-[#0070E0] font-bold text-[11px] inline-flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Open this link in <strong>Google Chrome</strong> on your Android phone.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-blue-50 text-[#0070E0] font-bold text-[11px] inline-flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Tap the{' '}
                    <MoreVertical className="w-3.5 h-3.5 inline mx-0.5 text-slate-700" />{' '}
                    menu at top-right.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-blue-50 text-[#0070E0] font-bold text-[11px] inline-flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>) and confirm.
                  </span>
                </li>
              </ol>
            ) : (
              <div className="space-y-2 text-xs text-slate-700">
                <p>
                  <strong>On Android (Chrome):</strong> Tap the{' '}
                  <MoreVertical className="w-3.5 h-3.5 inline mx-0.5" /> menu →{' '}
                  <strong>Install app</strong>.
                </p>
                <p>
                  <strong>On iPhone (Safari):</strong> Tap{' '}
                  <Share className="w-3.5 h-3.5 inline mx-0.5 text-[#0070E0]" />{' '}
                  <strong>Share</strong> → <strong>Add to Home Screen</strong>.
                </p>
                <p>
                  <strong>On Desktop (Chrome/Edge):</strong> Click the install icon on the right side of the address bar.
                </p>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="flex-1 h-10 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Link Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy App Link</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="flex-1 h-10 rounded-xl bg-[#0070E0] text-white text-xs font-bold"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
