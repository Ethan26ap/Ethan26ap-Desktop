import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  ClipboardCopy,
  Download,
  FileImage,
  Megaphone,
  Save,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  UserMinus,
  Users,
  WifiOff,
} from 'lucide-react';
import { auth } from '../firebase';
import { resolveAiApiUrl } from '../lib/aiApiClient';
import type { AiTeamConfig } from '../lib/aiTeamEngine';
import { formatMoney } from '../lib/formatters';
import {
  buildPaidAdPlan,
  computeChannelAttribution,
  copyPngDataUrl,
  DEFAULT_STORE_NAME,
  deleteSavedMarketingPlan,
  downloadDataUrl,
  downloadTextFile,
  evaluateOfferSafety,
  generateOfflineMarketingPlan,
  getPromotableProducts,
  loadMarketingPrefs,
  loadSavedMarketingPlans,
  MARKETING_AUDIENCES,
  MARKETING_PLATFORMS,
  renderMarketingPosterWithPhotoDataUrl,
  saveMarketingPlanLocally,
  saveMarketingPrefs,
  segmentConsentCustomers,
  shareImageAsset,
  STORE_PROMO_PHOTO_DESCRIPTION,
  STORE_PROMO_PHOTO_PATH,
  type MarketingAudience,
  type MarketingCalendarItem,
  type MarketingContentType,
  type MarketingPaidAdSuggestion,
  type MarketingPlan,
  type MarketingPlatform,
  type MarketingPreferences,
} from '../lib/marketingEngine';
import type { CurrencyCode, CustomerRecord, SheetId, WorkbookData } from '../types/workbook';

interface MarketingAgentPanelProps {
  data: WorkbookData;
  config: AiTeamConfig;
  currency: CurrencyCode;
  isOnline: boolean;
  readOnly?: boolean;
  onNavigate: (sheet: SheetId) => void;
  onSaveCustomer?: (customer: CustomerRecord, patch: Partial<CustomerRecord>) => Promise<void>;
}

type MarketingSubTab = 'calendar' | 'posters' | 'ads' | 'consent' | 'channels';
type LangView = 'both' | 'en' | 'lg';

const CONTENT_TYPE_LABEL: Record<MarketingContentType, string> = {
  post: 'Post',
  video_script: 'Video script',
  poster: 'Poster',
  offer: 'Offer',
};

function sanitizeSlug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'draft';
}

export const MarketingAgentPanel: React.FC<MarketingAgentPanelProps> = ({
  data,
  config,
  currency,
  isOnline,
  readOnly = false,
  onNavigate,
  onSaveCustomer,
}) => {
  const ownerKey = data.profile?.ownerId || 'default';
  const storeName = (data.profile?.businessName || DEFAULT_STORE_NAME).trim();

  const [prefs, setPrefs] = useState<MarketingPreferences>(() => loadMarketingPrefs(ownerKey));
  const [savedPlans, setSavedPlans] = useState<MarketingPlan[]>(() => loadSavedMarketingPlans(ownerKey));
  const [activePlan, setActivePlan] = useState<MarketingPlan | null>(null);
  const [subTab, setSubTab] = useState<MarketingSubTab>('calendar');
  const [langView, setLangView] = useState<LangView>('both');
  const [platformFilter, setPlatformFilter] = useState<'All' | MarketingPlatform>('All');

  const [generating, setGenerating] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [optingOutId, setOptingOutId] = useState<string | null>(null);
  const [posterPreview, setPosterPreview] = useState<{ title: string; dataUrl: string; filename: string } | null>(null);
  const [posterBusyId, setPosterBusyId] = useState<string | null>(null);
  const [photoLoadError, setPhotoLoadError] = useState<boolean>(false);
  const [selectedOfferProductId, setSelectedOfferProductId] = useState<string>('');

  useEffect(() => {
    setPrefs(loadMarketingPrefs(ownerKey));
    const loaded = loadSavedMarketingPlans(ownerKey);
    setSavedPlans(loaded);
    if (loaded.length > 0) {
      setActivePlan((prev) => prev || loaded[0]);
    }
  }, [ownerKey]);

  const updatePrefs = (patch: Partial<MarketingPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveMarketingPrefs(ownerKey, next);
      return next;
    });
  };

  const stockInfo = useMemo(
    () => getPromotableProducts(data, config),
    [data, config]
  );

  const selectedProducts = useMemo(() => {
    if (prefs.selectedProductIds.length === 0) return stockInfo.products;
    const set = new Set(prefs.selectedProductIds);
    const matched = stockInfo.products.filter((p) => set.has(p.id));
    return matched.length > 0 ? matched : stockInfo.products;
  }, [stockInfo.products, prefs.selectedProductIds]);

  const offerSafetyWarnings = useMemo(() => {
    return selectedProducts
      .map((product) => ({
        product,
        safety: evaluateOfferSafety(product, prefs.offerDiscountPct, currency),
      }))
      .filter((entry) => entry.safety.status === 'warning-below-cost' || (prefs.offerDiscountPct > 0 && entry.safety.status === 'missing-cost'));
  }, [selectedProducts, prefs.offerDiscountPct, currency]);

  const consent = useMemo(() => segmentConsentCustomers(data.customers), [data.customers]);
  const channelRows = useMemo(() => computeChannelAttribution(data), [data]);

  const livePaidAds = useMemo(
    () => buildPaidAdPlan(prefs.adBudgetUgx, prefs.storeLocation, prefs.selectedAudiences, selectedProducts, prefs.includeStorePhoto),
    [prefs.adBudgetUgx, prefs.storeLocation, prefs.selectedAudiences, selectedProducts, prefs.includeStorePhoto]
  );

  useEffect(() => {
    if (!selectedOfferProductId && selectedProducts.length > 0) {
      setSelectedOfferProductId(selectedProducts[0].id);
    }
  }, [selectedProducts, selectedOfferProductId]);

  const activeOfferProduct = useMemo(
    () => selectedProducts.find((p) => p.id === selectedOfferProductId) || selectedProducts[0] || null,
    [selectedProducts, selectedOfferProductId]
  );

  const canUseGemini = isOnline && !readOnly;

  const flashNotice = (msg: string) => {
    setNoticeMsg(msg);
    window.setTimeout(() => setNoticeMsg((cur) => (cur === msg ? null : cur)), 3200);
  };

  const handleCopyPngDataUrl = async (key: string, dataUrl: string) => {
    const outcome = await copyPngDataUrl(dataUrl);
    if (outcome === 'copied') {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 2000);
      return;
    }
    flashNotice('PNG clipboard copy is not supported in this browser — use Share PNG or Download PNG.');
  };

  const toggleAudience = (aud: MarketingAudience) => {
    const exists = prefs.selectedAudiences.includes(aud);
    const next = exists
      ? prefs.selectedAudiences.filter((a) => a !== aud)
      : [...prefs.selectedAudiences, aud];
    updatePrefs({ selectedAudiences: next.length > 0 ? next : [aud] });
  };

  const toggleProduct = (id: string) => {
    const base = prefs.selectedProductIds.length > 0
      ? prefs.selectedProductIds
      : stockInfo.products.map((p) => p.id);
    const exists = base.includes(id);
    const next = exists ? base.filter((p) => p !== id) : [...base, id];
    updatePrefs({ selectedProductIds: next });
  };

  const handleGenerateOffline = () => {
    setErrorMsg(null);
    const plan = generateOfflineMarketingPlan({
      storeName,
      location: prefs.storeLocation,
      currency,
      products: selectedProducts,
      audiences: prefs.selectedAudiences,
      budgetUgx: prefs.adBudgetUgx,
      discountPct: prefs.offerDiscountPct,
      missingExpenses: stockInfo.missingExpenses,
      excludedOutOfStockCount: stockInfo.excludedOutOfStockCount,
      includeStorePhoto: prefs.includeStorePhoto,
    });
    setActivePlan(plan);
    const nextSaved = saveMarketingPlanLocally(ownerKey, plan);
    setSavedPlans(nextSaved);
    flashNotice('Offline weekly calendar generated and saved on this device.');
  };

  const handleGenerateGemini = async () => {
    setErrorMsg(null);
    if (!canUseGemini) {
      setErrorMsg('You are offline. Use "Generate Offline Plan" or reconnect to use Gemini.');
      return;
    }
    if (selectedProducts.length === 0) {
      setErrorMsg('No in-stock products with a positive selling price found. Update Inventory first.');
      return;
    }
    setGenerating(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        throw new Error('Sign in with your verified owner account to generate drafts with Gemini.');
      }

      const url = resolveAiApiUrl('/api/marketing-agent');
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          storeName,
          location: prefs.storeLocation,
          currency,
          budgetUgx: prefs.adBudgetUgx,
          discountPct: prefs.offerDiscountPct,
          audiences: prefs.selectedAudiences,
          storePhotoAvailable: prefs.includeStorePhoto,
          storePhotoDescription: STORE_PROMO_PHOTO_DESCRIPTION,
          products: selectedProducts.slice(0, 15).map((p) => ({
            name: p.name,
            unit: p.unit,
            qtyInStock: p.qtyInStock,
            sellingPrice: p.sellingPrice,
            costPlusExpenses: p.totalCostPlusExpenses,
          })),
        }),
      });

      const json = (await res.json().catch(() => ({}))) as {
        plan?: {
          summaryNote?: string;
          calendar?: Array<Record<string, unknown>>;
          paidAds?: Array<Record<string, unknown>>;
        };
        error?: string;
      };

      if (!res.ok || !json.plan || !Array.isArray(json.plan.calendar)) {
        throw new Error(json.error || `Gemini request failed (${res.status}).`);
      }

      // Ground every returned calendar item strictly back to real in-stock product price & safety checks
      const productByName = new Map(selectedProducts.map((p) => [p.name.trim().toLowerCase(), p]));
      const warnings: string[] = [];
      if (stockInfo.excludedOutOfStockCount > 0) {
        warnings.push(`${stockInfo.excludedOutOfStockCount} out-of-stock item(s) excluded from promotion.`);
      }
      if (stockInfo.missingExpenses) {
        warnings.push('No operating expenses recorded yet — offer checks use unit cost + transport/loading/packaging only.');
      }

      const calendar: MarketingCalendarItem[] = json.plan.calendar.map((raw, idx) => {
        const rawProdName = String(raw.productName || '');
        const matched =
          productByName.get(rawProdName.trim().toLowerCase()) ||
          selectedProducts.find((p) => rawProdName.toLowerCase().includes(p.name.toLowerCase())) ||
          selectedProducts[idx % selectedProducts.length];
        const rawType = String(raw.contentType || 'poster');
        const contentType: MarketingContentType = rawType === 'offer' ? 'offer' : 'poster';
        const rawPlatform = String(raw.platform || 'WhatsApp Status');
        const platform: MarketingPlatform = (MARKETING_PLATFORMS as readonly string[]).includes(rawPlatform)
          ? (rawPlatform as MarketingPlatform)
          : MARKETING_PLATFORMS[idx % MARKETING_PLATFORMS.length];
        const rawAud = String(raw.audience || prefs.selectedAudiences[0] || 'Households');
        const audience: MarketingAudience = (MARKETING_AUDIENCES as readonly string[]).includes(rawAud)
          ? (rawAud as MarketingAudience)
          : prefs.selectedAudiences[idx % prefs.selectedAudiences.length] || 'Households';

        const activeDiscount = contentType === 'offer' ? prefs.offerDiscountPct : 0;
        const safety = evaluateOfferSafety(matched, activeDiscount, currency);
        if (safety.status === 'warning-below-cost' && safety.warning) {
          warnings.push(`${String(raw.day || `Day ${idx + 1}`)} (${matched.name}): ${safety.warning}`);
        } else if (safety.status === 'missing-cost' && contentType === 'offer' && safety.warning) {
          warnings.push(`${String(raw.day || `Day ${idx + 1}`)} (${matched.name}): ${safety.warning}`);
        }

        return {
          id: `cal-ai-${Date.now()}-${idx}`,
          day: String(raw.day || `Day ${idx + 1}`),
          platform,
          contentType,
          audience,
          productName: matched.name,
          sellingPrice: matched.sellingPrice,
          offerDiscountPct: activeDiscount,
          title: String(raw.title || `${platform}: ${matched.name}`),
          englishText: String(raw.englishText || ''),
          lugandaText: String(raw.lugandaText || ''),
          visualBrief: String(raw.visualBrief || ''),
          callToAction: String(raw.callToAction || `Visit ${storeName} at ${prefs.storeLocation}.`),
          safety,
        };
      });

      const paidAds: MarketingPaidAdSuggestion[] = Array.isArray(json.plan.paidAds) && json.plan.paidAds.length > 0
        ? json.plan.paidAds.map((raw, idx) => ({
            id: `ad-ai-${Date.now()}-${idx}`,
            platform: String(raw.platform || 'Local Campaign'),
            objective: String(raw.objective || 'Local inquiries'),
            targeting: String(raw.targeting || `${prefs.storeLocation}`),
            budgetUgx: Math.max(0, Math.round(Number(raw.budgetUgx) || 0)),
            sharePct: Math.max(0, Math.round(Number(raw.sharePct) || 0)),
            duration: String(raw.duration || '7 days'),
            creativeIdea: String(raw.creativeIdea || ''),
            approvalNote: 'Draft only — never spends money without your approval.',
          }))
        : livePaidAds;

      const plan: MarketingPlan = {
        id: `mkt-gemini-${Date.now()}`,
        createdAt: new Date().toISOString(),
        source: 'gemini',
        storeName,
        location: prefs.storeLocation,
        currency,
        budgetUgx: Math.max(0, Math.round(prefs.adBudgetUgx || 0)),
        discountPct: prefs.offerDiscountPct,
        audiences: prefs.selectedAudiences,
        weekLabel: `Week of ${new Date().toISOString().slice(0, 10)}`,
        summaryNote: String(json.plan.summaryNote || 'Gemini weekly marketing draft — review & approve before posting.'),
        dataWarnings: Array.from(new Set(warnings)),
        calendar,
        paidAds,
      };

      setActivePlan(plan);
      const nextSaved = saveMarketingPlanLocally(ownerKey, plan);
      setSavedPlans(nextSaved);
      flashNotice('Gemini marketing calendar generated and saved offline.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach Gemini right now. You can use Generate Offline Plan instead.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveCurrentPlan = () => {
    if (!activePlan) return;
    const next = saveMarketingPlanLocally(ownerKey, activePlan);
    setSavedPlans(next);
    flashNotice('Saved on this device for offline viewing.');
  };

  const handleDeleteSavedPlan = (planId: string) => {
    const next = deleteSavedMarketingPlan(ownerKey, planId);
    setSavedPlans(next);
    if (activePlan?.id === planId) {
      setActivePlan(next[0] || null);
    }
  };

  const activePhotoSrc = prefs.includeStorePhoto && !photoLoadError ? STORE_PROMO_PHOTO_PATH : null;

  const posterFilename = (item: MarketingCalendarItem) =>
    `${sanitizeSlug(storeName)}-${sanitizeSlug(item.platform)}-${sanitizeSlug(item.productName)}-${sanitizeSlug(item.day)}.png`;

  const renderPosterForItem = async (item: MarketingCalendarItem) => {
    return renderMarketingPosterWithPhotoDataUrl(
      item,
      storeName,
      prefs.storeLocation,
      currency,
      activePhotoSrc
    );
  };

  const handleOpenPoster = async (item: MarketingCalendarItem, busyKey = item.id) => {
    setPosterBusyId(busyKey);
    try {
      const dataUrl = await renderPosterForItem(item);
      if (!dataUrl) {
        setErrorMsg('Could not render poster PNG on this device.');
        return;
      }
      setPosterPreview({
        title: `${item.platform} — ${item.productName}`,
        dataUrl,
        filename: posterFilename(item),
      });
    } finally {
      setPosterBusyId(null);
    }
  };

  const handleDownloadPoster = async (item: MarketingCalendarItem, busyKey = item.id) => {
    setPosterBusyId(busyKey);
    try {
      const dataUrl = await renderPosterForItem(item);
      if (!dataUrl) {
        setErrorMsg('Could not render poster PNG on this device.');
        return;
      }
      downloadDataUrl(dataUrl, posterFilename(item));
    } finally {
      setPosterBusyId(null);
    }
  };

  const handleCopyPosterItem = async (item: MarketingCalendarItem, copyId: string, busyKey = item.id) => {
    setPosterBusyId(busyKey);
    try {
      const dataUrl = await renderPosterForItem(item);
      if (!dataUrl) {
        setErrorMsg('Could not render poster PNG on this device.');
        return;
      }
      await handleCopyPngDataUrl(copyId, dataUrl);
    } finally {
      setPosterBusyId(null);
    }
  };

  const handleShareImage = async (src: string, filename: string) => {
    try {
      const outcome = await shareImageAsset({ src, filename, imageOnly: true });
      flashNotice(
        outcome === 'shared'
          ? 'Shared poster PNG.'
          : `Saved ${filename} — attach the poster PNG directly on any platform.`
      );
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setErrorMsg('Unable to share poster PNG on this device.');
    }
  };

  const handleSharePoster = async (item: MarketingCalendarItem, busyKey = item.id) => {
    setPosterBusyId(busyKey);
    try {
      const dataUrl = await renderPosterForItem(item);
      if (!dataUrl) {
        setErrorMsg('Could not render poster PNG on this device.');
        return;
      }
      await handleShareImage(dataUrl, posterFilename(item));
    } finally {
      setPosterBusyId(null);
    }
  };

  const buildStoreShowcaseItem = (): MarketingCalendarItem => {
    const prod = selectedProducts[0];
    const price = prod?.sellingPrice ?? 0;
    const unitLabel = prod?.unit ?? 'unit';
    const priceStr = prod ? `${formatMoney(price, currency)} / ${unitLabel}` : 'Fresh Market Prices';
    return {
      id: 'store-showcase-poster',
      day: 'This Week',
      platform: 'WhatsApp Status',
      contentType: 'poster',
      audience: prefs.selectedAudiences[0] || 'Households',
      productName: prod ? prod.name : 'Fresh Grains & Produce',
      sellingPrice: price,
      offerDiscountPct: 0,
      title: `${storeName} Showcase Poster`,
      englishText: prod
        ? `Visit ${storeName} at ${prefs.storeLocation} for ${prod.name} (${priceStr}) and fresh daily produce.`
        : `Visit ${storeName} at ${prefs.storeLocation} for fresh grains and farm produce every day.`,
      lugandaText: prod
        ? `Tukyalire e ${storeName} (${prefs.storeLocation}) ofune ${prod.name} ku ${priceStr}.`
        : `Tukyalire e ${storeName} (${prefs.storeLocation}) ofune emmere empya buli lunaku.`,
      visualBrief: '1080×1080 PNG store showcase poster',
      callToAction: `Visit ${storeName} at ${prefs.storeLocation}.`,
    };
  };

  const buildCustomerOfferPosterItem = (customer: CustomerRecord): MarketingCalendarItem | null => {
    if (!activeOfferProduct) return null;
    const safety = evaluateOfferSafety(activeOfferProduct, prefs.offerDiscountPct, currency);
    const priceTxt =
      prefs.offerDiscountPct > 0
        ? `${formatMoney(safety.offerPrice, currency)} / ${activeOfferProduct.unit} (was ${formatMoney(activeOfferProduct.sellingPrice, currency)})`
        : `${formatMoney(activeOfferProduct.sellingPrice, currency)} / ${activeOfferProduct.unit}`;
    return {
      id: `offer-${customer.id}`,
      day: 'Special Offer',
      platform: 'WhatsApp Status',
      contentType: 'offer',
      audience: prefs.selectedAudiences[0] || 'Households',
      productName: activeOfferProduct.name,
      sellingPrice: activeOfferProduct.sellingPrice,
      offerDiscountPct: prefs.offerDiscountPct,
      title: `Offer Poster: ${activeOfferProduct.name}`,
      englishText: `${activeOfferProduct.name} in stock at ${storeName} (${prefs.storeLocation}) — ${priceTxt}. Come early while stock lasts!`,
      lugandaText: `${activeOfferProduct.name} eri mu sitowa e ${storeName} (${prefs.storeLocation}) ku ${priceTxt}.`,
      visualBrief: '1080×1080 PNG offer poster',
      callToAction: `Visit ${storeName} at ${prefs.storeLocation}.`,
      safety,
    };
  };

  const buildCustomerOfferSummary = (customer: CustomerRecord): string => {
    if (!activeOfferProduct) {
      return `Add an in-stock product in Inventory to generate an offer poster PNG for ${customer.name}.`;
    }
    const safety = evaluateOfferSafety(activeOfferProduct, prefs.offerDiscountPct, currency);
    const priceTxt =
      prefs.offerDiscountPct > 0
        ? `${formatMoney(safety.offerPrice, currency)} / ${activeOfferProduct.unit} (was ${formatMoney(activeOfferProduct.sellingPrice, currency)})`
        : `${formatMoney(activeOfferProduct.sellingPrice, currency)} / ${activeOfferProduct.unit}`;
    return `Offer Poster PNG for ${customer.name}: ${activeOfferProduct.name} at ${priceTxt} (includes STOP opt-out footer).`;
  };

  const handleOptOutCustomer = async (customer: CustomerRecord) => {
    if (!onSaveCustomer || readOnly) return;
    setOptingOutId(customer.id);
    setErrorMsg(null);
    try {
      const today = new Date().toISOString().slice(0, 10);
      await onSaveCustomer(customer, {
        marketingOptIn: false,
        marketingOptOutDate: today,
      });
      flashNotice(`${customer.name} opted out of marketing offers.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save opt-out status.');
    } finally {
      setOptingOutId(null);
    }
  };

  const displayedCalendar = useMemo(() => {
    const items = activePlan?.calendar || [];
    if (platformFilter === 'All') return items;
    return items.filter((item) => item.platform === platformFilter);
  }, [activePlan, platformFilter]);

  const channelTotals = useMemo(() => {
    return channelRows.reduce(
      (acc, r) => ({
        customers: acc.customers + r.customerCount,
        optedIn: acc.optedIn + r.optedInCount,
        fullSales: acc.fullSales + r.fullSalesValue,
        cashRevenue: acc.cashRevenue + r.cashRevenue,
        cogs: acc.cogs + r.cogs,
        grossProfit: acc.grossProfit + r.grossProfit,
      }),
      { customers: 0, optedIn: 0, fullSales: 0, cashRevenue: 0, cogs: 0, grossProfit: 0 }
    );
  }, [channelRows]);

  return (
    <div className="space-y-5">
      {/* Top Approval Notice & Store Context */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-lg font-bold text-[#1C0E05]">Marketing Agent</h3>
            <span className="text-xs font-semibold text-[#0F766E]">· Drafts only</span>
          </div>
          <p className="text-xs text-[#4E2B16]">
            {storeName} · {prefs.storeLocation} · Shares 1080×1080 Poster PNGs only across all 6 platforms · Bilingual English &amp; Luganda
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
          <span>Shares Poster PNGs only — never posts, messages, or spends money without your approval.</span>
        </div>
      </div>

      {/* Store Promotional Photo Card */}
      <div className="border border-slate-200 rounded-xl bg-white overflow-hidden grid grid-cols-1 sm:grid-cols-12 items-stretch">
        <div className="sm:col-span-4 bg-slate-100 min-h-[140px] relative">
          {!photoLoadError ? (
            <img
              src={STORE_PROMO_PHOTO_PATH}
              alt={`${storeName} produce shelves and grain sacks`}
              referrerPolicy="no-referrer"
              onError={() => setPhotoLoadError(true)}
              className="w-full h-full object-cover sm:max-h-[185px]"
            />
          ) : (
            <div className="w-full h-full min-h-[140px] flex flex-col items-center justify-center p-4 text-center text-xs text-slate-600">
              <FileImage className="w-6 h-6 text-[#0F766E] mb-1.5" />
              <span>Store promotional photo</span>
            </div>
          )}
        </div>
        <div className="sm:col-span-8 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-display text-sm font-bold text-[#1C0E05]">
                Store promotional photo
              </h4>
              <span className="text-[11px] font-semibold text-[#0F766E]">
                {prefs.includeStorePhoto ? 'Active in poster PNGs' : 'Paused'}
              </span>
            </div>
            <p className="text-xs text-[#4E2B16] leading-relaxed">
              Your store aisle photo is embedded automatically into downloadable and shareable 1080×1080 PNG posters for all platforms. Works online and offline.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1C0E05] cursor-pointer">
              <input
                type="checkbox"
                checked={prefs.includeStorePhoto}
                onChange={(e) => updatePrefs({ includeStorePhoto: e.target.checked })}
                className="w-4 h-4 accent-[#0F766E]"
              />
              <span>Use in poster PNGs</span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={posterBusyId === 'store-showcase'}
                onClick={() => void handleSharePoster(buildStoreShowcaseItem(), 'store-showcase')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-xs font-semibold text-[#1C0E05] whitespace-nowrap cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>{posterBusyId === 'store-showcase' ? 'Rendering...' : 'Share Poster PNG'}</span>
              </button>
              <button
                type="button"
                disabled={posterBusyId === 'store-showcase'}
                onClick={() => void handleDownloadPoster(buildStoreShowcaseItem(), 'store-showcase')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Poster PNG</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Controls Grid */}
      <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <label className="space-y-1 block">
            <span className="text-[#4E2B16] font-semibold">Market location (targeting)</span>
            <input
              type="text"
              value={prefs.storeLocation}
              onChange={(e) => updatePrefs({ storeLocation: e.target.value })}
              placeholder="Lumino Market Zone, Busia, Uganda"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-[#4E2B16] font-semibold">Paid ad budget ({currency})</span>
            <input
              type="number"
              min={0}
              step={10000}
              value={prefs.adBudgetUgx}
              onChange={(e) => updatePrefs({ adBudgetUgx: Math.max(0, Number(e.target.value) || 0) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono tabular-nums text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-[#4E2B16] font-semibold">Test offer discount (%)</span>
            <input
              type="number"
              min={0}
              max={90}
              step={1}
              value={prefs.offerDiscountPct}
              onChange={(e) => updatePrefs({ offerDiscountPct: Math.max(0, Math.min(90, Number(e.target.value) || 0)) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono tabular-nums text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
          </label>
        </div>

        {/* Target Audiences */}
        <div className="space-y-1.5 text-xs">
          <div className="font-semibold text-[#4E2B16]">Target customers near {prefs.storeLocation}</div>
          <div className="flex flex-wrap gap-1.5">
            {MARKETING_AUDIENCES.map((aud) => {
              const active = prefs.selectedAudiences.includes(aud);
              return (
                <button
                  key={aud}
                  type="button"
                  onClick={() => toggleAudience(aud)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#0F766E] border-[#0F766E] text-white'
                      : 'bg-white border-slate-300 text-[#3E200F] hover:bg-slate-50'
                  }`}
                >
                  {aud}
                </button>
              );
            })}
          </div>
        </div>

        {/* In-stock Product Selector */}
        <div className="space-y-1.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[#4E2B16]">
              In-stock products eligible to promote ({stockInfo.products.length})
            </span>
            <span className="text-[11px] text-slate-500">
              {stockInfo.excludedOutOfStockCount > 0 ? `${stockInfo.excludedOutOfStockCount} out-of-stock excluded · ` : ''}
              {stockInfo.expenseRatioPct !== null
                ? `Expense ratio: ${stockInfo.expenseRatioPct}%`
                : 'No recorded expenses yet'}
            </span>
          </div>
          {stockInfo.products.length === 0 ? (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
              No in-stock products with a positive selling price were found.{' '}
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="font-semibold underline cursor-pointer"
              >
                Open Inventory
              </button>{' '}
              to add stock and selling prices.
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
              {stockInfo.products.map((p) => {
                const isSelected =
                  prefs.selectedProductIds.length === 0 || prefs.selectedProductIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleProduct(p.id)}
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-white border-[#0F766E] text-[#1C0E05]'
                        : 'bg-slate-100 border-slate-200 text-slate-400'
                    }`}
                  >
                    {p.name} · <span className="font-mono tabular-nums">{formatMoney(p.sellingPrice, currency)}</span> ({p.qtyInStock} {p.unit})
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Immediate Offer Below Cost + Expenses Warning */}
        {offerSafetyWarnings.length > 0 && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 space-y-1 text-xs text-red-900">
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              <span>Offer safety warning ({prefs.offerDiscountPct}% discount)</span>
            </div>
            <ul className="space-y-0.5 pl-5 list-disc">
              {offerSafetyWarnings.slice(0, 5).map(({ product, safety }) => (
                <li key={product.id}>{safety.warning}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={generating || !canUseGemini || stockInfo.products.length === 0}
              onClick={() => void handleGenerateGemini()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{generating ? 'Generating with Gemini...' : 'Generate with Gemini'}</span>
            </button>
            <button
              type="button"
              disabled={stockInfo.products.length === 0}
              onClick={handleGenerateOffline}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-[#1C0E05] text-xs font-semibold cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Generate offline draft</span>
            </button>
            {!canUseGemini && (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                <WifiOff className="w-3.5 h-3.5" />
                <span>Offline — saved plans stay viewable</span>
              </span>
            )}
          </div>

          {activePlan && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleSaveCurrentPlan}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-[#1C0E05] cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>
              {(displayedCalendar[0] || activePlan.calendar[0]) && (
                <>
                  <button
                    type="button"
                    disabled={posterBusyId === 'featured-plan-poster'}
                    onClick={() =>
                      void handleSharePoster(
                        displayedCalendar[0] || activePlan.calendar[0],
                        'featured-plan-poster'
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-xs font-medium text-[#1C0E05] cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>{posterBusyId === 'featured-plan-poster' ? 'Rendering...' : 'Share Featured PNG'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={posterBusyId === 'featured-plan-poster'}
                    onClick={() =>
                      void handleDownloadPoster(
                        displayedCalendar[0] || activePlan.calendar[0],
                        'featured-plan-poster'
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-xs font-medium text-[#1C0E05] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Featured PNG</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Status Messages */}
      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 text-xs text-red-800 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="font-semibold hover:underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}
      {noticeMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 text-xs text-emerald-900">
          {noticeMsg}
        </div>
      )}

      {/* Saved Offline Plans Bar */}
      {savedPlans.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[#4E2B16] font-semibold">Saved drafts (offline):</span>
          {savedPlans.slice(0, 5).map((p) => {
            const active = activePlan?.id === p.id;
            return (
              <span
                key={p.id}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 ${
                  active ? 'bg-[#1C0E05] text-white border-[#1C0E05]' : 'bg-white text-[#2E170A] border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActivePlan(p)}
                  className="font-medium cursor-pointer"
                >
                  {p.weekLabel} ({p.source === 'gemini' ? 'Gemini' : 'Offline'})
                </button>
                <button
                  type="button"
                  aria-label={`Delete saved plan ${p.weekLabel}`}
                  onClick={() => handleDeleteSavedPlan(p.id)}
                  className={`cursor-pointer ${active ? 'text-slate-300 hover:text-white' : 'text-slate-400 hover:text-red-600'}`}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-2">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'calendar', label: 'Weekly Calendar', icon: Calendar },
              { id: 'posters', label: 'Poster PNGs', icon: FileImage },
              { id: 'ads', label: 'Paid Ads', icon: Megaphone },
              { id: 'consent', label: `Consent (${consent.optedIn.length})`, icon: Users },
              { id: 'channels', label: 'Channel Profit', icon: TrendingUp },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  active ? 'bg-slate-100 text-[#1C0E05]' : 'text-[#4E2B16] hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {(subTab === 'calendar' || subTab === 'posters') && (
          <div className="flex items-center gap-1 text-xs">
            {(['both', 'en', 'lg'] as const).map((lv) => (
              <button
                key={lv}
                type="button"
                onClick={() => setLangView(lv)}
                className={`px-2.5 py-1 rounded-md border font-medium cursor-pointer ${
                  langView === lv
                    ? 'bg-[#0F766E] text-white border-[#0F766E]'
                    : 'bg-white text-[#4E2B16] border-slate-200 hover:bg-slate-50'
                }`}
              >
                {lv === 'both' ? 'EN + Luganda' : lv === 'en' ? 'English' : 'Luganda'}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Sub-Tab 1: Weekly Calendar */}
      {subTab === 'calendar' && (
        <div className="space-y-4">
          {!activePlan ? (
            <div className="py-10 text-center space-y-2 text-xs text-[#4E2B16]">
              <p className="font-semibold text-sm text-[#1C0E05]">No weekly marketing plan generated yet</p>
              <p>Click <strong>Generate with Gemini</strong> (when online) or <strong>Generate offline draft</strong> above.</p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <p className="text-[#3E200F]">
                  <span className="font-semibold text-[#1C0E05]">{activePlan.weekLabel}:</span>{' '}
                  {activePlan.summaryNote}
                </p>
                <select
                  value={platformFilter}
                  onChange={(e) => setPlatformFilter(e.target.value as 'All' | MarketingPlatform)}
                  aria-label="Filter by platform"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-[#1C0E05]"
                >
                  <option value="All">All 6 platforms</option>
                  {MARKETING_PLATFORMS.map((pl) => (
                    <option key={pl} value={pl}>{pl}</option>
                  ))}
                </select>
              </div>

              {activePlan.dataWarnings.length > 0 && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
                  {activePlan.dataWarnings.map((w, i) => (
                    <div key={i}>• {w}</div>
                  ))}
                </div>
              )}

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {displayedCalendar.map((item) => (
                    <article key={item.id} className="p-4 bg-white space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#4E2B16]">
                            <span className="font-bold text-[#1C0E05]">{item.day}</span>
                            <span>· {item.platform}</span>
                            <span>· {CONTENT_TYPE_LABEL[item.contentType]}</span>
                            <span>· For {item.audience}</span>
                          </div>
                          <h4 className="font-display text-sm font-bold text-[#1C0E05]">{item.title}</h4>
                        </div>
                        <div className="text-right font-mono tabular-nums text-xs">
                          <div className="font-bold text-[#1C0E05]">
                            {item.offerDiscountPct && item.offerDiscountPct > 0 && item.safety
                              ? formatMoney(item.safety.offerPrice, currency)
                              : formatMoney(item.sellingPrice, currency)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {item.productName}
                            {item.offerDiscountPct ? ` (${item.offerDiscountPct}% off)` : ''}
                          </div>
                        </div>
                      </div>

                      {item.safety?.status === 'warning-below-cost' && item.safety.warning && (
                        <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{item.safety.warning}</span>
                        </div>
                      )}

                      <div className={`grid grid-cols-1 ${langView === 'both' ? 'md:grid-cols-2' : ''} gap-3 text-xs`}>
                        {langView !== 'lg' && (
                          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                            <div className="font-bold text-[#4E2B16] uppercase text-[10px]">Poster Copy — English</div>
                            <p className="text-[#1C0E05] whitespace-pre-line leading-relaxed">{item.englishText}</p>
                          </div>
                        )}
                        {langView !== 'en' && (
                          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                            <div className="font-bold text-[#4E2B16] uppercase text-[10px]">Poster Copy — Luganda</div>
                            <p className="text-[#1C0E05] whitespace-pre-line leading-relaxed">{item.lugandaText}</p>
                          </div>
                        )}
                      </div>

                      <div className="text-[11px] text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                        <span><strong>Poster Layout:</strong> {item.visualBrief}</span>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          disabled={posterBusyId === item.id}
                          onClick={() => void handleOpenPoster(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-xs font-medium text-[#1C0E05] cursor-pointer"
                        >
                          <FileImage className="w-3.5 h-3.5 text-[#0F766E]" />
                          <span>{posterBusyId === item.id ? 'Rendering...' : 'Preview PNG'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={posterBusyId === item.id}
                          onClick={() => void handleCopyPosterItem(item, item.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-xs font-medium text-[#1C0E05] cursor-pointer"
                        >
                          {copiedKey === item.id ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                          <span>{copiedKey === item.id ? 'PNG Copied' : 'Copy PNG'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={posterBusyId === item.id}
                          onClick={() => void handleSharePoster(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-xs font-medium text-[#1C0E05] cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>Share Poster PNG</span>
                        </button>
                        <button
                          type="button"
                          disabled={posterBusyId === item.id}
                          onClick={() => void handleDownloadPoster(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download PNG</span>
                        </button>
                      </div>
                    </article>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Sub-Tab 2: Poster PNGs */}
      {subTab === 'posters' && (
        <div className="space-y-4">
          {!activePlan || activePlan.calendar.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Generate a weekly plan above to preview, share, and download PNG posters across all 6 platforms.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activePlan.calendar.map((item) => (
                <div key={item.id} className="border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col justify-between">
                  {prefs.includeStorePhoto && !photoLoadError && (
                    <div className="relative h-32 bg-slate-100">
                      <img
                        src={STORE_PROMO_PHOTO_PATH}
                        alt={`${storeName} ${item.productName} poster visual`}
                        referrerPolicy="no-referrer"
                        onError={() => setPhotoLoadError(true)}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent flex flex-col justify-end p-3 text-white">
                        <div className="text-[11px] font-medium text-emerald-200 truncate">
                          {item.platform} · For {item.audience}
                        </div>
                        <div className="font-display text-sm font-bold leading-tight truncate">
                          {item.productName} — {formatMoney(item.offerDiscountPct && item.safety ? item.safety.offerPrice : item.sellingPrice, currency)}
                        </div>
                      </div>
                    </div>
                  )}
                  <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs text-[#4E2B16]">
                        <span className="font-semibold">{CONTENT_TYPE_LABEL[item.contentType]} · {item.platform}</span>
                        <span className="font-mono tabular-nums font-bold text-[#1C0E05]">
                          {formatMoney(item.offerDiscountPct && item.safety ? item.safety.offerPrice : item.sellingPrice, currency)}
                        </span>
                      </div>
                      <h4 className="font-display text-sm font-bold text-[#1C0E05]">{item.title}</h4>
                      {langView !== 'lg' && (
                        <p className="text-xs text-[#3E200F] whitespace-pre-line leading-relaxed">{item.englishText}</p>
                      )}
                      {langView !== 'en' && (
                        <p className="text-xs text-[#4E2B16] border-t border-slate-100 pt-2 whitespace-pre-line leading-relaxed">{item.lugandaText}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        disabled={posterBusyId === item.id}
                        onClick={() => void handleOpenPoster(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-xs font-medium text-[#1C0E05] cursor-pointer"
                      >
                        <FileImage className="w-3.5 h-3.5 text-[#0F766E]" />
                        <span>{posterBusyId === item.id ? 'Rendering...' : 'Preview PNG'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={posterBusyId === item.id}
                        onClick={() => void handleCopyPosterItem(item, `ps-${item.id}`)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-xs font-medium text-[#1C0E05] cursor-pointer"
                      >
                        {copiedKey === `ps-${item.id}` ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                        <span>{copiedKey === `ps-${item.id}` ? 'PNG Copied' : 'Copy PNG'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={posterBusyId === item.id}
                        onClick={() => void handleSharePoster(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-xs font-medium text-[#1C0E05] cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Share PNG</span>
                      </button>
                      <button
                        type="button"
                        disabled={posterBusyId === item.id}
                        onClick={() => void handleDownloadPoster(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download PNG</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Sub-Tab 3: Paid Ads Targeted Around Lumino Market Zone, Busia */}
      {subTab === 'ads' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <h4 className="font-bold text-[#1C0E05]">
                Paid ad plan — {prefs.storeLocation}
              </h4>
              <p className="text-[#4E2B16]">
                Total weekly budget you set: <span className="font-mono tabular-nums font-bold text-[#1C0E05]">{formatMoney(prefs.adBudgetUgx, currency)}</span> (never spent automatically)
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const text = (activePlan?.paidAds || livePaidAds)
                  .map((a) => `${a.platform} — ${formatMoney(a.budgetUgx, currency)} (${a.duration})\nTargeting: ${a.targeting}\nIdea: ${a.creativeIdea}`)
                  .join('\n\n');
                downloadTextFile(text, `${sanitizeSlug(storeName)}-paid-ad-plan.txt`);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#1C0E05] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Ad Plan</span>
            </button>
          </div>

          <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
            {(activePlan?.paidAds || livePaidAds).map((ad) => (
              <div key={ad.id} className="p-4 bg-white space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-sm text-[#1C0E05]">{ad.platform}</span>
                  <span className="font-mono tabular-nums font-bold text-[#0F766E]">
                    {formatMoney(ad.budgetUgx, currency)} ({ad.sharePct}%) · {ad.duration}
                  </span>
                </div>
                <div className="text-[#4E2B16]"><strong>Objective:</strong> {ad.objective}</div>
                <div className="text-[#4E2B16]"><strong>Targeting:</strong> {ad.targeting}</div>
                <p className="text-[#1C0E05] leading-relaxed">{ad.creativeIdea}</p>
                <div className="text-[11px] text-slate-500">{ad.approvalNote}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sub-Tab 4: Consent & Opt-Out Messaging */}
      {subTab === 'consent' && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 divide-x divide-slate-200 border border-slate-200 rounded-xl bg-slate-50/70 text-xs">
            <div className="p-3.5">
              <div className="text-[#4E2B16]">Opted in (eligible)</div>
              <div className="font-mono tabular-nums text-lg font-bold text-emerald-700">{consent.optedIn.length}</div>
            </div>
            <div className="p-3.5">
              <div className="text-[#4E2B16]">Opted out (blocked)</div>
              <div className="font-mono tabular-nums text-lg font-bold text-red-700">{consent.optedOut.length}</div>
            </div>
            <div className="p-3.5">
              <div className="text-[#4E2B16]">No consent yet</div>
              <div className="font-mono tabular-nums text-lg font-bold text-slate-600">{consent.noConsent.length}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <label className="font-semibold text-[#4E2B16]" htmlFor="offer-product-picker">Offer product:</label>
              <select
                id="offer-product-picker"
                value={selectedOfferProductId}
                onChange={(e) => setSelectedOfferProductId(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[#1C0E05]"
              >
                {selectedProducts.length === 0 && <option value="">No in-stock products</option>}
                {selectedProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {formatMoney(p.sellingPrice, currency)}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="text-xs font-semibold text-[#0F766E] hover:underline cursor-pointer"
            >
              Manage consent in Customers →
            </button>
          </div>

          {consent.optedIn.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#4E2B16] border border-slate-200 rounded-xl bg-white">
              No customers have opted in to receive offers yet. Open the <strong>Customers</strong> tab and check &ldquo;Agreed to receive offers&rdquo; only after a customer gives permission.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white">
              {consent.optedIn.map((cust) => {
                const offerSummary = buildCustomerOfferSummary(cust);
                const offerItem = buildCustomerOfferPosterItem(cust);
                const busyKey = `cust-offer-${cust.id}`;
                return (
                  <div key={cust.id} className="p-4 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-sm text-[#1C0E05]">{cust.name}</span>
                        <span className="text-slate-500 ml-2">{cust.phone || 'No phone recorded'}</span>
                        <span className="text-emerald-700 ml-2 font-medium">
                          · Opted in{cust.marketingOptInDate ? ` ${cust.marketingOptInDate}` : ''}
                        </span>
                      </div>
                      {onSaveCustomer && !readOnly && (
                        <button
                          type="button"
                          disabled={optingOutId === cust.id}
                          onClick={() => void handleOptOutCustomer(cust)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-200 text-red-700 hover:bg-red-50 font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                          <span>{optingOutId === cust.id ? 'Saving...' : 'Opt out'}</span>
                        </button>
                      )}
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[#1C0E05]">
                      {offerSummary}
                    </div>
                    {offerItem && (
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={posterBusyId === busyKey}
                          onClick={() => void handleOpenPoster(offerItem, busyKey)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 font-medium text-[#1C0E05] cursor-pointer"
                        >
                          <FileImage className="w-3.5 h-3.5 text-[#0F766E]" />
                          <span>{posterBusyId === busyKey ? 'Rendering...' : 'Preview Poster PNG'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={posterBusyId === busyKey}
                          onClick={() => void handleSharePoster(offerItem, busyKey)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 font-medium text-[#1C0E05] cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>Share Poster PNG</span>
                        </button>
                        <button
                          type="button"
                          disabled={posterBusyId === busyKey}
                          onClick={() => void handleDownloadPoster(offerItem, busyKey)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white font-semibold cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download PNG</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {consent.optedOut.length > 0 && (
            <div className="text-[11px] text-slate-600">
              Excluded (opted out): {consent.optedOut.map((c) => `${c.name} (${c.marketingOptOutDate})`).join(', ')}.
            </div>
          )}
        </div>
      )}

      {/* Sub-Tab 5: Sales & Profit by Referral Channel (Cash Basis) */}
      {subTab === 'channels' && (
        <div className="space-y-3 overflow-x-auto">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
            <h4 className="font-bold text-[#1C0E05]">Sales &amp; profit by customer channel (cash basis)</h4>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="text-[#0F766E] font-semibold hover:underline cursor-pointer"
            >
              Record customer source →
            </button>
          </div>
          {channelRows.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No customers or sales recorded yet.</p>
          ) : (
            <table className="w-full text-xs border-collapse min-w-[700px]">
              <thead>
                <tr className="border-b border-slate-200 text-[#4E2B16] text-left">
                  <th className="py-2 pr-3 font-semibold">Channel / How heard</th>
                  <th className="py-2 px-2 font-semibold text-right">Customers</th>
                  <th className="py-2 px-2 font-semibold text-right">Opted in</th>
                  <th className="py-2 px-2 font-semibold text-right">Full sales</th>
                  <th className="py-2 px-2 font-semibold text-right">Cash revenue</th>
                  <th className="py-2 px-2 font-semibold text-right">COGS</th>
                  <th className="py-2 px-2 font-semibold text-right">Gross profit</th>
                  <th className="py-2 pl-2 font-semibold text-right">Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {channelRows.map((row) => (
                  <tr key={row.channel} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-3 font-medium text-[#1C0E05]">{row.channel}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">{row.customerCount}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">{row.optedInCount}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600">{formatMoney(row.fullSalesValue, currency)}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-[#1C0E05]">{formatMoney(row.cashRevenue, currency)}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">{formatMoney(row.cogs, currency)}</td>
                    <td className={`py-2.5 px-2 text-right font-mono tabular-nums font-semibold ${row.grossProfit < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                      {formatMoney(row.grossProfit, currency)}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums">
                      {row.marginPct !== null ? `${row.marginPct}%` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 font-bold text-[#1C0E05]">
                  <td className="py-2.5 pr-3">Total</td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums">{channelTotals.customers}</td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums">{channelTotals.optedIn}</td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums">{formatMoney(channelTotals.fullSales, currency)}</td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums">{formatMoney(channelTotals.cashRevenue, currency)}</td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums">{formatMoney(channelTotals.cogs, currency)}</td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums">{formatMoney(channelTotals.grossProfit, currency)}</td>
                  <td className="py-2.5 pl-2 text-right font-mono tabular-nums">
                    {channelTotals.cashRevenue > 0 ? `${Math.round((channelTotals.grossProfit / channelTotals.cashRevenue) * 1000) / 10}%` : '—'}
                  </td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      )}

      {/* Poster PNG Preview Modal */}
      {posterPreview && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setPosterPreview(null)}>
          <div className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="font-display text-sm font-bold text-[#1C0E05]">{posterPreview.title}</span>
              <button
                type="button"
                onClick={() => setPosterPreview(null)}
                className="text-xs font-semibold text-slate-600 hover:text-[#1C0E05] cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="p-4 bg-slate-100">
              <img src={posterPreview.dataUrl} alt={posterPreview.title} className="w-full h-auto rounded-lg shadow-sm" />
            </div>
            <div className="px-4 py-3 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPosterPreview(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-[#1C0E05] cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => void handleCopyPngDataUrl('modal-png', posterPreview.dataUrl)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#1C0E05] text-xs font-semibold cursor-pointer"
              >
                {copiedKey === 'modal-png' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'modal-png' ? 'PNG Copied' : 'Copy PNG'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleShareImage(
                    posterPreview.dataUrl,
                    posterPreview.filename
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#1C0E05] text-xs font-semibold cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share Poster PNG</span>
              </button>
              <button
                type="button"
                onClick={() => downloadDataUrl(posterPreview.dataUrl, posterPreview.filename)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PNG</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
