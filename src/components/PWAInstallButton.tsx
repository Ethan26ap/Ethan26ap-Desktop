import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  HardDrive,
  Monitor,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

const SHARED_APP_URL =
  'https://ais-pre-67li7qocnlvex7uwwaqrda-788093872286.europe-west1.run.app';

interface PWAInstallButtonProps {
  variant?: 'header' | 'portal';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'unavailable') {
        setGuideOpen(true);
      }
      return;
    }
    setGuideOpen(true);
  };

  const handleCopyLink = async () => {
    const urlToCopy =
      typeof window !== 'undefined' &&
      window.location.origin.startsWith('http') &&
      window.top === window.self
        ? window.location.origin
        : SHARED_APP_URL;
    try {
      await navigator.clipboard.writeText(urlToCopy);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      const input = document.createElement('textarea');
      input.value = urlToCopy;
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  };

  const displayUrl =
    typeof window !== 'undefined' &&
    window.location.origin.startsWith('http') &&
    window.top === window.self
      ? window.location.origin
      : SHARED_APP_URL;

  const buttonClasses =
    variant === 'portal'
      ? 'w-full h-11 px-4 rounded-md bg-white hover:bg-[#EEF5F1] border-2 border-[#C89B2E] text-[#184C35] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer'
      : 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#C89B2E] bg-amber-50 hover:bg-amber-100 text-[#184C35] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer';

  if ('ledgerDesktop' in window) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        title="Install UG Online Produce Store as a desktop or mobile app"
        className={buttonClasses}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className={variant === 'header' ? 'hidden md:inline' : ''}>
          Install App
        </span>
      </button>

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-app-modal-title"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#184C35] px-5 py-4 text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#D49B1A]/20 border border-[#D49B1A]/50 flex items-center justify-center shrink-0">
                  <Download className="w-4 h-4 text-[#F3CA52]" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="install-app-modal-title"
                    className="font-display font-bold text-sm leading-tight"
                  >
                    Install UG Online Produce Store
                  </h3>
                  <p className="text-[11px] text-emerald-100 truncate">
                    Desktop app, phone home screen &amp; offline backup
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Close install instructions"
                className="p-1.5 rounded-lg hover:bg-white/10 text-emerald-100 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="h-1 bg-[#D49B1A]" />

            <div className="p-5 space-y-4 text-xs text-[#2E170A] leading-relaxed max-h-[80vh] overflow-y-auto">
              {/* App URL Copy Box */}
              <div className="p-3 rounded-xl bg-[#EEF5F1] border border-[#184C35]/20 space-y-2">
                <p className="font-semibold text-[#184C35]">
                  Open in your browser to install directly
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={displayUrl}
                    aria-label="UG Online Produce Store install link"
                    className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-white border border-slate-200 font-mono text-[11px] text-[#2E170A] select-all"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyLink()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#184C35] hover:bg-[#123A28] text-white font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-[#3E200F]">
                  Tip: Publish your app in AI Studio first so this shared link opens directly in Chrome on any device.
                </p>
              </div>

              {isIOS ? (
                <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-2">
                  <div className="flex items-center gap-2 font-display font-bold text-[#1C0E05]">
                    <Share className="w-4 h-4 text-[#184C35]" />
                    <span>iPhone &amp; iPad (Safari)</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-[#3E200F]">
                    <li>
                      Open this link in <strong>Safari</strong>.
                    </li>
                    <li>
                      Tap the <strong>Share</strong> button at the bottom of the screen.
                    </li>
                    <li>
                      Scroll down and choose <strong>Add to Home Screen</strong>.
                    </li>
                    <li>
                      Tap <strong>Add</strong> — UG Online Produce Store opens in its own full-screen window.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1.5">
                    <div className="flex items-center gap-1.5 font-display font-bold text-[#1C0E05]">
                      <Monitor className="w-4 h-4 text-[#184C35]" />
                      <span>Computer (Chrome / Edge)</span>
                    </div>
                    <ol className="list-decimal list-inside space-y-1 text-[#3E200F]">
                      <li>Paste the link into Chrome or Edge.</li>
                      <li>
                        Click the <strong>Install</strong> icon in the address bar, or{' '}
                        <strong>⋮ → Apps / Cast, save &amp; share → Install UG Online Produce Store</strong>.
                      </li>
                      <li>Pin the shortcut to your Desktop or Taskbar.</li>
                    </ol>
                  </div>

                  <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1.5">
                    <div className="flex items-center gap-1.5 font-display font-bold text-[#1C0E05]">
                      <Smartphone className="w-4 h-4 text-[#184C35]" />
                      <span>Android &amp; iPhone</span>
                    </div>
                    <ol className="list-decimal list-inside space-y-1 text-[#3E200F]">
                      <li>
                        <strong>Android (Chrome):</strong> tap <strong>⋮ → Install app</strong>.
                      </li>
                      <li>
                        <strong>iPhone (Safari):</strong> tap <strong>Share → Add to Home Screen</strong>.
                      </li>
                    </ol>
                  </div>
                </div>
              )}

              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-amber-950">
                <HardDrive className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <p>
                  <strong>USB flash disk copy:</strong> after signing in, use{' '}
                  <strong>Download Excel</strong> and <strong>VBA (.bas)</strong> in the top bar
                  to save a portable offline workbook copy onto your flash disk.
                </p>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="px-4 py-2 rounded-lg bg-[#184C35] hover:bg-[#123A28] text-white text-xs font-semibold cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
