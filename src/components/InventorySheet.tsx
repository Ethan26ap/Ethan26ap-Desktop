import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Download, Pencil, Plus, RefreshCw, Search, SlidersHorizontal, Trash2, Truck, X } from 'lucide-react';
import {
  buildSupplierOptions,
  computePurchasedQtyMap,
  exportRowsToCSV,
  formatMoney,
  nextUniqueCode,
  sortInventoryBySku,
} from '../lib/formatters';
import { deriveInventoryStatus, INVENTORY_CATEGORIES, LIMITS, PRODUCE_UNITS, round2 } from '../lib/validation';
import type {
  CurrencyCode,
  InventoryItem,
  InventoryStatus,
  PurchaseRecord,
  SaleRecord,
  SupplierRecord,
} from '../types/workbook';
import {
  FormField,
  inputClass,
  selectClass,
  SheetHeader,
  StatusText,
  textareaClass,
} from './FormPrimitives';
import { ItemStockSalesSummary } from './ItemStockSalesSummary';
import { SupplierSelectField } from './SupplierSelectField';

interface InventorySheetProps {
  items: InventoryItem[];
  purchases?: PurchaseRecord[];
  sales?: SaleRecord[];
  suppliers?: SupplierRecord[];
  currency: CurrencyCode;
  onRestock?: (itemId: string) => void;
  onSyncFromPurchases?: (targetItemIds?: string[]) => Promise<string | void>;
  onAdjustStock?: (
    item: InventoryItem,
    newStockedQty: number,
    newPurchasedQty: number,
    syncPurchases: boolean
  ) => Promise<string | void>;
  onSave: (
    input: Omit<InventoryItem, 'id' | 'ownerId' | 'stockValue' | 'status' | 'createdAt' | 'updatedAt'>,
    editId?: string
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const makeNextSku = (existingItems: InventoryItem[]) =>
  nextUniqueCode(
    existingItems.map((i) => i.sku),
    'GRN-',
    101,
    3
  );

export const InventorySheet: React.FC<InventorySheetProps> = ({
  items,
  purchases = [],
  sales = [],
  suppliers = [],
  currency,
  onRestock,
  onSyncFromPurchases,
  onAdjustStock,
  onSave,
  onDelete,
}) => {
  const [formOpen, setFormOpen] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [adjustItem, setAdjustItem] = useState<InventoryItem | null>(null);
  const [adjustStocked, setAdjustStocked] = useState('0');
  const [adjustLeft, setAdjustLeft] = useState('0');
  const [adjustPurchased, setAdjustPurchased] = useState('0');
  const [adjustSyncPo, setAdjustSyncPo] = useState(true);
  const [adjustSaving, setAdjustSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | InventoryStatus>('All');

  const [sku, setSku] = useState(() => makeNextSku(items));
  const [skuTouched, setSkuTouched] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState(INVENTORY_CATEGORIES[0]);
  const [supplier, setSupplier] = useState('');
  const [unit, setUnit] = useState('Kg');
  const [quantity, setQuantity] = useState('0');
  const [reorderLevel, setReorderLevel] = useState('5');
  const [unitCost, setUnitCost] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!editingId && !skuTouched) {
      setSku(makeNextSku(items));
    }
  }, [items, editingId, skuTouched]);

  const duplicateSkuItem = useMemo(() => {
    const clean = sku.trim().toUpperCase();
    if (!clean) return null;
    return (
      items.find(
        (i) => i.id !== editingId && (i.sku || '').trim().toUpperCase() === clean
      ) || null
    );
  }, [items, sku, editingId]);

  const supplierOptions = useMemo(
    () => buildSupplierOptions(suppliers, purchases, items),
    [suppliers, purchases, items]
  );

  const previewStockValue = round2((parseFloat(quantity) || 0) * (parseFloat(unitCost) || 0));
  const previewStatus = deriveInventoryStatus(parseFloat(quantity) || 0, parseFloat(reorderLevel) || 0);

  const resetForm = (nextItems = items) => {
    setEditingId(null);
    setSkuTouched(false);
    setSku(makeNextSku(nextItems));
    setName('');
    setCategory(INVENTORY_CATEGORIES[0]);
    setSupplier('');
    setUnit('Kg');
    setQuantity('0');
    setReorderLevel('5');
    setUnitCost('');
    setSellingPrice('');
    setLocation('');
    setNotes('');
  };

  const handleEdit = (row: InventoryItem) => {
    setEditingId(row.id);
    setSku(row.sku);
    setName(row.name);
    setCategory(row.category);
    setSupplier(row.supplier || '');
    setUnit(row.unit);
    setQuantity(String(row.quantity));
    setReorderLevel(String(row.reorderLevel));
    setUnitCost(String(row.unitCost));
    setSellingPrice(String(row.sellingPrice));
    setLocation(row.location || '');
    setNotes(row.notes || '');
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !sku.trim() || duplicateSkuItem) return;
    setSaving(true);
    try {
      await onSave(
        {
          sku: sku.trim().toUpperCase(),
          name,
          category,
          supplier,
          unit,
          quantity: parseFloat(quantity) || 0,
          reorderLevel: parseFloat(reorderLevel) || 0,
          unitCost: parseFloat(unitCost) || 0,
          sellingPrice: parseFloat(sellingPrice) || 0,
          location,
          notes,
        },
        editingId || undefined
      );
      resetForm(editingId ? items : [...items, { id: '__tmp__', sku: sku.trim().toUpperCase() } as InventoryItem]);
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matches = items.filter((item) => {
      if (statusFilter !== 'All' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.sku.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.supplier || '').toLowerCase().includes(q)
      );
    });
    return sortInventoryBySku(matches, 'GRN-');
  }, [items, search, statusFilter]);

  const purchasedSummaryByItem = useMemo(
    () => computePurchasedQtyMap(items, purchases),
    [items, purchases]
  );

  const mismatchedItems = useMemo(
    () =>
      items.filter((item) => {
        const s = purchasedSummaryByItem.get(item.id);
        return Boolean(s && s.receivedCount > 0 && round2(item.quantity) !== round2(s.receivedQty));
      }),
    [items, purchasedSummaryByItem]
  );

  const editingPurchaseSummary = editingId ? purchasedSummaryByItem.get(editingId) : undefined;

  const handleSyncPurchases = async (targetItemIds?: string[]) => {
    if (!onSyncFromPurchases) return;
    const key = targetItemIds && targetItemIds.length === 1 ? targetItemIds[0] : '__all__';
    setSyncingId(key);
    try {
      const msg = await onSyncFromPurchases(targetItemIds);
      if (msg) {
        setNotice(msg);
        window.setTimeout(() => setNotice(null), 5500);
      }
    } finally {
      setSyncingId(null);
    }
  };

  const soldQtyByItem = useMemo(() => {
    const byKey = new Map<string, number>();
    for (const s of sales) {
      const k = (s.itemDescription || '').trim().toLowerCase();
      if (!k) continue;
      byKey.set(k, round2((byKey.get(k) || 0) + (Number(s.quantity) || 0)));
    }
    return {
      get: (item: InventoryItem) => {
        const nameKey = item.name.trim().toLowerCase();
        const skuKey = (item.sku || '').trim().toLowerCase();
        const fromName = byKey.get(nameKey) || 0;
        const fromSku = skuKey && skuKey !== nameKey ? byKey.get(skuKey) || 0 : 0;
        return round2(fromName + fromSku);
      },
    };
  }, [sales]);

  const totalStockValue = filtered.reduce((sum, i) => sum + i.stockValue, 0);

  return (
    <div className="space-y-6">
      <SheetHeader
        title="Inventory & Stock Sheet"
        description="Manage product SKUs, reorder thresholds, unit margins, and live quantities synced with Stock Purchases."
        secondaryAction={
          <button
            type="button"
            onClick={() =>
              exportRowsToCSV(
                'inventory-sheet',
                [
                  { key: 'sku', label: 'SKU' },
                  { key: 'name', label: 'Product Name' },
                  { key: 'category', label: 'Category' },
                  { key: 'supplier', label: 'Supplier' },
                  { key: 'quantity', label: 'Qty Stocked' },
                  { key: 'soldQty', label: 'Qty Sold' },
                  { key: 'leftInStock', label: 'Left in Stock' },
                  { key: 'purchasedQty', label: 'Purchased Qty' },
                  { key: 'reorderLevel', label: 'Reorder Level' },
                  { key: 'unit', label: 'Unit' },
                  { key: 'unitCost', label: 'Unit Cost' },
                  { key: 'sellingPrice', label: 'Selling Price' },
                  { key: 'stockValue', label: 'Stock Value' },
                  { key: 'location', label: 'Storage Location' },
                  { key: 'status', label: 'Status' },
                ],
                filtered.map((item) => {
                  const soldQty = soldQtyByItem.get(item);
                  const leftInStock = round2(item.quantity - soldQty);
                  return {
                    ...item,
                    soldQty,
                    leftInStock,
                    purchasedQty: purchasedSummaryByItem.get(item.id)?.receivedQty ?? 0,
                    status: deriveInventoryStatus(leftInStock, item.reorderLevel),
                  };
                })
              )
            }
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-sm font-medium text-[#2E170A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        }
        primaryActionLabel={formOpen ? 'Hide Form' : 'New Inventory Item'}
        onPrimaryAction={() => setFormOpen((v) => !v)}
      />

      {notice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="p-1 rounded hover:bg-emerald-100 text-emerald-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {mismatchedItems.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <div>
            <div className="font-semibold">
              {mismatchedItems.length} item{mismatchedItems.length === 1 ? '' : 's'} differ between Qty Stocked and Qty Purchased (Stock Purchases).
            </div>
            <div className="text-xs text-amber-900/90 mt-0.5">
              Qty Purchased always reflects exact Received entries from the Stock Purchases sheet. Sync to align Qty Stocked, Stock Value, and Status.
            </div>
          </div>
          {onSyncFromPurchases && (
            <button
              type="button"
              disabled={syncingId !== null}
              onClick={() => void handleSyncPurchases(mismatchedItems.map((i) => i.id))}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingId === '__all__' ? 'animate-spin' : ''}`} />
              {syncingId === '__all__' ? 'Syncing...' : `Sync All (${mismatchedItems.length})`}
            </button>
          )}
        </div>
      )}

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setFormOpen((v) => !v)}
          className="w-full px-6 py-3.5 flex items-center justify-between text-left bg-slate-50/80 border-b border-slate-200 cursor-pointer"
        >
          <span className="font-display text-sm font-bold text-[#1C0E05]">
            {editingId ? `Editing SKU (${sku})` : 'Inventory Data Entry Form'}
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
              <FormField label="SKU Code" required>
                <div className="space-y-1">
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.code}
                    value={sku}
                    onChange={(e) => {
                      setSkuTouched(true);
                      setSku(e.target.value);
                    }}
                    className={`${inputClass} font-mono ${duplicateSkuItem ? 'border-red-400 focus:border-red-500 focus:ring-red-500/20' : ''}`}
                  />
                  {duplicateSkuItem && (
                    <div className="flex items-center justify-between gap-2 text-[11px] text-red-600 font-medium">
                      <span>Duplicate SKU (used by {duplicateSkuItem.name})</span>
                      <button
                        type="button"
                        onClick={() => {
                          setSkuTouched(false);
                          setSku(makeNextSku(items));
                        }}
                        className="underline hover:text-red-800 whitespace-nowrap cursor-pointer"
                      >
                        Use next
                      </button>
                    </div>
                  )}
                </div>
              </FormField>
              <FormField label="Product Name" required className="sm:col-span-2">
                <input
                  type="text"
                  required
                  maxLength={LIMITS.name}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Nambale Beans (Dried)"
                  className={inputClass}
                />
              </FormField>
              <FormField label="Category" required>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className={selectClass}
                >
                  {INVENTORY_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField label="Supplier" hint="Auto-adds to Suppliers">
                <SupplierSelectField
                  value={supplier}
                  onChange={setSupplier}
                  options={supplierOptions}
                  placeholder="e.g. Kasese Farmers Co-op"
                />
              </FormField>
              <FormField label="Unit of Measure" required>
                <input
                  type="text"
                  required
                  list="produce-units"
                  maxLength={LIMITS.unit}
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="Kg, 50kg Bag, 100kg Bag"
                  className={inputClass}
                />
                <datalist id="produce-units">
                  {PRODUCE_UNITS.map((u) => (
                    <option key={u} value={u} />
                  ))}
                </datalist>
              </FormField>
              <FormField label="Quantity on Hand" required>
                <div className="space-y-1">
                  <input
                    type="number"
                    required
                    min="0"
                    step="any"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                  {editingPurchaseSummary &&
                    editingPurchaseSummary.receivedCount > 0 &&
                    round2(parseFloat(quantity) || 0) !== round2(editingPurchaseSummary.receivedQty) && (
                      <div className="flex items-center justify-between gap-2 text-[11px] text-amber-800 font-medium">
                        <span>Stock Purchases (Received): {editingPurchaseSummary.receivedQty}</span>
                        <button
                          type="button"
                          onClick={() => setQuantity(String(editingPurchaseSummary.receivedQty))}
                          className="underline hover:text-amber-950 whitespace-nowrap cursor-pointer"
                        >
                          Match PO ({editingPurchaseSummary.receivedQty})
                        </button>
                      </div>
                    )}
                </div>
              </FormField>
              <FormField label="Reorder Level" required>
                <input
                  type="number"
                  required
                  min="0"
                  step="any"
                  value={reorderLevel}
                  onChange={(e) => setReorderLevel(e.target.value)}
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
              <FormField label={`Selling Price (${currency})`} required>
                <input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  placeholder="0"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </FormField>
              <FormField label="Storage Location / Bin">
                <input
                  type="text"
                  maxLength={LIMITS.location}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Store Rack A-1"
                  className={inputClass}
                />
              </FormField>
              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2 flex flex-col justify-center">
                <div className="text-[11px] text-[#4E2B16]">Auto Stock Value</div>
                <div className="font-mono tabular-nums text-base font-bold text-[#1C0E05]">
                  {formatMoney(previewStockValue, currency)}
                </div>
                <div className="text-[11px] mt-0.5">
                  <StatusText status={previewStatus} />
                </div>
              </div>

              <FormField label="Notes (optional)" className="sm:col-span-2 lg:col-span-4">
                <textarea
                  rows={1}
                  maxLength={LIMITS.notes}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Specifications, batch info, or restock ETA"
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
                {saving ? 'Saving...' : editingId ? 'Update Item' : 'Add Inventory Item'}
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
              placeholder="Search SKU, product, or supplier..."
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['All', 'In Stock', 'Low Stock', 'Out of Stock'] as const).map((st) => (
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
              {filtered.length} SKUs · <span className="font-semibold text-[#1C0E05]">{formatMoney(totalStockValue, currency)}</span>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          {filtered.length > 0 ? (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-[#4E2B16] border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium whitespace-nowrap">SKU</th>
                  <th className="py-2.5 px-4 font-medium">Product</th>
                  <th className="py-2.5 px-4 font-medium">Category</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Stocked</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Sold</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Left in Stock</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Purchased</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Unit Cost</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Sell Price</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Stock Value</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((row) => {
                  const poSummary = purchasedSummaryByItem.get(row.id) ?? {
                    receivedQty: 0,
                    receivedCount: 0,
                    orderedQty: 0,
                    orderedCount: 0,
                  };
                  const receivedPoQty = round2(poSummary.receivedQty);
                  const stockedQty = round2(row.quantity);
                  const hasPoMismatch = poSummary.receivedCount > 0 && receivedPoQty !== stockedQty;
                  const soldQty = soldQtyByItem.get(row);
                  const leftInStock = round2(stockedQty - soldQty);
                  const liveStatus = deriveInventoryStatus(leftInStock, row.reorderLevel);
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-4 font-mono text-xs font-medium text-[#1C0E05] whitespace-nowrap">
                        {row.sku}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="text-[#1C0E05] font-medium">{row.name}</div>
                        {row.location && <div className="text-[11px] text-[#633A1E]">{row.location}</div>}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-[#3E200F] whitespace-nowrap">{row.category}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#2E170A] whitespace-nowrap">
                        {stockedQty} <span className="text-[#633A1E] text-[11px]">{row.unit}</span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-amber-700 whitespace-nowrap">
                        {soldQty > 0 ? `${soldQty}` : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          leftInStock <= 0
                            ? 'text-red-700'
                            : liveStatus === 'Low Stock'
                              ? 'text-amber-700'
                              : 'text-teal-700'
                        }`}
                      >
                        {leftInStock} <span className="font-normal text-[#633A1E] text-[11px]">{row.unit}</span>
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                          hasPoMismatch ? 'text-amber-800 font-semibold' : 'text-teal-700'
                        }`}
                        title={
                          hasPoMismatch
                            ? `Mismatch: Stock Purchases (Received) is ${receivedPoQty} ${row.unit}, while Qty Stocked is ${stockedQty} ${row.unit}`
                            : poSummary.receivedCount > 0
                              ? `Exact Received total from Stock Purchases (${poSummary.receivedCount} PO${poSummary.receivedCount === 1 ? '' : 's'})`
                              : poSummary.orderedCount > 0
                                ? `No Received POs yet (${poSummary.orderedQty} ${row.unit} Ordered)`
                                : 'No Received purchases recorded in Stock Purchases'
                        }
                      >
                        <div className="inline-flex flex-col items-end">
                          <span>
                            {poSummary.receivedCount > 0 ? (
                              <>
                                {receivedPoQty} <span className="font-normal text-[#633A1E] text-[11px]">{row.unit}</span>
                              </>
                            ) : (
                              <span className="text-[#633A1E] font-normal">0 {row.unit}</span>
                            )}
                          </span>
                          {hasPoMismatch && (
                            <span className="inline-flex items-center gap-1.5 text-[10px] font-sans font-medium text-amber-800">
                              <span>
                                {receivedPoQty > stockedQty ? '+' : ''}
                                {round2(receivedPoQty - stockedQty)} vs stocked
                              </span>
                              {onSyncFromPurchases && (
                                <button
                                  type="button"
                                  disabled={syncingId !== null}
                                  onClick={() => void handleSyncPurchases([row.id])}
                                  className="underline hover:text-amber-950 cursor-pointer disabled:opacity-50"
                                >
                                  {syncingId === row.id ? 'Syncing...' : 'Sync'}
                                </button>
                              )}
                            </span>
                          )}
                          {!hasPoMismatch && poSummary.orderedCount > 0 && poSummary.receivedCount === 0 && (
                            <span className="text-[10px] font-sans font-normal text-[#633A1E]">
                              {poSummary.orderedQty} ordered
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#3E200F] whitespace-nowrap">
                        {formatMoney(row.unitCost, currency)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#2E170A] whitespace-nowrap">
                        {formatMoney(row.sellingPrice, currency)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                        {formatMoney(row.stockValue, currency)}
                      </td>
                      <td className="py-2.5 px-4">
                        <StatusText status={liveStatus} />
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
                            {onAdjustStock && (
                              <button
                                type="button"
                                onClick={() => {
                                  const sQty = round2(row.quantity);
                                  const pQty = round2(poSummary.receivedQty);
                                  const lQty = round2(sQty - soldQty);
                                  setAdjustItem(row);
                                  setAdjustStocked(String(sQty));
                                  setAdjustLeft(String(Math.max(0, lQty)));
                                  setAdjustPurchased(String(pQty));
                                  setAdjustSyncPo(true);
                                }}
                                title={`Adjust Qty Stocked, Left & Purchased for ${row.name}`}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-amber-50 hover:border-amber-200 text-[#2E170A] hover:text-amber-900 text-xs font-medium transition-colors cursor-pointer"
                              >
                                <SlidersHorizontal className="w-3 h-3" />
                                Adjust
                              </button>
                            )}
                            {onRestock && (
                              <button
                                type="button"
                                onClick={() => onRestock(row.id)}
                                title={`Restock ${row.sku} on Stock Purchases sheet`}
                                className="inline-flex items-center gap-1 px-2 py-1 mr-1 rounded-md bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold transition-colors cursor-pointer"
                              >
                                <Truck className="w-3.5 h-3.5" />
                                Restock
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleEdit(row)}
                              aria-label={`Edit ${row.sku}`}
                              className="p-1.5 rounded-md text-[#633A1E] hover:text-teal-700 hover:bg-teal-50 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(row.id)}
                              aria-label={`Delete ${row.sku}`}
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
              {items.length === 0
                ? 'No inventory items recorded yet. Use the form above to add your first SKU.'
                : 'No items match your current search or filter.'}
            </div>
          )}
        </div>
      </section>

      <ItemStockSalesSummary
        inventory={items}
        sales={sales}
        currency={currency}
        filenamePrefix="inventory-item-summary"
      />

      {adjustItem && (() => {
        const soldForItem = soldQtyByItem.get(adjustItem);
        const poForItem = purchasedSummaryByItem.get(adjustItem.id)?.receivedQty ?? 0;
        const parsedStocked = Math.max(0, round2(parseFloat(adjustStocked) || 0));
        const parsedPurchased = Math.max(0, round2(parseFloat(adjustPurchased) || 0));
        const computedLeft = round2(parsedStocked - soldForItem);
        const nextValue = round2(parsedStocked * adjustItem.unitCost);
        const nextStatus = deriveInventoryStatus(computedLeft, adjustItem.reorderLevel);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-[2px] p-4">
            <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50/80">
                <div>
                  <h3 className="font-display text-base font-bold text-[#1C0E05]">
                    Adjust Stock Quantities
                  </h3>
                  <p className="text-xs text-[#4E2B16] mt-0.5">
                    {adjustItem.name} · <span className="font-mono">{adjustItem.sku}</span> ({adjustItem.unit})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAdjustItem(null)}
                  aria-label="Close adjust dialog"
                  className="p-1 rounded-md text-[#4E2B16] hover:bg-slate-200/70 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!onAdjustStock) return;
                  setAdjustSaving(true);
                  try {
                    const msg = await onAdjustStock(
                      adjustItem,
                      parsedStocked,
                      parsedPurchased,
                      adjustSyncPo
                    );
                    setAdjustItem(null);
                    if (msg) {
                      setNotice(msg);
                      window.setTimeout(() => setNotice(null), 5500);
                    }
                  } finally {
                    setAdjustSaving(false);
                  }
                }}
                className="p-5 space-y-4"
              >
                <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs">
                  <div>
                    <div className="text-[#633A1E]">Sold (Sales sheet)</div>
                    <div className="font-mono font-semibold text-[#1C0E05] mt-0.5">
                      {soldForItem} {adjustItem.unit}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#633A1E]">Current Received POs</div>
                    <div className="font-mono font-semibold text-[#1C0E05] mt-0.5">
                      {poForItem} {adjustItem.unit}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <FormField label={`Qty Stocked (${adjustItem.unit})`} required>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      required
                      value={adjustStocked}
                      onChange={(e) => {
                        setAdjustStocked(e.target.value);
                        const nextS = Math.max(0, round2(parseFloat(e.target.value) || 0));
                        setAdjustLeft(String(round2(nextS - soldForItem)));
                      }}
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </FormField>

                  <FormField label={`Left in Stock (${adjustItem.unit})`} required>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      required
                      value={adjustLeft}
                      onChange={(e) => {
                        setAdjustLeft(e.target.value);
                        const nextL = Math.max(0, round2(parseFloat(e.target.value) || 0));
                        setAdjustStocked(String(round2(nextL + soldForItem)));
                      }}
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </FormField>
                </div>

                <FormField label={`Qty Purchased (${adjustItem.unit})`} required>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={adjustPurchased}
                    onChange={(e) => setAdjustPurchased(e.target.value)}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </FormField>

                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setAdjustStocked(String(poForItem));
                      setAdjustPurchased(String(poForItem));
                      setAdjustLeft(String(round2(poForItem - soldForItem)));
                    }}
                    className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#2E170A] font-medium cursor-pointer"
                  >
                    Match Stocked to PO ({poForItem})
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustPurchased(String(parsedStocked))}
                    className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#2E170A] font-medium cursor-pointer"
                  >
                    Match PO to Stocked ({parsedStocked})
                  </button>
                </div>

                <label className="flex items-start gap-2 text-xs text-[#2E170A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adjustSyncPo}
                    onChange={(e) => setAdjustSyncPo(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>
                    Also update the matching Received record in <strong>Stock Purchases</strong> so Qty Purchased stays synced.
                  </span>
                </label>

                <div className="flex items-center justify-between rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs">
                  <span className="text-[#4E2B16]">
                    New Value: <span className="font-mono font-semibold text-[#1C0E05]">{formatMoney(nextValue, currency)}</span>
                  </span>
                  <StatusText status={nextStatus} />
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setAdjustItem(null)}
                    className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-[#2E170A] hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={adjustSaving}
                    className="px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  >
                    {adjustSaving ? 'Saving...' : 'Save Adjustment'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
