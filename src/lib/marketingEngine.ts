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
export const STORE_PROMO_PHOTO_PATH = '/assets/aistudio/media_d1fbdfeea5a28a4eda7ab727f30907c8_d1fbdfee.jpg';
export const STORE_PROMO_PHOTO_DESCRIPTION =
  'Sunlit retail & wholesale grain and produce store interior showing wooden shelves of fresh papayas, bananas, avocados, tomatoes, leafy greens, and pineapples alongside labeled burlap sacks of maize, beans, millet, and rice with wooden scoops.';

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
  includeStorePhoto: boolean;
}

export const DEFAULT_MARKETING_PREFS: MarketingPreferences = {
  storeLocation: DEFAULT_STORE_LOCATION,
  adBudgetUgx: 150000,
  offerDiscountPct: 0,
  selectedAudiences: [...MARKETING_AUDIENCES],
  selectedProductIds: [],
  includeStorePhoto: true,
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
  products: PromotableProduct[],
  includeStorePhoto = true
): MarketingPaidAdSuggestion[] {
  const safeBudget = Math.max(0, Math.round(isValidNumber(budgetUgx) ? budgetUgx : 0));
  const loc = (location || DEFAULT_STORE_LOCATION).trim();
  const audText = audiences.length > 0 ? audiences.join(', ') : 'Households, Retailers, Restaurants';
  const topNames = products.slice(0, 3).map((p) => p.name).join(', ') || 'in-stock grain & produce';
  const photoLead = includeStorePhoto ? 'Attach your store interior photo showing fresh produce shelves & burlap grain sacks. ' : '';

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
        creativeIdea: `${photoLead}Post daily WhatsApp Status updates, Google Business Profile photos, and Facebook community group notes featuring ${topNames}.`,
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
      creativeIdea: `${photoLead}Boost the weekly photo-backed poster PNG highlighting current stock prices for ${topNames}. Include clear directions to Lumino Market Zone and bulk bag options for schools & retailers.`,
      approvalNote: 'Draft only — owner sets up and approves inside Meta Ads Manager.',
    },
    {
      id: 'ad-tiktok-local',
      platform: 'TikTok Promote (Local Poster Boost)',
      objective: 'Reach households, restaurants & caterers nearby',
      targeting: `Busia / Eastern Uganda around ${loc} · ${audText}`,
      budgetUgx: tiktokBudget,
      sharePct: 25,
      duration: '5 days',
      creativeIdea: `Promote the bilingual (English + Luganda) 1080×1080 poster PNG${includeStorePhoto ? ' featuring your clean store aisle photo' : ''} showcasing ${topNames} straight from the store.`,
      approvalNote: 'Draft only — owner reviews poster PNG and approves spend manually.',
    },
    {
      id: 'ad-whatsapp-prep',
      platform: 'WhatsApp Status Poster PNG Campaign',
      objective: 'Repeat orders from opted-in buyers only',
      targeting: `Opted-in customers near ${loc} (excludes opted-out & non-consent contacts)`,
      budgetUgx: waBudget,
      sharePct: 15,
      duration: 'Weekly',
      creativeIdea: `${photoLead}Share only the poster PNG on WhatsApp Status and Click-to-WhatsApp ads leading buyers to opt in for ${topNames}.`,
      approvalNote: 'Draft only — only opted-in customers may receive offer posters.',
    },
    {
      id: 'ad-gbp-local',
      platform: 'Google Business Profile & Local Print Poster',
      objective: 'Capture "grain & produce near me" searches & walk-ins',
      targeting: `Walk-in buyers, schools & caterers around ${loc}`,
      budgetUgx: gbpBudget,
      sharePct: Math.round((gbpBudget / safeBudget) * 100),
      duration: '7 days',
      creativeIdea: `${includeStorePhoto ? 'Upload your photo-backed poster PNG to Google Business Profile updates and print ' : 'Print crisp '}A4 market price posters for the shopfront / nearby noticeboards.`,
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
  includeStorePhoto?: boolean;
}): MarketingPlan {
  const storeName = (params.storeName || DEFAULT_STORE_NAME).trim();
  const location = (params.location || DEFAULT_STORE_LOCATION).trim();
  const includeStorePhoto = params.includeStorePhoto !== false;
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

  const paidAds = buildPaidAdPlan(params.budgetUgx, location, audiences, params.products, includeStorePhoto);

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

  // Day-by-day schedule covering ALL 6 platforms as shareable 1080×1080 Poster PNGs
  const schedule: Array<{
    day: (typeof WEEK_DAYS)[number];
    platform: MarketingPlatform;
    contentType: MarketingContentType;
  }> = [
    { day: 'Monday', platform: 'WhatsApp Status', contentType: 'poster' },
    { day: 'Tuesday', platform: 'Facebook', contentType: 'poster' },
    { day: 'Wednesday', platform: 'TikTok', contentType: 'poster' },
    { day: 'Thursday', platform: 'Instagram', contentType: 'poster' },
    { day: 'Friday', platform: 'X', contentType: 'offer' },
    { day: 'Saturday', platform: 'Google Business Profile', contentType: 'poster' },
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
        : `Price: ${regularPriceTxt} / ${product.unit}`;
    const priceLineLg =
      isOffer && activeDiscount > 0
        ? `Offer ya Wiiki: ${offerPriceTxt} / ${product.unit} (gwabadde ${regularPriceTxt}, okukendeeza ${activeDiscount}%)`
        : `Omuwendo: ${regularPriceTxt} / ${product.unit}`;

    const title = isOffer && activeDiscount > 0
      ? `Offer Poster (${activeDiscount}% off): ${product.name}`
      : `${slot.platform} Poster: ${product.name}`;
    const callToAction = `Visit ${storeName} at ${location} (${product.qtyInStock} ${product.unit} in stock).`;

    const englishText = isOffer
      ? `${activeDiscount > 0 ? 'WEEKLY OFFER' : 'FEATURED STOCK'} at ${storeName}! ${product.name} — ${priceLineEn}. ${product.qtyInStock} ${product.unit} ready for ${audience.toLowerCase()}.`
      : `Fresh ${product.name} in stock at ${storeName}, ${location}! ${priceLineEn}. ${product.qtyInStock} ${product.unit} ready for ${audience.toLowerCase()}.`;

    const lugandaText = isOffer
      ? `${LUGANDA_GREETING[slot.day]} ${product.name} ku ${storeName} — ${priceLineLg}. Mu sitowa: ${product.qtyInStock} ${product.unit} eri ${lugAud}.`
      : `${LUGANDA_GREETING[slot.day]} ${product.name} ennungi eriwo e ${storeName}! ${priceLineLg}. Tulina ${product.qtyInStock} ${product.unit} eri ${lugAud}.`;

    const visualBrief = `${includeStorePhoto ? '1080×1080 PNG poster with your attached store interior photo hero banner, ' : '1080×1080 PNG poster with '}bold ${isOffer && activeDiscount > 0 ? offerPriceTxt : regularPriceTxt} price callout, ${product.name} headline, and ${location} footer.`;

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
    summaryNote: `7-day shareable PNG poster schedule across all 6 platforms using ${params.products.length} in-stock product(s). Review and share PNG posters only.`,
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
  ctx.fillText(`${storeName.slice(0, 42)} · Fresh grain & produce daily · Reply STOP to opt out.`, 64, 1054);

  return canvas.toDataURL('image/png');
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load poster image'));
    img.src = src;
  });
}

/**
 * Renders a 1080×1080 PNG marketing poster backed by the store's real photo in the hero banner.
 * Falls back cleanly to `renderMarketingPosterDataUrl` if no photo URL is provided or loading fails.
 */
export async function renderMarketingPosterWithPhotoDataUrl(
  item: MarketingCalendarItem,
  storeName: string,
  location: string,
  currency: CurrencyCode,
  photoUrl?: string | null
): Promise<string> {
  if (!photoUrl) {
    return renderMarketingPosterDataUrl(item, storeName, location, currency);
  }

  let img: HTMLImageElement;
  try {
    img = await loadHtmlImage(photoUrl);
  } catch {
    return renderMarketingPosterDataUrl(item, storeName, location, currency);
  }

  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return renderMarketingPosterDataUrl(item, storeName, location, currency);
  }

  // Clean warm harvest background
  ctx.fillStyle = '#FCF9F3';
  ctx.fillRect(0, 0, 1080, 1080);

  // Top 370px Store Photo Hero Banner (cover crop centered)
  const heroH = 370;
  const imgAspect = img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 16 / 9;
  const boxAspect = 1080 / heroH;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth || 1080;
  let sh = img.naturalHeight || heroH;
  if (imgAspect > boxAspect) {
    sw = sh * boxAspect;
    sx = Math.max(0, (img.naturalWidth - sw) / 2);
  } else {
    sh = sw / boxAspect;
    sy = Math.max(0, (img.naturalHeight - sh) / 2);
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 1080, heroH);

  // Contrast gradient scrim over hero photo (>= 4.5:1 text legibility)
  const scrim = ctx.createLinearGradient(0, 0, 0, heroH);
  scrim.addColorStop(0, 'rgba(20, 12, 6, 0.72)');
  scrim.addColorStop(0.45, 'rgba(20, 12, 6, 0.35)');
  scrim.addColorStop(1, 'rgba(20, 12, 6, 0.88)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, 1080, heroH);

  // Platform & audience label at top left over scrim
  ctx.fillStyle = '#CCFBF1';
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.fillText(`${item.platform.toUpperCase()}  •  FOR ${item.audience.toUpperCase()}`, 56, 56);

  // Store name & location anchored at bottom of hero photo
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 46px Georgia, serif';
  ctx.fillText(storeName.slice(0, 38), 56, heroH - 64);

  ctx.fillStyle = '#FCD34D';
  ctx.font = '600 26px Arial, sans-serif';
  ctx.fillText(location.slice(0, 58), 56, heroH - 24);

  // Teal accent rule
  ctx.fillStyle = '#0F766E';
  ctx.fillRect(0, heroH, 1080, 12);

  // Product headline + price row
  let y = heroH + 68;
  ctx.fillStyle = '#1C0E05';
  ctx.font = 'bold 52px Georgia, serif';
  const nameLines = wrapCanvasText(ctx, item.productName, 968).slice(0, 1);
  for (const line of nameLines) {
    ctx.fillText(line, 56, y);
  }
  y += 28;

  const hasOffer = item.offerDiscountPct && item.offerDiscountPct > 0 && item.safety;
  const displayPrice = hasOffer
    ? formatMoney(item.safety!.offerPrice, currency)
    : formatMoney(item.sellingPrice, currency);

  ctx.fillStyle = hasOffer && item.safety?.status === 'warning-below-cost' ? '#991B1B' : '#0F766E';
  ctx.fillRect(56, y, 968, 106);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 48px monospace';
  ctx.fillText(displayPrice, 88, y + 66);

  ctx.fillStyle = '#CCFBF1';
  ctx.font = '600 22px Arial, sans-serif';
  const subPriceLabel = hasOffer
    ? `WAS ${formatMoney(item.sellingPrice, currency)} (${item.offerDiscountPct}% OFF)`
    : 'FRESH IN-STORE PRICE';
  ctx.fillText(subPriceLabel, 88, y + 94);

  y += 148;

  // English copy
  ctx.fillStyle = '#0F766E';
  ctx.font = 'bold 22px Arial, sans-serif';
  ctx.fillText('ENGLISH', 56, y);
  y += 32;
  ctx.fillStyle = '#2E170A';
  ctx.font = '24px Arial, sans-serif';
  const enLines = wrapCanvasText(ctx, item.englishText.replace(/\n+/g, ' '), 968).slice(0, 3);
  for (const line of enLines) {
    ctx.fillText(line, 56, y);
    y += 32;
  }

  y += 16;

  // Luganda copy
  ctx.fillStyle = '#0F766E';
  ctx.font = 'bold 22px Arial, sans-serif';
  ctx.fillText('LUGANDA', 56, y);
  y += 32;
  ctx.fillStyle = '#2E170A';
  ctx.font = '24px Arial, sans-serif';
  const lgLines = wrapCanvasText(ctx, item.lugandaText.replace(/\n+/g, ' '), 968).slice(0, 3);
  for (const line of lgLines) {
    ctx.fillText(line, 56, y);
    y += 32;
  }

  // Footer bar
  ctx.fillStyle = '#EFE9DD';
  ctx.fillRect(0, 976, 1080, 104);
  ctx.fillStyle = '#1C0E05';
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.fillText(`Find us at ${location}`, 56, 1022);
  ctx.fillStyle = '#633A1E';
  ctx.font = '19px Arial, sans-serif';
  ctx.fillText(`${storeName.slice(0, 42)} · Fresh grain & produce daily · Reply STOP to opt out.`, 56, 1054);

  return canvas.toDataURL('image/png');
}

export async function shareImageAsset(params: {
  src: string;
  filename: string;
  title?: string;
  text?: string;
  imageOnly?: boolean;
}): Promise<'shared' | 'downloaded'> {
  const imageOnly = params.imageOnly !== false;
  try {
    const res = await fetch(params.src);
    const blob = await res.blob();
    const mimeType = blob.type || (params.filename.endsWith('.jpg') ? 'image/jpeg' : 'image/png');
    const file = new File([blob], params.filename, { type: mimeType });
    const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
    const shareData: ShareData = imageOnly
      ? { files: [file] }
      : {
          ...(params.title ? { title: params.title } : {}),
          ...(params.text ? { text: params.text } : {}),
          files: [file],
        };
    if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
      await nav.share(shareData);
      return 'shared';
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
  }
  downloadDataUrl(params.src, params.filename);
  return 'downloaded';
}

export async function copyPngDataUrl(dataUrl: string): Promise<'copied' | 'unsupported'> {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.clipboard?.write !== 'function' || typeof ClipboardItem === 'undefined') {
      return 'unsupported';
    }
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    const pngBlob = blob.type === 'image/png' ? blob : new Blob([blob], { type: 'image/png' });
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
    return 'copied';
  } catch {
    return 'unsupported';
  }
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
      includeStorePhoto: typeof parsed.includeStorePhoto === 'boolean' ? parsed.includeStorePhoto : true,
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
