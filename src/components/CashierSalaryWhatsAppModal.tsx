import React, { useState } from 'react';
import { Check, Copy, ExternalLink, MessageCircle, X } from 'lucide-react';
import { formatDateShort, formatMoney } from '../lib/formatters';
import {
  buildCashierSalaryWhatsAppMessage,
  buildCashierSalaryWhatsAppUrl,
  getCashierSalarySlipKey,
  type CashierRecipient,
} from '../lib/ledgerAutomation';
import type { CurrencyCode, ExpenseRecord } from '../types/workbook';

interface CashierSalaryWhatsAppModalProps {
  open: boolean;
  onClose: () => void;
  slips: ExpenseRecord[];
  recipients: CashierRecipient[];
  businessName: string;
  currency: CurrencyCode;
  statusNote?: string | null;
  onMarkSent: (slipKey: string) => void;
  onMarkAllSent: (slipKeys: string[]) => void;
}

export const CashierSalaryWhatsAppModal: React.FC<CashierSalaryWhatsAppModalProps> = ({
  open,
  onClose,
  slips,
  recipients,
  businessName,
  currency,
  statusNote,
  onMarkSent,
  onMarkAllSent,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (!open) return null;

  const effectiveRecipients: CashierRecipient[] =
    recipients.length > 0
      ? recipients
      : [{ name: slips[0]?.vendor || 'Cashier', phone: '', intlPhone: '', source: 'staff' }];

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 2200);
    } catch {
      // Clipboard may be blocked in restricted contexts
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 bg-[#0F172A] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <MessageCircle className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold truncate">
                WhatsApp Cashier Salary Confirmation
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Ready-to-send salary payment confirmation for effected month-end payroll
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close salary WhatsApp dialog"
            className="p-1.5 rounded-lg text-slate-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 max-h-[68vh] overflow-y-auto space-y-4">
          {statusNote && (
            <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              {statusNote}
            </div>
          )}

          {recipients.every((r) => !r.intlPhone) && (
            <div className="px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-[#3E200F]">
              No phone number is saved for your cashier yet. Add one in{' '}
              <span className="font-semibold">User Management</span> (Cashier role) or{' '}
              <span className="font-semibold">Staff</span> so messages pre-address directly on WhatsApp.
            </div>
          )}

          {slips.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#4E2B16]">
              All effected cashier salary WhatsApp confirmations have been sent.
            </div>
          ) : (
            slips.map((slip) => {
              const slipKey = getCashierSalarySlipKey(slip);
              return (
                <div
                  key={slipKey}
                  className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                >
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-[#1C0E05] font-mono">
                        {slip.refNo}
                        <span className="ml-2 font-sans text-xs font-medium text-[#4E2B16]">
                          Paid {formatDateShort(slip.date)}
                        </span>
                      </div>
                      <div className="text-xs text-[#3E200F] mt-0.5">{slip.description}</div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-sm font-bold text-[#0F766E]">
                        {formatMoney(slip.amount, currency)}
                      </div>
                      <div className="text-[11px] text-[#4E2B16]">{slip.paymentMethod}</div>
                    </div>
                  </div>

                  <div className="p-4 space-y-3">
                    {effectiveRecipients.map((recipient) => {
                      const actionKey = `${slipKey}:${recipient.name}`;
                      const message = buildCashierSalaryWhatsAppMessage(
                        slip,
                        recipient.name,
                        businessName,
                        currency
                      );
                      const waUrl = buildCashierSalaryWhatsAppUrl(
                        slip,
                        recipient.name,
                        recipient.phone,
                        businessName,
                        currency
                      );
                      return (
                        <div
                          key={actionKey}
                          className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-3 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs">
                              <span className="font-semibold text-[#1C0E05]">{recipient.name}</span>
                              <span className="ml-2 font-mono text-[#4E2B16]">
                                {recipient.intlPhone ? `+${recipient.intlPhone}` : 'No phone saved'}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleCopy(actionKey, message)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-[#2E170A] cursor-pointer"
                              >
                                {copiedKey === actionKey ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    Copy
                                  </>
                                )}
                              </button>
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                Send on WhatsApp
                                <ExternalLink className="w-3 h-3 opacity-85" />
                              </a>
                            </div>
                          </div>
                          <pre className="whitespace-pre-wrap font-sans text-[11px] leading-relaxed text-[#3E200F] bg-white border border-slate-200/70 rounded-md p-2.5">
                            {message}
                          </pre>
                        </div>
                      );
                    })}

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => onMarkSent(slipKey)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-200 bg-teal-50/70 hover:bg-teal-100/70 text-teal-900 text-xs font-semibold cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Mark as Sent
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-[#4E2B16]">
            {slips.length} {slips.length === 1 ? 'payment slip' : 'payment slips'} pending confirmation
          </div>
          <div className="flex items-center gap-2">
            {slips.length > 1 && (
              <button
                type="button"
                onClick={() => onMarkAllSent(slips.map((s) => getCashierSalarySlipKey(s)))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-[#2E170A] cursor-pointer"
              >
                Mark All Sent
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
