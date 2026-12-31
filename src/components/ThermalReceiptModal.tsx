import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import {
  downloadReceiptFile,
  shareReceiptFile,
  type ReceiptDisplayMeta,
  type ReceiptExportFormat,
} from '../lib/receiptExport';
import { buildQrMatrix, buildWhatsAppReceiptUrl, formatAmountUG, paymentEmoji } from '../lib/ugandaPos';
import { round2 } from '../lib/validation';
import type { BusinessProfile, CurrencyCode, PosReceipt } from '../types/workbook';

interface ThermalReceiptModalProps {
  receipt: PosReceipt | null;
  profile: BusinessProfile | null;
  currency: CurrencyCode;
  customerPhone?: string;
  displayPaymentMethod?: string;
  isSalesSheetReceipt?: boolean;
  onClose: () => void;
}

export const ThermalReceiptModal: React.FC<ThermalReceiptModalProps> = ({
  receipt,
  profile,
  currency,
  customerPhone,
  displayPaymentMethod,
  isSalesSheetReceipt = false,
  onClose,
}) => {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [shareFormat, setShareFormat] = useState<ReceiptExportFormat>('pdf');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!receipt) return;
    setFeedback(null);
    setBusyAction(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [receipt, onClose]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 4500);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  if (!receipt) return null;

  const businessName = profile?.businessName || 'My Business';
  const address =
    [profile?.streetAddress, profile?.city, profile?.country].filter(Boolean).join(', ') || '';
  const sellerTin = profile?.taxId || '';
  const qrMatrix = receipt.efrisFdn
    ? buildQrMatrix(receipt.efrisQrData || receipt.receiptNo, 21)
    : null;
  const isVoid =
    receipt.status === 'Refunded' ||
    receipt.status === 'Voided' ||
    receipt.efrisStatus === 'Voided';
  const isSalesOnly = isSalesSheetReceipt && !receipt.efrisFdn;
  const paymentLabel = displayPaymentMethod || receipt.paymentMethod;
  const hasLineItems = Array.isArray(receipt.lineItems) && receipt.lineItems.length > 0;
  const meta: ReceiptDisplayMeta = {
    displayPaymentMethod,
    isSalesSheetReceipt,
    customerPhone,
  };

  const handleDownload = async (format: ReceiptExportFormat) => {
    const key = `dl-${format}`;
    setBusyAction(key);
    setFeedback(null);
    try {
      const filename = await downloadReceiptFile(receipt, profile, currency, format, meta);
      setFeedback({ kind: 'ok', text: `Downloaded ${filename}` });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : `Could not export ${format.toUpperCase()} receipt.`,
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleShare = async () => {
    setBusyAction('share');
    setFeedback(null);
    try {
      const result = await shareReceiptFile(receipt, profile, currency, shareFormat, meta);
      if (result.outcome === 'shared') {
        setFeedback({ kind: 'ok', text: `Shared ${result.filename}` });
      } else if (result.outcome === 'downloaded') {
        setFeedback({
          kind: 'ok',
          text: `Saved ${result.filename} — ready to attach or share anywhere.`,
        });
      }
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not share receipt file.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const modalTitle = isSalesOnly
    ? `Sales Receipt · ${receipt.receiptNo}`
    : `EFRIS Fiscal Receipt · ${receipt.receiptNo}`;

  const paperHeading = isVoid
    ? 'VOIDED / REFUNDED RECEIPT'
    : receipt.efrisStatus === 'Fiscalized' && receipt.efrisFdn
      ? 'TAX INVOICE / EFRIS RECEIPT'
      : isSalesOnly
        ? receipt.status === 'Pending'
          ? 'SALES INVOICE (PAYMENT PENDING)'
          : 'OFFICIAL SALES RECEIPT'
        : 'SALES RECEIPT (PENDING EFRIS)';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label={`Receipt ${receipt.receiptNo}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh] print:shadow-none print:border-none print:max-h-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header (hidden when printing) */}
        <div className="bg-[#14532D] border-b-2 border-[#D49B1A] px-5 py-3 flex items-center justify-between text-white print:hidden">
          <div className="text-sm font-semibold">{modalTitle}</div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="p-1.5 rounded-lg text-emerald-100 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 80mm Thermal Paper Body */}
        <div className="flex-1 overflow-y-auto p-5 bg-slate-100 print:bg-white print:p-0">
          <div className="mx-auto max-w-[330px] bg-white border border-dashed border-slate-300 rounded-lg p-5 font-mono text-[11px] text-[#1C0E05] space-y-3 print:border-none print:p-2">
            <div className="text-center space-y-1 border-b border-dashed border-slate-300 pb-3">
              <div className="text-sm font-bold text-[#14532D] leading-snug">{businessName}</div>
              {address && <div className="text-[10px] text-[#3E200F]">{address}</div>}
              {profile?.phone && <div className="text-[10px] text-[#3E200F]">Tel: {profile.phone}</div>}
              {profile?.email && <div className="text-[10px] text-[#4E2B16]">{profile.email}</div>}
              {sellerTin && (
                <div className="text-[10px] font-semibold text-[#1C0E05]">TIN / Tax ID: {sellerTin}</div>
              )}
              <div
                className={`text-[10px] font-bold tracking-wider pt-1 ${
                  isVoid ? 'text-rose-700' : 'text-[#1C0E05]'
                }`}
              >
                {paperHeading}
              </div>
            </div>

            <div className="space-y-1 text-[10px] border-b border-dashed border-slate-300 pb-2.5">
              <div className="flex justify-between gap-2">
                <span className="text-[#4E2B16]">Receipt / Inv No:</span>
                <span className="font-semibold">{receipt.receiptNo}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#4E2B16]">Date{receipt.time ? ' / Time' : ''}:</span>
                <span>
                  {receipt.date}
                  {receipt.time ? ` ${receipt.time}` : ''}
                </span>
              </div>
              {receipt.cashierName && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#4E2B16]">Served By:</span>
                  <span>
                    {receipt.cashierName}
                    {receipt.cashierRole ? ` (${receipt.cashierRole})` : ''}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-[#4E2B16]">Customer:</span>
                <span className="text-right">{receipt.customerName}</span>
              </div>
              {receipt.buyerTin && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#4E2B16]">Buyer TIN:</span>
                  <span>{receipt.buyerTin}</span>
                </div>
              )}
            </div>

            <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-2.5">
              <div className="flex justify-between text-[10px] font-bold text-[#2E170A]">
                <span>ITEMS ({receipt.itemsCount})</span>
                <span>AMOUNT</span>
              </div>
              {hasLineItems ? (
                <div className="space-y-1.5">
                  {receipt.lineItems!.map((line, idx) => {
                    const lineTotal = round2((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0));
                    const unitLabel = line.unit && line.unit !== 'Unit' ? ` ${line.unit}` : '';
                    return (
                      <div key={`${line.itemId}-${idx}`} className="text-[10px] leading-snug">
                        <div className="font-semibold text-[#1C0E05]">{line.name}</div>
                        <div className="flex justify-between gap-2 text-[#4E2B16] tabular-nums">
                          <span>
                            {line.quantity}
                            {unitLabel} × {formatAmountUG(Number(line.unitPrice) || 0, currency)}
                          </span>
                          <span className="text-[#1C0E05] font-medium">
                            {formatAmountUG(lineTotal, currency)}
                          </span>
                        </div>
                        {line.stockLeft !== undefined && Number.isFinite(line.stockLeft) && (
                          <div className="text-[9.5px] text-[#64748B] italic pl-0.5">
                            Qty left after sale: {line.stockLeft}{unitLabel}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-[10px] text-[#1C0E05] leading-relaxed whitespace-pre-wrap">
                  {receipt.itemsSummary}
                </div>
              )}
            </div>

            <div className="space-y-1 text-[10px] border-b border-dashed border-slate-300 pb-2.5 tabular-nums">
              <div className="flex justify-between">
                <span className="text-[#4E2B16]">Subtotal</span>
                <span>{formatAmountUG(receipt.subtotal, currency)}</span>
              </div>
              {receipt.discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span>-{formatAmountUG(receipt.discount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-[#4E2B16]">
                  {isSalesOnly ? (receipt.vatAmount > 0 ? 'Tax / VAT' : 'Tax / VAT (0%)') : `VAT (${receipt.vatMode})`}
                </span>
                <span>{formatAmountUG(receipt.vatAmount, currency)}</span>
              </div>
              <div className="flex justify-between text-xs font-bold text-[#1C0E05] pt-1 border-t border-slate-200">
                <span>TOTAL</span>
                <span className="text-[#14532D]">{formatAmountUG(receipt.total, currency)}</span>
              </div>
            </div>

            <div className="space-y-1 text-[10px] border-b border-dashed border-slate-300 pb-2.5 tabular-nums">
              <div className="flex justify-between">
                <span className="text-[#4E2B16]">Payment</span>
                <span className="font-semibold">
                  {paymentEmoji(paymentLabel)} {paymentLabel}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#4E2B16]">Status</span>
                <span
                  className={`font-semibold ${
                    isVoid
                      ? 'text-rose-700'
                      : receipt.status === 'Pending'
                        ? 'text-amber-700'
                        : 'text-[#14532D]'
                  }`}
                >
                  {receipt.status}
                </span>
              </div>
              {receipt.momoPhone && (
                <div className="flex justify-between">
                  <span className="text-[#4E2B16]">MoMo Phone</span>
                  <span>{receipt.momoPhone}</span>
                </div>
              )}
              {receipt.paymentRef && (
                <div className="flex justify-between">
                  <span className="text-[#4E2B16]">Reference</span>
                  <span>{receipt.paymentRef}</span>
                </div>
              )}
              {(receipt.amountTendered > 0 || receipt.changeDue > 0) && (
                <>
                  <div className="flex justify-between">
                    <span className="text-[#4E2B16]">Tendered</span>
                    <span>{formatAmountUG(receipt.amountTendered, currency)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#4E2B16]">Change Due</span>
                    <span className="font-semibold">{formatAmountUG(receipt.changeDue, currency)}</span>
                  </div>
                </>
              )}
            </div>

            {/* URA EFRIS Fiscal Verification Block */}
            {receipt.efrisFdn && qrMatrix ? (
              <div className="space-y-2 pt-1 text-center">
                <div className="text-[9px] font-bold text-[#14532D] tracking-wide">
                  URA EFRIS FISCAL INFORMATION (SANDBOX)
                </div>
                <div className="text-[10px] space-y-0.5 text-[#2E170A]">
                  <div>
                    FDN: <span className="font-bold text-[#1C0E05]">{receipt.efrisFdn}</span>
                  </div>
                  <div>
                    VC: <span className="font-semibold text-[#1C0E05]">{receipt.efrisVerificationCode}</span>
                  </div>
                </div>
                <div className="flex justify-center pt-1">
                  <svg
                    width="112"
                    height="112"
                    viewBox={`0 0 ${qrMatrix.length} ${qrMatrix.length}`}
                    className="bg-white p-1.5 border border-slate-300 rounded"
                    aria-label="EFRIS verification QR preview"
                  >
                    {qrMatrix.map((row, r) =>
                      row.map((cell, c) =>
                        cell ? <rect key={`${r}-${c}`} x={c} y={r} width="1" height="1" fill="#0F172A" /> : null
                      )
                    )}
                  </svg>
                </div>
                <div className="text-[9px] text-[#4E2B16]">
                  Verify on efris.ura.go.ug · Webale nnyo! Thank you!
                </div>
              </div>
            ) : isSalesOnly ? (
              <div className="text-center space-y-1 pt-1">
                {profile?.invoiceTerms && (
                  <div className="text-[9px] text-slate-600">{profile.invoiceTerms}</div>
                )}
                <div className="text-[9px] font-semibold text-[#14532D]">
                  Webale nnyo! Thank you for your business.
                </div>
              </div>
            ) : (
              <div className="text-center text-[10px] text-amber-700 py-2">
                Pending EFRIS fiscalization. Open EFRIS &amp; MoMo tab to issue FDN.
              </div>
            )}
          </div>
        </div>

        {/* Footer Export, Share & Print Controls (hidden when printing) */}
        <div className="px-5 py-3.5 bg-white border-t border-slate-200 space-y-2.5 print:hidden">
          {feedback && (
            <div
              role="status"
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium ${
                feedback.kind === 'ok'
                  ? 'bg-emerald-50 border border-emerald-200 text-[#14532D]'
                  : 'bg-rose-50 border border-rose-200 text-rose-800'
              }`}
            >
              {feedback.kind === 'ok' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
              <span className="truncate">{feedback.text}</span>
            </div>
          )}

          {/* Download JPEG / PNG / PDF + Share Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[#4E2B16] mr-0.5">Save:</span>
              {(['pdf', 'png', 'jpeg'] as const).map((fmt) => {
                const isBusy = busyAction === `dl-${fmt}`;
                const label = fmt.toUpperCase();
                return (
                  <button
                    key={fmt}
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleDownload(fmt)}
                    title={`Download receipt as ${label}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-[#1C0E05] cursor-pointer disabled:opacity-50"
                  >
                    {isBusy ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : fmt === 'pdf' ? (
                      <FileText className="w-3 h-3 text-rose-700" />
                    ) : (
                      <ImageIcon className="w-3 h-3 text-teal-700" />
                    )}
                    <span>{label}</span>
                    <Download className="w-2.5 h-2.5 text-slate-400" />
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <select
                value={shareFormat}
                onChange={(e) => setShareFormat(e.target.value as ReceiptExportFormat)}
                aria-label="Share format"
                className="h-7 px-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              >
                <option value="pdf">PDF</option>
                <option value="png">PNG</option>
                <option value="jpeg">JPEG</option>
              </select>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleShare()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {busyAction === 'share' ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Share2 className="w-3 h-3" />
                )}
                <span>Share {shareFormat.toUpperCase()}</span>
              </button>
            </div>
          </div>

          {/* WhatsApp / Done / Print Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
            <a
              href={buildWhatsAppReceiptUrl(
                receipt,
                businessName,
                sellerTin || 'N/A',
                currency,
                customerPhone
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[#14532D] text-xs font-semibold whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </a>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-[#2E170A] cursor-pointer"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print 80mm</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
