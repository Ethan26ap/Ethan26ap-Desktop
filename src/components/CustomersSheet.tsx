import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Download, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { exportRowsToCSV, formatMoney, nextUniqueCode } from '../lib/formatters';
import { MARKETING_SOURCES } from '../lib/marketingEngine';
import { CUSTOMER_SEGMENTS, CUSTOMER_STATUSES, LIMITS } from '../lib/validation';
import type {
  CurrencyCode,
  CustomerRecord,
  CustomerSegment,
  CustomerStatus,
  SaleRecord,
} from '../types/workbook';
import { AddableSelect } from './AddableSelect';
import {
  FormField,
  inputClass,
  SheetHeader,
  StatusText,
  textareaClass,
} from './FormPrimitives';

interface CustomersSheetProps {
  customers: CustomerRecord[];
  sales: SaleRecord[];
  currency: CurrencyCode;
  onSave: (
    input: Omit<CustomerRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    editId?: string
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const makeNextCode = (existing: CustomerRecord[]) =>
  nextUniqueCode(
    existing.map((r) => r.code),
    'CUS-',
    1,
    3
  );

export const CustomersSheet: React.FC<CustomersSheetProps> = ({
  customers,
  sales,
  currency,
  onSave,
  onDelete,
}) => {
  const [formOpen, setFormOpen] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | CustomerStatus>('All');

  const [code, setCode] = useState(() => makeNextCode(customers));
  const [codeTouched, setCodeTouched] = useState(false);
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [segment, setSegment] = useState<CustomerSegment>('SMB');
  const [status, setStatus] = useState<CustomerStatus>('Active');
  const [marketingSource, setMarketingSource] = useState('');
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [marketingOptInDate, setMarketingOptInDate] = useState('');
  const [marketingOptOutDate, setMarketingOptOutDate] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!editingId && !codeTouched) {
      setCode(makeNextCode(customers));
    }
  }, [customers, editingId, codeTouched]);

  const duplicateCodeCustomer = useMemo(() => {
    const clean = code.trim().toUpperCase();
    if (!clean) return null;
    return (
      customers.find(
        (c) => c.id !== editingId && (c.code || '').trim().toUpperCase() === clean
      ) || null
    );
  }, [customers, code, editingId]);

  const salesByCustomer = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sales) {
      const k = s.customerName.trim().toLowerCase();
      map.set(k, (map.get(k) || 0) + s.total);
    }
    return map;
  }, [sales]);

  const getCustomerLifetime = (c: CustomerRecord) => {
    const byCompany = c.company ? salesByCustomer.get(c.company.trim().toLowerCase()) || 0 : 0;
    const byName = salesByCustomer.get(c.name.trim().toLowerCase()) || 0;
    return byCompany || byName;
  };

  const resetForm = (nextRows = customers) => {
    setEditingId(null);
    setCodeTouched(false);
    setCode(makeNextCode(nextRows));
    setName('');
    setCompany('');
    setEmail('');
    setPhone('');
    setLocation('');
    setSegment('SMB');
    setStatus('Active');
    setMarketingSource('');
    setMarketingOptIn(false);
    setMarketingOptInDate('');
    setMarketingOptOutDate('');
    setNotes('');
  };

  const handleEdit = (row: CustomerRecord) => {
    setEditingId(row.id);
    setCodeTouched(true);
    setCode(row.code);
    setName(row.name);
    setCompany(row.company || '');
    setEmail(row.email || '');
    setPhone(row.phone || '');
    setLocation(row.location || '');
    setSegment(row.segment);
    setStatus(row.status);
    setMarketingSource(row.marketingSource || '');
    setMarketingOptIn(Boolean(row.marketingOptIn) && !row.marketingOptOutDate);
    setMarketingOptInDate(row.marketingOptInDate || '');
    setMarketingOptOutDate(row.marketingOptOutDate || '');
    setNotes(row.notes || '');
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || duplicateCodeCustomer) return;
    setSaving(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      await onSave(
        {
          code,
          name,
          company,
          email,
          phone,
          location,
          segment,
          status,
          notes,
          marketingSource: marketingSource.trim(),
          marketingOptIn,
          marketingOptInDate: marketingOptIn ? (marketingOptInDate || today) : marketingOptInDate,
          marketingOptOutDate: marketingOptIn ? '' : marketingOptOutDate,
        },
        editingId || undefined
      );
      resetForm(editingId ? customers : [{ code } as CustomerRecord, ...customers]);
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        (c.company || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.location || '').toLowerCase().includes(q)
      );
    });
  }, [customers, search, statusFilter]);

  return (
    <div className="space-y-6">
      <SheetHeader
        title="Customers & Clients Sheet"
        description="Maintain your client directory with contact details and linked revenue from the Sales sheet."
        secondaryAction={
          <button
            type="button"
            onClick={() =>
              exportRowsToCSV(
                'customers-directory',
                [
                  { key: 'code', label: 'Customer ID' },
                  { key: 'name', label: 'Contact Name' },
                  { key: 'company', label: 'Company' },
                  { key: 'email', label: 'Email' },
                  { key: 'phone', label: 'Phone' },
                  { key: 'location', label: 'Location' },
                  { key: 'segment', label: 'Segment' },
                  { key: 'marketingSource', label: 'How Heard' },
                  { key: 'marketingOptIn', label: 'Offers Opt-In' },
                  { key: 'marketingOptOutDate', label: 'Opt-Out Date' },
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
        primaryActionLabel={formOpen ? 'Hide Form' : 'New Customer'}
        onPrimaryAction={() => setFormOpen((v) => !v)}
      />

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setFormOpen((v) => !v)}
          className="w-full px-6 py-3.5 flex items-center justify-between text-left bg-slate-50/80 border-b border-slate-200 cursor-pointer"
        >
          <span className="font-display text-sm font-bold text-[#1C0E05]">
            {editingId ? `Editing Customer (${code})` : 'Customer Data Entry Form'}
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
              <FormField label="Customer ID" required>
                <div className="space-y-1">
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.code}
                    value={code}
                    onChange={(e) => {
                      setCodeTouched(true);
                      setCode(e.target.value);
                    }}
                    className={`${inputClass} font-mono ${duplicateCodeCustomer ? 'border-rose-400 focus:border-rose-500' : ''}`}
                  />
                  {duplicateCodeCustomer && (
                    <p className="text-[11px] font-medium text-rose-700">
                      Customer ID {duplicateCodeCustomer.code} already exists.
                    </p>
                  )}
                </div>
              </FormField>
              <FormField label="Contact Name" required>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.name}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Marcus Chen"
                  className={inputClass}
                />
              </FormField>
              <FormField label="Company / Organization">
                <input
                  type="text"
                  maxLength={LIMITS.name}
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="e.g. Northbridge Logistics"
                  className={inputClass}
                />
              </FormField>
              <FormField label="Location / City">
                <input
                  type="text"
                  maxLength={LIMITS.location}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Tacoma, WA"
                  className={inputClass}
                />
              </FormField>

              <FormField label="Email">
                <input
                  type="email"
                  maxLength={LIMITS.email}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="contact@company.com"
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
              <FormField label="Segment" required>
                <AddableSelect
                  value={segment}
                  onChange={(val) => setSegment(val as CustomerSegment)}
                  options={CUSTOMER_SEGMENTS}
                  listKey="customer_segments"
                  addPlaceholder="New customer segment..."
                  addTitle="Add new segment"
                  maxLength={40}
                  required
                />
              </FormField>
              <FormField label="Status" required>
                <AddableSelect
                  value={status}
                  onChange={(val) => setStatus(val as CustomerStatus)}
                  options={CUSTOMER_STATUSES}
                  listKey="customer_statuses"
                  addPlaceholder="New status..."
                  addTitle="Add new customer status"
                  maxLength={40}
                  required
                />
              </FormField>

              <FormField label="How did they hear about us?" className="sm:col-span-2 lg:col-span-2">
                <AddableSelect
                  value={marketingSource}
                  onChange={setMarketingSource}
                  options={['', ...MARKETING_SOURCES]}
                  listKey="marketing_sources"
                  addPlaceholder="New channel..."
                  addTitle="Add referral channel"
                  maxLength={80}
                />
              </FormField>

              <FormField label="Promotional Offer Consent" className="sm:col-span-2 lg:col-span-2">
                <div className="h-[42px] px-3 rounded-lg border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2 text-xs">
                  <label className="inline-flex items-center gap-2 text-[#1C0E05] font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={marketingOptIn}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setMarketingOptIn(checked);
                        if (checked) {
                          setMarketingOptInDate((d) => d || new Date().toISOString().slice(0, 10));
                          setMarketingOptOutDate('');
                        } else if (editingId) {
                          setMarketingOptOutDate(new Date().toISOString().slice(0, 10));
                        }
                      }}
                      className="rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
                    />
                    <span>Agreed to receive offers</span>
                  </label>
                  {marketingOptOutDate && (
                    <span className="text-red-700 font-medium whitespace-nowrap">
                      Opted out {marketingOptOutDate}
                    </span>
                  )}
                </div>
              </FormField>

              <FormField label="Notes (optional)" className="sm:col-span-2 lg:col-span-4">
                <textarea
                  rows={1}
                  maxLength={LIMITS.notes}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Billing preferences or account notes"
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
                {saving ? 'Saving...' : editingId ? 'Update Customer' : 'Add Customer'}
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
              placeholder="Search name, company, email, or city..."
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['All', ...CUSTOMER_STATUSES] as const).map((st) => (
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
              {filtered.length} clients
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          {filtered.length > 0 ? (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-[#4E2B16] border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium whitespace-nowrap">ID</th>
                  <th className="py-2.5 px-4 font-medium">Contact &amp; Company</th>
                  <th className="py-2.5 px-4 font-medium">Email / Phone</th>
                  <th className="py-2.5 px-4 font-medium">Location</th>
                  <th className="py-2.5 px-4 font-medium">Segment</th>
                  <th className="py-2.5 px-4 font-medium whitespace-nowrap">Channel / Offers</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Linked Sales</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-xs font-medium text-[#1C0E05] whitespace-nowrap">
                      {row.code}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-[#1C0E05]">{row.name}</div>
                      {row.company && <div className="text-xs text-[#4E2B16]">{row.company}</div>}
                    </td>
                    <td className="py-2.5 px-4 text-xs">
                      <div className="text-[#2E170A]">{row.email || '—'}</div>
                      {row.phone && <div className="font-mono text-[#633A1E] mt-0.5">{row.phone}</div>}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#3E200F] whitespace-nowrap">
                      {row.location || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#2E170A] whitespace-nowrap">
                      {row.segment}
                    </td>
                    <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                      <div className="text-[#1C0E05]">{row.marketingSource || 'Not recorded'}</div>
                      {row.marketingOptOutDate ? (
                        <div className="text-[11px] text-red-700">Opted out</div>
                      ) : row.marketingOptIn ? (
                        <div className="text-[11px] text-emerald-700 font-medium">Offers OK</div>
                      ) : (
                        <div className="text-[11px] text-slate-500">No consent</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                      {formatMoney(getCustomerLifetime(row), currency)}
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
                            aria-label={`Edit ${row.name}`}
                            className="p-1.5 rounded-md text-[#633A1E] hover:text-teal-700 hover:bg-teal-50 transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(row.id)}
                            aria-label={`Delete ${row.name}`}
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
              {customers.length === 0
                ? 'No customers yet. Fill out the form above to add your first client.'
                : 'No customers match your current search or filter.'}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
