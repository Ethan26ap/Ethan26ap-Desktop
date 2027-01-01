import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db, isBrowserOnline } from '../firebase';
import {
  buildCostLookup,
  buildItemStockSalesSummary,
  calculateSaleCOGS,
  computePurchasedQtyMap,
} from './formatters';
import type {
  InventoryItem,
  WorkbookData,
  YearCloseRecord,
  YearCloseStockItem,
} from '../types/workbook';

export const EAST_AFRICA_TZ = 'Africa/Kampala';
export const YEAR_CLOSE_MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export interface YearMonthRow {
  monthIndex: number; // 0..11
  monthKey: string; // YYYY-MM
  label: string; // e.g., Jan 2026
  shortLabel: string; // Jan
  isFuture: boolean;
  invoiceCount: number;
  revenue: number;
  paidRevenue: number;
  collectionRatePct: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
  expenses: number;
  netProfit: number;
  netMarginPct: number;
  receivedPurchases: number;
  expenseByCategory: Record<string, number>;
}

export interface ExpenseCategoryMatrixRow {
  category: string;
  monthly: number[]; // length 12 (Jan..Dec)
  total: number;
  count: number;
  percentage: number;
}

export interface SupplierBalanceItem {
  id: string;
  purchaseNo: string;
  date: string;
  supplier: string;
  itemName: string;
  amount: number;
}

export interface CustomerDebtItem {
  id: string;
  refNo: string;
  date: string;
  customerName: string;
  source: 'Credit Ledger' | 'Unpaid Invoice';
  balance: number;
  status: string;
}

export interface FinancialYearReport {
  year: string; // e.g., '2026'
  yearNumber: number;
  periodStart: string; // YYYY-01-01
  periodEnd: string; // today EAT for current year, YYYY-12-31 for past years
  isCurrentYear: boolean;
  isPastYear: boolean;
  isYtd: boolean;
  timezone: typeof EAST_AFRICA_TZ;
  // Year-only P&L (resets to 0 on 1 January)
  invoiceCount: number;
  revenue: number;
  paidRevenue: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
  expenses: number;
  netProfit: number;
  netMarginPct: number;
  receivedPurchases: number;
  // Carried-forward balance sheet items (excluded from new revenue/purchases/profit)
  openingStockValue: number;
  closingStockValue: number;
  openingStockUnits: number;
  closingStockUnits: number;
  openingStockItems: YearCloseStockItem[];
  closingStockItems: YearCloseStockItem[];
  openingCashAtHand: number;
  closingCashAtHand: number;
  // Prior-year debt collections add cash, never new revenue
  creditRepaymentsInYear: number;
  priorYearDebtCollected: number;
  capitalInYear: number;
  // Visible unpaid balances carried across years
  unpaidCustomerDebts: number;
  unpaidCustomerDebtItems: CustomerDebtItem[];
  supplierBalances: number;
  supplierBalanceItems: SupplierBalanceItem[];
  // Monthly & category breakdowns
  months: YearMonthRow[];
  expenseCategoryMatrix: ExpenseCategoryMatrixRow[];
  monthlyExpenseTotals: number[]; // length 12
  contentHash: string;
}

function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function getIsoDay(raw: string | undefined | null): string | null {
  const clean = (raw || '').trim();
  return /^\d{4}-\d{2}-\d{2}/.test(clean) ? clean.slice(0, 10) : null;
}

function toTimestampMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof value === 'object') {
    const maybe = value as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof maybe.toMillis === 'function') {
      const ms = maybe.toMillis();
      return Number.isFinite(ms) ? ms : 0;
    }
    if (typeof maybe.seconds === 'number') {
      return maybe.seconds * 1000 + Math.floor((maybe.nanoseconds || 0) / 1e6);
    }
  }
  return 0;
}

/**
 * Formats a Date or epoch ms as YYYY-MM-DD in East Africa Time (UTC+3 / Africa/Kampala).
 */
export function eastAfricaISODate(date: Date | number = new Date()): string {
  const d = typeof date === 'number' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: EAST_AFRICA_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  }
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: EAST_AFRICA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

/**
 * Returns the 4-digit calendar year in East Africa Time (UTC+3).
 */
export function eastAfricaYear(date: Date | number = new Date()): string {
  return eastAfricaISODate(date).slice(0, 4);
}

/**
 * Returns an ISO-like timestamp string in East Africa Time (+03:00).
 */
export function eastAfricaNowISO(date: Date | number = new Date()): string {
  const d = typeof date === 'number' ? new Date(date) : date;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: EAST_AFRICA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const map = new Map(parts.map((p) => [p.type, p.value]));
  const hr = map.get('hour') === '24' ? '00' : map.get('hour') || '00';
  return `${map.get('year')}-${map.get('month')}-${map.get('day')}T${hr}:${map.get('minute')}:${map.get('second')}+03:00`;
}

function getInventoryCreatedDayEat(item: InventoryItem): string | null {
  const createdTs = toTimestampMs(item.createdAt);
  if (createdTs > 0) return eastAfricaISODate(createdTs);
  const idMatch = (item.id || '').match(/^inv-(\d{10,})/);
  if (idMatch) {
    const parsed = Number(idMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0) return eastAfricaISODate(parsed);
  }
  return null;
}

function getInventoryActivityDayEat(item: InventoryItem): string | null {
  const ts = Math.max(toTimestampMs(item.updatedAt), toTimestampMs(item.createdAt));
  if (ts > 0) return eastAfricaISODate(ts);
  return getInventoryCreatedDayEat(item);
}

function getItemCostValue(item: InventoryItem): number {
  const stored = Number(item.stockValue);
  if (Number.isFinite(stored) && stored > 0) return stored;
  return Math.max(0, (Number(item.quantity) || 0) * (Number(item.unitCost) || 0));
}

function hashString(input: string): string {
  // Deterministic 32-bit FNV-1a hash (pure JS, safe in browser & Node)
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Reconstructs item-level closing stock at cost as of `targetDate` (inclusive).
 * Preserves per-item quantities and unit costs for carry-forward to 1 January.
 */
export function computeStockSnapshotAsOf(
  fullData: WorkbookData,
  targetDate: string
): {
  items: YearCloseStockItem[];
  totalValue: number;
  totalUnits: number;
} {
  const date = getIsoDay(targetDate) || targetDate;

  const salesUpToDate = fullData.sales.filter((s) => {
    const d = getIsoDay(s.date);
    return d !== null && d <= date;
  });

  const soldKeysUpToDate = new Set<string>();
  for (const s of salesUpToDate) {
    const k = (s.itemDescription || '').trim().toLowerCase();
    if (k) soldKeysUpToDate.add(k);
  }

  const receivedUpToItemIds = new Set<string>();
  const receivedUpToSkus = new Set<string>();
  const receivedUpToNames = new Set<string>();
  const futureQtyByItemId = new Map<string, number>();
  const futureQtyBySku = new Map<string, number>();
  const futureQtyByName = new Map<string, number>();

  for (const p of fullData.purchases) {
    if (p.status !== 'Received') continue;
    const pDay = getIsoDay(p.date);
    if (!pDay) continue;
    const qty = Number(p.quantity) || 0;
    const skuKey = (p.sku || '').trim().toLowerCase();
    const nameKey = (p.itemName || '').trim().toLowerCase();
    if (pDay <= date) {
      if (p.itemId) receivedUpToItemIds.add(p.itemId);
      if (skuKey) receivedUpToSkus.add(skuKey);
      if (nameKey) receivedUpToNames.add(nameKey);
    } else if (qty > 0) {
      if (p.itemId) {
        futureQtyByItemId.set(p.itemId, (futureQtyByItemId.get(p.itemId) || 0) + qty);
      } else if (skuKey) {
        futureQtyBySku.set(skuKey, (futureQtyBySku.get(skuKey) || 0) + qty);
      } else if (nameKey) {
        futureQtyByName.set(nameKey, (futureQtyByName.get(nameKey) || 0) + qty);
      }
    }
  }

  const inventoryAsOfDate: InventoryItem[] = [];
  for (const item of fullData.inventory) {
    const skuKey = (item.sku || '').trim().toLowerCase();
    const nameKey = (item.name || '').trim().toLowerCase();
    const createdDay = getInventoryCreatedDayEat(item);
    const hadActivityByDate =
      (item.id && receivedUpToItemIds.has(item.id)) ||
      (skuKey && receivedUpToSkus.has(skuKey)) ||
      (nameKey && receivedUpToNames.has(nameKey)) ||
      (nameKey && soldKeysUpToDate.has(nameKey));

    // Items added strictly after targetDate with no activity on/before targetDate are excluded
    if (createdDay && createdDay > date && !hadActivityByDate) {
      continue;
    }

    const futureQty =
      (item.id ? futureQtyByItemId.get(item.id) || 0 : 0) +
      (skuKey ? futureQtyBySku.get(skuKey) || 0 : 0) +
      (nameKey ? futureQtyByName.get(nameKey) || 0 : 0);

    if (futureQty > 0) {
      const currentQty = Number(item.quantity) || 0;
      const adjustedQty = Math.max(0, round2(currentQty - futureQty));
      inventoryAsOfDate.push({
        ...item,
        quantity: adjustedQty,
        stockValue: round2(adjustedQty * (Number(item.unitCost) || 0)),
      });
    } else {
      inventoryAsOfDate.push(item);
    }
  }

  const tracked = buildItemStockSalesSummary(inventoryAsOfDate, salesUpToDate).filter(
    (r) => r.inInventory
  );
  const byKey = new Map<string, number>();
  for (const row of tracked) {
    byKey.set(row.key, row.qtyLeft ?? 0);
  }

  const items: YearCloseStockItem[] = [];
  let totalValueRaw = 0;
  let totalUnitsRaw = 0;

  inventoryAsOfDate.forEach((item, idx) => {
    const key = `inv-${item.id || item.sku || idx}`;
    const qtyLeftRaw = byKey.has(key) ? byKey.get(key)! : Number(item.quantity) || 0;
    const quantity = Math.max(0, round2(qtyLeftRaw));
    const unitCost = round2(Math.max(0, Number(item.unitCost) || 0));
    const costValue = round2(quantity * unitCost);
    totalValueRaw += costValue;
    totalUnitsRaw += quantity;
    items.push({
      itemId: item.id || item.sku || `item-${idx}`,
      sku: item.sku || '—',
      name: item.name || 'Unnamed Item',
      category: item.category || 'General',
      unit: item.unit || 'units',
      quantity,
      unitCost,
      costValue,
    });
  });

  items.sort((a, b) => a.sku.localeCompare(b.sku) || a.name.localeCompare(b.name));

  return {
    items,
    totalValue: round2(totalValueRaw),
    totalUnits: round2(totalUnitsRaw),
  };
}

/**
 * Pure cash-at-hand calculation as of `targetDate` (inclusive), matching
 * `computeDailyCashAtHand` identically without circular imports.
 */
export function computeCashAtHandAsOf(
  fullData: WorkbookData,
  targetDate: string,
  openingCashBalance?: number,
  openingCashDate?: string | null
): number {
  const date = getIsoDay(targetDate);
  if (!date) return 0;

  const resolvedOpening =
    openingCashBalance !== undefined
      ? openingCashBalance
      : (fullData.profile?.openingCashBalance ?? 0);
  const cleanOpening = round2(Number.isFinite(Number(resolvedOpening)) ? Number(resolvedOpening) : 0);
  const startCutoff = getIsoDay(
    openingCashDate !== undefined ? openingCashDate : (fullData.profile?.openingCashDate ?? null)
  );

  if (startCutoff && date < startCutoff) {
    return 0;
  }

  let cashIn = 0;
  for (const s of fullData.sales) {
    if (s.status !== 'Paid') continue;
    const d = getIsoDay(s.date);
    if (!d || d > date || (startCutoff && d < startCutoff)) continue;
    cashIn += Number(s.total) || 0;
  }

  for (const a of fullData.posAccounts || []) {
    if (a.direction !== 'In' || a.status === 'Pending') continue;
    if (a.entryType !== 'Credit Repayment' && a.entryType !== 'Capital In') continue;
    const d = getIsoDay(a.date);
    if (!d || d > date || (startCutoff && d < startCutoff)) continue;
    cashIn += Number(a.amount) || 0;
  }

  let paidExpenses = 0;
  for (const e of fullData.expenses) {
    if (e.status !== 'Paid') continue;
    const d = getIsoDay(e.date);
    if (!d || d > date || (startCutoff && d < startCutoff)) continue;
    paidExpenses += Number(e.amount) || 0;
  }

  const allReceivedPurchases = fullData.purchases.filter((p) => p.status === 'Received');
  const receivedQtyByItemId = computePurchasedQtyMap(fullData.inventory, allReceivedPurchases);

  let purchaseOutflow = 0;
  for (const p of allReceivedPurchases) {
    const d = getIsoDay(p.date);
    if (!d || d > date || (startCutoff && d < startCutoff)) continue;
    purchaseOutflow += Number(p.totalCost) || 0;
  }

  let unlinkedInvOutflow = 0;
  for (const item of fullData.inventory) {
    const itemDate = getInventoryCreatedDayEat(item) ?? getInventoryActivityDayEat(item);
    if (!itemDate || itemDate > date || (startCutoff && itemDate < startCutoff)) continue;
    const currentQty = Number(item.quantity) || 0;
    const allReceivedPoQty = receivedQtyByItemId.get(item.id)?.receivedQty ?? 0;

    let unlinkedCost = 0;
    if (allReceivedPoQty <= 0) {
      unlinkedCost = getItemCostValue(item);
    } else if (currentQty > allReceivedPoQty) {
      const unlinkedQty = round2(currentQty - allReceivedPoQty);
      const unitCost =
        (Number(item.unitCost) || 0) > 0
          ? Number(item.unitCost)
          : currentQty > 0
            ? getItemCostValue(item) / currentQty
            : 0;
      unlinkedCost = unlinkedQty * unitCost;
    }
    if (unlinkedCost > 0) unlinkedInvOutflow += unlinkedCost;
  }

  return round2(cleanOpening + cashIn - paidExpenses - purchaseOutflow - unlinkedInvOutflow);
}

/**
 * Returns all financial years present in the workbook plus current EAT year (sorted newest first).
 */
export function getFinancialYears(
  fullData: WorkbookData,
  referenceDate: Date | number = new Date()
): string[] {
  const set = new Set<string>();
  const addYear = (raw: string | undefined | null) => {
    const d = getIsoDay(raw);
    if (d) set.add(d.slice(0, 4));
  };

  for (const s of fullData.sales) addYear(s.date);
  for (const p of fullData.purchases) addYear(p.date);
  for (const e of fullData.expenses) addYear(e.date);
  for (const r of fullData.posReceipts || []) addYear(r.date);
  for (const a of fullData.posAccounts || []) addYear(a.date);
  for (const c of fullData.customerCredits || []) addYear(c.date);
  for (const yc of fullData.yearCloses || []) {
    if (Number.isFinite(yc.year)) set.add(String(yc.year));
  }
  for (const item of fullData.inventory) {
    addYear(getInventoryCreatedDayEat(item) ?? getInventoryActivityDayEat(item));
  }

  set.add(eastAfricaYear(referenceDate));
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

function getLinkedCreditReceiptNos(fullData: WorkbookData, asOfDate: string): Set<string> {
  const linked = new Set<string>();
  for (const s of fullData.sales) {
    const d = getIsoDay(s.date);
    if (!d || d > asOfDate) continue;
    if (s.status === 'Pending' || s.status === 'Overdue') {
      const m = (s.notes || '').match(/POS Receipt\s+([A-Za-z0-9-]+)/i);
      if (m?.[1]) linked.add(m[1].toUpperCase());
    }
  }
  return linked;
}

/**
 * Computes the complete Financial Year report for a single calendar year (1 Jan – 31 Dec, EAT).
 * - P&L counts strictly that year's transactions (resets to 0 on 1 January).
 * - Gross Profit = Revenue - COGS. Net Profit = Gross Profit - Expenses.
 * - Opening Stock & Cash carry directly from prior year's 31 December closing balances
 *   and are never counted as new revenue, purchases, or profit.
 * - Collecting an old customer debt adds Cash, NOT new revenue.
 * - Unpaid customer debts and supplier balances remain visible across years.
 */
export function computeFinancialYearReport(
  fullData: WorkbookData,
  yearInput: string | number,
  options?: {
    referenceDate?: Date | number;
    openingCashBalance?: number;
    openingCashDate?: string | null;
  }
): FinancialYearReport {
  const todayEat = eastAfricaISODate(options?.referenceDate ?? new Date());
  const currentEatYearNum = Number(todayEat.slice(0, 4));
  const yearNumber = Number(yearInput) || currentEatYearNum;
  const year = String(yearNumber);
  const prevYearDec31 = `${yearNumber - 1}-12-31`;
  const periodStart = `${year}-01-01`;
  const isCurrentYear = yearNumber === currentEatYearNum;
  const isPastYear = yearNumber < currentEatYearNum;
  const isYtd = isCurrentYear;
  const periodEnd = isCurrentYear ? todayEat : `${year}-12-31`;

  // Filter strictly to transactions dated within [periodStart, periodEnd]
  const inYear = (raw: string | undefined | null) => {
    const d = getIsoDay(raw);
    return Boolean(d && d >= periodStart && d <= periodEnd);
  };

  const yearSales = fullData.sales.filter((s) => inYear(s.date));
  const yearExpenses = fullData.expenses.filter((e) => inYear(e.date));
  const yearPurchases = fullData.purchases.filter((p) => inYear(p.date));
  const yearAccounts = (fullData.posAccounts || []).filter((a) => inYear(a.date));

  const costLookup = buildCostLookup(fullData.inventory, fullData.purchases);

  // Initialize all 12 months (Jan..Dec) for clean year-over-year structure
  const months: YearMonthRow[] = YEAR_CLOSE_MONTH_LABELS.map((shortLabel, idx) => {
    const mm = String(idx + 1).padStart(2, '0');
    const monthKey = `${year}-${mm}`;
    const isFuture = isCurrentYear && `${monthKey}-01` > todayEat;
    return {
      monthIndex: idx,
      monthKey,
      label: `${shortLabel} ${year}`,
      shortLabel,
      isFuture,
      invoiceCount: 0,
      revenue: 0,
      paidRevenue: 0,
      collectionRatePct: 0,
      cogs: 0,
      grossProfit: 0,
      grossMarginPct: 0,
      expenses: 0,
      netProfit: 0,
      netMarginPct: 0,
      receivedPurchases: 0,
      expenseByCategory: {},
    };
  });

  // Sales -> Monthly Revenue, Paid Revenue, COGS
  let revenueRaw = 0;
  let paidRevenueRaw = 0;
  let cogsRaw = 0;
  for (const s of yearSales) {
    const d = getIsoDay(s.date);
    if (!d) continue;
    const mIdx = Number(d.slice(5, 7)) - 1;
    if (mIdx < 0 || mIdx > 11) continue;
    const rev = Number(s.total) || 0;
    const cogs = calculateSaleCOGS(s, fullData.inventory, fullData.purchases, costLookup);
    months[mIdx].invoiceCount += 1;
    months[mIdx].revenue += rev;
    months[mIdx].cogs += cogs;
    if (s.status === 'Paid') months[mIdx].paidRevenue += rev;
    revenueRaw += rev;
    if (s.status === 'Paid') paidRevenueRaw += rev;
    cogsRaw += cogs;
  }

  // Expenses -> Monthly Expenses & Category Matrix
  const categoryMap = new Map<string, { monthly: number[]; count: number }>();
  const monthlyExpenseTotalsRaw = Array(12).fill(0) as number[];
  let expensesRaw = 0;

  for (const e of yearExpenses) {
    const d = getIsoDay(e.date);
    if (!d) continue;
    const mIdx = Number(d.slice(5, 7)) - 1;
    if (mIdx < 0 || mIdx > 11) continue;
    const amt = Number(e.amount) || 0;
    const cat = (e.category || '').trim() || 'General Expense';

    months[mIdx].expenses += amt;
    months[mIdx].expenseByCategory[cat] = round2((months[mIdx].expenseByCategory[cat] || 0) + amt);
    monthlyExpenseTotalsRaw[mIdx] += amt;
    expensesRaw += amt;

    if (!categoryMap.has(cat)) {
      categoryMap.set(cat, { monthly: Array(12).fill(0), count: 0 });
    }
    const row = categoryMap.get(cat)!;
    row.monthly[mIdx] += amt;
    row.count += 1;
  }

  // Received purchases in year (strictly current year, never carried-forward stock)
  let receivedPurchasesRaw = 0;
  for (const p of yearPurchases) {
    if (p.status !== 'Received') continue;
    const d = getIsoDay(p.date);
    if (!d) continue;
    const mIdx = Number(d.slice(5, 7)) - 1;
    if (mIdx < 0 || mIdx > 11) continue;
    const cost = Number(p.totalCost) || 0;
    months[mIdx].receivedPurchases += cost;
    receivedPurchasesRaw += cost;
  }

  // Finalize month-level P&L identities: GP = Rev - COGS, NP = GP - Expenses
  for (const m of months) {
    m.revenue = round2(m.revenue);
    m.paidRevenue = round2(m.paidRevenue);
    m.cogs = round2(m.cogs);
    m.expenses = round2(m.expenses);
    m.receivedPurchases = round2(m.receivedPurchases);
    m.grossProfit = round2(m.revenue - m.cogs);
    m.netProfit = round2(m.grossProfit - m.expenses);
    m.collectionRatePct = m.revenue > 0 ? (m.paidRevenue / m.revenue) * 100 : 0;
    m.grossMarginPct = m.revenue > 0 ? (m.grossProfit / m.revenue) * 100 : 0;
    m.netMarginPct = m.revenue > 0 ? (m.netProfit / m.revenue) * 100 : 0;
  }

  const revenue = round2(revenueRaw);
  const paidRevenue = round2(paidRevenueRaw);
  const cogs = round2(cogsRaw);
  const expenses = round2(expensesRaw);
  const grossProfit = round2(revenue - cogs);
  const netProfit = round2(grossProfit - expenses);
  const grossMarginPct = revenue > 0 ? (grossProfit / revenue) * 100 : 0;
  const netMarginPct = revenue > 0 ? (netProfit / revenue) * 100 : 0;
  const receivedPurchases = round2(receivedPurchasesRaw);

  const expenseCategoryMatrix: ExpenseCategoryMatrixRow[] = Array.from(categoryMap.entries())
    .map(([category, info]) => {
      const monthly = info.monthly.map((v) => round2(v));
      const total = round2(monthly.reduce((s, v) => s + v, 0));
      return {
        category,
        monthly,
        total,
        count: info.count,
        percentage: expenses > 0 ? (total / expenses) * 100 : 0,
      };
    })
    .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));
  const monthlyExpenseTotals = monthlyExpenseTotalsRaw.map((v) => round2(v));

  // Carried-forward Stock & Cash: 31 Dec prior year -> 1 Jan current year
  const openingStock = computeStockSnapshotAsOf(fullData, prevYearDec31);
  const closingStock = computeStockSnapshotAsOf(fullData, periodEnd);
  const openingCashAtHand = computeCashAtHandAsOf(
    fullData,
    prevYearDec31,
    options?.openingCashBalance,
    options?.openingCashDate
  );
  const closingCashAtHand = computeCashAtHandAsOf(
    fullData,
    periodEnd,
    options?.openingCashBalance,
    options?.openingCashDate
  );

  // Track credit repayments & capital injections in this year
  // (Repayments of prior-year debts add Cash ONLY, never new revenue)
  const priorYearCreditRefs = new Set<string>();
  const priorYearCreditCustomers = new Set<string>();
  for (const c of fullData.customerCredits || []) {
    const cd = getIsoDay(c.date);
    if (cd && cd < periodStart) {
      if (c.creditRef) priorYearCreditRefs.add(c.creditRef.trim().toUpperCase());
      if (c.receiptNo) priorYearCreditRefs.add(c.receiptNo.trim().toUpperCase());
      if (c.customerName) priorYearCreditCustomers.add(c.customerName.trim().toLowerCase());
    }
  }
  for (const s of fullData.sales) {
    const sd = getIsoDay(s.date);
    if (sd && sd < periodStart && (s.status === 'Pending' || s.status === 'Overdue')) {
      if (s.invoiceNo) priorYearCreditRefs.add(s.invoiceNo.trim().toUpperCase());
      if (s.customerName) priorYearCreditCustomers.add(s.customerName.trim().toLowerCase());
    }
  }

  const currentYearCreditCustomers = new Set<string>();
  for (const c of fullData.customerCredits || []) {
    const cd = getIsoDay(c.date);
    if (cd && cd >= periodStart && cd <= periodEnd && c.customerName) {
      currentYearCreditCustomers.add(c.customerName.trim().toLowerCase());
    }
  }
  for (const s of fullData.sales) {
    const sd = getIsoDay(s.date);
    if (sd && sd >= periodStart && sd <= periodEnd && (s.status === 'Pending' || s.status === 'Overdue') && s.customerName) {
      currentYearCreditCustomers.add(s.customerName.trim().toLowerCase());
    }
  }
  const prevYearToken = String(yearNumber - 1);

  let creditRepaymentsRaw = 0;
  let priorYearDebtCollectedRaw = 0;
  let capitalInRaw = 0;
  for (const a of yearAccounts) {
    if (a.direction !== 'In' || a.status === 'Pending') continue;
    const amt = Number(a.amount) || 0;
    if (a.entryType === 'Capital In') {
      capitalInRaw += amt;
    } else if (a.entryType === 'Credit Repayment') {
      creditRepaymentsRaw += amt;
      const hay = `${a.refNo || ''} ${a.description || ''} ${a.notes || ''}`.toUpperCase();
      const hayLower = hay.toLowerCase();
      const matchesRef = Array.from(priorYearCreditRefs).some((ref) => ref && hay.includes(ref));
      const mentionsPriorYear =
        hay.includes('PRIOR') ||
        hay.includes('OLD DEBT') ||
        hay.includes('BROUGHT FORWARD') ||
        hay.includes(prevYearToken);
      const matchesPriorOnlyCustomer = Array.from(priorYearCreditCustomers).some(
        (cust) => cust && !currentYearCreditCustomers.has(cust) && hayLower.includes(cust)
      );
      if (matchesRef || mentionsPriorYear || matchesPriorOnlyCustomer) {
        priorYearDebtCollectedRaw += amt;
      }
    }
  }

  // Unpaid customer debts & supplier balances remain visible across years (dated <= periodEnd)
  const linkedCreditReceipts = getLinkedCreditReceiptNos(fullData, periodEnd);
  const unpaidCustomerDebtItems: CustomerDebtItem[] = [];
  let unpaidCustomerDebtsRaw = 0;

  for (const c of fullData.customerCredits || []) {
    const cd = getIsoDay(c.date);
    if (cd && cd > periodEnd) continue;
    const bal = Math.max(0, round2(Number(c.balance) || 0));
    if (bal <= 0.01) continue;
    unpaidCustomerDebtsRaw += bal;
    unpaidCustomerDebtItems.push({
      id: c.id,
      refNo: c.creditRef || c.receiptNo || 'CRD',
      date: cd || '—',
      customerName: c.customerName || 'Customer',
      source: 'Credit Ledger',
      balance: bal,
      status: c.status || 'Open',
    });
  }

  for (const s of fullData.sales) {
    const sd = getIsoDay(s.date);
    if (sd && sd > periodEnd) continue;
    if (s.status !== 'Pending' && s.status !== 'Overdue') continue;
    const invUpper = (s.invoiceNo || '').trim().toUpperCase();
    const recMatch = (s.notes || '').match(/POS Receipt\s+([A-Za-z0-9-]+)/i);
    const noteRefUpper = recMatch?.[1]?.toUpperCase() || '';
    const alreadyInCredits = (fullData.customerCredits || []).some((c) => {
      if (c.receiptId && s.id && c.receiptId === s.id) return true;
      const credRec = (c.receiptNo || '').trim().toUpperCase();
      if (credRec && invUpper && credRec === invUpper) return true;
      if (credRec && noteRefUpper && credRec === noteRefUpper && linkedCreditReceipts.has(noteRefUpper)) {
        return true;
      }
      return false;
    });
    if (alreadyInCredits) continue;
    const rawBalance =
      typeof s.balanceDue === 'number' && Number.isFinite(s.balanceDue)
        ? s.balanceDue
        : typeof s.amountPaid === 'number' && Number.isFinite(s.amountPaid)
          ? (Number(s.total) || 0) - s.amountPaid
          : Number(s.total) || 0;
    const bal = Math.max(0, round2(rawBalance));
    if (bal <= 0.01) continue;
    unpaidCustomerDebtsRaw += bal;
    unpaidCustomerDebtItems.push({
      id: s.id,
      refNo: s.invoiceNo || 'INV',
      date: sd || '—',
      customerName: s.customerName || 'Customer',
      source: 'Unpaid Invoice',
      balance: bal,
      status: s.status,
    });
  }
  unpaidCustomerDebtItems.sort((a, b) => a.date.localeCompare(b.date) || b.balance - a.balance);

  const supplierBalanceItems: SupplierBalanceItem[] = [];
  let supplierBalancesRaw = 0;
  for (const p of fullData.purchases) {
    if (p.status !== 'Ordered') continue;
    const pd = getIsoDay(p.date);
    if (pd && pd > periodEnd) continue;
    const amt = Math.max(0, round2(Number(p.totalCost) || 0));
    if (amt <= 0.01) continue;
    supplierBalancesRaw += amt;
    supplierBalanceItems.push({
      id: p.id,
      purchaseNo: p.purchaseNo || 'PO',
      date: pd || '—',
      supplier: p.supplier || 'Supplier',
      itemName: p.itemName || 'Stock Item',
      amount: amt,
    });
  }
  supplierBalanceItems.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);

  const unpaidCustomerDebts = round2(unpaidCustomerDebtsRaw);
  const supplierBalances = round2(supplierBalancesRaw);
  const creditRepaymentsInYear = round2(creditRepaymentsRaw);
  const priorYearDebtCollected = round2(priorYearDebtCollectedRaw);
  const capitalInYear = round2(capitalInRaw);

  const hashPayload = [
    year,
    periodEnd,
    revenue,
    cogs,
    grossProfit,
    expenses,
    netProfit,
    openingStock.totalValue,
    closingStock.totalValue,
    openingCashAtHand,
    closingCashAtHand,
    unpaidCustomerDebts,
    supplierBalances,
    priorYearDebtCollected,
    ...closingStock.items.map((i) => `${i.sku}:${i.quantity}@${i.unitCost}`),
  ].join('|');
  const contentHash = hashString(hashPayload);

  return {
    year,
    yearNumber,
    periodStart,
    periodEnd,
    isCurrentYear,
    isPastYear,
    isYtd,
    timezone: EAST_AFRICA_TZ,
    invoiceCount: yearSales.length,
    revenue,
    paidRevenue,
    cogs,
    grossProfit,
    grossMarginPct,
    expenses,
    netProfit,
    netMarginPct,
    receivedPurchases,
    openingStockValue: openingStock.totalValue,
    closingStockValue: closingStock.totalValue,
    openingStockUnits: openingStock.totalUnits,
    closingStockUnits: closingStock.totalUnits,
    openingStockItems: openingStock.items,
    closingStockItems: closingStock.items,
    openingCashAtHand,
    closingCashAtHand,
    creditRepaymentsInYear,
    priorYearDebtCollected,
    capitalInYear,
    unpaidCustomerDebts,
    unpaidCustomerDebtItems,
    supplierBalances,
    supplierBalanceItems,
    months,
    expenseCategoryMatrix,
    monthlyExpenseTotals,
    contentHash,
  };
}

/**
 * Computes closed-year records for every completed calendar year strictly before
 * the current East Africa Time year, chaining each year's closing figures into the next.
 */
export function computeAllYearCloses(
  fullData: WorkbookData,
  ownerId: string,
  options?: {
    referenceDate?: Date | number;
    openingCashBalance?: number;
    openingCashDate?: string | null;
  }
): YearCloseRecord[] {
  const refDate = options?.referenceDate ?? new Date();
  const currentEatYearNum = Number(eastAfricaYear(refDate));
  const years = getFinancialYears(fullData, refDate)
    .map((y) => Number(y))
    .filter((y) => Number.isFinite(y) && y < currentEatYearNum)
    .sort((a, b) => a - b);

  if (years.length === 0) return [];

  const earliest = years[0];
  const results: YearCloseRecord[] = [];
  const closedAtIso = eastAfricaNowISO(refDate);

  // Chain sequentially from earliest completed year through (currentEatYear - 1)
  for (let y = earliest; y < currentEatYearNum; y += 1) {
    const report = computeFinancialYearReport(fullData, y, {
      referenceDate: refDate,
      openingCashBalance: options?.openingCashBalance,
      openingCashDate: options?.openingCashDate,
    });
    results.push({
      id: String(y),
      ownerId,
      year: y,
      periodStart: report.periodStart,
      periodEnd: report.periodEnd,
      timezone: EAST_AFRICA_TZ,
      status: 'Closed',
      revision: 1,
      revenue: report.revenue,
      cogs: report.cogs,
      grossProfit: report.grossProfit,
      expenses: report.expenses,
      netProfit: report.netProfit,
      openingStockValue: report.openingStockValue,
      closingStockValue: report.closingStockValue,
      openingCashAtHand: report.openingCashAtHand,
      closingCashAtHand: report.closingCashAtHand,
      unpaidCustomerDebts: report.unpaidCustomerDebts,
      supplierBalances: report.supplierBalances,
      priorYearDebtCollected: report.priorYearDebtCollected,
      closingStockItems: report.closingStockItems,
      contentHash: report.contentHash,
      closedAtIso,
    });
  }

  return results.sort((a, b) => b.year - a.year);
}

const YEAR_CLOSE_CACHE_PREFIX = 'ledgersheet:year_closes:';

export function loadCachedYearCloses(ownerId: string): YearCloseRecord[] {
  try {
    const raw = window.localStorage.getItem(`${YEAR_CLOSE_CACHE_PREFIX}${ownerId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as YearCloseRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveCachedYearCloses(ownerId: string, records: YearCloseRecord[]): void {
  try {
    window.localStorage.setItem(`${YEAR_CLOSE_CACHE_PREFIX}${ownerId}`, JSON.stringify(records));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Automatically applies completed financial year closes once per year (deterministic doc ID `YYYY`),
 * safely across multiple devices and offline sessions:
 * - Online: uses Firestore `runTransaction` so concurrent devices never duplicate a year close.
 * - Retroactive edits: if a prior year's `contentHash` changed, updates that year's snapshot
 *   and bumps `revision` (status = 'Reconciled') without deleting/overwriting past transactions.
 * - Offline: caches locally in `localStorage` and syncs automatically once connectivity returns.
 */
export async function ensureAutomaticYearCloses(
  ownerId: string,
  fullData: WorkbookData,
  options?: {
    referenceDate?: Date | number;
    openingCashBalance?: number;
    openingCashDate?: string | null;
    skipRemoteWrites?: boolean;
  }
): Promise<{ records: YearCloseRecord[]; createdCount: number; reconciledCount: number; syncedRemote: boolean }> {
  const computed = computeAllYearCloses(fullData, ownerId, options);
  if (computed.length === 0) {
    return { records: [], createdCount: 0, reconciledCount: 0, syncedRemote: false };
  }

  const cached = loadCachedYearCloses(ownerId);
  const cachedByYear = new Map<number, YearCloseRecord>(cached.map((r) => [r.year, r]));
  const existingByYear = new Map<number, YearCloseRecord>(
    (fullData.yearCloses || []).map((r) => [r.year, r])
  );

  // Merge prior revision numbers when hash matches
  const merged = computed.map((rec) => {
    const prev = existingByYear.get(rec.year) ?? cachedByYear.get(rec.year);
    if (prev && prev.contentHash === rec.contentHash) {
      return {
        ...rec,
        revision: prev.revision || 1,
        status: prev.status || 'Closed',
        closedAtIso: prev.closedAtIso || rec.closedAtIso,
      };
    }
    return prev
      ? { ...rec, revision: (prev.revision || 1) + 1, status: 'Reconciled' as const }
      : rec;
  });

  // Always keep offline cache fresh
  saveCachedYearCloses(ownerId, merged);

  if (options?.skipRemoteWrites || !isBrowserOnline() || !fullData.profile) {
    return { records: merged, createdCount: 0, reconciledCount: 0, syncedRemote: false };
  }

  let createdCount = 0;
  let reconciledCount = 0;
  const finalRecords: YearCloseRecord[] = [];

  for (const rec of merged) {
    const existingLocal = existingByYear.get(rec.year) ?? cachedByYear.get(rec.year);
    if (existingLocal && existingLocal.contentHash === rec.contentHash && existingByYear.has(rec.year)) {
      finalRecords.push(existingLocal);
      continue;
    }

    const docRef = doc(db, 'workspaces', ownerId, 'year_closes', String(rec.year));
    try {
      const outcome = await runTransaction(db, async (tx) => {
        const snap = await tx.get(docRef);
        // Clamp closingStockItems to keep Firestore doc strictly within limits (<= 500 items)
        const trimmedItems = rec.closingStockItems.slice(0, 500).map((item) => ({
          itemId: String(item.itemId || '').slice(0, 128),
          sku: String(item.sku || '').slice(0, 40),
          name: String(item.name || '').slice(0, 120),
          category: String(item.category || '').slice(0, 60),
          unit: String(item.unit || '').slice(0, 30),
          quantity: Number.isFinite(item.quantity) ? item.quantity : 0,
          unitCost: Number.isFinite(item.unitCost) ? item.unitCost : 0,
          costValue: Number.isFinite(item.costValue) ? item.costValue : 0,
        }));

        if (!snap.exists()) {
          const payload = {
            ownerId,
            year: rec.year,
            periodStart: rec.periodStart,
            periodEnd: rec.periodEnd,
            timezone: EAST_AFRICA_TZ,
            status: 'Closed' as const,
            revision: 1,
            revenue: rec.revenue,
            cogs: rec.cogs,
            grossProfit: rec.grossProfit,
            expenses: rec.expenses,
            netProfit: rec.netProfit,
            openingStockValue: rec.openingStockValue,
            closingStockValue: rec.closingStockValue,
            openingCashAtHand: rec.openingCashAtHand,
            closingCashAtHand: rec.closingCashAtHand,
            unpaidCustomerDebts: rec.unpaidCustomerDebts,
            supplierBalances: rec.supplierBalances,
            priorYearDebtCollected: rec.priorYearDebtCollected,
            closingStockItems: trimmedItems,
            contentHash: rec.contentHash,
            closedAtIso: rec.closedAtIso,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          tx.set(docRef, payload);
          return { action: 'created' as const, record: { ...rec, revision: 1, status: 'Closed' as const } };
        }

        const remote = snap.data() as YearCloseRecord;
        if (remote.contentHash === rec.contentHash) {
          return {
            action: 'unchanged' as const,
            record: {
              ...rec,
              revision: remote.revision || 1,
              status: remote.status || 'Closed',
              closedAtIso: remote.closedAtIso || rec.closedAtIso,
            },
          };
        }

        const nextRevision = (Number(remote.revision) || 1) + 1;
        tx.update(docRef, {
          periodEnd: rec.periodEnd,
          status: 'Reconciled',
          revision: nextRevision,
          revenue: rec.revenue,
          cogs: rec.cogs,
          grossProfit: rec.grossProfit,
          expenses: rec.expenses,
          netProfit: rec.netProfit,
          openingStockValue: rec.openingStockValue,
          closingStockValue: rec.closingStockValue,
          openingCashAtHand: rec.openingCashAtHand,
          closingCashAtHand: rec.closingCashAtHand,
          unpaidCustomerDebts: rec.unpaidCustomerDebts,
          supplierBalances: rec.supplierBalances,
          priorYearDebtCollected: rec.priorYearDebtCollected,
          closingStockItems: trimmedItems,
          contentHash: rec.contentHash,
          closedAtIso: rec.closedAtIso,
          updatedAt: serverTimestamp(),
        });
        return {
          action: 'reconciled' as const,
          record: { ...rec, revision: nextRevision, status: 'Reconciled' as const },
        };
      });

      if (outcome.action === 'created') createdCount += 1;
      if (outcome.action === 'reconciled') reconciledCount += 1;
      finalRecords.push(outcome.record);
    } catch (err) {
      // Keep cached record safely if offline or rules not yet propagated
      console.warn(`[year-close] Could not sync FY ${rec.year} to Firestore:`, err);
      finalRecords.push(rec);
    }
  }

  saveCachedYearCloses(ownerId, finalRecords);
  return { records: finalRecords, createdCount, reconciledCount, syncedRemote: true };
}
