import { buildCashRevenueLedger } from './cashRevenue';
import {
  computePurchasedQtyMap,
  computeStockLeftValuation,
  estimateMonthlyPayroll,
  formatMoney,
  localISODate,
  triggerCsvDownload,
} from './formatters';
import {
  buildMonthlyPLSeries,
  computeCustomerRFM,
  computeFinancialRatios,
  computeLedgerAudit,
  computeOLSForecast,
  computeParetoSKUs,
  computeSupplierAnalytics,
} from './ledgerAnalytics';
import { planLedgerAutomation } from './ledgerAutomation';
import {
  computeFinancialYearReport,
  eastAfricaISODate,
  eastAfricaYear,
  getFinancialYears,
  type FinancialYearReport,
} from './yearClose';
import type { CurrencyCode, InventoryItem, SheetId, WorkbookData } from '../types/workbook';

export interface KpiSheetRow {
  sheet: SheetId;
  label: string;
  records: number;
  activeOrDetail: string;
  totalLabel: string;
  totalValue: number | null;
}

export interface AccountBalanceRow {
  account: string;
  balance: number;
  entries: number;
}

export interface ExpenseCategoryRow {
  category: string;
  amount: number;
  count: number;
  percentage: number;
}

export interface LatestDateSaleItem {
  id: string;
  invoiceNo: string;
  customerName: string;
  itemDescription: string;
  quantity: number;
  total: number;
  paymentMethod: string;
  status: string;
}

export interface MonthlyKpiRow {
  monthKey: string;
  label: string;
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
  posVolume: number;
  posReceiptCount: number;
  pendingOrOverdue: number;
  cashAtHandDate: string | null;
  openingCashDate: string | null;
  previousCashDate: string | null;
  openingCashForMonth: number;
  cashAtHandPaidRevenue: number;
  cashAtHandCapitalIn: number;
  latestStockItemCost: number;
  latestExpenseAmount: number;
  cashAtHand: number;
}

export interface DailyKpiRow {
  date: string;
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
  posVolume: number;
  posReceiptCount: number;
  previousCashDate: string | null;
  openingCashForDay: number;
  dayCashCollected: number;
  dayPaidExpenses: number;
  dayStockOutflow: number;
  cashAtHandPaidRevenue: number;
  cashAtHandPaidSalesCount: number;
  cashAtHandCreditRepayments: number;
  cashAtHandCapitalIn: number;
  cashAtHandTotalCashCollected: number;
  cashAtHandExpenseDate: string | null;
  cashAtHandExpenseCarriedForward: boolean;
  cashAtHandExpenseTotal: number;
  cashAtHandStockDate: string | null;
  cashAtHandStockCarriedForward: boolean;
  cashAtHandStockTotal: number;
  cashAtHand: number;
}

export interface SelectedDateKpiSnapshot {
  date: string;
  // Cumulative "as of" targetDate totals
  invoiceCountAsOfDate: number;
  revenueAsOfDate: number;
  paidRevenueAsOfDate: number;
  collectionRateAsOfDatePct: number;
  cogsAsOfDate: number;
  grossProfitAsOfDate: number;
  grossMarginAsOfDatePct: number;
  expensesAsOfDate: number;
  expenseCountAsOfDate: number;
  netProfitAsOfDate: number;
  netMarginAsOfDatePct: number;
  // Selected date only totals
  invoiceCount: number;
  revenue: number;
  paidRevenue: number;
  pendingRevenue: number;
  overdueRevenue: number;
  collectionRatePct: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
  expenses: number;
  expenseCount: number;
  opexRatioPct: number;
  netProfit: number;
  netMarginPct: number;
  unitsSoldOnDate: number;
  stockLeftValue: number;
  stockLeftRetailValue: number;
  unitsLeft: number;
  lowOrOutStockCount: number;
  reversedFuturePurchaseUnits: number;
  excludedFutureItemCount: number;
  receivedPurchases: number;
  receivedPurchaseCount: number;
  posReceiptCount: number;
  posVolume: number;
  efrisFiscalizedCount: number;
  topItemName: string | null;
  topItemRevenue: number;
  topCustomerName: string | null;
  topCustomerRevenue: number;
  openingCashBalance: number;
  openingCashDate: string | null;
  previousCashDate: string | null;
  openingCashForDay: number;
  dayPaidRevenue: number;
  dayCreditRepayments: number;
  dayCapitalIn: number;
  dayCashCollected: number;
  dayPaidExpenses: number;
  dayStockOutflow: number;
  cashAtHand: number;
  cashAtHandPaidRevenue: number;
  cashAtHandPaidSalesCount: number;
  cashAtHandCreditRepayments: number;
  cashAtHandCreditRepaymentCount: number;
  cashAtHandCapitalIn: number;
  cashAtHandCapitalInCount: number;
  cashAtHandTotalCashCollected: number;
  cashAtHandExpenseTotal: number;
  cashAtHandExpenseDate: string | null;
  cashAtHandExpenseCarriedForward: boolean;
  cashAtHandUnpaidExpensesExcluded: number;
  cashAtHandUnpaidExpenseCount: number;
  cashAtHandStockTotal: number;
  cashAtHandStockDate: string | null;
  cashAtHandStockCarriedForward: boolean;
  highlights: string[];
}

export interface DailyCashAtHandBreakdown {
  date: string | null;
  openingCashBalance: number;
  openingCashDate: string | null;
  previousDate: string | null;
  openingCashForDay: number;
  paidRevenueAsOfDate: number;
  paidRevenueOnDate: number;
  paidSalesCountAsOfDate: number;
  creditRepaymentsAsOfDate: number;
  creditRepaymentsOnDate: number;
  creditRepaymentCountAsOfDate: number;
  capitalInAsOfDate: number;
  capitalInOnDate: number;
  capitalInCountAsOfDate: number;
  dayCashCollected: number;
  dayPaidExpenses: number;
  dayPurchasesTotal: number;
  dayInventoryValueAdded: number;
  dayStockOutflow: number;
  dayOutflow: number;
  totalCashCollectedAsOfDate: number;
  totalRevenueAsOfDate: number;
  expenseDate: string | null;
  expenseCarriedForward: boolean;
  totalExpense: number;
  expenseCount: number;
  unpaidExpenseExcludedAsOfDate: number;
  unpaidExpenseExcludedCountAsOfDate: number;
  stockDate: string | null;
  stockCarriedForward: boolean;
  purchasesTotal: number;
  purchaseCount: number;
  inventoryValueAdded: number;
  inventoryItemCount: number;
  totalStockOutflow: number;
  totalOutflow: number;
  cashAtHand: number;
}

export interface WorkbookKpiSummary {
  generatedAt: Date;
  businessName: string;
  locationLabel: string;
  currency: CurrencyCode;
  periodLabel: string;
  totalRecords: number;
  // 1. Profitability & P&L (Cash-basis revenue + proportional COGS)
  revenue: number;
  fullSalesValue: number;
  saleDatePayments: number;
  debtRepaymentsReceived: number;
  priorYearDebtRepayments: number;
  refundsOut: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
  expenses: number;
  opexRatioPct: number;
  netProfit: number;
  netMarginPct: number;
  taxCollected: number;
  avgInvoice: number;
  latestSaleDate: string | null;
  latestDateSales: LatestDateSaleItem[];
  latestDateSalesTotal: number;
  latestDateSalesPaidTotal: number;
  latestDateSalesUnits: number;
  projectedRevenue3M: number | null;
  projectedNet3M: number | null;
  revenueTrendPct: number | null;
  // 2. Cash, Receivables & Credit
  paidRevenue: number;
  collectionRatePct: number;
  pendingRevenue: number;
  overdueRevenue: number;
  creditGiven: number;
  outstandingDebts: number;
  writtenOffDebts: number;
  openCreditBalance: number;
  overdueCreditBalance: number;
  overdueCreditCount: number;
  dsoDays: number | null;
  openingCashBalance: number;
  openingCashDate: string | null;
  previousCashDate: string | null;
  openingCashForDay: number;
  dayCashCollected: number;
  dayPaidExpenses: number;
  dayStockOutflow: number;
  cashAtHand: number;
  cashAtHandDate: string | null;
  cashAtHandPaidRevenue: number;
  cashAtHandPaidRevenueOnDate: number;
  cashAtHandPaidSalesCount: number;
  cashAtHandCreditRepayments: number;
  cashAtHandCreditRepaymentCount: number;
  cashAtHandCapitalIn: number;
  cashAtHandCapitalInOnDate: number;
  cashAtHandCapitalInCount: number;
  cashAtHandTotalCashCollected: number;
  cashAtHandTotalRevenueAsOfDate: number;
  cashAtHandExpenseDate: string | null;
  cashAtHandExpenseCarriedForward: boolean;
  cashAtHandExpenseTotal: number;
  cashAtHandExpenseCount: number;
  cashAtHandUnpaidExpensesExcluded: number;
  cashAtHandUnpaidExpenseCount: number;
  cashAtHandStockDate: string | null;
  cashAtHandStockCarriedForward: boolean;
  cashAtHandPurchaseTotal: number;
  cashAtHandPurchaseCount: number;
  cashAtHandInventoryValue: number;
  cashAtHandInventoryCount: number;
  cashAtHandStockTotal: number;
  latestStockItemName: string | null;
  latestStockItemSku: string | null;
  latestStockItemCost: number;
  latestExpenseName: string | null;
  latestExpenseRef: string | null;
  latestExpenseDate: string | null;
  latestExpenseAmount: number;
  netCashBalance: number;
  accountBalances: AccountBalanceRow[];
  // 3. Inventory & Procurement
  skuCount: number;
  stockValue: number;
  stockLeftValue: number;
  stockLeftRetailValue: number;
  totalUnitsStocked: number;
  totalUnitsSold: number;
  totalUnitsLeft: number;
  overallSellThroughPct: number;
  inventoryTurnover: number | null;
  lowOrOutStockCount: number;
  receivedPurchasesTotal: number;
  orderedPurchasesTotal: number;
  topSkuName: string | null;
  topSkuRevenue: number;
  topSkuSharePct: number;
  topSupplierName: string | null;
  topSupplierSpend: number;
  topSupplierSharePct: number;
  // 4. POS & EFRIS
  posReceiptCount: number;
  posVolume: number;
  posRefundedCount: number;
  efrisFiscalizedCount: number;
  efrisFiscalizedRatePct: number;
  momoVolume: number;
  activePosUsers: number;
  // 5. Customers, Team & Payroll
  totalCustomers: number;
  activeCustomers: number;
  keyAccountCount: number;
  atRiskCustomerCount: number;
  hhi: number;
  concentrationLevel: 'Low' | 'Moderate' | 'High';
  top3CustomerSharePct: number;
  topCustomerName: string | null;
  topCustomerRevenue: number;
  activeStaffCount: number;
  totalStaffCount: number;
  monthlyPayroll: number;
  payrollToRevenuePct: number | null;
  // 6. Integrity & Automation
  auditPassed: number;
  auditTotal: number;
  auditCritical: number;
  auditWarnings: number;
  pendingAutomations: number;
  // Roll-ups & Narrative
  selectedYear: string;
  isYtd: boolean;
  openingStockValue: number;
  closingStockValue: number;
  openingCashYear: number;
  closingCashYear: number;
  expenseCategoryBreakdown: ExpenseCategoryRow[];
  yearReport: FinancialYearReport | null;
  sheetRows: KpiSheetRow[];
  highlights: string[];
}

function toTimestampMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date) return value.getTime();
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

function toLocalIsoDate(ms: number): string | null {
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getIsoDay(raw: string | undefined | null): string | null {
  const clean = (raw || '').trim();
  return /^\d{4}-\d{2}-\d{2}/.test(clean) ? clean.slice(0, 10) : null;
}

function getInventoryItemTimestampMs(item: InventoryItem): number {
  const ts = Math.max(toTimestampMs(item.updatedAt), toTimestampMs(item.createdAt));
  if (ts > 0) return ts;
  const idMatch = (item.id || '').match(/^inv-(\d{10,})/);
  if (idMatch) {
    const parsed = Number(idMatch[1]);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function getInventoryItemDateISO(item: InventoryItem): string | null {
  return toLocalIsoDate(getInventoryItemTimestampMs(item));
}

function getInventoryItemCreatedDateISO(item: InventoryItem): string | null {
  const createdTs = toTimestampMs(item.createdAt);
  if (createdTs > 0) return toLocalIsoDate(createdTs);
  const idMatch = (item.id || '').match(/^inv-(\d{10,})/);
  if (idMatch) {
    const parsed = Number(idMatch[1]);
    if (Number.isFinite(parsed)) return toLocalIsoDate(parsed);
  }
  return null;
}

function getInventoryItemCostValue(item: InventoryItem): number {
  const stored = Number(item.stockValue);
  if (Number.isFinite(stored) && stored > 0) return stored;
  return Math.max(0, (Number(item.quantity) || 0) * (Number(item.unitCost) || 0));
}

function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Returns all unique YYYY-MM-DD dates (newest first) that have sales, expenses,
 * received stock purchases, or timestamped inventory items.
 */
export function getCashAtHandDays(data: WorkbookData): string[] {
  const set = new Set<string>();
  for (const s of data.sales) {
    const d = getIsoDay(s.date);
    if (d) set.add(d);
  }
  for (const e of data.expenses) {
    const d = getIsoDay(e.date);
    if (d) set.add(d);
  }
  for (const p of data.purchases) {
    if (p.status !== 'Received') continue;
    const d = getIsoDay(p.date);
    if (d) set.add(d);
  }
  for (const a of data.posAccounts || []) {
    if ((a.entryType === 'Credit Repayment' || a.entryType === 'Capital In') && a.direction === 'In' && a.status !== 'Pending') {
      const d = getIsoDay(a.date);
      if (d) set.add(d);
    }
  }
  for (const item of data.inventory) {
    const d = getInventoryItemCreatedDateISO(item) ?? getInventoryItemDateISO(item);
    if (d) set.add(d);
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

/**
 * Computes Cash at Hand as of targetDate using a rolling cash-basis formula:
 * - On the first active day (no prior date >= startCutoff), Opening Cash = initial Opening Cash Balance.
 * - On every subsequent day D, Opening Cash for D = previous active date's closing Cash at Hand.
 * - Closing Cash at Hand (D) = Opening Cash (D)
 *     + Paid Sales on D + Posted Credit Repayments on D + Capital Injections on D
 *     - Paid Expenses on D - Received Stock Purchases on D - Unlinked Opening Inventory on D
 * Mathematically guaranteed equal to:
 *   Initial Opening Cash + Cumulative Cash Collected & Capital In (startCutoff..D) - Cumulative Paid Outflows (startCutoff..D).
 * Unpaid/scheduled expenses and pending/overdue invoices are excluded until paid.
 * Unlinked opening stock uses max(0, currentQty - allReceivedPoQty) so Received POs are never double-counted.
 */
export function computeDailyCashAtHand(
  data: WorkbookData,
  targetDate?: string | null,
  monthScope?: string | null,
  openingCashBalance?: number,
  openingCashDate?: string | null
): DailyCashAtHandBreakdown {
  const resolvedOpening =
    openingCashBalance !== undefined ? openingCashBalance : (data.profile?.openingCashBalance ?? 0);
  const cleanOpening = roundMoney(Number.isFinite(Number(resolvedOpening)) ? Number(resolvedOpening) : 0);
  const startCutoff = getIsoDay(
    openingCashDate !== undefined ? openingCashDate : (data.profile?.openingCashDate ?? null)
  );
  const cleanTarget = getIsoDay(targetDate);
  const allActivityDays = getCashAtHandDays(data);
  const scopedMonthsDays = allActivityDays.filter((d) =>
    monthScope && monthScope !== 'all' ? d.startsWith(monthScope) : true
  );
  const resolvedDate = cleanTarget || scopedMonthsDays[0] || null;

  if (!resolvedDate) {
    return {
      date: null,
      openingCashBalance: cleanOpening,
      openingCashDate: startCutoff,
      previousDate: null,
      openingCashForDay: cleanOpening,
      paidRevenueAsOfDate: 0,
      paidRevenueOnDate: 0,
      paidSalesCountAsOfDate: 0,
      creditRepaymentsAsOfDate: 0,
      creditRepaymentsOnDate: 0,
      creditRepaymentCountAsOfDate: 0,
      capitalInAsOfDate: 0,
      capitalInOnDate: 0,
      capitalInCountAsOfDate: 0,
      dayCashCollected: 0,
      dayPaidExpenses: 0,
      dayPurchasesTotal: 0,
      dayInventoryValueAdded: 0,
      dayStockOutflow: 0,
      dayOutflow: 0,
      totalCashCollectedAsOfDate: 0,
      totalRevenueAsOfDate: 0,
      expenseDate: null,
      expenseCarriedForward: false,
      totalExpense: 0,
      expenseCount: 0,
      unpaidExpenseExcludedAsOfDate: 0,
      unpaidExpenseExcludedCountAsOfDate: 0,
      stockDate: null,
      stockCarriedForward: false,
      purchasesTotal: 0,
      purchaseCount: 0,
      inventoryValueAdded: 0,
      inventoryItemCount: 0,
      totalStockOutflow: 0,
      totalOutflow: 0,
      cashAtHand: cleanOpening,
    };
  }

  // Dates strictly before the configured start-of-business opening cash date return zero balance
  if (startCutoff && resolvedDate < startCutoff) {
    return {
      date: resolvedDate,
      openingCashBalance: cleanOpening,
      openingCashDate: startCutoff,
      previousDate: null,
      openingCashForDay: 0,
      paidRevenueAsOfDate: 0,
      paidRevenueOnDate: 0,
      paidSalesCountAsOfDate: 0,
      creditRepaymentsAsOfDate: 0,
      creditRepaymentsOnDate: 0,
      creditRepaymentCountAsOfDate: 0,
      capitalInAsOfDate: 0,
      capitalInOnDate: 0,
      capitalInCountAsOfDate: 0,
      dayCashCollected: 0,
      dayPaidExpenses: 0,
      dayPurchasesTotal: 0,
      dayInventoryValueAdded: 0,
      dayStockOutflow: 0,
      dayOutflow: 0,
      totalCashCollectedAsOfDate: 0,
      totalRevenueAsOfDate: 0,
      expenseDate: null,
      expenseCarriedForward: false,
      totalExpense: 0,
      expenseCount: 0,
      unpaidExpenseExcludedAsOfDate: 0,
      unpaidExpenseExcludedCountAsOfDate: 0,
      stockDate: null,
      stockCarriedForward: false,
      purchasesTotal: 0,
      purchaseCount: 0,
      inventoryValueAdded: 0,
      inventoryItemCount: 0,
      totalStockOutflow: 0,
      totalOutflow: 0,
      cashAtHand: 0,
    };
  }

  // Find the latest active day strictly before resolvedDate (and >= startCutoff if set)
  let previousDate: string | null = null;
  for (const d of allActivityDays) {
    if (startCutoff && d < startCutoff) continue;
    if (d < resolvedDate) {
      previousDate = d;
      break; // allActivityDays is sorted newest-first
    }
  }

  // 1. Cumulative & day cash collected using shared cash-basis ledger
  //    (includes part-payments at sale time + debt repayments on payment date - refunds, zero double-counting!)
  const cashLedger = buildCashRevenueLedger(data, { referenceDate: resolvedDate });
  let paidRevenueBeforeRaw = 0;
  let paidRevenueOnDateRaw = 0;
  let paidSalesCountAsOfDate = 0;
  let totalRevenueAsOfDateRaw = 0;
  let creditRepaymentsBeforeRaw = 0;
  let creditRepaymentsOnDateRaw = 0;
  let creditRepaymentCountAsOfDate = 0;

  for (const sb of cashLedger.saleBreakdowns) {
    const d = getIsoDay(sb.date);
    if (!d || d > resolvedDate || (startCutoff && d < startCutoff)) continue;
    totalRevenueAsOfDateRaw += sb.fullSaleValue;
    if (sb.paidAtSale > 0.005) {
      paidSalesCountAsOfDate += 1;
    }
  }
  for (const ev of cashLedger.events) {
    const d = getIsoDay(ev.date);
    if (!d || d > resolvedDate || (startCutoff && d < startCutoff)) continue;
    if (ev.type === 'sale_payment' || ev.type === 'refund') {
      if (d === resolvedDate) {
        paidRevenueOnDateRaw += ev.revenue;
      } else {
        paidRevenueBeforeRaw += ev.revenue;
      }
    } else if (ev.type === 'credit_repayment') {
      creditRepaymentCountAsOfDate += 1;
      if (d === resolvedDate) {
        creditRepaymentsOnDateRaw += ev.revenue;
      } else {
        creditRepaymentsBeforeRaw += ev.revenue;
      }
    }
  }
  let capitalInBeforeRaw = 0;
  let capitalInOnDateRaw = 0;
  let capitalInCountAsOfDate = 0;
  for (const a of data.posAccounts || []) {
    if (a.entryType !== 'Capital In' || a.direction !== 'In' || a.status === 'Pending') continue;
    const d = getIsoDay(a.date);
    if (!d || d > resolvedDate || (startCutoff && d < startCutoff)) continue;
    const amt = Number(a.amount) || 0;
    capitalInCountAsOfDate += 1;
    if (d === resolvedDate) {
      capitalInOnDateRaw += amt;
    } else {
      capitalInBeforeRaw += amt;
    }
  }
  const paidRevenueBefore = roundMoney(paidRevenueBeforeRaw);
  const paidRevenueOnDate = roundMoney(paidRevenueOnDateRaw);
  const paidRevenueAsOfDate = roundMoney(paidRevenueBeforeRaw + paidRevenueOnDateRaw);
  const creditRepaymentsBefore = roundMoney(creditRepaymentsBeforeRaw);
  const creditRepaymentsOnDate = roundMoney(creditRepaymentsOnDateRaw);
  const creditRepaymentsAsOfDate = roundMoney(creditRepaymentsBeforeRaw + creditRepaymentsOnDateRaw);
  const capitalInBefore = roundMoney(capitalInBeforeRaw);
  const capitalInOnDate = roundMoney(capitalInOnDateRaw);
  const capitalInAsOfDate = roundMoney(capitalInBeforeRaw + capitalInOnDateRaw);

  const dayCashCollected = roundMoney(paidRevenueOnDate + creditRepaymentsOnDate + capitalInOnDate);
  const totalCashCollectedAsOfDate = roundMoney(paidRevenueAsOfDate + creditRepaymentsAsOfDate + capitalInAsOfDate);
  const totalRevenueAsOfDate = roundMoney(totalRevenueAsOfDateRaw);

  // 2. Cumulative & day Paid expenses (unpaid/scheduled bills excluded until paid)
  let expenseDate: string | null = null;
  let paidExpensesBeforeRaw = 0;
  let paidExpensesOnDateRaw = 0;
  let expenseCount = 0;
  let unpaidExpenseExcludedRaw = 0;
  let unpaidExpenseExcludedCountAsOfDate = 0;
  for (const e of data.expenses) {
    const d = getIsoDay(e.date);
    if (!d || d > resolvedDate || (startCutoff && d < startCutoff)) continue;
    const amt = Number(e.amount) || 0;
    if (e.status === 'Paid') {
      expenseCount += 1;
      if (d === resolvedDate) {
        paidExpensesOnDateRaw += amt;
      } else {
        paidExpensesBeforeRaw += amt;
      }
      if (!expenseDate || d > expenseDate) expenseDate = d;
    } else {
      unpaidExpenseExcludedRaw += amt;
      unpaidExpenseExcludedCountAsOfDate += 1;
    }
  }
  const dayPaidExpenses = roundMoney(paidExpensesOnDateRaw);
  const totalExpense = roundMoney(paidExpensesBeforeRaw + paidExpensesOnDateRaw);
  const unpaidExpenseExcludedAsOfDate = roundMoney(unpaidExpenseExcludedRaw);
  const expenseCarriedForward = Boolean(expenseDate && expenseDate !== resolvedDate);

  // 3. Cumulative & day Received stock purchases + unlinked opening inventory value
  let stockDate: string | null = null;
  let purchasesBeforeRaw = 0;
  let purchasesOnDateRaw = 0;
  let purchaseCount = 0;
  // Use ALL received purchases to derive each item's unlinked opening quantity,
  // because InventoryItem.quantity reflects cumulative stocked quantity (including later POs).
  const allReceivedPurchases = data.purchases.filter((p) => p.status === 'Received');
  const receivedQtyByItemId = computePurchasedQtyMap(data.inventory, allReceivedPurchases);

  for (const p of allReceivedPurchases) {
    const d = getIsoDay(p.date);
    if (!d || d > resolvedDate || (startCutoff && d < startCutoff)) continue;
    const cost = Number(p.totalCost) || 0;
    purchaseCount += 1;
    if (d === resolvedDate) {
      purchasesOnDateRaw += cost;
    } else {
      purchasesBeforeRaw += cost;
    }
    if (!stockDate || d > stockDate) stockDate = d;
  }

  let invBeforeRaw = 0;
  let invOnDateRaw = 0;
  let inventoryItemCount = 0;
  for (const item of data.inventory) {
    const itemDate = getInventoryItemCreatedDateISO(item) ?? getInventoryItemDateISO(item);
    if (!itemDate || itemDate > resolvedDate || (startCutoff && itemDate < startCutoff)) continue;
    const currentQty = Number(item.quantity) || 0;
    const allReceivedPoQty = receivedQtyByItemId.get(item.id)?.receivedQty ?? 0;

    let unlinkedCost = 0;
    if (allReceivedPoQty <= 0) {
      unlinkedCost = getInventoryItemCostValue(item);
    } else if (currentQty > allReceivedPoQty) {
      const unlinkedQty = roundMoney(currentQty - allReceivedPoQty);
      const unitCost =
        (Number(item.unitCost) || 0) > 0
          ? Number(item.unitCost)
          : currentQty > 0
            ? getInventoryItemCostValue(item) / currentQty
            : 0;
      unlinkedCost = unlinkedQty * unitCost;
    }

    if (unlinkedCost <= 0) continue;
    inventoryItemCount += 1;
    if (itemDate === resolvedDate) {
      invOnDateRaw += unlinkedCost;
    } else {
      invBeforeRaw += unlinkedCost;
    }
    if (!stockDate || itemDate > stockDate) stockDate = itemDate;
  }

  const dayPurchasesTotal = roundMoney(purchasesOnDateRaw);
  const purchasesTotal = roundMoney(purchasesBeforeRaw + purchasesOnDateRaw);
  const dayInventoryValueAdded = roundMoney(invOnDateRaw);
  const inventoryValueAdded = roundMoney(invBeforeRaw + invOnDateRaw);
  const stockCarriedForward = Boolean(stockDate && stockDate !== resolvedDate);

  const dayStockOutflow = roundMoney(dayPurchasesTotal + dayInventoryValueAdded);
  const dayOutflow = roundMoney(dayPaidExpenses + dayStockOutflow);
  const totalStockOutflow = roundMoney(purchasesTotal + inventoryValueAdded);
  const totalOutflow = roundMoney(totalExpense + totalStockOutflow);

  // Opening cash for resolvedDate = previous active day's closing Cash at Hand (or initialOpeningCash on day 1)
  const openingCashForDay = roundMoney(
    cleanOpening +
      paidRevenueBefore +
      creditRepaymentsBefore +
      capitalInBefore -
      roundMoney(paidExpensesBeforeRaw) -
      roundMoney(purchasesBeforeRaw + invBeforeRaw)
  );
  const cashAtHand = roundMoney(openingCashForDay + dayCashCollected - dayOutflow);

  return {
    date: resolvedDate,
    openingCashBalance: cleanOpening,
    openingCashDate: startCutoff,
    previousDate,
    openingCashForDay,
    paidRevenueAsOfDate,
    paidRevenueOnDate,
    paidSalesCountAsOfDate,
    creditRepaymentsAsOfDate,
    creditRepaymentsOnDate,
    creditRepaymentCountAsOfDate,
    capitalInAsOfDate,
    capitalInOnDate,
    capitalInCountAsOfDate,
    dayCashCollected,
    dayPaidExpenses,
    dayPurchasesTotal,
    dayInventoryValueAdded,
    dayStockOutflow,
    dayOutflow,
    totalCashCollectedAsOfDate,
    totalRevenueAsOfDate,
    expenseDate,
    expenseCarriedForward,
    totalExpense,
    expenseCount,
    unpaidExpenseExcludedAsOfDate,
    unpaidExpenseExcludedCountAsOfDate,
    stockDate,
    stockCarriedForward,
    purchasesTotal,
    purchaseCount,
    inventoryValueAdded,
    inventoryItemCount,
    totalStockOutflow,
    totalOutflow,
    cashAtHand,
  };
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatMonthLabel(monthKey: string): string {
  const match = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!match) return monthKey;
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return monthKey;
  return `${MONTH_NAMES[monthIdx]} ${year}`;
}

export function getWorkbookMonths(data: WorkbookData): { key: string; label: string }[] {
  const set = new Set<string>();
  const addDate = (raw: string | undefined | null) => {
    const clean = (raw || '').trim();
    if (/^\d{4}-\d{2}/.test(clean)) {
      set.add(clean.slice(0, 7));
    }
  };
  for (const s of data.sales) addDate(s.date);
  for (const p of data.purchases) addDate(p.date);
  for (const e of data.expenses) addDate(e.date);
  for (const r of data.posReceipts || []) addDate(r.date);
  for (const a of data.posAccounts || []) addDate(a.date);
  for (const c of data.customerCredits || []) addDate(c.date);

  return Array.from(set)
    .sort((a, b) => b.localeCompare(a))
    .map((key) => ({ key, label: formatMonthLabel(key) }));
}

export function filterWorkbookByMonth(data: WorkbookData, monthKey: string | null): WorkbookData {
  if (!monthKey || monthKey === 'all') return data;
  const match = (raw: string | undefined | null) => (raw || '').trim().startsWith(monthKey);
  return {
    ...data,
    sales: data.sales.filter((s) => match(s.date)),
    purchases: data.purchases.filter((p) => match(p.date)),
    expenses: data.expenses.filter((e) => match(e.date)),
    posReceipts: (data.posReceipts || []).filter((r) => match(r.date)),
    posAccounts: (data.posAccounts || []).filter((a) => match(a.date)),
    customerCredits: (data.customerCredits || []).filter((c) => match(c.date)),
  };
}

export function getWorkbookYears(data: WorkbookData): string[] {
  return getFinancialYears(data);
}

export function filterWorkbookByYear(data: WorkbookData, year: string | null): WorkbookData {
  if (!year || year === 'all') return data;
  const match = (raw: string | undefined | null) => (raw || '').trim().startsWith(year);
  return {
    ...data,
    sales: data.sales.filter((s) => match(s.date)),
    purchases: data.purchases.filter((p) => match(p.date)),
    expenses: data.expenses.filter((e) => match(e.date)),
    posReceipts: (data.posReceipts || []).filter((r) => match(r.date)),
    posAccounts: (data.posAccounts || []).filter((a) => match(a.date)),
    customerCredits: (data.customerCredits || []).filter((c) => match(c.date)),
  };
}

export function computeExpenseCategoryBreakdown(expenses: { category?: string; amount?: number }[]): ExpenseCategoryRow[] {
  const map = new Map<string, { amount: number; count: number }>();
  let total = 0;
  for (const e of expenses) {
    const cat = (e.category || '').trim() || 'General Expense';
    const amt = Number(e.amount) || 0;
    total += amt;
    const curr = map.get(cat) || { amount: 0, count: 0 };
    curr.amount += amt;
    curr.count += 1;
    map.set(cat, curr);
  }
  return Array.from(map.entries())
    .map(([category, { amount, count }]) => ({
      category,
      amount: roundMoney(amount),
      count,
      percentage: total > 0 ? (amount / total) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);
}

export function buildMonthlyKpiBreakdown(
  data: WorkbookData,
  openingCashBalance?: number,
  openingCashDate?: string | null
): MonthlyKpiRow[] {
  const months = getWorkbookMonths(data);

  return months.map(({ key, label }) => {
    const scoped = filterWorkbookByMonth(data, key);
    const ratios = computeFinancialRatios(data, data.sales, scoped.expenses, { month: key });
    const receivedPurchases = scoped.purchases
      .filter((p) => p.status === 'Received')
      .reduce((sum, p) => sum + (Number(p.totalCost) || 0), 0);
    const activeReceipts = (scoped.posReceipts || []).filter(
      (r) => r.status !== 'Voided' && r.status !== 'Refunded'
    );
    const posVolume = activeReceipts.reduce((sum, r) => sum + (Number(r.total) || 0), 0);
    const monthDays = [
      ...scoped.sales.map((s) => getIsoDay(s.date)),
      ...scoped.expenses.map((e) => getIsoDay(e.date)),
      ...scoped.purchases.filter((p) => p.status === 'Received').map((p) => getIsoDay(p.date)),
      ...(scoped.posAccounts || [])
        .filter((a) => (a.entryType === 'Credit Repayment' || a.entryType === 'Capital In') && a.direction === 'In' && a.status !== 'Pending')
        .map((a) => getIsoDay(a.date)),
      ...scoped.inventory
        .map((i) => getInventoryItemCreatedDateISO(i) ?? getInventoryItemDateISO(i))
        .filter((d) => d && d.startsWith(key)),
    ]
      .filter((d): d is string => Boolean(d))
      .sort((a, b) => b.localeCompare(a));
    const latestMonthDay = monthDays[0] || `${key}-28`;
    const earliestMonthDay = monthDays[monthDays.length - 1] || `${key}-01`;
    // Pass full workbook data so cumulative cash-basis inflows and outflows roll cleanly through this month
    const startCash = computeDailyCashAtHand(data, earliestMonthDay, key, openingCashBalance, openingCashDate);
    const dailyCash = computeDailyCashAtHand(data, latestMonthDay, key, openingCashBalance, openingCashDate);

    return {
      monthKey: key,
      label,
      invoiceCount: scoped.sales.length,
      revenue: ratios.revenue,
      paidRevenue: ratios.paidRevenue,
      collectionRatePct: ratios.collectionRatePct,
      cogs: ratios.cogs,
      grossProfit: ratios.grossProfit,
      grossMarginPct: ratios.grossMarginPct,
      expenses: ratios.expenses,
      netProfit: ratios.netProfit,
      netMarginPct: ratios.netMarginPct,
      receivedPurchases,
      posVolume,
      posReceiptCount: (scoped.posReceipts || []).length,
      pendingOrOverdue: ratios.pendingRevenue + ratios.overdueRevenue,
      cashAtHandDate: dailyCash.date,
      openingCashDate: dailyCash.openingCashDate,
      previousCashDate: startCash.previousDate,
      openingCashForMonth: startCash.openingCashForDay,
      cashAtHandPaidRevenue: dailyCash.totalCashCollectedAsOfDate,
      cashAtHandCapitalIn: dailyCash.capitalInAsOfDate,
      latestStockItemCost: dailyCash.totalStockOutflow,
      latestExpenseAmount: dailyCash.totalExpense,
      cashAtHand: dailyCash.cashAtHand,
    };
  });
}

export function buildDailyKpiBreakdown(
  data: WorkbookData,
  monthScope?: string | null,
  openingCashBalance?: number,
  openingCashDate?: string | null
): DailyKpiRow[] {
  const days = getCashAtHandDays(data).filter((d) =>
    monthScope && monthScope !== 'all' ? d.startsWith(monthScope) : true
  );

  return days.map((date) => {
    const daySales = data.sales.filter((s) => getIsoDay(s.date) === date);
    const dayExpenses = data.expenses.filter((e) => getIsoDay(e.date) === date);
    const dayPurchases = data.purchases.filter((p) => getIsoDay(p.date) === date);
    const dayReceipts = (data.posReceipts || []).filter((r) => getIsoDay(r.date) === date);

    const ratios = computeFinancialRatios(data, data.sales, dayExpenses, {
      startDate: date,
      endDate: date,
      asOfDate: date,
    });

    const receivedPurchases = roundMoney(
      dayPurchases
        .filter((p) => p.status === 'Received')
        .reduce((sum, p) => sum + (Number(p.totalCost) || 0), 0)
    );
    const activeReceipts = dayReceipts.filter(
      (r) => r.status !== 'Voided' && r.status !== 'Refunded'
    );
    const posVolume = roundMoney(
      activeReceipts.reduce((sum, r) => sum + (Number(r.total) || 0), 0)
    );

    // Always compute Cash at Hand from the full workbook so previous day closing carries forward seamlessly
    const dailyCash = computeDailyCashAtHand(data, date, null, openingCashBalance, openingCashDate);

    return {
      date,
      invoiceCount: daySales.length,
      revenue: ratios.revenue,
      paidRevenue: ratios.paidRevenue,
      collectionRatePct: ratios.collectionRatePct,
      cogs: ratios.cogs,
      grossProfit: ratios.grossProfit,
      grossMarginPct: ratios.grossMarginPct,
      expenses: ratios.expenses,
      netProfit: ratios.netProfit,
      netMarginPct: ratios.netMarginPct,
      receivedPurchases,
      posVolume,
      posReceiptCount: dayReceipts.length,
      previousCashDate: dailyCash.previousDate,
      openingCashForDay: dailyCash.openingCashForDay,
      dayCashCollected: dailyCash.dayCashCollected,
      dayPaidExpenses: dailyCash.dayPaidExpenses,
      dayStockOutflow: dailyCash.dayStockOutflow,
      cashAtHandPaidRevenue: dailyCash.paidRevenueAsOfDate,
      cashAtHandPaidSalesCount: dailyCash.paidSalesCountAsOfDate,
      cashAtHandCreditRepayments: dailyCash.creditRepaymentsAsOfDate,
      cashAtHandCapitalIn: dailyCash.capitalInAsOfDate,
      cashAtHandTotalCashCollected: dailyCash.totalCashCollectedAsOfDate,
      cashAtHandExpenseDate: dailyCash.expenseDate,
      cashAtHandExpenseCarriedForward: dailyCash.expenseCarriedForward,
      cashAtHandExpenseTotal: dailyCash.totalExpense,
      cashAtHandStockDate: dailyCash.stockDate,
      cashAtHandStockCarriedForward: dailyCash.stockCarriedForward,
      cashAtHandStockTotal: dailyCash.totalStockOutflow,
      cashAtHand: dailyCash.cashAtHand,
    };
  });
}

/**
 * Builds KPI totals, point-in-time Cost of Goods Left in Store (based on cumulative
 * sales through targetDate), and grounded Executive Takeaways for ONLY the selected date.
 */
export function buildSelectedDateSnapshot(
  fullData: WorkbookData,
  targetDate: string,
  openingCashBalance?: number,
  openingCashDate?: string | null
): SelectedDateKpiSnapshot {
  const date = getIsoDay(targetDate) || targetDate;
  const currency: CurrencyCode = fullData.profile?.currency || 'UGX';

  const daySales = fullData.sales.filter((s) => getIsoDay(s.date) === date);
  const dayExpenses = fullData.expenses.filter((e) => getIsoDay(e.date) === date);
  const dayPurchases = fullData.purchases.filter((p) => getIsoDay(p.date) === date);
  const dayReceivedPurchases = dayPurchases.filter((p) => p.status === 'Received');
  const dayReceipts = (fullData.posReceipts || []).filter((r) => getIsoDay(r.date) === date);
  const dayActiveReceipts = dayReceipts.filter(
    (r) => r.status !== 'Voided' && r.status !== 'Refunded'
  );

  const ratios = computeFinancialRatios(fullData, fullData.sales, dayExpenses, {
    startDate: date,
    endDate: date,
    asOfDate: date,
  });

  const unitsSoldOnDate = roundMoney(
    daySales.reduce((sum, s) => sum + (Number(s.quantity) || 0), 0)
  );
  const receivedPurchases = roundMoney(
    dayReceivedPurchases.reduce((sum, p) => sum + (Number(p.totalCost) || 0), 0)
  );
  const posVolume = roundMoney(
    dayActiveReceipts.reduce((sum, r) => sum + (Number(r.total) || 0), 0)
  );
  const efrisFiscalizedCount = dayReceipts.filter((r) => r.efrisStatus === 'Fiscalized').length;

  // Cost of goods left in store as of targetDate:
  // 1. Only count sales on or before targetDate
  const salesUpToDate = fullData.sales.filter((s) => {
    const d = getIsoDay(s.date);
    return d !== null && d <= date;
  });
  const soldKeysUpToDate = new Set<string>();
  for (const s of salesUpToDate) {
    const descKey = (s.itemDescription || '').trim().toLowerCase();
    if (descKey) soldKeysUpToDate.add(descKey);
  }

  // 2. Track received purchases on/before vs strictly after targetDate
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

  // 3. Reconstruct inventory quantities as of targetDate
  let reversedFuturePurchaseUnitsRaw = 0;
  let excludedFutureItemCount = 0;
  const inventoryAsOfDate: InventoryItem[] = [];

  for (const item of fullData.inventory) {
    const skuKey = (item.sku || '').trim().toLowerCase();
    const nameKey = (item.name || '').trim().toLowerCase();
    const createdDay = getInventoryItemCreatedDateISO(item);
    const hadActivityByDate =
      (item.id && receivedUpToItemIds.has(item.id)) ||
      (skuKey && receivedUpToSkus.has(skuKey)) ||
      (nameKey && receivedUpToNames.has(nameKey)) ||
      (nameKey && soldKeysUpToDate.has(nameKey));

    // Exclude items created strictly after targetDate if they had no sales/purchases by targetDate
    if (createdDay && createdDay > date && !hadActivityByDate) {
      excludedFutureItemCount += 1;
      continue;
    }

    const futureQty =
      (item.id ? futureQtyByItemId.get(item.id) || 0 : 0) +
      (skuKey ? futureQtyBySku.get(skuKey) || 0 : 0) +
      (nameKey ? futureQtyByName.get(nameKey) || 0 : 0);

    if (futureQty > 0) {
      const currentQty = Number(item.quantity) || 0;
      const adjustedQty = Math.max(0, roundMoney(currentQty - futureQty));
      reversedFuturePurchaseUnitsRaw += Math.min(currentQty, futureQty);
      inventoryAsOfDate.push({
        ...item,
        quantity: adjustedQty,
        stockValue: roundMoney(adjustedQty * (Number(item.unitCost) || 0)),
      });
    } else {
      inventoryAsOfDate.push(item);
    }
  }
  const reversedFuturePurchaseUnits = roundMoney(reversedFuturePurchaseUnitsRaw);
  const stockValuation = computeStockLeftValuation(inventoryAsOfDate, salesUpToDate);

  // Cumulative P&L as of targetDate (all records dated on or before targetDate)
  const expensesUpToDate = fullData.expenses.filter((e) => {
    const d = getIsoDay(e.date);
    return d !== null && d <= date;
  });
  const purchasesUpToDate = fullData.purchases.filter((p) => {
    const d = getIsoDay(p.date);
    return d !== null && d <= date;
  });
  const asOfRatios = computeFinancialRatios(
    fullData,
    fullData.sales,
    expensesUpToDate,
    { endDate: date, asOfDate: date }
  );

  // Top item and top customer strictly for this date
  const itemTotals = new Map<string, number>();
  const customerTotals = new Map<string, number>();
  for (const s of daySales) {
    const itemName = (s.itemDescription || 'Sale item').trim();
    const customerName = (s.customerName || 'Walk-in').trim();
    const total = Number(s.total) || 0;
    itemTotals.set(itemName, (itemTotals.get(itemName) || 0) + total);
    customerTotals.set(customerName, (customerTotals.get(customerName) || 0) + total);
  }
  const topItem = Array.from(itemTotals.entries()).sort((a, b) => b[1] - a[1])[0] || null;
  const topCustomer = Array.from(customerTotals.entries()).sort((a, b) => b[1] - a[1])[0] || null;

  const dailyCash = computeDailyCashAtHand(fullData, date, null, openingCashBalance, openingCashDate);

  // Grounded executive takeaways for ONLY this date
  const highlights: string[] = [];
  if (daySales.length > 0) {
    highlights.push(
      `On ${date}, ${daySales.length} sale${daySales.length === 1 ? '' : 's'} (${unitsSoldOnDate.toLocaleString()} unit${unitsSoldOnDate === 1 ? '' : 's'}) generated ${formatMoney(ratios.revenue, currency)} in revenue, ${formatMoney(ratios.grossProfit, currency)} gross profit (${ratios.grossMarginPct.toFixed(1)}% margin, COGS ${formatMoney(ratios.cogs, currency)}), and ${formatMoney(ratios.netProfit, currency)} net ${ratios.netProfit >= 0 ? 'profit' : 'loss'} (${ratios.netMarginPct.toFixed(1)}% margin) after ${formatMoney(ratios.expenses, currency)} in day expenses.`
    );
    const unpaid = roundMoney(ratios.pendingRevenue + ratios.overdueRevenue);
    highlights.push(
      `Same-day collection reached ${ratios.collectionRatePct.toFixed(1)}% (${formatMoney(ratios.paidRevenue, currency)} paid${unpaid > 0 ? `, ${formatMoney(unpaid, currency)} pending/overdue` : ', fully collected'}).${topItem ? ` Top item: ${topItem[0]} (${formatMoney(topItem[1], currency)}).` : ''}${topCustomer ? ` Top customer: ${topCustomer[0]} (${formatMoney(topCustomer[1], currency)}).` : ''}`
    );
  } else {
    highlights.push(
      `No sales invoices were recorded on ${date}${ratios.expenses > 0 ? `, while operating expenses totaled ${formatMoney(ratios.expenses, currency)} (net ${formatMoney(ratios.netProfit, currency)}).` : '.'}`
    );
  }

  if (dayExpenses.length > 0 || dayReceivedPurchases.length > 0) {
    const parts: string[] = [];
    if (dayExpenses.length > 0) {
      parts.push(
        `${dayExpenses.length} expense entr${dayExpenses.length === 1 ? 'y' : 'ies'} totaling ${formatMoney(ratios.expenses, currency)}`
      );
    }
    if (dayReceivedPurchases.length > 0) {
      parts.push(
        `${dayReceivedPurchases.length} received purchase${dayReceivedPurchases.length === 1 ? '' : 's'} totaling ${formatMoney(receivedPurchases, currency)}`
      );
    }
    highlights.push(`Outflows recorded on ${date}: ${parts.join(' and ')}.`);
  }

  const rollbackNote =
    reversedFuturePurchaseUnits > 0 || excludedFutureItemCount > 0
      ? ` (excludes ${[
          reversedFuturePurchaseUnits > 0
            ? `${reversedFuturePurchaseUnits.toLocaleString()} post-date restocked unit${reversedFuturePurchaseUnits === 1 ? '' : 's'}`
            : '',
          excludedFutureItemCount > 0
            ? `${excludedFutureItemCount} item${excludedFutureItemCount === 1 ? '' : 's'} added after ${date}`
            : '',
        ]
          .filter(Boolean)
          .join(' and ')})`
      : '';
  highlights.push(
    `As of ${date}, cost of goods left in store is ${formatMoney(stockValuation.costOfGoodsLeft, currency)} (retail ${formatMoney(stockValuation.retailValueLeft, currency)}) across ${stockValuation.unitsLeft.toLocaleString()} remaining unit${stockValuation.unitsLeft === 1 ? '' : 's'}${rollbackNote}, with ${stockValuation.lowOrOutStockCount} item${stockValuation.lowOrOutStockCount === 1 ? '' : 's'} low or out of stock.`
  );

  if (dayReceipts.length > 0) {
    highlights.push(
      `POS processed ${dayReceipts.length} receipt${dayReceipts.length === 1 ? '' : 's'} on ${date} totaling ${formatMoney(posVolume, currency)} (${efrisFiscalizedCount}/${dayReceipts.length} EFRIS fiscalized).`
    );
  }

  const unpaidNote =
    dailyCash.unpaidExpenseExcludedAsOfDate > 0
      ? ` (excludes ${formatMoney(dailyCash.unpaidExpenseExcludedAsOfDate, currency)} in ${dailyCash.unpaidExpenseExcludedCountAsOfDate} unpaid/scheduled bill${dailyCash.unpaidExpenseExcludedCountAsOfDate === 1 ? '' : 's'})`
      : '';
  const carrySource = dailyCash.previousDate
    ? `Opening cash carried forward from ${dailyCash.previousDate} closing: ${formatMoney(dailyCash.openingCashForDay, currency)}`
    : dailyCash.openingCashDate && date < dailyCash.openingCashDate
      ? `Date precedes start-of-business opening cash date (${dailyCash.openingCashDate})`
      : `Initial opening cash balance${dailyCash.openingCashDate ? ` (${dailyCash.openingCashDate})` : ''}: ${formatMoney(dailyCash.openingCashForDay, currency)}`;
  const capitalNote =
    dailyCash.capitalInOnDate > 0
      ? ` (incl. ${formatMoney(dailyCash.capitalInOnDate, currency)} capital injected)`
      : '';
  highlights.push(
    `Cash at hand closing ${date} is ${formatMoney(dailyCash.cashAtHand, currency)} — ${carrySource}, + day cash collected ${formatMoney(dailyCash.dayCashCollected, currency)}${capitalNote} − day paid expenses ${formatMoney(dailyCash.dayPaidExpenses, currency)} − day stock/PO & opening inventory ${formatMoney(dailyCash.dayStockOutflow, currency)}${unpaidNote}.`
  );

  return {
    date,
    invoiceCountAsOfDate: salesUpToDate.length,
    revenueAsOfDate: asOfRatios.revenue,
    paidRevenueAsOfDate: asOfRatios.paidRevenue,
    collectionRateAsOfDatePct: asOfRatios.collectionRatePct,
    cogsAsOfDate: asOfRatios.cogs,
    grossProfitAsOfDate: asOfRatios.grossProfit,
    grossMarginAsOfDatePct: asOfRatios.grossMarginPct,
    expensesAsOfDate: asOfRatios.expenses,
    expenseCountAsOfDate: expensesUpToDate.length,
    netProfitAsOfDate: asOfRatios.netProfit,
    netMarginAsOfDatePct: asOfRatios.netMarginPct,
    invoiceCount: daySales.length,
    revenue: ratios.revenue,
    paidRevenue: ratios.paidRevenue,
    pendingRevenue: ratios.pendingRevenue,
    overdueRevenue: ratios.overdueRevenue,
    collectionRatePct: ratios.collectionRatePct,
    cogs: ratios.cogs,
    grossProfit: ratios.grossProfit,
    grossMarginPct: ratios.grossMarginPct,
    expenses: ratios.expenses,
    expenseCount: dayExpenses.length,
    opexRatioPct: ratios.opexRatioPct,
    netProfit: ratios.netProfit,
    netMarginPct: ratios.netMarginPct,
    unitsSoldOnDate,
    stockLeftValue: stockValuation.costOfGoodsLeft,
    stockLeftRetailValue: stockValuation.retailValueLeft,
    unitsLeft: stockValuation.unitsLeft,
    lowOrOutStockCount: stockValuation.lowOrOutStockCount,
    reversedFuturePurchaseUnits,
    excludedFutureItemCount,
    receivedPurchases,
    receivedPurchaseCount: dayReceivedPurchases.length,
    posReceiptCount: dayReceipts.length,
    posVolume,
    efrisFiscalizedCount,
    topItemName: topItem ? topItem[0] : null,
    topItemRevenue: topItem ? topItem[1] : 0,
    topCustomerName: topCustomer ? topCustomer[0] : null,
    topCustomerRevenue: topCustomer ? topCustomer[1] : 0,
    openingCashBalance: dailyCash.openingCashBalance,
    openingCashDate: dailyCash.openingCashDate,
    previousCashDate: dailyCash.previousDate,
    openingCashForDay: dailyCash.openingCashForDay,
    dayPaidRevenue: dailyCash.paidRevenueOnDate,
    dayCreditRepayments: dailyCash.creditRepaymentsOnDate,
    dayCapitalIn: dailyCash.capitalInOnDate,
    dayCashCollected: dailyCash.dayCashCollected,
    dayPaidExpenses: dailyCash.dayPaidExpenses,
    dayStockOutflow: dailyCash.dayStockOutflow,
    cashAtHand: dailyCash.cashAtHand,
    cashAtHandPaidRevenue: dailyCash.paidRevenueAsOfDate,
    cashAtHandPaidSalesCount: dailyCash.paidSalesCountAsOfDate,
    cashAtHandCreditRepayments: dailyCash.creditRepaymentsAsOfDate,
    cashAtHandCreditRepaymentCount: dailyCash.creditRepaymentCountAsOfDate,
    cashAtHandCapitalIn: dailyCash.capitalInAsOfDate,
    cashAtHandCapitalInCount: dailyCash.capitalInCountAsOfDate,
    cashAtHandTotalCashCollected: dailyCash.totalCashCollectedAsOfDate,
    cashAtHandExpenseTotal: dailyCash.totalExpense,
    cashAtHandExpenseDate: dailyCash.expenseDate,
    cashAtHandExpenseCarriedForward: dailyCash.expenseCarriedForward,
    cashAtHandUnpaidExpensesExcluded: dailyCash.unpaidExpenseExcludedAsOfDate,
    cashAtHandUnpaidExpenseCount: dailyCash.unpaidExpenseExcludedCountAsOfDate,
    cashAtHandStockTotal: dailyCash.totalStockOutflow,
    cashAtHandStockDate: dailyCash.stockDate,
    cashAtHandStockCarriedForward: dailyCash.stockCarriedForward,
    highlights,
  };
}

export function buildWorkbookKpiSummary(
  data: WorkbookData,
  fullData?: WorkbookData,
  cashAtHandDay?: string | null,
  openingCashBalance?: number,
  openingCashDate?: string | null,
  selectedYear?: string | null
): WorkbookKpiSummary {
  const profile = data.profile;
  const currency: CurrencyCode = profile?.currency || 'UGX';
  const businessName = profile?.businessName || 'Ethan Grain & Produce Store';
  const locationLabel =
    [profile?.streetAddress, profile?.city, profile?.country].filter(Boolean).join(', ') ||
    'Kampala, Uganda';

  const ledgerSource = fullData || data;
  const scopedCashFilter =
    selectedYear && /^\d{4}$/.test(selectedYear)
      ? { year: selectedYear, asOfDate: `${selectedYear}-12-31` }
      : undefined;
  const ratios = computeFinancialRatios(
    ledgerSource,
    ledgerSource.sales,
    data.expenses,
    scopedCashFilter
  );
  const cashContext = {
    posReceipts: ledgerSource.posReceipts,
    posAccounts: ledgerSource.posAccounts,
    customerCredits: ledgerSource.customerCredits,
    startDate: scopedCashFilter ? `${scopedCashFilter.year}-01-01` : undefined,
    endDate: scopedCashFilter ? `${scopedCashFilter.year}-12-31` : undefined,
  };
  const monthlySeries = buildMonthlyPLSeries(
    ledgerSource.sales,
    data.expenses,
    ledgerSource.inventory,
    ledgerSource.purchases,
    cashContext
  );
  const forecast = computeOLSForecast(monthlySeries, 3);
  const pareto = computeParetoSKUs(
    ledgerSource.inventory,
    ledgerSource.sales,
    ledgerSource.purchases,
    cashContext
  );
  const rfm = computeCustomerRFM(
    data.customers,
    ledgerSource.sales,
    ledgerSource.customerCredits || [],
    cashContext
  );
  const suppliers = computeSupplierAnalytics(data.suppliers || [], data.purchases, data.inventory);
  const stockValuation = computeStockLeftValuation(
    (fullData || data).inventory,
    (fullData || data).sales
  );
  const audit = computeLedgerAudit(data);
  const automation = planLedgerAutomation(data);

  // Period span across sales, purchases, expenses, POS
  const allDates = [
    ...data.sales.map((s) => s.date),
    ...data.purchases.map((p) => p.date),
    ...data.expenses.map((e) => e.date),
    ...(data.posReceipts || []).map((r) => r.date),
  ]
    .filter((d) => /^\d{4}-\d{2}-\d{2}/.test(d || ''))
    .map((d) => d.slice(0, 10))
    .sort();

  const periodLabel =
    allDates.length >= 2
      ? `${allDates[0]} to ${allDates[allDates.length - 1]}`
      : allDates.length === 1
        ? allDates[0]
        : 'No dated entries yet';

  // Most recent date sales and their total
  const datedSales = data.sales
    .filter((s) => /^\d{4}-\d{2}-\d{2}/.test((s.date || '').trim()))
    .map((s) => ({ sale: s, day: (s.date || '').trim().slice(0, 10) }));
  let latestSaleDate: string | null = null;
  for (const entry of datedSales) {
    if (!latestSaleDate || entry.day > latestSaleDate) {
      latestSaleDate = entry.day;
    }
  }
  const latestDateSales: LatestDateSaleItem[] = latestSaleDate
    ? datedSales
        .filter((e) => e.day === latestSaleDate)
        .map(({ sale }) => ({
          id: sale.id,
          invoiceNo: sale.invoiceNo || '—',
          customerName: sale.customerName || 'Walk-in',
          itemDescription: sale.itemDescription || 'Sale item',
          quantity: Number(sale.quantity) || 0,
          total: Number(sale.total) || 0,
          paymentMethod: sale.paymentMethod || '—',
          status: sale.status || 'Paid',
        }))
        .sort((a, b) => a.invoiceNo.localeCompare(b.invoiceNo))
    : [];
  const latestDateSalesTotal =
    Math.round(latestDateSales.reduce((sum, s) => sum + s.total, 0) * 100) / 100;
  const latestDateSalesPaidTotal =
    Math.round(
      latestDateSales
        .filter((s) => s.status === 'Paid')
        .reduce((sum, s) => sum + s.total, 0) * 100
    ) / 100;
  const latestDateSalesUnits =
    Math.round(latestDateSales.reduce((sum, s) => sum + s.quantity, 0) * 100) / 100;

  // Cost of goods left in the store (point-in-time across all cumulative sales)
  const stockLeftValue = stockValuation.costOfGoodsLeft;
  const stockLeftRetailValue = stockValuation.retailValueLeft;

  // Cash at hand for the selected (or most current active) day using cumulative cash-basis formula:
  // Opening Cash + Paid Sales (<= D) + Credit Repayments (<= D) - Paid Expenses (<= D) - Received PO & Unlinked Opening Inv (<= D)
  const cashDaySource = fullData || data;
  const scopedLatestCandidates = [
    ...data.sales.map((s) => getIsoDay(s.date)),
    ...data.expenses.map((e) => getIsoDay(e.date)),
    ...data.purchases.filter((p) => p.status === 'Received').map((p) => getIsoDay(p.date)),
    ...(data.posAccounts || [])
      .filter((a) => (a.entryType === 'Credit Repayment' || a.entryType === 'Capital In') && a.direction === 'In' && a.status !== 'Pending')
      .map((a) => getIsoDay(a.date)),
    ...data.inventory.map((i) => getInventoryItemCreatedDateISO(i) ?? getInventoryItemDateISO(i)),
  ]
    .filter((d): d is string => Boolean(d))
    .sort((a, b) => b.localeCompare(a));
  const effectiveCashTarget =
    cashAtHandDay || (fullData && fullData !== data ? scopedLatestCandidates[0] || null : null);
  const dailyCash = computeDailyCashAtHand(cashDaySource, effectiveCashTarget, null, openingCashBalance, openingCashDate);
  const cashAtHand = dailyCash.cashAtHand;
  const cashAtHandDate = dailyCash.date;
  const cashAtHandPaidRevenue = dailyCash.paidRevenueAsOfDate;
  const cashAtHandPaidRevenueOnDate = dailyCash.paidRevenueOnDate;
  const cashAtHandPaidSalesCount = dailyCash.paidSalesCountAsOfDate;
  const cashAtHandCreditRepayments = dailyCash.creditRepaymentsAsOfDate;
  const cashAtHandCreditRepaymentCount = dailyCash.creditRepaymentCountAsOfDate;
  const cashAtHandCapitalIn = dailyCash.capitalInAsOfDate;
  const cashAtHandCapitalInOnDate = dailyCash.capitalInOnDate;
  const cashAtHandCapitalInCount = dailyCash.capitalInCountAsOfDate;
  const cashAtHandTotalCashCollected = dailyCash.totalCashCollectedAsOfDate;
  const cashAtHandTotalRevenueAsOfDate = dailyCash.totalRevenueAsOfDate;
  const cashAtHandExpenseDate = dailyCash.expenseDate;
  const cashAtHandExpenseCarriedForward = dailyCash.expenseCarriedForward;
  const cashAtHandExpenseTotal = dailyCash.totalExpense;
  const cashAtHandExpenseCount = dailyCash.expenseCount;
  const cashAtHandUnpaidExpensesExcluded = dailyCash.unpaidExpenseExcludedAsOfDate;
  const cashAtHandUnpaidExpenseCount = dailyCash.unpaidExpenseExcludedCountAsOfDate;
  const cashAtHandStockDate = dailyCash.stockDate;
  const cashAtHandStockCarriedForward = dailyCash.stockCarriedForward;
  const cashAtHandPurchaseTotal = dailyCash.purchasesTotal;
  const cashAtHandPurchaseCount = dailyCash.purchaseCount;
  const cashAtHandInventoryValue = dailyCash.inventoryValueAdded;
  const cashAtHandInventoryCount = dailyCash.inventoryItemCount;
  const cashAtHandStockTotal = dailyCash.totalStockOutflow;

  const latestStockItemCost = cashAtHandStockTotal;
  const latestStockItemName =
    cashAtHandPurchaseCount > 0 || cashAtHandInventoryCount > 0
      ? [
          cashAtHandPurchaseCount > 0
            ? `${cashAtHandPurchaseCount} purchase${cashAtHandPurchaseCount === 1 ? '' : 's'}`
            : '',
          cashAtHandInventoryCount > 0
            ? `${cashAtHandInventoryCount} inventory item${cashAtHandInventoryCount === 1 ? '' : 's'}`
            : '',
        ]
          .filter(Boolean)
          .join(' + ')
      : null;
  const latestStockItemSku = cashAtHandStockDate;
  const latestExpenseAmount = cashAtHandExpenseTotal;
  const latestExpenseDate = cashAtHandExpenseDate;
  const latestExpenseName =
    cashAtHandExpenseCount > 0
      ? `${cashAtHandExpenseCount} paid expense${cashAtHandExpenseCount === 1 ? '' : 's'} as of ${cashAtHandExpenseDate || 'selected day'}`
      : null;
  const latestExpenseRef = null;

  const totalUnitsStocked = stockValuation.unitsStocked;
  const totalUnitsSold = stockValuation.unitsSold;
  const totalUnitsLeft = stockValuation.unitsLeft;
  const overallSellThroughPct = stockValuation.sellThroughPct;
  const lowOrOutStockCount = stockValuation.lowOrOutStockCount;

  // Purchases breakdown
  const receivedPurchasesTotal = data.purchases
    .filter((p) => p.status === 'Received')
    .reduce((sum, p) => sum + (Number(p.totalCost) || 0), 0);
  const orderedPurchasesTotal = data.purchases
    .filter((p) => p.status === 'Ordered')
    .reduce((sum, p) => sum + (Number(p.totalCost) || 0), 0);

  const currentYearStr = eastAfricaYear();
  const activeYear = selectedYear && selectedYear !== 'all' ? selectedYear : null;
  const isYtd = activeYear ? activeYear === currentYearStr : false;

  const yearReport = activeYear
    ? computeFinancialYearReport(fullData || data, activeYear, {
        openingCashBalance,
        openingCashDate,
      })
    : null;

  let openingStockValue = stockLeftValue;
  let closingStockValue = stockLeftValue;
  let openingCashYear = dailyCash.openingCashForDay;
  let closingCashYear = cashAtHand;

  if (yearReport) {
    openingStockValue = yearReport.openingStockValue;
    closingStockValue = yearReport.closingStockValue;
    openingCashYear = yearReport.openingCashAtHand;
    closingCashYear = yearReport.closingCashAtHand;
  } else {
    // All-years fallback still reports EAT-anchored opening/closing
    const earliestDay = allDates[0] || eastAfricaISODate();
    const earliestYear = Number(earliestDay.slice(0, 4));
    const prevDec31 = `${earliestYear - 1}-12-31`;
    const todayEat = eastAfricaISODate();
    const openSnap = computeFinancialYearReport(fullData || data, earliestYear, {
      openingCashBalance,
      openingCashDate,
    });
    const closeCash = computeDailyCashAtHand(fullData || data, todayEat, null, openingCashBalance, openingCashDate);
    openingStockValue = openSnap.openingStockValue;
    closingStockValue = stockLeftValue;
    openingCashYear = computeDailyCashAtHand(fullData || data, prevDec31, null, openingCashBalance, openingCashDate).cashAtHand || (openingCashBalance ?? data.profile?.openingCashBalance ?? 0);
    closingCashYear = closeCash.cashAtHand;
  }

  const expenseCategoryBreakdown = computeExpenseCategoryBreakdown(data.expenses);

  // Credits breakdown
  const credits = data.customerCredits || [];
  const overdueCredits = credits.filter((c) => c.status === 'Overdue' && c.balance > 0.01);
  const overdueCreditBalance = overdueCredits.reduce((sum, c) => sum + (Number(c.balance) || 0), 0);

  // Accounts & Till balances (posted entries only so pending items do not overstate liquidity)
  const accountsMap = new Map<string, { balance: number; entries: number }>();
  let netCashBalance = 0;
  for (const e of data.posAccounts || []) {
    if (e.status === 'Pending') continue;
    const amt = Number(e.amount) || 0;
    const delta = e.direction === 'In' ? amt : -amt;
    netCashBalance += delta;
    const prev = accountsMap.get(e.account) || { balance: 0, entries: 0 };
    prev.balance += delta;
    prev.entries += 1;
    accountsMap.set(e.account, prev);
  }
  const accountBalances: AccountBalanceRow[] = Array.from(accountsMap.entries())
    .map(([account, v]) => ({ account, balance: v.balance, entries: v.entries }))
    .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));

  // POS & EFRIS
  const receipts = data.posReceipts || [];
  const activeReceipts = receipts.filter((r) => r.status !== 'Voided' && r.status !== 'Refunded');
  const posVolume = activeReceipts.reduce((sum, r) => sum + (Number(r.total) || 0), 0);
  const posRefundedCount = receipts.filter((r) => r.status === 'Refunded').length;
  const efrisFiscalizedCount = receipts.filter((r) => r.efrisStatus === 'Fiscalized').length;
  const efrisFiscalizedRatePct =
    receipts.length > 0 ? (efrisFiscalizedCount / receipts.length) * 100 : 0;
  const momoVolume = activeReceipts
    .filter((r) => (r.paymentMethod === 'MTN MoMo' || r.paymentMethod === 'Airtel Money') && r.momoStatus === 'Confirmed')
    .reduce((sum, r) => sum + (Number(r.total) || 0), 0);
  const activePosUsers = (data.posUsers || []).filter((u) => u.status === 'Active').length;

  // Customers & Team
  const activeCustomers = data.customers.filter((c) => c.status === 'Active').length;
  const keyAccountCount = rfm.rows.filter((r) => r.tier === 'Key Account').length;
  const atRiskCustomerCount = rfm.rows.filter((r) => r.tier === 'At Risk').length;
  const topCustomer = rfm.rows[0] || null;
  const topSku = pareto[0] || null;
  const topSupplier = suppliers[0] || null;

  const activeStaff = data.staff.filter((s) => s.status === 'Active');
  const monthlyPayroll = activeStaff.reduce(
    (sum, st) => sum + estimateMonthlyPayroll(st.payRate, st.payFrequency),
    0
  );
  const payrollToRevenuePct =
    forecast.avgMonthlyRevenue > 0 ? (monthlyPayroll / forecast.avgMonthlyRevenue) * 100 : null;

  // Complete 11-sheet roll-up
  const supplierList = data.suppliers || [];
  const totalRecords =
    data.sales.length +
    data.purchases.length +
    data.expenses.length +
    data.inventory.length +
    data.customers.length +
    supplierList.length +
    data.staff.length +
    receipts.length +
    (data.posAccounts || []).length +
    credits.length +
    (data.posUsers || []).length;

  const sheetRows: KpiSheetRow[] = [
    {
      sheet: 'sales',
      label: 'Sales & Invoices',
      records: data.sales.length,
      activeOrDetail: `${data.sales.filter((s) => s.status === 'Paid').length} paid · ${data.sales.filter((s) => s.status === 'Overdue').length} overdue`,
      totalLabel: 'Revenue',
      totalValue: ratios.revenue,
    },
    {
      sheet: 'purchases',
      label: 'Stock Purchases',
      records: data.purchases.length,
      activeOrDetail: `${data.purchases.filter((p) => p.status === 'Received').length} received · ${data.purchases.filter((p) => p.status === 'Ordered').length} ordered`,
      totalLabel: 'Received spend',
      totalValue: receivedPurchasesTotal,
    },
    {
      sheet: 'expenses',
      label: 'Expenses & Bills',
      records: data.expenses.length,
      activeOrDetail: `${data.expenses.filter((e) => e.status === 'Paid').length} paid · ${data.expenses.filter((e) => e.status !== 'Paid').length} unpaid`,
      totalLabel: 'Total OpEx',
      totalValue: ratios.expenses,
    },
    {
      sheet: 'inventory',
      label: 'Inventory & Stock',
      records: data.inventory.length,
      activeOrDetail: `${lowOrOutStockCount} low/out · ${overallSellThroughPct.toFixed(0)}% sold`,
      totalLabel: 'Cost of goods left',
      totalValue: stockLeftValue,
    },
    {
      sheet: 'customers',
      label: 'Customers & Clients',
      records: data.customers.length,
      activeOrDetail: `${activeCustomers} active · ${keyAccountCount} key`,
      totalLabel: 'Top-3 share',
      totalValue: null,
    },
    {
      sheet: 'suppliers',
      label: 'Suppliers Directory',
      records: supplierList.length,
      activeOrDetail: `${supplierList.filter((s) => s.status === 'Active').length} active`,
      totalLabel: 'Top supplier',
      totalValue: topSupplier ? topSupplier.totalSpend : 0,
    },
    {
      sheet: 'staff',
      label: 'Team & Payroll',
      records: data.staff.length,
      activeOrDetail: `${activeStaff.length} active staff`,
      totalLabel: 'Est. monthly pay',
      totalValue: monthlyPayroll,
    },
    {
      sheet: 'efris',
      label: 'POS & EFRIS Receipts',
      records: receipts.length,
      activeOrDetail: `${efrisFiscalizedCount} fiscalized (${efrisFiscalizedRatePct.toFixed(0)}%)`,
      totalLabel: 'POS volume',
      totalValue: posVolume,
    },
    {
      sheet: 'accounts',
      label: 'Accounts & Till',
      records: (data.posAccounts || []).length,
      activeOrDetail: `${accountBalances.length} active wallets`,
      totalLabel: 'Net balance',
      totalValue: netCashBalance,
    },
    {
      sheet: 'credit',
      label: 'Credit & Debtors',
      records: credits.length,
      activeOrDetail: `${credits.filter((c) => c.balance > 0.01).length} open · ${overdueCredits.length} overdue`,
      totalLabel: 'Open balance',
      totalValue: ratios.openCreditBalance,
    },
    {
      sheet: 'users',
      label: 'POS Users & Roles',
      records: (data.posUsers || []).length,
      activeOrDetail: `${activePosUsers} active operators`,
      totalLabel: 'Access control',
      totalValue: null,
    },
  ];

  // Grounded executive narrative highlights (strictly derived from real workbook data)
  const highlights: string[] = [];
  if (ratios.revenue > 0) {
    highlights.push(
      `Total sales of ${formatMoney(ratios.revenue, currency)} yielded ${formatMoney(ratios.grossProfit, currency)} gross profit (${ratios.grossMarginPct.toFixed(1)}% margin) and ${formatMoney(ratios.netProfit, currency)} net ${ratios.netProfit >= 0 ? 'profit' : 'loss'} (${ratios.netMarginPct.toFixed(1)}% net margin) after ${formatMoney(ratios.expenses, currency)} in operating expenses.`
    );
    const summaryUnpaidNote =
      cashAtHandUnpaidExpensesExcluded > 0
        ? ` (excludes ${formatMoney(cashAtHandUnpaidExpensesExcluded, currency)} unpaid/scheduled)`
        : '';
    const summaryCreditNote =
      cashAtHandCreditRepayments > 0
        ? ` + ${formatMoney(cashAtHandCreditRepayments, currency)} credit repaid`
        : '';
    const summaryCarryNote = dailyCash.previousDate
      ? `opening cash carried from ${dailyCash.previousDate} closing (${formatMoney(dailyCash.openingCashForDay, currency)})`
      : `initial opening cash (${formatMoney(dailyCash.openingCashForDay, currency)})`;
    highlights.push(
      `Cash collection stands at ${ratios.collectionRatePct.toFixed(1)}% (${formatMoney(ratios.paidRevenue, currency)} paid in period). Closing cash at hand for ${cashAtHandDate || 'the latest day'} is ${formatMoney(cashAtHand, currency)} — ${summaryCarryNote} + day collected ${formatMoney(dailyCash.dayCashCollected, currency)} − day paid expenses ${formatMoney(dailyCash.dayPaidExpenses, currency)} − day stock/PO & opening inventory ${formatMoney(dailyCash.dayStockOutflow, currency)}${summaryUnpaidNote} [cumulative collected ${formatMoney(cashAtHandTotalCashCollected, currency)} across ${cashAtHandPaidSalesCount} paid sale${cashAtHandPaidSalesCount === 1 ? '' : 's'}${summaryCreditNote}]. Open invoices total ${formatMoney(ratios.pendingRevenue + ratios.overdueRevenue, currency)} and open customer credit is ${formatMoney(ratios.openCreditBalance, currency)}.`
    );
    if (latestSaleDate && latestDateSales.length > 0) {
      highlights.push(
        `Most recent sales date (${latestSaleDate}) recorded ${latestDateSales.length} sale${latestDateSales.length === 1 ? '' : 's'} totaling ${formatMoney(latestDateSalesTotal, currency)} (${formatMoney(latestDateSalesPaidTotal, currency)} paid).`
      );
    }
  } else {
    highlights.push('No sales invoices have been recorded yet — add invoices or load sample data to unlock full profitability and forecasting metrics.');
  }

  if (topSku && topSku.revenue > 0) {
    highlights.push(
      `Top-performing item is ${topSku.itemName} generating ${formatMoney(topSku.revenue, currency)} (${topSku.revenueSharePct.toFixed(1)}% of sales). Cost of goods left in the store is ${formatMoney(stockLeftValue, currency)} (${formatMoney(stockLeftRetailValue, currency)} retail) across ${totalUnitsLeft.toLocaleString()} units remaining, with ${lowOrOutStockCount} item${lowOrOutStockCount === 1 ? '' : 's'} at or below reorder level.`
    );
  } else if (data.inventory.length > 0) {
    highlights.push(
      `Cost of goods left in the store stands at ${formatMoney(stockLeftValue, currency)} (${formatMoney(stockLeftRetailValue, currency)} retail) across ${totalUnitsLeft.toLocaleString()} remaining units in ${data.inventory.length} SKU${data.inventory.length === 1 ? '' : 's'}.`
    );
  }

  if (topCustomer && rfm.concentration.activeBuyers > 0) {
    highlights.push(
      `Largest customer is ${topCustomer.name} (${topCustomer.revenueSharePct.toFixed(1)}% share). Top-3 customer concentration is ${rfm.concentration.top3SharePct.toFixed(1)}% (${rfm.concentration.level} concentration, HHI ${Math.round(rfm.concentration.hhi)}).`
    );
  }

  if (monthlySeries.length >= 2 && forecast.revenueModel) {
    highlights.push(
      `Based on ${monthlySeries.length} months of ledger history (OLS R² ${forecast.revenueModel.rSquared.toFixed(2)}), 3-month projected revenue is ${formatMoney(forecast.projectedRevenue3M, currency)} with projected net of ${formatMoney(forecast.projectedNet3M, currency)}.`
    );
  }

  highlights.push(
    `Workbook audit passed ${audit.checksPassed}/${audit.checksRun} checks (${audit.criticalCount} critical, ${audit.warningCount} warnings)${automation.totalActions > 0 ? ` with ${automation.totalActions} automated sync fix${automation.totalActions === 1 ? '' : 'es'} ready.` : ' with zero pending automation fixes.'}`
  );

  return {
    generatedAt: new Date(),
    businessName,
    locationLabel,
    currency,
    periodLabel,
    totalRecords,
    revenue: ratios.revenue,
    fullSalesValue: ratios.fullSalesValue,
    saleDatePayments: ratios.saleDatePayments,
    debtRepaymentsReceived: ratios.debtRepaymentsReceived,
    priorYearDebtRepayments: ratios.priorYearDebtRepayments,
    refundsOut: ratios.refundsOut,
    cogs: ratios.cogs,
    grossProfit: ratios.grossProfit,
    grossMarginPct: ratios.grossMarginPct,
    expenses: ratios.expenses,
    opexRatioPct: ratios.opexRatioPct,
    netProfit: ratios.netProfit,
    netMarginPct: ratios.netMarginPct,
    taxCollected: ratios.taxCollected,
    avgInvoice: ratios.avgInvoice,
    latestSaleDate,
    latestDateSales,
    latestDateSalesTotal,
    latestDateSalesPaidTotal,
    latestDateSalesUnits,
    projectedRevenue3M: monthlySeries.length >= 2 ? forecast.projectedRevenue3M : null,
    projectedNet3M: monthlySeries.length >= 2 ? forecast.projectedNet3M : null,
    revenueTrendPct: forecast.revenueCagrOrMomPct,
    paidRevenue: ratios.paidRevenue,
    collectionRatePct: ratios.collectionRatePct,
    pendingRevenue: ratios.pendingRevenue,
    overdueRevenue: ratios.overdueRevenue,
    creditGiven: ratios.creditGiven,
    outstandingDebts: ratios.outstandingDebts,
    writtenOffDebts: ratios.writtenOffDebts,
    openCreditBalance: ratios.openCreditBalance,
    overdueCreditBalance,
    overdueCreditCount: overdueCredits.length,
    dsoDays: ratios.dsoDays,
    openingCashBalance: dailyCash.openingCashBalance,
    openingCashDate: dailyCash.openingCashDate,
    previousCashDate: dailyCash.previousDate,
    openingCashForDay: dailyCash.openingCashForDay,
    dayCashCollected: dailyCash.dayCashCollected,
    dayPaidExpenses: dailyCash.dayPaidExpenses,
    dayStockOutflow: dailyCash.dayStockOutflow,
    cashAtHand,
    cashAtHandDate,
    cashAtHandPaidRevenue,
    cashAtHandPaidRevenueOnDate,
    cashAtHandPaidSalesCount,
    cashAtHandCreditRepayments,
    cashAtHandCreditRepaymentCount,
    cashAtHandCapitalIn,
    cashAtHandCapitalInOnDate,
    cashAtHandCapitalInCount,
    cashAtHandTotalCashCollected,
    cashAtHandTotalRevenueAsOfDate,
    cashAtHandExpenseDate,
    cashAtHandExpenseCarriedForward,
    cashAtHandExpenseTotal,
    cashAtHandExpenseCount,
    cashAtHandUnpaidExpensesExcluded,
    cashAtHandUnpaidExpenseCount,
    cashAtHandStockDate,
    cashAtHandStockCarriedForward,
    cashAtHandPurchaseTotal,
    cashAtHandPurchaseCount,
    cashAtHandInventoryValue,
    cashAtHandInventoryCount,
    cashAtHandStockTotal,
    latestStockItemName,
    latestStockItemSku,
    latestStockItemCost,
    latestExpenseName,
    latestExpenseRef,
    latestExpenseDate,
    latestExpenseAmount,
    netCashBalance,
    accountBalances,
    skuCount: data.inventory.length,
    stockValue: ratios.stockValue,
    stockLeftValue,
    stockLeftRetailValue,
    totalUnitsStocked,
    totalUnitsSold,
    totalUnitsLeft,
    overallSellThroughPct,
    inventoryTurnover: ratios.inventoryTurnover,
    lowOrOutStockCount,
    receivedPurchasesTotal,
    orderedPurchasesTotal,
    topSkuName: topSku?.itemName || null,
    topSkuRevenue: topSku?.revenue || 0,
    topSkuSharePct: topSku?.revenueSharePct || 0,
    topSupplierName: topSupplier?.name || null,
    topSupplierSpend: topSupplier?.totalSpend || 0,
    topSupplierSharePct: topSupplier?.spendSharePct || 0,
    posReceiptCount: receipts.length,
    posVolume,
    posRefundedCount,
    efrisFiscalizedCount,
    efrisFiscalizedRatePct,
    momoVolume,
    activePosUsers,
    totalCustomers: data.customers.length,
    activeCustomers,
    keyAccountCount,
    atRiskCustomerCount,
    hhi: rfm.concentration.hhi,
    concentrationLevel: rfm.concentration.level,
    top3CustomerSharePct: rfm.concentration.top3SharePct,
    topCustomerName: topCustomer?.name || null,
    topCustomerRevenue: topCustomer?.monetary || 0,
    activeStaffCount: activeStaff.length,
    totalStaffCount: data.staff.length,
    monthlyPayroll,
    payrollToRevenuePct,
    auditPassed: audit.checksPassed,
    auditTotal: audit.checksRun,
    auditCritical: audit.criticalCount,
    auditWarnings: audit.warningCount,
    pendingAutomations: automation.totalActions,
    selectedYear: activeYear || 'all',
    isYtd,
    openingStockValue,
    closingStockValue,
    openingCashYear,
    closingCashYear,
    expenseCategoryBreakdown,
    yearReport,
    sheetRows,
    highlights,
  };
}

export function formatKpiSummaryText(
  s: WorkbookKpiSummary,
  monthlyRows: MonthlyKpiRow[] = [],
  scopeLabel?: string,
  dailyRows: DailyKpiRow[] = [],
  dateSnapshot?: SelectedDateKpiSnapshot | null
): string {
  const m = (v: number) => formatMoney(v, s.currency);
  const lines = [
    `${s.businessName} — Workbook Key Performance Summary${scopeLabel ? ` (${scopeLabel})` : ''}`,
    `Location: ${s.locationLabel}`,
    `Period: ${s.periodLabel} | Generated: ${s.generatedAt.toLocaleString()} | Records: ${s.totalRecords}`,
    '',
    'PROFITABILITY & P&L',
    `- Total Revenue: ${m(s.revenue)}`,
    `- COGS: ${m(s.cogs)}`,
    `- Gross Profit: ${m(s.grossProfit)} (${s.grossMarginPct.toFixed(1)}% margin)`,
    `- Operating Expenses: ${m(s.expenses)} (${s.opexRatioPct.toFixed(1)}% of revenue)`,
    `- Net Profit: ${m(s.netProfit)} (${s.netMarginPct.toFixed(1)}% margin)`,
    `- VAT / Tax Collected: ${m(s.taxCollected)} | Avg Invoice: ${m(s.avgInvoice)}`,
    ...(s.projectedRevenue3M !== null && s.projectedNet3M !== null
      ? [`- 3-Month Forecast: Revenue ${m(s.projectedRevenue3M)} | Net ${m(s.projectedNet3M)}`]
      : []),
    '',
    ...(s.latestSaleDate && s.latestDateSales.length > 0
      ? [
          `MOST RECENT DATE SALES (${s.latestSaleDate})`,
          ...s.latestDateSales.map(
            (row) =>
              `- ${row.invoiceNo} | ${row.itemDescription} (${row.quantity} qty) | ${row.customerName} | ${row.status}: ${m(row.total)}`
          ),
          `- Total (${s.latestDateSales.length} sale${s.latestDateSales.length === 1 ? '' : 's'}): ${m(s.latestDateSalesTotal)} (Paid: ${m(s.latestDateSalesPaidTotal)})`,
          '',
        ]
      : []),
    'CASH, RECEIVABLES & CREDIT',
    `- Cash Revenue (Sale-Date Paid + Debt Repaid − Refunds): ${m(s.revenue)}`,
    `- Full Sales Value (Recorded): ${m(s.fullSalesValue)} (${s.collectionRatePct.toFixed(1)}% paid on sale date)`,
    `- Debt Repayments Received (counted as revenue on payment date): ${m(s.debtRepaymentsReceived)}`,
    `- Credit Given (Unpaid at Sale): ${m(s.creditGiven)}`,
    `- Outstanding Debts (Collectible): ${m(s.outstandingDebts)} (${s.overdueCreditCount} overdue: ${m(s.overdueCreditBalance)})`,
    ...(s.writtenOffDebts > 0 ? [`- Written-Off Debts (excluded from revenue & debts): ${m(s.writtenOffDebts)}`] : []),
    `- Initial Opening Cash${s.openingCashDate ? ` (${s.openingCashDate})` : ''}: ${m(s.openingCashBalance)}`,
    ...(s.cashAtHandCapitalIn > 0
      ? [`- Capital Injections (as of ${s.cashAtHandDate || 'Latest Day'}): ${m(s.cashAtHandCapitalIn)} (${s.cashAtHandCapitalInCount} entr${s.cashAtHandCapitalInCount === 1 ? 'y' : 'ies'})`]
      : []),
    `- Opening Cash for ${s.cashAtHandDate || 'Latest Day'} (${s.previousCashDate ? `carried from ${s.previousCashDate}` : 'initial balance'}): ${m(s.openingCashForDay)}`,
    `- Cash at Hand (${s.cashAtHandDate || 'Latest Day'}): ${m(s.cashAtHand)} [Opening ${m(s.openingCashForDay)} + Day Collected ${m(s.dayCashCollected)}${s.cashAtHandCapitalInOnDate > 0 ? ` (incl. ${m(s.cashAtHandCapitalInOnDate)} capital)` : ''} − Day Paid Exp ${m(s.dayPaidExpenses)} − Day Stock/PO ${m(s.dayStockOutflow)}]`,
    `- Pending Invoices: ${m(s.pendingRevenue)} | Overdue Invoices: ${m(s.overdueRevenue)}`,
    `- Net Accounts & Till Balance: ${m(s.netCashBalance)}`,
    `- DSO: ${s.dsoDays !== null ? `${s.dsoDays.toFixed(0)} days` : 'N/A'}`,
    '',
    'INVENTORY & PROCUREMENT',
    `- Cost of Goods Left in Store: ${m(s.stockLeftValue)} (Retail value: ${m(s.stockLeftRetailValue)})`,
    `- Cumulative Stock Purchases / Opening Inventory (as of ${s.cashAtHandStockDate || 'none'}): ${m(s.cashAtHandStockTotal)} (POs ${m(s.cashAtHandPurchaseTotal)} + Unlinked Opening Inv ${m(s.cashAtHandInventoryValue)})`,
    `- Total Stock Value (Stocked): ${m(s.stockValue)} (${s.skuCount} SKUs, ${s.lowOrOutStockCount} low/out)`,
    `- Units Stocked / Sold / Left: ${s.totalUnitsStocked.toLocaleString()} / ${s.totalUnitsSold.toLocaleString()} / ${s.totalUnitsLeft.toLocaleString()} (${s.overallSellThroughPct.toFixed(1)}% sell-through)`,
    `- Received Purchases: ${m(s.receivedPurchasesTotal)} | Ordered: ${m(s.orderedPurchasesTotal)}`,
    `- Inventory Turnover: ${s.inventoryTurnover !== null ? `${s.inventoryTurnover.toFixed(2)}x` : 'N/A'}`,
    '',
    'POS, EFRIS & WALLETS',
    `- POS Receipts: ${s.posReceiptCount} | Volume: ${m(s.posVolume)}`,
    `- EFRIS Fiscalized: ${s.efrisFiscalizedCount} (${s.efrisFiscalizedRatePct.toFixed(1)}%) | MoMo Confirmed: ${m(s.momoVolume)}`,
    '',
    'CUSTOMERS, TEAM & INTEGRITY',
    `- Customers: ${s.activeCustomers}/${s.totalCustomers} active | Key Accounts: ${s.keyAccountCount} | At Risk: ${s.atRiskCustomerCount}`,
    `- Customer Concentration: Top-3 ${s.top3CustomerSharePct.toFixed(1)}% (${s.concentrationLevel}, HHI ${Math.round(s.hhi)})`,
    `- Staff: ${s.activeStaffCount}/${s.totalStaffCount} active | Est. Monthly Payroll: ${m(s.monthlyPayroll)}`,
    `- Audit Checks: ${s.auditPassed}/${s.auditTotal} passed (${s.auditCritical} critical, ${s.auditWarnings} warnings) | Pending Automations: ${s.pendingAutomations}`,
    ...(s.yearReport
      ? [
          '',
          `FINANCIAL YEAR ROLL-FORWARD (FY ${s.yearReport.year} · ${s.yearReport.periodStart} to ${s.yearReport.periodEnd} EAT)`,
          `- Period Type: ${s.yearReport.isYtd ? 'Year-to-Date (1 Jan to Today EAT)' : 'Full Financial Year (1 Jan to 31 Dec EAT)'}`,
          `- Opening Stock (1 Jan, at cost): ${m(s.yearReport.openingStockValue)} (${s.yearReport.openingStockUnits.toLocaleString()} units) — excluded from new purchases/revenue/profit`,
          `- Closing Stock (${s.yearReport.periodEnd}, at cost): ${m(s.yearReport.closingStockValue)} (${s.yearReport.closingStockUnits.toLocaleString()} units)`,
          `- Opening Cash at Hand (1 Jan): ${m(s.yearReport.openingCashAtHand)} — excluded from new revenue/profit`,
          `- Closing Cash at Hand (${s.yearReport.periodEnd}): ${m(s.yearReport.closingCashAtHand)}`,
          `- Prior-Year Debt Collected (INCLUDED in FY ${s.yearReport.year} revenue & proportional COGS): ${m(s.yearReport.priorYearDebtCollected)}`,
          `- Credit Given (Unpaid on FY ${s.yearReport.year} sales): ${m(s.yearReport.creditGiven)}`,
          `- Outstanding Customer Debts (carried visible, excl. write-offs): ${m(s.yearReport.unpaidCustomerDebts)}`,
          ...(s.yearReport.writtenOffDebts > 0 ? [`- Written-Off Debts (excluded from revenue & debts): ${m(s.yearReport.writtenOffDebts)}`] : []),
          `- Unpaid Supplier Balances (carried visible): ${m(s.yearReport.supplierBalances)}`,
          '',
          `MONTHLY P&L (FY ${s.yearReport.year} · JAN–DEC EAT)`,
          ...s.yearReport.months.map(
            (row) =>
              `- ${row.label}: Rev ${m(row.revenue)} | COGS ${m(row.cogs)} | GP ${m(row.grossProfit)} (${row.grossMarginPct.toFixed(1)}%) | Exp ${m(row.expenses)} | Net ${m(row.netProfit)} (${row.netMarginPct.toFixed(1)}%)`
          ),
          `- ${s.yearReport.isYtd ? 'YTD TOTAL' : 'FULL YEAR TOTAL'}: Rev ${m(s.yearReport.revenue)} | COGS ${m(s.yearReport.cogs)} | GP ${m(s.yearReport.grossProfit)} (${s.yearReport.grossMarginPct.toFixed(1)}%) | Exp ${m(s.yearReport.expenses)} | Net ${m(s.yearReport.netProfit)} (${s.yearReport.netMarginPct.toFixed(1)}%)`,
          ...(s.yearReport.expenseCategoryMatrix.length > 0
            ? [
                '',
                `EXPENSE BREAKDOWN BY CATEGORY (FY ${s.yearReport.year})`,
                ...s.yearReport.expenseCategoryMatrix.map(
                  (c) => `- ${c.category}: ${m(c.total)} (${c.percentage.toFixed(1)}%) | ${c.monthly.map((v, i) => `${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][i]}:${Math.round(v)}`).join(' ')}`
                ),
              ]
            : []),
        ]
      : monthlyRows.length > 0
        ? [
            '',
            'GROSS PROFIT & NET PROFIT BY MONTH',
            ...monthlyRows.map(
              (r) =>
                `- ${r.label}: Rev ${m(r.revenue)} | COGS ${m(r.cogs)} | GP ${m(r.grossProfit)} (${r.grossMarginPct.toFixed(1)}%) | Exp ${m(r.expenses)} | Net ${m(r.netProfit)} (${r.netMarginPct.toFixed(1)}%)`
            ),
            `- Monthly Avg (${monthlyRows.length} mo): GP ${m(
              monthlyRows.reduce((sum, r) => sum + r.grossProfit, 0) / monthlyRows.length
            )} | Net ${m(
              monthlyRows.reduce((sum, r) => sum + r.netProfit, 0) / monthlyRows.length
            )}`,
            '',
            'MONTHLY KPI BREAKDOWN',
            ...monthlyRows.map(
              (r) =>
                `- ${r.label} (${r.invoiceCount} inv): Rev ${m(r.revenue)} | Paid ${m(r.paidRevenue)} | GP ${m(r.grossProfit)} (${r.grossMarginPct.toFixed(1)}%) | Exp ${m(r.expenses)} | Net ${m(r.netProfit)} | Cash at Hand ${m(r.cashAtHand)}`
            ),
          ]
        : []),
    ...(dailyRows.length > 0
      ? [
          '',
          'DAILY KPI BREAKDOWN',
          ...dailyRows.map(
            (r) =>
              `- ${r.date} (${r.invoiceCount} inv): Open ${m(r.openingCashForDay)}${r.previousCashDate ? ` (from ${r.previousCashDate})` : ' (initial)'} | Day Collected ${m(r.dayCashCollected)} | Day Paid Exp ${m(r.dayPaidExpenses)} | Day Stock/PO ${m(r.dayStockOutflow)} | Closing Cash ${m(r.cashAtHand)} | Rev ${m(r.revenue)} | GP ${m(r.grossProfit)} | Net ${m(r.netProfit)}`
          ),
        ]
      : []),
    ...(dateSnapshot
      ? [
          '',
          `DAILY SUMMARY (${dateSnapshot.date} ONLY)`,
          `- Daily Revenue (${dateSnapshot.date} only): ${m(dateSnapshot.revenue)} (${dateSnapshot.invoiceCount} sale${dateSnapshot.invoiceCount === 1 ? '' : 's'}, ${m(dateSnapshot.paidRevenue)} paid)`,
          `- Daily Gross Profit (${dateSnapshot.date} only): ${m(dateSnapshot.grossProfit)} (${dateSnapshot.grossMarginPct.toFixed(1)}% margin, COGS ${m(dateSnapshot.cogs)})`,
          `- Daily Expenses (${dateSnapshot.date} only): ${m(dateSnapshot.expenses)} (${dateSnapshot.expenseCount} entr${dateSnapshot.expenseCount === 1 ? 'y' : 'ies'}, Paid ${m(dateSnapshot.dayPaidExpenses)})`,
          `- Daily Net Profit (${dateSnapshot.date} only): ${m(dateSnapshot.netProfit)} (${dateSnapshot.netMarginPct.toFixed(1)}% margin)`,
          '',
          `SELECTED DATE SNAPSHOT (AS OF ${dateSnapshot.date})`,
          `- Total Revenue (as of ${dateSnapshot.date}): ${m(dateSnapshot.revenueAsOfDate)} (${dateSnapshot.invoiceCountAsOfDate} inv, ${m(dateSnapshot.paidRevenueAsOfDate)} paid · on day: ${m(dateSnapshot.revenue)})`,
          `- Gross Profit (as of ${dateSnapshot.date}): ${m(dateSnapshot.grossProfitAsOfDate)} (${dateSnapshot.grossMarginAsOfDatePct.toFixed(1)}% margin, COGS ${m(dateSnapshot.cogsAsOfDate)} · on day: ${m(dateSnapshot.grossProfit)})`,
          `- Net Profit (as of ${dateSnapshot.date}): ${m(dateSnapshot.netProfitAsOfDate)} (${dateSnapshot.netMarginAsOfDatePct.toFixed(1)}% margin, Expenses ${m(dateSnapshot.expensesAsOfDate)} · on day: ${m(dateSnapshot.netProfit)})`,
          `- Cost of Goods Left in Store (as of ${dateSnapshot.date}): ${m(dateSnapshot.stockLeftValue)} (${dateSnapshot.unitsLeft.toLocaleString()} units left)`,
          `Executive Takeaways (${dateSnapshot.date} only):`,
          ...dateSnapshot.highlights.map((h) => `• ${h}`),
        ]
      : []),
    '',
    'KEY TAKEAWAYS',
    ...s.highlights.map((h) => `• ${h}`),
  ];
  return lines.join('\n');
}

function csvCell(val: string | number): string {
  const str = String(val ?? '');
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export function downloadKpiSummaryCsv(
  s: WorkbookKpiSummary,
  monthlyRows: MonthlyKpiRow[] = [],
  monthSlug?: string,
  dailyRows: DailyKpiRow[] = [],
  dateSnapshot?: SelectedDateKpiSnapshot | null
): string {
  const rows: (string | number)[][] = [
    ['Section', 'Metric', 'Value', 'Notes'],
    ['Overview', 'Business Name', s.businessName, s.locationLabel],
    ['Overview', 'Scope', monthSlug && monthSlug !== 'all' ? formatMonthLabel(monthSlug) : 'All Months', s.periodLabel],
    ['Overview', 'Records', s.totalRecords, ''],
    ['Overview', 'Currency', s.currency, ''],
    ['Profitability', 'Total Revenue', s.revenue.toFixed(2), `${s.sheetRows[0]?.records ?? 0} invoices`],
    ['Profitability', 'COGS', s.cogs.toFixed(2), ''],
    ['Profitability', 'Gross Profit', s.grossProfit.toFixed(2), `${s.grossMarginPct.toFixed(1)}% margin`],
    ['Profitability', 'Operating Expenses', s.expenses.toFixed(2), `${s.opexRatioPct.toFixed(1)}% OpEx ratio`],
    ['Profitability', 'Net Profit', s.netProfit.toFixed(2), `${s.netMarginPct.toFixed(1)}% net margin`],
    ['Profitability', 'VAT / Tax Collected', s.taxCollected.toFixed(2), ''],
    ['Profitability', 'Average Invoice', s.avgInvoice.toFixed(2), ''],
    ...(s.latestSaleDate && s.latestDateSales.length > 0
      ? [
          ['Most Recent Sales', 'Most Recent Sale Date', s.latestSaleDate, `${s.latestDateSales.length} sale${s.latestDateSales.length === 1 ? '' : 's'}`],
          ...s.latestDateSales.map((row) => [
            'Most Recent Sales',
            `${row.invoiceNo} — ${row.itemDescription}`,
            row.total.toFixed(2),
            `${row.customerName} | Qty ${row.quantity} | ${row.paymentMethod} | ${row.status}`,
          ]),
          ['Most Recent Sales', `Total (${s.latestSaleDate})`, s.latestDateSalesTotal.toFixed(2), `Paid: ${s.latestDateSalesPaidTotal.toFixed(2)}`],
        ]
      : []),
    ['Cash & Credit', 'Paid Revenue', s.paidRevenue.toFixed(2), `${s.collectionRatePct.toFixed(1)}% collection rate`],
    ['Cash & Credit', `Initial Opening Cash Balance${s.openingCashDate ? ` (${s.openingCashDate})` : ''}`, s.openingCashBalance.toFixed(2), 'Start-of-business opening cash'],
    ['Cash & Credit', `Opening Cash for ${s.cashAtHandDate || 'Latest Day'}`, s.openingCashForDay.toFixed(2), s.previousCashDate ? `Carried forward from ${s.previousCashDate} closing` : 'From initial opening cash'],
    ['Cash & Credit', `Cash Collected as of (${s.cashAtHandDate || 'Latest Day'})`, s.cashAtHandTotalCashCollected.toFixed(2), `${s.cashAtHandPaidSalesCount} paid sales (${s.cashAtHandPaidRevenue.toFixed(2)}) + ${s.cashAtHandCreditRepaymentCount} credit repayments (${s.cashAtHandCreditRepayments.toFixed(2)}) + ${s.cashAtHandCapitalInCount} capital in (${s.cashAtHandCapitalIn.toFixed(2)})`],
    ['Cash & Credit', `Cumulative Stock Purchases / Opening Inv (as of ${s.cashAtHandStockDate || 'none'})`, s.cashAtHandStockTotal.toFixed(2), `${s.cashAtHandPurchaseCount} received PO (${s.cashAtHandPurchaseTotal.toFixed(2)}) + ${s.cashAtHandInventoryCount} unlinked opening inv (${s.cashAtHandInventoryValue.toFixed(2)})`],
    ['Cash & Credit', `Cumulative Paid Expenses (as of ${s.cashAtHandExpenseDate || 'none'})`, s.cashAtHandExpenseTotal.toFixed(2), `${s.cashAtHandExpenseCount} paid entries${s.cashAtHandUnpaidExpensesExcluded > 0 ? ` | Excludes ${s.cashAtHandUnpaidExpensesExcluded.toFixed(2)} unpaid/scheduled` : ''}`],
    ['Cash & Credit', `Closing Cash at Hand (${s.cashAtHandDate || 'Latest Day'})`, s.cashAtHand.toFixed(2), `Opening ${s.openingCashForDay.toFixed(2)} + Day collected ${s.dayCashCollected.toFixed(2)} - Day paid exp ${s.dayPaidExpenses.toFixed(2)} - Day stock/PO ${s.dayStockOutflow.toFixed(2)}`],
    ['Cash & Credit', 'Pending Invoices', s.pendingRevenue.toFixed(2), ''],
    ['Cash & Credit', 'Overdue Invoices', s.overdueRevenue.toFixed(2), ''],
    ['Cash & Credit', 'Open Credit Balance', s.openCreditBalance.toFixed(2), `${s.overdueCreditCount} overdue`],
    ['Cash & Credit', 'Net Accounts & Till Balance', s.netCashBalance.toFixed(2), ''],
    ['Cash & Credit', 'DSO (Days)', s.dsoDays !== null ? s.dsoDays.toFixed(1) : 'N/A', ''],
    ['Inventory', 'Cost of Goods Left in Store', s.stockLeftValue.toFixed(2), `${s.totalUnitsLeft} units remaining`],
    ['Inventory', 'Value of Stock Left (Retail)', s.stockLeftRetailValue.toFixed(2), 'Remaining units at selling price'],
    ['Inventory', 'Total Stock Value (Stocked)', s.stockValue.toFixed(2), `${s.skuCount} SKUs`],
    ['Inventory', 'Units Stocked', s.totalUnitsStocked, ''],
    ['Inventory', 'Units Sold', s.totalUnitsSold, `${s.overallSellThroughPct.toFixed(1)}% sell-through`],
    ['Inventory', 'Units Left in Stock', s.totalUnitsLeft, `${s.lowOrOutStockCount} low/out of stock`],
    ['Inventory', 'Inventory Turnover', s.inventoryTurnover !== null ? s.inventoryTurnover.toFixed(2) : 'N/A', ''],
    ['Procurement', 'Received Purchases', s.receivedPurchasesTotal.toFixed(2), ''],
    ['Procurement', 'Ordered Purchases', s.orderedPurchasesTotal.toFixed(2), ''],
    ['POS & EFRIS', 'POS Receipts', s.posReceiptCount, `${s.efrisFiscalizedRatePct.toFixed(1)}% fiscalized`],
    ['POS & EFRIS', 'POS Volume', s.posVolume.toFixed(2), `MoMo confirmed: ${s.momoVolume.toFixed(2)}`],
    ['Customers', 'Active Customers', s.activeCustomers, `of ${s.totalCustomers} total`],
    ['Customers', 'Top-3 Concentration %', s.top3CustomerSharePct.toFixed(1), `${s.concentrationLevel} (HHI ${Math.round(s.hhi)})`],
    ['Team', 'Active Staff', s.activeStaffCount, `of ${s.totalStaffCount} total`],
    ['Team', 'Est. Monthly Payroll', s.monthlyPayroll.toFixed(2), ''],
    ['Audit', 'Checks Passed', `${s.auditPassed}/${s.auditTotal}`, `${s.auditCritical} critical, ${s.auditWarnings} warnings`],
    ...(s.yearReport
      ? [
          ['Year Roll-Forward', `Financial Year (EAT)`, `FY ${s.yearReport.year}`, `${s.yearReport.periodStart} to ${s.yearReport.periodEnd} (${s.yearReport.isYtd ? 'YTD' : 'Full Year'})`],
          ['Year Roll-Forward', 'Opening Stock (1 Jan, at cost)', s.yearReport.openingStockValue.toFixed(2), `${s.yearReport.openingStockUnits} units carried from prior 31 Dec (not new purchase/revenue)`],
          ['Year Roll-Forward', `Closing Stock (${s.yearReport.periodEnd}, at cost)`, s.yearReport.closingStockValue.toFixed(2), `${s.yearReport.closingStockUnits} units`],
          ['Year Roll-Forward', 'Opening Cash at Hand (1 Jan)', s.yearReport.openingCashAtHand.toFixed(2), 'Carried from prior 31 Dec (not new revenue/profit)'],
          ['Year Roll-Forward', `Closing Cash at Hand (${s.yearReport.periodEnd})`, s.yearReport.closingCashAtHand.toFixed(2), ''],
          ['Year Roll-Forward', 'Prior-Year Debt Collected (Included in Revenue)', s.yearReport.priorYearDebtCollected.toFixed(2), 'Counted as revenue & proportional COGS in year received'],
          ['Year Roll-Forward', 'Credit Given (Unpaid at Sale)', s.yearReport.creditGiven.toFixed(2), 'Unpaid portion of sales dated in this year'],
          ['Year Roll-Forward', 'Outstanding Customer Debts', s.yearReport.unpaidCustomerDebts.toFixed(2), `${s.yearReport.unpaidCustomerDebtItems.length} collectible open items (excl. write-offs)`],
          ['Year Roll-Forward', 'Written-Off Debts', s.yearReport.writtenOffDebts.toFixed(2), 'Excluded from revenue and outstanding debts'],
          ['Year Roll-Forward', 'Unpaid Supplier Balances', s.yearReport.supplierBalances.toFixed(2), `${s.yearReport.supplierBalanceItems.length} ordered POs`],
          ...s.yearReport.months.map((row) => [
            `FY ${s.yearReport!.year} Monthly P&L`,
            row.label,
            row.netProfit.toFixed(2),
            `Rev ${row.revenue.toFixed(2)} | COGS ${row.cogs.toFixed(2)} | GP ${row.grossProfit.toFixed(2)} | Exp ${row.expenses.toFixed(2)}`,
          ]),
          [
            `FY ${s.yearReport.year} Monthly P&L`,
            s.yearReport.isYtd ? 'YTD Total (1 Jan – Today EAT)' : 'Full Year Total',
            s.yearReport.netProfit.toFixed(2),
            `Rev ${s.yearReport.revenue.toFixed(2)} | COGS ${s.yearReport.cogs.toFixed(2)} | GP ${s.yearReport.grossProfit.toFixed(2)} | Exp ${s.yearReport.expenses.toFixed(2)}`,
          ],
          ...s.yearReport.expenseCategoryMatrix.map((c) => [
            `FY ${s.yearReport!.year} Expense Categories`,
            c.category,
            c.total.toFixed(2),
            `${c.percentage.toFixed(1)}% | ${c.monthly.map((v, i) => `${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][i]}:${v.toFixed(2)}`).join(' ')}`,
          ]),
          ...s.yearReport.closingStockItems.map((it) => [
            `FY ${s.yearReport!.year} Closing Stock`,
            `${it.sku} — ${it.name}`,
            it.costValue.toFixed(2),
            `Qty ${it.quantity} ${it.unit} @ ${it.unitCost.toFixed(2)}`,
          ]),
        ]
      : monthlyRows.length > 0
        ? monthlyRows.flatMap((r) => [
            ['Monthly Breakdown', `${r.label} — Revenue`, r.revenue.toFixed(2), `${r.invoiceCount} invoices | Paid ${r.paidRevenue.toFixed(2)} (${r.collectionRatePct.toFixed(1)}%)`],
            ['Monthly Breakdown', `${r.label} — Gross Profit`, r.grossProfit.toFixed(2), `${r.grossMarginPct.toFixed(1)}% margin | COGS ${r.cogs.toFixed(2)}`],
            ['Monthly Breakdown', `${r.label} — Expenses`, r.expenses.toFixed(2), `Purchases received ${r.receivedPurchases.toFixed(2)}`],
            ['Monthly Breakdown', `${r.label} — Net Profit`, r.netProfit.toFixed(2), `${r.netMarginPct.toFixed(1)}% margin | Cash at Hand ${r.cashAtHand.toFixed(2)}`],
          ])
        : []),
    ...(dailyRows.length > 0
      ? dailyRows.flatMap((r) => [
          ['Daily Breakdown', `${r.date} — Revenue`, r.revenue.toFixed(2), `${r.invoiceCount} invoices | Paid on day ${r.paidRevenue.toFixed(2)} | Paid to date ${r.cashAtHandPaidRevenue.toFixed(2)}`],
          ['Daily Breakdown', `${r.date} — Gross Profit`, r.grossProfit.toFixed(2), `${r.grossMarginPct.toFixed(1)}% margin | COGS ${r.cogs.toFixed(2)}`],
          ['Daily Breakdown', `${r.date} — Expenses`, r.expenses.toFixed(2), `Day purchases received ${r.receivedPurchases.toFixed(2)} | Net ${r.netProfit.toFixed(2)}`],
          ['Daily Breakdown', `${r.date} — Opening Cash`, r.openingCashForDay.toFixed(2), r.previousCashDate ? `Carried from ${r.previousCashDate} closing` : 'Initial opening cash'],
          ['Daily Breakdown', `${r.date} — Closing Cash at Hand`, r.cashAtHand.toFixed(2), `Open ${r.openingCashForDay.toFixed(2)} + Day collected ${r.dayCashCollected.toFixed(2)} - Day paid exp ${r.dayPaidExpenses.toFixed(2)} - Day stock/PO ${r.dayStockOutflow.toFixed(2)}`],
        ])
      : []),
    ...(dateSnapshot
      ? [
          ['Daily Summary (Selected Date Only)', `${dateSnapshot.date} — Daily Revenue`, dateSnapshot.revenue.toFixed(2), `${dateSnapshot.invoiceCount} sales | Paid ${dateSnapshot.paidRevenue.toFixed(2)} (${dateSnapshot.collectionRatePct.toFixed(1)}%)`],
          ['Daily Summary (Selected Date Only)', `${dateSnapshot.date} — Daily Gross Profit`, dateSnapshot.grossProfit.toFixed(2), `${dateSnapshot.grossMarginPct.toFixed(1)}% margin | COGS ${dateSnapshot.cogs.toFixed(2)}`],
          ['Daily Summary (Selected Date Only)', `${dateSnapshot.date} — Daily Expenses`, dateSnapshot.expenses.toFixed(2), `${dateSnapshot.expenseCount} entries | Paid ${dateSnapshot.dayPaidExpenses.toFixed(2)}`],
          ['Daily Summary (Selected Date Only)', `${dateSnapshot.date} — Daily Net Profit`, dateSnapshot.netProfit.toFixed(2), `${dateSnapshot.netMarginPct.toFixed(1)}% margin`],
          ['Selected Date (As Of)', `${dateSnapshot.date} — Total Revenue (as of date)`, dateSnapshot.revenueAsOfDate.toFixed(2), `${dateSnapshot.invoiceCountAsOfDate} invoices | Paid ${dateSnapshot.paidRevenueAsOfDate.toFixed(2)} | On day ${dateSnapshot.revenue.toFixed(2)}`],
          ['Selected Date (As Of)', `${dateSnapshot.date} — Gross Profit (as of date)`, dateSnapshot.grossProfitAsOfDate.toFixed(2), `${dateSnapshot.grossMarginAsOfDatePct.toFixed(1)}% margin | COGS ${dateSnapshot.cogsAsOfDate.toFixed(2)} | On day ${dateSnapshot.grossProfit.toFixed(2)}`],
          ['Selected Date (As Of)', `${dateSnapshot.date} — Net Profit (as of date)`, dateSnapshot.netProfitAsOfDate.toFixed(2), `${dateSnapshot.netMarginAsOfDatePct.toFixed(1)}% margin | Expenses ${dateSnapshot.expensesAsOfDate.toFixed(2)} | On day ${dateSnapshot.netProfit.toFixed(2)}`],
          ['Selected Date (As Of)', `${dateSnapshot.date} — Cost of Goods Left in Store`, dateSnapshot.stockLeftValue.toFixed(2), `${dateSnapshot.unitsLeft} units left as of ${dateSnapshot.date}`],
        ]
      : []),
  ];

  const csv = rows.map((r) => r.map(csvCell).join(',')).join('\n');
  const slug = s.businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'workbook';
  const datePart = localISODate(s.generatedAt);
  const scopePart = monthSlug && monthSlug !== 'all' ? `${monthSlug}-` : 'all-months-';
  const filename = `${slug}-kpi-summary-${scopePart}${datePart}.csv`;
  triggerCsvDownload(filename, csv);
  return filename;
}

export function formatSelectedDateKpiText(
  businessName: string,
  currency: CurrencyCode,
  s: SelectedDateKpiSnapshot,
  dayExpenses: WorkbookData['expenses'] = [],
  dayPurchases: WorkbookData['purchases'] = []
): string {
  const m = (v: number) => formatMoney(v, currency);
  const receivedOnDay = dayPurchases.filter((p) => p.status === 'Received');
  const receivedTotalOnDay = receivedOnDay.reduce((sum, p) => sum + (Number(p.totalCost) || 0), 0);
  return [
    `${businessName} — KPI Summary for ${s.date}`,
    '',
    `DAILY SUMMARY (${s.date} ONLY)`,
    `- Daily Revenue (${s.date} only): ${m(s.revenue)} (${s.invoiceCount} sale${s.invoiceCount === 1 ? '' : 's'}, ${m(s.paidRevenue)} paid, ${s.collectionRatePct.toFixed(1)}% collection)`,
    `- Daily Gross Profit (${s.date} only): ${m(s.grossProfit)} (${s.grossMarginPct.toFixed(1)}% margin, COGS ${m(s.cogs)})`,
    `- Daily Expenses (${s.date} only): ${m(s.expenses)} (${s.expenseCount} entr${s.expenseCount === 1 ? 'y' : 'ies'}, Paid ${m(s.dayPaidExpenses)})`,
    `- Daily Net Profit (${s.date} only): ${m(s.netProfit)} (${s.netMarginPct.toFixed(1)}% margin)`,
    '',
    `AS OF ${s.date}`,
    `- Total Revenue (as of ${s.date}): ${m(s.revenueAsOfDate)} (${s.invoiceCountAsOfDate} inv, ${s.collectionRateAsOfDatePct.toFixed(1)}% paid | On day: ${m(s.revenue)})`,
    `- Gross Profit (as of ${s.date}): ${m(s.grossProfitAsOfDate)} (${s.grossMarginAsOfDatePct.toFixed(1)}% margin, COGS ${m(s.cogsAsOfDate)} | On day: ${m(s.grossProfit)})`,
    `- Net Profit (as of ${s.date}): ${m(s.netProfitAsOfDate)} (${s.netMarginAsOfDatePct.toFixed(1)}% margin, Expenses ${m(s.expensesAsOfDate)} | On day: ${m(s.netProfit)})`,
    `- Cost of Goods Left in Store (as of ${s.date}): ${m(s.stockLeftValue)} (${s.unitsLeft.toLocaleString()} units left, Retail ${m(s.stockLeftRetailValue)} | Sold on day: ${s.unitsSoldOnDate.toLocaleString()})`,
    `- Initial Opening Cash${s.openingCashDate ? ` (${s.openingCashDate})` : ''}: ${m(s.openingCashBalance)}`,
    ...(s.cashAtHandCapitalIn > 0
      ? [`- Capital Injections (as of ${s.date}): ${m(s.cashAtHandCapitalIn)} (${s.cashAtHandCapitalInCount} entr${s.cashAtHandCapitalInCount === 1 ? 'y' : 'ies'})`]
      : []),
    `- Opening Cash for ${s.date} (${s.previousCashDate ? `carried from ${s.previousCashDate} closing` : 'initial balance'}): ${m(s.openingCashForDay)}`,
    `- Closing Cash at Hand (${s.date}): ${m(s.cashAtHand)} [Opening ${m(s.openingCashForDay)} + Day Collected ${m(s.dayCashCollected)}${s.dayCapitalIn > 0 ? ` (incl. ${m(s.dayCapitalIn)} capital)` : ''} − Day Paid Exp ${m(s.dayPaidExpenses)} − Day Stock/PO ${m(s.dayStockOutflow)}]`,
    '',
    `EXPENSES RECORDED ON ${s.date}`,
    ...(dayExpenses.length > 0
      ? [
          ...dayExpenses.map(
            (e) =>
              `- ${e.refNo || '—'} | ${e.category || 'Expense'} | ${e.description || '—'} (${e.vendor || '—'}, ${e.status}): ${m(Number(e.amount) || 0)}`
          ),
          `- Total (${dayExpenses.length}): ${m(s.expenses)}`,
        ]
      : [`- No expenses recorded on ${s.date}.`]),
    '',
    `STOCK PURCHASES RECORDED ON ${s.date}`,
    ...(dayPurchases.length > 0
      ? [
          ...dayPurchases.map(
            (p) =>
              `- ${p.purchaseNo || '—'} | ${p.itemName} (Qty ${Number(p.quantity) || 0}) | ${p.supplier || '—'} | ${p.status}: ${m(Number(p.totalCost) || 0)}`
          ),
          `- Received Total (${receivedOnDay.length} PO${receivedOnDay.length === 1 ? '' : 's'}): ${m(receivedTotalOnDay)}`,
        ]
      : [`- No stock purchases recorded on ${s.date}.`]),
    '',
    `EXECUTIVE TAKEAWAYS (${s.date} ONLY)`,
    ...s.highlights.map((h) => `• ${h}`),
  ].join('\n');
}

export function downloadSelectedDateKpiCsv(
  businessName: string,
  currency: CurrencyCode,
  s: SelectedDateKpiSnapshot,
  dayExpenses: WorkbookData['expenses'] = [],
  dayPurchases: WorkbookData['purchases'] = []
): string {
  const receivedOnDay = dayPurchases.filter((p) => p.status === 'Received');
  const receivedTotalOnDay = receivedOnDay.reduce((sum, p) => sum + (Number(p.totalCost) || 0), 0);
  const rows: (string | number)[][] = [
    ['Section', 'Metric', 'Value', 'Notes'],
    ['Overview', 'Business Name', businessName, `Selected Date: ${s.date}`],
    ['Overview', 'Currency', currency, ''],
    ['As Of Date', `Total Revenue (as of ${s.date})`, s.revenueAsOfDate.toFixed(2), `${s.invoiceCountAsOfDate} invoices | ${s.collectionRateAsOfDatePct.toFixed(1)}% paid | On day: ${s.revenue.toFixed(2)}`],
    ['As Of Date', `Gross Profit (as of ${s.date})`, s.grossProfitAsOfDate.toFixed(2), `${s.grossMarginAsOfDatePct.toFixed(1)}% margin | COGS ${s.cogsAsOfDate.toFixed(2)} | On day: ${s.grossProfit.toFixed(2)}`],
    ['As Of Date', `Net Profit (as of ${s.date})`, s.netProfitAsOfDate.toFixed(2), `${s.netMarginAsOfDatePct.toFixed(1)}% margin | Expenses ${s.expensesAsOfDate.toFixed(2)} | On day: ${s.netProfit.toFixed(2)}`],
    ['As Of Date', `Cost of Goods Left in Store (as of ${s.date})`, s.stockLeftValue.toFixed(2), `${s.unitsLeft} units left | Retail ${s.stockLeftRetailValue.toFixed(2)} | Sold on day: ${s.unitsSoldOnDate}`],
    ['Cash at Hand', `Initial Opening Cash Balance${s.openingCashDate ? ` (${s.openingCashDate})` : ''}`, s.openingCashBalance.toFixed(2), 'Start-of-business opening cash'],
    ['Cash at Hand', `Opening Cash for ${s.date}`, s.openingCashForDay.toFixed(2), s.previousCashDate ? `Carried forward from ${s.previousCashDate} closing` : 'From initial opening cash'],
    ['Cash at Hand', `Day Cash Collected (${s.date})`, s.dayCashCollected.toFixed(2), `Paid sales ${s.dayPaidRevenue.toFixed(2)} + Credit repayments ${s.dayCreditRepayments.toFixed(2)} + Capital in ${s.dayCapitalIn.toFixed(2)}`],
    ['Cash at Hand', `Day Paid Expenses (${s.date})`, s.dayPaidExpenses.toFixed(2), 'Paid expenses recorded on day'],
    ['Cash at Hand', `Day Stock/PO & Opening Inv (${s.date})`, s.dayStockOutflow.toFixed(2), 'Received POs & unlinked opening inventory on day'],
    ['Cash at Hand', `Closing Cash at Hand (${s.date})`, s.cashAtHand.toFixed(2), `Open ${s.openingCashForDay.toFixed(2)} + Day collected ${s.dayCashCollected.toFixed(2)} - Day paid exp ${s.dayPaidExpenses.toFixed(2)} - Day stock/PO ${s.dayStockOutflow.toFixed(2)}`],
    ['Selected Date Only', `Revenue (${s.date})`, s.revenue.toFixed(2), `${s.invoiceCount} invoices | Paid ${s.paidRevenue.toFixed(2)}`],
    ['Selected Date Only', `Gross Profit (${s.date})`, s.grossProfit.toFixed(2), `${s.grossMarginPct.toFixed(1)}% margin | COGS ${s.cogs.toFixed(2)}`],
    ['Selected Date Only', `Expenses (${s.date})`, s.expenses.toFixed(2), `${s.expenseCount} entries`],
    ['Selected Date Only', `Net Profit (${s.date})`, s.netProfit.toFixed(2), `${s.netMarginPct.toFixed(1)}% margin`],
    ['Selected Date Only', `Received Purchases (${s.date})`, s.receivedPurchases.toFixed(2), `${s.receivedPurchaseCount} POs`],
    ...dayExpenses.map((e) => [
      `Expenses on ${s.date}`,
      `${e.refNo || '—'} — ${e.description || e.category || 'Expense'}`,
      (Number(e.amount) || 0).toFixed(2),
      `${e.category || '—'} | ${e.vendor || '—'} | ${e.status}`,
    ]),
    ['Stock Purchases On Date', `Received Spend (${s.date})`, receivedTotalOnDay.toFixed(2), `${receivedOnDay.length} received POs`],
    ...dayPurchases.map((p) => [
      `Purchases on ${s.date}`,
      `${p.purchaseNo || '—'} — ${p.itemName}`,
      (Number(p.totalCost) || 0).toFixed(2),
      `${p.supplier || '—'} | Qty ${Number(p.quantity) || 0} | ${p.status}`,
    ]),
  ];

  const csv = rows.map((r) => r.map(csvCell).join(',')).join('\n');
  const slug = businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'workbook';
  const filename = `${slug}-kpi-${s.date}.csv`;

  triggerCsvDownload(filename, csv);
  return filename;
}
