import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { exportRowsToCSV, formatMoney, nextUniqueCode } from '../lib/formatters';
import { INVENTORY_CATEGORIES, LIMITS, SUPPLIER_STATUSES } from '../lib/validation';
import type {
  CurrencyCode,
  InventoryItem,
  PurchaseRecord,
  SupplierRecord,
  SupplierStatus,
} from '../types/workbook';
import { AddableSelect } from './AddableSelect';
import {
  FormField,
  inputClass,
  SheetHeader,
  StatusText,
  textareaClass,
} from './FormPrimitives';

interface SuppliersSheetProps {
  suppliers: SupplierRecord[];
  purchases: PurchaseRecord[];
  inventory: InventoryItem[];
  currency: CurrencyCode;
  onSave: (
    input: Omit<SupplierRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    editId?: string
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onSyncFromEntries: () => Promise<number>;
}

const makeNextCode = (existing: SupplierRecord[]) =>
  nextUniqueCode(
    existing.map((r) => r.code),
    'SUP-',
    1,
    3
  );

export const SuppliersSheet: React.FC<SuppliersSheetProps> = ({
  suppliers,
  purchases,
  inventory,
  currency,
  onSave,
  onDelete,
  onSyncFromEntries,
}) => {
  const [formOpen, setFormOpen] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | SupplierStatus>('All');

  const [code, setCode] = useState(() => makeNextCode(suppliers));
  const [codeTouched, setCodeTouched] = useState(false);
  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [category, setCategory] = useState(INVENTORY_CATEGORIES[0]);
  const [status, setStatus] = useState<SupplierStatus>('Active');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!editingId && !codeTouched) {
      setCode(makeNextCode(suppliers));
    }
  }, [suppliers, editingId, codeTouched]);

  const duplicateCodeSupplier = useMemo(() => {
    const clean = code.trim().toUpperCase();
    if (!clean) return null;
    return (
      suppliers.find(
        (s) => s.id !== editingId && (s.code || '').trim().toUpperCase() === clean
      ) || null
    );
  }, [suppliers, code, editingId]);

  const statsBySupplier = useMemo(() => {
    const map = new Map<string, { purchaseCount: number; totalSpend: number; skuCount: number }>();
    const touch = (raw: string) => {
      const k = raw.trim().toLowerCase();
      if (!k) return null;
      let s = map.get(k);
      if (!s) {
        s = { purchaseCount: 0, totalSpend: 0, skuCount: 0 };
        map.set(k, s);
      }
      return s;
    };
    for (const p of purchases) {
      const st = touch(p.supplier || '');
      if (st) {
        st.purchaseCount += 1;
        if (p.status !== 'Cancelled') st.totalSpend += p.totalCost;
      }
    }
    for (const i of inventory) {
      const st = touch(i.supplier || '');
      if (st) {
        st.skuCount += 1;
      }
    }
    return map;
  }, [purchases, inventory]);

  const missingCount = useMemo(() => {
    const existing = new Set(suppliers.map((s) => s.name.trim().toLowerCase()));
    const discovered = new Set<string>();
    for (const p of purchases) {
      const k = (p.supplier || '').trim().toLowerCase();
      if (k && !existing.has(k)) discovered.add(k);
    }
    for (const i of inventory) {
      const k = (i.supplier || '').trim().toLowerCase();
      if (k && !existing.has(k)) discovered.add(k);
    }
    return discovered.size;
  }, [suppliers, purchases, inventory]);

  const resetForm = (nextRows = suppliers) => {
    setEditingId(null);
    setCodeTouched(false);
    setCode(makeNextCode(nextRows));
    setName('');
    setContactPerson('');
    setEmail('');
    setPhone('');
    setLocation('');
    setCategory(INVENTORY_CATEGORIES[0]);
    setStatus('Active');
    setNotes('');
  };

  const handleEdit = (row: SupplierRecord) => {
    setEditingId(row.id);
    setCodeTouched(true);
    setCode(row.code);
    setName(row.name);
    setContactPerson(row.contactPerson || '');
    setEmail(row.email || '');
    setPhone(row.phone || '');
    setLocation(row.location || '');
    setCategory(row.category || INVENTORY_CATEGORIES[0]);
    setStatus(row.status);
    setNotes(row.notes || '');
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || duplicateCodeSupplier) return;
    setSaving(true);
    try {
      await onSave(
        { code, name, contactPerson, email, phone, location, category, status, notes },
        editingId || undefined
      );
      resetForm(editingId ? suppliers : [{ code } as SupplierRecord, ...suppliers]);
    } finally {
      setSaving(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setSyncNotice(null);
    try {
      const added = await onSyncFromEntries();
      setSyncNotice(
        added > 0
          ? `Added ${added} supplier${added === 1 ? '' : 's'} from Stock Purchases & Inventory.`
          : 'All suppliers from Stock Purchases & Inventory are already listed.'
      );
    } finally {
      setSyncing(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers
      .filter((s) => {
        if (statusFilter !== 'All' && s.status !== statusFilter) return false;
        if (!q) return true;
        return (
          s.code.toLowerCase().includes(q) ||
          s.name.toLowerCase().includes(q) ||
          (s.contactPerson || '').toLowerCase().includes(q) ||
          (s.category || '').toLowerCase().includes(q) ||
          (s.location || '').toLowerCase().includes(q) ||
          (s.phone || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const sa = statsBySupplier.get(a.name.trim().toLowerCase());
        const sb = statsBySupplier.get(b.name.trim().toLowerCase());
        const ua = (sa?.purchaseCount || 0) + (sa?.skuCount || 0);
        const ub = (sb?.purchaseCount || 0) + (sb?.skuCount || 0);
        if (ub !== ua) return ub - ua;
        return a.name.localeCompare(b.name);
      });
  }, [suppliers, search, statusFilter, statsBySupplier]);

  return (
    <div className="space-y-6">
      <SheetHeader
        title="Suppliers Directory Sheet"
        description="Auto-populated from Stock Purchases and Inventory entries. Most-used suppliers appear first in dropdowns; renaming a supplier updates linked rows."
        secondaryAction={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSync()}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-teal-200 bg-teal-50 hover:bg-teal-100 disabled:opacity-60 text-sm font-medium text-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
              {syncing
                ? 'Syncing...'
                : missingCount > 0
                  ? `Sync Missing (${missingCount})`
                  : 'Sync from Stock'}
            </button>
            <button
              type="button"
              onClick={() =>
                exportRowsToCSV(
                  'suppliers-directory',
                  [
                    { key: 'code', label: 'Supplier ID' },
                    { key: 'name', label: 'Supplier Name' },
                    { key: 'contactPerson', label: 'Contact Person' },
                    { key: 'phone', label: 'Phone' },
                    { key: 'email', label: 'Email' },
                    { key: 'location', label: 'Location' },
                    { key: 'category', label: 'Category' },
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
          </div>
        }
        primaryActionLabel={formOpen ? 'Hide Form' : 'New Supplier'}
        onPrimaryAction={() => setFormOpen((v) => !v)}
      />

      {syncNotice && (
        <div className="px-4 py-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center justify-between gap-2">
          <span>{syncNotice}</span>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setFormOpen((v) => !v)}
          className="w-full px-6 py-3.5 flex items-center justify-between text-left bg-slate-50/80 border-b border-slate-200 cursor-pointer"
        >
          <span className="font-display text-sm font-bold text-[#1C0E05]">
            {editingId ? `Editing Supplier (${code})` : 'Supplier Data Entry Form'}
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
              <FormField label="Supplier ID" required>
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
                    className={`${inputClass} font-mono ${duplicateCodeSupplier ? 'border-rose-400 focus:border-rose-500' : ''}`}
                  />
                  {duplicateCodeSupplier && (
                    <p className="text-[11px] font-medium text-rose-700">
                      Supplier ID {duplicateCodeSupplier.code} already exists.
                    </p>
                  )}
                </div>
              </FormField>
              <FormField label="Supplier Name" required className="sm:col-span-2" hint="Syncs to Stock & Inventory">
                <input
                  type="text"
                  required
                  maxLength={LIMITS.name}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Lira Agro Traders"
                  className={inputClass}
                />
              </FormField>
              <FormField label="Status" required>
                <AddableSelect
                  value={status}
                  onChange={(val) => setStatus(val as SupplierStatus)}
                  options={SUPPLIER_STATUSES}
                  listKey="supplier_statuses"
                  addPlaceholder="New supplier status..."
                  addTitle="Add new supplier status"
                  maxLength={40}
                  required
                />
              </FormField>

              <FormField label="Contact Person">
                <input
                  type="text"
                  maxLength={LIMITS.name}
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  placeholder="e.g. Okello Denis"
                  className={inputClass}
                />
              </FormField>
              <FormField label="Phone">
                <input
                  type="text"
                  maxLength={LIMITS.phone}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+256 772 000 000"
                  className={inputClass}
                />
              </FormField>
              <FormField label="Email">
                <input
                  type="email"
                  maxLength={LIMITS.email}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="orders@supplier.ug"
                  className={inputClass}
                />
              </FormField>
              <FormField label="Location / District">
                <input
                  type="text"
                  maxLength={LIMITS.location}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Lira City"
                  className={inputClass}
                />
              </FormField>

              <FormField label="Primary Category">
                <AddableSelect
                  value={category}
                  onChange={setCategory}
                  options={INVENTORY_CATEGORIES}
                  listKey="inventory_categories"
                  addPlaceholder="New category..."
                  addTitle="Add new category"
                  maxLength={LIMITS.category}
                />
              </FormField>
              <FormField label="Notes (optional)" className="sm:col-span-2 lg:col-span-3">
                <textarea
                  rows={1}
                  maxLength={LIMITS.notes}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Payment terms, delivery schedule, or farm source notes"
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
                {saving ? 'Saving...' : editingId ? 'Update Supplier' : 'Save Supplier'}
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
              placeholder="Search supplier, contact, category, or district..."
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['All', ...SUPPLIER_STATUSES] as const).map((st) => (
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
              {filtered.length} supplier{filtered.length === 1 ? '' : 's'}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          {filtered.length > 0 ? (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-[#4E2B16] border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium whitespace-nowrap">ID</th>
                  <th className="py-2.5 px-4 font-medium">Supplier</th>
                  <th className="py-2.5 px-4 font-medium">Contact / Phone</th>
                  <th className="py-2.5 px-4 font-medium">Category</th>
                  <th className="py-2.5 px-4 font-medium">Location</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">POs</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">SKUs</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Total Purchased</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((row) => {
                  const st = statsBySupplier.get(row.name.trim().toLowerCase()) || {
                    purchaseCount: 0,
                    totalSpend: 0,
                    skuCount: 0,
                  };
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-4 font-mono text-xs font-medium text-[#1C0E05] whitespace-nowrap">
                        {row.code}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-[#1C0E05]">{row.name}</div>
                        {row.notes && (
                          <div className="text-[11px] text-[#633A1E] truncate max-w-[220px]">
                            {row.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-[#3E200F]">
                        <div>{row.contactPerson || '—'}</div>
                        {row.phone && <div className="font-mono text-[#633A1E]">{row.phone}</div>}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-[#3E200F] whitespace-nowrap">
                        {row.category || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-[#3E200F] whitespace-nowrap">
                        {row.location || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#1C0E05] whitespace-nowrap">
                        {st.purchaseCount}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#1C0E05] whitespace-nowrap">
                        {st.skuCount}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                        {formatMoney(st.totalSpend, currency)}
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
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="p-12 text-center text-sm text-[#4E2B16]">
              {suppliers.length === 0
                ? 'No suppliers recorded yet. Add a supplier above, click Sync from Stock, or enter a supplier on Stock Purchases or Inventory.'
                : 'No suppliers match your current search or filter.'}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
