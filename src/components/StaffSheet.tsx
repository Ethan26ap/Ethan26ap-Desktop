import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Download, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import {
  estimateMonthlyPayroll,
  exportRowsToCSV,
  formatDateShort,
  formatMoney,
  nextUniqueCode,
} from '../lib/formatters';
import {
  LIMITS,
  PAY_FREQUENCIES,
  STAFF_DEPARTMENTS,
  STAFF_STATUSES,
  todayISO,
} from '../lib/validation';
import type { CurrencyCode, PayFrequency, StaffRecord, StaffStatus } from '../types/workbook';
import { AddableSelect } from './AddableSelect';
import {
  FormField,
  inputClass,
  SheetHeader,
  StatusText,
  textareaClass,
} from './FormPrimitives';

interface StaffSheetProps {
  staff: StaffRecord[];
  currency: CurrencyCode;
  onSave: (
    input: Omit<StaffRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    editId?: string
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const makeNextEmp = (existing: StaffRecord[]) =>
  nextUniqueCode(
    existing.map((r) => r.employeeCode),
    'EMP-',
    1,
    2
  );

export const StaffSheet: React.FC<StaffSheetProps> = ({ staff, currency, onSave, onDelete }) => {
  const [formOpen, setFormOpen] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | StaffStatus>('All');

  const [employeeCode, setEmployeeCode] = useState(() => makeNextEmp(staff));
  const [empCodeTouched, setEmpCodeTouched] = useState(false);
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState('');
  const [department, setDepartment] = useState(STAFF_DEPARTMENTS[1]);
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [payRate, setPayRate] = useState('');
  const [payFrequency, setPayFrequency] = useState<PayFrequency>('Monthly');
  const [startDate, setStartDate] = useState(todayISO());
  const [status, setStatus] = useState<StaffStatus>('Active');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!editingId && !empCodeTouched) {
      setEmployeeCode(makeNextEmp(staff));
    }
  }, [staff, editingId, empCodeTouched]);

  const duplicateEmpRow = useMemo(() => {
    const clean = employeeCode.trim().toUpperCase();
    if (!clean) return null;
    return (
      staff.find(
        (s) => s.id !== editingId && (s.employeeCode || '').trim().toUpperCase() === clean
      ) || null
    );
  }, [staff, employeeCode, editingId]);

  const resetForm = (nextRows = staff) => {
    setEditingId(null);
    setEmpCodeTouched(false);
    setEmployeeCode(makeNextEmp(nextRows));
    setFullName('');
    setRole('');
    setDepartment(STAFF_DEPARTMENTS[1]);
    setEmail('');
    setPhone('');
    setPayRate('');
    setPayFrequency('Monthly');
    setStartDate(todayISO());
    setStatus('Active');
    setNotes('');
  };

  const handleEdit = (row: StaffRecord) => {
    setEditingId(row.id);
    setEmpCodeTouched(true);
    setEmployeeCode(row.employeeCode);
    setFullName(row.fullName);
    setRole(row.role);
    setDepartment(row.department);
    setEmail(row.email || '');
    setPhone(row.phone || '');
    setPayRate(String(row.payRate));
    setPayFrequency(row.payFrequency);
    setStartDate(row.startDate || '');
    setStatus(row.status);
    setNotes(row.notes || '');
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !role.trim() || duplicateEmpRow) return;
    setSaving(true);
    try {
      await onSave(
        {
          employeeCode,
          fullName,
          role,
          department,
          email,
          phone,
          payRate: parseFloat(payRate) || 0,
          payFrequency,
          startDate,
          status,
          notes,
        },
        editingId || undefined
      );
      resetForm(editingId ? staff : [{ employeeCode } as StaffRecord, ...staff]);
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staff.filter((s) => {
      if (statusFilter !== 'All' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.employeeCode.toLowerCase().includes(q) ||
        s.fullName.toLowerCase().includes(q) ||
        s.role.toLowerCase().includes(q) ||
        s.department.toLowerCase().includes(q)
      );
    });
  }, [staff, search, statusFilter]);

  const estMonthlyTotal = filtered
    .filter((s) => s.status === 'Active')
    .reduce((sum, s) => sum + estimateMonthlyPayroll(s.payRate, s.payFrequency), 0);

  return (
    <div className="space-y-6">
      <SheetHeader
        title="Team & Payroll Sheet"
        description="Track staff roles, contact records, compensation schedules, and estimated monthly payroll."
        secondaryAction={
          <button
            type="button"
            onClick={() =>
              exportRowsToCSV(
                'team-payroll',
                [
                  { key: 'employeeCode', label: 'Employee ID' },
                  { key: 'fullName', label: 'Full Name' },
                  { key: 'role', label: 'Role' },
                  { key: 'department', label: 'Department' },
                  { key: 'email', label: 'Email' },
                  { key: 'phone', label: 'Phone' },
                  { key: 'payRate', label: 'Pay Rate' },
                  { key: 'payFrequency', label: 'Frequency' },
                  { key: 'startDate', label: 'Start Date' },
                  { key: 'status', label: 'Status' },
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
        primaryActionLabel={formOpen ? 'Hide Form' : 'New Team Member'}
        onPrimaryAction={() => setFormOpen((v) => !v)}
      />

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setFormOpen((v) => !v)}
          className="w-full px-6 py-3.5 flex items-center justify-between text-left bg-slate-50/80 border-b border-slate-200 cursor-pointer"
        >
          <span className="font-display text-sm font-bold text-[#1C0E05]">
            {editingId ? `Editing Staff Member (${employeeCode})` : 'Staff & Payroll Entry Form'}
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
              <FormField label="Employee ID" required>
                <div className="space-y-1">
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.code}
                    value={employeeCode}
                    onChange={(e) => {
                      setEmpCodeTouched(true);
                      setEmployeeCode(e.target.value);
                    }}
                    className={`${inputClass} font-mono ${duplicateEmpRow ? 'border-rose-400 focus:border-rose-500' : ''}`}
                  />
                  {duplicateEmpRow && (
                    <p className="text-[11px] font-medium text-rose-700">
                      Employee ID {duplicateEmpRow.employeeCode} already exists.
                    </p>
                  )}
                </div>
              </FormField>
              <FormField label="Full Name" required>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.name}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Jordan Alvarez"
                  className={inputClass}
                />
              </FormField>
              <FormField label="Job Title / Role" required>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.role}
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="e.g. Operations Manager"
                  className={inputClass}
                />
              </FormField>
              <FormField label="Department" required>
                <AddableSelect
                  value={department}
                  onChange={setDepartment}
                  options={STAFF_DEPARTMENTS}
                  listKey="staff_departments"
                  addPlaceholder="New department..."
                  addTitle="Add new department"
                  maxLength={60}
                  required
                />
              </FormField>

              <FormField label="Email">
                <input
                  type="email"
                  maxLength={LIMITS.email}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className={inputClass}
                />
              </FormField>
              <FormField label="Phone">
                <input
                  type="text"
                  maxLength={LIMITS.phone}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1 (555) 000-0000"
                  className={`${inputClass} font-mono`}
                />
              </FormField>
              <FormField label={`Pay Rate (${currency})`} required>
                <input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={payRate}
                  onChange={(e) => setPayRate(e.target.value)}
                  placeholder="0.00"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </FormField>
              <FormField label="Pay Frequency" required>
                <AddableSelect
                  value={payFrequency}
                  onChange={(val) => setPayFrequency(val as PayFrequency)}
                  options={PAY_FREQUENCIES}
                  listKey="pay_frequencies"
                  addPlaceholder="New pay frequency..."
                  addTitle="Add new pay frequency"
                  maxLength={40}
                  required
                />
              </FormField>

              <FormField label="Start Date">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </FormField>
              <FormField label="Status" required>
                <AddableSelect
                  value={status}
                  onChange={(val) => setStatus(val as StaffStatus)}
                  options={STAFF_STATUSES}
                  listKey="staff_statuses"
                  addPlaceholder="New staff status..."
                  addTitle="Add new staff status"
                  maxLength={40}
                  required
                />
              </FormField>
              <FormField label="Notes (optional)" className="sm:col-span-2">
                <textarea
                  rows={1}
                  maxLength={LIMITS.notes}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Shift, contract type, or remarks"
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
                {saving ? 'Saving...' : editingId ? 'Update Member' : 'Add Team Member'}
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#633A1E] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, role, or department..."
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['All', ...STAFF_STATUSES] as const).map((st) => (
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
              Est. monthly: <span className="font-semibold text-[#1C0E05]">{formatMoney(estMonthlyTotal, currency)}</span>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          {filtered.length > 0 ? (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-[#4E2B16] border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium whitespace-nowrap">ID</th>
                  <th className="py-2.5 px-4 font-medium">Employee</th>
                  <th className="py-2.5 px-4 font-medium">Department</th>
                  <th className="py-2.5 px-4 font-medium">Start Date</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Pay Rate</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Est. / Month</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-xs font-medium text-[#1C0E05] whitespace-nowrap">
                      {row.employeeCode}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-[#1C0E05]">{row.fullName}</div>
                      <div className="text-xs text-[#4E2B16]">{row.role}</div>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#2E170A] whitespace-nowrap">
                      {row.department}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#3E200F] whitespace-nowrap">
                      {formatDateShort(row.startDate)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#2E170A] whitespace-nowrap">
                      {formatMoney(row.payRate, currency)}{' '}
                      <span className="text-[11px] text-[#633A1E]">/{row.payFrequency}</span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                      {formatMoney(estimateMonthlyPayroll(row.payRate, row.payFrequency), currency)}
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
                          <button
                            type="button"
                            onClick={() => handleEdit(row)}
                            aria-label={`Edit ${row.fullName}`}
                            className="p-1.5 rounded-md text-[#633A1E] hover:text-teal-700 hover:bg-teal-50 transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(row.id)}
                            aria-label={`Delete ${row.fullName}`}
                            className="p-1.5 rounded-md text-[#633A1E] hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="p-12 text-center text-sm text-[#4E2B16]">
              {staff.length === 0
                ? 'No staff members added yet. Use the form above to add your team.'
                : 'No team members match your current search or filter.'}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
