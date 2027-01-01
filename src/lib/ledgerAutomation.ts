import {
  compareChronological,
  computeRenumberedInventory,
  formatMoney,
  nextUniqueCode,
} from './formatters';
import { buildMonthlyPLSeries } from './ledgerAnalytics';
import { sanitizeUgandaWhatsAppPhone } from './ugandaPos';
import { clipStr, deriveInventoryStatus, LIMITS, round2, todayISO } from './validation';
import type {
  CurrencyCode,
  ExpensePaymentMethod,
  ExpenseRecord,
  ExpenseStatus,
  InventoryItem,
  PurchaseRecord,
  SaleRecord,
  SheetId,
  WorkbookData,
} from '../types/workbook';

export interface LiveSyncMeta {
  connected: boolean;
  fromCache: boolean;
  hasPendingWrites: boolean;
  lastSyncedAt: Date | null;
  updateCount: number;
}

export const CASHIER_SALARY_RATE = 0.3;
export const CASHIER_SALARY_ID_PREFIX = 'exp-csal-';
export const CASHIER_SALARY_REF_PREFIX = 'CSAL-';

export function isAutoCashierSalaryExpense(expense: Pick<ExpenseRecord, 'id' | 'refNo'>): boolean {
  const id = (expense.id || '').trim();
  const ref = (expense.refNo || '').trim().toUpperCase();
  return id.startsWith(CASHIER_SALARY_ID_PREFIX) || ref.startsWith(CASHIER_SALARY_REF_PREFIX);
}

export function getMonthEndISO(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec((monthKey || '').trim());
  if (!match) return todayISO();
  const year = Number(match[1]);
  const month = Number(match[2]);
  const lastDay = new Date(year, month, 0).getDate();
  return `${match[1]}-${match[2]}-${String(lastDay).padStart(2, '0')}`;
}

function formatMonthLongLabel(monthKey: string): string {
  const d = new Date(`${monthKey}-01T00:00:00`);
  if (Number.isNaN(d.getTime())) return monthKey;
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function resolveCashierPayeeName(data: WorkbookData): string {
  const seen = new Set<string>();
  const names: string[] = [];
  const pushName = (raw?: string) => {
    const clean = (raw || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    names.push(clean);
  };

  for (const u of data.posUsers || []) {
    if (u.status === 'Active' && u.role === 'Cashier') {
      pushName(u.fullName);
    }
  }
  if (names.length === 0) {
    for (const s of data.staff || []) {
      if (s.status === 'Active' && (s.role || '').toLowerCase().includes('cashier')) {
        pushName(s.fullName);
      }
    }
  }
  if (names.length === 0) return 'Cashier';
  return clipStr(names.join(', '), LIMITS.name) || 'Cashier';
}

export interface CashierRecipient {
  name: string;
  phone: string;
  intlPhone: string;
  source: 'pos_user' | 'staff';
}

export function resolveCashierRecipients(data: Pick<WorkbookData, 'posUsers' | 'staff'>): CashierRecipient[] {
  const seen = new Set<string>();
  const recipients: CashierRecipient[] = [];

  const pushRecipient = (nameRaw: string | undefined, phoneRaw: string | undefined, source: 'pos_user' | 'staff') => {
    const name = (nameRaw || '').trim();
    if (!name) return;
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    const phone = (phoneRaw || '').trim();
    recipients.push({
      name,
      phone,
      intlPhone: sanitizeUgandaWhatsAppPhone(phone),
      source,
    });
  };

  for (const u of data.posUsers || []) {
    if (u.status === 'Active' && u.role === 'Cashier') {
      pushRecipient(u.fullName, u.phone, 'pos_user');
    }
  }
  if (recipients.length === 0) {
    for (const s of data.staff || []) {
      if (s.status === 'Active' && (s.role || '').toLowerCase().includes('cashier')) {
        pushRecipient(s.fullName, s.phone, 'staff');
      }
    }
  }
  return recipients;
}

export function isEffectedCashierSalaryExpense(
  expense: Pick<ExpenseRecord, 'id' | 'refNo' | 'status' | 'amount'>
): boolean {
  return (
    isAutoCashierSalaryExpense(expense) &&
    expense.status === 'Paid' &&
    (Number(expense.amount) || 0) > 0
  );
}

export function getCashierSalarySlipKey(
  expense: Pick<ExpenseRecord, 'id' | 'amount' | 'date'>
): string {
  return `${expense.id}:${round2(Number(expense.amount) || 0)}:${(expense.date || '').slice(0, 10)}`;
}

function getSentSalaryStorageKey(ownerId: string): string {
  return `ledgersheet_sent_salary_wa_${ownerId}`;
}

export function loadSentSalarySlipKeys(ownerId: string): Set<string> {
  if (!ownerId) return new Set();
  try {
    const raw = window.localStorage.getItem(getSentSalaryStorageKey(ownerId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === 'string'));
  } catch {
    return new Set();
  }
}

export function markSalarySlipSent(ownerId: string, slipKey: string): Set<string> {
  const next = loadSentSalarySlipKeys(ownerId);
  if (!ownerId || !slipKey) return next;
  next.add(slipKey);
  try {
    // Keep the storage footprint compact (latest 120 slips)
    const trimmed = Array.from(next).slice(-120);
    window.localStorage.setItem(getSentSalaryStorageKey(ownerId), JSON.stringify(trimmed));
    return new Set(trimmed);
  } catch {
    return next;
  }
}

export function buildCashierSalaryWhatsAppMessage(
  expense: Pick<ExpenseRecord, 'refNo' | 'date' | 'vendor' | 'amount' | 'paymentMethod' | 'notes'>,
  recipientName: string,
  businessName: string,
  currency: CurrencyCode = 'UGX'
): string {
  const monthKeyMatch = /(\d{4}-\d{2})/.exec(expense.refNo || expense.date || '');
  const periodLabel = monthKeyMatch ? formatMonthLongLabel(monthKeyMatch[1]) : (expense.date || 'Month-End');
  const gpMatch = /Gross Profit\s*\(([^)]+)\)/i.exec(expense.notes || '');
  const payee = (recipientName || expense.vendor || 'Cashier').trim();
  const biz = (businessName || 'Your Business').trim();

  const lines = [
    `*${biz} — Salary Payment Confirmed*`,
    `Hello ${payee},`,
    '',
    `Your month-end cashier salary payment has been effected.`,
    `Period: ${periodLabel}`,
    `Reference: ${expense.refNo}`,
    `Payment Date: ${expense.date}`,
    ...(gpMatch ? [`Gross Profit Base: ${gpMatch[1]} (${currency})`] : []),
    `Commission Rate: 30% of Gross Profit`,
    `*Amount Paid: ${formatMoney(Number(expense.amount) || 0, currency)}*`,
    `Method: ${expense.paymentMethod || 'Cash'}`,
    `Status: Paid`,
    '',
    'Thank you for your hard work and dedication!',
  ];
  return lines.join('\n');
}

export function buildCashierSalaryWhatsAppUrl(
  expense: Pick<ExpenseRecord, 'refNo' | 'date' | 'vendor' | 'amount' | 'paymentMethod' | 'notes'>,
  recipientName: string,
  recipientPhone: string | undefined,
  businessName: string,
  currency: CurrencyCode = 'UGX'
): string {
  const message = buildCashierSalaryWhatsAppMessage(expense, recipientName, businessName, currency);
  const intlPhone = sanitizeUgandaWhatsAppPhone(recipientPhone);
  const encoded = encodeURIComponent(message);
  return intlPhone ? `https://wa.me/${intlPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export interface CashierSalaryUpdate {
  id: string;
  monthKey: string;
  monthLabel: string;
  action: 'create' | 'update';
  refNo: string;
  date: string;
  vendor: string;
  category: string;
  description: string;
  grossProfit: number;
  amount: number;
  paymentMethod: ExpensePaymentMethod;
  status: ExpenseStatus;
  notes: string;
}

export interface ChronologicalRefPlan {
  totalChanges: number;
  expenseUpdates: { id: string; oldRefNo: string; newRefNo: string }[];
  saleUpdates: { id: string; oldInvoiceNo: string; newInvoiceNo: string; newNotes?: string }[];
  purchaseUpdates: { id: string; oldPurchaseNo: string; newPurchaseNo: string; newSku?: string }[];
  posReceiptUpdates: { id: string; oldReceiptNo: string; newReceiptNo: string }[];
  inventoryUpdates: { id: string; oldSku: string; newSku: string }[];
  posAccountUpdates: { id: string; newRefNo: string; newDescription: string }[];
  creditUpdates: { id: string; newReceiptNo: string; newNotes?: string }[];
}

export type AutomationTaskKind =
  | 'suppliers'
  | 'customers'
  | 'inventory_status'
  | 'overdue_sales'
  | 'overdue_credits'
  | 'invoice_math'
  | 'duplicate_skus'
  | 'cashier_salary'
  | 'chronological_refs';

export interface AutomationTask {
  kind: AutomationTaskKind;
  label: string;
  description: string;
  sheet: SheetId;
  count: number;
  samples: string[];
}

export interface AutomationPlan {
  totalActions: number;
  tasks: AutomationTask[];
  missingSuppliers: { name: string; category: string; note: string }[];
  missingCustomers: { name: string; note: string }[];
  inventoryUpdates: {
    id: string;
    sku: string;
    name: string;
    stockValue: number;
    status: InventoryItem['status'];
  }[];
  overdueSaleUpdates: { id: string; invoiceNo: string }[];
  overdueCreditUpdates: { id: string; creditRef: string }[];
  invoiceMathUpdates: {
    id: string;
    invoiceNo: string;
    subtotal: number;
    taxAmount: number;
    total: number;
  }[];
  skuRenumberPlan: {
    ordered: InventoryItem[];
    changed: { item: InventoryItem; oldSku: string; newSku: string }[];
    purchaseSkuUpdates: { id: string; purchaseNo: string; newSku: string }[];
  } | null;
  cashierSalaryUpdates: CashierSalaryUpdate[];
  chronologicalRefPlan: ChronologicalRefPlan;
}

export interface LiveActivityItem {
  id: string;
  sheet: SheetId;
  type: 'Sale' | 'Purchase' | 'Expense' | 'POS';
  ref: string;
  title: string;
  subtitle: string;
  amount: number;
  direction: 'in' | 'out';
  date: string;
  status: string;
}

function daysBetweenISO(olderIso: string, newerIso: string): number {
  const a = new Date(`${(olderIso || '').slice(0, 10)}T00:00:00`).getTime();
  const b = new Date(`${(newerIso || '').slice(0, 10)}T00:00:00`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.floor((b - a) / 86400000);
}

/**
 * Pure dry-run planner: inspects the live workbook state and computes every
 * safe, deterministic reconciliation & automation action before writing.
 */
export function planLedgerAutomation(data: WorkbookData): AutomationPlan {
  const today = todayISO();
  const suppliers = data.suppliers || [];

  // 1. Missing suppliers used on Stock Purchases or Inventory
  const supKeys = new Set(suppliers.map((s) => s.name.trim().toLowerCase()));
  const missingSuppliers: { name: string; category: string; note: string }[] = [];
  const addSup = (rawName: string | undefined, category: string, note: string) => {
    const clean = (rawName || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (supKeys.has(key)) return;
    supKeys.add(key);
    missingSuppliers.push({ name: clean, category, note });
  };
  for (const p of data.purchases) {
    addSup(p.supplier, p.category || '', `Auto-synced from Purchase ${p.purchaseNo}`);
  }
  for (const i of data.inventory) {
    addSup(i.supplier, i.category || '', `Auto-synced from Inventory ${i.sku}`);
  }

  // 2. Missing customers used on Sales or Credit Ledger
  const custKeys = new Set(data.customers.map((c) => c.name.trim().toLowerCase()));
  for (const c of data.customers) {
    if (c.company?.trim()) custKeys.add(c.company.trim().toLowerCase());
  }
  const missingCustomers: { name: string; note: string }[] = [];
  const addCust = (rawName: string | undefined, note: string) => {
    const clean = (rawName || '').trim();
    if (!clean || clean.toLowerCase() === 'walk-in customer') return;
    const key = clean.toLowerCase();
    if (custKeys.has(key)) return;
    custKeys.add(key);
    missingCustomers.push({ name: clean, note });
  };
  for (const s of data.sales) {
    addCust(s.customerName, `Auto-synced from Invoice ${s.invoiceNo}`);
  }
  for (const cr of data.customerCredits || []) {
    addCust(cr.customerName, `Auto-synced from Credit ${cr.creditRef}`);
  }

  // 3. Inventory stockValue & derived status drift
  const inventoryUpdates: AutomationPlan['inventoryUpdates'] = [];
  for (const item of data.inventory) {
    const expectedValue = round2((Number(item.quantity) || 0) * (Number(item.unitCost) || 0));
    const expectedStatus = deriveInventoryStatus(Number(item.quantity) || 0, Number(item.reorderLevel) || 0);
    if (Math.abs(expectedValue - (Number(item.stockValue) || 0)) > 0.01 || expectedStatus !== item.status) {
      inventoryUpdates.push({
        id: item.id,
        sku: item.sku,
        name: item.name,
        stockValue: expectedValue,
        status: expectedStatus,
      });
    }
  }

  // 4. Overdue Sales invoices (Pending > 30 days)
  const overdueSaleUpdates: { id: string; invoiceNo: string }[] = [];
  for (const s of data.sales) {
    if (s.status === 'Pending' && s.date && daysBetweenISO(s.date, today) > 30) {
      overdueSaleUpdates.push({ id: s.id, invoiceNo: s.invoiceNo });
    }
  }

  // 5. Overdue Credit Ledger balances (Open/Partial past dueDate)
  const overdueCreditUpdates: { id: string; creditRef: string }[] = [];
  for (const c of data.customerCredits || []) {
    if (
      (c.status === 'Open' || c.status === 'Partial') &&
      Number(c.balance) > 0.01 &&
      c.dueDate &&
      daysBetweenISO(c.dueDate, today) > 0
    ) {
      overdueCreditUpdates.push({ id: c.id, creditRef: c.creditRef });
    }
  }

  // 6. Invoice arithmetic mismatches (subtotal + tax = total)
  const invoiceMathUpdates: AutomationPlan['invoiceMathUpdates'] = [];
  for (const s of data.sales) {
    const qty = Number(s.quantity) || 0;
    const price = Number(s.unitPrice) || 0;
    const rate = Number(s.taxRate) || 0;
    const existingSub = Number(s.subtotal) || 0;
    const existingTax = Number(s.taxAmount) || 0;
    const existingTotal = Number(s.total) || 0;
    const subtotal = round2(qty * price);
    const taxAmount = round2(subtotal * (rate / 100));
    const total = round2(subtotal + taxAmount);

    // POS discounted lines store effectiveUnitPrice = round2(lineSubtotal / qty);
    // avoid flagging/corrupting valid lines where subtotal + tax == total and drift is solely rounding.
    const isPosRoundingOnly =
      (s.notes || '').startsWith('POS Receipt ') &&
      Math.abs(existingSub + existingTax - existingTotal) <= 0.5 &&
      Math.abs(existingSub - qty * price) <= Math.max(0.5, Math.abs(qty) * 0.01 + 0.01) &&
      Math.abs(round2(existingSub * (rate / 100)) - existingTax) <= 0.5;
    if (isPosRoundingOnly) continue;

    if (
      Math.abs(subtotal - existingSub) > 0.5 ||
      Math.abs(taxAmount - existingTax) > 0.5 ||
      Math.abs(total - existingTotal) > 0.5
    ) {
      invoiceMathUpdates.push({ id: s.id, invoiceNo: s.invoiceNo, subtotal, taxAmount, total });
    }
  }

  // 7. Chronological Reference Numbering across Expenses, Sales, Stock Purchases, POS Checkout & Inventory
  const earliestPurchaseDateByItemId = new Map<string, string>();
  for (const p of data.purchases) {
    const d = (p.date || '').slice(0, 10);
    if (!p.itemId || !d) continue;
    const prev = earliestPurchaseDateByItemId.get(p.itemId);
    if (!prev || d < prev) earliestPurchaseDateByItemId.set(p.itemId, d);
  }

  // 7a. Inventory SKUs (GRN-101+) ordered by creation date/time
  const invRenum =
    data.inventory.length > 0
      ? computeRenumberedInventory(data.inventory, 'GRN-', 101, 3, earliestPurchaseDateByItemId)
      : { ordered: [], changed: [], skuById: new Map<string, string>(), skuByOldSku: new Map<string, string>() };
  const chronoInventoryUpdates = invRenum.changed.map((c) => ({
    id: c.item.id,
    oldSku: c.oldSku,
    newSku: c.newSku,
  }));

  // 7b. Expenses (EXP-2001+) ordered by date & time; protect CSAL-YYYY-MM auto-salary rows
  const regularExpenses = [...(data.expenses || [])]
    .filter((e) => !isAutoCashierSalaryExpense(e))
    .sort(compareChronological);
  const chronoExpenseUpdates: ChronologicalRefPlan['expenseUpdates'] = [];
  regularExpenses.forEach((exp, idx) => {
    const newRefNo = `EXP-${String(2001 + idx).padStart(4, '0')}`;
    if (exp.refNo !== newRefNo) {
      chronoExpenseUpdates.push({ id: exp.id, oldRefNo: exp.refNo, newRefNo });
    }
  });

  // 7c. Stock Purchases (PO-3001+) ordered by date & time + synced Inventory SKU
  const sortedPurchases = [...(data.purchases || [])].sort(compareChronological);
  const chronoPurchaseUpdates: ChronologicalRefPlan['purchaseUpdates'] = [];
  sortedPurchases.forEach((p, idx) => {
    const newPurchaseNo = `PO-${String(3001 + idx).padStart(4, '0')}`;
    const mappedSku = p.itemId ? invRenum.skuById.get(p.itemId) : undefined;
    const skuChanged = Boolean(mappedSku && mappedSku !== p.sku);
    if (p.purchaseNo !== newPurchaseNo || skuChanged) {
      chronoPurchaseUpdates.push({
        id: p.id,
        oldPurchaseNo: p.purchaseNo,
        newPurchaseNo,
        ...(skuChanged ? { newSku: mappedSku } : {}),
      });
    }
  });

  // 7d. POS Checkout Receipts (POS-4001+) ordered by date & time + linked Sales/Accounts/Credits
  const sortedReceipts = [...(data.posReceipts || [])].sort(compareChronological);
  const chronoPosReceiptUpdates: ChronologicalRefPlan['posReceiptUpdates'] = [];
  const saleUpdateMap = new Map<
    string,
    { id: string; oldInvoiceNo: string; newInvoiceNo: string; newNotes?: string }
  >();
  const posAccountUpdateMap = new Map<string, { id: string; newRefNo: string; newDescription: string }>();
  const creditUpdateMap = new Map<string, { id: string; newReceiptNo: string; newNotes?: string }>();
  const posLinkedSaleIds = new Set<string>();
  const posReceiptOldNosLower = new Set<string>();

  const salesById = new Map<string, SaleRecord>();
  for (const s of data.sales || []) salesById.set(s.id, s);

  sortedReceipts.forEach((r, idx) => {
    if (r.saleId) posLinkedSaleIds.add(r.saleId);
    if (Array.isArray(r.saleIds)) {
      for (const sid of r.saleIds) {
        if (sid) posLinkedSaleIds.add(sid);
      }
    }
    const oldLower = (r.receiptNo || '').trim().toLowerCase();
    if (oldLower) posReceiptOldNosLower.add(oldLower);

    const newReceiptNo = `POS-${String(4001 + idx).padStart(4, '0')}`;
    if (r.receiptNo === newReceiptNo) return;

    const oldReceiptNo = r.receiptNo || '';
    chronoPosReceiptUpdates.push({ id: r.id, oldReceiptNo, newReceiptNo });

    // Linked Sales rows
    const linkedSaleIds = new Set<string>();
    if (r.saleId) linkedSaleIds.add(r.saleId);
    if (Array.isArray(r.saleIds)) {
      for (const sid of r.saleIds) {
        if (sid) linkedSaleIds.add(sid);
      }
    }
    for (const s of data.sales || []) {
      const invLower = (s.invoiceNo || '').trim().toLowerCase();
      if (linkedSaleIds.has(s.id) || (oldLower && invLower === oldLower)) {
        posLinkedSaleIds.add(s.id);
        const notesChanged =
          oldReceiptNo && (s.notes || '').includes(`POS Receipt ${oldReceiptNo}`);
        const newNotes = notesChanged
          ? clipStr(
              (s.notes || '').split(`POS Receipt ${oldReceiptNo}`).join(`POS Receipt ${newReceiptNo}`),
              LIMITS.notes
            )
          : undefined;
        saleUpdateMap.set(s.id, {
          id: s.id,
          oldInvoiceNo: s.invoiceNo,
          newInvoiceNo: newReceiptNo,
          ...(notesChanged ? { newNotes } : {}),
        });
      }
    }

    // Linked POS Account entries (Sale In / Refund Out)
    const oldRefundRefLower = oldLower ? `rf-${oldLower}` : '';
    for (const acc of data.posAccounts || []) {
      const refLower = (acc.refNo || '').trim().toLowerCase();
      if (acc.entryType === 'Sale In' && oldLower && refLower === oldLower) {
        const nextDesc =
          clipStr(
            oldReceiptNo
              ? (acc.description || '').split(oldReceiptNo).join(newReceiptNo)
              : acc.description || `POS Sale ${newReceiptNo}`,
            LIMITS.description
          ) || `POS Sale ${newReceiptNo}`;
        posAccountUpdateMap.set(acc.id, {
          id: acc.id,
          newRefNo: newReceiptNo,
          newDescription: nextDesc,
        });
      } else if (acc.entryType === 'Refund Out' && oldRefundRefLower && refLower === oldRefundRefLower) {
        const nextDesc =
          clipStr(
            oldReceiptNo
              ? (acc.description || '').split(oldReceiptNo).join(newReceiptNo)
              : acc.description || `Refund for ${newReceiptNo}`,
            LIMITS.description
          ) || `Refund for ${newReceiptNo}`;
        posAccountUpdateMap.set(acc.id, {
          id: acc.id,
          newRefNo: clipStr(`RF-${newReceiptNo}`, 40) || `RF-${newReceiptNo}`,
          newDescription: nextDesc,
        });
      }
    }

    // Linked Customer Credits
    for (const cr of data.customerCredits || []) {
      const crNoLower = (cr.receiptNo || '').trim().toLowerCase();
      if (cr.receiptId === r.id || (oldLower && crNoLower === oldLower)) {
        const notesChanged = oldReceiptNo && (cr.notes || '').includes(oldReceiptNo);
        const newNotes = notesChanged
          ? clipStr((cr.notes || '').split(oldReceiptNo).join(newReceiptNo), LIMITS.notes)
          : undefined;
        creditUpdateMap.set(cr.id, {
          id: cr.id,
          newReceiptNo,
          ...(notesChanged ? { newNotes } : {}),
        });
      }
    }
  });

  // 7e. Standalone Sales Invoices (RCP-1001+) ordered by date & time
  const standaloneSales = (data.sales || [])
    .filter((s) => {
      if (posLinkedSaleIds.has(s.id)) return false;
      const invTrim = (s.invoiceNo || '').trim();
      const invLower = invTrim.toLowerCase();
      if (invLower && posReceiptOldNosLower.has(invLower)) return false;
      if (invTrim.toUpperCase().startsWith('POS-')) return false;
      return true;
    })
    .sort(compareChronological);

  standaloneSales.forEach((s, idx) => {
    const newInvoiceNo = `RCP-${String(1001 + idx).padStart(4, '0')}`;
    if (s.invoiceNo !== newInvoiceNo) {
      saleUpdateMap.set(s.id, {
        id: s.id,
        oldInvoiceNo: s.invoiceNo,
        newInvoiceNo,
      });
    }
  });

  const chronoSaleUpdates = Array.from(saleUpdateMap.values());
  const chronoPosAccountUpdates = Array.from(posAccountUpdateMap.values());
  const chronoCreditUpdates = Array.from(creditUpdateMap.values());

  const chronologicalRefPlan: ChronologicalRefPlan = {
    totalChanges:
      chronoExpenseUpdates.length +
      chronoSaleUpdates.length +
      chronoPurchaseUpdates.length +
      chronoPosReceiptUpdates.length +
      chronoInventoryUpdates.length +
      chronoPosAccountUpdates.length +
      chronoCreditUpdates.length,
    expenseUpdates: chronoExpenseUpdates,
    saleUpdates: chronoSaleUpdates,
    purchaseUpdates: chronoPurchaseUpdates,
    posReceiptUpdates: chronoPosReceiptUpdates,
    inventoryUpdates: chronoInventoryUpdates,
    posAccountUpdates: chronoPosAccountUpdates,
    creditUpdates: chronoCreditUpdates,
  };

  // Keep skuRenumberPlan only for duplicate SKU fallback when not already covered above
  const skuCount = new Map<string, number>();
  for (const i of data.inventory) {
    const k = (i.sku || '').trim().toUpperCase();
    if (!k) continue;
    skuCount.set(k, (skuCount.get(k) || 0) + 1);
  }
  const hasDuplicateSkus = Array.from(skuCount.values()).some((cnt) => cnt > 1);
  let skuRenumberPlan: AutomationPlan['skuRenumberPlan'] = null;
  if (hasDuplicateSkus && data.inventory.length > 0 && chronoInventoryUpdates.length === 0) {
    const purchaseSkuUpdates: { id: string; purchaseNo: string; newSku: string }[] = [];
    for (const p of data.purchases) {
      if (!p.itemId) continue;
      const mapped = invRenum.skuById.get(p.itemId);
      if (mapped && mapped !== p.sku) {
        purchaseSkuUpdates.push({ id: p.id, purchaseNo: p.purchaseNo, newSku: mapped });
      }
    }
    if (invRenum.changed.length > 0) {
      skuRenumberPlan = {
        ordered: invRenum.ordered,
        changed: invRenum.changed,
        purchaseSkuUpdates,
      };
    }
  }

  // 8. Automatic month-end cashier salary (30% of monthly Gross Profit)
  const cashierSalaryUpdates: CashierSalaryUpdate[] = [];
  const cashierName = resolveCashierPayeeName(data);
  const existingSalaryByMonth = new Map<string, ExpenseRecord>();
  for (const exp of data.expenses || []) {
    const id = (exp.id || '').trim();
    const ref = (exp.refNo || '').trim().toUpperCase();
    let monthKey = '';
    if (id.startsWith(CASHIER_SALARY_ID_PREFIX)) {
      monthKey = id.slice(CASHIER_SALARY_ID_PREFIX.length);
    } else if (ref.startsWith(CASHIER_SALARY_REF_PREFIX)) {
      monthKey = ref.slice(CASHIER_SALARY_REF_PREFIX.length);
    }
    if (/^\d{4}-\d{2}$/.test(monthKey) && !existingSalaryByMonth.has(monthKey)) {
      existingSalaryByMonth.set(monthKey, exp);
    }
  }

  const monthlyPL = buildMonthlyPLSeries(data.sales, data.expenses, data.inventory, data.purchases, {
    posReceipts: data.posReceipts,
    posAccounts: data.posAccounts,
    customerCredits: data.customerCredits,
  });
  const seenMonths = new Set<string>();
  for (const pt of monthlyPL) {
    if (!/^\d{4}-\d{2}$/.test(pt.sortKey)) continue;
    seenMonths.add(pt.sortKey);
    const monthEndDate = getMonthEndISO(pt.sortKey);
    const monthLabel = formatMonthLongLabel(pt.sortKey);
    const grossProfit = round2(pt.grossProfit);
    const salaryAmount = grossProfit > 0 ? round2(grossProfit * CASHIER_SALARY_RATE) : 0;
    const expectedStatus: ExpenseStatus = monthEndDate <= today ? 'Paid' : 'Scheduled';
    const refNo = `${CASHIER_SALARY_REF_PREFIX}${pt.sortKey}`;
    const existing = existingSalaryByMonth.get(pt.sortKey);
    const description =
      clipStr(`Cashier Salary (30% of Gross Profit - ${monthLabel})`, LIMITS.description) ||
      `Cashier Salary (${pt.sortKey})`;
    const gpFormatted = grossProfit.toLocaleString('en-US', { maximumFractionDigits: 2 });
    const notes = clipStr(
      `Auto-calculated: 30% of ${monthLabel} Gross Profit (${gpFormatted}) [auto:cashier-salary:${pt.sortKey}]`,
      LIMITS.notes
    );

    if (!existing) {
      if (salaryAmount > 0) {
        cashierSalaryUpdates.push({
          id: `${CASHIER_SALARY_ID_PREFIX}${pt.sortKey}`,
          monthKey: pt.sortKey,
          monthLabel,
          action: 'create',
          refNo,
          date: monthEndDate,
          vendor: cashierName,
          category: 'Wages & Labor',
          description,
          grossProfit,
          amount: salaryAmount,
          paymentMethod: 'Cash',
          status: expectedStatus,
          notes,
        });
      }
    } else {
      const existingAmount = Number(existing.amount) || 0;
      const needsUpdate =
        Math.abs(existingAmount - salaryAmount) > 0.01 ||
        existing.date !== monthEndDate ||
        existing.status !== expectedStatus ||
        existing.category !== 'Wages & Labor' ||
        existing.vendor !== cashierName ||
        existing.refNo !== refNo;
      if (needsUpdate) {
        cashierSalaryUpdates.push({
          id: existing.id,
          monthKey: pt.sortKey,
          monthLabel,
          action: 'update',
          refNo,
          date: monthEndDate,
          vendor: cashierName,
          category: 'Wages & Labor',
          description,
          grossProfit,
          amount: salaryAmount,
          paymentMethod: existing.paymentMethod || 'Cash',
          status: expectedStatus,
          notes,
        });
      }
    }
  }

  // Handle any orphaned auto-salary expense whose month no longer appears in P&L
  for (const [monthKey, existing] of existingSalaryByMonth.entries()) {
    if (seenMonths.has(monthKey)) continue;
    if (Math.abs(Number(existing.amount) || 0) <= 0.01) continue;
    const monthEndDate = getMonthEndISO(monthKey);
    const monthLabel = formatMonthLongLabel(monthKey);
    const expectedStatus: ExpenseStatus = monthEndDate <= today ? 'Paid' : 'Scheduled';
    cashierSalaryUpdates.push({
      id: existing.id,
      monthKey,
      monthLabel,
      action: 'update',
      refNo: `${CASHIER_SALARY_REF_PREFIX}${monthKey}`,
      date: monthEndDate,
      vendor: cashierName,
      category: 'Wages & Labor',
      description:
        clipStr(`Cashier Salary (30% of Gross Profit - ${monthLabel})`, LIMITS.description) ||
        `Cashier Salary (${monthKey})`,
      grossProfit: 0,
      amount: 0,
      paymentMethod: existing.paymentMethod || 'Cash',
      status: expectedStatus,
      notes: clipStr(
        `Auto-calculated: 30% of ${monthLabel} Gross Profit (0) [auto:cashier-salary:${monthKey}]`,
        LIMITS.notes
      ),
    });
  }

  const tasks: AutomationTask[] = [];
  if (cashierSalaryUpdates.length > 0) {
    tasks.push({
      kind: 'cashier_salary',
      label: 'Post Cashier Salary (30% of Gross Profit)',
      description:
        'Create or adjust month-end Wages & Labor entries at 30% of each month’s Gross Profit (Paid on month-end, Scheduled while month is open).',
      sheet: 'expenses',
      count: cashierSalaryUpdates.length,
      samples: cashierSalaryUpdates.slice(0, 4).map((u) => `${u.refNo} (${u.status})`),
    });
  }
  if (missingSuppliers.length > 0) {
    tasks.push({
      kind: 'suppliers',
      label: 'Sync Missing Suppliers',
      description: 'Register supplier names found on Stock Purchases or Inventory into Suppliers.',
      sheet: 'suppliers',
      count: missingSuppliers.length,
      samples: missingSuppliers.slice(0, 4).map((s) => s.name),
    });
  }
  if (missingCustomers.length > 0) {
    tasks.push({
      kind: 'customers',
      label: 'Sync Missing Customers',
      description: 'Add buyers appearing on Sales or Credit entries into the Customers directory.',
      sheet: 'customers',
      count: missingCustomers.length,
      samples: missingCustomers.slice(0, 4).map((c) => c.name),
    });
  }
  if (inventoryUpdates.length > 0) {
    tasks.push({
      kind: 'inventory_status',
      label: 'Recalculate Stock Valuation & Status',
      description: 'Update stock value (Qty × Unit Cost) and In Stock / Low Stock / Out of Stock flags.',
      sheet: 'inventory',
      count: inventoryUpdates.length,
      samples: inventoryUpdates.slice(0, 4).map((i) => `${i.sku} → ${i.status}`),
    });
  }
  if (overdueSaleUpdates.length > 0) {
    tasks.push({
      kind: 'overdue_sales',
      label: 'Flag Overdue Invoices',
      description: 'Mark Pending sales invoices older than 30 days as Overdue for follow-up.',
      sheet: 'sales',
      count: overdueSaleUpdates.length,
      samples: overdueSaleUpdates.slice(0, 4).map((s) => s.invoiceNo),
    });
  }
  if (overdueCreditUpdates.length > 0) {
    tasks.push({
      kind: 'overdue_credits',
      label: 'Flag Overdue Credit Balances',
      description: 'Mark Open or Partial debtor balances past their due date as Overdue.',
      sheet: 'credit',
      count: overdueCreditUpdates.length,
      samples: overdueCreditUpdates.slice(0, 4).map((c) => c.creditRef),
    });
  }
  if (invoiceMathUpdates.length > 0) {
    tasks.push({
      kind: 'invoice_math',
      label: 'Repair Invoice Arithmetic',
      description: 'Recompute Subtotal, Tax Amount, and Total so every invoice balances exactly.',
      sheet: 'sales',
      count: invoiceMathUpdates.length,
      samples: invoiceMathUpdates.slice(0, 4).map((s) => s.invoiceNo),
    });
  }
  if (chronologicalRefPlan.totalChanges > 0) {
    const parts: string[] = [];
    if (chronologicalRefPlan.expenseUpdates.length > 0)
      parts.push(`${chronologicalRefPlan.expenseUpdates.length} Expense`);
    if (chronologicalRefPlan.saleUpdates.length > 0)
      parts.push(`${chronologicalRefPlan.saleUpdates.length} Sale`);
    if (chronologicalRefPlan.purchaseUpdates.length > 0)
      parts.push(`${chronologicalRefPlan.purchaseUpdates.length} PO`);
    if (chronologicalRefPlan.posReceiptUpdates.length > 0)
      parts.push(`${chronologicalRefPlan.posReceiptUpdates.length} POS`);
    if (chronologicalRefPlan.inventoryUpdates.length > 0)
      parts.push(`${chronologicalRefPlan.inventoryUpdates.length} SKU`);
    tasks.push({
      kind: 'chronological_refs',
      label: 'Re-arrange Reference Numbers by Date & Time',
      description:
        'Order EXP-, RCP-, PO-, POS-, and GRN- reference numbers chronologically and keep cross-sheet links synced.',
      sheet: 'sales',
      count: chronologicalRefPlan.totalChanges,
      samples: parts.slice(0, 5),
    });
  }
  if (skuRenumberPlan) {
    tasks.push({
      kind: 'duplicate_skus',
      label: 'Resolve Duplicate Inventory SKUs',
      description: 'Assign sequential unique SKUs (GRN-101+) and keep linked Stock Purchases synced.',
      sheet: 'inventory',
      count: skuRenumberPlan.changed.length,
      samples: skuRenumberPlan.changed.slice(0, 4).map((c) => `${c.oldSku} → ${c.newSku}`),
    });
  }

  const totalActions = tasks.reduce((sum, t) => sum + t.count, 0);

  return {
    totalActions,
    tasks,
    missingSuppliers,
    missingCustomers,
    inventoryUpdates,
    overdueSaleUpdates,
    overdueCreditUpdates,
    invoiceMathUpdates,
    skuRenumberPlan,
    cashierSalaryUpdates,
    chronologicalRefPlan,
  };
}

/** Generate next sequential code helper re-exported for clarity */
export function buildNextCustomerCode(existingCodes: string[]): string {
  return nextUniqueCode(existingCodes, 'CUS-', 1, 3);
}

/** Chronological merged live activity feed across core ledger sheets */
export function buildLiveActivityFeed(data: WorkbookData, maxItems = 10): LiveActivityItem[] {
  const items: LiveActivityItem[] = [];

  for (const s of data.sales as SaleRecord[]) {
    items.push({
      id: `sale-${s.id}`,
      sheet: 'sales',
      type: 'Sale',
      ref: s.invoiceNo,
      title: s.customerName || 'Walk-in Customer',
      subtitle: s.itemDescription,
      amount: Number(s.total) || 0,
      direction: 'in',
      date: s.date || '',
      status: s.status,
    });
  }

  for (const p of data.purchases as PurchaseRecord[]) {
    items.push({
      id: `pur-${p.id}`,
      sheet: 'purchases',
      type: 'Purchase',
      ref: p.purchaseNo,
      title: p.supplier || 'Supplier',
      subtitle: `${p.quantity} ${p.unit} ${p.itemName}`,
      amount: Number(p.totalCost) || 0,
      direction: 'out',
      date: p.date || '',
      status: p.status,
    });
  }

  for (const e of data.expenses) {
    items.push({
      id: `exp-${e.id}`,
      sheet: 'expenses',
      type: 'Expense',
      ref: e.refNo,
      title: e.vendor || e.category,
      subtitle: e.description || e.category,
      amount: Number(e.amount) || 0,
      direction: 'out',
      date: e.date || '',
      status: e.status,
    });
  }

  for (const r of data.posReceipts || []) {
    items.push({
      id: `pos-${r.id}`,
      sheet: 'efris',
      type: 'POS',
      ref: r.receiptNo,
      title: r.customerName || 'Counter Sale',
      subtitle: `${r.paymentMethod} · ${r.efrisStatus}`,
      amount: Number(r.total) || 0,
      direction: 'in',
      date: r.date || '',
      status: r.status,
    });
  }

  return items
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, maxItems);
}
