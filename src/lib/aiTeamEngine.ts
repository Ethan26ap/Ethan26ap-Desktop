import {
  buildCashRevenueLedger,
  isCreditWrittenOff,
  isSaleVoidedOrRefunded,
  isSaleWrittenOff,
} from './cashRevenue';
import {
  buildCostLookup,
  buildItemStockSalesSummary,
  calculateSaleCOGS,
  computePurchasedQtyMap,
  formatMoney,
  getTimestampMillis,
} from './formatters';
import { round2 } from './validation';
import type {
  CurrencyCode,
  InventoryItem,
  SheetId,
  WorkbookData,
} from '../types/workbook';

export type AiTeamAssistantId =
  | 'profit'
  | 'stock'
  | 'debt'
  | 'expenses'
  | 'sales'
  | 'marketing';

export type AiTeamSeverity = 'critical' | 'warning' | 'info' | 'ok';

export interface ItemExtraCosts {
  transport?: number;
  loading?: number;
  packaging?: number;
}

export interface AiTeamConfig {
  /** Target gross margin percentage (on selling price). Default 20%. */
  targetMarginPct: number;
  /** Default transport cost per unit in UGX (used when no per-item override is set). */
  transportCostPerUnit: number;
  /** Default loading/offloading cost per unit in UGX (used when no per-item override is set). */
  loadingCostPerUnit: number;
  /** Default packaging/sack/bag cost per unit in UGX (used when no per-item override is set). */
  packagingCostPerUnit: number;
  /** Optional per-item extra costs keyed by product key (lowercase name/sku) for mixed bag vs kg items. */
  itemExtraCosts: Record<string, ItemExtraCosts>;
  /** Days without a sale before stock is flagged as slow-moving. */
  slowMovingDays: number;
  /** Days since purchase/restock before remaining stock is flagged as ageing. */
  ageingDays: number;
  /** Days without a purchase before a named customer is flagged as inactive. */
  inactiveCustomerDays: number;
  /** Default credit term in days when a Pending/Overdue sale lacks an explicit due date. */
  overdueDefaultDays: number;
  /** Optional owner-entered physical stock counts keyed by InventoryItem.id (never saved to Inventory). */
  physicalCounts: Record<string, number | undefined>;
}

export const DEFAULT_AI_TEAM_CONFIG: AiTeamConfig = {
  targetMarginPct: 20,
  transportCostPerUnit: 0,
  loadingCostPerUnit: 0,
  packagingCostPerUnit: 0,
  itemExtraCosts: {},
  slowMovingDays: 30,
  ageingDays: 60,
  inactiveCustomerDays: 30,
  overdueDefaultDays: 7,
  physicalCounts: {},
};

export interface AiTeamRecordsUsed {
  label: string;
  count: number;
  detail: string;
}

export interface AiTeamRecommendedAction {
  title: string;
  detail: string;
  targetSheet: SheetId;
  targetLabel: string;
}

export interface AiTeamUrgentAction {
  id: string;
  assistantId: AiTeamAssistantId;
  assistantName: string;
  severity: AiTeamSeverity;
  title: string;
  finding: string;
  moneyAtRiskUgx: number;
  moneyAtRiskNote: string;
  recommendedAction: AiTeamRecommendedAction;
}

export interface AiTeamAssistantBase {
  id: AiTeamAssistantId;
  name: string;
  role: string;
  severity: AiTeamSeverity;
  moneyAtRiskUgx: number;
  moneyAtRiskLabel: string;
  moneyAtRiskExplanation: string;
  findings: string[];
  dataGaps: string[];
  recordsUsed: AiTeamRecordsUsed[];
  recommendedAction: AiTeamRecommendedAction;
}

export interface ProductProfitRow {
  key: string;
  itemName: string;
  sku: string;
  unit: string;
  qtySold: number;
  revenue: number;
  cogs: number | null;
  grossProfit: number | null;
  marginPct: number | null;
  avgSellingPrice: number;
  unitCost: number | null;
  landedCostPerUnit: number | null;
  suggestedPrice: number | null;
  suggestedPriceRaw: number | null;
  belowCostLoss: number;
  belowTargetGap: number;
  status: 'below-cost' | 'below-target' | 'healthy' | 'missing-cost';
}

export interface ProfitAnalystReport extends AiTeamAssistantBase {
  id: 'profit';
  products: ProductProfitRow[];
  belowCostCount: number;
  belowTargetCount: number;
  missingCostCount: number;
  totalBelowCostLoss: number;
  totalBelowTargetShortfall: number;
  extraCostsPerUnit: number;
  extraCostsConfigured: boolean;
}

export interface StockKeeperItemRow {
  itemId: string;
  sku: string;
  name: string;
  unit: string;
  recordedQty: number;
  reorderLevel: number;
  unitCost: number | null;
  stockValueAtCost: number | null;
  lastSaleDate: string | null;
  daysSinceLastSale: number | null;
  stockAgeDate: string | null;
  ageDays: number | null;
  physicalCount: number | null;
  varianceQty: number | null;
  varianceValueUgx: number | null;
  flags: Array<'oversold' | 'out' | 'low' | 'slow-moving' | 'ageing' | 'count-short' | 'count-over'>;
}

export interface StockKeeperReport extends AiTeamAssistantBase {
  id: 'stock';
  items: StockKeeperItemRow[];
  lowOrOutCount: number;
  oversoldCount: number;
  slowMovingCount: number;
  ageingCount: number;
  varianceCount: number;
  physicalCountsEntered: number;
  tiedUpStockValueUgx: number;
  shrinkageShortageUgx: number;
}

export interface DebtorFollowUpRow {
  id: string;
  source: 'credit' | 'sale';
  ref: string;
  customerName: string;
  customerPhone: string;
  date: string;
  dueDate: string;
  dueDateSource: 'recorded' | 'default-term';
  balance: number;
  daysOverdue: number;
  isOverdue: boolean;
  priorityScore: number;
  priorityRank: number;
  itemsSummary: string;
  draftMessage: string;
}

export interface DebtCollectorReport extends AiTeamAssistantBase {
  id: 'debt';
  debtors: DebtorFollowUpRow[];
  totalOpenDebt: number;
  totalOverdueDebt: number;
  creditGiven: number;
  writtenOffDebts: number;
  overdueCount: number;
  missingPhoneCount: number;
  missingDueDateCount: number;
}

export interface ExpenseCategoryRow {
  category: string;
  totalAmount: number;
  count: number;
  sharePct: number;
  latestMonthAmount: number;
  previousMonthAmount: number | null;
  changeAmount: number | null;
  changePct: number | null;
  isUnusualIncrease: boolean;
}

export interface ExpenseOutlierRow {
  id: string;
  refNo: string;
  date: string;
  category: string;
  vendor: string;
  amount: number;
  fence: number;
}

export interface ExpenseControllerReport extends AiTeamAssistantBase {
  id: 'expenses';
  categories: ExpenseCategoryRow[];
  outliers: ExpenseOutlierRow[];
  totalExpenses: number;
  latestMonthKey: string | null;
  previousMonthKey: string | null;
  monthsAvailable: number;
  flaggedCategoryCount: number;
}

export interface SalesProductRankRow {
  itemName: string;
  qtySold: number;
  revenue: number;
  grossProfit: number | null;
  marginPct: number | null;
}

export interface SalesCustomerRow {
  name: string;
  phone: string;
  orderCount: number;
  totalSpent: number;
  avgOrderValue: number;
  lastOrderDate: string | null;
  daysSinceLastOrder: number | null;
  lastItem: string;
  isInactive: boolean;
  estimatedAtRiskUgx: number;
  draftOfferMessage: string;
}

export interface SalesManagerReport extends AiTeamAssistantBase {
  id: 'sales';
  bestProducts: SalesProductRankRow[];
  bestCustomers: SalesCustomerRow[];
  inactiveCustomers: SalesCustomerRow[];
  totalSalesRevenue: number;
  inactiveMissingPhoneCount: number;
}

export interface AiTeamReport {
  referenceDate: string;
  currency: CurrencyCode;
  config: AiTeamConfig;
  dailySummary: AiTeamUrgentAction[];
  assistants: {
    profit: ProfitAnalystReport;
    stock: StockKeeperReport;
    debt: DebtCollectorReport;
    expenses: ExpenseControllerReport;
    sales: SalesManagerReport;
  };
  totalEstimatedRiskUgx: number;
}

function parseDateMs(raw?: string | null): number | null {
  if (!raw) return null;
  const clean = raw.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const ms = new Date(`${clean}T00:00:00`).getTime();
  return Number.isNaN(ms) ? null : ms;
}

function isoFromMs(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dy = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dy}`;
}

function daysBetween(earlierMs: number, laterMs: number): number {
  return Math.max(0, Math.round((laterMs - earlierMs) / 86_400_000));
}

function resolveReferenceDate(referenceDate?: string | Date): { iso: string; ms: number } {
  if (referenceDate instanceof Date && !Number.isNaN(referenceDate.getTime())) {
    const d = new Date(referenceDate);
    d.setHours(0, 0, 0, 0);
    return { iso: isoFromMs(d.getTime()), ms: d.getTime() };
  }
  if (typeof referenceDate === 'string') {
    const ms = parseDateMs(referenceDate);
    if (ms !== null) {
      return { iso: referenceDate.slice(0, 10), ms };
    }
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return { iso: isoFromMs(today.getTime()), ms: today.getTime() };
}

function roundUpToNearest100(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.ceil(amount / 100) * 100;
}

function sanitizeConfig(partial?: Partial<AiTeamConfig>): AiTeamConfig {
  const targetMargin = Number(partial?.targetMarginPct);
  const transport = Number(partial?.transportCostPerUnit);
  const loading = Number(partial?.loadingCostPerUnit);
  const packaging = Number(partial?.packagingCostPerUnit);
  const slowDays = Number(partial?.slowMovingDays);
  const ageDays = Number(partial?.ageingDays);
  const inactiveDays = Number(partial?.inactiveCustomerDays);
  const overdueDays = Number(partial?.overdueDefaultDays);

  const cleanCounts: Record<string, number | undefined> = {};
  if (partial?.physicalCounts && typeof partial.physicalCounts === 'object') {
    for (const [k, v] of Object.entries(partial.physicalCounts)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        cleanCounts[k] = round2(v);
      }
    }
  }

  const cleanItemExtras: Record<string, ItemExtraCosts> = {};
  if (partial?.itemExtraCosts && typeof partial.itemExtraCosts === 'object') {
    for (const [k, v] of Object.entries(partial.itemExtraCosts)) {
      if (!v || typeof v !== 'object') continue;
      const entry: ItemExtraCosts = {};
      if (typeof v.transport === 'number' && Number.isFinite(v.transport) && v.transport >= 0) {
        entry.transport = v.transport;
      }
      if (typeof v.loading === 'number' && Number.isFinite(v.loading) && v.loading >= 0) {
        entry.loading = v.loading;
      }
      if (typeof v.packaging === 'number' && Number.isFinite(v.packaging) && v.packaging >= 0) {
        entry.packaging = v.packaging;
      }
      if (entry.transport !== undefined || entry.loading !== undefined || entry.packaging !== undefined) {
        cleanItemExtras[k.trim().toLowerCase()] = entry;
      }
    }
  }

  return {
    targetMarginPct: Number.isFinite(targetMargin)
      ? Math.min(90, Math.max(0, targetMargin))
      : DEFAULT_AI_TEAM_CONFIG.targetMarginPct,
    transportCostPerUnit: Number.isFinite(transport) && transport >= 0 ? transport : 0,
    loadingCostPerUnit: Number.isFinite(loading) && loading >= 0 ? loading : 0,
    packagingCostPerUnit: Number.isFinite(packaging) && packaging >= 0 ? packaging : 0,
    itemExtraCosts: cleanItemExtras,
    slowMovingDays: Number.isFinite(slowDays) && slowDays >= 1 ? Math.round(slowDays) : DEFAULT_AI_TEAM_CONFIG.slowMovingDays,
    ageingDays: Number.isFinite(ageDays) && ageDays >= 1 ? Math.round(ageDays) : DEFAULT_AI_TEAM_CONFIG.ageingDays,
    inactiveCustomerDays:
      Number.isFinite(inactiveDays) && inactiveDays >= 1
        ? Math.round(inactiveDays)
        : DEFAULT_AI_TEAM_CONFIG.inactiveCustomerDays,
    overdueDefaultDays:
      Number.isFinite(overdueDays) && overdueDays >= 0
        ? Math.round(overdueDays)
        : DEFAULT_AI_TEAM_CONFIG.overdueDefaultDays,
    physicalCounts: cleanCounts,
  };
}

function quartile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  const next = sorted[base + 1];
  return next !== undefined ? sorted[base] + rest * (next - sorted[base]) : sorted[base];
}

function buildProfitAnalyst(
  data: WorkbookData,
  config: AiTeamConfig,
  currency: CurrencyCode
): ProfitAnalystReport {
  const costLookup = buildCostLookup(data.inventory, data.purchases);
  const invByName = new Map<string, InventoryItem>();
  const invBySku = new Map<string, InventoryItem>();
  for (const item of data.inventory) {
    if (item.name) invByName.set(item.name.trim().toLowerCase(), item);
    if (item.sku) invBySku.set(item.sku.trim().toLowerCase(), item);
  }

  const defaultExtraCostsPerUnit =
    config.transportCostPerUnit + config.loadingCostPerUnit + config.packagingCostPerUnit;
  const getExtraPerUnit = (key: string): number => {
    const ov = config.itemExtraCosts[key.trim().toLowerCase()];
    if (!ov) return defaultExtraCostsPerUnit;
    return (
      (ov.transport ?? config.transportCostPerUnit) +
      (ov.loading ?? config.loadingCostPerUnit) +
      (ov.packaging ?? config.packagingCostPerUnit)
    );
  };
  const extraCostsPerUnit = defaultExtraCostsPerUnit;
  const extraCostsConfigured =
    defaultExtraCostsPerUnit > 0 ||
    Object.values(config.itemExtraCosts).some(
      (ov) => (ov.transport || 0) + (ov.loading || 0) + (ov.packaging || 0) > 0
    );
  const marginDivisor = 1 - config.targetMarginPct / 100;

  interface Bucket {
    key: string;
    itemName: string;
    sku: string;
    unit: string;
    qtySold: number;
    revenue: number;
    knownCogsSum: number;
    knownCostQty: number;
    hasMissingCostSale: boolean;
    belowCostLoss: number;
    belowTargetGap: number;
    fallbackUnitCost: number | null;
    fallbackSellingPrice: number;
  }

  const buckets = new Map<string, Bucket>();

  for (const item of data.inventory) {
    const key = (item.name || item.sku || item.id).trim().toLowerCase();
    const uCost = Number(item.unitCost);
    buckets.set(key, {
      key,
      itemName: item.name,
      sku: item.sku || '—',
      unit: item.unit || 'units',
      qtySold: 0,
      revenue: 0,
      knownCogsSum: 0,
      knownCostQty: 0,
      hasMissingCostSale: false,
      belowCostLoss: 0,
      belowTargetGap: 0,
      fallbackUnitCost: Number.isFinite(uCost) && uCost > 0 ? uCost : null,
      fallbackSellingPrice: Math.max(0, Number(item.sellingPrice) || 0),
    });
  }

  let salesMissingCostCount = 0;
  const cashLedger = buildCashRevenueLedger(data);

  for (const s of data.sales) {
    if (isSaleVoidedOrRefunded(s, data.posReceipts || [])) continue;
    const rawName = (s.itemDescription || '').trim();
    if (!rawName) continue;
    const lower = rawName.toLowerCase();
    const invMatch = invByName.get(lower) ?? invBySku.get(lower);
    const key = invMatch ? (invMatch.name || invMatch.sku || invMatch.id).trim().toLowerCase() : lower;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        key,
        itemName: rawName,
        sku: invMatch?.sku || 'UNLISTED',
        unit: invMatch?.unit || 'units',
        qtySold: 0,
        revenue: 0,
        knownCogsSum: 0,
        knownCostQty: 0,
        hasMissingCostSale: false,
        belowCostLoss: 0,
        belowTargetGap: 0,
        fallbackUnitCost: null,
        fallbackSellingPrice: 0,
      };
      buckets.set(key, bucket);
    }

    const bd = cashLedger.saleBreakdownById.get(s.id);
    const fullQty = Math.max(0, Number(s.quantity) || 0);
    const fullRev = Number(s.total) || 0;
    const paidRatio = fullRev > 0 && bd ? bd.totalRecognizedRevenue / fullRev : 0;
    const rev = bd ? bd.totalRecognizedRevenue : 0;
    const qtyPaid = fullQty * paidRatio;
    bucket.qtySold += qtyPaid;
    bucket.revenue = round2(bucket.revenue + rev);

    const explicitCostOk =
      (typeof s.costOfSales === 'number' && Number.isFinite(s.costOfSales) && s.costOfSales > 0) ||
      (typeof s.unitCost === 'number' && Number.isFinite(s.unitCost) && s.unitCost > 0);
    const invCostOk = invMatch && Number(invMatch.unitCost) > 0;
    const purCostOk = costLookup.purchaseCostByKey.has(lower) && (costLookup.purchaseCostByKey.get(lower)?.cost || 0) > 0;
    const hasCost = Boolean(explicitCostOk || invCostOk || purCostOk);

    if (!hasCost) {
      bucket.hasMissingCostSale = true;
      salesMissingCostCount += 1;
      continue;
    }

    const fullCogs = calculateSaleCOGS(s, data.inventory, data.purchases, costLookup);
    if (fullCogs <= 0) {
      bucket.hasMissingCostSale = true;
      salesMissingCostCount += 1;
      continue;
    }

    const cogs = bd ? bd.totalRecognizedCogs : 0;
    bucket.knownCogsSum = round2(bucket.knownCogsSum + cogs);
    bucket.knownCostQty += qtyPaid;

    // Evaluate below-cost / below-target risk against the proportional collected portion
    if (rev > 0 && cogs > 0) {
      if (rev < cogs) {
        bucket.belowCostLoss += cogs - rev;
      } else if (qtyPaid > 0 && marginDivisor > 0) {
        const landedTotal = cogs + qtyPaid * getExtraPerUnit(key);
        const requiredRev = landedTotal / marginDivisor;
        if (rev < requiredRev) {
          bucket.belowTargetGap += requiredRev - rev;
        }
      }
    }
  }

  const products: ProductProfitRow[] = [];
  for (const b of buckets.values()) {
    const unitCost =
      b.knownCostQty > 0
        ? b.knownCogsSum / b.knownCostQty
        : b.fallbackUnitCost;
    const avgSellingPrice = b.qtySold > 0 ? b.revenue / b.qtySold : b.fallbackSellingPrice;
    const hasReliableCost =
      b.qtySold > 0 ? b.knownCostQty > 0 && !b.hasMissingCostSale : unitCost !== null && unitCost > 0;
    const itemExtra = getExtraPerUnit(b.key);
    const landedCostPerUnit = unitCost !== null && unitCost > 0 ? unitCost + itemExtra : null;
    const suggestedPriceRaw =
      landedCostPerUnit !== null && marginDivisor > 0 ? landedCostPerUnit / marginDivisor : null;
    const suggestedPrice = suggestedPriceRaw !== null ? roundUpToNearest100(suggestedPriceRaw) : null;

    if (b.qtySold <= 0 && (unitCost === null || unitCost <= 0)) {
      products.push({
        key: b.key,
        itemName: b.itemName,
        sku: b.sku,
        unit: b.unit,
        qtySold: 0,
        revenue: 0,
        cogs: null,
        grossProfit: null,
        marginPct: null,
        avgSellingPrice,
        unitCost: null,
        landedCostPerUnit: null,
        suggestedPrice: null,
        suggestedPriceRaw: null,
        belowCostLoss: 0,
        belowTargetGap: 0,
        status: 'missing-cost',
      });
      continue;
    }

    if (b.qtySold <= 0) {
      const grossProfit = avgSellingPrice > 0 && landedCostPerUnit !== null ? avgSellingPrice - landedCostPerUnit : null;
      const marginPct = avgSellingPrice > 0 && grossProfit !== null ? (grossProfit / avgSellingPrice) * 100 : null;
      const status: ProductProfitRow['status'] =
        avgSellingPrice <= 0
          ? 'missing-cost'
          : unitCost !== null && avgSellingPrice < unitCost
            ? 'below-cost'
            : marginPct !== null && marginPct < config.targetMarginPct
              ? 'below-target'
              : 'healthy';
      products.push({
        key: b.key,
        itemName: b.itemName,
        sku: b.sku,
        unit: b.unit,
        qtySold: 0,
        revenue: 0,
        cogs: null,
        grossProfit,
        marginPct,
        avgSellingPrice,
        unitCost,
        landedCostPerUnit,
        suggestedPrice,
        suggestedPriceRaw,
        belowCostLoss: 0,
        belowTargetGap: 0,
        status,
      });
      continue;
    }

    if (!hasReliableCost) {
      products.push({
        key: b.key,
        itemName: b.itemName,
        sku: b.sku,
        unit: b.unit,
        qtySold: round2(b.qtySold),
        revenue: round2(b.revenue),
        cogs: b.knownCogsSum > 0 ? round2(b.knownCogsSum) : null,
        grossProfit: null,
        marginPct: null,
        avgSellingPrice: round2(avgSellingPrice),
        unitCost: unitCost !== null ? round2(unitCost) : null,
        landedCostPerUnit: landedCostPerUnit !== null ? round2(landedCostPerUnit) : null,
        suggestedPrice,
        suggestedPriceRaw: suggestedPriceRaw !== null ? round2(suggestedPriceRaw) : null,
        belowCostLoss: round2(b.belowCostLoss),
        belowTargetGap: round2(b.belowTargetGap),
        status: 'missing-cost',
      });
      continue;
    }

    const grossProfit = b.revenue - b.knownCogsSum;
    const marginPct = b.revenue > 0 ? (grossProfit / b.revenue) * 100 : 0;
    const status: ProductProfitRow['status'] =
      b.belowCostLoss > 0.5 || grossProfit < 0
        ? 'below-cost'
        : b.belowTargetGap > 0.5 || marginPct < config.targetMarginPct
          ? 'below-target'
          : 'healthy';

    products.push({
      key: b.key,
      itemName: b.itemName,
      sku: b.sku,
      unit: b.unit,
      qtySold: round2(b.qtySold),
      revenue: round2(b.revenue),
      cogs: round2(b.knownCogsSum),
      grossProfit: round2(grossProfit),
      marginPct: Math.round(marginPct * 10) / 10,
      avgSellingPrice: round2(avgSellingPrice),
      unitCost: unitCost !== null ? round2(unitCost) : null,
      landedCostPerUnit: landedCostPerUnit !== null ? round2(landedCostPerUnit) : null,
      suggestedPrice,
      suggestedPriceRaw: suggestedPriceRaw !== null ? round2(suggestedPriceRaw) : null,
      belowCostLoss: round2(b.belowCostLoss),
      belowTargetGap: round2(b.belowTargetGap),
      status,
    });
  }

  products.sort((a, b) => {
    const score = (r: ProductProfitRow) =>
      r.status === 'below-cost' ? 0 : r.status === 'below-target' ? 1 : r.status === 'missing-cost' ? 2 : 3;
    const sDiff = score(a) - score(b);
    if (sDiff !== 0) return sDiff;
    return b.belowCostLoss + b.belowTargetGap - (a.belowCostLoss + a.belowTargetGap) || b.revenue - a.revenue;
  });

  const belowCostRows = products.filter((p) => p.status === 'below-cost');
  const belowTargetRows = products.filter((p) => p.status === 'below-target');
  const missingCostRows = products.filter((p) => p.status === 'missing-cost');

  const totalBelowCostLoss = Math.round(products.reduce((s, p) => s + p.belowCostLoss, 0));
  const totalBelowTargetShortfall = Math.round(products.reduce((s, p) => s + p.belowTargetGap, 0));
  const moneyAtRiskUgx = totalBelowCostLoss + totalBelowTargetShortfall;

  const findings: string[] = [];
  if (data.sales.length === 0 && data.inventory.length === 0) {
    findings.push('No sales or inventory records are entered yet, so margins cannot be calculated.');
  } else {
    if (belowCostRows.length > 0) {
      const worst = belowCostRows[0];
      findings.push(
        `${belowCostRows.length} product${belowCostRows.length === 1 ? '' : 's'} sold below cost (largest loss: ${worst.itemName}, ${formatMoney(worst.belowCostLoss, currency)} loss).`
      );
    } else if (data.sales.length > 0 && salesMissingCostCount < data.sales.length) {
      findings.push('No recorded sales were priced below their known buying cost.');
    }
    if (belowTargetRows.length > 0) {
      findings.push(
        `${belowTargetRows.length} product${belowTargetRows.length === 1 ? '' : 's'} fell below your ${config.targetMarginPct}% target margin${extraCostsConfigured ? ' (after transport, loading & packaging)' : ''}, leaving ${formatMoney(totalBelowTargetShortfall, currency)} of margin gap.`
      );
    }
    if (missingCostRows.length > 0) {
      findings.push(
        `${missingCostRows.length} product${missingCostRows.length === 1 ? '' : 's'} lack unit cost data and were excluded from margin loss totals rather than guessed.`
      );
    }
    if (findings.length === 0) {
      findings.push(`All priced items with known cost meet your ${config.targetMarginPct}% target margin.`);
    }
  }

  const dataGaps: string[] = [];
  if (!extraCostsConfigured) {
    dataGaps.push(
      'Transport, loading, and packaging costs per unit are set to 0. Enter your actual per-unit costs above so suggested selling prices include them.'
    );
  }
  if (salesMissingCostCount > 0) {
    dataGaps.push(
      `${salesMissingCostCount} sale${salesMissingCostCount === 1 ? ' is' : 's are'} missing a linked Inventory or Purchase unit cost, so ${salesMissingCostCount === 1 ? 'its' : 'their'} profit margin was not calculated.`
    );
  }
  if (data.sales.length === 0) {
    dataGaps.push('No Sales records found yet.');
  }
  if (data.inventory.length === 0) {
    dataGaps.push('No Inventory records found yet.');
  }

  const topProblem = belowCostRows[0] || belowTargetRows[0];
  const recommendedAction: AiTeamRecommendedAction = topProblem && topProblem.suggestedPrice
    ? {
        title: `Review price for ${topProblem.itemName}`,
        detail: `Suggested selling price is ${formatMoney(topProblem.suggestedPrice, currency)} per ${topProblem.unit} to cover cost${extraCostsConfigured ? ' plus transport, loading & packaging' : ''} and hit your ${config.targetMarginPct}% margin. Confirm in Inventory before updating.`,
        targetSheet: 'inventory',
        targetLabel: 'Open Inventory',
      }
    : {
        title: missingCostRows.length > 0 ? 'Add missing unit costs' : 'Keep reviewing margins weekly',
        detail:
          missingCostRows.length > 0
            ? `Enter buying costs for ${missingCostRows[0].itemName} and other unlisted items so Profit Analyst can calculate exact margins.`
            : 'All items with known cost are meeting your target margin.',
        targetSheet: 'inventory',
        targetLabel: 'Open Inventory',
      };

  const severity: AiTeamSeverity =
    belowCostRows.length > 0
      ? 'critical'
      : belowTargetRows.length > 0
        ? 'warning'
        : missingCostRows.length > 0 || dataGaps.length > 0
          ? 'info'
          : 'ok';

  return {
    id: 'profit',
    name: 'Profit Analyst',
    role: 'Margins, below-cost sales & suggested pricing',
    severity,
    moneyAtRiskUgx,
    moneyAtRiskLabel: belowCostRows.length > 0 ? 'Below-cost loss + margin gap' : 'Margin gap below target',
    moneyAtRiskExplanation:
      'Sum of realized losses on sales below buying cost plus the gap needed to reach your target margin on sales with known cost data.',
    findings,
    dataGaps,
    recordsUsed: [
      { label: 'Sales Invoices', count: data.sales.length, detail: `${salesMissingCostCount} missing cost basis` },
      { label: 'Inventory SKUs', count: data.inventory.length, detail: 'Used for unit cost & selling price' },
      { label: 'Stock Purchases', count: data.purchases.length, detail: 'Fallback unit cost lookup' },
    ],
    recommendedAction,
    products,
    belowCostCount: belowCostRows.length,
    belowTargetCount: belowTargetRows.length,
    missingCostCount: missingCostRows.length,
    totalBelowCostLoss,
    totalBelowTargetShortfall,
    extraCostsPerUnit,
    extraCostsConfigured,
  };
}

function buildStockKeeper(
  data: WorkbookData,
  config: AiTeamConfig,
  currency: CurrencyCode,
  refMs: number
): StockKeeperReport {
  const summaryRows = buildItemStockSalesSummary(data.inventory, data.sales);
  const purchaseMap = computePurchasedQtyMap(data.inventory, data.purchases);
  const leftByKey = new Map<string, number>();
  for (const r of summaryRows) {
    if (r.inInventory) leftByKey.set(r.key, r.qtyLeft ?? 0);
  }

  // Last sale date by item name/SKU
  const lastSaleMsByKey = new Map<string, { ms: number; iso: string }>();
  for (const s of data.sales) {
    const desc = (s.itemDescription || '').trim().toLowerCase();
    const ms = parseDateMs(s.date);
    if (!desc || ms === null) continue;
    const prev = lastSaleMsByKey.get(desc);
    if (!prev || ms > prev.ms) {
      lastSaleMsByKey.set(desc, { ms, iso: s.date.slice(0, 10) });
    }
  }

  // Purchase dates by item id/sku/name
  const purchaseDateByKey = new Map<string, { ms: number; iso: string }>();
  for (const p of data.purchases) {
    if (p.status !== 'Received') continue;
    const ms = parseDateMs(p.date);
    if (ms === null) continue;
    const keys = [
      p.itemId ? `id:${p.itemId}` : '',
      p.sku ? `sku:${p.sku.trim().toLowerCase()}` : '',
      p.itemName ? `name:${p.itemName.trim().toLowerCase()}` : '',
    ].filter(Boolean);
    for (const k of keys) {
      const prev = purchaseDateByKey.get(k);
      if (!prev || ms > prev.ms) {
        purchaseDateByKey.set(k, { ms, iso: p.date.slice(0, 10) });
      }
    }
  }

  const items: StockKeeperItemRow[] = [];
  let missingCostCount = 0;
  let missingDateCount = 0;
  let tiedUpValue = 0;
  let shrinkageShortageUgx = 0;

  data.inventory.forEach((item, idx) => {
    const invKey = `inv-${item.id || item.sku || idx}`;
    const recordedQty = round2(leftByKey.get(invKey) ?? (Number(item.quantity) || 0));
    const reorderLevel = Number(item.reorderLevel) || 0;
    const rawCost = Number(item.unitCost);
    const unitCost = Number.isFinite(rawCost) && rawCost > 0 ? rawCost : null;
    if (unitCost === null) missingCostCount += 1;

    const nameKey = (item.name || '').trim().toLowerCase();
    const skuKey = (item.sku || '').trim().toLowerCase();
    const lastByName = nameKey ? lastSaleMsByKey.get(nameKey) : undefined;
    const lastBySku = skuKey ? lastSaleMsByKey.get(skuKey) : undefined;
    const lastSale =
      lastByName && lastBySku
        ? lastByName.ms >= lastBySku.ms
          ? lastByName
          : lastBySku
        : lastByName || lastBySku || null;

    const daysSinceLastSale = lastSale ? daysBetween(lastSale.ms, refMs) : null;

    const purById = purchaseDateByKey.get(`id:${item.id}`);
    const purBySku = skuKey ? purchaseDateByKey.get(`sku:${skuKey}`) : undefined;
    const purByName = nameKey ? purchaseDateByKey.get(`name:${nameKey}`) : undefined;
    const bestPur = purById || purBySku || purByName || null;
    const createdMs = getTimestampMillis(item.createdAt);
    const ageDateInfo = bestPur
      ? bestPur
      : createdMs > 0
        ? { ms: createdMs, iso: isoFromMs(createdMs) }
        : null;
    const ageDays = ageDateInfo ? daysBetween(ageDateInfo.ms, refMs) : null;
    if (recordedQty > 0 && ageDays === null && daysSinceLastSale === null) {
      missingDateCount += 1;
    }

    const flags: StockKeeperItemRow['flags'] = [];
    if (recordedQty < 0) {
      flags.push('oversold');
    } else if (recordedQty <= 0) {
      flags.push('out');
    } else if (reorderLevel > 0 && recordedQty <= reorderLevel) {
      flags.push('low');
    }

    const isSlow =
      recordedQty > 0 &&
      ((daysSinceLastSale !== null && daysSinceLastSale >= config.slowMovingDays) ||
        (daysSinceLastSale === null && ageDays !== null && ageDays >= config.slowMovingDays));
    if (isSlow) flags.push('slow-moving');

    const isAgeing = recordedQty > 0 && ageDays !== null && ageDays >= config.ageingDays;
    if (isAgeing) flags.push('ageing');

    const rawPhysical = config.physicalCounts[item.id];
    const physicalCount =
      typeof rawPhysical === 'number' && Number.isFinite(rawPhysical) && rawPhysical >= 0
        ? round2(rawPhysical)
        : null;
    const varianceQty = physicalCount !== null ? round2(physicalCount - recordedQty) : null;
    const varianceValueUgx =
      varianceQty !== null && unitCost !== null ? round2(varianceQty * unitCost) : null;

    if (varianceQty !== null) {
      if (varianceQty < -0.001) {
        flags.push('count-short');
        if (varianceValueUgx !== null) shrinkageShortageUgx += Math.abs(varianceValueUgx);
      } else if (varianceQty > 0.001) {
        flags.push('count-over');
      }
    }

    const stockValueAtCost = unitCost !== null && recordedQty > 0 ? round2(recordedQty * unitCost) : null;
    if ((isSlow || isAgeing) && stockValueAtCost !== null) {
      tiedUpValue += stockValueAtCost;
    }

    items.push({
      itemId: item.id,
      sku: item.sku || '—',
      name: item.name,
      unit: item.unit || 'units',
      recordedQty,
      reorderLevel,
      unitCost,
      stockValueAtCost,
      lastSaleDate: lastSale?.iso || null,
      daysSinceLastSale,
      stockAgeDate: ageDateInfo?.iso || null,
      ageDays,
      physicalCount,
      varianceQty,
      varianceValueUgx,
      flags,
    });
  });

  // Also include purchase receipt count check info
  const receivedPurchasesCount = Array.from(purchaseMap.values()).reduce((s, v) => s + v.receivedCount, 0);

  items.sort((a, b) => {
    const score = (r: StockKeeperItemRow) => {
      if (r.flags.includes('count-short') || r.flags.includes('oversold')) return 0;
      if (r.flags.includes('out')) return 1;
      if (r.flags.includes('ageing')) return 2;
      if (r.flags.includes('slow-moving')) return 3;
      if (r.flags.includes('low')) return 4;
      if (r.flags.includes('count-over')) return 5;
      return 6;
    };
    return score(a) - score(b) || (b.stockValueAtCost || 0) - (a.stockValueAtCost || 0);
  });

  const lowOrOutCount = items.filter((i) => i.flags.includes('low') || i.flags.includes('out')).length;
  const oversoldCount = items.filter((i) => i.flags.includes('oversold')).length;
  const slowMovingCount = items.filter((i) => i.flags.includes('slow-moving')).length;
  const ageingCount = items.filter((i) => i.flags.includes('ageing')).length;
  const varianceCount = items.filter((i) => i.flags.includes('count-short') || i.flags.includes('count-over')).length;
  const physicalCountsEntered = items.filter((i) => i.physicalCount !== null).length;

  const moneyAtRiskUgx = Math.round(tiedUpValue + shrinkageShortageUgx);

  const findings: string[] = [];
  if (data.inventory.length === 0) {
    findings.push('No inventory records are entered yet, so stock risks cannot be checked.');
  } else {
    if (oversoldCount > 0) {
      findings.push(`${oversoldCount} item${oversoldCount === 1 ? '' : 's'} show negative/oversold recorded stock and need immediate verification.`);
    }
    if (lowOrOutCount > 0) {
      findings.push(`${lowOrOutCount} item${lowOrOutCount === 1 ? '' : 's'} are out of stock or at/below reorder level.`);
    }
    if (ageingCount > 0) {
      findings.push(`${ageingCount} item${ageingCount === 1 ? '' : 's'} are ageing (${config.ageingDays}+ days since last received stock).`);
    }
    if (slowMovingCount > 0) {
      findings.push(`${slowMovingCount} item${slowMovingCount === 1 ? '' : 's'} are slow-moving (${config.slowMovingDays}+ days without a sale), tying up capital.`);
    }
    if (varianceCount > 0) {
      findings.push(
        `${varianceCount} item${varianceCount === 1 ? '' : 's'} show a difference between your physical count and recorded stock (${formatMoney(shrinkageShortageUgx, currency)} shortage).`
      );
    }
    if (findings.length === 0) {
      findings.push('Recorded stock levels look healthy with no low, slow-moving, ageing, or variance alerts.');
    }
  }

  const dataGaps: string[] = [];
  if (physicalCountsEntered === 0 && data.inventory.length > 0) {
    dataGaps.push('No physical stock counts have been entered yet. Enter actual counted quantities above to detect shrinkage or recording errors.');
  }
  if (missingCostCount > 0) {
    dataGaps.push(`${missingCostCount} inventory item${missingCostCount === 1 ? ' has' : 's have'} no unit cost, so ${missingCostCount === 1 ? 'its' : 'their'} stock value at risk is excluded.`);
  }
  if (missingDateCount > 0) {
    dataGaps.push(`${missingDateCount} stocked item${missingDateCount === 1 ? ' has' : 's have'} no purchase or sale date recorded, so ${missingDateCount === 1 ? 'its' : 'their'} age could not be checked.`);
  }

  const urgentItem =
    items.find((i) => i.flags.includes('count-short')) ||
    items.find((i) => i.flags.includes('oversold')) ||
    items.find((i) => i.flags.includes('out')) ||
    items.find((i) => i.flags.includes('ageing')) ||
    items.find((i) => i.flags.includes('slow-moving')) ||
    items.find((i) => i.flags.includes('low'));

  const recommendedAction: AiTeamRecommendedAction = urgentItem
    ? urgentItem.flags.includes('count-short')
      ? {
          title: `Investigate shortage on ${urgentItem.name}`,
          detail: `Physical count (${urgentItem.physicalCount}) is ${Math.abs(urgentItem.varianceQty || 0)} ${urgentItem.unit} below recorded stock (${urgentItem.recordedQty}). Check unrecorded sales, spoilage, or theft before adjusting Inventory.`,
          targetSheet: 'inventory',
          targetLabel: 'Open Inventory',
        }
      : urgentItem.flags.includes('oversold')
        ? {
            title: `Reconcile oversold stock: ${urgentItem.name}`,
            detail: `Recorded stock is ${urgentItem.recordedQty} ${urgentItem.unit}. Log any missing Stock Purchases or verify the opening quantity.`,
            targetSheet: 'purchases',
            targetLabel: 'Open Purchases',
          }
        : urgentItem.flags.includes('out') || urgentItem.flags.includes('low')
          ? {
              title: `Plan restock for ${urgentItem.name}`,
              detail: `Only ${urgentItem.recordedQty} ${urgentItem.unit} left (reorder level: ${urgentItem.reorderLevel}). Prepare a purchase order when ready.`,
              targetSheet: 'purchases',
              targetLabel: 'Open Purchases',
            }
          : {
              title: `Move ageing/slow stock: ${urgentItem.name}`,
              detail: `${urgentItem.recordedQty} ${urgentItem.unit} remaining${urgentItem.stockValueAtCost !== null ? ` (${formatMoney(urgentItem.stockValueAtCost, currency)} at cost)` : ''}. Inspect grain quality and consider a controlled bundle or wholesale offer.`,
              targetSheet: 'inventory',
              targetLabel: 'Open Inventory',
            }
    : {
        title: 'Run a physical stock count',
        detail: 'Enter counted bags/kg in the physical count column to check for shrinkage or recording differences.',
        targetSheet: 'inventory',
        targetLabel: 'Open Inventory',
      };

  const severity: AiTeamSeverity =
    oversoldCount > 0 || shrinkageShortageUgx > 0
      ? 'critical'
      : ageingCount > 0 || slowMovingCount > 0 || lowOrOutCount > 0
        ? 'warning'
        : dataGaps.length > 0
          ? 'info'
          : 'ok';

  return {
    id: 'stock',
    name: 'Stock Keeper',
    role: 'Low, slow-moving, ageing stock & count variances',
    severity,
    moneyAtRiskUgx,
    moneyAtRiskLabel: 'Tied-up slow/ageing stock + shortages',
    moneyAtRiskExplanation:
      'Combined cost value of slow-moving or ageing stock (counted once per item) plus the cost value of any physical count shortages.',
    findings,
    dataGaps,
    recordsUsed: [
      { label: 'Inventory SKUs', count: data.inventory.length, detail: `${physicalCountsEntered} with physical count entered` },
      { label: 'Sales Invoices', count: data.sales.length, detail: 'Used for remaining qty & last sale date' },
      { label: 'Stock Purchases', count: data.purchases.length, detail: `${receivedPurchasesCount} received entries linked` },
    ],
    recommendedAction,
    items,
    lowOrOutCount,
    oversoldCount,
    slowMovingCount,
    ageingCount,
    varianceCount,
    physicalCountsEntered,
    tiedUpStockValueUgx: Math.round(tiedUpValue),
    shrinkageShortageUgx: Math.round(shrinkageShortageUgx),
  };
}

function buildDebtCollector(
  data: WorkbookData,
  config: AiTeamConfig,
  currency: CurrencyCode,
  refMs: number
): DebtCollectorReport {
  const businessName = data.profile?.businessName?.trim() || 'our store';
  const paymentInfo = data.profile?.bankInfo?.trim() || '';
  const phoneByCustomer = new Map<string, string>();
  for (const c of data.customers) {
    const key = (c.name || '').trim().toLowerCase();
    if (key && c.phone?.trim()) phoneByCustomer.set(key, c.phone.trim());
  }

  const linkedReceipts = new Set<string>();
  const linkedSaleIds = new Set<string>();
  const rows: Omit<DebtorFollowUpRow, 'priorityRank'>[] = [];
  let missingPhoneCount = 0;
  let missingDueDateCount = 0;

  const cashLedger = buildCashRevenueLedger(data);
  const creditGiven = cashLedger.totalCreditGiven;
  const writtenOffDebts = cashLedger.totalWrittenOffDebts;

  for (const cr of data.customerCredits || []) {
    if (isCreditWrittenOff(cr)) continue;
    const bal = round2(Math.max(0, Number(cr.balance) || 0));
    if (bal <= 0.01) continue;
    const recNo = (cr.receiptNo || '').trim().toUpperCase();
    if (recNo) linkedReceipts.add(recNo);
    if (cr.saleId) linkedSaleIds.add(cr.saleId);
    if (Array.isArray(cr.saleIds)) {
      for (const sid of cr.saleIds) linkedSaleIds.add(sid);
    }

    const baseDateMs = parseDateMs(cr.date);
    const explicitDueMs = parseDateMs(cr.dueDate);
    let dueMs: number | null = explicitDueMs;
    let dueDateSource: DebtorFollowUpRow['dueDateSource'] = 'recorded';
    let dueDateIso = cr.dueDate ? cr.dueDate.slice(0, 10) : '';

    if (dueMs === null) {
      missingDueDateCount += 1;
      dueDateSource = 'default-term';
      if (baseDateMs !== null) {
        dueMs = baseDateMs + config.overdueDefaultDays * 86_400_000;
        dueDateIso = isoFromMs(dueMs);
      }
    }

    const daysOverdue =
      dueMs !== null && refMs > dueMs
        ? Math.round((refMs - dueMs) / 86_400_000)
        : 0;
    const isOverdue = cr.status === 'Overdue' || daysOverdue > 0;
    const phone =
      (cr.customerPhone || '').trim() ||
      phoneByCustomer.get((cr.customerName || '').trim().toLowerCase()) ||
      '';
    if (!phone) missingPhoneCount += 1;

    const priorityScore = (isOverdue ? 1_000_000 : 0) + daysOverdue * 10_000 + Math.min(bal, 999_999) / 100;
    const refLabel = cr.creditRef || cr.receiptNo || 'Credit account';
    const paymentLine = paymentInfo ? ` Payment details: ${paymentInfo}.` : '';
    const draftMessage = isOverdue
      ? daysOverdue >= 15
        ? `Hello ${cr.customerName}, this is a polite reminder from ${businessName}. Your balance of ${formatMoney(bal, currency)} (${refLabel}${dueDateIso ? `, due ${dueDateIso}` : ''}) is now ${daysOverdue} days overdue. Please arrange settlement or reply to agree on a payment date.${paymentLine} Thank you.`
        : `Hello ${cr.customerName}, friendly reminder from ${businessName}: your balance of ${formatMoney(bal, currency)} (${refLabel}${dueDateIso ? `, due ${dueDateIso}` : ''}) is ${daysOverdue > 0 ? `${daysOverdue} day${daysOverdue === 1 ? '' : 's'} overdue` : 'now due'}. Kindly clear at your earliest convenience.${paymentLine} Thank you.`
      : `Hello ${cr.customerName}, just a gentle note from ${businessName} regarding your open balance of ${formatMoney(bal, currency)} (${refLabel}${dueDateIso ? `, due ${dueDateIso}` : ''}). Please let us know if you need any details.${paymentLine} Thank you.`;

    rows.push({
      id: `cr-${cr.id}`,
      source: 'credit',
      ref: refLabel,
      customerName: cr.customerName || 'Unnamed Customer',
      customerPhone: phone,
      date: (cr.date || '').slice(0, 10),
      dueDate: dueDateIso || 'Not recorded',
      dueDateSource,
      balance: bal,
      daysOverdue,
      isOverdue,
      priorityScore,
      itemsSummary: cr.itemsSummary || 'Credit purchase',
      draftMessage,
    });
  }

  for (const s of data.sales) {
    if (isSaleVoidedOrRefunded(s, data.posReceipts || [])) continue;
    if (isSaleWrittenOff(s)) continue;
    if (s.status !== 'Pending' && s.status !== 'Overdue') continue;
    if (linkedSaleIds.has(s.id)) continue;
    const noteReceiptMatch = (s.notes || '').match(/POS Receipt\s+([A-Za-z0-9-]+)/i);
    if (noteReceiptMatch?.[1] && linkedReceipts.has(noteReceiptMatch[1].toUpperCase())) continue;

    const bd = cashLedger.saleBreakdownById.get(s.id);
    const bal = bd ? round2(bd.outstandingBalance) : round2(Math.max(0, Number(s.balanceDue ?? s.total) || 0));
    if (bal <= 0.01) continue;

    missingDueDateCount += 1;
    const saleMs = parseDateMs(s.date);
    const dueMs = saleMs !== null ? saleMs + config.overdueDefaultDays * 86_400_000 : null;
    const dueDateIso = dueMs !== null ? isoFromMs(dueMs) : '';
    const daysOverdue =
      dueMs !== null && refMs > dueMs
        ? Math.round((refMs - dueMs) / 86_400_000)
        : 0;
    const isOverdue = s.status === 'Overdue' || daysOverdue > 0;
    const phone = phoneByCustomer.get((s.customerName || '').trim().toLowerCase()) || '';
    if (!phone) missingPhoneCount += 1;

    const priorityScore = (isOverdue ? 1_000_000 : 0) + daysOverdue * 10_000 + Math.min(bal, 999_999) / 100;
    const refLabel = s.invoiceNo || 'Invoice';
    const paymentLine = paymentInfo ? ` Payment details: ${paymentInfo}.` : '';
    const draftMessage = isOverdue
      ? `Hello ${s.customerName}, friendly reminder from ${businessName}: invoice ${refLabel} (${s.itemDescription || 'order'}) has an unpaid balance of ${formatMoney(bal, currency)}${daysOverdue > 0 ? `, ${daysOverdue} day${daysOverdue === 1 ? '' : 's'} past the ${config.overdueDefaultDays}-day term` : ''}. Please let us know when you can settle.${paymentLine} Thank you.`
      : `Hello ${s.customerName}, a quick note from ${businessName}: invoice ${refLabel} has an open balance of ${formatMoney(bal, currency)}${dueDateIso ? ` (due ${dueDateIso})` : ''}. Thank you for your business.${paymentLine}`;

    rows.push({
      id: `sale-${s.id}`,
      source: 'sale',
      ref: refLabel,
      customerName: s.customerName || 'Unnamed Customer',
      customerPhone: phone,
      date: (s.date || '').slice(0, 10),
      dueDate: dueDateIso || 'Not recorded',
      dueDateSource: 'default-term',
      balance: bal,
      daysOverdue,
      isOverdue,
      priorityScore,
      itemsSummary: s.itemDescription || 'Sale invoice',
      draftMessage,
    });
  }

  rows.sort((a, b) => b.priorityScore - a.priorityScore || b.balance - a.balance);
  const ranked: DebtorFollowUpRow[] = rows.map((r, idx) => ({ ...r, priorityRank: idx + 1 }));

  const totalOpenDebt = Math.round(ranked.reduce((s, r) => s + r.balance, 0));
  const overdueRows = ranked.filter((r) => r.isOverdue);
  const totalOverdueDebt = Math.round(overdueRows.reduce((s, r) => s + r.balance, 0));

  const findings: string[] = [];
  if (ranked.length === 0) {
    findings.push('No unpaid customer credits or pending/overdue invoices were found.');
  } else {
    if (overdueRows.length > 0) {
      const first = overdueRows[0];
      findings.push(
        `${overdueRows.length} account${overdueRows.length === 1 ? '' : 's'} are overdue totaling ${formatMoney(totalOverdueDebt, currency)}. Follow up ${first.customerName} first (${formatMoney(first.balance, currency)}, ${first.daysOverdue} days overdue).`
      );
    } else {
      findings.push(`${ranked.length} open credit account${ranked.length === 1 ? '' : 's'} totaling ${formatMoney(totalOpenDebt, currency)}; none are overdue yet.`);
    }
    if (missingPhoneCount > 0) {
      findings.push(`${missingPhoneCount} debtor record${missingPhoneCount === 1 ? '' : 's'} have no phone number on file.`);
    }
  }

  const dataGaps: string[] = [];
  if (missingDueDateCount > 0) {
    dataGaps.push(
      `${missingDueDateCount} open debt${missingDueDateCount === 1 ? '' : 's'} have no explicit due date recorded, so a ${config.overdueDefaultDays}-day default credit term was used.`
    );
  }
  if (missingPhoneCount > 0) {
    dataGaps.push(`${missingPhoneCount} debtor${missingPhoneCount === 1 ? '' : 's'} are missing a phone number in Credit & Debtors or Customers.`);
  }
  if (!paymentInfo) {
    dataGaps.push('No Mobile Money/bank payment details are saved in Business Profile, so draft reminders omit payment numbers.');
  }

  const topDebtor = ranked[0];
  const recommendedAction: AiTeamRecommendedAction = topDebtor
    ? {
        title: `Follow up ${topDebtor.customerName} first`,
        detail: `Copy the drafted reminder for ${formatMoney(topDebtor.balance, currency)} (${topDebtor.ref}) and send it yourself via WhatsApp or phone once approved.`,
        targetSheet: topDebtor.source === 'credit' ? 'credit' : 'sales',
        targetLabel: topDebtor.source === 'credit' ? 'Open Credit & Debtors' : 'Open Sales',
      }
    : {
        title: 'No urgent debt follow-up needed',
        detail: 'All recorded customer accounts are currently paid.',
        targetSheet: 'credit',
        targetLabel: 'Open Credit & Debtors',
      };

  const severity: AiTeamSeverity =
    overdueRows.some((r) => r.daysOverdue >= 15)
      ? 'critical'
      : overdueRows.length > 0
        ? 'warning'
        : ranked.length > 0
          ? 'info'
          : 'ok';

  return {
    id: 'debt',
    name: 'Debt Collector',
    role: 'Overdue debts, priority ranking & draft reminders',
    severity,
    moneyAtRiskUgx: totalOverdueDebt,
    moneyAtRiskLabel: 'Total overdue balance',
    moneyAtRiskExplanation:
      'Total unpaid balance on credit records and unlinked sales invoices that are marked Overdue or past their due date (or default credit term).',
    findings,
    dataGaps,
    recordsUsed: [
      { label: 'Credit & Debtors', count: (data.customerCredits || []).length, detail: 'Open/partial/overdue balances' },
      { label: 'Sales Invoices', count: data.sales.length, detail: 'Unlinked Pending/Overdue balances' },
      { label: 'Customers', count: data.customers.length, detail: 'Phone lookup for reminders' },
    ],
    recommendedAction,
    debtors: ranked,
    totalOpenDebt,
    totalOverdueDebt,
    creditGiven,
    writtenOffDebts,
    overdueCount: overdueRows.length,
    missingPhoneCount,
    missingDueDateCount,
  };
}

function buildExpenseController(
  data: WorkbookData,
  currency: CurrencyCode
): ExpenseControllerReport {
  const totalExpenses = round2(data.expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const byCategory = new Map<string, { total: number; count: number; months: Map<string, number> }>();
  const allMonths = new Set<string>();

  for (const e of data.expenses) {
    const cat = (e.category || '').trim() || 'Uncategorized';
    const amt = Math.max(0, Number(e.amount) || 0);
    const monthKey = (e.date || '').slice(0, 7);
    const validMonth = /^\d{4}-\d{2}$/.test(monthKey) ? monthKey : '';
    if (validMonth) allMonths.add(validMonth);

    let entry = byCategory.get(cat);
    if (!entry) {
      entry = { total: 0, count: 0, months: new Map() };
      byCategory.set(cat, entry);
    }
    entry.total += amt;
    entry.count += 1;
    if (validMonth) {
      entry.months.set(validMonth, (entry.months.get(validMonth) || 0) + amt);
    }
  }

  const sortedMonths = Array.from(allMonths).sort();
  const latestMonthKey = sortedMonths.length > 0 ? sortedMonths[sortedMonths.length - 1] : null;
  const previousMonthKey = sortedMonths.length >= 2 ? sortedMonths[sortedMonths.length - 2] : null;

  const categories: ExpenseCategoryRow[] = [];
  let unusualIncreaseTotal = 0;

  for (const [category, info] of byCategory.entries()) {
    const sharePct = totalExpenses > 0 ? (info.total / totalExpenses) * 100 : 0;
    const latestMonthAmount = latestMonthKey ? info.months.get(latestMonthKey) || 0 : 0;
    const previousMonthAmount = previousMonthKey ? info.months.get(previousMonthKey) || 0 : null;
    const changeAmount =
      previousMonthAmount !== null ? round2(latestMonthAmount - previousMonthAmount) : null;
    const changePct =
      previousMonthAmount !== null && previousMonthAmount > 0
        ? Math.round(((latestMonthAmount - previousMonthAmount) / previousMonthAmount) * 1000) / 10
        : null;
    const isUnusualIncrease =
      previousMonthAmount !== null &&
      changeAmount !== null &&
      changeAmount >= 50_000 &&
      (previousMonthAmount === 0 ? latestMonthAmount >= 100_000 : changePct !== null && changePct >= 20);
    if (isUnusualIncrease && changeAmount !== null) {
      unusualIncreaseTotal += changeAmount;
    }
    categories.push({
      category,
      totalAmount: round2(info.total),
      count: info.count,
      sharePct: Math.round(sharePct * 10) / 10,
      latestMonthAmount: round2(latestMonthAmount),
      previousMonthAmount: previousMonthAmount !== null ? round2(previousMonthAmount) : null,
      changeAmount,
      changePct,
      isUnusualIncrease,
    });
  }

  categories.sort((a, b) => {
    if (a.isUnusualIncrease !== b.isUnusualIncrease) return a.isUnusualIncrease ? -1 : 1;
    return b.totalAmount - a.totalAmount;
  });

  // Tukey upper-fence outlier scan across individual expenses
  const outliers: ExpenseOutlierRow[] = [];
  let outlierExcessTotal = 0;
  const amounts = data.expenses
    .map((e) => Math.max(0, Number(e.amount) || 0))
    .sort((a, b) => a - b);
  if (amounts.length >= 4) {
    const q1 = quartile(amounts, 0.25);
    const q3 = quartile(amounts, 0.75);
    const iqr = q3 - q1;
    const upperFence = q3 + 1.5 * iqr;
    if (iqr > 0) {
      for (const e of data.expenses) {
        const amt = Number(e.amount) || 0;
        if (amt > upperFence) {
          outliers.push({
            id: e.id,
            refNo: e.refNo || 'EXP',
            date: (e.date || '').slice(0, 10),
            category: e.category || 'Uncategorized',
            vendor: e.vendor || 'Unspecified',
            amount: round2(amt),
            fence: Math.round(upperFence),
          });
          outlierExcessTotal += amt - upperFence;
        }
      }
      outliers.sort((a, b) => b.amount - a.amount);
    }
  }

  const flaggedCategories = categories.filter((c) => c.isUnusualIncrease);
  const moneyAtRiskUgx = Math.round(
    flaggedCategories.length > 0 ? unusualIncreaseTotal : outlierExcessTotal
  );

  const findings: string[] = [];
  if (data.expenses.length === 0) {
    findings.push('No expense records are entered yet, so spending trends cannot be analyzed.');
  } else {
    const top = [...categories].sort((a, b) => b.totalAmount - a.totalAmount)[0];
    if (top) {
      findings.push(
        `Largest expense category is ${top.category}: ${formatMoney(top.totalAmount, currency)} (${top.sharePct}% of total ${formatMoney(totalExpenses, currency)}).`
      );
    }
    if (flaggedCategories.length > 0) {
      const biggestJump = flaggedCategories[0];
      findings.push(
        `${flaggedCategories.length} categor${flaggedCategories.length === 1 ? 'y' : 'ies'} jumped sharply in ${latestMonthKey} vs ${previousMonthKey} (led by ${biggestJump.category}, +${formatMoney(biggestJump.changeAmount || 0, currency)}${biggestJump.changePct !== null ? ` / +${biggestJump.changePct}%` : ''}).`
      );
    } else if (sortedMonths.length >= 2) {
      findings.push(`No category increased sharply (≥20% and ≥UGX 50,000) between ${previousMonthKey} and ${latestMonthKey}.`);
    }
    if (outliers.length > 0) {
      findings.push(`${outliers.length} single expense entr${outliers.length === 1 ? 'y' : 'ies'} exceeded your normal spending range.`);
    }
  }

  const dataGaps: string[] = [];
  if (data.expenses.length === 0) {
    dataGaps.push('No Expenses records found yet.');
  } else if (sortedMonths.length < 2) {
    dataGaps.push('Fewer than 2 months of expense dates are recorded, so month-over-month increase detection is not available yet.');
  }
  const uncatCount = data.expenses.filter((e) => !(e.category || '').trim()).length;
  if (uncatCount > 0) {
    dataGaps.push(`${uncatCount} expense${uncatCount === 1 ? '' : 's'} have no category assigned.`);
  }

  const targetCat = flaggedCategories[0] || [...categories].sort((a, b) => b.totalAmount - a.totalAmount)[0];
  const recommendedAction: AiTeamRecommendedAction = targetCat
    ? targetCat.isUnusualIncrease
      ? {
          title: `Review ${targetCat.category} spending`,
          detail: `${targetCat.category} rose by ${formatMoney(targetCat.changeAmount || 0, currency)} in ${latestMonthKey}. Check receipts for one-off costs, waste, or higher vendor charges.`,
          targetSheet: 'expenses',
          targetLabel: 'Open Expenses',
        }
      : {
          title: `Check savings in ${targetCat.category}`,
          detail: `${targetCat.category} accounts for ${targetCat.sharePct}% of total expenses (${formatMoney(targetCat.totalAmount, currency)}). Review top vendors for bulk or lower-cost options.`,
          targetSheet: 'expenses',
          targetLabel: 'Open Expenses',
        }
    : {
        title: 'Log daily expenses consistently',
        detail: 'Record transport, loading, packaging, rent, and utilities in Expenses so unusual jumps can be caught early.',
        targetSheet: 'expenses',
        targetLabel: 'Open Expenses',
      };

  const severity: AiTeamSeverity =
    flaggedCategories.length > 0
      ? 'warning'
      : outliers.length > 0
        ? 'warning'
        : dataGaps.length > 0
          ? 'info'
          : 'ok';

  return {
    id: 'expenses',
    name: 'Expense Controller',
    role: 'Category spend, unusual jumps & cost cuts',
    severity,
    moneyAtRiskUgx,
    moneyAtRiskLabel: flaggedCategories.length > 0 ? 'Unusual monthly increase' : 'Outlier spend above norm',
    moneyAtRiskExplanation:
      flaggedCategories.length > 0
        ? 'Total UGX increase in categories that rose by at least 20% and UGX 50,000 compared with the previous recorded month.'
        : 'Excess amount on individual expenses above the Tukey upper fence (Q3 + 1.5 × IQR) when fewer than 2 months are flagged.',
    findings,
    dataGaps,
    recordsUsed: [
      { label: 'Expenses', count: data.expenses.length, detail: `${categories.length} categories across ${sortedMonths.length} month${sortedMonths.length === 1 ? '' : 's'}` },
    ],
    recommendedAction,
    categories,
    outliers,
    totalExpenses,
    latestMonthKey,
    previousMonthKey,
    monthsAvailable: sortedMonths.length,
    flaggedCategoryCount: flaggedCategories.length,
  };
}

function buildSalesManager(
  data: WorkbookData,
  config: AiTeamConfig,
  currency: CurrencyCode,
  refMs: number
): SalesManagerReport {
  const businessName = data.profile?.businessName?.trim() || 'our store';
  const cashLedger = buildCashRevenueLedger(data);
  const totalSalesRevenue = cashLedger.totalCashRevenue;

  // Best products by cash-basis revenue & proportional profit
  const productMap = new Map<string, { name: string; qty: number; rev: number; cogs: number; missingCost: boolean }>();
  for (const s of data.sales) {
    if (isSaleVoidedOrRefunded(s, data.posReceipts || [])) continue;
    const name = (s.itemDescription || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    let entry = productMap.get(key);
    if (!entry) {
      entry = { name, qty: 0, rev: 0, cogs: 0, missingCost: false };
      productMap.set(key, entry);
    }
    const bd = cashLedger.saleBreakdownById.get(s.id);
    const fullRev = Number(s.total) || 0;
    const fullQty = Number(s.quantity) || 0;
    const paidRatio = fullRev > 0 && bd ? bd.totalRecognizedRevenue / fullRev : 0;
    entry.qty += fullQty * paidRatio;
    entry.rev = round2(entry.rev + (bd ? bd.totalRecognizedRevenue : 0));
    const fullCogs = bd ? bd.fullCogs : 0;
    if (fullCogs > 0) {
      entry.cogs = round2(entry.cogs + (bd ? bd.totalRecognizedCogs : 0));
    } else if (fullRev > 0) {
      entry.missingCost = true;
    }
  }

  const bestProducts: SalesProductRankRow[] = Array.from(productMap.values())
    .map((p) => {
      const hasProfit = !p.missingCost && p.cogs > 0;
      const grossProfit = hasProfit ? round2(p.rev - p.cogs) : null;
      const marginPct = hasProfit && p.rev > 0 ? Math.round(((p.rev - p.cogs) / p.rev) * 1000) / 10 : null;
      return {
        itemName: p.name,
        qtySold: round2(p.qty),
        revenue: round2(p.rev),
        grossProfit,
        marginPct,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  // Customers (directory + sales)
  const dirByKey = new Map<string, { name: string; phone: string }>();
  for (const c of data.customers) {
    const name = (c.name || '').trim();
    if (!name) continue;
    dirByKey.set(name.toLowerCase(), { name, phone: (c.phone || '').trim() });
  }

  const custMap = new Map<
    string,
    { name: string; phone: string; orderCount: number; totalSpent: number; lastMs: number | null; lastDate: string | null; lastItem: string }
  >();

  for (const [key, dir] of dirByKey.entries()) {
    custMap.set(key, {
      name: dir.name,
      phone: dir.phone,
      orderCount: 0,
      totalSpent: 0,
      lastMs: null,
      lastDate: null,
      lastItem: '',
    });
  }

  for (const s of data.sales) {
    if (isSaleVoidedOrRefunded(s, data.posReceipts || [])) continue;
    const rawName = (s.customerName || '').trim();
    if (!rawName || rawName.toLowerCase() === 'walk-in customer') continue;
    const key = rawName.toLowerCase();
    let entry = custMap.get(key);
    if (!entry) {
      entry = {
        name: rawName,
        phone: dirByKey.get(key)?.phone || '',
        orderCount: 0,
        totalSpent: 0,
        lastMs: null,
        lastDate: null,
        lastItem: '',
      };
      custMap.set(key, entry);
    }
    entry.orderCount += 1;
    const bd = cashLedger.saleBreakdownById.get(s.id);
    entry.totalSpent = round2(entry.totalSpent + (bd ? bd.totalRecognizedRevenue : 0));
    const ms = parseDateMs(s.date);
    if (ms !== null && (entry.lastMs === null || ms >= entry.lastMs)) {
      entry.lastMs = ms;
      entry.lastDate = s.date.slice(0, 10);
      entry.lastItem = (s.itemDescription || '').trim();
    } else if (!entry.lastItem && s.itemDescription) {
      entry.lastItem = s.itemDescription.trim();
    }
  }

  const allCustomers: SalesCustomerRow[] = Array.from(custMap.values()).map((c) => {
    const daysSinceLastOrder = c.lastMs !== null ? daysBetween(c.lastMs, refMs) : null;
    const isInactive =
      c.orderCount > 0 &&
      daysSinceLastOrder !== null &&
      daysSinceLastOrder >= config.inactiveCustomerDays;
    const avgOrderValue = c.orderCount > 0 ? round2(c.totalSpent / c.orderCount) : 0;
    const estimatedAtRiskUgx = isInactive ? round2(avgOrderValue) : 0;

    const draftOfferMessage = c.lastItem
      ? `Hello ${c.name}, we hope you are well! It has been a while since your last order of ${c.lastItem} at ${businessName}. Fresh stock is available now — reply if you would like today's prices or to reserve bags for pickup/delivery.`
      : `Hello ${c.name}, greetings from ${businessName}! Fresh grain and produce stock is available this week. Reply to check current prices or place an order.`;

    return {
      name: c.name,
      phone: c.phone,
      orderCount: c.orderCount,
      totalSpent: round2(c.totalSpent),
      avgOrderValue,
      lastOrderDate: c.lastDate,
      daysSinceLastOrder,
      lastItem: c.lastItem,
      isInactive,
      estimatedAtRiskUgx,
      draftOfferMessage,
    };
  });

  const bestCustomers = allCustomers
    .filter((c) => c.orderCount > 0)
    .sort((a, b) => b.totalSpent - a.totalSpent);
  const inactiveCustomers = allCustomers
    .filter((c) => c.isInactive)
    .sort((a, b) => b.totalSpent - a.totalSpent);

  const moneyAtRiskUgx = Math.round(
    inactiveCustomers.reduce((s, c) => s + c.estimatedAtRiskUgx, 0)
  );
  const inactiveMissingPhoneCount = inactiveCustomers.filter((c) => !c.phone).length;
  const zeroOrderDirCount = allCustomers.filter((c) => c.orderCount === 0).length;

  const findings: string[] = [];
  if (data.sales.length === 0) {
    findings.push('No sales records are entered yet, so best products, customers, and inactive buyers cannot be identified.');
  } else {
    if (bestProducts[0]) {
      findings.push(
        `Top-selling product: ${bestProducts[0].itemName} (${formatMoney(bestProducts[0].revenue, currency)}, ${bestProducts[0].qtySold} units sold).`
      );
    }
    if (bestCustomers[0]) {
      findings.push(
        `Best customer: ${bestCustomers[0].name} (${formatMoney(bestCustomers[0].totalSpent, currency)} across ${bestCustomers[0].orderCount} order${bestCustomers[0].orderCount === 1 ? '' : 's'}).`
      );
    }
    if (inactiveCustomers.length > 0) {
      findings.push(
        `${inactiveCustomers.length} repeat customer${inactiveCustomers.length === 1 ? '' : 's'} have not bought in ${config.inactiveCustomerDays}+ days (est. ${formatMoney(moneyAtRiskUgx, currency)} per missed order cycle).`
      );
    } else if (bestCustomers.length > 0) {
      findings.push(`All named buyers have purchased within the last ${config.inactiveCustomerDays} days.`);
    }
  }

  const dataGaps: string[] = [];
  if (data.sales.length === 0) {
    dataGaps.push('No Sales records found yet.');
  }
  if (data.customers.length === 0) {
    dataGaps.push('No Customers directory entries found. Add customer phone numbers to prepare follow-up offers.');
  }
  if (inactiveMissingPhoneCount > 0) {
    dataGaps.push(`${inactiveMissingPhoneCount} inactive customer${inactiveMissingPhoneCount === 1 ? '' : 's'} are missing a phone number.`);
  }
  if (zeroOrderDirCount > 0) {
    dataGaps.push(`${zeroOrderDirCount} directory customer${zeroOrderDirCount === 1 ? '' : 's'} have zero recorded sales (not counted as lapsed buyers).`);
  }

  const topInactive = inactiveCustomers[0];
  const recommendedAction: AiTeamRecommendedAction = topInactive
    ? {
        title: `Reconnect with ${topInactive.name}`,
        detail: `Last bought ${topInactive.lastItem || 'goods'} ${topInactive.daysSinceLastOrder} days ago (avg order ${formatMoney(topInactive.avgOrderValue, currency)}). Review and send the drafted message yourself when ready.`,
        targetSheet: 'customers',
        targetLabel: 'Open Customers',
      }
    : bestProducts[0]
      ? {
          title: `Keep ${bestProducts[0].itemName} in stock`,
          detail: `It leads revenue at ${formatMoney(bestProducts[0].revenue, currency)}. Check Inventory so you never run out on peak market days.`,
          targetSheet: 'sales',
          targetLabel: 'Open Sales',
        }
      : {
          title: 'Record customer names on sales',
          detail: 'Attach customer names on invoices and POS receipts to track repeat buyers and inactive accounts.',
          targetSheet: 'customers',
          targetLabel: 'Open Customers',
        };

  const severity: AiTeamSeverity =
    inactiveCustomers.length > 0 ? 'warning' : dataGaps.length > 0 ? 'info' : 'ok';

  return {
    id: 'sales',
    name: 'Sales Manager',
    role: 'Best products, loyal buyers & inactive win-back drafts',
    severity,
    moneyAtRiskUgx,
    moneyAtRiskLabel: 'Estimated missed order cycle',
    moneyAtRiskExplanation:
      'Sum of the average past order value for each named customer who has not purchased in the last inactive-window days (estimate from recorded sales only).',
    findings,
    dataGaps,
    recordsUsed: [
      { label: 'Sales Invoices', count: data.sales.length, detail: 'Walk-in sales excluded from inactive list' },
      { label: 'Customers', count: data.customers.length, detail: `${zeroOrderDirCount} without sales yet` },
      { label: 'Inventory SKUs', count: data.inventory.length, detail: 'Cost lookup for product profit' },
    ],
    recommendedAction,
    bestProducts,
    bestCustomers,
    inactiveCustomers,
    totalSalesRevenue,
    inactiveMissingPhoneCount,
  };
}

export function runAiTeamAnalysis(
  data: WorkbookData,
  partialConfig?: Partial<AiTeamConfig>,
  referenceDate?: string | Date
): AiTeamReport {
  const currency: CurrencyCode = data.profile?.currency || 'UGX';
  const config = sanitizeConfig(partialConfig);
  const ref = resolveReferenceDate(referenceDate);

  const profit = buildProfitAnalyst(data, config, currency);
  const stock = buildStockKeeper(data, config, currency, ref.ms);
  const debt = buildDebtCollector(data, config, currency, ref.ms);
  const expenses = buildExpenseController(data, currency);
  const sales = buildSalesManager(data, config, currency, ref.ms);

  const allAssistants: AiTeamAssistantBase[] = [profit, stock, debt, expenses, sales];
  const severityRank: Record<AiTeamSeverity, number> = {
    critical: 0,
    warning: 1,
    info: 2,
    ok: 3,
  };

  const dailySummary: AiTeamUrgentAction[] = allAssistants
    .filter((a) => a.severity !== 'ok' || a.moneyAtRiskUgx > 0)
    .sort((a, b) => {
      const s = severityRank[a.severity] - severityRank[b.severity];
      if (s !== 0) return s;
      return b.moneyAtRiskUgx - a.moneyAtRiskUgx;
    })
    .slice(0, 3)
    .map((a) => ({
      id: `urgent-${a.id}`,
      assistantId: a.id,
      assistantName: a.name,
      severity: a.severity,
      title: a.recommendedAction.title,
      finding: a.findings[0] || a.recommendedAction.detail,
      moneyAtRiskUgx: a.moneyAtRiskUgx,
      moneyAtRiskNote: a.moneyAtRiskLabel,
      recommendedAction: a.recommendedAction,
    }));

  // If fewer than 3 urgent items exist, pad from remaining healthy assistants only if there's data
  if (dailySummary.length < 3) {
    const used = new Set(dailySummary.map((d) => d.assistantId));
    for (const a of allAssistants) {
      if (used.has(a.id)) continue;
      dailySummary.push({
        id: `urgent-${a.id}`,
        assistantId: a.id,
        assistantName: a.name,
        severity: a.severity,
        title: a.recommendedAction.title,
        finding: a.findings[0] || a.recommendedAction.detail,
        moneyAtRiskUgx: a.moneyAtRiskUgx,
        moneyAtRiskNote: a.moneyAtRiskLabel,
        recommendedAction: a.recommendedAction,
      });
      if (dailySummary.length === 3) break;
    }
  }

  const totalEstimatedRiskUgx = allAssistants.reduce((s, a) => s + a.moneyAtRiskUgx, 0);

  return {
    referenceDate: ref.iso,
    currency,
    config,
    dailySummary,
    assistants: { profit, stock, debt, expenses, sales },
    totalEstimatedRiskUgx,
  };
}
