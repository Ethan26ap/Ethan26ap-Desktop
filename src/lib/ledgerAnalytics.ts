import { buildCostLookup, calculateSaleCOGS, calculateTotalCOGS } from './formatters';
import {
  buildCashMonthlyMap,
  buildCashRevenueLedger,
  computeCashPeriodMetrics,
  isSaleVoidedOrRefunded,
} from './cashRevenue';
import { deriveInventoryStatus, round2 } from './validation';
import type {
  CustomerCreditRecord,
  CustomerRecord,
  ExpenseRecord,
  InventoryItem,
  PosAccountEntry,
  PosReceipt,
  PurchaseRecord,
  SaleRecord,
  SheetId,
  SupplierRecord,
  WorkbookData,
} from '../types/workbook';

export interface CashLedgerContext {
  posReceipts?: PosReceipt[];
  posAccounts?: PosAccountEntry[];
  customerCredits?: CustomerCreditRecord[];
  startDate?: string;
  endDate?: string;
}

export interface FinancialRatios {
  /** Cash-basis revenue = money received at sale time + debt repayments received - refunds. */
  revenue: number;
  /** Full gross face value of non-voided sales (still recorded in Sales sheet). */
  fullSalesValue: number;
  /** Money received on sale dates. */
  saleDatePayments: number;
  /** Debt repayments received in period (Cash, MoMo, Bank; includes prior-year debts). */
  debtRepaymentsReceived: number;
  /** Debt repayments received in period from debts originated in an earlier year. */
  priorYearDebtRepayments: number;
  /** Refunds deducted from active sales in period. */
  refundsOut: number;
  /** Proportional COGS recognized in the same ratio as money received. */
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
  expenses: number;
  opexRatioPct: number;
  netProfit: number;
  netMarginPct: number;
  paidRevenue: number;
  pendingRevenue: number;
  overdueRevenue: number;
  /** Total credit given (unpaid portion of sales at sale date + standalone manual credits). */
  creditGiven: number;
  /** Current collectible unpaid debts (excludes paid, voided, refunded, written-off). */
  outstandingDebts: number;
  /** Written-off debts (excluded from outstandingDebts, never counted as revenue). */
  writtenOffDebts: number;
  openCreditBalance: number;
  collectionRatePct: number;
  avgInvoice: number;
  taxCollected: number;
  stockValue: number;
  inventoryTurnover: number | null;
  dsoDays: number | null;
  daySpan: number;
  invoiceCount: number;
  expenseCount: number;
}

export interface WaterfallStep {
  name: string;
  base: number;
  value: number;
  displayValue: number;
  kind: 'positive' | 'negative' | 'subtotal' | 'total';
  fill: string;
}

export interface MonthlyPLPoint {
  sortKey: string;
  month: string;
  revenue: number;
  cogs: number;
  grossProfit: number;
  expenses: number;
  net: number;
  cumulative: number;
  margin: number;
  isForecast?: boolean;
  revenueForecast?: number;
  netForecast?: number;
  revenueTrend?: number;
  netTrend?: number;
}

export interface OLSRegression {
  slope: number;
  intercept: number;
  rSquared: number;
  predict: (x: number) => number;
}

export interface ForecastSummary {
  points: MonthlyPLPoint[];
  revenueModel: OLSRegression | null;
  expenseModel: OLSRegression | null;
  netModel: OLSRegression | null;
  projectedRevenue3M: number;
  projectedNet3M: number;
  avgMonthlyRevenue: number;
  revenueCagrOrMomPct: number | null;
}

export interface ParetoSKURow {
  key: string;
  sku: string;
  itemName: string;
  category: string;
  unit: string;
  inInventory: boolean;
  qtyStocked: number;
  qtySold: number;
  qtyLeft: number;
  unitCost: number;
  sellingPrice: number;
  revenue: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
  sellThroughPct: number;
  revenueSharePct: number;
  cumulativeSharePct: number;
  abcClass: 'A' | 'B' | 'C';
}

export interface CustomerRFMRow {
  name: string;
  inDirectory: boolean;
  segment: string;
  recencyDays: number | null;
  frequency: number;
  monetary: number;
  avgOrderValue: number;
  revenueSharePct: number;
  openCredit: number;
  lastDate: string;
  tier: 'Key Account' | 'Repeat' | 'Regular' | 'At Risk' | 'New';
}

export interface ConcentrationMetrics {
  hhi: number;
  level: 'Low' | 'Moderate' | 'High';
  top1SharePct: number;
  top3SharePct: number;
  top5SharePct: number;
  activeBuyers: number;
}

export interface SupplierAnalyticsRow {
  name: string;
  inDirectory: boolean;
  poCount: number;
  skuCount: number;
  totalSpend: number;
  spendSharePct: number;
  avgUnitCost: number;
  maxCostVariancePct: number | null;
}

export interface AgingBucket {
  bucket: '0-30 Days' | '31-60 Days' | '61-90 Days' | '90+ Days';
  invoiceAmount: number;
  invoiceCount: number;
  creditAmount: number;
  creditCount: number;
  totalAmount: number;
}

export interface WeekdayPoint {
  day: string;
  order: number;
  revenue: number;
  count: number;
  avgTicket: number;
}

export type AuditSeverity = 'critical' | 'warning' | 'info';

export interface AuditFinding {
  id: string;
  severity: AuditSeverity;
  category:
    | 'Margin & Pricing'
    | 'Data Integrity'
    | 'Statistical Outlier'
    | 'Inventory Risk'
    | 'Cost Basis'
    | 'Master Data';
  sheet: SheetId;
  reference: string;
  title: string;
  detail: string;
  metric?: string;
}

export interface OutlierSummary {
  sheet: 'Sales' | 'Expenses' | 'Purchases';
  sampleSize: number;
  median: number;
  q1: number;
  q3: number;
  iqr: number;
  upperFence: number;
  outlierCount: number;
}

export interface LedgerAuditReport {
  findings: AuditFinding[];
  outlierSummaries: OutlierSummary[];
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  checksRun: number;
  checksPassed: number;
  passRatePct: number;
}

function parseIsoMs(iso: string | undefined): number | null {
  if (!iso) return null;
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

function getReferenceDateMs(data: {
  sales?: Pick<SaleRecord, 'date'>[];
  expenses?: Pick<ExpenseRecord, 'date'>[];
  purchases?: Pick<PurchaseRecord, 'date'>[];
  credits?: Pick<CustomerCreditRecord, 'date' | 'dueDate'>[];
}): number {
  const timestamps: number[] = [];
  for (const s of data.sales || []) {
    const ms = parseIsoMs(s.date);
    if (ms !== null) timestamps.push(ms);
  }
  for (const e of data.expenses || []) {
    const ms = parseIsoMs(e.date);
    if (ms !== null) timestamps.push(ms);
  }
  for (const p of data.purchases || []) {
    const ms = parseIsoMs(p.date);
    if (ms !== null) timestamps.push(ms);
  }
  for (const c of data.credits || []) {
    const ms = parseIsoMs(c.date);
    if (ms !== null) timestamps.push(ms);
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (timestamps.length === 0) return today.getTime();
  // Use the later of today or the latest ledger date so sample/future dates age logically
  const maxLedger = Math.max(...timestamps);
  return Math.max(today.getTime(), maxLedger);
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  const next = sorted[base + 1];
  return next !== undefined ? sorted[base] + rest * (next - sorted[base]) : sorted[base];
}

function computeStats(values: number[]): {
  sampleSize: number;
  median: number;
  q1: number;
  q3: number;
  iqr: number;
  upperFence: number;
  mad: number;
} {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  const n = clean.length;
  if (n === 0) {
    return { sampleSize: 0, median: 0, q1: 0, q3: 0, iqr: 0, upperFence: 0, mad: 0 };
  }
  const median = quantile(clean, 0.5);
  const q1 = quantile(clean, 0.25);
  const q3 = quantile(clean, 0.75);
  const iqr = q3 - q1;
  const absDevs = clean.map((v) => Math.abs(v - median)).sort((a, b) => a - b);
  const mad = quantile(absDevs, 0.5);
  return {
    sampleSize: n,
    median,
    q1,
    q3,
    iqr,
    upperFence: q3 + 1.5 * iqr,
    mad,
  };
}

export function computeFinancialRatios(
  data: WorkbookData,
  salesSlice: SaleRecord[] = data.sales,
  expensesSlice: ExpenseRecord[] = data.expenses,
  dateFilter?: { startDate?: string; endDate?: string; asOfDate?: string; year?: string; month?: string }
): FinancialRatios {
  const isFullSlice = salesSlice === data.sales && !dateFilter;
  const ledger = buildCashRevenueLedger(data);
  const periodMetrics = dateFilter
    ? computeCashPeriodMetrics(ledger, dateFilter)
    : isFullSlice
      ? computeCashPeriodMetrics(ledger)
      : (() => {
          // When caller passed a pre-filtered sales slice (e.g. from FinancialAnalyticsSheet),
          // build the slice ledger with matching posReceipts/posAccounts/credits if bounded by dates,
          // or aggregate breakdowns for those exact sales.
          const allowedIds = new Set(salesSlice.map((s) => s.id));
          let saleDatePayments = 0;
          let debtRepaymentsReceived = 0;
          let priorYearDebtRepaymentsReceived = 0;
          let refundsOut = 0;
          let recognizedCogs = 0;
          let fullSalesValue = 0;
          let creditGiven = 0;
          let saleCount = 0;
          for (const sb of ledger.saleBreakdowns) {
            if (!allowedIds.has(sb.saleId)) continue;
            fullSalesValue = round2(fullSalesValue + sb.fullSaleValue);
            creditGiven = round2(creditGiven + sb.creditGiven);
            saleCount += 1;
          }
          for (const ev of ledger.events) {
            if (ev.saleId && !allowedIds.has(ev.saleId)) continue;
            if (!ev.saleId && !isFullSlice) {
              // Only include unlinked repayments if their date falls within slice bounds
              const dates = salesSlice.map((s) => (s.date || '').slice(0, 10)).filter(Boolean).sort();
              if (dates.length > 0 && (ev.date < dates[0] || ev.date > dates[dates.length - 1])) {
                continue;
              }
            }
            recognizedCogs = round2(recognizedCogs + ev.cogs);
            if (ev.type === 'sale_payment') saleDatePayments = round2(saleDatePayments + ev.revenue);
            else if (ev.type === 'credit_repayment') {
              debtRepaymentsReceived = round2(debtRepaymentsReceived + ev.revenue);
              if (ev.isPriorYearDebt) {
                priorYearDebtRepaymentsReceived = round2(priorYearDebtRepaymentsReceived + ev.revenue);
              }
            } else if (ev.type === 'refund') refundsOut = round2(refundsOut + Math.abs(ev.revenue));
          }
          const cashRevenue = round2(saleDatePayments + debtRepaymentsReceived - refundsOut);
          const grossProfit = round2(cashRevenue - recognizedCogs);
          return {
            cashRevenue,
            fullSalesValue,
            saleDatePayments,
            debtRepaymentsReceived,
            priorYearDebtRepaymentsReceived,
            refundsOut,
            recognizedCogs,
            grossProfit,
            grossMarginPct: cashRevenue > 0 ? (grossProfit / cashRevenue) * 100 : 0,
            creditGiven,
            outstandingDebts: ledger.totalOutstandingDebts,
            writtenOffDebts: ledger.totalWrittenOffDebts,
            collectionRatioPct: fullSalesValue > 0 ? (saleDatePayments / fullSalesValue) * 100 : 0,
            saleCount,
            eventCount: 0,
          };
        })();

  const revenue = periodMetrics.cashRevenue;
  const fullSalesValue = periodMetrics.fullSalesValue;
  const cogs = periodMetrics.recognizedCogs;
  const paidRevenue = revenue;

  // Remaining unpaid balances split by Pending vs Overdue across sales in slice (non-voided, non-written-off)
  const sliceIds = new Set(salesSlice.map((s) => s.id));
  let pendingRevenue = 0;
  let overdueRevenue = 0;
  for (const s of salesSlice) {
    const bd = ledger.saleBreakdownById.get(s.id);
    if (!bd || bd.isVoidedOrRefunded || bd.isWrittenOff) continue;
    const unpaid = Math.max(0, round2(bd.fullSaleValue - bd.paidAtSale - bd.repaymentsReceived));
    if (unpaid <= 0.01) continue;
    if (s.status === 'Overdue') overdueRevenue = round2(overdueRevenue + unpaid);
    else pendingRevenue = round2(pendingRevenue + unpaid);
  }
  // If a dateFilter was provided, ensure pending/overdue reflect that window
  if (dateFilter && salesSlice === data.sales) {
    pendingRevenue = 0;
    overdueRevenue = 0;
    for (const d of ledger.outstandingDebtItems) {
      if (dateFilter.endDate && d.date && d.date > dateFilter.endDate) continue;
      if (d.isOverdue) overdueRevenue = round2(overdueRevenue + d.balance);
      else pendingRevenue = round2(pendingRevenue + d.balance);
    }
  }
  void sliceIds;

  const openCreditBalance = periodMetrics.outstandingDebts;
  const taxCollected = salesSlice.reduce((sum, s) => {
    const bd = ledger.saleBreakdownById.get(s.id);
    if (!bd) return sum;
    const ratio = bd.fullSaleValue > 0 ? Math.min(1, bd.totalRecognizedRevenue / bd.fullSaleValue) : 0;
    return sum + (Number(s.taxAmount) || 0) * ratio;
  }, 0);
  const expenses = expensesSlice.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const grossProfit = round2(revenue - cogs);
  const netProfit = round2(revenue - cogs - expenses);
  const grossMarginPct = revenue > 0 ? (grossProfit / revenue) * 100 : 0;
  const netMarginPct = revenue > 0 ? (netProfit / revenue) * 100 : 0;
  const opexRatioPct = revenue > 0 ? (expenses / revenue) * 100 : 0;
  const collectionRatePct = fullSalesValue > 0 ? (periodMetrics.saleDatePayments / fullSalesValue) * 100 : (revenue > 0 ? 100 : 0);
  const activeCount = periodMetrics.saleCount;
  const avgInvoice = activeCount > 0 ? fullSalesValue / activeCount : 0;
  const stockValue = data.inventory.reduce((sum, i) => {
    const stored = Number(i.stockValue);
    if (Number.isFinite(stored) && stored > 0) return sum + stored;
    return sum + Math.max(0, Number(i.quantity) || 0) * Math.max(0, Number(i.unitCost) || 0);
  }, 0);

  const saleTimes = salesSlice
    .map((s) => parseIsoMs(s.date))
    .filter((ms): ms is number => ms !== null);
  const daySpan =
    saleTimes.length >= 2
      ? Math.max(1, Math.round((Math.max(...saleTimes) - Math.min(...saleTimes)) / 86400000) + 1)
      : 30;

  const receivables = periodMetrics.outstandingDebts;
  const dsoDays = fullSalesValue > 0 ? (receivables / fullSalesValue) * Math.max(daySpan, 30) : null;
  const annualizedCogs = daySpan > 0 ? (cogs / Math.max(daySpan, 30)) * 365 : 0;
  const inventoryTurnover = stockValue > 0 && cogs > 0 ? annualizedCogs / stockValue : null;

  return {
    revenue,
    fullSalesValue,
    saleDatePayments: periodMetrics.saleDatePayments,
    debtRepaymentsReceived: periodMetrics.debtRepaymentsReceived,
    priorYearDebtRepayments: periodMetrics.priorYearDebtRepaymentsReceived,
    refundsOut: periodMetrics.refundsOut,
    cogs,
    grossProfit,
    grossMarginPct,
    expenses,
    opexRatioPct,
    netProfit,
    netMarginPct,
    paidRevenue,
    pendingRevenue,
    overdueRevenue,
    creditGiven: periodMetrics.creditGiven,
    outstandingDebts: periodMetrics.outstandingDebts,
    writtenOffDebts: periodMetrics.writtenOffDebts,
    openCreditBalance,
    collectionRatePct,
    avgInvoice,
    taxCollected: round2(taxCollected),
    stockValue,
    inventoryTurnover,
    dsoDays,
    daySpan,
    invoiceCount: activeCount,
    expenseCount: expensesSlice.length,
  };
}

export function computeProfitBridge(ratios: FinancialRatios): WaterfallStep[] {
  const rev = Math.max(0, ratios.revenue);
  const gross = ratios.grossProfit;
  return [
    {
      name: 'Revenue',
      base: 0,
      value: rev,
      displayValue: rev,
      kind: 'positive',
      fill: '#EA580C',
    },
    {
      name: 'COGS',
      base: Math.min(rev, Math.max(0, gross)),
      value: Math.abs(ratios.cogs),
      displayValue: -ratios.cogs,
      kind: 'negative',
      fill: '#DC2626',
    },
    {
      name: 'Gross Profit',
      base: gross >= 0 ? 0 : gross,
      value: Math.abs(gross),
      displayValue: gross,
      kind: 'subtotal',
      fill: '#431407',
    },
    {
      name: 'Expenses',
      base: ratios.expenses >= 0 ? Math.min(gross, ratios.netProfit) : gross,
      value: Math.abs(ratios.expenses),
      displayValue: -ratios.expenses,
      kind: 'negative',
      fill: '#D97706',
    },
    {
      name: 'Net Profit',
      base: ratios.netProfit >= 0 ? 0 : ratios.netProfit,
      value: Math.abs(ratios.netProfit),
      displayValue: ratios.netProfit,
      kind: 'total',
      fill: ratios.netProfit >= 0 ? '#16A34A' : '#B91C1C',
    },
  ];
}

export function fitOLS(values: number[]): OLSRegression | null {
  const n = values.length;
  if (n < 2) return null;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i += 1) {
    sumX += i;
    sumY += values[i];
    sumXY += i * values[i];
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return null;
  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  const meanY = sumY / n;
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < n; i += 1) {
    const pred = intercept + slope * i;
    ssTot += (values[i] - meanY) ** 2;
    ssRes += (values[i] - pred) ** 2;
  }
  const rSquared = ssTot > 0 ? Math.max(0, 1 - ssRes / ssTot) : 1;
  return {
    slope,
    intercept,
    rSquared,
    predict: (x: number) => intercept + slope * x,
  };
}

function addMonths(sortKey: string, delta: number): { sortKey: string; label: string } {
  const [yStr, mStr] = sortKey.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return {
    sortKey: `${y}-${m}`,
    label: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
  };
}

export function buildMonthlyPLSeries(
  sales: SaleRecord[],
  expenses: ExpenseRecord[],
  inventory: InventoryItem[],
  purchases: PurchaseRecord[],
  context?: CashLedgerContext
): MonthlyPLPoint[] {
  const bucket = new Map<
    string,
    { sortKey: string; month: string; revenue: number; cogs: number; expenses: number }
  >();
  const ensure = (iso: string) => {
    const key = (iso || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(key)) return null;
    if (!bucket.has(key)) {
      const d = new Date(`${key}-01T00:00:00`);
      bucket.set(key, {
        sortKey: key,
        month: Number.isNaN(d.getTime())
          ? key
          : d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
        revenue: 0,
        cogs: 0,
        expenses: 0,
      });
    }
    return bucket.get(key)!;
  };

  const ledger = buildCashRevenueLedger({
    sales,
    inventory,
    purchases,
    posReceipts: context?.posReceipts,
    posAccounts: context?.posAccounts,
    customerCredits: context?.customerCredits,
  });
  const monthlyCash = buildCashMonthlyMap(ledger);
  for (const [monthKey, vals] of monthlyCash.entries()) {
    if (context?.startDate && monthKey < context.startDate.slice(0, 7)) continue;
    if (context?.endDate && monthKey > context.endDate.slice(0, 7)) continue;
    const b = ensure(`${monthKey}-01`);
    if (b) {
      b.revenue = round2(b.revenue + vals.cashRevenue);
      b.cogs = round2(b.cogs + vals.cogs);
    }
  }
  for (const e of expenses) {
    const b = ensure(e.date);
    if (b) b.expenses += Number(e.amount) || 0;
  }

  let runningNet = 0;
  return Array.from(bucket.values())
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
    .map((item) => {
      const grossProfit = round2(item.revenue - item.cogs);
      const net = round2(item.revenue - item.cogs - item.expenses);
      runningNet = round2(runningNet + net);
      const margin = item.revenue > 0 ? (net / item.revenue) * 100 : 0;
      return {
        ...item,
        grossProfit,
        net,
        cumulative: runningNet,
        margin,
      };
    });
}

export function computeOLSForecast(
  monthly: MonthlyPLPoint[],
  horizonMonths = 3
): ForecastSummary {
  const revVals = monthly.map((m) => m.revenue);
  const expVals = monthly.map((m) => m.expenses);
  const netVals = monthly.map((m) => m.net);

  const revenueModel = fitOLS(revVals);
  const expenseModel = fitOLS(expVals);
  const netModel = fitOLS(netVals);

  const avgMonthlyRevenue =
    revVals.length > 0 ? revVals.reduce((s, v) => s + v, 0) / revVals.length : 0;
  const revenueCagrOrMomPct =
    monthly.length >= 2 && monthly[monthly.length - 2].revenue > 0
      ? ((monthly[monthly.length - 1].revenue - monthly[monthly.length - 2].revenue) /
          monthly[monthly.length - 2].revenue) *
        100
      : null;

  const points: MonthlyPLPoint[] = monthly.map((m, idx) => ({
    ...m,
    revenueTrend: revenueModel ? Math.max(0, revenueModel.predict(idx)) : undefined,
    netTrend: netModel ? netModel.predict(idx) : undefined,
    ...(idx === monthly.length - 1
      ? {
          revenueForecast: m.revenue,
          netForecast: m.net,
        }
      : {}),
  }));

  let projectedRevenue3M = 0;
  let projectedNet3M = 0;

  if (monthly.length >= 2 && revenueModel && expenseModel) {
    const lastKey = monthly[monthly.length - 1].sortKey;
    const totalHistRev = monthly.reduce((s, m) => s + m.revenue, 0);
    const totalHistGross = monthly.reduce((s, m) => s + m.grossProfit, 0);
    const grossRatio = totalHistRev > 0 ? totalHistGross / totalHistRev : 0;
    let runningNet = monthly[monthly.length - 1].cumulative;
    for (let h = 1; h <= horizonMonths; h += 1) {
      const idx = monthly.length - 1 + h;
      const { sortKey, label } = addMonths(lastKey, h);
      const revProj = Math.max(0, revenueModel.predict(idx));
      const expProj = Math.max(0, expenseModel.predict(idx));
      const cogsProj = Math.max(0, revProj * (1 - grossRatio));
      // Enforce P&L identity: Net Profit = Revenue - COGS - Expenses
      const grossProj = revProj - cogsProj;
      const netProj = grossProj - expProj;
      runningNet += netProj;
      projectedRevenue3M += revProj;
      projectedNet3M += netProj;
      points.push({
        sortKey,
        month: `${label}*`,
        revenue: revProj,
        cogs: cogsProj,
        grossProfit: grossProj,
        expenses: expProj,
        net: netProj,
        cumulative: runningNet,
        margin: revProj > 0 ? (netProj / revProj) * 100 : 0,
        isForecast: true,
        revenueForecast: revProj,
        netForecast: netProj,
        revenueTrend: revProj,
        netTrend: netProj,
      });
    }
  }

  return {
    points,
    revenueModel,
    expenseModel,
    netModel,
    projectedRevenue3M,
    projectedNet3M,
    avgMonthlyRevenue,
    revenueCagrOrMomPct,
  };
}

export function computeWeekdaySeasonality(sales: SaleRecord[]): WeekdayPoint[] {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const map = new Map<string, WeekdayPoint>(
    days.map((day, order) => [day, { day, order, revenue: 0, count: 0, avgTicket: 0 }])
  );
  for (const s of sales) {
    const ms = parseIsoMs(s.date);
    if (ms === null) continue;
    const jsDay = new Date(ms).getDay(); // 0=Sun..6=Sat
    const idx = jsDay === 0 ? 6 : jsDay - 1;
    const p = map.get(days[idx])!;
    p.revenue += Number(s.total) || 0;
    p.count += 1;
  }
  return Array.from(map.values())
    .sort((a, b) => a.order - b.order)
    .map((p) => ({
      ...p,
      avgTicket: p.count > 0 ? p.revenue / p.count : 0,
    }));
}

export function computeParetoSKUs(
  inventory: InventoryItem[],
  sales: SaleRecord[],
  purchases: PurchaseRecord[],
  context?: CashLedgerContext
): ParetoSKURow[] {
  const byName = new Map<string, number>();
  const bySku = new Map<string, number>();

  const rows: Omit<ParetoSKURow, 'revenueSharePct' | 'cumulativeSharePct' | 'abcClass'>[] =
    inventory.map((item, idx) => {
      const nameKey = item.name.trim().toLowerCase();
      const skuKey = (item.sku || '').trim().toLowerCase();
      if (nameKey) byName.set(nameKey, idx);
      if (skuKey) bySku.set(skuKey, idx);
      return {
        key: `inv-${item.id || item.sku || idx}`,
        sku: item.sku || '—',
        itemName: item.name,
        category: item.category || 'Uncategorized',
        unit: item.unit || 'units',
        inInventory: true,
        qtyStocked: Number(item.quantity) || 0,
        qtySold: 0,
        qtyLeft: Number(item.quantity) || 0,
        unitCost: Number(item.unitCost) || 0,
        sellingPrice: Number(item.sellingPrice) || 0,
        revenue: 0,
        cogs: 0,
        grossProfit: 0,
        grossMarginPct: 0,
        sellThroughPct: 0,
      };
    });

  const unlisted = new Map<
    string,
    Omit<ParetoSKURow, 'revenueSharePct' | 'cumulativeSharePct' | 'abcClass'>
  >();

  const ledger = buildCashRevenueLedger({
    sales,
    inventory,
    purchases,
    posReceipts: context?.posReceipts,
    posAccounts: context?.posAccounts,
    customerCredits: context?.customerCredits,
  });

  // Still count FULL non-voided quantity sold against inventory stock levels
  for (const s of sales) {
    if (isSaleVoidedOrRefunded(s, context?.posReceipts || [])) continue;
    const desc = (s.itemDescription || '').trim();
    if (!desc) continue;
    const key = desc.toLowerCase();
    const qty = Number(s.quantity) || 0;
    const invIdx = byName.get(key) ?? bySku.get(key);
    if (invIdx !== undefined) {
      rows[invIdx].qtySold += qty;
    } else {
      const existing = unlisted.get(key);
      if (existing) {
        existing.qtySold += qty;
      } else {
        unlisted.set(key, {
          key: `sale-${key}`,
          sku: 'UNLISTED',
          itemName: desc,
          category: s.category || 'Unlisted',
          unit: 'units',
          inInventory: false,
          qtyStocked: 0,
          qtySold: qty,
          qtyLeft: 0,
          unitCost: 0,
          sellingPrice: 0,
          revenue: 0,
          cogs: 0,
          grossProfit: 0,
          grossMarginPct: 0,
          sellThroughPct: 0,
        });
      }
    }
  }

  // Revenue and COGS use cash-basis recognition with proportional COGS!
  for (const ev of ledger.events) {
    if (ev.type === 'credit_repayment' && !ev.saleId) continue;
    const desc = (ev.itemDescription || '').trim();
    if (!desc) continue;
    const key = desc.toLowerCase();
    const invIdx = byName.get(key) ?? bySku.get(key);
    if (invIdx !== undefined) {
      rows[invIdx].revenue = round2(rows[invIdx].revenue + ev.revenue);
      rows[invIdx].cogs = round2(rows[invIdx].cogs + ev.cogs);
    } else {
      const existing = unlisted.get(key);
      if (existing) {
        existing.revenue = round2(existing.revenue + ev.revenue);
        existing.cogs = round2(existing.cogs + ev.cogs);
      }
    }
  }

  const combined = [...rows, ...unlisted.values()]
    .map((r) => {
      const qtyLeft = r.inInventory ? round2(r.qtyStocked - r.qtySold) : 0;
      const grossProfit = round2(r.revenue - r.cogs);
      const grossMarginPct = r.revenue > 0 ? (grossProfit / r.revenue) * 100 : 0;
      const sellThroughPct =
        r.inInventory && r.qtyStocked > 0 ? (r.qtySold / r.qtyStocked) * 100 : 0;
      const unitCost = !r.inInventory && r.qtySold > 0 && r.cogs > 0 ? r.cogs / r.qtySold : r.unitCost;
      const sellingPrice = !r.inInventory && r.qtySold > 0 && r.revenue > 0 ? r.revenue / r.qtySold : r.sellingPrice;
      return {
        ...r,
        unitCost,
        sellingPrice,
        qtyLeft,
        grossProfit,
        grossMarginPct,
        sellThroughPct,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  const totalRev = combined.reduce((sum, r) => sum + r.revenue, 0);
  let cumulative = 0;

  return combined.map((r) => {
    const share = totalRev > 0 ? (r.revenue / totalRev) * 100 : 0;
    const prevCum = cumulative;
    cumulative += share;
    const abcClass: 'A' | 'B' | 'C' =
      r.revenue <= 0 ? 'C' : prevCum < 80 ? 'A' : prevCum < 95 ? 'B' : 'C';
    return {
      ...r,
      revenueSharePct: share,
      cumulativeSharePct: Math.min(100, cumulative),
      abcClass,
    };
  });
}

export function computeCustomerRFM(
  customers: CustomerRecord[],
  sales: SaleRecord[],
  credits: CustomerCreditRecord[] = [],
  context?: Omit<CashLedgerContext, 'customerCredits'>
): { rows: CustomerRFMRow[]; concentration: ConcentrationMetrics } {
  const refMs = getReferenceDateMs({ sales });
  const directory = new Map<string, CustomerRecord>();
  for (const c of customers) {
    if (c.name) directory.set(c.name.trim().toLowerCase(), c);
    if (c.company) directory.set(c.company.trim().toLowerCase(), c);
  }

  const ledger = buildCashRevenueLedger({
    sales,
    inventory: [],
    purchases: [],
    posReceipts: context?.posReceipts,
    posAccounts: context?.posAccounts,
    customerCredits: credits,
  });

  const agg = new Map<
    string,
    { name: string; count: number; total: number; maxMs: number | null; lastDate: string; credit: number }
  >();

  for (const s of sales) {
    if (isSaleVoidedOrRefunded(s, context?.posReceipts || [])) continue;
    const name = (s.customerName || '').trim() || 'Walk-in Customer';
    const key = name.toLowerCase();
    if (!agg.has(key)) {
      agg.set(key, { name, count: 0, total: 0, maxMs: null, lastDate: '', credit: 0 });
    }
    const entry = agg.get(key)!;
    entry.count += 1;
    const ms = parseIsoMs(s.date);
    if (ms !== null && (entry.maxMs === null || ms > entry.maxMs)) {
      entry.maxMs = ms;
      entry.lastDate = s.date;
    }
  }

  // Monetary value uses cash-basis revenue received!
  for (const ev of ledger.events) {
    const name = (ev.customerName || '').trim() || 'Walk-in Customer';
    const key = name.toLowerCase();
    if (!agg.has(key)) {
      agg.set(key, { name, count: 0, total: 0, maxMs: null, lastDate: '', credit: 0 });
    }
    agg.get(key)!.total = round2(agg.get(key)!.total + ev.revenue);
  }

  // Outstanding collectible credit only (excludes written-off debts)
  for (const d of ledger.outstandingDebtItems) {
    const name = (d.customerName || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (!agg.has(key)) {
      agg.set(key, { name, count: 0, total: 0, maxMs: null, lastDate: '', credit: 0 });
    }
    agg.get(key)!.credit = round2(agg.get(key)!.credit + d.balance);
  }

  const totalRevenue = ledger.totalCashRevenue;
  const rows: CustomerRFMRow[] = Array.from(agg.entries())
    .map(([key, e]) => {
      const dir = directory.get(key);
      const recencyDays =
        e.maxMs !== null ? Math.max(0, Math.round((refMs - e.maxMs) / 86400000)) : null;
      const revenueSharePct = totalRevenue > 0 ? (e.total / totalRevenue) * 100 : 0;
      const tier: CustomerRFMRow['tier'] =
        revenueSharePct >= 15 || (e.count >= 3 && revenueSharePct >= 10)
          ? 'Key Account'
          : recencyDays !== null && recencyDays > 60
            ? 'At Risk'
            : e.count >= 3
              ? 'Repeat'
              : e.count >= 2
                ? 'Regular'
                : 'New';
      return {
        name: dir?.name || e.name,
        inDirectory: Boolean(dir),
        segment: dir?.segment || 'Unlisted',
        recencyDays,
        frequency: e.count,
        monetary: e.total,
        avgOrderValue: e.count > 0 ? e.total / e.count : 0,
        revenueSharePct,
        openCredit: e.credit,
        lastDate: e.lastDate,
        tier,
      };
    })
    .sort((a, b) => b.monetary - a.monetary);

  const revenueRows = rows.filter((r) => r.monetary > 0);
  const hhi = revenueRows.reduce((sum, r) => sum + r.revenueSharePct ** 2, 0);
  const level: ConcentrationMetrics['level'] =
    hhi >= 2500 ? 'High' : hhi >= 1500 ? 'Moderate' : 'Low';

  return {
    rows,
    concentration: {
      hhi: Math.round(hhi),
      level,
      top1SharePct: revenueRows[0]?.revenueSharePct || 0,
      top3SharePct: revenueRows.slice(0, 3).reduce((s, r) => s + r.revenueSharePct, 0),
      top5SharePct: revenueRows.slice(0, 5).reduce((s, r) => s + r.revenueSharePct, 0),
      activeBuyers: revenueRows.length,
    },
  };
}

export function computeSupplierAnalytics(
  suppliers: SupplierRecord[] = [],
  purchases: PurchaseRecord[],
  inventory: InventoryItem[]
): SupplierAnalyticsRow[] {
  const dirSet = new Set(suppliers.map((s) => s.name.trim().toLowerCase()));
  const invCostBySku = new Map<string, number>();
  const invCostByName = new Map<string, number>();
  const skuCountMap = new Map<string, Set<string>>();
  const supplierDisplayName = new Map<string, string>();

  for (const i of inventory) {
    const skuKey = (i.sku || '').trim().toLowerCase();
    const nameKey = (i.name || '').trim().toLowerCase();
    if (skuKey && !invCostBySku.has(skuKey)) invCostBySku.set(skuKey, Number(i.unitCost) || 0);
    if (nameKey && !invCostByName.has(nameKey)) invCostByName.set(nameKey, Number(i.unitCost) || 0);
    const sup = (i.supplier || '').trim();
    if (!sup) continue;
    const key = sup.toLowerCase();
    if (!supplierDisplayName.has(key)) supplierDisplayName.set(key, sup);
    if (!skuCountMap.has(key)) skuCountMap.set(key, new Set());
    skuCountMap.get(key)!.add(i.sku || i.name);
  }

  const agg = new Map<
    string,
    { name: string; poCount: number; totalSpend: number; costSum: number; maxVariance: number | null }
  >();

  for (const p of purchases) {
    if (p.status === 'Cancelled') continue;
    const sup = (p.supplier || '').trim() || 'Unspecified';
    const key = sup.toLowerCase();
    if (!agg.has(key)) {
      agg.set(key, { name: sup, poCount: 0, totalSpend: 0, costSum: 0, maxVariance: null });
    }
    const entry = agg.get(key)!;
    entry.poCount += 1;
    entry.totalSpend += Number(p.totalCost) || 0;
    entry.costSum += Number(p.unitCost) || 0;
    const catalogCost =
      invCostBySku.get((p.sku || '').trim().toLowerCase()) ??
      invCostByName.get((p.itemName || '').trim().toLowerCase());
    if (catalogCost && catalogCost > 0) {
      const variancePct = ((p.unitCost - catalogCost) / catalogCost) * 100;
      if (entry.maxVariance === null || Math.abs(variancePct) > Math.abs(entry.maxVariance)) {
        entry.maxVariance = variancePct;
      }
    }
  }

  for (const [key] of skuCountMap.entries()) {
    if (!agg.has(key)) {
      agg.set(key, {
        name: supplierDisplayName.get(key) || key,
        poCount: 0,
        totalSpend: 0,
        costSum: 0,
        maxVariance: null,
      });
    }
  }

  const totalAllSpend = Array.from(agg.values()).reduce((s, r) => s + r.totalSpend, 0);

  return Array.from(agg.entries())
    .map(([key, e]) => ({
      name: e.name,
      inDirectory: dirSet.has(key),
      poCount: e.poCount,
      skuCount: skuCountMap.get(key)?.size || 0,
      totalSpend: e.totalSpend,
      spendSharePct: totalAllSpend > 0 ? (e.totalSpend / totalAllSpend) * 100 : 0,
      avgUnitCost: e.poCount > 0 ? e.costSum / e.poCount : 0,
      maxCostVariancePct: e.maxVariance,
    }))
    .sort((a, b) => b.totalSpend - a.totalSpend || b.skuCount - a.skuCount);
}

export function computeAgingSchedule(
  sales: SaleRecord[],
  credits: CustomerCreditRecord[] = []
): AgingBucket[] {
  const refMs = getReferenceDateMs({ sales, credits });
  const buckets: AgingBucket[] = [
    { bucket: '0-30 Days', invoiceAmount: 0, invoiceCount: 0, creditAmount: 0, creditCount: 0, totalAmount: 0 },
    { bucket: '31-60 Days', invoiceAmount: 0, invoiceCount: 0, creditAmount: 0, creditCount: 0, totalAmount: 0 },
    { bucket: '61-90 Days', invoiceAmount: 0, invoiceCount: 0, creditAmount: 0, creditCount: 0, totalAmount: 0 },
    { bucket: '90+ Days', invoiceAmount: 0, invoiceCount: 0, creditAmount: 0, creditCount: 0, totalAmount: 0 },
  ];

  const pickBucket = (ageDays: number) =>
    ageDays <= 30 ? buckets[0] : ageDays <= 60 ? buckets[1] : ageDays <= 90 ? buckets[2] : buckets[3];

  for (const s of sales) {
    if (s.status !== 'Pending' && s.status !== 'Overdue') continue;
    const ms = parseIsoMs(s.date);
    const age = ms !== null ? Math.max(0, Math.round((refMs - ms) / 86400000)) : 0;
    const b = pickBucket(age);
    const amt = Number(s.total) || 0;
    b.invoiceAmount += amt;
    b.invoiceCount += 1;
    b.totalAmount += amt;
  }

  for (const c of credits) {
    const bal = Math.max(0, Number(c.balance) || 0);
    if (bal <= 0.01) continue;
    const ms = parseIsoMs(c.dueDate || c.date);
    const age = ms !== null ? Math.max(0, Math.round((refMs - ms) / 86400000)) : 0;
    const b = pickBucket(age);
    b.creditAmount += bal;
    b.creditCount += 1;
    b.totalAmount += bal;
  }

  return buckets;
}

export function computeLedgerAudit(data: WorkbookData): LedgerAuditReport {
  const findings: AuditFinding[] = [];
  const suppliers = data.suppliers || [];
  let checksRun = 0;
  let checksPassed = 0;

  const invByName = new Map<string, InventoryItem>();
  const invBySku = new Map<string, InventoryItem>();
  for (const i of data.inventory) {
    if (i.name) invByName.set(i.name.trim().toLowerCase(), i);
    if (i.sku) invBySku.set(i.sku.trim().toLowerCase(), i);
  }

  // 1. Check duplicate Invoice / Ref / SKU / PO numbers
  const checkDuplicates = (
    items: { ref: string; label: string }[],
    categoryLabel: string,
    sheet: SheetId
  ) => {
    checksRun += 1;
    const seen = new Map<string, number>();
    for (const item of items) {
      const k = (item.ref || '').trim().toUpperCase();
      if (!k) continue;
      seen.set(k, (seen.get(k) || 0) + 1);
    }
    let found = 0;
    for (const [k, count] of seen.entries()) {
      if (count > 1) {
        found += 1;
        findings.push({
          id: `dup-${sheet}-${k}`,
          severity: 'critical',
          category: 'Data Integrity',
          sheet,
          reference: k,
          title: `Duplicate ${categoryLabel}: ${k}`,
          detail: `Appears ${count} times in ${categoryLabel}s. Unique identifiers prevent double-counting during reconciliation.`,
          metric: `${count}×`,
        });
      }
    }
    if (found === 0) checksPassed += 1;
  };

  checkDuplicates(
    data.sales.map((s) => ({ ref: s.invoiceNo, label: s.customerName })),
    'Invoice #',
    'sales'
  );
  checkDuplicates(
    data.purchases.map((p) => ({ ref: p.purchaseNo, label: p.supplier })),
    'Purchase #',
    'purchases'
  );
  checkDuplicates(
    data.expenses.map((e) => ({ ref: e.refNo, label: e.vendor })),
    'Expense Ref',
    'expenses'
  );
  checkDuplicates(
    data.inventory.map((i) => ({ ref: i.sku, label: i.name })),
    'Inventory SKU',
    'inventory'
  );

  // 2. Invoice arithmetic check (subtotal + tax = total)
  let mathErrors = 0;
  checksRun += 1;
  for (const s of data.sales) {
    const expected = (Number(s.subtotal) || 0) + (Number(s.taxAmount) || 0);
    const actual = Number(s.total) || 0;
    if (Math.abs(expected - actual) > 1) {
      mathErrors += 1;
      findings.push({
        id: `math-${s.id}`,
        severity: 'critical',
        category: 'Data Integrity',
        sheet: 'sales',
        reference: s.invoiceNo,
        title: 'Invoice total arithmetic mismatch',
        detail: `Subtotal + Tax (${expected.toFixed(0)}) does not match recorded Total (${actual.toFixed(0)}) for ${s.customerName}.`,
        metric: `Δ ${(actual - expected).toFixed(0)}`,
      });
    }
  }
  if (mathErrors === 0) checksPassed += 1;

  // 3. Negative unit margin & unlisted COGS checks
  let negMarginCount = 0;
  let unlistedSoldCount = 0;
  const costLookup = buildCostLookup(data.inventory, data.purchases);
  checksRun += 2;
  for (const s of data.sales) {
    const q = (s.itemDescription || '').trim().toLowerCase();
    const matched = invByName.get(q) ?? invBySku.get(q);
    const hasExplicitCost =
      (typeof s.costOfSales === 'number' && Number.isFinite(s.costOfSales) && s.costOfSales >= 0) ||
      (typeof s.unitCost === 'number' && Number.isFinite(s.unitCost) && s.unitCost >= 0);
    if (!matched && !hasExplicitCost) {
      unlistedSoldCount += 1;
      findings.push({
        id: `unlisted-${s.id}`,
        severity: 'warning',
        category: 'Cost Basis',
        sheet: 'sales',
        reference: s.invoiceNo,
        title: `Sold item missing from Inventory: ${s.itemDescription || 'Unnamed'}`,
        detail: 'Without a linked Inventory SKU or Purchase record, COGS defaults to 0 and overstates Net Profit.',
      });
      continue;
    }
    const cogs = calculateSaleCOGS(s, data.inventory, data.purchases, costLookup);
    if (cogs > 0 && s.total < cogs) {
      negMarginCount += 1;
      const loss = cogs - s.total;
      findings.push({
        id: `negmargin-${s.id}`,
        severity: 'critical',
        category: 'Margin & Pricing',
        sheet: 'sales',
        reference: s.invoiceNo,
        title: `Below-cost sale on ${s.itemDescription}`,
        detail: `Revenue (${s.total.toLocaleString()}) is below unit COGS (${cogs.toLocaleString()}). Review selling price or unit cost.`,
        metric: `-${Math.round(loss).toLocaleString()}`,
      });
    }
  }
  if (negMarginCount === 0) checksPassed += 1;
  if (unlistedSoldCount === 0) checksPassed += 1;

  // 4. Inventory risk & zero-cost checks
  const soldByKey = new Map<string, number>();
  for (const s of data.sales) {
    const k = (s.itemDescription || '').trim().toLowerCase();
    if (k) soldByKey.set(k, (soldByKey.get(k) || 0) + (Number(s.quantity) || 0));
  }

  let zeroCostCount = 0;
  let negativeStockCount = 0;
  let reorderCount = 0;
  checksRun += 3;
  for (const item of data.inventory) {
    if ((Number(item.unitCost) || 0) <= 0) {
      zeroCostCount += 1;
      findings.push({
        id: `zerocost-${item.id}`,
        severity: 'warning',
        category: 'Cost Basis',
        sheet: 'inventory',
        reference: item.sku,
        title: `Missing unit cost: ${item.name}`,
        detail: 'Unit cost is zero, so inventory valuation and COGS calculations will be understated.',
      });
    }
    const sold =
      (soldByKey.get(item.name.trim().toLowerCase()) || 0) +
      (item.sku && item.sku.trim().toLowerCase() !== item.name.trim().toLowerCase()
        ? soldByKey.get(item.sku.trim().toLowerCase()) || 0
        : 0);
    const left = round2((Number(item.quantity) || 0) - sold);
    const derivedLeftStatus = deriveInventoryStatus(left, Number(item.reorderLevel) || 0);
    if (left < 0) {
      negativeStockCount += 1;
      findings.push({
        id: `negstock-${item.id}`,
        severity: 'critical',
        category: 'Inventory Risk',
        sheet: 'inventory',
        reference: item.sku,
        title: `Oversold / negative stock: ${item.name}`,
        detail: `Stocked ${item.quantity} ${item.unit}, but ${round2(sold)} ${item.unit} recorded as sold (net ${left}). Log a restock purchase.`,
        metric: `${left} ${item.unit}`,
      });
    } else if (derivedLeftStatus === 'Out of Stock' || derivedLeftStatus === 'Low Stock') {
      reorderCount += 1;
      findings.push({
        id: `reorder-${item.id}`,
        severity: derivedLeftStatus === 'Out of Stock' ? 'critical' : 'warning',
        category: 'Inventory Risk',
        sheet: 'inventory',
        reference: item.sku,
        title: `${derivedLeftStatus}: ${item.name}`,
        detail: `Remaining stock (${left} ${item.unit}) is at or below the reorder threshold (${item.reorderLevel}).`,
        metric: `${left}/${item.reorderLevel}`,
      });
    }
  }
  if (zeroCostCount === 0) checksPassed += 1;
  if (negativeStockCount === 0) checksPassed += 1;
  if (reorderCount === 0) checksPassed += 1;

  // 5. Master data orphan checks (Customers & Suppliers)
  const customerSet = new Set(data.customers.map((c) => c.name.trim().toLowerCase()));
  const supplierSet = new Set(suppliers.map((s) => s.name.trim().toLowerCase()));
  let orphanCustCount = 0;
  let orphanSupCount = 0;
  checksRun += 2;

  const missingCusts = new Set<string>();
  for (const s of data.sales) {
    const c = (s.customerName || '').trim();
    if (!c || c.toLowerCase() === 'walk-in customer') continue;
    if (!customerSet.has(c.toLowerCase())) missingCusts.add(c);
  }
  for (const name of missingCusts) {
    orphanCustCount += 1;
    findings.push({
      id: `orph-cust-${name}`,
      severity: 'info',
      category: 'Master Data',
      sheet: 'customers',
      reference: 'Customers',
      title: `Customer not in directory: ${name}`,
      detail: 'Recorded on a sales invoice but missing from the Customers master directory.',
    });
  }

  const missingSups = new Set<string>();
  for (const p of data.purchases) {
    const sup = (p.supplier || '').trim();
    if (sup && !supplierSet.has(sup.toLowerCase())) missingSups.add(sup);
  }
  for (const i of data.inventory) {
    const sup = (i.supplier || '').trim();
    if (sup && !supplierSet.has(sup.toLowerCase())) missingSups.add(sup);
  }
  for (const name of missingSups) {
    orphanSupCount += 1;
    findings.push({
      id: `orph-sup-${name}`,
      severity: 'info',
      category: 'Master Data',
      sheet: 'suppliers',
      reference: 'Suppliers',
      title: `Supplier not synced: ${name}`,
      detail: 'Use "Sync from Stock" in Suppliers to add this vendor to your master directory.',
    });
  }
  if (orphanCustCount === 0) checksPassed += 1;
  if (orphanSupCount === 0) checksPassed += 1;

  // 6. Statistical Outlier Detection (IQR fence + Modified Z-Score)
  const outlierSummaries: OutlierSummary[] = [];

  const scanOutliers = (
    sheetLabel: 'Sales' | 'Expenses' | 'Purchases',
    sheetId: SheetId,
    rows: { id: string; ref: string; label: string; value: number }[]
  ) => {
    checksRun += 1;
    const stats = computeStats(rows.map((r) => r.value));
    let count = 0;
    if (stats.sampleSize >= 4 && stats.iqr > 0) {
      for (const r of rows) {
        if (r.value > stats.upperFence) {
          count += 1;
          const modZ = stats.mad > 0 ? (0.6745 * (r.value - stats.median)) / stats.mad : 0;
          findings.push({
            id: `outlier-${sheetId}-${r.id}`,
            severity: modZ >= 3.5 ? 'warning' : 'info',
            category: 'Statistical Outlier',
            sheet: sheetId,
            reference: r.ref,
            title: `High-value ${sheetLabel.slice(0, -1).toLowerCase()} outlier: ${r.label}`,
            detail: `Recorded ${Math.round(r.value).toLocaleString()} exceeds Tukey upper fence (${Math.round(stats.upperFence).toLocaleString()}, median ${Math.round(stats.median).toLocaleString()}). Verify for entry error or bulk order.`,
            metric: modZ > 0 ? `z=${modZ.toFixed(1)}` : 'IQR+',
          });
        }
      }
    }
    if (count === 0) checksPassed += 1;
    outlierSummaries.push({
      sheet: sheetLabel,
      sampleSize: stats.sampleSize,
      median: stats.median,
      q1: stats.q1,
      q3: stats.q3,
      iqr: stats.iqr,
      upperFence: stats.upperFence,
      outlierCount: count,
    });
  };

  scanOutliers(
    'Sales',
    'sales',
    data.sales.map((s) => ({
      id: s.id,
      ref: s.invoiceNo,
      label: `${s.customerName} — ${s.itemDescription}`,
      value: Number(s.total) || 0,
    }))
  );
  scanOutliers(
    'Expenses',
    'expenses',
    data.expenses.map((e) => ({
      id: e.id,
      ref: e.refNo,
      label: `${e.vendor} (${e.category})`,
      value: Number(e.amount) || 0,
    }))
  );
  scanOutliers(
    'Purchases',
    'purchases',
    data.purchases
      .filter((p) => p.status !== 'Cancelled')
      .map((p) => ({
        id: p.id,
        ref: p.purchaseNo,
        label: `${p.itemName} (${p.supplier})`,
        value: Number(p.totalCost) || 0,
      }))
  );

  // 7. Sort findings by severity
  const rank: Record<AuditSeverity, number> = { critical: 0, warning: 1, info: 2 };
  findings.sort((a, b) => rank[a.severity] - rank[b.severity]);

  const criticalCount = findings.filter((f) => f.severity === 'critical').length;
  const warningCount = findings.filter((f) => f.severity === 'warning').length;
  const infoCount = findings.filter((f) => f.severity === 'info').length;

  return {
    findings,
    outlierSummaries,
    criticalCount,
    warningCount,
    infoCount,
    checksRun,
    checksPassed,
    passRatePct: checksRun > 0 ? (checksPassed / checksRun) * 100 : 100,
  };
}
