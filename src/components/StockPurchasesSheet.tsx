import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildSupplierOptions,
  compareChronological,
  exportRowsToCSV,
  formatDateShort,
  formatMoney,
  nextUniqueCode,
} from '../lib/formatters';
import {
  EXPENSE_PAYMENT_METHODS,
  INVENTORY_CATEGORIES,
  LIMITS,
  PRODUCE_UNITS,
  PURCHASE_STATUSES,
  round2,
  todayISO,
} from '../lib/validation';
import type {
  CurrencyCode,
  ExpensePaymentMethod,
  InventoryItem,
  PurchaseRecord,
  PurchaseStatus,
  SupplierRecord,
} from '../types/workbook';
import { AddableSelect } from './AddableSelect';
import {
  FormField,
  inputClass,
  SheetHeader,
  StatusText,
  textareaClass,
} from './FormPrimitives';
import { SupplierSelectField } from './SupplierSelectField';

interface StockPurchasesSheetProps {
  purchases: PurchaseRecord[];
  inventory: InventoryItem[];
  suppliers?: SupplierRecord[];
  currency: CurrencyCode;
  preselectedItemId?: string | null;
  onClearPreselected?: () => void;
  onSave: (
    input: Omit<PurchaseRecord, 'id' | 'ownerId' | 'totalCost' | 'createdAt' | 'updatedAt'>,
    previousPurchase?: PurchaseRecord
  ) => Promise<void>;
  onDelete: (purchase: PurchaseRecord) => Promise<void>;
  onViewInventory: () => void;
}

const makeNextPo = (existing: PurchaseRecord[]) =>
  nextUniqueCode(
    existing.map((r) => r.purchaseNo),
    'PO-',
    3001,
    4
  );

export const StockPurchasesSheet: React.FC<StockPurchasesSheetProps> = ({
  purchases,
  inventory,
  suppliers = [],
  currency,
  preselectedItemId,
  onClearPreselected,
  onSave,
  onDelete,
  onViewInventory,
}) => {
  const [formOpen, setFormOpen] = useState(true);
  const [editingPurchase, setEditingPurchase] = useState<PurchaseRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [receivingId, setReceivingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | PurchaseStatus>('All');

  const [purchaseNo, setPurchaseNo] = useState(() => makeNextPo(purchases));
  const [purchaseNoTouched, setPurchaseNoTouched] = useState(false);
  const [date, setDate] = useState(todayISO());
  const [selectedItemId, setSelectedItemId] = useState('');
  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState('');
  const [unit, setUnit] = useState('Kg');
  const [supplier, setSupplier] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitCost, setUnitCost] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>('Mobile Money');
  const [status, setStatus] = useState<PurchaseStatus>('Received');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!editingPurchase && !purchaseNoTouched) {
      setPurchaseNo(makeNextPo(purchases));
    }
  }, [purchases, editingPurchase, purchaseNoTouched]);

  const duplicatePurchaseRow = useMemo(() => {
    const clean = purchaseNo.trim().toUpperCase();
    if (!clean) return null;
    return (
      purchases.find(
        (p) => p.id !== editingPurchase?.id && (p.purchaseNo || '').trim().toUpperCase() === clean
      ) || null
    );
  }, [purchases, purchaseNo, editingPurchase]);

  const selectedItem = useMemo(
    () => inventory.find((item) => item.id === selectedItemId) || null,
    [inventory, selectedItemId]
  );

  const supplierOptions = useMemo(
    () => buildSupplierOptions(suppliers, purchases, inventory),
    [suppliers, purchases, inventory]
  );

  // Handle "+ Restock" navigation from Inventory & Stock
  useEffect(() => {
    if (!preselectedItemId) return;
    const item = inventory.find((i) => i.id === preselectedItemId);
    if (item) {
      setEditingPurchase(null);
      setPurchaseNoTouched(false);
      setPurchaseNo(makeNextPo(purchases));
      setDate(todayISO());
      setSelectedItemId(item.id);
      setItemName(item.name);
      setCategory(item.category);
      setUnit(item.unit || 'Kg');
      setSupplier(item.supplier || '');
      setUnitCost(item.unitCost > 0 ? String(item.unitCost) : '');
      setQuantity(String(Math.max(item.reorderLevel > 0 ? item.reorderLevel * 2 : 10, 1)));
      setStatus('Received');
      setPaymentMethod('Mobile Money');
      setNotes('');
      setFormOpen(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    onClearPreselected?.();
  }, [preselectedItemId, inventory, purchases, onClearPreselected]);

  const handleSelectItem = (itemId: string) => {
    setSelectedItemId(itemId);
    const item = inventory.find((i) => i.id === itemId);
    if (item) {
      setItemName(item.name);
      setCategory(item.category);
      setUnit(item.unit || 'Kg');
      setSupplier(item.supplier || '');
      setUnitCost(item.unitCost > 0 ? String(item.unitCost) : '');
    } else {
      setItemName('');
      setCategory('');
      setUnit('Kg');
    }
  };

  const qtyNum = parseFloat(quantity) || 0;
  const costNum = parseFloat(unitCost) || 0;
  const previewTotalCost = round2(qtyNum * costNum);

  const previewStockImpact = useMemo(() => {
    if (!selectedItem) return null;
    const prevEff =
      editingPurchase && editingPurchase.status === 'Received' && editingPurchase.itemId === selectedItem.id
        ? editingPurchase.quantity
        : 0;
    const nextEff = status === 'Received' ? qtyNum : 0;
    const afterQty = round2(Math.max(0, selectedItem.quantity - prevEff + nextEff));
    return {
      before: selectedItem.quantity,
      after: afterQty,
      delta: round2(nextEff - prevEff),
      unit: unit.trim() || selectedItem.unit,
    };
  }, [selectedItem, editingPurchase, status, qtyNum, unit]);

  const resetForm = (nextRows = purchases) => {
    setEditingPurchase(null);
    setPurchaseNoTouched(false);
    setPurchaseNo(makeNextPo(nextRows));
    setDate(todayISO());
    setSelectedItemId('');
    setItemName('');
    setCategory('');
    setUnit('Kg');
    setSupplier('');
    setQuantity('1');
    setUnitCost('');
    setPaymentMethod('Mobile Money');
    setStatus('Received');
    setNotes('');
  };

  const handleEdit = (row: PurchaseRecord) => {
    const linked = inventory.find((i) => i.id === row.itemId);
    setEditingPurchase(row);
    setPurchaseNoTouched(true);
    setPurchaseNo(row.purchaseNo);
    setDate(row.date);
    setSelectedItemId(row.itemId);
    setItemName(linked?.name || row.itemName || '');
    setCategory(linked?.category || row.category || INVENTORY_CATEGORIES[0]);
    setUnit(linked?.unit || row.unit || 'Kg');
    setSupplier(row.supplier || '');
    setQuantity(String(row.quantity));
    setUnitCost(String(row.unitCost));
    setPaymentMethod(row.paymentMethod);
    setStatus(row.status);
    setNotes(row.notes || '');
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || qtyNum <= 0 || duplicatePurchaseRow) return;
    setSaving(true);
    try {
      await onSave(
        {
          purchaseNo,
          date,
          supplier: supplier.trim() || selectedItem.supplier || '',
          itemId: selectedItem.id,
          sku: selectedItem.sku,
          itemName: itemName.trim() || selectedItem.name,
          category: category.trim() || selectedItem.category,
          unit: unit.trim() || selectedItem.unit,
          quantity: qtyNum,
          unitCost: costNum,
          paymentMethod,
          status,
          notes,
        },
        editingPurchase || undefined
      );
      resetForm(editingPurchase ? purchases : [{ purchaseNo } as PurchaseRecord, ...purchases]);
    } finally {
      setSaving(false);
    }
  };

  const handleMarkReceived = async (row: PurchaseRecord) => {
    if (row.status === 'Received') return;
    setReceivingId(row.id);
    try {
      await onSave(
        {
          purchaseNo: row.purchaseNo,
          date: row.date,
          supplier: row.supplier,
          itemId: row.itemId,
          sku: row.sku,
          itemName: row.itemName,
          category: row.category,
          unit: row.unit,
          quantity: row.quantity,
          unitCost: row.unitCost,
          paymentMethod: row.paymentMethod,
          status: 'Received',
          notes: row.notes,
        },
        row
      );
    } finally {
      setReceivingId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases
      .filter((p) => {
        if (statusFilter !== 'All' && p.status !== statusFilter) return false;
        if (!q) return true;
        return (
          p.purchaseNo.toLowerCase().includes(q) ||
          p.supplier.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.itemName.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => compareChronological(b, a));
  }, [purchases, search, statusFilter]);

  const receivedTotal = filtered
    .filter((p) => p.status === 'Received')
    .reduce((sum, p) => sum + p.totalCost, 0);
  const orderedCount = purchases.filter((p) => p.status === 'Ordered').length;

  return (
    <div className="space-y-6">
      <SheetHeader
        title="Stock Purchases Sheet"
        description="Record supplier restocks directly linked to Inventory & Stock. Received purchases update stock levels automatically."
        secondaryAction={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onViewInventory}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-[#2E170A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Package className="w-4 h-4 text-teal-700" />
              View Inventory
            </button>
            <button
              type="button"
              onClick={() =>
                exportRowsToCSV(
                  'stock-purchases',
                  [
                    { key: 'purchaseNo', label: 'PO No' },
                    { key: 'date', label: 'Date' },
                    { key: 'supplier', label: 'Supplier' },
                    { key: 'sku', label: 'SKU' },
                    { key: 'itemName', label: 'Product' },
                    { key: 'category', label: 'Category' },
                    { key: 'quantity', label: 'Qty' },
                    { key: 'unit', label: 'Unit' },
                    { key: 'unitCost', label: 'Unit Cost' },
                    { key: 'totalCost', label: 'Total Cost' },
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
          </div>
        }
        primaryActionLabel={formOpen ? 'Hide Form' : 'New Purchase Order'}
        onPrimaryAction={() => setFormOpen((v) => !v)}
      />

      {/* Data Entry Form Panel */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setFormOpen((v) => !v)}
          className="w-full px-6 py-3.5 flex items-center justify-between text-left bg-slate-50/80 border-b border-slate-200 cursor-pointer"
        >
          <span className="font-display text-sm font-bold text-[#1C0E05]">
            {editingPurchase ? `Editing Purchase (${purchaseNo})` : 'Stock Purchase Data Entry Form'}
          </span>
          {formOpen ? (
            <ChevronUp className="w-4 h-4 text-[#4E2B16]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#4E2B16]" />
          )}
        </button>

        {formOpen && (
          inventory.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <div className="text-sm text-[#3E200F]">
                Add at least one SKU on the Inventory &amp; Stock sheet first so purchases can link directly to your stock.
              </div>
              <button
                type="button"
                onClick={onViewInventory}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold cursor-pointer"
              >
                <Package className="w-4 h-4" />
                Open Inventory &amp; Stock
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <FormField label="PO No." required>
                  <div className="space-y-1">
                    <input
                      type="text"
                      required
                      maxLength={LIMITS.code}
                      value={purchaseNo}
                      onChange={(e) => {
                        setPurchaseNoTouched(true);
                        setPurchaseNo(e.target.value);
                      }}
                      placeholder="PO-3001"
                      className={`${inputClass} font-mono ${duplicatePurchaseRow ? 'border-rose-400 focus:border-rose-500' : ''}`}
                    />
                    {duplicatePurchaseRow && (
                      <p className="text-[11px] font-medium text-rose-700">
                        PO {duplicatePurchaseRow.purchaseNo} already exists.
                      </p>
                    )}
                  </div>
                </FormField>
                <FormField label="Purchase Date" required>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </FormField>
                <FormField label="Linked Inventory SKU" required className="sm:col-span-2">
                  <AddableSelect
                    required
                    allowCreate={false}
                    value={selectedItemId}
                    onChange={(val) => handleSelectItem(val)}
                    placeholderOption="Type or select stock item to restock..."
                    options={inventory.map((item) => ({
                      value: item.id,
                      label: `${item.sku} — ${item.name} (${item.quantity} ${item.unit})`,
                    }))}
                  />
                </FormField>

                {selectedItem && (
                  <>
                    <FormField label="Item Name" required hint="Syncs to Inventory & Sales" className="sm:col-span-2">
                      <input
                        type="text"
                        required
                        maxLength={LIMITS.name}
                        value={itemName}
                        onChange={(e) => setItemName(e.target.value)}
                        placeholder={selectedItem.name}
                        className={inputClass}
                      />
                    </FormField>
                    <FormField label="Category" required>
                      <AddableSelect
                        value={category}
                        onChange={setCategory}
                        options={INVENTORY_CATEGORIES}
                        listKey="inventory_categories"
                        addPlaceholder="New item category..."
                        addTitle="Add new category"
                        maxLength={LIMITS.category}
                        required
                      />
                    </FormField>
                    <FormField label="Unit" required>
                      <AddableSelect
                        value={unit}
                        onChange={setUnit}
                        options={PRODUCE_UNITS}
                        listKey="produce_units"
                        addPlaceholder="e.g. 25kg Sack, Bucket..."
                        addTitle="Add new unit"
                        maxLength={LIMITS.unit}
                        required
                      />
                    </FormField>
                  </>
                )}

                <FormField
                  label="Supplier / Farm Source"
                  required
                  hint="Auto-adds to Suppliers"
                  className="sm:col-span-2"
                >
                  <SupplierSelectField
                    value={supplier}
                    onChange={setSupplier}
                    options={supplierOptions}
                    required
                    placeholder="e.g. Kasese Farmers Co-op"
                  />
                </FormField>
                <FormField
                  label="Quantity"
                  required
                  hint={selectedItem ? unit.trim() || selectedItem.unit : undefined}
                >
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="any"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </FormField>
                <FormField label={`Unit Cost (${currency})`} required>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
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
                <FormField label="Purchase Status" required hint="Received updates stock">
                  <AddableSelect
                    value={status}
                    onChange={(val) => setStatus(val as PurchaseStatus)}
                    options={PURCHASE_STATUSES}
                    listKey="purchase_statuses"
                    addPlaceholder="New purchase status..."
                    addTitle="Add new purchase status"
                    maxLength={40}
                    required
                  />
                </FormField>
                <div className="sm:col-span-2 bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] text-[#4E2B16]">Auto Total Cost</div>
                    <div className="font-mono tabular-nums text-base font-bold text-[#1C0E05]">
                      {formatMoney(previewTotalCost, currency)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-[#4E2B16]">Inventory Impact</div>
                    {previewStockImpact ? (
                      status === 'Received' || previewStockImpact.delta !== 0 ? (
                        <div className="font-mono tabular-nums text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                          <span>{previewStockImpact.before} {previewStockImpact.unit}</span>
                          <ArrowRight className="w-3 h-3" />
                          <span>{previewStockImpact.after} {previewStockImpact.unit}</span>
                        </div>
                      ) : (
                        <div className="text-xs font-medium text-amber-700">
                          No stock change until Received
                        </div>
                      )
                    ) : (
                      <div className="text-xs text-[#633A1E]">Select an inventory SKU</div>
                    )}
                  </div>
                </div>

                <FormField label="Notes (optional)" className="sm:col-span-2 lg:col-span-4">
                  <textarea
                    rows={1}
                    maxLength={LIMITS.notes}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Delivery note number, moisture check, or lorry reference"
                    className={textareaClass}
                  />
                </FormField>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                {editingPurchase && (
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
                  disabled={saving || !selectedItem}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  {saving
                    ? 'Saving & Syncing...'
                    : editingPurchase
                      ? 'Update Purchase'
                      : status === 'Received'
                        ? 'Save & Receive Stock'
                        : 'Save Purchase Order'}
                </button>
              </div>
            </form>
          )
        )}
      </section>

      {/* Ledger Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#633A1E] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search PO, supplier, SKU, or product..."
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['All', ...PURCHASE_STATUSES] as const).map((st) => (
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
              {filtered.length} POs · Received{' '}
              <span className="font-semibold text-[#1C0E05]">{formatMoney(receivedTotal, currency)}</span>
              {orderedCount > 0 && (
                <span className="text-amber-700"> · {orderedCount} awaiting receipt</span>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          {filtered.length > 0 ? (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-[#4E2B16] border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium whitespace-nowrap">PO No.</th>
                  <th className="py-2.5 px-4 font-medium whitespace-nowrap">Date</th>
                  <th className="py-2.5 px-4 font-medium">Supplier</th>
                  <th className="py-2.5 px-4 font-medium">Linked SKU / Product</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Qty</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Unit Cost</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Total Cost</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-xs font-medium text-[#1C0E05] whitespace-nowrap">
                      {row.purchaseNo}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#3E200F] whitespace-nowrap">
                      {formatDateShort(row.date)}
                    </td>
                    <td className="py-2.5 px-4 text-[#1C0E05] whitespace-nowrap">
                      {row.supplier}
                    </td>
                    <td className="py-2.5 px-4">
                      <button
                        type="button"
                        onClick={onViewInventory}
                        className="text-left group cursor-pointer"
                        title="Open Inventory & Stock sheet"
                      >
                        <div className="text-[#1C0E05] font-medium group-hover:text-teal-700 transition-colors">
                          {row.itemName}
                        </div>
                        <div className="text-[11px] font-mono text-[#633A1E]">
                          {row.sku} · {row.category}
                        </div>
                      </button>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#1C0E05] whitespace-nowrap">
                      {row.quantity} <span className="text-[#633A1E] text-[11px]">{row.unit}</span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#3E200F] whitespace-nowrap">
                      {formatMoney(row.unitCost, currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                      {formatMoney(row.totalCost, currency)}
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
                              await onDelete(row);
                              setConfirmDeleteId(null);
                            }}
                            title={
                              row.status === 'Received'
                                ? `Deletes PO and reverses ${row.quantity} ${row.unit} from inventory`
                                : 'Deletes purchase order'
                            }
                            className="px-2 py-1 rounded bg-red-600 text-white font-medium hover:bg-red-700 cursor-pointer"
                          >
                            {row.status === 'Received' ? 'Delete & Reverse' : 'Delete'}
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
                          {row.status === 'Ordered' && (
                            <button
                              type="button"
                              disabled={receivingId === row.id}
                              onClick={() => void handleMarkReceived(row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer mr-1"
                              title={`Add ${row.quantity} ${row.unit} to ${row.sku}`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {receivingId === row.id ? 'Receiving...' : 'Mark Received'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleEdit(row)}
                            aria-label={`Edit ${row.purchaseNo}`}
                            className="p-1.5 rounded-md text-[#633A1E] hover:text-teal-700 hover:bg-teal-50 transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(row.id)}
                            aria-label={`Delete ${row.purchaseNo}`}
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
              {purchases.length === 0
                ? 'No stock purchases recorded yet. Use the form above to restock an inventory SKU.'
                : 'No purchase orders match your current search or filter.'}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
