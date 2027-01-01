import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Download, MessageCircle, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import {
  compareChronological,
  exportRowsToCSV,
  formatDateShort,
  formatMoney,
  nextUniqueCode,
} from '../lib/formatters';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
  EXPENSE_STATUSES,
  LIMITS,
  todayISO,
} from '../lib/validation';
import {
  buildCashierSalaryWhatsAppUrl,
  getCashierSalarySlipKey,
  isAutoCashierSalaryExpense,
  isEffectedCashierSalaryExpense,
  resolveCashierRecipients,
} from '../lib/ledgerAutomation';
import type {
  CurrencyCode,
  ExpensePaymentMethod,
  ExpenseRecord,
  ExpenseStatus,
  PosUser,
  StaffRecord,
} from '../types/workbook';
import { AddableSelect } from './AddableSelect';
import {
  FormField,
  inputClass,
  SheetHeader,
  StatusText,
  textareaClass,
} from './FormPrimitives';

interface ExpensesSheetProps {
  expenses: ExpenseRecord[];
  currency: CurrencyCode;
  businessName?: string;
  posUsers?: PosUser[];
  staff?: StaffRecord[];
  sentSalarySlipKeys?: Set<string>;
  onOpenSalaryWhatsApp?: () => void;
  onSave: (
    input: Omit<ExpenseRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    editId?: string
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const makeNextRef = (existing: ExpenseRecord[]) =>
  nextUniqueCode(
    existing.map((r) => r.refNo),
    'EXP-',
    2001,
    4
  );

export const ExpensesSheet: React.FC<ExpensesSheetProps> = ({
  expenses,
  currency,
  businessName = 'Your Business',
  posUsers = [],
  staff = [],
  sentSalarySlipKeys,
  onOpenSalaryWhatsApp,
  onSave,
  onDelete,
}) => {
  const [formOpen, setFormOpen] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ExpenseStatus>('All');

  const [refNo, setRefNo] = useState(() => makeNextRef(expenses));
  const [refTouched, setRefTouched] = useState(false);
  const [date, setDate] = useState(todayISO());
  const [vendor, setVendor] = useState('');
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>('Mobile Money');
  const [status, setStatus] = useState<ExpenseStatus>('Paid');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!editingId && !refTouched) {
      setRefNo(makeNextRef(expenses));
    }
  }, [expenses, editingId, refTouched]);

  const duplicateRefExpense = useMemo(() => {
    const clean = refNo.trim().toUpperCase();
    if (!clean) return null;
    return (
      expenses.find(
        (e) => e.id !== editingId && (e.refNo || '').trim().toUpperCase() === clean
      ) || null
    );
  }, [expenses, refNo, editingId]);

  const resetForm = (nextRows = expenses) => {
    setEditingId(null);
    setRefTouched(false);
    setRefNo(makeNextRef(nextRows));
    setDate(todayISO());
    setVendor('');
    setCategory(EXPENSE_CATEGORIES[0]);
    setDescription('');
    setAmount('');
    setPaymentMethod('Mobile Money');
    setStatus('Paid');
    setNotes('');
  };

  const handleEdit = (row: ExpenseRecord) => {
    setEditingId(row.id);
    setRefTouched(true);
    setRefNo(row.refNo);
    setDate(row.date);
    setVendor(row.vendor);
    setCategory(row.category);
    setDescription(row.description);
    setAmount(String(row.amount));
    setPaymentMethod(row.paymentMethod);
    setStatus(row.status);
    setNotes(row.notes || '');
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendor.trim() || !description.trim() || duplicateRefExpense) return;
    setSaving(true);
    try {
      await onSave(
        {
          refNo,
          date,
          vendor,
          category,
          description,
          amount: parseFloat(amount) || 0,
          paymentMethod,
          status,
          notes,
        },
        editingId || undefined
      );
      resetForm(editingId ? expenses : [{ refNo } as ExpenseRecord, ...expenses]);
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses
      .filter((e) => {
        if (statusFilter !== 'All' && e.status !== statusFilter) return false;
        if (!q) return true;
        return (
          e.refNo.toLowerCase().includes(q) ||
          e.vendor.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => compareChronological(b, a));
  }, [expenses, search, statusFilter]);

  const filteredTotal = filtered.reduce((sum, e) => sum + e.amount, 0);

  const cashierRecipients = useMemo(
    () => resolveCashierRecipients({ posUsers, staff }),
    [posUsers, staff]
  );

  const cashierSalaryStats = useMemo(() => {
    let count = 0;
    let paidTotal = 0;
    let scheduledTotal = 0;
    let pendingWaCount = 0;
    for (const e of expenses) {
      if (!isAutoCashierSalaryExpense(e)) continue;
      count += 1;
      const amt = Number(e.amount) || 0;
      if (e.status === 'Paid') {
        paidTotal += amt;
        if (isEffectedCashierSalaryExpense(e) && sentSalarySlipKeys && !sentSalarySlipKeys.has(getCashierSalarySlipKey(e))) {
          pendingWaCount += 1;
        }
      } else {
        scheduledTotal += amt;
      }
    }
    return { count, paidTotal, scheduledTotal, pendingWaCount, total: paidTotal + scheduledTotal };
  }, [expenses, sentSalarySlipKeys]);

  return (
    <div className="space-y-6">
      <SheetHeader
        title="Expenses & Bills Sheet"
        description="Track vendor bills, rent, utilities, supplies, and operating costs."
        secondaryAction={
          <button
            type="button"
            onClick={() =>
              exportRowsToCSV(
                'expenses-ledger',
                [
                  { key: 'refNo', label: 'Ref No' },
                  { key: 'date', label: 'Date' },
                  { key: 'vendor', label: 'Vendor' },
                  { key: 'category', label: 'Category' },
                  { key: 'description', label: 'Description' },
                  { key: 'amount', label: 'Amount' },
                  { key: 'paymentMethod', label: 'Payment Method' },
                  { key: 'status', label: 'Status' },
                  { key: 'notes', label: 'Notes' },
                ],
                filtered
              )
            }
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-sm font-medium text-[#2E170A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        }
        primaryActionLabel={formOpen ? 'Hide Form' : 'New Expense Entry'}
        onPrimaryAction={() => setFormOpen((v) => !v)}
      />

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setFormOpen((v) => !v)}
          className="w-full px-6 py-3.5 flex items-center justify-between text-left bg-slate-50/80 border-b border-slate-200 cursor-pointer"
        >
          <span className="font-display text-sm font-bold text-[#1C0E05]">
            {editingId ? `Editing Expense (${refNo})` : 'Expense Data Entry Form'}
          </span>
          {formOpen ? (
            <ChevronUp className="w-4 h-4 text-[#4E2B16]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#4E2B16]" />
          )}
        </button>

        {formOpen && (
          <form onSubmit={handleSubmit} className="p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <FormField label="Reference No." required>
                <div className="space-y-1">
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.code}
                    value={refNo}
                    onChange={(e) => {
                      setRefTouched(true);
                      setRefNo(e.target.value);
                    }}
                    className={`${inputClass} font-mono ${duplicateRefExpense ? 'border-rose-400 focus:border-rose-500' : ''}`}
                  />
                  {duplicateRefExpense && (
                    <p className="text-[11px] font-medium text-rose-700">
                      Ref {duplicateRefExpense.refNo} already exists.
                    </p>
                  )}
                </div>
              </FormField>
              <FormField label="Expense Date" required>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </FormField>
              <FormField label="Vendor / Payee" required>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.name}
                  value={vendor}
                  onChange={(e) => setVendor(e.target.value)}
                  placeholder="e.g. Kisenyi Grain Millers"
                  className={inputClass}
                />
              </FormField>
              <FormField label="Category" required>
                <AddableSelect
                  value={category}
                  onChange={setCategory}
                  options={EXPENSE_CATEGORIES}
                  listKey="expense_categories"
                  addPlaceholder="New expense category..."
                  addTitle="Add new expense category"
                  maxLength={LIMITS.category}
                  required
                />
              </FormField>

              <FormField label="Description" required className="sm:col-span-2">
                <input
                  type="text"
                  required
                  maxLength={LIMITS.description}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Maize stock delivery from Masindi"
                  className={inputClass}
                />
              </FormField>
              <FormField label={`Amount (${currency})`} required>
                <input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </FormField>
              <FormField label="Payment Method" required>
                <AddableSelect
                  value={paymentMethod}
                  onChange={(val) => setPaymentMethod(val as ExpensePaymentMethod)}
                  options={EXPENSE_PAYMENT_METHODS}
                  listKey="expense_payment_methods"
                  addPlaceholder="New payment method..."
                  addTitle="Add new payment method"
                  maxLength={40}
                  required
                />
              </FormField>

              <FormField label="Status" required>
                <AddableSelect
                  value={status}
                  onChange={(val) => setStatus(val as ExpenseStatus)}
                  options={EXPENSE_STATUSES}
                  listKey="expense_statuses"
                  addPlaceholder="New status..."
                  addTitle="Add new expense status"
                  maxLength={40}
                  required
                />
              </FormField>
              <FormField label="Notes / Receipt Ref" className="sm:col-span-2 lg:col-span-3">
                <textarea
                  rows={1}
                  maxLength={LIMITS.notes}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional receipt number or cost center"
                  className={textareaClass}
                />
              </FormField>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              {editingId && (
                <button
                  type="button"
                  onClick={() => resetForm()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-[#2E170A] hover:bg-slate-50 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                  Cancel Edit
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {saving ? 'Saving...' : editingId ? 'Update Expense' : 'Add Expense Entry'}
              </button>
            </div>
          </form>
        )}
      </section>

      <div className="px-5 py-3 rounded-xl border border-teal-200/80 bg-teal-50/50 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 text-xs text-[#1C0E05]">
        <div className="space-y-0.5">
          <div>
            <span className="font-semibold text-teal-900">Automatic Cashier Salary (30% of Gross Profit)</span>
            <span className="text-[#3E200F]">
              {' '}— Automatically posted to <span className="font-medium">Wages &amp; Labor</span> on the last day of each month with WhatsApp confirmation upon payment.
            </span>
          </div>
          <div className="text-[11px] text-[#4E2B16]">
            {cashierRecipients.length > 0 ? (
              <>
                WhatsApp recipient:{' '}
                <span className="font-medium text-[#1C0E05]">
                  {cashierRecipients
                    .map((r) => (r.intlPhone ? `${r.name} (+${r.intlPhone})` : `${r.name} (add phone in User Management/Staff)`))
                    .join(', ')}
                </span>
              </>
            ) : (
              'Add an active Cashier in User Management or Staff with a phone number to pre-address WhatsApp salary confirmations.'
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {cashierSalaryStats.count > 0 && (
            <div className="font-mono tabular-nums text-[11px] text-teal-900 whitespace-nowrap">
              {cashierSalaryStats.count} {cashierSalaryStats.count === 1 ? 'month' : 'months'}
              {' · '}Paid: <span className="font-semibold">{formatMoney(cashierSalaryStats.paidTotal, currency)}</span>
              {cashierSalaryStats.scheduledTotal > 0 && (
                <>
                  {' · '}Scheduled: <span className="font-semibold">{formatMoney(cashierSalaryStats.scheduledTotal, currency)}</span>
                </>
              )}
            </div>
          )}
          {onOpenSalaryWhatsApp && cashierSalaryStats.pendingWaCount > 0 && (
            <button
              type="button"
              onClick={onOpenSalaryWhatsApp}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Send {cashierSalaryStats.pendingWaCount} Salary Slip{cashierSalaryStats.pendingWaCount === 1 ? '' : 's'}
            </button>
          )}
        </div>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#633A1E] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ref, vendor, or category..."
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['All', ...EXPENSE_STATUSES] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    statusFilter === st
                      ? 'bg-white text-[#1C0E05] shadow-sm'
                      : 'text-[#3E200F] hover:text-[#1C0E05]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <div className="text-xs text-[#4E2B16] font-mono tabular-nums whitespace-nowrap">
              {filtered.length} rows · <span className="font-semibold text-[#1C0E05]">{formatMoney(filteredTotal, currency)}</span>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          {filtered.length > 0 ? (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-[#4E2B16] border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium whitespace-nowrap">Ref</th>
                  <th className="py-2.5 px-4 font-medium whitespace-nowrap">Date</th>
                  <th className="py-2.5 px-4 font-medium">Vendor</th>
                  <th className="py-2.5 px-4 font-medium">Category</th>
                  <th className="py-2.5 px-4 font-medium">Description</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Amount</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((row) => {
                  const isAutoSalary = isAutoCashierSalaryExpense(row);
                  return (
                  <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-xs font-medium text-[#1C0E05] whitespace-nowrap">
                      <div>{row.refNo}</div>
                      {isAutoSalary && (
                        <div className="font-sans text-[10px] font-medium text-teal-700 mt-0.5">
                          Auto · 30% GP
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#3E200F] whitespace-nowrap">
                      {formatDateShort(row.date)}
                    </td>
                    <td className="py-2.5 px-4 text-[#1C0E05] font-medium whitespace-nowrap">
                      {row.vendor}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#3E200F] whitespace-nowrap">
                      {row.category}
                    </td>
                    <td className="py-2.5 px-4 text-[#3E200F] max-w-[220px] truncate" title={row.notes || row.description}>
                      {row.description}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                      {formatMoney(row.amount, currency)}
                    </td>
                    <td className="py-2.5 px-4">
                      <StatusText status={row.status} />
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      {confirmDeleteId === row.id ? (
                        <span className="inline-flex items-center gap-1.5 text-xs">
                          <button
                            type="button"
                            onClick={async () => {
                              await onDelete(row.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2 py-1 rounded bg-red-600 text-white font-medium hover:bg-red-700 cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 rounded border border-slate-200 text-[#3E200F] hover:bg-slate-50 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          {isEffectedCashierSalaryExpense(row) &&
                            (cashierRecipients.length > 1 && onOpenSalaryWhatsApp ? (
                              <button
                                type="button"
                                onClick={onOpenSalaryWhatsApp}
                                title="Send salary confirmation on WhatsApp to all cashiers"
                                aria-label={`Send ${row.refNo} on WhatsApp`}
                                className="p-1.5 rounded-md text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 transition-colors cursor-pointer"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <a
                                href={buildCashierSalaryWhatsAppUrl(
                                  row,
                                  cashierRecipients[0]?.name || row.vendor,
                                  cashierRecipients[0]?.phone,
                                  businessName,
                                  currency
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Send salary confirmation on WhatsApp"
                                aria-label={`Send ${row.refNo} on WhatsApp`}
                                className="p-1.5 rounded-md text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 transition-colors"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </a>
                            ))}
                          <button
                            type="button"
                            onClick={() => handleEdit(row)}
                            aria-label={`Edit ${row.refNo}`}
                            className="p-1.5 rounded-md text-[#633A1E] hover:text-teal-700 hover:bg-teal-50 transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(row.id)}
                            aria-label={`Delete ${row.refNo}`}
                            className="p-1.5 rounded-md text-[#633A1E] hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="p-12 text-center text-sm text-[#4E2B16]">
              {expenses.length === 0
                ? 'No expenses recorded yet. Fill out the form above to add your first bill.'
                : 'No expenses match your current search or filter.'}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
