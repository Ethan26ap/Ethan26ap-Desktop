import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Download, Pencil, Plus, ReceiptText, RotateCcw, Search, Trash2, X } from 'lucide-react';
import {
  buildCostLookup,
  buildStockLeftByIdMap,
  calculateSaleCOGS,
  compareChronological,
  exportRowsToCSV,
  formatDateShort,
  formatMoney,
  nextUniqueCode,
} from '../lib/formatters';
import {
  buildReceiptFromSaleGroup,
  type ReceiptDisplayMeta,
} from '../lib/receiptExport';
import {
  LIMITS,
  resolveSalePaymentBreakdown,
  round2,
  SALE_CATEGORIES,
  SALE_PAYMENT_METHODS,
  SALE_STATUSES,
  todayISO,
} from '../lib/validation';
import type {
  BusinessProfile,
  CurrencyCode,
  CustomerRecord,
  InventoryItem,
  PosReceipt,
  PurchaseRecord,
  SalePaymentMethod,
  SaleRecord,
  SaleStatus,
} from '../types/workbook';
import { AddableSelect } from './AddableSelect';
import {
  FormField,
  inputClass,
  SheetHeader,
  StatusText,
  textareaClass,
} from './FormPrimitives';
import { ItemStockSalesSummary } from './ItemStockSalesSummary';
import { ThermalReceiptModal } from './ThermalReceiptModal';

interface SalesSheetProps {
  sales: SaleRecord[];
  customers: CustomerRecord[];
  inventory: InventoryItem[];
  purchases: PurchaseRecord[];
  currency: CurrencyCode;
  profile?: BusinessProfile | null;
  posReceipts?: PosReceipt[];
  onSave: (
    input: Omit<SaleRecord, 'id' | 'ownerId' | 'subtotal' | 'taxAmount' | 'total' | 'createdAt' | 'updatedAt'>,
    editId?: string,
    creditOptions?: { dueDate?: string; customerPhone?: string }
  ) => Promise<SaleRecord | void>;
  onDelete: (id: string) => Promise<string | void>;
}

const makeNextInvoice = (existing: SaleRecord[], posReceipts: PosReceipt[] = []) =>
  nextUniqueCode(
    [...existing.map((r) => r.invoiceNo), ...posReceipts.map((p) => p.receiptNo)],
    'RCP-',
    1001,
    4
  );
const CUSTOM_ITEM_OPTION = '__custom__';
const CUSTOM_CUSTOMER_OPTION = '__custom_customer__';
const WALK_IN_CUSTOMER = 'Walk-in Customer';

function getCustomerLabel(customer: CustomerRecord): string {
  return (customer.company || customer.name).trim();
}

const INVENTORY_TO_SALE_CATEGORY_MAP: Record<string, string> = {
  'maize & posho': 'Posho & Flour',
  'beans & peas': 'Beans & Legumes',
  'millet & sorghum': 'Dry Grains',
  'cassava & tubers': 'Root Tubers',
  'packaging sacks': 'Wholesale Bags',
};

function normalizeToSaleCategory(rawCategory: string): string {
  const trimmed = rawCategory.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  const exact = SALE_CATEGORIES.find((c) => c.toLowerCase() === lower);
  if (exact) return exact;
  return INVENTORY_TO_SALE_CATEGORY_MAP[lower] || trimmed;
}

function detectCategoryFromCatalog(
  query: string,
  inventory: InventoryItem[],
  purchases: PurchaseRecord[]
): { category: string; source: 'Inventory' | 'Purchases' } | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;

  const invMatch = inventory.find(
    (item) =>
      item.name.trim().toLowerCase() === q ||
      (item.sku && item.sku.trim().toLowerCase() === q)
  );
  if (invMatch && invMatch.category.trim()) {
    return {
      category: normalizeToSaleCategory(invMatch.category),
      source: 'Inventory',
    };
  }

  const purMatch = purchases.find(
    (pur) =>
      pur.itemName.trim().toLowerCase() === q ||
      (pur.sku && pur.sku.trim().toLowerCase() === q)
  );
  if (purMatch && purMatch.category.trim()) {
    return {
      category: normalizeToSaleCategory(purMatch.category),
      source: 'Purchases',
    };
  }

  return null;
}

export const SalesSheet: React.FC<SalesSheetProps> = ({
  sales,
  customers,
  inventory,
  purchases,
  currency,
  profile = null,
  posReceipts = [],
  onSave,
  onDelete,
}) => {
  const [formOpen, setFormOpen] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lastSavedSale, setLastSavedSale] = useState<SaleRecord | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<{
    receipt: PosReceipt;
    meta: ReceiptDisplayMeta;
  } | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | SaleStatus>('All');

  const [invoiceNo, setInvoiceNo] = useState(() => makeNextInvoice(sales, posReceipts));
  const [invoiceNoTouched, setInvoiceNoTouched] = useState(false);
  const salesInvoiceKey = useMemo(
    () =>
      [...sales.map((r) => r.invoiceNo), ...posReceipts.map((p) => p.receiptNo)]
        .sort()
        .join('|'),
    [sales, posReceipts]
  );
  useEffect(() => {
    if (!editingId && !invoiceNoTouched) {
      setInvoiceNo(makeNextInvoice(sales, posReceipts));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salesInvoiceKey, editingId, invoiceNoTouched]);

  const duplicateInvoice = useMemo(() => {
    const clean = invoiceNo.trim().toUpperCase();
    if (!clean) return null;
    const dupSale = sales.find(
      (s) => s.id !== editingId && (s.invoiceNo || '').trim().toUpperCase() === clean
    );
    if (dupSale) return dupSale.invoiceNo;
    const editingSaleRow = editingId ? sales.find((s) => s.id === editingId) : null;
    if (editingSaleRow && (editingSaleRow.invoiceNo || '').trim().toUpperCase() === clean) {
      return null;
    }
    const dupPos = posReceipts.find((r) => (r.receiptNo || '').trim().toUpperCase() === clean);
    return dupPos ? dupPos.receiptNo : null;
  }, [sales, posReceipts, invoiceNo, editingId]);
  const [date, setDate] = useState(todayISO());
  const [customerName, setCustomerName] = useState('');
  const [customCustomerMode, setCustomCustomerMode] = useState(false);
  const [itemDescription, setItemDescription] = useState('');
  const [customItemMode, setCustomItemMode] = useState(false);
  const [category, setCategory] = useState(SALE_CATEGORIES[0]);
  const [categorySource, setCategorySource] = useState<'Inventory' | 'Purchases' | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [taxRate, setTaxRate] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<SalePaymentMethod>('Mobile Money');
  const [status, setStatus] = useState<SaleStatus>('Paid');
  const [balanceDueInput, setBalanceDueInput] = useState('');
  const [creditDueDate, setCreditDueDate] = useState('');
  const [notes, setNotes] = useState('');

  const availableCategories = useMemo(() => {
    if (!category || SALE_CATEGORIES.includes(category)) return SALE_CATEGORIES;
    return [category, ...SALE_CATEGORIES];
  }, [category]);

  const stockLeftById = useMemo(
    () => buildStockLeftByIdMap(inventory, sales),
    [inventory, sales]
  );

  const costLookup = useMemo(
    () => buildCostLookup(inventory, purchases),
    [inventory, purchases]
  );

  const getQtyLeft = (item: InventoryItem): number =>
    stockLeftById.get(item.id) ?? (Number(item.quantity) || 0);

  const editingSale = useMemo(
    () => (editingId ? sales.find((s) => s.id === editingId) ?? null : null),
    [editingId, sales]
  );

  const stockedItems = useMemo(
    () =>
      inventory
        .filter((item) => {
          const left = stockLeftById.get(item.id) ?? (Number(item.quantity) || 0);
          if (left > 0) return true;
          return editingSale !== null && editingSale.itemDescription === item.name;
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
    [inventory, stockLeftById, editingSale]
  );

  const selectedInventoryItem = useMemo(
    () => stockedItems.find((item) => item.name === itemDescription) ?? null,
    [stockedItems, itemDescription]
  );

  const customerOptions = useMemo(
    () =>
      [...customers]
        .filter((c) => getCustomerLabel(c).length > 0)
        .sort((a, b) => getCustomerLabel(a).localeCompare(getCustomerLabel(b))),
    [customers]
  );

  const selectedCustomer = useMemo(
    () =>
      customerOptions.find(
        (c) => getCustomerLabel(c).toLowerCase() === customerName.trim().toLowerCase()
      ) ?? null,
    [customerOptions, customerName]
  );

  const outOfStockCount = inventory.length - stockedItems.length;
  const qtyNum = parseFloat(quantity) || 0;
  const selectedQtyLeft = selectedInventoryItem ? getQtyLeft(selectedInventoryItem) : 0;
  const availableForSale =
    selectedInventoryItem &&
    editingSale &&
    editingSale.itemDescription === selectedInventoryItem.name
      ? round2(selectedQtyLeft + (Number(editingSale.quantity) || 0))
      : selectedQtyLeft;
  const exceedsStock =
    selectedInventoryItem !== null && qtyNum > availableForSale;

  const previewUnitPrice = parseFloat(unitPrice) || 0;
  const hasUnitCostInput = unitCost.trim() !== '';
  const previewUnitCost = hasUnitCostInput
    ? Math.max(0, parseFloat(unitCost) || 0)
    : selectedInventoryItem
      ? Number(selectedInventoryItem.unitCost) || 0
      : 0;
  const previewSubtotal = round2(qtyNum * previewUnitPrice);
  const previewTax = round2(previewSubtotal * ((parseFloat(taxRate) || 0) / 100));
  const previewTotal = round2(previewSubtotal + previewTax);
  const parsedBalanceInput =
    balanceDueInput.trim() === '' ? undefined : Math.max(0, parseFloat(balanceDueInput) || 0);
  const { amountPaid: previewAmountPaid, balanceDue: previewBalanceDue } =
    resolveSalePaymentBreakdown(previewTotal, {
      balanceDue: parsedBalanceInput,
      status,
    });
  const previewCostOfSales = round2(qtyNum * previewUnitCost);
  const previewGrossProfit = round2(previewSubtotal - previewCostOfSales);
  const previewMarginPct =
    previewSubtotal > 0 ? (previewGrossProfit / previewSubtotal) * 100 : 0;

  const catalogSellingPrice = selectedInventoryItem ? Number(selectedInventoryItem.sellingPrice) || 0 : null;
  const catalogUnitCost = selectedInventoryItem ? Number(selectedInventoryItem.unitCost) || 0 : null;
  const isPriceAdjusted =
    catalogSellingPrice !== null &&
    unitPrice.trim() !== '' &&
    round2(previewUnitPrice) !== round2(catalogSellingPrice);
  const isCostAdjusted =
    catalogUnitCost !== null &&
    hasUnitCostInput &&
    round2(previewUnitCost) !== round2(catalogUnitCost);

  const applyCategoryDetection = (itemText: string) => {
    const detected = detectCategoryFromCatalog(itemText, inventory, purchases);
    if (detected) {
      setCategory(detected.category);
      setCategorySource(detected.source);
    } else {
      setCategorySource(null);
    }
  };

  const handleSelectItemOption = (value: string) => {
    if (value === CUSTOM_ITEM_OPTION) {
      setCustomItemMode(true);
      setCategorySource(null);
      if (selectedInventoryItem) {
        setItemDescription('');
      }
      return;
    }
    setCustomItemMode(false);
    setItemDescription(value);
    const matched = stockedItems.find((item) => item.name === value);
    if (matched) {
      setUnitPrice(String(matched.sellingPrice));
      setUnitCost(String(matched.unitCost ?? 0));
    }
    applyCategoryDetection(value);
  };

  const handleCustomItemChange = (value: string) => {
    setItemDescription(value);
    applyCategoryDetection(value);
  };

  const handleSelectCustomerOption = (value: string) => {
    if (value === CUSTOM_CUSTOMER_OPTION) {
      setCustomCustomerMode(true);
      if (selectedCustomer || customerName === WALK_IN_CUSTOMER) {
        setCustomerName('');
      }
      return;
    }
    setCustomCustomerMode(false);
    setCustomerName(value);
  };

  const resetForm = (nextRows = sales) => {
    setEditingId(null);
    setInvoiceNoTouched(false);
    setInvoiceNo(makeNextInvoice(nextRows, posReceipts));
    setDate(todayISO());
    setCustomerName('');
    setCustomCustomerMode(false);
    setItemDescription('');
    setCustomItemMode(false);
    setCategory(SALE_CATEGORIES[0]);
    setCategorySource(null);
    setQuantity('1');
    setUnitPrice('');
    setUnitCost('');
    setTaxRate('0');
    setPaymentMethod('Mobile Money');
    setStatus('Paid');
    setBalanceDueInput('');
    setCreditDueDate('');
    setNotes('');
  };

  const handleEdit = (row: SaleRecord) => {
    setEditingId(row.id);
    setInvoiceNoTouched(true);
    setInvoiceNo(row.invoiceNo);
    setDate(row.date);
    setCustomerName(row.customerName);
    setCustomCustomerMode(
      row.customerName.trim().length > 0 &&
        row.customerName !== WALK_IN_CUSTOMER &&
        !customerOptions.some(
          (c) => getCustomerLabel(c).toLowerCase() === row.customerName.trim().toLowerCase()
        )
    );
    setItemDescription(row.itemDescription);
    setCustomItemMode(
      row.itemDescription.trim().length > 0 &&
        !stockedItems.some((item) => item.name === row.itemDescription)
    );
    setCategory(row.category);
    const detected = detectCategoryFromCatalog(row.itemDescription, inventory, purchases);
    setCategorySource(
      detected && detected.category.toLowerCase() === row.category.trim().toLowerCase()
        ? detected.source
        : null
    );
    setQuantity(String(row.quantity));
    setUnitPrice(String(row.unitPrice));
    if (typeof row.unitCost === 'number' && Number.isFinite(row.unitCost)) {
      setUnitCost(String(row.unitCost));
    } else if (typeof row.costOfSales === 'number' && Number.isFinite(row.costOfSales) && row.quantity > 0) {
      setUnitCost(String(round2(row.costOfSales / row.quantity)));
    } else {
      const q = (row.itemDescription || '').trim().toLowerCase();
      const invMatch = inventory.find(
        (item) =>
          item.name.trim().toLowerCase() === q ||
          (item.sku && item.sku.trim().toLowerCase() === q)
      );
      const purMatch = !invMatch
        ? purchases.find(
            (pur) =>
              pur.itemName.trim().toLowerCase() === q ||
              (pur.sku && pur.sku.trim().toLowerCase() === q)
          )
        : undefined;
      const fallbackCost = invMatch?.unitCost ?? purMatch?.unitCost;
      setUnitCost(fallbackCost !== undefined ? String(fallbackCost) : '');
    }
    setTaxRate(String(row.taxRate));
    setPaymentMethod(row.paymentMethod);
    setStatus(row.status);
    const existingBreakdown = resolveSalePaymentBreakdown(row.total, {
      balanceDue: row.balanceDue,
      amountPaid: row.amountPaid,
      status: row.status,
    });
    setBalanceDueInput(String(existingBreakdown.balanceDue));
    setCreditDueDate('');
    setNotes(row.notes || '');
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !itemDescription.trim() || duplicateInvoice) return;
    setSaving(true);
    try {
      const parsedQty = parseFloat(quantity) || 0;
      const parsedUnitPrice = parseFloat(unitPrice) || 0;
      const hasCost = unitCost.trim() !== '';
      const parsedUnitCost = hasCost ? Math.max(0, parseFloat(unitCost) || 0) : undefined;
      const derivedCostOfSales =
        parsedUnitCost !== undefined ? round2(parsedQty * parsedUnitCost) : undefined;
      const safeTaxRate = parseFloat(taxRate) || 0;
      const calcSubtotal = round2(parsedQty * parsedUnitPrice);
      const calcTax = round2(calcSubtotal * (safeTaxRate / 100));
      const calcTotal = round2(calcSubtotal + calcTax);
      const { amountPaid: finalAmountPaid, balanceDue: finalBalanceDue } =
        resolveSalePaymentBreakdown(calcTotal, {
          balanceDue: parsedBalanceInput,
          status,
        });
      const resolvedStatus: SaleStatus =
        finalBalanceDue > 0.01 ? (status === 'Overdue' ? 'Overdue' : 'Pending') : 'Paid';
      const saved = await onSave(
        {
          invoiceNo,
          date,
          customerName,
          itemDescription,
          category,
          quantity: parsedQty,
          unitPrice: parsedUnitPrice,
          ...(parsedUnitCost !== undefined ? { unitCost: parsedUnitCost } : {}),
          ...(derivedCostOfSales !== undefined ? { costOfSales: derivedCostOfSales } : {}),
          taxRate: safeTaxRate,
          paymentMethod,
          status: resolvedStatus,
          amountPaid: finalAmountPaid,
          balanceDue: finalBalanceDue,
          notes,
        },
        editingId || undefined,
        {
          dueDate: creditDueDate.trim() || undefined,
          customerPhone: selectedCustomer?.phone || undefined,
        }
      );
      const resolvedSale: SaleRecord = saved || {
        id: editingId || `tmp-${Date.now()}`,
        ownerId: profile?.ownerId || '',
        invoiceNo,
        date,
        customerName,
        itemDescription,
        category,
        quantity: parsedQty,
        unitPrice: parsedUnitPrice,
        ...(parsedUnitCost !== undefined ? { unitCost: parsedUnitCost } : {}),
        ...(derivedCostOfSales !== undefined ? { costOfSales: derivedCostOfSales } : {}),
        taxRate: safeTaxRate,
        subtotal: calcSubtotal,
        taxAmount: calcTax,
        total: calcTotal,
        amountPaid: finalAmountPaid,
        balanceDue: finalBalanceDue,
        paymentMethod,
        status: resolvedStatus,
        notes,
      };
      setLastSavedSale(resolvedSale);
      setNotice(
        finalBalanceDue > 0.01
          ? `Sale ${resolvedSale.invoiceNo} saved — Paid ${formatMoney(finalAmountPaid, currency)}, Cash Owed ${formatMoney(finalBalanceDue, currency)} linked to Credit & Debtors.`
          : `Sale ${resolvedSale.invoiceNo} saved. Ready to issue a shareable JPEG, PNG, or PDF receipt.`
      );
      resetForm(editingId ? sales : [{ invoiceNo } as SaleRecord, ...sales]);
    } finally {
      setSaving(false);
    }
  };

  const openSaleReceipt = (sale: SaleRecord, sourceSales: SaleRecord[] = sales) => {
    const existsInSales = sourceSales.some((s) => s.id === sale.id);
    const mergedSales = existsInSales ? sourceSales : [sale, ...sourceSales];
    setActiveReceipt(buildReceiptFromSaleGroup(sale, mergedSales, posReceipts, customers, profile, inventory));
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matches = sales.filter((s) => {
      if (statusFilter !== 'All' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.invoiceNo.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        s.itemDescription.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
      );
    });
    return matches.sort((a, b) => compareChronological(b, a));
  }, [sales, search, statusFilter]);

  const filteredTotal = filtered.reduce((sum, s) => sum + s.total, 0);

  return (
    <div className="space-y-6">
      <SheetHeader
        title="Sales & Invoices Sheet"
        description="Log customer invoices with automatic subtotal, tax, and total calculations."
        secondaryAction={
          <button
            type="button"
            onClick={() =>
              exportRowsToCSV(
                'sales-ledger',
                [
                  { key: 'invoiceNo', label: 'Invoice No' },
                  { key: 'date', label: 'Date' },
                  { key: 'customerName', label: 'Customer' },
                  { key: 'itemDescription', label: 'Description' },
                  { key: 'category', label: 'Category' },
                  { key: 'quantity', label: 'Qty' },
                  { key: 'unitPrice', label: 'Unit Price' },
                  { key: 'unitCost', label: 'Unit Cost' },
                  { key: 'costOfSales', label: 'Cost of Sales' },
                  { key: 'grossProfit', label: 'Gross Profit' },
                  { key: 'taxRate', label: 'Tax %' },
                  { key: 'total', label: 'Total' },
                  { key: 'amountPaid', label: 'Amount Paid' },
                  { key: 'balanceDue', label: 'Cash Owed / Balance' },
                  { key: 'paymentMethod', label: 'Payment Method' },
                  { key: 'status', label: 'Status' },
                  { key: 'notes', label: 'Notes' },
                ],
                filtered.map((row) => {
                  const rowCogs = round2(calculateSaleCOGS(row, inventory, purchases, costLookup));
                  const rowUnitCost =
                    typeof row.unitCost === 'number' && Number.isFinite(row.unitCost)
                      ? row.unitCost
                      : row.quantity > 0
                        ? round2(rowCogs / row.quantity)
                        : 0;
                  const payBreakdown = resolveSalePaymentBreakdown(row.total, {
                    balanceDue: row.balanceDue,
                    amountPaid: row.amountPaid,
                    status: row.status,
                  });
                  return {
                    ...row,
                    unitCost: rowUnitCost,
                    costOfSales: rowCogs,
                    grossProfit: round2(row.subtotal - rowCogs),
                    amountPaid: payBreakdown.amountPaid,
                    balanceDue: payBreakdown.balanceDue,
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
        primaryActionLabel={formOpen ? 'Hide Form' : 'New Sale Entry'}
        onPrimaryAction={() => setFormOpen((v) => !v)}
      />

      {notice && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          <span>{notice}</span>
          <div className="flex items-center gap-2 shrink-0">
            {lastSavedSale && (
              <button
                type="button"
                onClick={() => openSaleReceipt(lastSavedSale)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-xs font-semibold cursor-pointer"
              >
                <ReceiptText className="w-3.5 h-3.5" />
                <span>Issue Receipt (PDF / PNG / JPEG)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                setLastSavedSale(null);
              }}
              aria-label="Dismiss notice"
              className="p-1 rounded hover:bg-emerald-100 text-emerald-800 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Data Entry Form Panel */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setFormOpen((v) => !v)}
          className="w-full px-6 py-3.5 flex items-center justify-between text-left bg-slate-50/80 border-b border-slate-200 cursor-pointer"
        >
          <span className="font-display text-sm font-bold text-[#1C0E05]">
            {editingId ? `Editing Sale (${invoiceNo})` : 'Sales Data Entry Form'}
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
              <FormField label="Invoice No." required>
                <div className="space-y-1">
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.code}
                    value={invoiceNo}
                    onChange={(e) => {
                      setInvoiceNoTouched(true);
                      setInvoiceNo(e.target.value);
                    }}
                    placeholder="RCP-1001"
                    className={`${inputClass} font-mono ${duplicateInvoice ? 'border-rose-400 focus:border-rose-500' : ''}`}
                  />
                  {duplicateInvoice && (
                    <p className="text-[11px] font-medium text-rose-700">
                      Invoice {duplicateInvoice} already exists. Choose a unique number.
                    </p>
                  )}
                </div>
              </FormField>
              <FormField label="Sale Date" required>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </FormField>
              <FormField label="Customer Name" required>
                {customerOptions.length > 0 ? (
                  <div className="space-y-1.5">
                    <AddableSelect
                      required={!customCustomerMode}
                      value={
                        customCustomerMode
                          ? customerName
                          : customerName === WALK_IN_CUSTOMER
                            ? WALK_IN_CUSTOMER
                            : selectedCustomer
                              ? getCustomerLabel(selectedCustomer)
                              : customerName
                      }
                      onChange={(val) => handleSelectCustomerOption(val)}
                      onAddCustom={(val) => {
                        setCustomCustomerMode(false);
                        setCustomerName(val);
                      }}
                      options={[
                        { value: WALK_IN_CUSTOMER, label: WALK_IN_CUSTOMER },
                        ...customerOptions.map((c) => {
                          const label = getCustomerLabel(c);
                          return {
                            value: label,
                            label: `${label}${c.phone ? ` — ${c.phone}` : ''}`,
                          };
                        }),
                      ]}
                      listKey="sale_customers"
                      placeholderOption="Select customer from Customers..."
                      addPlaceholder="Enter new customer name..."
                      addTitle="Add new customer"
                      maxLength={LIMITS.name}
                      trailingOptions={[
                        { value: CUSTOM_CUSTOMER_OPTION, label: 'Other / New Customer...' },
                      ]}
                    />
                    {customCustomerMode && (
                      <input
                        type="text"
                        required
                        maxLength={LIMITS.name}
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Enter customer name"
                        className={inputClass}
                      />
                    )}
                    {selectedCustomer && (
                      <p className="text-[11px] font-medium text-teal-700">
                        From Customers sheet
                        {selectedCustomer.phone ? ` · ${selectedCustomer.phone}` : ''}
                        {selectedCustomer.segment ? ` · ${selectedCustomer.segment}` : ''}
                      </p>
                    )}
                  </div>
                ) : (
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.name}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Enter customer name"
                    className={inputClass}
                  />
                )}
              </FormField>
              <FormField label="Category" required>
                <div className="space-y-1">
                  <AddableSelect
                    value={category}
                    onChange={(val) => {
                      setCategory(val);
                      setCategorySource(null);
                    }}
                    options={availableCategories}
                    listKey="sale_categories"
                    addPlaceholder="New sales category..."
                    addTitle="Add new category"
                    maxLength={LIMITS.category}
                    required
                  />
                  {categorySource && (
                    <p className="text-[11px] font-medium text-teal-700">
                      Auto-detected from {categorySource}
                    </p>
                  )}
                </div>
              </FormField>

              <FormField label="Item or Service Description" required className="sm:col-span-2 lg:col-span-2">
                {stockedItems.length > 0 ? (
                  <div className="space-y-2">
                    <AddableSelect
                      required={!customItemMode}
                      value={
                        customItemMode
                          ? itemDescription
                          : selectedInventoryItem
                            ? selectedInventoryItem.name
                            : itemDescription
                      }
                      onChange={(val) => handleSelectItemOption(val)}
                      onAddCustom={(val) => {
                        setCustomItemMode(false);
                        setItemDescription(val);
                        applyCategoryDetection(val);
                      }}
                      options={stockedItems.map((item) => ({
                        value: item.name,
                        label: `${item.name} — ${getQtyLeft(item)} ${item.unit || 'units'} left · ${formatMoney(item.sellingPrice, currency)}`,
                      }))}
                      listKey="sale_items"
                      placeholderOption="Select available item from Inventory..."
                      addPlaceholder="New item or service description..."
                      addTitle="Add new item or service"
                      maxLength={LIMITS.description}
                      trailingOptions={[
                        { value: CUSTOM_ITEM_OPTION, label: 'Other / Custom Service...' },
                      ]}
                    />

                    {customItemMode && (
                      <input
                        type="text"
                        required
                        maxLength={LIMITS.description}
                        value={itemDescription}
                        onChange={(e) => handleCustomItemChange(e.target.value)}
                        placeholder="Enter custom item or service description"
                        className={inputClass}
                      />
                    )}

                    {selectedInventoryItem && (
                      <p
                        className={`text-[11px] font-medium tabular-nums ${
                          exceedsStock ? 'text-amber-700' : 'text-teal-700'
                        }`}
                      >
                        {exceedsStock
                          ? `Only ${availableForSale} ${selectedInventoryItem.unit || 'units'} left in stock.`
                          : `${selectedQtyLeft} ${selectedInventoryItem.unit || 'units'} left · Unit price & category auto-filled`}
                      </p>
                    )}

                    {!selectedInventoryItem && !customItemMode && outOfStockCount > 0 && (
                      <p className="text-[11px] text-[#4E2B16]">
                        Showing {stockedItems.length} item{stockedItems.length === 1 ? '' : 's'} with stock left ({outOfStockCount} out-of-stock item{outOfStockCount === 1 ? '' : 's'} hidden).
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <input
                      type="text"
                      required
                      maxLength={LIMITS.description}
                      value={itemDescription}
                      onChange={(e) => handleCustomItemChange(e.target.value)}
                      placeholder="e.g. Super Grade Maize Flour (50kg Bag)"
                      className={inputClass}
                    />
                    <p className="text-[11px] text-[#4E2B16]">
                      No stocked items in Inventory yet. Add stock to enable the dropdown.
                    </p>
                  </div>
                )}
              </FormField>
              <FormField label="Quantity" required>
                <input
                  type="number"
                  required
                  min="0"
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </FormField>
              <FormField label={`Selling Price / Unit (${currency})`} required>
                <div className="space-y-1">
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={unitPrice}
                    onChange={(e) => setUnitPrice(e.target.value)}
                    placeholder="0"
                    className={`${inputClass} font-mono tabular-nums ${
                      isPriceAdjusted ? 'border-amber-400 bg-amber-50/40' : ''
                    }`}
                  />
                  {catalogSellingPrice !== null && (
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className={isPriceAdjusted ? 'text-amber-700 font-medium tabular-nums' : 'text-[#633A1E] tabular-nums'}>
                        {isPriceAdjusted
                          ? `Adjusted (Catalog: ${formatMoney(catalogSellingPrice, currency)})`
                          : `Catalog: ${formatMoney(catalogSellingPrice, currency)}`}
                      </span>
                      {isPriceAdjusted && (
                        <button
                          type="button"
                          onClick={() => setUnitPrice(String(catalogSellingPrice))}
                          className="inline-flex items-center gap-0.5 text-teal-700 hover:text-teal-800 font-medium underline cursor-pointer shrink-0"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                          Reset
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </FormField>

              <FormField label={`Cost of Sales / Unit (${currency})`}>
                <div className="space-y-1">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    placeholder={catalogUnitCost !== null ? String(catalogUnitCost) : '0'}
                    className={`${inputClass} font-mono tabular-nums ${
                      isCostAdjusted ? 'border-amber-400 bg-amber-50/40' : ''
                    }`}
                  />
                  {catalogUnitCost !== null ? (
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className={isCostAdjusted ? 'text-amber-700 font-medium tabular-nums' : 'text-[#633A1E] tabular-nums'}>
                        {isCostAdjusted
                          ? `Adjusted (Catalog: ${formatMoney(catalogUnitCost, currency)})`
                          : `Catalog: ${formatMoney(catalogUnitCost, currency)}`}
                      </span>
                      {isCostAdjusted && (
                        <button
                          type="button"
                          onClick={() => setUnitCost(String(catalogUnitCost))}
                          className="inline-flex items-center gap-0.5 text-teal-700 hover:text-teal-800 font-medium underline cursor-pointer shrink-0"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                          Reset
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#633A1E]">Optional cost per unit for profit &amp; COGS</p>
                  )}
                </div>
              </FormField>

              <FormField label="Tax Rate (%)">
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </FormField>
              <FormField label="Payment Method" required>
                <AddableSelect
                  value={paymentMethod}
                  onChange={(val) => setPaymentMethod(val as SalePaymentMethod)}
                  options={SALE_PAYMENT_METHODS}
                  listKey="sale_payment_methods"
                  addPlaceholder="New payment method..."
                  addTitle="Add new payment method"
                  maxLength={40}
                  required
                />
              </FormField>
              <FormField label="Payment Status" required>
                <AddableSelect
                  value={status}
                  onChange={(val) => {
                    const nextStatus = val as SaleStatus;
                    setStatus(nextStatus);
                    if (nextStatus === 'Paid') {
                      setBalanceDueInput('0');
                    } else if (
                      balanceDueInput.trim() === '' ||
                      (parseFloat(balanceDueInput) || 0) <= 0
                    ) {
                      setBalanceDueInput(previewTotal > 0 ? String(previewTotal) : '');
                    }
                  }}
                  options={SALE_STATUSES}
                  listKey="sale_statuses"
                  addPlaceholder="New payment status..."
                  addTitle="Add new payment status"
                  maxLength={40}
                  required
                />
              </FormField>

              <FormField label={`Cash Owed / Balance Unpaid (${currency})`}>
                <div className="space-y-1">
                  <input
                    type="number"
                    min="0"
                    max={previewTotal > 0 ? previewTotal : undefined}
                    step="0.01"
                    value={balanceDueInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setBalanceDueInput(val);
                      const parsed = parseFloat(val) || 0;
                      if (val.trim() !== '' && parsed > 0.01) {
                        setStatus((prev) => (prev === 'Overdue' ? 'Overdue' : 'Pending'));
                      } else if (val.trim() !== '' && parsed <= 0.01) {
                        setStatus('Paid');
                      }
                    }}
                    placeholder={status === 'Paid' ? '0' : String(previewTotal)}
                    className={`${inputClass} font-mono tabular-nums ${
                      previewBalanceDue > 0.01 ? 'border-amber-400 bg-amber-50/40' : ''
                    }`}
                  />
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className={previewBalanceDue > 0.01 ? 'text-amber-800 font-medium' : 'text-[#633A1E]'}>
                      {previewBalanceDue > 0.01
                        ? 'Linked to Credit & Debtors'
                        : 'Paid in full'}
                    </span>
                    {previewTotal > 0 && (
                      <div className="flex items-center gap-2 shrink-0">
                        {previewBalanceDue > 0.01 && (
                          <button
                            type="button"
                            onClick={() => {
                              setBalanceDueInput('0');
                              setStatus('Paid');
                            }}
                            className="text-teal-700 hover:text-teal-900 font-medium underline cursor-pointer"
                          >
                            Mark paid
                          </button>
                        )}
                        {previewBalanceDue < previewTotal - 0.01 && (
                          <button
                            type="button"
                            onClick={() => {
                              setBalanceDueInput(String(previewTotal));
                              setStatus((prev) => (prev === 'Overdue' ? 'Overdue' : 'Pending'));
                            }}
                            className="text-amber-800 hover:text-amber-950 font-medium underline cursor-pointer"
                          >
                            Full owed
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </FormField>

              <FormField label={`Amount Paid (Auto, ${currency})`}>
                <div className="space-y-1">
                  <div className="h-[38px] px-3 rounded-lg border border-emerald-200 bg-emerald-50/70 flex items-center justify-between font-mono tabular-nums text-sm font-bold text-emerald-800">
                    <span>{formatMoney(previewAmountPaid, currency)}</span>
                    <span className="text-[10px] font-sans font-semibold uppercase tracking-wide text-emerald-700">
                      Auto
                    </span>
                  </div>
                  <p className="text-[11px] text-[#633A1E]">
                    Total ({formatMoney(previewTotal, currency)}) minus Cash Owed
                  </p>
                </div>
              </FormField>

              {previewBalanceDue > 0.01 && (
                <FormField label="Credit Due Date (optional)">
                  <input
                    type="date"
                    value={creditDueDate}
                    onChange={(e) => setCreditDueDate(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </FormField>
              )}

              <FormField
                label="Notes (optional)"
                className={
                  previewBalanceDue > 0.01 ? 'sm:col-span-1 lg:col-span-1' : 'sm:col-span-2 lg:col-span-2'
                }
              >
                <textarea
                  rows={2}
                  maxLength={LIMITS.notes}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Delivery reference, PO number, or pricing adjustment remarks"
                  className={textareaClass}
                />
              </FormField>
              <div className="sm:col-span-2 lg:col-span-2 bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] text-[#4E2B16]">Calculated Total</div>
                  <div className="font-mono tabular-nums text-lg font-bold text-[#1C0E05]">
                    {formatMoney(previewTotal, currency)}
                  </div>
                  <div className="text-[10px] font-mono tabular-nums text-[#633A1E]">
                    Sub {formatMoney(previewSubtotal, currency)} + Tax {formatMoney(previewTax, currency)}
                  </div>
                </div>
                <div className="text-right space-y-0.5 tabular-nums">
                  <div className="text-[11px] text-emerald-700 font-semibold font-mono">
                    Paid: {formatMoney(previewAmountPaid, currency)}
                  </div>
                  {previewBalanceDue > 0.01 && (
                    <div className="text-[11px] text-amber-800 font-bold font-mono">
                      Owed: {formatMoney(previewBalanceDue, currency)}
                    </div>
                  )}
                  <div className="text-[11px] text-[#4E2B16]">
                    Cost:{' '}
                    <span className="font-mono font-semibold text-[#1C0E05]">
                      {formatMoney(previewCostOfSales, currency)}
                    </span>
                  </div>
                  <div
                    className={`text-xs font-mono font-bold ${
                      previewGrossProfit < 0 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    Profit: {formatMoney(previewGrossProfit, currency)}
                    {previewSubtotal > 0 ? ` (${previewMarginPct.toFixed(1)}%)` : ''}
                  </div>
                </div>
              </div>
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
                {saving ? 'Saving...' : editingId ? 'Update Sale' : 'Add Sale Entry'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Filter Toolbar & Spreadsheet Grid */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#633A1E] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice, customer, or item..."
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['All', ...SALE_STATUSES] as const).map((st) => (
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
                  <th className="py-2.5 px-4 font-medium whitespace-nowrap">Invoice</th>
                  <th className="py-2.5 px-4 font-medium whitespace-nowrap">Date</th>
                  <th className="py-2.5 px-4 font-medium">Customer</th>
                  <th className="py-2.5 px-4 font-medium">Description</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Qty</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Unit Price</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Cost / Profit</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Total</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Paid / Owed</th>
                  <th className="py-2.5 px-4 font-medium">Method</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((row) => {
                  const rowCogs = round2(calculateSaleCOGS(row, inventory, purchases, costLookup));
                  const rowProfit = round2(row.subtotal - rowCogs);
                  const rowPay = resolveSalePaymentBreakdown(row.total, {
                    balanceDue: row.balanceDue,
                    amountPaid: row.amountPaid,
                    status: row.status,
                  });
                  return (
                  <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-xs font-medium text-[#1C0E05] whitespace-nowrap">
                      {row.invoiceNo}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#3E200F] whitespace-nowrap">
                      {formatDateShort(row.date)}
                    </td>
                    <td className="py-2.5 px-4 text-[#1C0E05] font-medium whitespace-nowrap">
                      {row.customerName}
                    </td>
                    <td className="py-2.5 px-4 text-[#3E200F] max-w-[220px] truncate">
                      {row.itemDescription}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#2E170A]">
                      {row.quantity}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#2E170A] whitespace-nowrap">
                      {formatMoney(row.unitPrice, currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="text-xs text-[#4E2B16]">
                        {formatMoney(rowCogs, currency)}
                      </div>
                      <div
                        className={`text-[10px] font-semibold ${
                          rowProfit < 0 ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {rowProfit >= 0 ? '+' : ''}
                        {formatMoney(rowProfit, currency)}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                      {formatMoney(row.total, currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="text-xs text-emerald-700 font-medium">
                        {formatMoney(rowPay.amountPaid, currency)}
                      </div>
                      {rowPay.balanceDue > 0.01 ? (
                        <div className="text-[10px] font-bold text-amber-800">
                          Owed: {formatMoney(rowPay.balanceDue, currency)}
                        </div>
                      ) : (
                        <div className="text-[10px] text-[#633A1E]">Cleared</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#3E200F] whitespace-nowrap">
                      {row.paymentMethod}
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
                              const msg = await onDelete(row.id);
                              setConfirmDeleteId(null);
                              setLastSavedSale(null);
                              setNotice(
                                msg ||
                                  `Sale ${row.invoiceNo} deleted — Stock Left recalculated automatically.`
                              );
                              window.setTimeout(() => setNotice(null), 5500);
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
                            onClick={() => openSaleReceipt(row)}
                            aria-label={`Issue receipt for ${row.invoiceNo}`}
                            title="Issue / Share Receipt (PDF, PNG, JPEG)"
                            className="p-1.5 rounded-md text-[#166534] hover:text-[#14532D] hover:bg-emerald-50 transition-colors cursor-pointer"
                          >
                            <ReceiptText className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEdit(row)}
                            aria-label={`Edit ${row.invoiceNo}`}
                            className="p-1.5 rounded-md text-[#633A1E] hover:text-teal-700 hover:bg-teal-50 transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(row.id)}
                            aria-label={`Delete ${row.invoiceNo}`}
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
              {sales.length === 0
                ? 'No sales recorded yet. Fill out the form above to add your first invoice.'
                : 'No sales match your current search or filter.'}
            </div>
          )}
        </div>
      </section>

      <ItemStockSalesSummary
        inventory={inventory}
        sales={sales}
        currency={currency}
        filenamePrefix="sales-item-summary"
      />

      <ThermalReceiptModal
        receipt={activeReceipt?.receipt || null}
        profile={profile}
        currency={currency}
        customerPhone={activeReceipt?.meta.customerPhone}
        displayPaymentMethod={activeReceipt?.meta.displayPaymentMethod}
        isSalesSheetReceipt={activeReceipt?.meta.isSalesSheetReceipt}
        onClose={() => setActiveReceipt(null)}
      />
    </div>
  );
};
