import React, { useEffect, useState } from 'react';
import { Check, Code2, Copy, Download, Image as ImageIcon, X } from 'lucide-react';

interface ImagePreviewModalProps {
  open: boolean;
  onClose: () => void;
  imageUrl: string;
  title: string;
  filename: string;
  vbaCode?: string;
  onDownloadVba?: () => void;
}

export const ImagePreviewModal: React.FC<ImagePreviewModalProps> = ({
  open,
  onClose,
  imageUrl,
  title,
  filename,
  vbaCode,
  onDownloadVba,
}) => {
  const [tab, setTab] = useState<'image' | 'vba'>('image');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const fullUrl =
    typeof window !== 'undefined' ? new URL(imageUrl, window.location.origin).href : imageUrl;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // clipboard unavailable
    }
  };

  const handleCopyCode = async () => {
    if (!vbaCode) return;
    try {
      await navigator.clipboard.writeText(vbaCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={`w-full ${tab === 'vba' ? 'max-w-4xl' : 'max-w-2xl'} bg-white rounded-2xl overflow-hidden shadow-2xl border border-slate-200 flex flex-col max-h-[92vh] transition-all`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#14532D] border-b-2 border-[#D49B1A] px-5 py-3 flex items-center justify-between gap-3 shrink-0">
          <div className="text-sm font-semibold text-white truncate">{title}</div>
          <div className="flex items-center gap-2 shrink-0">
            {vbaCode && (
              <div className="flex items-center bg-black/20 p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTab('image')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    tab === 'image'
                      ? 'bg-white text-[#14532D]'
                      : 'text-emerald-100 hover:text-white'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Design</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('vba')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    tab === 'vba'
                      ? 'bg-white text-[#14532D]'
                      : 'text-emerald-100 hover:text-white'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>VBA Code</span>
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="p-1.5 rounded-lg text-emerald-100 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {tab === 'image' || !vbaCode ? (
          <div className="flex-1 overflow-auto bg-slate-100 p-4 sm:p-6 flex items-center justify-center">
            <img
              src={imageUrl}
              alt={title}
              className="max-h-[68vh] w-auto rounded-lg shadow-md border border-slate-200 bg-white"
            />
          </div>
        ) : (
          <div className="flex-1 overflow-hidden flex flex-col bg-slate-950">
            <div className="px-5 py-2.5 bg-slate-900 border-b border-slate-800 text-xs text-slate-300 flex flex-wrap items-center justify-between gap-2">
              <span>
                In Excel: enable <strong className="text-white">Trust access to the VBA project object model</strong> once, import the <span className="font-mono text-emerald-300">.bas</span> file, then run <span className="font-mono text-amber-300">BuildBrandedSignInForm</span> (<span className="font-mono">Alt + F8</span>).
              </span>
            </div>
            <pre className="flex-1 overflow-auto p-4 text-[11px] leading-relaxed font-mono text-slate-100 select-text whitespace-pre">
              {vbaCode}
            </pre>
          </div>
        )}

        <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] font-mono text-[#4E2B16] truncate max-w-xs sm:max-w-sm">
            {tab === 'vba' ? 'modSignInFormBuilder.bas (auto-creates frmSignIn)' : imageUrl}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {tab === 'image' ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-[#2E170A] cursor-pointer"
                >
                  {copiedLink ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedLink ? 'Link Copied' : 'Copy Browser Link'}</span>
                </button>
                <a
                  href={imageUrl}
                  download={filename}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#166534]/30 bg-emerald-50 hover:bg-emerald-100 text-[#14532D] text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download (.jpg)</span>
                </a>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-[#2E170A] cursor-pointer"
              >
                {copiedCode ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedCode ? 'Code Copied' : 'Copy VBA Code'}</span>
              </button>
            )}
            {onDownloadVba && (
              <button
                type="button"
                onClick={onDownloadVba}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Form Builder (.bas)</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
