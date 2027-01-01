import { buildCashRevenueLedger, isSaleVoidedOrRefunded } from './cashRevenue';
import { buildItemStockSalesSummary, formatMoney } from './formatters';
import { round2 } from './validation';
import type { AiTeamConfig } from './aiTeamEngine';
import type {
  CurrencyCode,
  CustomerRecord,
  WorkbookData,
} from '../types/workbook';

export const DEFAULT_STORE_NAME = 'Ethan Grain & Produce Store';
export const DEFAULT_STORE_LOCATION = 'Lumino Market Zone, Busia, Uganda';

export const MARKETING_PLATFORMS = [
  'WhatsApp Status',
  'Facebook',
  'Instagram',
  'TikTok',
  'X',
  'Google Business Profile',
] as const;

export type MarketingPlatform = (typeof MARKETING_PLATFORMS)[number];

export const MARKETING_AUDIENCES = [
  'Retailers',
  'Schools',
  'Restaurants',
  'Caterers',
  'Households',
] as const;

export type MarketingAudience = (typeof MARKETING_AUDIENCES)[number];

export const MARKETING_SOURCES = [
  'WhatsApp Status',
  'Facebook',
  'Instagram',
  'TikTok',
  'X',
  'Google Business Profile',
  'Walk-in',
  'Referral / Word of Mouth',
  'School / Tender',
  'Poster / Flyer',
  'Radio / Local Ad',
  'Other',
] as const;

export type MarketingContentType = 'post' | 'video_script' | 'poster' | 'offer';

export interface PromotableProduct {
  id: string;
  name: string;
  sku: string;
  category: string;
  unit: string;
  qtyInStock: number;
  sellingPrice: number;
  unitCost: number | null;
  extraCostPerUnit: number;
  allocatedExpensePerUnit: number;
  totalCostPlusExpenses: number | null;
  expenseRatioPct: number | null;
  missingExpenses: boolean;
}

export interface OfferSafetyResult {
  discountPct: number;
  regularPrice: number;
  offerPrice: number;
  costPlusExpenses: number | null;
  profitPerUnit: number | null;
  marginPct: number | null;
  shortfallPerUnit: number;
  status: 'safe' | 'warning-below-cost' | 'missing-cost';
  warning: string | null;
}

export interface MarketingCalendarItem {
  id: string;
  day: string;
  platform: MarketingPlatform;
  contentType: MarketingContentType;
  audience: MarketingAudience;
  productName: string;
  sellingPrice: number;
  offerDiscountPct?: number;
  title: string;
  englishText: string;
  lugandaText: string;
  visualBrief: string;
  callToAction: string;
  safety?: OfferSafetyResult;
}

export interface MarketingPaidAdSuggestion {
  id: string;
  platform: string;
  objective: string;
  targeting: string;
  budgetUgx: number;
  sharePct: number;
  duration: string;
  creativeIdea: string;
  approvalNote: string;
}

export interface MarketingPlan {
  id: string;
  createdAt: string;
  source: 'offline' | 'gemini';
  storeName: string;
  location: string;
  currency: CurrencyCode;
  budgetUgx: number;
  discountPct: number;
  audiences: MarketingAudience[];
  weekLabel: string;
  summaryNote: string;
  dataWarnings: string[];
  calendar: MarketingCalendarItem[];
  paidAds: MarketingPaidAdSuggestion[];
}

export interface ChannelAttributionRow {
  channel: string;
  customerCount: number;
  optedInCount: number;
  optedOutCount: number;
  fullSalesValue: number;
  cashRevenue: number;
  cogs: number;
  grossProfit: number;
  marginPct: number | null;
}

export interface ConsentSegmentation {
  optedIn: CustomerRecord[];
  optedOut: CustomerRecord[];
  noConsent: CustomerRecord[];
}

export interface MarketingPreferences {
  storeLocation: string;
  adBudgetUgx: number;
  offerDiscountPct: number;
  selectedAudiences: MarketingAudience[];
  selectedProductIds: string[];
}

export const DEFAULT_MARKETING_PREFS: MarketingPreferences = {
  storeLocation: DEFAULT_STORE_LOCATION,
  adBudgetUgx: 150000,
  offerDiscountPct: 0,
  selectedAudiences: [...MARKETING_AUDIENCES],
  selectedProductIds: [],
};

const PLANS_STORAGE_PREFIX = 'ledgersheet_marketing_plans_v1_';
const PREFS_STORAGE_PREFIX = 'ledgersheet_marketing_prefs_v1_';

function isValidNumber(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n);
}

/**
 * Returns ONLY products that currently have positive stock AND a positive selling price.
 * Never guesses missing unit costs or operating expenses.
 */
export function getPromotableProducts(
  data: WorkbookData,
  config: Pick<
    AiTeamConfig,
    'transportCostPerUnit' | 'loadingCostPerUnit' | 'packagingCostPerUnit' | 'itemExtraCosts'
  >
): {
  products: PromotableProduct[];
  excludedOutOfStockCount: number;
  excludedNoPriceCount: number;
  missingCostCount: number;
  expenseRatioPct: number | null;
  missingExpenses: boolean;
  totalRecordedExpenses: number;
  totalCashRevenue: number;
} {
  const activeSales = data.sales.filter((s) => !isSaleVoidedOrRefunded(s));
  const summaryRows = buildItemStockSalesSummary(data.inventory, activeSales);
  const leftByKey = new Map<string, number>();
  for (const r of summaryRows) {
    if (r.inInventory) leftByKey.set(r.key, r.qtyLeft ?? 0);
  }

  const ledger = buildCashRevenueLedger(data);
  const totalCashRevenue = Math.max(0, ledger.totalCashRevenue);
  const totalRecordedExpenses = round2(
    data.expenses
      .filter((e) => Number(e.amount) > 0)
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
  );
  const missingExpenses = totalRecordedExpenses <= 0;
  // Cap opex ratio at 200% only when revenue is tiny to avoid runaway distortion? No — report real ratio transparently.
  const opexRatio = totalCashRevenue > 0 && totalRecordedExpenses > 0 ? totalRecordedExpenses / totalCashRevenue : 0;
  const expenseRatioPct = totalCashRevenue > 0 && totalRecordedExpenses > 0 ? round2(opexRatio * 100) : null;

  const products: PromotableProduct[] = [];
  let excludedOutOfStockCount = 0;
  let excludedNoPriceCount = 0;
  let missingCostCount = 0;

  data.inventory.forEach((item, idx) => {
    const invKey = `inv-${item.id || item.sku || idx}`;
    const qtyInStock = round2(leftByKey.get(invKey) ?? (Number(item.quantity) || 0));
    const sellingPrice = Number(item.sellingPrice) || 0;

    if (qtyInStock <= 0) {
      excludedOutOfStockCount += 1;
      return;
    }
    if (sellingPrice <= 0) {
      excludedNoPriceCount += 1;
      return;
    }

    const nameKey = (item.name || '').trim().toLowerCase();
    const skuKey = (item.sku || '').trim().toLowerCase();
    const ov = config.itemExtraCosts[nameKey] || (skuKey ? config.itemExtraCosts[skuKey] : undefined) || {};
    const transport = ov.transport ?? config.transportCostPerUnit ?? 0;
    const loading = ov.loading ?? config.loadingCostPerUnit ?? 0;
    const packaging = ov.packaging ?? config.packagingCostPerUnit ?? 0;
    const extraCostPerUnit = round2(Math.max(0, transport + loading + packaging));

    const rawCost = Number(item.unitCost);
    const unitCost = isValidNumber(rawCost) && rawCost > 0 ? round2(rawCost) : null;
    if (unitCost === null) missingCostCount += 1;

    const allocatedExpensePerUnit = round2(sellingPrice * opexRatio);
    const totalCostPlusExpenses =
      unitCost !== null ? round2(unitCost + extraCostPerUnit + allocatedExpensePerUnit) : null;

    products.push({
      id: item.id,
      name: item.name,
      sku: item.sku || '',
      category: item.category || 'Produce',
      unit: item.unit || 'unit',
      qtyInStock,
      sellingPrice: round2(sellingPrice),
      unitCost,
      extraCostPerUnit,
      allocatedExpensePerUnit,
      totalCostPlusExpenses,
      expenseRatioPct,
      missingExpenses,
    });
  });

  // Sort highest stock value / stock readiness first
  products.sort((a, b) => b.qtyInStock * b.sellingPrice - a.qtyInStock * a.sellingPrice);

  return {
    products,
    excludedOutOfStockCount,
    excludedNoPriceCount,
    missingCostCount,
    expenseRatioPct,
    missingExpenses,
    totalRecordedExpenses,
    totalCashRevenue,
  };
}

/**
 * Checks whether a discounted offer falls below cost + per-item extras + allocated operating expenses.
 */
export function evaluateOfferSafety(
  product: PromotableProduct,
  discountPct: number,
  currency: CurrencyCode = 'UGX'
): OfferSafetyResult {
  const safeDiscount = Math.max(0, Math.min(90, isValidNumber(discountPct) ? discountPct : 0));
  const regularPrice = product.sellingPrice;
  const offerPrice = round2(regularPrice * (1 - safeDiscount / 100));

  if (product.unitCost === null || product.totalCostPlusExpenses === null) {
    return {
      discountPct: safeDiscount,
      regularPrice,
      offerPrice,
      costPlusExpenses: null,
      profitPerUnit: null,
      marginPct: null,
      shortfallPerUnit: 0,
      status: 'missing-cost',
      warning: `Unit buying cost is missing for ${product.name}. Add it in Inventory before running a discount — profitability cannot be verified.`,
    };
  }

  const costPlusExpenses = product.totalCostPlusExpenses;
  const profitPerUnit = round2(offerPrice - costPlusExpenses);
  const marginPct = offerPrice > 0 ? round2((profitPerUnit / offerPrice) * 100) : null;

  if (offerPrice < costPlusExpenses) {
    const shortfall = round2(costPlusExpenses - offerPrice);
    const expenseNote = product.allocatedExpensePerUnit > 0
      ? ` + ${formatMoney(product.allocatedExpensePerUnit, currency)} allocated expenses`
      : '';
    const extraNote = product.extraCostPerUnit > 0
      ? ` + ${formatMoney(product.extraCostPerUnit, currency)} transport/loading/packaging`
      : '';
    return {
      discountPct: safeDiscount,
      regularPrice,
      offerPrice,
      costPlusExpenses,
      profitPerUnit,
      marginPct,
      shortfallPerUnit: shortfall,
      status: 'warning-below-cost',
      warning: `Warning: ${formatMoney(offerPrice, currency)} offer price is ${formatMoney(shortfall, currency)}/${product.unit} BELOW cost + expenses (${formatMoney(product.unitCost, currency)} cost${extraNote}${expenseNote} = ${formatMoney(costPlusExpenses, currency)}).`,
    };
  }

  return {
    discountPct: safeDiscount,
    regularPrice,
    offerPrice,
    costPlusExpenses,
    profitPerUnit,
    marginPct,
    shortfallPerUnit: 0,
    status: 'safe',
    warning: null,
  };
}

/**
 * Splits customers strictly by explicit offer consent and opt-out status.
 * Only `optedIn` customers may receive promotional offers.
 */
export function segmentConsentCustomers(customers: CustomerRecord[]): ConsentSegmentation {
  const optedIn: CustomerRecord[] = [];
  const optedOut: CustomerRecord[] = [];
  const noConsent: CustomerRecord[] = [];

  for (const c of customers) {
    if (c.marketingOptOutDate && c.marketingOptOutDate.trim().length > 0) {
      optedOut.push(c);
    } else if (c.marketingOptIn === true) {
      optedIn.push(c);
    } else {
      noConsent.push(c);
    }
  }

  return { optedIn, optedOut, noConsent };
}

/**
 * Attributes cash-basis revenue, full sales value, proportional COGS, and gross profit
 * to each customer's recorded referral channel (`marketingSource`).
 */
export function computeChannelAttribution(data: WorkbookData): ChannelAttributionRow[] {
  const ledger = buildCashRevenueLedger(data);

  // Lookup customer record by normalized name or company
  const customerByKey = new Map<string, CustomerRecord>();
  for (const c of data.customers) {
    const n = (c.name || '').trim().toLowerCase();
    const co = (c.company || '').trim().toLowerCase();
    if (n && !customerByKey.has(n)) customerByKey.set(n, c);
    if (co && !customerByKey.has(co)) customerByKey.set(co, c);
  }

  const buckets = new Map<string, ChannelAttributionRow>();
  const getBucket = (channel: string): ChannelAttributionRow => {
    const existing = buckets.get(channel);
    if (existing) return existing;
    const row: ChannelAttributionRow = {
      channel,
      customerCount: 0,
      optedInCount: 0,
      optedOutCount: 0,
      fullSalesValue: 0,
      cashRevenue: 0,
      cogs: 0,
      grossProfit: 0,
      marginPct: null,
    };
    buckets.set(channel, row);
    return row;
  };

  for (const c of data.customers) {
    const ch = (c.marketingSource || '').trim() || 'Not recorded';
    const b = getBucket(ch);
    b.customerCount += 1;
    if (c.marketingOptOutDate && c.marketingOptOutDate.trim().length > 0) {
      b.optedOutCount += 1;
    } else if (c.marketingOptIn === true) {
      b.optedInCount += 1;
    }
  }

  for (const bd of ledger.saleBreakdowns) {
    if (bd.isVoidedOrRefunded) continue;
    const cust = customerByKey.get((bd.customerName || '').trim().toLowerCase());
    const ch = (cust?.marketingSource || '').trim() || 'Not recorded';
    const b = getBucket(ch);
    b.fullSalesValue = round2(b.fullSalesValue + bd.fullSaleValue);
  }

  for (const ev of ledger.events) {
    const cust = customerByKey.get((ev.customerName || '').trim().toLowerCase());
    const ch = (cust?.marketingSource || '').trim() || 'Not recorded';
    const b = getBucket(ch);
    b.cashRevenue = round2(b.cashRevenue + ev.revenue);
    b.cogs = round2(b.cogs + ev.cogs);
  }

  const rows: ChannelAttributionRow[] = [];
  for (const b of buckets.values()) {
    b.grossProfit = round2(b.cashRevenue - b.cogs);
    b.marginPct = b.cashRevenue > 0 ? round2((b.grossProfit / b.cashRevenue) * 100) : null;
    rows.push(b);
  }

  rows.sort((a, b) => b.cashRevenue - a.cashRevenue || b.fullSalesValue - a.fullSalesValue || b.customerCount - a.customerCount);
  return rows;
}

/**
 * Generates a draft paid-ad budget split targeted strictly around Lumino Market Zone, Busia, Uganda.
 * Never spends money automatically.
 */
export function buildPaidAdPlan(
  budgetUgx: number,
  location: string,
  audiences: MarketingAudience[],
  products: PromotableProduct[]
): MarketingPaidAdSuggestion[] {
  const safeBudget = Math.max(0, Math.round(isValidNumber(budgetUgx) ? budgetUgx : 0));
  const loc = (location || DEFAULT_STORE_LOCATION).trim();
  const audText = audiences.length > 0 ? audiences.join(', ') : 'Households, Retailers, Restaurants';
  const topNames = products.slice(0, 3).map((p) => p.name).join(', ') || 'in-stock grain & produce';

  if (safeBudget <= 0) {
    return [
      {
        id: 'ad-free-organic',
        platform: 'Organic Only (UGX 0 Budget)',
        objective: 'Local reach without paid spend',
        targeting: `${loc} — ${audText}`,
        budgetUgx: 0,
        sharePct: 0,
        duration: '7 days',
        creativeIdea: `Post daily WhatsApp Status updates, Google Business Profile photos, and Facebook community group notes featuring ${topNames}.`,
        approvalNote: 'Draft only — no ad spend is scheduled until you set a budget and approve.',
      },
    ];
  }

  const fbBudget = Math.round(safeBudget * 0.45);
  const tiktokBudget = Math.round(safeBudget * 0.25);
  const waBudget = Math.round(safeBudget * 0.15);
  const gbpBudget = Math.max(0, safeBudget - fbBudget - tiktokBudget - waBudget);

  return [
    {
      id: 'ad-meta-geo',
      platform: 'Facebook & Instagram (Geo-pin Boost)',
      objective: 'Calls & WhatsApp inquiries from nearby buyers',
      targeting: `5 km radius around ${loc}, Busia District · ${audText}`,
      budgetUgx: fbBudget,
      sharePct: 45,
      duration: '7 days',
      creativeIdea: `Boost the weekly poster highlighting current stock prices for ${topNames}. Include clear directions to Lumino Market Zone and bulk bag options for schools & retailers.`,
      approvalNote: 'Draft only — owner sets up and approves inside Meta Ads Manager.',
    },
    {
      id: 'ad-tiktok-local',
      platform: 'TikTok Promote (Local Video Boost)',
      objective: 'Reach households, restaurants & caterers nearby',
      targeting: `Busia / Eastern Uganda around ${loc} · ${audText}`,
      budgetUgx: tiktokBudget,
      sharePct: 25,
      duration: '5 days',
      creativeIdea: `Promote a 20-second bilingual (English + Luganda) grain quality & weighing video showcasing ${topNames} straight from the store sacks.`,
      approvalNote: 'Draft only — owner reviews video and approves spend manually.',
    },
    {
      id: 'ad-whatsapp-prep',
      platform: 'WhatsApp Catalog & Status Campaign',
      objective: 'Repeat orders from opted-in buyers only',
      targeting: `Opted-in customers near ${loc} (excludes opted-out & non-consent contacts)`,
      budgetUgx: waBudget,
      sharePct: 15,
      duration: 'Weekly',
      creativeIdea: `Reserve for data/boosted Click-to-WhatsApp ads leading new buyers to opt in before sending price lists for ${topNames}.`,
      approvalNote: 'Draft only — only opted-in customers may be messaged.',
    },
    {
      id: 'ad-gbp-local',
      platform: 'Google Business Profile & Local Print Flyer',
      objective: 'Capture "grain & produce near me" searches & walk-ins',
      targeting: `Walk-in buyers, schools & caterers around ${loc}`,
      budgetUgx: gbpBudget,
      sharePct: Math.round((gbpBudget / safeBudget) * 100),
      duration: '7 days',
      creativeIdea: `Print crisp A4 market price posters for the shopfront / nearby noticeboards and update Google Business Profile stock photos & hours.`,
      approvalNote: 'Draft only — owner approves printing and posting.',
    },
  ];
}

const WEEK_DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

const LUGANDA_AUDIENCE: Record<MarketingAudience, string> = {
  Retailers: 'abatunzi ba maduuka',
  Schools: 'amasomero',
  Restaurants: 'ebirooma / wooteeri',
  Caterers: 'abafumba ku mikolo',
  Households: 'amaka',
};

const LUGANDA_GREETING: Record<(typeof WEEK_DAYS)[number], string> = {
  Monday: 'Tukwaniriza ku wiiki empya!',
  Tuesday: 'Mwasuze mutya bannange!',
  Wednesday: 'Wakati wa wiiki, obuweereza bwaffe bwa maanyi!',
  Thursday: 'Teekateeka ebya wiikendi leero!',
  Friday: 'Olwa Lwakutaano lw’ebikolwa ebirungi!',
  Saturday: 'Lwamukaaga lwa kugula mu bungi!',
  Sunday: 'Ssande ennungi okuva e Lumino Market!',
};

/**
 * Generates a complete Mon–Sun offline marketing calendar and bilingual English/Luganda drafts
 * strictly from in-stock products at current selling prices.
 */
export function generateOfflineMarketingPlan(params: {
  storeName?: string;
  location?: string;
  currency: CurrencyCode;
  products: PromotableProduct[];
  audiences: MarketingAudience[];
  budgetUgx: number;
  discountPct: number;
  missingExpenses: boolean;
  excludedOutOfStockCount: number;
}): MarketingPlan {
  const storeName = (params.storeName || DEFAULT_STORE_NAME).trim();
  const location = (params.location || DEFAULT_STORE_LOCATION).trim();
  const audiences: MarketingAudience[] =
    params.audiences.length > 0 ? params.audiences : ['Households', 'Retailers', 'Restaurants'];
  const discountPct = Math.max(0, Math.min(90, isValidNumber(params.discountPct) ? params.discountPct : 0));

  const dataWarnings: string[] = [];
  if (params.excludedOutOfStockCount > 0) {
    dataWarnings.push(
      `${params.excludedOutOfStockCount} out-of-stock item(s) were automatically excluded so you only promote available stock.`
    );
  }
  if (params.missingExpenses) {
    dataWarnings.push(
      'No operating expenses are recorded yet. Offer safety checks use unit buying cost + transport/loading/packaging only.'
    );
  }

  const paidAds = buildPaidAdPlan(params.budgetUgx, location, audiences, params.products);

  if (params.products.length === 0) {
    dataWarnings.push(
      'No in-stock products with a positive selling price were found. Add stock quantities and selling prices in Inventory before generating drafts.'
    );
    return {
      id: `mkt-offline-${Date.now()}`,
      createdAt: new Date().toISOString(),
      source: 'offline',
      storeName,
      location,
      currency: params.currency,
      budgetUgx: Math.max(0, Math.round(params.budgetUgx || 0)),
      discountPct,
      audiences,
      weekLabel: `Week of ${new Date().toISOString().slice(0, 10)}`,
      summaryNote: 'Draft paused because no in-stock items with selling prices are available to promote.',
      dataWarnings,
      calendar: [],
      paidAds,
    };
  }

  // Day-by-day schedule covering ALL 6 platforms + all 4 content types
  const schedule: Array<{
    day: (typeof WEEK_DAYS)[number];
    platform: MarketingPlatform;
    contentType: MarketingContentType;
  }> = [
    { day: 'Monday', platform: 'WhatsApp Status', contentType: 'post' },
    { day: 'Tuesday', platform: 'Facebook', contentType: 'poster' },
    { day: 'Wednesday', platform: 'TikTok', contentType: 'video_script' },
    { day: 'Thursday', platform: 'Instagram', contentType: 'poster' },
    { day: 'Friday', platform: 'X', contentType: 'offer' },
    { day: 'Saturday', platform: 'Google Business Profile', contentType: 'post' },
    { day: 'Sunday', platform: 'WhatsApp Status', contentType: 'offer' },
  ];

  const calendar: MarketingCalendarItem[] = schedule.map((slot, idx) => {
    const product = params.products[idx % params.products.length];
    const audience = audiences[idx % audiences.length];
    const lugAud = LUGANDA_AUDIENCE[audience];
    const isOffer = slot.contentType === 'offer';
    const activeDiscount = isOffer ? discountPct : 0;
    const safety = evaluateOfferSafety(product, activeDiscount, params.currency);

    if (safety.status === 'warning-below-cost' && safety.warning) {
      dataWarnings.push(`${slot.day} (${product.name}): ${safety.warning}`);
    } else if (safety.status === 'missing-cost' && isOffer && safety.warning) {
      dataWarnings.push(`${slot.day} (${product.name}): ${safety.warning}`);
    }

    const regularPriceTxt = formatMoney(product.sellingPrice, params.currency);
    const offerPriceTxt = formatMoney(safety.offerPrice, params.currency);
    const priceLineEn =
      isOffer && activeDiscount > 0
        ? `Special Offer: ${offerPriceTxt} / ${product.unit} (was ${regularPriceTxt}, ${activeDiscount}% off)`
        : `Current Price: ${regularPriceTxt} / ${product.unit}`;
    const priceLineLg =
      isOffer && activeDiscount > 0
        ? `Omuwendo ogw'enjawulo: ${offerPriceTxt} / ${product.unit} (gwabadde ${regularPriceTxt}, okukendeeza ${activeDiscount}%)`
        : `Omuwendo gw'essaawa eno: ${regularPriceTxt} / ${product.unit}`;

    let title = `${slot.day}: ${product.name} for ${audience}`;
    let englishText = '';
    let lugandaText = '';
    let visualBrief = '';
    const callToAction = `Visit ${storeName} at ${location} today (stock available: ${product.qtyInStock} ${product.unit}). Reply to reserve — no obligation.`;

    if (slot.contentType === 'video_script') {
      title = `Short Video Script: Fresh ${product.name}`;
      englishText = `[0-3s Hook] Looking for clean, dry ${product.name} near ${location}?\n[4-12s Show Stock] Scoop and show a clean sack of ${product.name} at ${storeName}. ${priceLineEn}. ${product.qtyInStock} ${product.unit} ready in store.\n[13-20s Audience] Perfect for ${audience.toLowerCase()} buying single or bulk units.\n[21-25s CTA] Visit us at ${location} or message us to reserve. Reply STOP anytime to opt out of offers.`;
      lugandaText = `[0-3s] Onoonya ${product.name} ennungi era enkalu okumpi ne ${location}?\n[4-12s] Laga ekisawo kya ${product.name} e ${storeName}. ${priceLineLg}. Tulina ${product.qtyInStock} ${product.unit} mu sitowa.\n[13-20s] Kirungi nnyo eri ${lugAud} abagula ebitono oba mu bungi.\n[21-25s] Tukyalire e ${location} oba tuweereze obubaka okukuteekerawo.`;
      visualBrief = `Vertical 9:16 video in daylight: close-up of ${product.name} texture, weighing scale, clean sack label, and storefront sign at ${location}.`;
    } else if (slot.contentType === 'poster') {
      title = `Poster Copy: ${product.name} In Stock`;
      englishText = `${storeName}\n${location}\n\nIN STOCK NOW: ${product.name}\n${priceLineEn}\nAvailable: ${product.qtyInStock} ${product.unit}\nIdeal for ${audience}`;
      lugandaText = `${storeName}\n${location}\n\nBIRI MU SITOWA: ${product.name}\n${priceLineLg}\nEbiriwo: ${product.qtyInStock} ${product.unit}\nBirungi eri ${lugAud}`;
      visualBrief = `Clean square 1080×1080 poster with warm harvest colors, bold price tag (${regularPriceTxt}), store name, and clear Lumino Market Zone location.`;
    } else if (slot.contentType === 'offer') {
      title = isOffer && activeDiscount > 0
        ? `Offer (${activeDiscount}% off): ${product.name}`
        : `Weekly Value Spotlight: ${product.name}`;
      englishText = `${activeDiscount > 0 ? 'WEEKLY STORE OFFER' : 'AVAILABLE THIS WEEK'} at ${storeName} (${location})!\n${product.name} — ${priceLineEn}.\nStock on hand: ${product.qtyInStock} ${product.unit}. Great for ${audience.toLowerCase()}!\nTo opt out of future offers, reply STOP.`;
      lugandaText = `${LUGANDA_GREETING[slot.day]} ${activeDiscount > 0 ? 'OFFER YA WIIKI' : 'EBIRIWO WIIKI ENO'} ku ${storeName} (${location})!\n${product.name} — ${priceLineLg}.\nMu sitowa: ${product.qtyInStock} ${product.unit}. Kirungi eri ${lugAud}!\nBw'oba toyagala bubaka bwaffe bwa offer, ddamu STOP.`;
      visualBrief = `Price callout graphic highlighting ${product.name}, ${isOffer && activeDiscount > 0 ? offerPriceTxt : regularPriceTxt}, and Lumino Market Zone landmark.`;
    } else {
      title = `${slot.platform}: ${product.name} Update`;
      englishText = `Good day from ${storeName}, ${location}! Fresh stock of ${product.name} is available today (${product.qtyInStock} ${product.unit} in stock). ${priceLineEn}. Calling all ${audience.toLowerCase()} — come early for fast service!`;
      lugandaText = `${LUGANDA_GREETING[slot.day]} Okuva e ${storeName}, ${location}! ${product.name} eriwo leero (${product.qtyInStock} ${product.unit} mu sitowa). ${priceLineLg}. Tukwaniriza mmwe ${lugAud}!`;
      visualBrief = `Crisp real photo of ${product.name} sacks neatly stacked in the store with the price card visible.`;
    }

    return {
      id: `cal-${idx + 1}-${slot.day.toLowerCase()}`,
      day: slot.day,
      platform: slot.platform,
      contentType: slot.contentType,
      audience,
      productName: product.name,
      sellingPrice: product.sellingPrice,
      offerDiscountPct: activeDiscount,
      title,
      englishText,
      lugandaText,
      visualBrief,
      callToAction,
      safety,
    };
  });

  // Deduplicate warnings
  const uniqueWarnings = Array.from(new Set(dataWarnings));

  return {
    id: `mkt-offline-${Date.now()}`,
    createdAt: new Date().toISOString(),
    source: 'offline',
    storeName,
    location,
    currency: params.currency,
    budgetUgx: Math.max(0, Math.round(params.budgetUgx || 0)),
    discountPct,
    audiences,
    weekLabel: `Week of ${new Date().toISOString().slice(0, 10)}`,
    summaryNote: `7-day calendar across all 6 platforms using ${params.products.length} in-stock product(s). Draft only — review and approve before posting.`,
    dataWarnings: uniqueWarnings,
    calendar,
    paidAds,
  };
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i += 1) {
      const test = `${current} ${words[i]}`;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

/**
 * Renders a downloadable 1080×1080 PNG marketing poster directly in the browser.
 * Works 100% offline.
 */
export function renderMarketingPosterDataUrl(
  item: MarketingCalendarItem,
  storeName: string,
  location: string,
  currency: CurrencyCode
): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Clean warm harvest background
  ctx.fillStyle = '#FCF9F3';
  ctx.fillRect(0, 0, 1080, 1080);

  // Top dark header band
  ctx.fillStyle = '#1C0E05';
  ctx.fillRect(0, 0, 1080, 210);

  // Accent bar
  ctx.fillStyle = '#0F766E';
  ctx.fillRect(0, 210, 1080, 16);

  // Store name & location
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 46px Georgia, serif';
  ctx.fillText(storeName.slice(0, 38), 64, 105);

  ctx.fillStyle = '#FCD34D';
  ctx.font = '600 28px Arial, sans-serif';
  ctx.fillText(location.slice(0, 56), 64, 160);

  // Platform / Audience eyebrow
  ctx.fillStyle = '#0F766E';
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.fillText(`${item.platform.toUpperCase()}  •  FOR ${item.audience.toUpperCase()}`, 64, 290);

  // Product headline
  ctx.fillStyle = '#1C0E05';
  ctx.font = 'bold 64px Georgia, serif';
  const nameLines = wrapCanvasText(ctx, item.productName, 952).slice(0, 2);
  let y = 375;
  for (const line of nameLines) {
    ctx.fillText(line, 64, y);
    y += 74;
  }

  // Price box
  const hasOffer = item.offerDiscountPct && item.offerDiscountPct > 0 && item.safety;
  const displayPrice = hasOffer
    ? formatMoney(item.safety!.offerPrice, currency)
    : formatMoney(item.sellingPrice, currency);

  ctx.fillStyle = hasOffer && item.safety?.status === 'warning-below-cost' ? '#991B1B' : '#0F766E';
  ctx.fillRect(64, y + 10, 952, 130);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 58px monospace';
  ctx.fillText(displayPrice, 98, y + 88);

  ctx.fillStyle = '#CCFBF1';
  ctx.font = '600 26px Arial, sans-serif';
  const subPriceLabel = hasOffer
    ? `WAS ${formatMoney(item.sellingPrice, currency)} (${item.offerDiscountPct}% OFF)`
    : 'CURRENT IN-STORE PRICE';
  ctx.fillText(subPriceLabel, 98, y + 122);

  y += 195;

  // English copy
  ctx.fillStyle = '#1C0E05';
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.fillText('ENGLISH', 64, y);
  y += 36;
  ctx.fillStyle = '#3E200F';
  ctx.font = '26px Arial, sans-serif';
  const enLines = wrapCanvasText(ctx, item.englishText.replace(/\n+/g, ' '), 952).slice(0, 4);
  for (const line of enLines) {
    ctx.fillText(line, 64, y);
    y += 36;
  }

  y += 22;

  // Luganda copy
  ctx.fillStyle = '#1C0E05';
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.fillText('LUGANDA', 64, y);
  y += 36;
  ctx.fillStyle = '#3E200F';
  ctx.font = '26px Arial, sans-serif';
  const lgLines = wrapCanvasText(ctx, item.lugandaText.replace(/\n+/g, ' '), 952).slice(0, 4);
  for (const line of lgLines) {
    ctx.fillText(line, 64, y);
    y += 36;
  }

  // Footer bar
  ctx.fillStyle = '#EFE9DD';
  ctx.fillRect(0, 965, 1080, 115);
  ctx.fillStyle = '#1C0E05';
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.fillText(`Find us at ${location}`, 64, 1020);
  ctx.fillStyle = '#633A1E';
  ctx.font = '20px Arial, sans-serif';
  ctx.fillText('Draft poster — review & approve before sharing. Reply STOP to opt out of offers.', 64, 1054);

  return canvas.toDataURL('image/png');
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function downloadTextFile(text: string, filename: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatPlanText(plan: MarketingPlan): string {
  const lines: string[] = [
    `${plan.storeName} — Weekly Marketing Plan`,
    `Location: ${plan.location}`,
    `Week: ${plan.weekLabel} | Source: ${plan.source === 'gemini' ? 'Gemini AI Draft' : 'Offline Draft'}`,
    `Ad Budget: ${formatMoney(plan.budgetUgx, plan.currency)} | Audiences: ${plan.audiences.join(', ')}`,
    'NOTE: Draft only — never posted, sent, or spent without owner approval.',
    '',
  ];

  if (plan.dataWarnings.length > 0) {
    lines.push('WARNINGS / NOTES:');
    for (const w of plan.dataWarnings) lines.push(`- ${w}`);
    lines.push('');
  }

  lines.push('=== WEEKLY CONTENT CALENDAR ===');
  for (const item of plan.calendar) {
    lines.push('');
    lines.push(`[${item.day}] ${item.platform} | ${item.contentType.toUpperCase()} | For: ${item.audience}`);
    lines.push(`Product: ${item.productName} (${formatMoney(item.sellingPrice, plan.currency)})`);
    lines.push(`Title: ${item.title}`);
    lines.push(`EN: ${item.englishText}`);
    lines.push(`LG: ${item.lugandaText}`);
    lines.push(`Visual: ${item.visualBrief}`);
    lines.push(`CTA: ${item.callToAction}`);
    if (item.safety?.warning) lines.push(`SAFETY: ${item.safety.warning}`);
  }

  lines.push('');
  lines.push('=== PAID AD SUGGESTIONS (DRAFT ONLY) ===');
  for (const ad of plan.paidAds) {
    lines.push(`- ${ad.platform}: ${formatMoney(ad.budgetUgx, plan.currency)} (${ad.duration}) — ${ad.targeting}`);
    lines.push(`  Idea: ${ad.creativeIdea}`);
  }

  return lines.join('\n');
}

export function loadSavedMarketingPlans(ownerId: string): MarketingPlan[] {
  try {
    const raw = window.localStorage.getItem(`${PLANS_STORAGE_PREFIX}${ownerId || 'default'}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MarketingPlan[]).slice(0, 12) : [];
  } catch {
    return [];
  }
}

export function saveMarketingPlanLocally(ownerId: string, plan: MarketingPlan): MarketingPlan[] {
  const existing = loadSavedMarketingPlans(ownerId);
  const next = [plan, ...existing.filter((p) => p.id !== plan.id)].slice(0, 12);
  try {
    window.localStorage.setItem(`${PLANS_STORAGE_PREFIX}${ownerId || 'default'}`, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
  return next;
}

export function deleteSavedMarketingPlan(ownerId: string, planId: string): MarketingPlan[] {
  const next = loadSavedMarketingPlans(ownerId).filter((p) => p.id !== planId);
  try {
    window.localStorage.setItem(`${PLANS_STORAGE_PREFIX}${ownerId || 'default'}`, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
  return next;
}

export function loadMarketingPrefs(ownerId: string): MarketingPreferences {
  try {
    const raw = window.localStorage.getItem(`${PREFS_STORAGE_PREFIX}${ownerId || 'default'}`);
    if (!raw) return DEFAULT_MARKETING_PREFS;
    const parsed = JSON.parse(raw) as Partial<MarketingPreferences>;
    return {
      ...DEFAULT_MARKETING_PREFS,
      ...parsed,
      selectedAudiences: Array.isArray(parsed.selectedAudiences) && parsed.selectedAudiences.length > 0
        ? (parsed.selectedAudiences.filter((a) =>
            (MARKETING_AUDIENCES as readonly string[]).includes(a)
          ) as MarketingAudience[])
        : DEFAULT_MARKETING_PREFS.selectedAudiences,
      selectedProductIds: Array.isArray(parsed.selectedProductIds)
        ? parsed.selectedProductIds.filter((id) => typeof id === 'string')
        : [],
    };
  } catch {
    return DEFAULT_MARKETING_PREFS;
  }
}

export function saveMarketingPrefs(ownerId: string, prefs: MarketingPreferences): void {
  try {
    window.localStorage.setItem(`${PREFS_STORAGE_PREFIX}${ownerId || 'default'}`, JSON.stringify(prefs));
  } catch {
    // Ignore quota errors
  }
}
