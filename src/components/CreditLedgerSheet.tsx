import React, { useMemo, useState } from 'react';
import { Download, MessageCircle, Plus, Trash2 } from 'lucide-react';
import {
  createManualCreditRecord,
  deleteCreditRecord,
  recordCreditRepayment,
} from '../lib/posService';
import {
  buildWhatsAppCreditReminderUrl,
  exportRowsToCSV,
  formatAmountUG,
  POS_ACCOUNTS,
} from '../lib/ugandaPos';
import { localISODate, nextUniqueCode } from '../lib/formatters';
import { todayISO } from '../lib/validation';
import type {
  BusinessProfile,
  CurrencyCode,
  CustomerCreditRecord,
  CustomerRecord,
  PosAccountEntry,
  PosAccountType,
  PosReceipt,
  SaleRecord,
} from '../types/workbook';
import { AddableSelect } from './AddableSelect';
import { FormField, inputClass } from './FormPrimitives';

interface CreditLedgerSheetProps {
  ownerId: string;
  hasProfile: boolean;
  profile: BusinessProfile | null;
  credits: CustomerCreditRecord[];
  customers: CustomerRecord[];
  sales?: SaleRecord[];
  posReceipts?: PosReceipt[];
  currency: CurrencyCode;
  operatorName: string;
  onCreditAdded: (record: CustomerCreditRecord, createdProfile: BusinessProfile | null) => void;
  onRepaymentRecorded: (
    updatedCredit: CustomerCreditRecord,
    accountEntry: PosAccountEntry,
    updatedSales?: SaleRecord[],
    updatedReceipt?: PosReceipt | null
  ) => void;
  onCreditDeleted: (id: string) => void;
}

export const CreditLedgerSheet: React.FC<CreditLedgerSheetProps> = ({
  ownerId,
  hasProfile,
  profile,
  credits,
  customers,
  sales = [],
  posReceipts = [],
  currency,
  operatorName,
  onCreditAdded,
  onRepaymentRecorded,
  onCreditDeleted,
}) => {
  const [filter, setFilter] = useState<'All' | 'Open' | 'Overdue' | 'Paid'>('All');
  const [showAdd, setShowAdd] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customCustomerMode, setCustomCustomerMode] = useState(false);
  const [customerPhone, setCustomerPhone] = useState('');
  const [itemsSummary, setItemsSummary] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return localISODate(d);
  });
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [repayTarget, setRepayTarget] = useState<CustomerCreditRecord | null>(null);
  const [repayAmount, setRepayAmount] = useState('');
  const [repayAccount, setRepayAccount] = useState<PosAccountType>('Cash Drawer');
  const [repayRef, setRepayRef] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const businessName = profile?.businessName || 'Ethan Grain & Produce Store';
  const today = todayISO();

  const getCustomerLabel = (c: CustomerRecord) => (c.company || c.name).trim();
  const CUSTOM_CUSTOMER_OPTION = '__custom_customer__';

  const customerOptions = useMemo(
    () =>
      [...customers]
        .filter((c) => (c.company || c.name).trim().length > 0)
        .sort((a, b) => (a.company || a.name).localeCompare(b.company || b.name)),
    [customers]
  );

  const selectedCustomer = useMemo(
    () =>
      customerOptions.find(
        (c) => (c.company || c.name).trim().toLowerCase() === customerName.trim().toLowerCase()
      ) ?? null,
    [customerOptions, customerName]
  );

  const handleSelectCustomer = (value: string) => {
    if (value === CUSTOM_CUSTOMER_OPTION) {
      setCustomCustomerMode(true);
      if (selectedCustomer) {
        setCustomerName('');
        setCustomerPhone('');
      }
      return;
    }
    setCustomCustomerMode(false);
    setCustomerName(value);
    const found = customerOptions.find((c) => getCustomerLabel(c) === value);
    setCustomerPhone(found?.phone || '');
  };

  const decoratedCredits = useMemo(
    () =>
      credits.map((c) => ({
        ...c,
        effectiveStatus:
          c.balance > 0.01 && c.dueDate && c.dueDate < today ? ('Overdue' as const) : c.status,
      })),
    [credits, today]
  );

  const filtered = useMemo(() => {
    if (filter === 'All') return decoratedCredits;
    if (filter === 'Open') return decoratedCredits.filter((c) => c.balance > 0.01);
    if (filter === 'Overdue') return decoratedCredits.filter((c) => c.effectiveStatus === 'Overdue');
    return decoratedCredits.filter((c) => c.balance <= 0.01);
  }, [decoratedCredits, filter]);

  const metrics = useMemo(() => {
    const outstanding = decoratedCredits.reduce((s, c) => s + c.balance, 0);
    const overdue = decoratedCredits
      .filter((c) => c.effectiveStatus === 'Overdue')
      .reduce((s, c) => s + c.balance, 0);
    const collected = decoratedCredits.reduce((s, c) => s + c.paidAmount, 0);
    const openCount = decoratedCredits.filter((c) => c.balance > 0.01).length;
    return { outstanding, overdue, collected, openCount };
  }, [decoratedCredits]);

  const handleAddManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amountInput);
    if (!customerName.trim() || !amt || amt <= 0) return;
    setSaving(true);
    try {
      const existingRefs = credits.map((c) => c.creditRef);
      const { record, createdProfile } = await createManualCreditRecord(
        ownerId,
        hasProfile,
        {
          creditRef: nextUniqueCode(existingRefs, 'CR-', 1001, 4),
          date: today,
          dueDate,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          itemsSummary: itemsSummary.trim() || 'Store credit balance',
          originalAmount: amt,
          notes: notes.trim(),
        },
        existingRefs
      );
      onCreditAdded(record, createdProfile);
      setCustomerName('');
      setCustomCustomerMode(false);
      setCustomerPhone('');
      setItemsSummary('');
      setAmountInput('');
      setNotes('');
      setShowAdd(false);
      setNotice(`Added credit balance for ${record.customerName} (${formatAmountUG(record.originalAmount, currency)}).`);
      window.setTimeout(() => setNotice(null), 4000);
    } finally {
      setSaving(false);
    }
  };

  const handleRepaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repayTarget) return;
    const pay = Math.min(Number(repayAmount) || 0, repayTarget.balance);
    if (pay <= 0) return;
    setBusyId(repayTarget.id);
    try {
      const { updatedCredit, accountEntry, updatedSales, updatedReceipt } = await recordCreditRepayment(
        ownerId,
        repayTarget,
        pay,
        repayAccount,
        operatorName,
        repayRef.trim(),
        { sales, receipts: posReceipts }
      );
      onRepaymentRecorded(updatedCredit, accountEntry, updatedSales, updatedReceipt);
      setNotice(
        updatedSales.length > 0
          ? `Recorded repayment of ${formatAmountUG(pay, currency)} into ${repayAccount} — ${updatedSales.length} linked sale item${updatedSales.length === 1 ? '' : 's'} recalculated.`
          : `Recorded repayment of ${formatAmountUG(pay, currency)} into ${repayAccount}.`
      );
      setRepayTarget(null);
      setRepayAmount('');
      setRepayRef('');
      window.setTimeout(() => setNotice(null), 4000);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await deleteCreditRecord(ownerId, id);
      onCreditDeleted(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    exportRowsToCSV(
      `credit-debtors-${today}.csv`,
      ['Ref', 'Date', 'Due Date', 'Customer', 'Phone', 'Receipt', 'Original', 'Paid', 'Balance', 'Status'],
      decoratedCredits.map((c) => [
        c.creditRef,
        c.date,
        c.dueDate,
        c.customerName,
        c.customerPhone,
        c.receiptNo,
        c.originalAmount,
        c.paidAmount,
        c.balance,
        c.effectiveStatus,
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="v22-glass-bar flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 rounded-2xl">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#1C0E05]">
            📒 Credit &amp; Debtors Ledger
          </h1>
          <p className="text-sm text-[#4E2B16] mt-0.5">
            Track customer credit balances (*ekyapa*), record partial or full repayments straight into your till or Mobile Money wallet, and send WhatsApp reminders.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#2E170A] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Credit Entry</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          {notice}
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-[#4E2B16]">Outstanding Credit</div>
          <div className="font-mono text-xl font-bold text-[#1C0E05] tabular-nums mt-1">
            {formatAmountUG(metrics.outstanding, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-[#4E2B16]">Overdue Balances</div>
          <div className="font-mono text-xl font-bold text-rose-700 tabular-nums mt-1">
            {formatAmountUG(metrics.overdue, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-[#4E2B16]">Total Recovered</div>
          <div className="font-mono text-xl font-bold text-[#14532D] tabular-nums mt-1">
            {formatAmountUG(metrics.collected, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-[#4E2B16]">Active Debtors</div>
          <div className="font-mono text-xl font-bold text-amber-700 tabular-nums mt-1">
            {metrics.openCount}
          </div>
        </div>
      </div>

      {/* Add Manual Credit Form */}
      {showAdd && (
        <form
          onSubmit={(e) => void handleAddManual(e)}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="text-sm font-bold text-[#1C0E05]">New Customer Credit Balance</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <FormField label="Customer Name" required>
              {customerOptions.length > 0 ? (
                <div className="space-y-1.5">
                  <AddableSelect
                    required
                    value={
                      customCustomerMode
                        ? customerName
                        : selectedCustomer
                          ? getCustomerLabel(selectedCustomer)
                          : customerName
                    }
                    onChange={(val) => handleSelectCustomer(val)}
                    onAddCustom={(val) => {
                      setCustomCustomerMode(true);
                      setCustomerName(val);
                    }}
                    options={customerOptions.map((c) => {
                      const label = getCustomerLabel(c);
                      return {
                        value: label,
                        label: `${label}${c.phone ? ` — ${c.phone}` : ''}`,
                      };
                    })}
                    listKey="sale_customers"
                    placeholderOption="Select customer from Customers..."
                    addPlaceholder="e.g. Kalerwe Fresh Kitchen"
                    addTitle="Add new customer"
                    maxLength={120}
                    trailingOptions={[
                      { value: CUSTOM_CUSTOMER_OPTION, label: 'Other / Unlisted Customer...' },
                    ]}
                  />
                  {customCustomerMode && (
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g. Kalerwe Fresh Kitchen"
                      className={inputClass}
                    />
                  )}
                  {selectedCustomer && (
                    <p className="text-[11px] font-medium text-teal-700">
                      Linked from Customers sheet
                      {selectedCustomer.segment ? ` · ${selectedCustomer.segment}` : ''}
                    </p>
                  )}
                </div>
              ) : (
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Kalerwe Fresh Kitchen"
                  className={inputClass}
                />
              )}
            </FormField>
            <FormField label="Phone (WhatsApp)">
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="0772 123 456"
                className={`${inputClass} font-mono`}
              />
            </FormField>
            <FormField label={`Amount Owed (${currency})`} required>
              <input
                type="number"
                min={1}
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </FormField>
            <FormField label="Due Date">
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={inputClass}
              />
            </FormField>
            <FormField label="Items / Description">
              <input
                type="text"
                value={itemsSummary}
                onChange={(e) => setItemsSummary(e.target.value)}
                placeholder="e.g. 2 bags Super Rice"
                className={inputClass}
              />
            </FormField>
            <FormField label="Notes">
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Agreed payment terms"
                className={inputClass}
              />
            </FormField>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-[#3E200F] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-[#166534] hover:bg-[#14532D] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Credit Entry'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(['All', 'Open', 'Overdue', 'Paid'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              filter === f
                ? 'bg-[#14532D] text-white'
                : 'bg-white border border-slate-200 text-[#2E170A] hover:bg-slate-50'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[#3E200F]">
                <th className="py-3 px-4 font-semibold">Ref / Date</th>
                <th className="py-3 px-4 font-semibold">Customer</th>
                <th className="py-3 px-4 font-semibold">Items</th>
                <th className="py-3 px-4 font-semibold">Due Date</th>
                <th className="py-3 px-4 font-semibold text-right">Original</th>
                <th className="py-3 px-4 font-semibold text-right">Paid</th>
                <th className="py-3 px-4 font-semibold text-right">Balance</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-[#4E2B16]">
                    No credit entries in this view. Select <strong>Credit</strong> at POS Checkout or click <strong>Add Credit Entry</strong>.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[#1C0E05]">{c.creditRef}</div>
                      <div className="font-mono text-[11px] text-[#4E2B16]">{c.date}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#1C0E05]">{c.customerName}</div>
                      {c.customerPhone && (
                        <div className="font-mono text-[11px] text-[#4E2B16]">{c.customerPhone}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 max-w-[200px] truncate text-[#3E200F]" title={c.itemsSummary}>
                      {c.itemsSummary}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap text-[#3E200F]">
                      {c.dueDate || '—'}
                    </td>
                    <td className="py-3 px-4 font-mono text-right tabular-nums whitespace-nowrap">
                      {formatAmountUG(c.originalAmount, currency)}
                    </td>
                    <td className="py-3 px-4 font-mono text-right tabular-nums whitespace-nowrap text-emerald-700">
                      {formatAmountUG(c.paidAmount, currency)}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-right tabular-nums whitespace-nowrap text-[#1C0E05]">
                      {formatAmountUG(c.balance, currency)}
                    </td>
                    <td className="py-3 px-4 font-medium whitespace-nowrap">
                      <span
                        className={
                          c.effectiveStatus === 'Paid'
                            ? 'text-emerald-700'
                            : c.effectiveStatus === 'Overdue'
                            ? 'text-rose-700'
                            : 'text-amber-700'
                        }
                      >
                        {c.effectiveStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {c.balance > 0.01 && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setRepayTarget(c);
                                setRepayAmount(String(Math.round(c.balance)));
                                setRepayRef('');
                              }}
                              className="px-2.5 py-1 rounded-md bg-[#166534] hover:bg-[#14532D] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Record Pay
                            </button>
                            <a
                              href={buildWhatsAppCreditReminderUrl(c, businessName, currency)}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Send WhatsApp balance reminder"
                              className="p-1.5 rounded-md border border-emerald-200 text-[#14532D] hover:bg-emerald-50"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => void handleDelete(c.id)}
                          title="Delete record"
                          className="p-1.5 rounded-md text-[#633A1E] hover:text-rose-600 cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Repayment Modal */}
      {repayTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setRepayTarget(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#14532D] px-5 py-3.5 text-white text-sm font-bold">
              Record Credit Repayment · {repayTarget.creditRef}
            </div>
            <form onSubmit={(e) => void handleRepaySubmit(e)} className="p-5 space-y-3.5">
              <div className="text-xs text-[#3E200F]">
                Customer: <strong className="text-[#1C0E05]">{repayTarget.customerName}</strong>
                <br />
                Remaining balance:{' '}
                <strong className="font-mono text-[#14532D]">
                  {formatAmountUG(repayTarget.balance, currency)}
                </strong>
              </div>
              <FormField label={`Payment Amount (${currency})`} required>
                <input
                  type="number"
                  min={1}
                  max={repayTarget.balance}
                  required
                  value={repayAmount}
                  onChange={(e) => setRepayAmount(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </FormField>
              <FormField label="Receive Into Account" required>
                <AddableSelect
                  value={repayAccount}
                  onChange={(val) => setRepayAccount(val as PosAccountType)}
                  options={POS_ACCOUNTS.map((a) => ({ value: a.name, label: `${a.emoji} ${a.name}` }))}
                  listKey="pos_accounts"
                  addPlaceholder="New account / wallet..."
                  addTitle="Add new account"
                  maxLength={60}
                  required
                />
              </FormField>
              <FormField label="Reference (optional)">
                <input
                  type="text"
                  value={repayRef}
                  onChange={(e) => setRepayRef(e.target.value)}
                  placeholder="MoMo ref or cash receipt #"
                  className={`${inputClass} font-mono`}
                />
              </FormField>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRepayTarget(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-[#3E200F] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === repayTarget.id}
                  className="px-4 py-2 rounded-lg bg-[#166534] hover:bg-[#14532D] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {busyId === repayTarget.id ? 'Saving...' : 'Confirm Repayment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
