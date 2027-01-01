import { calculateSaleCOGS } from './formatters';
import { round2 } from './validation';
import type {
  CustomerCreditRecord,
  InventoryItem,
  PosAccountEntry,
  PosReceipt,
  PurchaseRecord,
  SaleRecord,
  WorkbookData,
} from '../types/workbook';

export type CashRevenueEventType = 'sale_payment' | 'credit_repayment' | 'refund';

export interface CashRevenueEvent {
  id: string;
  type: CashRevenueEventType;
  /** YYYY-MM-DD date when money was actually received or refunded. */
  date: string;
  /** Positive for money received (sale_payment, credit_repayment), negative for refund. */
  revenue: number;
  /** Proportional COGS recognized (or reversed on refund) using the same ratio as money received. */
  cogs: number;
  /** Linked sale id when matched to a single SaleRecord. */
  saleId: string | null;
  /** Linked credit record id when applicable. */
  creditId: string | null;
  /** Linked sale origin date (YYYY-MM-DD) when known. */
  originSaleDate: string | null;
  /** Item description (for product-level reports when linked to a sale). */
  itemDescription: string;
  /** Customer name (for customer-level reports). */
  customerName: string;
  /** Reference number (invoice, receipt, credit ref, or payment ref). */
  refNo: string;
  /** True if a repayment or refund lacked linked sale cost data so COGS could not be computed. */
  missingCostBasis: boolean;
  /** True when the repayment settles debt from an earlier calendar year. */
  isPriorYearDebt: boolean;
  /** Optional quantity equivalent in proportion to payment ratio (for reference). */
  proportionalQty: number;
}

export interface SaleCashBreakdown {
  saleId: string;
  invoiceNo: string;
  date: string;
  customerName: string;
  itemDescription: string;
  fullSaleValue: number;
  fullCogs: number;
  costRatio: number;
  /** Money actually received on the sale date (excluding later repayments). */
  paidAtSale: number;
  /** COGS recognized on the sale date (fullCogs * paidAtSale / fullSaleValue). */
  cogsAtSale: number;
  /** Unpaid portion at the time of sale (Credit given). Remains visible even after repayment/write-off. */
  creditGiven: number;
  /** Total repayments allocated to this sale across all dates. */
  repaymentsReceived: number;
  /** Refund amount applied to this sale across all dates. */
  refundsApplied: number;
  /** Total net cash recognized across all dates for this sale. */
  totalRecognizedRevenue: number;
  /** Total proportional COGS recognized across all dates for this sale. */
  totalRecognizedCogs: number;
  /** Current remaining collectible balance (0 if paid, voided, refunded, or written off). */
  outstandingBalance: number;
  /** Written-off balance (excluded from outstandingDebts, never counted as revenue). */
  writtenOffBalance: number;
  isVoidedOrRefunded: boolean;
  isWrittenOff: boolean;
  /** True if this sale is linked to a CustomerCreditRecord (so caller won't double-count credit/debt). */
  linkedCreditId: string | null;
}

export interface DebtItemSummary {
  id: string;
  source: 'credit' | 'sale';
  ref: string;
  date: string;
  dueDate: string;
  customerName: string;
  originalAmount: number;
  creditGiven: number;
  paidAmount: number;
  balance: number;
  isWrittenOff: boolean;
  isOverdue: boolean;
}

export interface CashRevenueLedger {
  events: CashRevenueEvent[];
  saleBreakdowns: SaleCashBreakdown[];
  saleBreakdownById: Map<string, SaleCashBreakdown>;
  /** Total gross face value of all non-voided sales (kept recorded on Sales sheet). */
  totalFullSalesValue: number;
  /** Total money received on sale dates. */
  totalSaleDatePayments: number;
  /** Total debt repayments received across all dates (Cash, MoMo, Bank). */
  totalDebtRepayments: number;
  /** Total refunds deducted from active sales. */
  totalRefunds: number;
  /** Net cash-basis revenue = saleDatePayments + debtRepayments - refunds. */
  totalCashRevenue: number;
  /** Total proportional COGS recognized. */
  totalRecognizedCogs: number;
  /** Total Credit given (unpaid portion of non-voided sales + standalone manual credits). */
  totalCreditGiven: number;
  /** Total Outstanding debts currently owed (excludes paid, voided, refunded, and written-off). */
  totalOutstandingDebts: number;
  /** Total Written-off debts (never counted as revenue, excluded from outstanding debts). */
  totalWrittenOffDebts: number;
  /** Total value of voided/refunded sales excluded from revenue. */
  totalVoidedOrRefundedValue: number;
  /** Count of credit repayment events without linked sale cost data. */
  repaymentsWithoutCostBasisCount: number;
  /** Deduplicated list of open (collectible) customer debts. */
  outstandingDebtItems: DebtItemSummary[];
  /** Deduplicated list of written-off customer debts. */
  writtenOffDebtItems: DebtItemSummary[];
  /** Total non-voided sale count. */
  activeSaleCount: number;
}

export interface CashPeriodMetrics {
  /** Cash-basis revenue in range = saleDatePayments + debtRepayments - refunds. */
  cashRevenue: number;
  /** Face value of all non-voided sales dated in range. */
  fullSalesValue: number;
  /** Money received at the time of sale for sales dated in range. */
  saleDatePayments: number;
  /** Debt repayments received in range (includes prior-year / prior-period debts!). */
  debtRepaymentsReceived: number;
  /** Debt repayments received in range that originated in a strictly earlier calendar year. */
  priorYearDebtRepaymentsReceived: number;
  /** Refunds applied in range. */
  refundsOut: number;
  /** Proportional COGS recognized in range. */
  recognizedCogs: number;
  /** Gross profit = cashRevenue - recognizedCogs. */
  grossProfit: number;
  /** Gross margin % on cashRevenue. */
  grossMarginPct: number;
  /** Credit given on sales/manual credits dated in range. */
  creditGiven: number;
  /** Outstanding debts currently owed (optionally scoped to sales/credits dated <= asOfDate). */
  outstandingDebts: number;
  /** Written-off debts. */
  writtenOffDebts: number;
  /** Collection ratio = saleDatePayments / fullSalesValue * 100 (for sales dated in range). */
  collectionRatioPct: number;
  /** Number of non-voided sales dated in range. */
  saleCount: number;
  /** Number of cash revenue events in range. */
  eventCount: number;
}

const VOID_REFUND_PATTERN =
  /\b(voided|refunded|cancelled|canceled)\b|(?<!no\s)\b(void|refund)\b/i;

const WRITE_OFF_PATTERN =
  /\b(written[\s-]?off|write[\s-]?off|bad[\s-]?debt|forgiven|irrecoverable)\b/i;

function normStr(val?: string | null): string {
  return (val || '').trim().toLowerCase();
}

function normCode(val?: string | null): string {
  return (val || '').trim().toUpperCase();
}

function validISO(raw?: string | null): string {
  const s = (raw || '').trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi);
}

function extractYear(iso: string): string {
  return /^\d{4}/.test(iso) ? iso.slice(0, 4) : '';
}

function matchesPositiveMarker(text: string | undefined | null, regex: RegExp): boolean {
  if (!text) return false;
  return regex.test(text);
}

export function isReceiptVoidedOrRefunded(receipt?: PosReceipt | null): boolean {
  if (!receipt) return false;
  return receipt.status === 'Voided' || receipt.status === 'Refunded';
}

export function isSaleVoidedOrRefunded(
  sale: SaleRecord,
  receipts: PosReceipt[] = []
): boolean {
  const invCode = normCode(sale.invoiceNo);
  const linkedReceipt = receipts.find(
    (r) =>
      r.saleId === sale.id ||
      (r.saleIds && r.saleIds.includes(sale.id)) ||
      (invCode && normCode(r.receiptNo) === invCode)
  );
  if (isReceiptVoidedOrRefunded(linkedReceipt)) return true;
  if (matchesPositiveMarker(String(sale.status || ''), VOID_REFUND_PATTERN)) return true;
  if (matchesPositiveMarker(sale.notes, VOID_REFUND_PATTERN)) return true;
  return false;
}

export function isCreditWrittenOff(credit?: CustomerCreditRecord | null): boolean {
  if (!credit) return false;
  const statusStr = String(credit.status || '');
  return (
    matchesPositiveMarker(statusStr, WRITE_OFF_PATTERN) ||
    matchesPositiveMarker(credit.notes, WRITE_OFF_PATTERN)
  );
}

export function isSaleWrittenOff(sale?: SaleRecord | null): boolean {
  if (!sale) return false;
  const statusStr = String(sale.status || '');
  return (
    matchesPositiveMarker(statusStr, WRITE_OFF_PATTERN) ||
    matchesPositiveMarker(sale.notes, WRITE_OFF_PATTERN)
  );
}

function getSaleCurrentPaid(sale: SaleRecord): number {
  const total = round2(Math.max(0, Number(sale.total) || 0));
  if (total <= 0) return 0;
  if (typeof sale.amountPaid === 'number' && Number.isFinite(sale.amountPaid)) {
    return round2(clamp(sale.amountPaid, 0, total));
  }
  if (typeof sale.balanceDue === 'number' && Number.isFinite(sale.balanceDue)) {
    return round2(clamp(total - sale.balanceDue, 0, total));
  }
  return sale.status === 'Paid' ? total : 0;
}

function findLinkedSalesForCredit(
  credit: CustomerCreditRecord,
  sales: SaleRecord[],
  activeSaleIds: Set<string>
): SaleRecord[] {
  const explicitIds = new Set(
    [credit.saleId || '', ...(credit.saleIds || [])].filter(Boolean)
  );
  const rcpCode = normCode(credit.receiptNo);
  const matched = sales.filter((s) => {
    if (!activeSaleIds.has(s.id)) return false;
    if (explicitIds.has(s.id)) return true;
    if (rcpCode && normCode(s.invoiceNo) === rcpCode) return true;
    return false;
  });
  return matched;
}

function deduplicateAccountEntries(entries: PosAccountEntry[]): PosAccountEntry[] {
  const seenIds = new Set<string>();
  const seenSigs = new Set<string>();
  const result: PosAccountEntry[] = [];
  for (const e of entries) {
    if (e.id && seenIds.has(e.id)) continue;
    const refNorm = normCode(e.refNo);
    const sig = refNorm
      ? `${e.entryType}|${e.direction}|${validISO(e.date)}|${round2(Number(e.amount) || 0)}|${refNorm}`
      : `${e.entryType}|${e.direction}|${validISO(e.date)}|${round2(Number(e.amount) || 0)}|${normStr(e.description)}|${e.id}`;
    if (refNorm && seenSigs.has(sig)) continue;
    if (e.id) seenIds.add(e.id);
    if (refNorm) seenSigs.add(sig);
    result.push(e);
  }
  return result;
}

function matchCreditForAccountEntry(
  entry: PosAccountEntry,
  credits: CustomerCreditRecord[]
): CustomerCreditRecord | null {
  const hay = `${entry.refNo || ''} ${entry.description || ''} ${entry.notes || ''}`.toUpperCase();
  if (!hay.trim()) return null;

  // 1. Exact creditRef match (longest first to avoid partial prefix collision)
  const byRef = [...credits]
    .filter((c) => normCode(c.creditRef).length >= 3)
    .sort((a, b) => normCode(b.creditRef).length - normCode(a.creditRef).length);
  for (const c of byRef) {
    const ref = normCode(c.creditRef);
    if (hay.includes(ref)) return c;
  }

  // 2. Exact receiptNo match
  const byRcp = [...credits]
    .filter((c) => normCode(c.receiptNo).length >= 3)
    .sort((a, b) => normCode(b.receiptNo).length - normCode(a.receiptNo).length);
  for (const c of byRcp) {
    const rcp = normCode(c.receiptNo);
    if (hay.includes(rcp)) return c;
  }

  // 3. Unique customer name match (only when unambiguous)
  const entryDescLower = normStr(entry.description);
  const custMatches = credits.filter((c) => {
    const name = normStr(c.customerName);
    return name.length >= 3 && entryDescLower.includes(name);
  });
  if (custMatches.length === 1) return custMatches[0];

  return null;
}

function matchSalesForRefundEntry(
  entry: PosAccountEntry,
  sales: SaleRecord[],
  activeSaleIds: Set<string>
): SaleRecord[] {
  const hay = `${entry.refNo || ''} ${entry.description || ''} ${entry.notes || ''}`.toUpperCase();
  const strippedRef = normCode(entry.refNo).replace(/^RF-/, '');
  const matched = sales.filter((s) => {
    if (!activeSaleIds.has(s.id)) return false;
    const inv = normCode(s.invoiceNo);
    if (!inv || inv.length < 3) return false;
    if (strippedRef && strippedRef === inv) return true;
    return hay.includes(inv);
  });
  return matched;
}

function matchSalesDirectlyForRepayment(
  entry: PosAccountEntry,
  sales: SaleRecord[],
  activeSaleIds: Set<string>
): SaleRecord[] {
  const hay = `${entry.refNo || ''} ${entry.description || ''} ${entry.notes || ''}`.toUpperCase();
  if (!hay.trim()) return [];
  return sales.filter((s) => {
    if (!activeSaleIds.has(s.id)) return false;
    const inv = normCode(s.invoiceNo);
    return inv.length >= 3 && hay.includes(inv);
  });
}

export interface BuildCashLedgerOptions {
  /** Optional ISO date string (YYYY-MM-DD) for evaluating overdue status. */
  referenceDate?: string;
}

/**
 * Builds the single source of truth for cash-basis revenue and proportional COGS across the app.
 *
 * Rules:
 * - Revenue on a date = money received at sale time + debt repayments received on that date - refunds on active sales.
 * - Unpaid amounts do NOT count as revenue on the sale date.
 * - COGS is recognized in the exact same proportion as money received (fullCogs * payment / fullSaleValue).
 * - Debt paid in a later month or new year counts as revenue & proportional COGS on that payment date/year.
 * - Credit given and Outstanding debts are tracked separately.
 * - Part-payments, voids, refunds, and written-off debts are never double-counted.
 * - Original records are never mutated.
 */
export function buildCashRevenueLedger(
  data: Pick<WorkbookData, 'sales' | 'inventory' | 'purchases'> &
    Partial<Pick<WorkbookData, 'posReceipts' | 'posAccounts' | 'customerCredits'>>,
  options: BuildCashLedgerOptions = {}
): CashRevenueLedger {
  const sales = data.sales || [];
  const inventory: InventoryItem[] = data.inventory || [];
  const purchases: PurchaseRecord[] = data.purchases || [];
  const receipts: PosReceipt[] = data.posReceipts || [];
  const posAccounts: PosAccountEntry[] = data.posAccounts || [];
  const credits: CustomerCreditRecord[] = data.customerCredits || [];

  const refDate =
    validISO(options.referenceDate) ||
    new Date().toISOString().slice(0, 10);

  // 1. Identify active (non-voided, non-refunded) vs voided sales
  const activeSales: SaleRecord[] = [];
  const activeSaleIds = new Set<string>();
  let totalVoidedOrRefundedValue = 0;

  for (const s of sales) {
    if (isSaleVoidedOrRefunded(s, receipts)) {
      totalVoidedOrRefundedValue += Math.max(0, Number(s.total) || 0);
      continue;
    }
    activeSales.push(s);
    activeSaleIds.add(s.id);
  }

  // 2. Link CustomerCreditRecord rows <-> SaleRecord rows
  const creditToSales = new Map<string, SaleRecord[]>();
  const saleToCreditId = new Map<string, string>();
  const creditById = new Map<string, CustomerCreditRecord>();

  for (const c of credits) {
    creditById.set(c.id, c);
    const linked = findLinkedSalesForCredit(c, activeSales, activeSaleIds);
    creditToSales.set(c.id, linked);
    for (const s of linked) {
      if (!saleToCreditId.has(s.id)) {
        saleToCreditId.set(s.id, c.id);
      }
    }
  }

  // 3. Collect & deduplicate posted Credit Repayment and Refund Out entries from posAccounts
  const uniqueAccounts = deduplicateAccountEntries(posAccounts);
  const postedRepayments = uniqueAccounts
    .filter(
      (e) =>
        e.entryType === 'Credit Repayment' &&
        e.direction === 'In' &&
        e.status !== 'Pending' &&
        (Number(e.amount) || 0) > 0 &&
        validISO(e.date) !== ''
    )
    .sort((a, b) => validISO(a.date).localeCompare(validISO(b.date)));

  const postedRefunds = uniqueAccounts
    .filter(
      (e) =>
        e.entryType === 'Refund Out' &&
        e.direction === 'Out' &&
        e.status !== 'Pending' &&
        (Number(e.amount) || 0) > 0 &&
        validISO(e.date) !== ''
    )
    .sort((a, b) => validISO(a.date).localeCompare(validISO(b.date)));

  // 4. Match repayments to credits / sales and compute allocated repayments per sale & credit
  interface MatchedRepayment {
    id: string;
    date: string;
    amount: number;
    refNo: string;
    credit: CustomerCreditRecord | null;
    sales: SaleRecord[];
    customerName: string;
  }

  const matchedRepayments: MatchedRepayment[] = [];
  const acctRepayByCreditId = new Map<string, number>();

  for (const e of postedRepayments) {
    const credit = matchCreditForAccountEntry(e, credits);
    const amt = round2(Number(e.amount) || 0);
    let linkedSales: SaleRecord[] = [];
    if (credit) {
      linkedSales = creditToSales.get(credit.id) || [];
      acctRepayByCreditId.set(
        credit.id,
        round2((acctRepayByCreditId.get(credit.id) || 0) + amt)
      );
    } else {
      linkedSales = matchSalesDirectlyForRepayment(e, activeSales, activeSaleIds);
    }
    const customerName =
      credit?.customerName ||
      linkedSales[0]?.customerName ||
      (e.description || '').replace(/^Credit repayment\s*[—–-]\s*/i, '').trim() ||
      'Customer';
    matchedRepayments.push({
      id: e.id || `rep-${e.date}-${amt}-${e.refNo || ''}`,
      date: validISO(e.date),
      amount: amt,
      refNo: e.refNo || credit?.creditRef || '',
      credit,
      sales: linkedSales,
      customerName,
    });
  }

  // Handle legacy CustomerCreditRecord where paidAmount exceeds logged posAccounts repayments
  // AND lastPaymentDate is strictly after credit.date (indicating a later repayment without an account entry).
  for (const c of credits) {
    const lastPayIso = validISO(c.lastPaymentDate);
    const creditDateIso = validISO(c.date);
    const paid = round2(Math.max(0, Number(c.paidAmount) || 0));
    if (!lastPayIso || !creditDateIso || lastPayIso <= creditDateIso || paid <= 0.01) {
      continue;
    }
    const logged = acctRepayByCreditId.get(c.id) || 0;
    const unloggedGap = round2(paid - logged);
    // Estimate down payment from linked sales or receipt only when recorded cleanly
    const linked = creditToSales.get(c.id) || [];
    const linkedReceipt = receipts.find(
      (r) =>
        (c.receiptId && r.id === c.receiptId) ||
        (normCode(c.receiptNo) && normCode(r.receiptNo) === normCode(c.receiptNo))
    );
    // If credit came from POS with a deposit on sale date, the 'Sale In' entry in posAccounts tells us exact deposit!
    const saleInAmount = linkedReceipt
      ? uniqueAccounts
          .filter(
            (e) =>
              e.entryType === 'Sale In' &&
              e.direction === 'In' &&
              e.status !== 'Pending' &&
              normCode(e.refNo) === normCode(linkedReceipt.receiptNo)
          )
          .reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
      : 0;
    const impliedLaterRepay = round2(Math.max(0, unloggedGap - saleInAmount));
    if (impliedLaterRepay > 0.01) {
      acctRepayByCreditId.set(c.id, round2(logged + impliedLaterRepay));
      matchedRepayments.push({
        id: `legacy-rep-${c.id}-${lastPayIso}`,
        date: lastPayIso,
        amount: impliedLaterRepay,
        refNo: c.creditRef || c.receiptNo || '',
        credit: c,
        sales: linked,
        customerName: c.customerName || 'Customer',
      });
    }
  }

  // Sort all repayment events chronologically so caps apply in date order
  matchedRepayments.sort((a, b) => a.date.localeCompare(b.date));

  // 5. Initialize per-sale metadata (fullSaleValue, fullCogs, currentPaid)
  const saleState = new Map<
    string,
    {
      sale: SaleRecord;
      fullSaleValue: number;
      fullCogs: number;
      costRatio: number;
      currentPaid: number;
      paidAtSale: number;
      cogsAtSale: number;
      repaymentsAllocated: number;
      refundsApplied: number;
      isWrittenOff: boolean;
      linkedCreditId: string | null;
      allocatedRepaymentEvents: Array<{ rep: MatchedRepayment; amount: number }>;
    }
  >();

  for (const s of activeSales) {
    const fullSaleValue = round2(Math.max(0, Number(s.total) || 0));
    const fullCogs = round2(Math.max(0, calculateSaleCOGS(s, inventory, purchases)));
    // Do NOT clamp costRatio to 1: below-cost sales must recognize proportional loss!
    const costRatio = fullSaleValue > 0 ? fullCogs / fullSaleValue : 0;
    const currentPaid = getSaleCurrentPaid(s);
    const linkedCreditId = saleToCreditId.get(s.id) || null;
    const linkedCredit = linkedCreditId ? creditById.get(linkedCreditId) : null;
    const isWrittenOff = isSaleWrittenOff(s) || isCreditWrittenOff(linkedCredit);
    saleState.set(s.id, {
      sale: s,
      fullSaleValue,
      fullCogs,
      costRatio,
      currentPaid,
      paidAtSale: currentPaid, // will subtract allocated repayments below
      cogsAtSale: 0,
      repaymentsAllocated: 0,
      refundsApplied: 0,
      isWrittenOff,
      linkedCreditId,
      allocatedRepaymentEvents: [],
    });
  }

  // 6. Allocate each repayment across its linked sales (in order, capped by currentPaid / remaining room)
  // This ensures we accurately subtract later repayments from sale.amountPaid so paidAtSale is NEVER double-counted!
  const unlinkedRepayments: MatchedRepayment[] = [];

  for (const rep of matchedRepayments) {
    if (rep.sales.length === 0) {
      unlinkedRepayments.push(rep);
      continue;
    }

    // Track total repayable ceiling on linked sales (currentPaid minus already-allocated repayments)
    let remaining = rep.amount;
    const eligible = rep.sales
      .map((s) => saleState.get(s.id)!)
      .filter(Boolean)
      .sort((a, b) => a.sale.date.localeCompare(b.sale.date));

    // Pass 1: Allocate against sales whose currentPaid still exceeds allocated repayments
    for (const st of eligible) {
      if (remaining <= 0.005) break;
      const room = round2(Math.max(0, st.currentPaid - st.repaymentsAllocated));
      if (room <= 0.005) continue;
      const slice = round2(Math.min(room, remaining));
      st.repaymentsAllocated = round2(st.repaymentsAllocated + slice);
      st.allocatedRepaymentEvents.push({ rep, amount: slice });
      remaining = round2(Math.max(0, remaining - slice));
    }

    // Pass 2: If a sale's record wasn't updated (e.g., legacy data where sale.status stayed 'Pending' and amountPaid wasn't bumped)
    // allocate against remaining unpaid fullSaleValue room so repayment is still recognized once on payment date.
    if (remaining > 0.005) {
      for (const st of eligible) {
        if (remaining <= 0.005) break;
        const room = round2(Math.max(0, st.fullSaleValue - st.repaymentsAllocated));
        if (room <= 0.005) continue;
        const slice = round2(Math.min(room, remaining));
        st.repaymentsAllocated = round2(st.repaymentsAllocated + slice);
        st.allocatedRepaymentEvents.push({ rep, amount: slice });
        remaining = round2(Math.max(0, remaining - slice));
      }
    }

    // If repayment exceeded all linked sale values (rare overpayment/unmatched remainder), track as unlinked
    if (remaining > 0.005) {
      unlinkedRepayments.push({ ...rep, amount: remaining });
    }
  }

  // 7. Compute exact paidAtSale & emit sale_payment + credit_repayment events
  const events: CashRevenueEvent[] = [];
  let totalFullSalesValue = 0;
  let totalSaleDatePayments = 0;
  let totalDebtRepayments = 0;
  let totalRefunds = 0;
  let totalRecognizedCogs = 0;
  let totalCreditGiven = 0;
  let repaymentsWithoutCostBasisCount = 0;

  const saleBreakdowns: SaleCashBreakdown[] = [];
  const saleBreakdownById = new Map<string, SaleCashBreakdown>();

  for (const st of saleState.values()) {
    const s = st.sale;
    const saleDate = validISO(s.date) || s.date || '';

    // paidAtSale = currentPaid - repaymentsAllocated, clamped [0, fullSaleValue]
    // Also check Sale In entry if sale had zero amountPaid? No, getSaleCurrentPaid handles legacy Paid/Pending.
    const rawPaidAtSale = round2(st.currentPaid - st.repaymentsAllocated);
    const paidAtSale = round2(clamp(rawPaidAtSale, 0, st.fullSaleValue));
    const cogsAtSale = round2(paidAtSale * st.costRatio);
    st.paidAtSale = paidAtSale;
    st.cogsAtSale = cogsAtSale;

    const creditGiven = round2(Math.max(0, st.fullSaleValue - paidAtSale));
    totalFullSalesValue = round2(totalFullSalesValue + st.fullSaleValue);
    totalCreditGiven = round2(totalCreditGiven + creditGiven);

    if (paidAtSale > 0.005) {
      totalSaleDatePayments = round2(totalSaleDatePayments + paidAtSale);
      totalRecognizedCogs = round2(totalRecognizedCogs + cogsAtSale);
      events.push({
        id: `sp-${s.id}`,
        type: 'sale_payment',
        date: saleDate,
        revenue: paidAtSale,
        cogs: cogsAtSale,
        saleId: s.id,
        creditId: st.linkedCreditId,
        originSaleDate: saleDate,
        itemDescription: s.itemDescription || 'Sale item',
        customerName: s.customerName || 'Walk-in Customer',
        refNo: s.invoiceNo || s.id,
        missingCostBasis: st.fullSaleValue > 0 && st.fullCogs <= 0,
        isPriorYearDebt: false,
        proportionalQty:
          st.fullSaleValue > 0
            ? (Number(s.quantity) || 0) * (paidAtSale / st.fullSaleValue)
            : 0,
      });
    }

    // Emit allocated repayment events on their exact payment date, capped so total never exceeds fullSaleValue!
    let cumRev = paidAtSale;
    let cumCogs = cogsAtSale;
    let totalRepayForSale = 0;

    for (const { rep, amount } of st.allocatedRepaymentEvents) {
      const capLeft = round2(Math.max(0, st.fullSaleValue - cumRev));
      const recognized = round2(Math.min(amount, capLeft));
      if (recognized <= 0.005) continue;
      const repCogs = round2(recognized * st.costRatio);
      cumRev = round2(cumRev + recognized);
      cumCogs = round2(cumCogs + repCogs);
      totalRepayForSale = round2(totalRepayForSale + recognized);
      totalDebtRepayments = round2(totalDebtRepayments + recognized);
      totalRecognizedCogs = round2(totalRecognizedCogs + repCogs);

      const saleYear = extractYear(saleDate);
      const repYear = extractYear(rep.date);
      const isPriorYearDebt = Boolean(saleYear && repYear && repYear > saleYear);

      events.push({
        id: `rep-${rep.id}-${s.id}`,
        type: 'credit_repayment',
        date: rep.date,
        revenue: recognized,
        cogs: repCogs,
        saleId: s.id,
        creditId: rep.credit?.id || st.linkedCreditId,
        originSaleDate: saleDate,
        itemDescription: s.itemDescription || 'Sale item',
        customerName: s.customerName || rep.customerName,
        refNo: rep.refNo || s.invoiceNo || s.id,
        missingCostBasis: st.fullSaleValue > 0 && st.fullCogs <= 0,
        isPriorYearDebt,
        proportionalQty:
          st.fullSaleValue > 0
            ? (Number(s.quantity) || 0) * (recognized / st.fullSaleValue)
            : 0,
      });
    }

    st.repaymentsAllocated = totalRepayForSale;
  }

  // 8. Emit unlinked repayment events (e.g., manual credit entry or archived prior-year sale)
  for (const rep of unlinkedRepayments) {
    if (rep.amount <= 0.005) continue;
    const originDate = validISO(rep.credit?.date);
    const originYear = extractYear(originDate);
    const repYear = extractYear(rep.date);
    const isPriorYearDebt = Boolean(originYear && repYear && repYear > originYear);

    totalDebtRepayments = round2(totalDebtRepayments + rep.amount);
    repaymentsWithoutCostBasisCount += 1;

    events.push({
      id: `rep-${rep.id}-unlinked`,
      type: 'credit_repayment',
      date: rep.date,
      revenue: rep.amount,
      cogs: 0,
      saleId: null,
      creditId: rep.credit?.id || null,
      originSaleDate: originDate || null,
      itemDescription: rep.credit?.itemsSummary || 'Debt repayment',
      customerName: rep.customerName,
      refNo: rep.refNo,
      missingCostBasis: true,
      isPriorYearDebt,
      proportionalQty: 0,
    });
  }

  // 9. Handle refunds on ACTIVE (non-deleted, non-voided) sales only.
  // (Normal POS refunds delete the SaleRecord from data.sales; subtracting Refund Out again would double-deduct!)
  for (const rf of postedRefunds) {
    const matchedSales = matchSalesForRefundEntry(rf, activeSales, activeSaleIds);
    if (matchedSales.length === 0) continue;

    let remRefund = round2(Number(rf.amount) || 0);
    for (const s of matchedSales) {
      if (remRefund <= 0.005) break;
      const st = saleState.get(s.id)!;
      const recognizedSoFar = round2(
        Math.max(0, st.paidAtSale + st.repaymentsAllocated - st.refundsApplied)
      );
      if (recognizedSoFar <= 0.005) continue;
      const slice = round2(Math.min(recognizedSoFar, remRefund));
      const cogsRev = round2(slice * st.costRatio);
      st.refundsApplied = round2(st.refundsApplied + slice);
      remRefund = round2(Math.max(0, remRefund - slice));
      totalRefunds = round2(totalRefunds + slice);
      totalRecognizedCogs = round2(totalRecognizedCogs - cogsRev);

      events.push({
        id: `rf-${rf.id}-${s.id}`,
        type: 'refund',
        date: validISO(rf.date),
        revenue: -slice,
        cogs: -cogsRev,
        saleId: s.id,
        creditId: st.linkedCreditId,
        originSaleDate: validISO(s.date) || null,
        itemDescription: s.itemDescription || 'Refunded item',
        customerName: s.customerName || 'Customer',
        refNo: rf.refNo || s.invoiceNo || s.id,
        missingCostBasis: st.fullSaleValue > 0 && st.fullCogs <= 0,
        isPriorYearDebt: false,
        proportionalQty:
          st.fullSaleValue > 0
            ? -(Number(s.quantity) || 0) * (slice / st.fullSaleValue)
            : 0,
      });
    }
  }

  // 10. Finalize per-sale breakdowns and compute Credit Given / Outstanding Debts / Written-Off Debts
  const outstandingDebtItems: DebtItemSummary[] = [];
  const writtenOffDebtItems: DebtItemSummary[] = [];
  let totalOutstandingDebts = 0;
  let totalWrittenOffDebts = 0;

  // Track credit records that exist so we never double-count a linked sale's balance
  const processedCreditIds = new Set<string>();

  for (const c of credits) {
    const linked = creditToSales.get(c.id) || [];
    const bal = round2(Math.max(0, Number(c.balance) || 0));
    const orig = round2(Math.max(0, Number(c.originalAmount) || 0));
    const paid = round2(Math.max(0, Number(c.paidAmount) || 0));
    const writtenOff = isCreditWrittenOff(c);
    const dueIso = validISO(c.dueDate);
    const overdue = !writtenOff && bal > 0.01 && Boolean(dueIso && dueIso < refDate);

    // If manual / standalone credit with no linked active SaleRecord, include its original amount in creditGiven
    if (linked.length === 0 && orig > 0.01) {
      totalCreditGiven = round2(totalCreditGiven + orig);
    }

    if (bal > 0.01) {
      const summary: DebtItemSummary = {
        id: c.id,
        source: 'credit',
        ref: c.creditRef || c.receiptNo || c.id,
        date: validISO(c.date) || c.date || '',
        dueDate: dueIso,
        customerName: c.customerName || 'Customer',
        originalAmount: orig,
        creditGiven: linked.length === 0 ? orig : round2(
          linked.reduce((sum, s) => {
            const st = saleState.get(s.id);
            return sum + (st ? Math.max(0, st.fullSaleValue - st.paidAtSale) : 0);
          }, 0)
        ),
        paidAmount: paid,
        balance: bal,
        isWrittenOff: writtenOff,
        isOverdue: overdue,
      };
      if (writtenOff) {
        totalWrittenOffDebts = round2(totalWrittenOffDebts + bal);
        writtenOffDebtItems.push(summary);
      } else {
        totalOutstandingDebts = round2(totalOutstandingDebts + bal);
        outstandingDebtItems.push(summary);
      }
    }
    processedCreditIds.add(c.id);
  }

  for (const st of saleState.values()) {
    const s = st.sale;
    const totalRecognizedRevenue = round2(
      Math.max(0, st.paidAtSale + st.repaymentsAllocated - st.refundsApplied)
    );
    const totalRecognizedCogsForSale = round2(totalRecognizedRevenue * st.costRatio);
    const unpaidAmount = round2(
      Math.max(0, st.fullSaleValue - st.paidAtSale - st.repaymentsAllocated)
    );
    // Remaining balance on the sale itself (capped against refunds if refunded)
    const effectiveUnpaid = st.refundsApplied > 0.01 ? 0 : unpaidAmount;
    const isLinkedToCredit = Boolean(st.linkedCreditId && processedCreditIds.has(st.linkedCreditId));

    const outstandingBalance = st.isWrittenOff ? 0 : effectiveUnpaid;
    const writtenOffBalance = st.isWrittenOff ? effectiveUnpaid : 0;

    // Only add unlinked sales to outstanding/written-off debt lists (linked sales are represented by their CustomerCreditRecord!)
    if (!isLinkedToCredit && effectiveUnpaid > 0.01) {
      const dueIso = validISO(s.date);
      const summary: DebtItemSummary = {
        id: s.id,
        source: 'sale',
        ref: s.invoiceNo || s.id,
        date: validISO(s.date) || s.date || '',
        dueDate: dueIso,
        customerName: s.customerName || 'Customer',
        originalAmount: st.fullSaleValue,
        creditGiven: round2(Math.max(0, st.fullSaleValue - st.paidAtSale)),
        paidAmount: round2(st.paidAtSale + st.repaymentsAllocated),
        balance: effectiveUnpaid,
        isWrittenOff: st.isWrittenOff,
        isOverdue: !st.isWrittenOff && s.status === 'Overdue',
      };
      if (st.isWrittenOff) {
        totalWrittenOffDebts = round2(totalWrittenOffDebts + effectiveUnpaid);
        writtenOffDebtItems.push(summary);
      } else {
        totalOutstandingDebts = round2(totalOutstandingDebts + effectiveUnpaid);
        outstandingDebtItems.push(summary);
      }
    }

    const bd: SaleCashBreakdown = {
      saleId: s.id,
      invoiceNo: s.invoiceNo || '',
      date: validISO(s.date) || s.date || '',
      customerName: s.customerName || 'Walk-in Customer',
      itemDescription: s.itemDescription || '',
      fullSaleValue: st.fullSaleValue,
      fullCogs: st.fullCogs,
      costRatio: st.costRatio,
      paidAtSale: st.paidAtSale,
      cogsAtSale: st.cogsAtSale,
      creditGiven: round2(Math.max(0, st.fullSaleValue - st.paidAtSale)),
      repaymentsReceived: st.repaymentsAllocated,
      refundsApplied: st.refundsApplied,
      totalRecognizedRevenue,
      totalRecognizedCogs: totalRecognizedCogsForSale,
      outstandingBalance,
      writtenOffBalance,
      isVoidedOrRefunded: false,
      isWrittenOff: st.isWrittenOff,
      linkedCreditId: st.linkedCreditId,
    };
    saleBreakdowns.push(bd);
    saleBreakdownById.set(s.id, bd);
  }

  // Sort events chronologically
  events.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  const totalCashRevenue = round2(
    totalSaleDatePayments + totalDebtRepayments - totalRefunds
  );

  return {
    events,
    saleBreakdowns,
    saleBreakdownById,
    totalFullSalesValue,
    totalSaleDatePayments,
    totalDebtRepayments,
    totalRefunds,
    totalCashRevenue,
    totalRecognizedCogs: round2(totalRecognizedCogs),
    totalCreditGiven,
    totalOutstandingDebts,
    totalWrittenOffDebts,
    totalVoidedOrRefundedValue: round2(totalVoidedOrRefundedValue),
    repaymentsWithoutCostBasisCount,
    outstandingDebtItems,
    writtenOffDebtItems,
    activeSaleCount: activeSales.length,
  };
}

export interface CashPeriodFilter {
  startDate?: string;
  endDate?: string;
  /** Optional cutoff date for outstanding debts / cumulative view (inclusive YYYY-MM-DD). */
  asOfDate?: string;
  /** Optional calendar year string (e.g., "2026") shorthand for startDate/endDate. */
  year?: string;
  /** Optional month key (e.g., "2026-04") shorthand for startDate/endDate. */
  month?: string;
}

function inDateRange(date: string, start?: string, end?: string, month?: string, year?: string): boolean {
  const d = validISO(date);
  if (!d) return !start && !end && !month && !year;
  if (month && d.slice(0, 7) !== month) return false;
  if (year && d.slice(0, 4) !== year) return false;
  if (start && d < start) return false;
  if (end && d > end) return false;
  return true;
}

export function computeCashPeriodMetrics(
  ledger: CashRevenueLedger,
  filter: CashPeriodFilter = {}
): CashPeriodMetrics {
  const { startDate, endDate, month, year, asOfDate } = filter;
  let saleDatePayments = 0;
  let debtRepaymentsReceived = 0;
  let priorYearDebtRepaymentsReceived = 0;
  let refundsOut = 0;
  let recognizedCogs = 0;
  let eventCount = 0;

  for (const ev of ledger.events) {
    if (!inDateRange(ev.date, startDate, endDate, month, year)) continue;
    eventCount += 1;
    recognizedCogs = round2(recognizedCogs + ev.cogs);
    if (ev.type === 'sale_payment') {
      saleDatePayments = round2(saleDatePayments + ev.revenue);
    } else if (ev.type === 'credit_repayment') {
      debtRepaymentsReceived = round2(debtRepaymentsReceived + ev.revenue);
      if (ev.isPriorYearDebt) {
        priorYearDebtRepaymentsReceived = round2(
          priorYearDebtRepaymentsReceived + ev.revenue
        );
      }
    } else if (ev.type === 'refund') {
      refundsOut = round2(refundsOut + Math.abs(ev.revenue));
    }
  }

  let fullSalesValue = 0;
  let creditGiven = 0;
  let saleCount = 0;

  for (const sb of ledger.saleBreakdowns) {
    if (!inDateRange(sb.date, startDate, endDate, month, year)) continue;
    fullSalesValue = round2(fullSalesValue + sb.fullSaleValue);
    creditGiven = round2(creditGiven + sb.creditGiven);
    saleCount += 1;
  }

  // Standalone manual credits (not linked to sales) dated in range
  const hasAnyFilter = Boolean(startDate || endDate || month || year);
  if (!hasAnyFilter) {
    creditGiven = ledger.totalCreditGiven;
  }

  // Outstanding debts as of endDate/asOfDate (or current total if no cutoff)
  const cutoff = validISO(asOfDate || endDate);
  let outstandingDebts = ledger.totalOutstandingDebts;
  let writtenOffDebts = ledger.totalWrittenOffDebts;
  if (cutoff) {
    outstandingDebts = round2(
      ledger.outstandingDebtItems
        .filter((d) => !validISO(d.date) || validISO(d.date) <= cutoff)
        .reduce((sum, d) => sum + d.balance, 0)
    );
    writtenOffDebts = round2(
      ledger.writtenOffDebtItems
        .filter((d) => !validISO(d.date) || validISO(d.date) <= cutoff)
        .reduce((sum, d) => sum + d.balance, 0)
    );
  }

  const cashRevenue = round2(saleDatePayments + debtRepaymentsReceived - refundsOut);
  const grossProfit = round2(cashRevenue - recognizedCogs);
  const grossMarginPct = cashRevenue > 0 ? (grossProfit / cashRevenue) * 100 : 0;
  const collectionRatioPct =
    fullSalesValue > 0 ? (saleDatePayments / fullSalesValue) * 100 : 0;

  return {
    cashRevenue,
    fullSalesValue,
    saleDatePayments,
    debtRepaymentsReceived,
    priorYearDebtRepaymentsReceived,
    refundsOut,
    recognizedCogs,
    grossProfit,
    grossMarginPct,
    creditGiven,
    outstandingDebts,
    writtenOffDebts,
    collectionRatioPct,
    saleCount,
    eventCount,
  };
}

export interface CashBucketTotals {
  cashRevenue: number;
  saleDatePayments: number;
  debtRepayments: number;
  priorYearDebtRepayments: number;
  refunds: number;
  cogs: number;
  grossProfit: number;
  fullSalesValue: number;
  creditGiven: number;
  saleCount: number;
}

function emptyBucket(): CashBucketTotals {
  return {
    cashRevenue: 0,
    saleDatePayments: 0,
    debtRepayments: 0,
    priorYearDebtRepayments: 0,
    refunds: 0,
    cogs: 0,
    grossProfit: 0,
    fullSalesValue: 0,
    creditGiven: 0,
    saleCount: 0,
  };
}

export function buildCashMonthlyMap(ledger: CashRevenueLedger): Map<string, CashBucketTotals> {
  const map = new Map<string, CashBucketTotals>();
  const ensure = (key: string) => {
    if (!map.has(key)) map.set(key, emptyBucket());
    return map.get(key)!;
  };
  for (const ev of ledger.events) {
    const d = validISO(ev.date);
    if (!d) continue;
    const b = ensure(d.slice(0, 7));
    b.cashRevenue = round2(b.cashRevenue + ev.revenue);
    b.cogs = round2(b.cogs + ev.cogs);
    if (ev.type === 'sale_payment') {
      b.saleDatePayments = round2(b.saleDatePayments + ev.revenue);
    } else if (ev.type === 'credit_repayment') {
      b.debtRepayments = round2(b.debtRepayments + ev.revenue);
      if (ev.isPriorYearDebt) {
        b.priorYearDebtRepayments = round2(b.priorYearDebtRepayments + ev.revenue);
      }
    } else if (ev.type === 'refund') {
      b.refunds = round2(b.refunds + Math.abs(ev.revenue));
    }
    b.grossProfit = round2(b.cashRevenue - b.cogs);
  }
  for (const sb of ledger.saleBreakdowns) {
    const d = validISO(sb.date);
    if (!d) continue;
    const b = ensure(d.slice(0, 7));
    b.fullSalesValue = round2(b.fullSalesValue + sb.fullSaleValue);
    b.creditGiven = round2(b.creditGiven + sb.creditGiven);
    b.saleCount += 1;
  }
  return map;
}

export function buildCashDailyMap(ledger: CashRevenueLedger): Map<string, CashBucketTotals> {
  const map = new Map<string, CashBucketTotals>();
  const ensure = (key: string) => {
    if (!map.has(key)) map.set(key, emptyBucket());
    return map.get(key)!;
  };
  for (const ev of ledger.events) {
    const d = validISO(ev.date);
    if (!d) continue;
    const b = ensure(d);
    b.cashRevenue = round2(b.cashRevenue + ev.revenue);
    b.cogs = round2(b.cogs + ev.cogs);
    if (ev.type === 'sale_payment') {
      b.saleDatePayments = round2(b.saleDatePayments + ev.revenue);
    } else if (ev.type === 'credit_repayment') {
      b.debtRepayments = round2(b.debtRepayments + ev.revenue);
      if (ev.isPriorYearDebt) {
        b.priorYearDebtRepayments = round2(b.priorYearDebtRepayments + ev.revenue);
      }
    } else if (ev.type === 'refund') {
      b.refunds = round2(b.refunds + Math.abs(ev.revenue));
    }
    b.grossProfit = round2(b.cashRevenue - b.cogs);
  }
  for (const sb of ledger.saleBreakdowns) {
    const d = validISO(sb.date);
    if (!d) continue;
    const b = ensure(d);
    b.fullSalesValue = round2(b.fullSalesValue + sb.fullSaleValue);
    b.creditGiven = round2(b.creditGiven + sb.creditGiven);
    b.saleCount += 1;
  }
  return map;
}

/**
 * Returns the cash-basis revenue & COGS events grouped by a specific key extractor
 * (e.g. product name or customer name).
 */
export function aggregateCashEventsBy(
  ledger: CashRevenueLedger,
  keyFn: (ev: CashRevenueEvent) => string
): Map<string, { revenue: number; cogs: number; grossProfit: number; qty: number; eventCount: number }> {
  const map = new Map<
    string,
    { revenue: number; cogs: number; grossProfit: number; qty: number; eventCount: number }
  >();
  for (const ev of ledger.events) {
    const key = keyFn(ev);
    if (!key) continue;
    const cur = map.get(key) || { revenue: 0, cogs: 0, grossProfit: 0, qty: 0, eventCount: 0 };
    cur.revenue = round2(cur.revenue + ev.revenue);
    cur.cogs = round2(cur.cogs + ev.cogs);
    cur.grossProfit = round2(cur.revenue - cur.cogs);
    cur.qty += ev.proportionalQty;
    cur.eventCount += 1;
    map.set(key, cur);
  }
  return map;
}
