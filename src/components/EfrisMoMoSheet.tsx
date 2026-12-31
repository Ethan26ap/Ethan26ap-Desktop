import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, ReceiptText, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import {
  deletePosReceipt,
  fiscalizePosReceipt,
  refundPosReceipt,
  updateMomoPaymentStatus,
} from '../lib/posService';
import {
  exportRowsToCSV,
  formatAmountUG,
  paymentEmoji,
} from '../lib/ugandaPos';
import type {
  BusinessProfile,
  CurrencyCode,
  CustomerCreditRecord,
  InventoryItem,
  PosAccountEntry,
  PosReceipt,
  SaleRecord,
} from '../types/workbook';
import { ThermalReceiptModal } from './ThermalReceiptModal';

interface EfrisMoMoSheetProps {
  ownerId: string;
  profile: BusinessProfile | null;
  receipts: PosReceipt[];
  inventory: InventoryItem[];
  sales: SaleRecord[];
  posAccounts?: PosAccountEntry[];
  customerCredits?: CustomerCreditRecord[];
  currency: CurrencyCode;
  activeOperator: { name: string; canFiscalize: boolean; canRefund: boolean };
  onReceiptUpdated: (
    updated: PosReceipt,
    refundEntry?: PosAccountEntry | null,
    updatedInventory?: InventoryItem[],
    removedSaleIds?: string[],
    removedCreditIds?: string[]
  ) => void;
  onReceiptDeleted?: (
    receiptId: string,
    updatedInventory?: InventoryItem[],
    removedSaleIds?: string[],
    removedAccountIds?: string[],
    removedCreditIds?: string[]
  ) => void;
}

export const EfrisMoMoSheet: React.FC<EfrisMoMoSheetProps> = ({
  ownerId,
  profile,
  receipts,
  inventory,
  sales,
  posAccounts = [],
  customerCredits = [],
  currency,
  activeOperator,
  onReceiptUpdated,
  onReceiptDeleted,
}) => {
  const [subTab, setSubTab] = useState<'efris' | 'momo' | 'readiness'>('efris');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [viewReceipt, setViewReceipt] = useState<PosReceipt | null>(null);
  const [momoFilter, setMomoFilter] = useState<'All' | 'MTN MoMo' | 'Airtel Money'>('All');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const sellerTin = profile?.taxId || 'TIN-1018492034';

  const metrics = useMemo(() => {
    const fiscalized = receipts.filter((r) => r.efrisStatus === 'Fiscalized');
    const pendingEfris = receipts.filter((r) => r.efrisStatus === 'Pending' || r.efrisStatus === 'Failed');
    const vatCollected = receipts
      .filter((r) => r.status !== 'Refunded' && r.status !== 'Voided')
      .reduce((s, r) => s + r.vatAmount, 0);
    const mtnTotal = receipts
      .filter((r) => r.paymentMethod === 'MTN MoMo' && r.status !== 'Refunded')
      .reduce((s, r) => s + r.total, 0);
    const airtelTotal = receipts
      .filter((r) => r.paymentMethod === 'Airtel Money' && r.status !== 'Refunded')
      .reduce((s, r) => s + r.total, 0);
    return {
      fiscalizedCount: fiscalized.length,
      pendingCount: pendingEfris.length,
      vatCollected,
      mtnTotal,
      airtelTotal,
    };
  }, [receipts]);

  const momoReceipts = useMemo(
    () =>
      receipts.filter((r) => {
        const isMomo = r.paymentMethod === 'MTN MoMo' || r.paymentMethod === 'Airtel Money';
        if (!isMomo) return false;
        return momoFilter === 'All' || r.paymentMethod === momoFilter;
      }),
    [receipts, momoFilter]
  );

  const formatErr = (err: unknown, fallback: string) => {
    const raw = err instanceof Error ? err.message : String(err || '');
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed?.error) return parsed.error;
    } catch {
      // plain string
    }
    return raw || fallback;
  };

  const handleFiscalize = async (rec: PosReceipt) => {
    setBusyId(rec.id);
    try {
      const updated = await fiscalizePosReceipt(ownerId, rec, sellerTin);
      onReceiptUpdated(updated);
      setNotice(`EFRIS FDN ${updated.efrisFdn} issued for ${rec.receiptNo} (sandbox).`);
      window.setTimeout(() => setNotice(null), 4000);
    } catch (err) {
      setNotice(formatErr(err, 'Unable to fiscalize receipt.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleAutoFiscalizeAll = async () => {
    const pending = receipts.filter((r) => r.efrisStatus === 'Pending' || r.efrisStatus === 'Failed');
    if (pending.length === 0) {
      setNotice('No pending EFRIS receipts to fiscalize.');
      return;
    }
    setBusyId('bulk');
    try {
      let count = 0;
      for (const rec of pending) {
        const updated = await fiscalizePosReceipt(ownerId, rec, sellerTin);
        onReceiptUpdated(updated);
        count++;
      }
      setNotice(`Successfully auto-fiscalized ${count} pending EFRIS invoice(s).`);
      window.setTimeout(() => setNotice(null), 5000);
    } catch (err) {
      setNotice(formatErr(err, 'Unable to auto-fiscalize pending receipts.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmMomo = async (rec: PosReceipt) => {
    setBusyId(rec.id);
    try {
      const updated = await updateMomoPaymentStatus(ownerId, rec, 'Confirmed', rec.paymentRef);
      onReceiptUpdated(updated);
      setNotice(`${rec.paymentMethod} transaction ${rec.paymentRef} marked Confirmed.`);
      window.setTimeout(() => setNotice(null), 4000);
    } catch (err) {
      setNotice(formatErr(err, 'Unable to confirm Mobile Money payment.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleRefund = async (rec: PosReceipt) => {
    if (!activeOperator.canRefund) {
      setNotice('Current operator role does not have Refund permission. Switch to Owner or Manager.');
      return;
    }
    setBusyId(rec.id);
    try {
      const {
        updatedReceipt,
        refundEntry,
        updatedInventory,
        removedSaleIds,
        removedCreditIds,
        restoredUnits,
        restoredItems,
      } = await refundPosReceipt(
        ownerId,
        rec,
        activeOperator.name,
        `Refund processed by ${activeOperator.name}`,
        inventory,
        sales,
        customerCredits
      );
      onReceiptUpdated(
        updatedReceipt,
        refundEntry,
        updatedInventory,
        removedSaleIds,
        removedCreditIds
      );
      const stockMsg =
        restoredItems > 0
          ? ` — ${restoredUnits} unit(s) across ${restoredItems} item(s) automatically refunded to Inventory & Stock Left recalculated.`
          : removedSaleIds.length > 0
          ? ' — linked sale removed and Stock Left recalculated.'
          : '';
      setNotice(`Receipt ${rec.receiptNo} refunded & EFRIS marked Voided${stockMsg}`);
      window.setTimeout(() => setNotice(null), 5500);
    } catch (err) {
      setNotice(formatErr(err, 'Unable to refund receipt.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (rec: PosReceipt) => {
    setBusyId(rec.id);
    try {
      const {
        updatedInventory,
        removedSaleIds,
        removedAccountIds,
        removedCreditIds,
        restoredUnits,
        restoredItems,
      } = await deletePosReceipt(
        ownerId,
        rec,
        inventory,
        sales,
        posAccounts,
        customerCredits
      );
      setConfirmDeleteId(null);
      onReceiptDeleted?.(
        rec.id,
        updatedInventory,
        removedSaleIds,
        removedAccountIds,
        removedCreditIds
      );
      const stockMsg =
        restoredItems > 0
          ? ` — ${restoredUnits} unit(s) across ${restoredItems} item(s) automatically refunded to Inventory & Stock Left recalculated.`
          : removedSaleIds.length > 0
          ? ' — linked sale removed and Stock Left recalculated.'
          : rec.stockRestored || rec.status === 'Refunded' || rec.status === 'Voided'
          ? ' (stock was already refunded).'
          : '.';
      setNotice(`URA EFRIS invoice ${rec.receiptNo} deleted${stockMsg}`);
      window.setTimeout(() => setNotice(null), 5500);
    } catch (err) {
      setNotice(formatErr(err, 'Unable to delete invoice.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    exportRowsToCSV(
      'uganda-efris-momo-register.csv',
      ['Receipt No', 'Date', 'Customer', 'Buyer TIN', 'Method', 'Phone', 'Ref', 'MoMo Status', 'VAT Mode', 'VAT Amount', 'Total', 'EFRIS Status', 'FDN', 'Verification Code'],
      receipts.map((r) => [
        r.receiptNo,
        r.date,
        r.customerName,
        r.buyerTin,
        r.paymentMethod,
        r.momoPhone,
        r.paymentRef,
        r.momoStatus,
        r.vatMode,
        r.vatAmount,
        r.total,
        r.efrisStatus,
        r.efrisFdn,
        r.efrisVerificationCode,
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="v22-glass-bar flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 rounded-2xl">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#1C0E05]">
            🧾 EFRIS &amp; Mobile Money Hub 📱
          </h1>
          <p className="text-sm text-[#4E2B16] mt-0.5">
            URA EFRIS fiscalized invoices (TIN: <span className="font-mono">{sellerTin}</span>) alongside MTN MoMo &amp; Airtel Money reconciliation. Sandbox mode ready for live API credentials.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#2E170A] cursor-pointer shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Register (.csv)</span>
        </button>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          {notice}
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-[#4E2B16]">🧾 Fiscalized</div>
          <div className="font-mono text-xl font-bold text-[#14532D] tabular-nums mt-1">
            {metrics.fiscalizedCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-[#4E2B16]">⏳ Pending EFRIS</div>
          <div className="font-mono text-xl font-bold text-amber-700 tabular-nums mt-1">
            {metrics.pendingCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-[#4E2B16]">🏛️ 18% VAT Collected</div>
          <div className="font-mono text-xl font-bold text-[#1C0E05] tabular-nums mt-1">
            {formatAmountUG(metrics.vatCollected, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-[#4E2B16]">📱 MTN MoMo Total</div>
          <div className="font-mono text-xl font-bold text-amber-700 tabular-nums mt-1">
            {formatAmountUG(metrics.mtnTotal, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 lg:col-span-1">
          <div className="text-xs text-[#4E2B16]">📲 Airtel Money Total</div>
          <div className="font-mono text-xl font-bold text-rose-700 tabular-nums mt-1">
            {formatAmountUG(metrics.airtelTotal, currency)}
          </div>
        </div>
      </div>

      {/* Sub-view Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('efris')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              subTab === 'efris' ? 'bg-white text-[#1C0E05] shadow-xs' : 'text-[#3E200F] hover:text-[#1C0E05]'
            }`}
          >
            🧾 URA EFRIS Invoices ({receipts.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('momo')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              subTab === 'momo' ? 'bg-white text-[#1C0E05] shadow-xs' : 'text-[#3E200F] hover:text-[#1C0E05]'
            }`}
          >
            📱 Mobile Money Payments ({momoReceipts.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('readiness')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              subTab === 'readiness' ? 'bg-white text-[#1C0E05] shadow-xs' : 'text-[#3E200F] hover:text-[#1C0E05]'
            }`}
          >
            🔐 Live API &amp; Go-Live
          </button>
        </div>

        {subTab === 'momo' && (
          <div className="flex items-center gap-1.5">
            {(['All', 'MTN MoMo', 'Airtel Money'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setMomoFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  momoFilter === f
                    ? 'bg-[#14532D] text-white'
                    : 'bg-white border border-slate-200 text-[#2E170A] hover:bg-slate-50'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Data Table / Readiness View */}
      {subTab === 'readiness' ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <strong>Sandbox / Offline Simulation Mode is active.</strong> No live tax submissions to URA or real Mobile Money charges are triggered. When your merchant credentials are issued, configure them strictly as server-side environment variables (never inside browser code).
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
              <div className="text-sm font-bold text-[#1C0E05]">🧾 URA EFRIS System-to-System</div>
              <p className="text-xs text-[#3E200F] leading-relaxed">
                Issue real Fiscal Document Numbers (FDN), verification codes, and official QR strings via your registered EFRIS device certificate.
              </p>
              <div className="pt-2 border-t border-slate-100 font-mono text-[11px] text-[#2E170A] space-y-1">
                <div>URA_EFRIS_BASE_URL</div>
                <div>URA_EFRIS_TIN</div>
                <div>URA_EFRIS_DEVICE_NO</div>
                <div>URA_EFRIS_CERT_KEY</div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
              <div className="text-sm font-bold text-[#1C0E05]">📱 MTN MoMo Collection API</div>
              <p className="text-xs text-[#3E200F] leading-relaxed">
                Trigger live Request-to-Pay USSD prompts (*165*3#) and receive payment callbacks into your MTN MoMo merchant wallet.
              </p>
              <div className="pt-2 border-t border-slate-100 font-mono text-[11px] text-[#2E170A] space-y-1">
                <div>MTN_MOMO_ENV</div>
                <div>MTN_MOMO_SUBSCRIPTION_KEY</div>
                <div>MTN_MOMO_API_USER</div>
                <div>MTN_MOMO_API_KEY</div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
              <div className="text-sm font-bold text-[#1C0E05]">📲 Airtel Money Uganda API</div>
              <p className="text-xs text-[#3E200F] leading-relaxed">
                Collect customer payments directly to your Airtel Money merchant account (*185*9#) with automatic receipt reference logging.
              </p>
              <div className="pt-2 border-t border-slate-100 font-mono text-[11px] text-[#2E170A] space-y-1">
                <div>AIRTEL_MONEY_ENV</div>
                <div>AIRTEL_MONEY_CLIENT_ID</div>
                <div>AIRTEL_MONEY_CLIENT_SECRET</div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="text-sm font-bold text-[#1C0E05]">✅ Shop Go-Live Checklist</div>
            <ul className="space-y-2 text-xs text-[#2E170A]">
              <li>1. Save your legal business name, Kampala address, phone, and real <strong>URA TIN</strong> in <strong>Business Profile</strong>.</li>
              <li>2. Replace any default sample operator PINs in <strong>👥 User Management</strong> before letting cashiers use the till.</li>
              <li>3. Test printing one <strong>80mm receipt</strong> (or WhatsApp share) and one <strong>Z-Report</strong> in <strong>📊 POS Summary</strong>.</li>
              <li>4. Review your Firestore security rules before sharing the app link broadly; for separate staff phones/laptops, give each staff member their own verified account.</li>
              <li>5. Download the updated Excel workbook (now includes <strong>POS &amp; EFRIS</strong>, <strong>Accounts &amp; Till</strong>, and <strong>Credit &amp; Debtors</strong> sheets) and keep your `.xlsm` backup synced.</li>
            </ul>
          </div>
        </div>
      ) : (
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {subTab === 'efris' && metrics.pendingCount > 0 && (
          <div className="p-4 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-3">
            <div className="text-xs text-amber-900 font-medium">
              You have {metrics.pendingCount} pending EFRIS invoice(s) waiting for URA fiscalization.
            </div>
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() => void handleAutoFiscalizeAll()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyId === 'bulk' ? 'animate-spin' : ''}`} />
              <span>Auto-Fiscalize All Pending</span>
            </button>
          </div>
        )}
        <div className="overflow-x-auto">
          {subTab === 'efris' ? (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[#3E200F]">
                  <th className="py-3 px-4 font-semibold">Receipt</th>
                  <th className="py-3 px-4 font-semibold">Date</th>
                  <th className="py-3 px-4 font-semibold">Customer / TIN</th>
                  <th className="py-3 px-4 font-semibold">FDN / Verification</th>
                  <th className="py-3 px-4 font-semibold">VAT</th>
                  <th className="py-3 px-4 font-semibold text-right">Total</th>
                  <th className="py-3 px-4 font-semibold">EFRIS Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {receipts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-[#4E2B16]">
                      No POS receipts recorded yet. Complete a sale on the POS Checkout terminal.
                    </td>
                  </tr>
                ) : (
                  receipts.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-semibold text-[#1C0E05]">
                        {rec.receiptNo}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#3E200F] tabular-nums whitespace-nowrap">
                        {rec.date}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#1C0E05]">{rec.customerName}</div>
                        <div className="font-mono text-[11px] text-[#4E2B16]">
                          {rec.buyerTin ? `TIN ${rec.buyerTin}` : 'Unregistered Buyer'}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px]">
                        {rec.efrisFdn ? (
                          <div>
                            <div className="font-semibold text-[#14532D]">{rec.efrisFdn}</div>
                            <div className="text-[#4E2B16]">{rec.efrisVerificationCode}</div>
                          </div>
                        ) : (
                          <span className="text-[#633A1E]">Not issued</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                        <div>{formatAmountUG(rec.vatAmount, currency)}</div>
                        <div className="text-[10px] text-[#4E2B16]">{rec.vatMode}</div>
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-right tabular-nums whitespace-nowrap">
                        {formatAmountUG(rec.total, currency)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-medium">
                        <span
                          className={
                            rec.efrisStatus === 'Fiscalized'
                              ? 'text-emerald-700'
                              : rec.efrisStatus === 'Voided'
                              ? 'text-rose-700'
                              : 'text-amber-700'
                          }
                        >
                          {rec.efrisStatus}
                        </span>
                        {rec.stockRestored && (
                          <div className="text-[10px] font-normal text-[#4E2B16]">
                            Stock refunded
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewReceipt(rec)}
                            className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-100 text-[#2E170A] cursor-pointer"
                            title="View 80mm receipt & QR"
                          >
                            <ReceiptText className="w-3.5 h-3.5" />
                          </button>
                          {rec.efrisStatus !== 'Fiscalized' &&
                            rec.status !== 'Refunded' &&
                            rec.status !== 'Voided' && (
                              <button
                                type="button"
                                disabled={busyId === rec.id || !activeOperator.canFiscalize}
                                onClick={() => void handleFiscalize(rec)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#166534] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                              >
                                <RefreshCw className="w-3 h-3" />
                                Fiscalize
                              </button>
                            )}
                          {rec.status !== 'Refunded' && rec.status !== 'Voided' && (
                            <button
                              type="button"
                              disabled={busyId === rec.id}
                              onClick={() => void handleRefund(rec)}
                              title="Refund, Void EFRIS & Refund Stock to Inventory"
                              className="p-1.5 rounded-md border border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {confirmDeleteId === rec.id ? (
                            <span className="inline-flex items-center gap-1 ml-1">
                              <button
                                type="button"
                                disabled={busyId === rec.id}
                                onClick={() => void handleDelete(rec)}
                                className="px-2 py-1 rounded-md bg-rose-600 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                              >
                                Remove
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 rounded-md border border-slate-200 text-[#3E200F] text-[11px] hover:bg-slate-50 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={busyId === rec.id}
                              onClick={() => setConfirmDeleteId(rec.id)}
                              title="Delete EFRIS invoice & refund unreturned stock"
                              className="p-1.5 rounded-md border border-slate-200 text-[#4E2B16] hover:text-rose-700 hover:border-rose-200 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[#3E200F]">
                  <th className="py-3 px-4 font-semibold">Receipt</th>
                  <th className="py-3 px-4 font-semibold">Provider</th>
                  <th className="py-3 px-4 font-semibold">Customer Phone</th>
                  <th className="py-3 px-4 font-semibold">Transaction Ref</th>
                  <th className="py-3 px-4 font-semibold text-right">Amount</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {momoReceipts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-[#4E2B16]">
                      No Mobile Money transactions yet. Select MTN MoMo or Airtel Money at POS Checkout.
                    </td>
                  </tr>
                ) : (
                  momoReceipts.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-semibold text-[#1C0E05]">
                        {rec.receiptNo}
                      </td>
                      <td className="py-3 px-4 font-medium">
                        {paymentEmoji(rec.paymentMethod)} {rec.paymentMethod}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#2E170A]">
                        {rec.momoPhone || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#2E170A]">
                        {rec.paymentRef || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-right tabular-nums">
                        {formatAmountUG(rec.total, currency)}
                      </td>
                      <td className="py-3 px-4 font-medium">
                        <span
                          className={
                            rec.momoStatus === 'Confirmed'
                              ? 'text-emerald-700'
                              : rec.momoStatus === 'Failed'
                              ? 'text-rose-700'
                              : 'text-amber-700'
                          }
                        >
                          {rec.momoStatus}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {rec.momoStatus !== 'Confirmed' ? (
                          <button
                            type="button"
                            disabled={busyId === rec.id}
                            onClick={() => void handleConfirmMomo(rec)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#166534] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Confirm
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setViewReceipt(rec)}
                            className="text-xs font-medium text-teal-700 hover:underline cursor-pointer"
                          >
                            Receipt
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>
      )}

      <ThermalReceiptModal
        receipt={viewReceipt}
        profile={profile}
        currency={currency}
        onClose={() => setViewReceipt(null)}
      />
    </div>
  );
};
