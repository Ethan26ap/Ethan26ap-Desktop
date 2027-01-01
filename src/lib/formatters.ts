import type {
  CurrencyCode,
  ExpenseRecord,
  InventoryItem,
  OnlineOrderRecord,
  PosReceipt,
  PurchaseRecord,
  SaleRecord,
  SupplierRecord,
} from '../types/workbook';
import { clipStr, deriveInventoryStatus, LIMITS } from './validation';

export function formatMoney(amount: number, currency: CurrencyCode = 'UGX'): string {
  const isWhole = currency === 'UGX';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: isWhole ? 0 : 2,
      maximumFractionDigits: isWhole ? 0 : 2,
    }).format(isWhole ? Math.round(amount) : amount);
  } catch {
    return `${currency} ${isWhole ? Math.round(amount).toLocaleString('en-US') : amount.toFixed(2)}`;
  }
}

export function formatCompactMoney(amount: number, currency: CurrencyCode = 'UGX'): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      notation: Math.abs(amount) >= 10000 ? 'compact' : 'standard',
      maximumFractionDigits: Math.abs(amount) >= 10000 ? 1 : 0,
    }).format(amount);
  } catch {
    return `${currency} ${Math.round(amount).toLocaleString('en-US')}`;
  }
}

export function formatDateShort(iso: string): string {
  if (!iso) return '—';
  const parsed = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatAddressLine(parts: {
  streetAddress?: string;
  city?: string;
  stateRegion?: string;
  postalCode?: string;
  country?: string;
}): string {
  return [
    parts.streetAddress,
    parts.city,
    parts.stateRegion,
    parts.postalCode,
    parts.country,
  ]
    .map((p) => (p || '').trim())
    .filter(Boolean)
    .join(', ');
}

export function estimateMonthlyPayroll(rate: number, frequency: string): number {
  if (frequency === 'Bi-Weekly') return rate * 2.1667;
  if (frequency === 'Hourly') return rate * 160;
  return rate;
}

export function localISODate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface CostLookup {
  inventoryCostByKey: Map<string, number>;
  purchaseCostByKey: Map<string, { cost: number; date: string }>;
}

export function buildCostLookup(
  inventory: InventoryItem[],
  purchases: PurchaseRecord[] = []
): CostLookup {
  const inventoryCostByKey = new Map<string, number>();
  for (const item of inventory) {
    const cost = Number(item.unitCost) || 0;
    const nameKey = item.name.trim().toLowerCase();
    const skuKey = (item.sku || '').trim().toLowerCase();
    if (nameKey && !inventoryCostByKey.has(nameKey)) {
      inventoryCostByKey.set(nameKey, cost);
    }
    if (skuKey && !inventoryCostByKey.has(skuKey)) {
      inventoryCostByKey.set(skuKey, cost);
    }
  }

  const purchaseCostByKey = new Map<string, { cost: number; date: string }>();
  for (const pur of purchases) {
    const cost = Number(pur.unitCost) || 0;
    const date = (pur.date || '').slice(0, 10);
    const nameKey = pur.itemName.trim().toLowerCase();
    const skuKey = (pur.sku || '').trim().toLowerCase();
    if (nameKey) {
      const prev = purchaseCostByKey.get(nameKey);
      if (!prev || date > prev.date) {
        purchaseCostByKey.set(nameKey, { cost, date });
      }
    }
    if (skuKey) {
      const prev = purchaseCostByKey.get(skuKey);
      if (!prev || date > prev.date) {
        purchaseCostByKey.set(skuKey, { cost, date });
      }
    }
  }

  return { inventoryCostByKey, purchaseCostByKey };
}

export function calculateSaleCOGS(
  sale: Pick<SaleRecord, 'itemDescription' | 'quantity' | 'unitCost' | 'costOfSales'>,
  inventory: InventoryItem[],
  purchases: PurchaseRecord[] = [],
  costLookup?: CostLookup
): number {
  const qty = Number(sale.quantity) || 0;
  if (typeof sale.costOfSales === 'number' && Number.isFinite(sale.costOfSales) && sale.costOfSales >= 0) {
    return sale.costOfSales;
  }
  if (typeof sale.unitCost === 'number' && Number.isFinite(sale.unitCost) && sale.unitCost >= 0) {
    return qty * sale.unitCost;
  }

  const q = (sale.itemDescription || '').trim().toLowerCase();
  if (!q || qty <= 0) return 0;

  if (costLookup) {
    const invCost = costLookup.inventoryCostByKey.get(q);
    if (invCost !== undefined) return qty * invCost;
    const purEntry = costLookup.purchaseCostByKey.get(q);
    if (purEntry !== undefined) return qty * purEntry.cost;
    return 0;
  }

  const invMatch = inventory.find(
    (item) =>
      item.name.trim().toLowerCase() === q ||
      (item.sku && item.sku.trim().toLowerCase() === q)
  );
  if (invMatch) {
    return qty * (Number(invMatch.unitCost) || 0);
  }

  let bestPur: PurchaseRecord | null = null;
  for (const pur of purchases) {
    if (
      pur.itemName.trim().toLowerCase() === q ||
      (pur.sku && pur.sku.trim().toLowerCase() === q)
    ) {
      if (!bestPur || (pur.date || '') > (bestPur.date || '')) {
        bestPur = pur;
      }
    }
  }
  if (bestPur) {
    return qty * (Number(bestPur.unitCost) || 0);
  }

  return 0;
}

export function calculateTotalCOGS(
  sales: Pick<SaleRecord, 'itemDescription' | 'quantity' | 'unitCost' | 'costOfSales'>[],
  inventory: InventoryItem[],
  purchases: PurchaseRecord[] = []
): number {
  const lookup = buildCostLookup(inventory, purchases);
  return sales.reduce((sum, s) => sum + calculateSaleCOGS(s, inventory, purchases, lookup), 0);
}

export interface ItemStockSalesRow {
  key: string;
  sku: string;
  itemName: string;
  category: string;
  unit: string;
  inInventory: boolean;
  qtyStocked: number;
  qtySold: number;
  qtyLeft: number | null;
  salesRevenue: number;
  status: string;
}

export function buildItemStockSalesSummary(
  inventory: InventoryItem[],
  sales: Pick<SaleRecord, 'itemDescription' | 'category' | 'quantity' | 'total'>[]
): ItemStockSalesRow[] {
  const byName = new Map<string, number>();
  const bySku = new Map<string, number>();
  const reorderByIdx = new Map<number, number>();

  const rows: ItemStockSalesRow[] = inventory.map((item, idx) => {
    const nameKey = item.name.trim().toLowerCase();
    const skuKey = (item.sku || '').trim().toLowerCase();
    if (nameKey && !byName.has(nameKey)) byName.set(nameKey, idx);
    if (skuKey && !bySku.has(skuKey)) bySku.set(skuKey, idx);
    reorderByIdx.set(idx, Number(item.reorderLevel) || 0);
    const stocked = Number(item.quantity) || 0;
    return {
      key: `inv-${item.id || item.sku || idx}`,
      sku: item.sku || '—',
      itemName: item.name,
      category: item.category || '',
      unit: item.unit || 'units',
      inInventory: true,
      qtyStocked: stocked,
      qtySold: 0,
      qtyLeft: stocked,
      salesRevenue: 0,
      status: item.status || 'In Stock',
    };
  });

  const unlisted = new Map<string, ItemStockSalesRow>();

  for (const sale of sales) {
    const rawDesc = (sale.itemDescription || '').trim();
    if (!rawDesc) continue;
    const descKey = rawDesc.toLowerCase();
    const qty = Number(sale.quantity) || 0;
    const rev = Number(sale.total) || 0;

    const matchedIdx = byName.get(descKey) ?? bySku.get(descKey);
    if (matchedIdx !== undefined) {
      rows[matchedIdx].qtySold += qty;
      rows[matchedIdx].salesRevenue += rev;
      continue;
    }

    const existing = unlisted.get(descKey);
    if (existing) {
      existing.qtySold += qty;
      existing.salesRevenue += rev;
    } else {
      unlisted.set(descKey, {
        key: `sale-${descKey}`,
        sku: '—',
        itemName: rawDesc,
        category: sale.category || '',
        unit: 'units',
        inInventory: false,
        qtyStocked: 0,
        qtySold: qty,
        qtyLeft: null,
        salesRevenue: rev,
        status: 'Unlisted',
      });
    }
  }

  return [...rows.map((r, idx) => {
    const qtySold = Math.round(r.qtySold * 100) / 100;
    const qtyStocked = Math.round(r.qtyStocked * 100) / 100;
    const qtyLeft = Math.round((qtyStocked - qtySold) * 100) / 100;
    return {
      ...r,
      qtyStocked,
      qtySold,
      qtyLeft,
      salesRevenue: Math.round(r.salesRevenue * 100) / 100,
      status: deriveInventoryStatus(qtyLeft, reorderByIdx.get(idx) ?? 0),
    };
  }), ...[...unlisted.values()].map((r) => ({
    ...r,
    qtySold: Math.round(r.qtySold * 100) / 100,
    salesRevenue: Math.round(r.salesRevenue * 100) / 100,
  }))]
    .sort((a, b) => {
      if (a.inInventory !== b.inInventory) return a.inInventory ? -1 : 1;
      if (a.inInventory && b.inInventory) {
        return compareSku(a.sku, b.sku, a.itemName, b.itemName);
      }
      return a.itemName.localeCompare(b.itemName);
    });
}

/**
 * Returns a map from inventory item ID to remaining quantity left (qtyStocked - qtySold),
 * matching the exact calculation used by ItemStockSalesSummary and PosTerminalSheet.
 */
export function buildStockLeftByIdMap(
  inventory: InventoryItem[],
  sales: Pick<SaleRecord, 'itemDescription' | 'category' | 'quantity' | 'total'>[]
): Map<string, number> {
  const summaryRows = buildItemStockSalesSummary(inventory, sales);
  const byKey = new Map<string, number>();
  for (const row of summaryRows) {
    if (row.inInventory) {
      byKey.set(row.key, row.qtyLeft ?? 0);
    }
  }
  const map = new Map<string, number>();
  inventory.forEach((item, idx) => {
    const key = `inv-${item.id || item.sku || idx}`;
    const rawLeft = byKey.get(key) ?? (Number(item.quantity) || 0);
    map.set(item.id, Math.round(rawLeft * 100) / 100);
  });
  return map;
}

export interface StockLeftValuation {
  /** Total cost of remaining unsold goods in store: sum(max(0, qtyLeft) * unitCost). */
  costOfGoodsLeft: number;
  /** Total retail value of remaining unsold goods: sum(max(0, qtyLeft) * sellingPrice). */
  retailValueLeft: number;
  unitsStocked: number;
  unitsSold: number;
  unitsLeft: number;
  lowOrOutStockCount: number;
  sellThroughPct: number;
}

/**
 * Computes exact cost and retail valuation of goods remaining in the store across tracked SKUs,
 * derived from qtyStocked - qtySold (never double-deducting Inventory.quantity).
 */
export function computeStockLeftValuation(
  inventory: InventoryItem[],
  sales: Pick<SaleRecord, 'itemDescription' | 'category' | 'quantity' | 'total'>[]
): StockLeftValuation {
  const tracked = buildItemStockSalesSummary(inventory, sales).filter((r) => r.inInventory);
  const byKey = new Map<string, { qtyLeft: number; status: string }>();
  for (const row of tracked) {
    byKey.set(row.key, { qtyLeft: row.qtyLeft ?? 0, status: row.status });
  }

  let costOfGoodsLeftRaw = 0;
  let retailValueLeftRaw = 0;
  let lowOrOutStockCount = 0;

  inventory.forEach((item, idx) => {
    const key = `inv-${item.id || item.sku || idx}`;
    const info = byKey.get(key);
    const rawLeft = info ? info.qtyLeft : Number(item.quantity) || 0;
    const safeLeft = Math.max(0, rawLeft);
    costOfGoodsLeftRaw += safeLeft * (Number(item.unitCost) || 0);
    retailValueLeftRaw += safeLeft * (Number(item.sellingPrice) || 0);
    const status = info?.status || item.status;
    if (status === 'Low Stock' || status === 'Out of Stock') {
      lowOrOutStockCount += 1;
    }
  });

  const unitsStocked = Math.round(tracked.reduce((sum, r) => sum + r.qtyStocked, 0) * 100) / 100;
  const unitsSold = Math.round(tracked.reduce((sum, r) => sum + r.qtySold, 0) * 100) / 100;
  const unitsLeft = Math.round(tracked.reduce((sum, r) => sum + (r.qtyLeft ?? 0), 0) * 100) / 100;
  const sellThroughPct = unitsStocked > 0 ? (unitsSold / unitsStocked) * 100 : 0;

  return {
    costOfGoodsLeft: Math.round(costOfGoodsLeftRaw * 100) / 100,
    retailValueLeft: Math.round(retailValueLeftRaw * 100) / 100,
    unitsStocked,
    unitsSold,
    unitsLeft,
    lowOrOutStockCount,
    sellThroughPct,
  };
}

export interface ItemPurchasedQtySummary {
  receivedQty: number;
  receivedCount: number;
  orderedQty: number;
  orderedCount: number;
}

/**
 * Pulls exact Received (and Ordered) purchase totals from Stock Purchases for each Inventory item.
 * Each purchase is matched to at most one inventory item (by itemId, then SKU, then itemName)
 * so totals are never double-counted or dropped when mixing linked and legacy rows.
 */
export function computePurchasedQtyMap(
  inventory: Pick<InventoryItem, 'id' | 'sku' | 'name'>[],
  purchases: Pick<PurchaseRecord, 'itemId' | 'sku' | 'itemName' | 'quantity' | 'status'>[]
): Map<string, ItemPurchasedQtySummary> {
  const result = new Map<string, ItemPurchasedQtySummary>();
  const validIds = new Set<string>();
  const idBySku = new Map<string, string>();
  const idByName = new Map<string, string>();

  for (const item of inventory) {
    validIds.add(item.id);
    result.set(item.id, { receivedQty: 0, receivedCount: 0, orderedQty: 0, orderedCount: 0 });
    const skuKey = (item.sku || '').trim().toLowerCase();
    const nameKey = (item.name || '').trim().toLowerCase();
    if (skuKey && !idBySku.has(skuKey)) idBySku.set(skuKey, item.id);
    if (nameKey && !idByName.has(nameKey)) idByName.set(nameKey, item.id);
  }

  for (const p of purchases) {
    if (p.status !== 'Received' && p.status !== 'Ordered') continue;
    const qty = Number(p.quantity) || 0;
    const targetId =
      (p.itemId && validIds.has(p.itemId) ? p.itemId : undefined) ||
      idBySku.get((p.sku || '').trim().toLowerCase()) ||
      idByName.get((p.itemName || '').trim().toLowerCase());
    if (!targetId) continue;

    const entry = result.get(targetId);
    if (!entry) continue;
    if (p.status === 'Received') {
      entry.receivedQty = Math.round((entry.receivedQty + qty) * 100) / 100;
      entry.receivedCount += 1;
    } else if (p.status === 'Ordered') {
      entry.orderedQty = Math.round((entry.orderedQty + qty) * 100) / 100;
      entry.orderedCount += 1;
    }
  }

  return result;
}

export interface SupplierOption {
  name: string;
  count: number;
  purchaseCount: number;
  inventoryCount: number;
  inDirectory: boolean;
}

export function buildSupplierOptions(
  suppliers: Pick<SupplierRecord, 'name' | 'status'>[] = [],
  purchases: Pick<PurchaseRecord, 'supplier'>[] = [],
  inventory: Pick<InventoryItem, 'supplier'>[] = []
): SupplierOption[] {
  const map = new Map<string, SupplierOption>();

  const touch = (rawName: string | undefined | null) => {
    const clean = (rawName || '').trim();
    if (!clean) return null;
    const key = clean.toLowerCase();
    let entry = map.get(key);
    if (!entry) {
      entry = {
        name: clean,
        count: 0,
        purchaseCount: 0,
        inventoryCount: 0,
        inDirectory: false,
      };
      map.set(key, entry);
    }
    return entry;
  };

  for (const s of suppliers) {
    if (s.status === 'Inactive') continue;
    const entry = touch(s.name);
    if (entry) {
      entry.name = s.name.trim();
      entry.inDirectory = true;
    }
  }

  for (const p of purchases) {
    const entry = touch(p.supplier);
    if (entry) {
      entry.purchaseCount += 1;
      entry.count += 1;
    }
  }

  for (const i of inventory) {
    const entry = touch(i.supplier);
    if (entry) {
      entry.inventoryCount += 1;
      entry.count += 1;
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    if (a.inDirectory !== b.inDirectory) return a.inDirectory ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

function parseCodeNumber(code: string, prefix: string): number | null {
  const trimmed = (code || '').trim();
  const upperPrefix = prefix.toUpperCase();
  if (trimmed.toUpperCase().startsWith(upperPrefix)) {
    const rest = trimmed.slice(prefix.length).trim();
    if (/^\d+$/.test(rest)) return parseInt(rest, 10);
  }
  const trailing = trimmed.match(/(\d+)$/);
  return trailing ? parseInt(trailing[1], 10) : null;
}

export function nextUniqueCode(
  existingCodes: string[],
  prefix: string,
  startNum: number,
  padLen: number
): string {
  const used = new Set(
    existingCodes.map((c) => (c || '').trim().toUpperCase()).filter(Boolean)
  );
  let candidateNum = Math.max(0, Math.floor(startNum));
  let candidate = `${prefix}${String(candidateNum).padStart(padLen, '0')}`;
  while (used.has(candidate.toUpperCase())) {
    candidateNum += 1;
    candidate = `${prefix}${String(candidateNum).padStart(padLen, '0')}`;
  }
  return candidate;
}

export function ensureUniqueManualCode(
  candidate: string | undefined,
  existingCodes: string[],
  prefix: string,
  startNum: number,
  padLen: number
): string {
  const trimmed = clipStr(candidate || '', LIMITS.code);
  const used = new Set(
    existingCodes.map((c) => (c || '').trim().toUpperCase()).filter(Boolean)
  );
  if (trimmed && !used.has(trimmed.toUpperCase())) {
    return trimmed;
  }
  return nextUniqueCode(existingCodes, prefix, startNum, padLen);
}

const VOID_REFUND_CODE_PATTERN =
  /\b(voided|refunded|cancelled|canceled)\b|(?<!no\s)\b(void|refund)\b/i;

export function isPurchaseVoided(p: Pick<PurchaseRecord, 'status'>): boolean {
  return p.status === 'Cancelled';
}

export function isPosReceiptVoided(r: Pick<PosReceipt, 'status' | 'efrisStatus'>): boolean {
  return r.status === 'Voided' || r.status === 'Refunded' || r.efrisStatus === 'Voided';
}

export function isOnlineOrderVoided(o: Pick<OnlineOrderRecord, 'status' | 'paymentStatus'>): boolean {
  return o.status === 'Cancelled' || o.paymentStatus === 'Refunded';
}

export function isSaleVoided(s: Pick<SaleRecord, 'status' | 'notes'>): boolean {
  return (
    VOID_REFUND_CODE_PATTERN.test(String(s.status || '')) ||
    VOID_REFUND_CODE_PATTERN.test(String(s.notes || ''))
  );
}

export function isExpenseVoided(e: Pick<ExpenseRecord, 'status'>): boolean {
  return VOID_REFUND_CODE_PATTERN.test(String(e.status || ''));
}

function parseStrictPrefixNumber(code: string, prefix: string): number | null {
  const trimmed = (code || '').trim();
  const upperPrefix = prefix.trim().toUpperCase();
  if (!trimmed.toUpperCase().startsWith(upperPrefix)) return null;
  const rest = trimmed.slice(prefix.trim().length).trim();
  return /^\d+$/.test(rest) ? parseInt(rest, 10) : null;
}

export function compareSku(
  skuA: string,
  skuB: string,
  nameA = '',
  nameB = '',
  prefix = 'GRN-'
): number {
  const cleanA = (skuA || '').trim();
  const cleanB = (skuB || '').trim();
  const upperPrefix = prefix.trim().toUpperCase();
  const hasPrefixA = cleanA.toUpperCase().startsWith(upperPrefix);
  const hasPrefixB = cleanB.toUpperCase().startsWith(upperPrefix);

  if (hasPrefixA !== hasPrefixB) return hasPrefixA ? -1 : 1;

  if (hasPrefixA && hasPrefixB) {
    const na = parseStrictPrefixNumber(cleanA, prefix);
    const nb = parseStrictPrefixNumber(cleanB, prefix);
    if (na !== null && nb !== null && na !== nb) return na - nb;
    if (na !== null && nb === null) return -1;
    if (na === null && nb !== null) return 1;
  }

  const codeCmp = cleanA.localeCompare(cleanB, undefined, { numeric: true, sensitivity: 'base' });
  if (codeCmp !== 0) return codeCmp;
  return nameA.localeCompare(nameB);
}

export function sortInventoryBySku(items: InventoryItem[], prefix = 'GRN-'): InventoryItem[] {
  return [...items].sort((a, b) => {
    const cmp = compareSku(a.sku, b.sku, a.name, b.name, prefix);
    return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
  });
}

export function getTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'object' && ts !== null) {
    const maybe = ts as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof maybe.toMillis === 'function') {
      const m = maybe.toMillis();
      return Number.isFinite(m) ? m : 0;
    }
    if (typeof maybe.seconds === 'number') {
      return maybe.seconds * 1000 + Math.round((maybe.nanoseconds || 0) / 1e6);
    }
  }
  return 0;
}

export function normalizeTimeKey(rawTime?: string): string {
  const s = (rawTime || '').trim();
  if (!s) return '';
  const m12 = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i.exec(s);
  if (m12) {
    let hh = Number(m12[1]) % 12;
    if (m12[4].toUpperCase() === 'PM') hh += 12;
    return `${String(hh).padStart(2, '0')}:${m12[2]}:${m12[3] || '00'}`;
  }
  const m24 = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (m24) {
    return `${String(Math.min(23, Number(m24[1]))).padStart(2, '0')}:${m24[2]}:${m24[3] || '00'}`;
  }
  return s;
}

export function compareChronological(
  a: { date?: string; time?: string; createdAt?: unknown; id: string },
  b: { date?: string; time?: string; createdAt?: unknown; id: string }
): number {
  const da = (a.date || '').slice(0, 10);
  const db = (b.date || '').slice(0, 10);
  if (da && db && da !== db) return da.localeCompare(db);
  if (da !== db) return da ? -1 : 1;

  const ta = normalizeTimeKey(a.time);
  const tb = normalizeTimeKey(b.time);
  if (ta && tb && ta !== tb) return ta.localeCompare(tb);
  if (ta !== tb) return ta ? -1 : 1;

  const ma = getTimestampMillis(a.createdAt);
  const mb = getTimestampMillis(b.createdAt);
  if (ma > 0 && mb > 0 && ma !== mb) return ma - mb;
  if (ma !== mb) return ma > 0 ? -1 : 1;

  return a.id.localeCompare(b.id);
}

export function computeRenumberedInventory(
  items: InventoryItem[],
  prefix = 'GRN-',
  startNum = 101,
  padLen = 3,
  fallbackDateByItemId?: Map<string, string>
): {
  ordered: InventoryItem[];
  changed: { item: InventoryItem; oldSku: string; newSku: string }[];
  skuById: Map<string, string>;
  skuByOldSku: Map<string, string>;
} {
  const sorted = [...items].sort((a, b) => {
    const ma = getTimestampMillis(a.createdAt);
    const mb = getTimestampMillis(b.createdAt);
    const da = (fallbackDateByItemId?.get(a.id) || (ma > 0 ? localISODate(new Date(ma)) : '')).slice(0, 10);
    const db = (fallbackDateByItemId?.get(b.id) || (mb > 0 ? localISODate(new Date(mb)) : '')).slice(0, 10);
    if (da && db && da !== db) return da.localeCompare(db);
    if (da !== db) return da ? -1 : 1;
    if (ma > 0 && mb > 0 && ma !== mb) return ma - mb;
    if (ma !== mb) return ma > 0 ? -1 : 1;
    const na = parseCodeNumber(a.sku, prefix);
    const nb = parseCodeNumber(b.sku, prefix);
    if (na !== null && nb !== null && na !== nb) return na - nb;
    const nameCmp = a.name.localeCompare(b.name);
    return nameCmp !== 0 ? nameCmp : a.id.localeCompare(b.id);
  });

  const changed: { item: InventoryItem; oldSku: string; newSku: string }[] = [];
  const skuById = new Map<string, string>();
  const skuByOldSku = new Map<string, string>();

  const ordered = sorted.map((item, idx) => {
    const newSku = `${prefix}${String(startNum + idx).padStart(padLen, '0')}`;
    const oldSku = item.sku;
    skuById.set(item.id, newSku);
    if (oldSku) skuByOldSku.set(oldSku.trim().toUpperCase(), newSku);
    if (oldSku !== newSku) {
      changed.push({ item, oldSku, newSku });
      return { ...item, sku: newSku };
    }
    return item;
  });

  return { ordered, changed, skuById, skuByOldSku };
}

export function sortSalesByInvoice(sales: SaleRecord[], prefix = 'RCP-'): SaleRecord[] {
  const upperPrefix = prefix.trim().toUpperCase();
  return [...sales].sort((a, b) => {
    const invA = (a.invoiceNo || '').trim();
    const invB = (b.invoiceNo || '').trim();
    const isVoidA = invA.toUpperCase().startsWith('VOID-');
    const isVoidB = invB.toUpperCase().startsWith('VOID-');
    if (isVoidA !== isVoidB) return isVoidA ? 1 : -1;

    const dateCmp = (b.date || '').localeCompare(a.date || '');
    if (dateCmp !== 0) return dateCmp;

    const isPrefixA = invA.toUpperCase().startsWith(upperPrefix);
    const isPrefixB = invB.toUpperCase().startsWith(upperPrefix);
    if (isPrefixA && isPrefixB) {
      const na = parseStrictPrefixNumber(invA, prefix);
      const nb = parseStrictPrefixNumber(invB, prefix);
      if (na !== null && nb !== null && na !== nb) return nb - na;
    }

    const codeCmp = invB.localeCompare(invA, undefined, { numeric: true, sensitivity: 'base' });
    if (codeCmp !== 0) return codeCmp;
    return b.id.localeCompare(a.id);
  });
}

export function computeRenumberedSalesInvoices(
  sales: SaleRecord[],
  posReceipts: { receiptNo?: string; saleId?: string; saleIds?: string[] }[] = [],
  prefix = 'RCP-',
  startNum = 1001,
  padLen = 4
): {
  sales: SaleRecord[];
  changed: { sale: SaleRecord; oldInvoiceNo: string; newInvoiceNo: string }[];
} {
  const posSaleIds = new Set<string>();
  const posReceiptNos = new Set<string>();
  for (const r of posReceipts) {
    if (r.saleId) posSaleIds.add(r.saleId);
    if (Array.isArray(r.saleIds)) {
      for (const id of r.saleIds) {
        if (id) posSaleIds.add(id);
      }
    }
    const rNo = (r.receiptNo || '').trim().toLowerCase();
    if (rNo) posReceiptNos.add(rNo);
  }

  const isPosLinked = (s: SaleRecord): boolean => {
    const invTrim = (s.invoiceNo || '').trim();
    const invLower = invTrim.toLowerCase();
    const invUpper = invTrim.toUpperCase();
    if (posSaleIds.has(s.id)) return true;
    if (invLower && posReceiptNos.has(invLower)) return true;
    if (invUpper.startsWith('POS-') || invUpper.startsWith('VOID-POS-')) return true;
    return false;
  };

  const standaloneAll = sales.filter((s) => !isPosLinked(s));
  const activeStandalone = standaloneAll
    .filter((s) => !isSaleVoided(s))
    .sort(compareChronological);
  const voidStandalone = standaloneAll
    .filter((s) => isSaleVoided(s))
    .sort(compareChronological);

  const changed: { sale: SaleRecord; oldInvoiceNo: string; newInvoiceNo: string }[] = [];
  const invoiceById = new Map<string, string>();
  const usedGlobal = new Set(
    sales
      .filter((s) => isPosLinked(s))
      .map((s) => (s.invoiceNo || '').trim().toUpperCase())
      .filter(Boolean)
  );

  let nextActiveIdx = 0;
  for (const sale of activeStandalone) {
    let candidate = `${prefix}${String(startNum + nextActiveIdx).padStart(padLen, '0')}`;
    while (usedGlobal.has(candidate.toUpperCase())) {
      nextActiveIdx += 1;
      candidate = `${prefix}${String(startNum + nextActiveIdx).padStart(padLen, '0')}`;
    }
    usedGlobal.add(candidate.toUpperCase());
    nextActiveIdx += 1;
    invoiceById.set(sale.id, candidate);
    if (sale.invoiceNo !== candidate) {
      changed.push({ sale, oldInvoiceNo: sale.invoiceNo, newInvoiceNo: candidate });
    }
  }

  let nextVoidIdx = 0;
  for (const sale of voidStandalone) {
    let candidate = `VOID-${prefix}${String(1 + nextVoidIdx).padStart(4, '0')}`;
    while (usedGlobal.has(candidate.toUpperCase())) {
      nextVoidIdx += 1;
      candidate = `VOID-${prefix}${String(1 + nextVoidIdx).padStart(4, '0')}`;
    }
    usedGlobal.add(candidate.toUpperCase());
    nextVoidIdx += 1;
    invoiceById.set(sale.id, candidate);
    if (sale.invoiceNo !== candidate) {
      changed.push({ sale, oldInvoiceNo: sale.invoiceNo, newInvoiceNo: candidate });
    }
  }

  const updatedSales = sortSalesByInvoice(
    sales.map((s) => {
      const nextNo = invoiceById.get(s.id);
      return nextNo && nextNo !== s.invoiceNo ? { ...s, invoiceNo: nextNo } : s;
    }),
    prefix
  );

  return { sales: updatedSales, changed };
}

export function triggerCsvDownload(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function exportRowsToCSV<T extends object>(
  filename: string,
  headers: { key: keyof T; label: string }[],
  rows: T[]
): void {
  const escapeCell = (val: unknown): string => {
    const s = val == null ? '' : String(val);
    if (/[",\n\r]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const lines = [
    headers.map((h) => escapeCell(h.label)).join(','),
    ...rows.map((r) => headers.map((h) => escapeCell(r[h.key])).join(',')),
  ];
  triggerCsvDownload(filename, lines.join('\n'));
}
