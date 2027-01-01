// Helper for calling server-side AI endpoints from the online web app,
// desktop app (http://localhost:47615), and Android app (https://localhost).
// No API keys are ever stored in the client; requests carry the user's
// Firebase ID token to the hosted server proxy.

const DEFAULT_REMOTE_API_BASE =
  'https://ais-pre-67li7qocnlvex7uwwaqrda-788093872286.europe-west1.run.app';

export function isDesktopOrAndroidRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname || '';
  const hasBridge = Boolean((window as unknown as { ledgerDesktop?: unknown }).ledgerDesktop);
  // Desktop runs on http://localhost:47615 and Android runs on https://localhost
  const isLocalPackagedOrigin =
    (host === 'localhost' && window.location.port === '47615') ||
    (host === 'localhost' && window.location.protocol === 'https:' && !window.location.port);
  return hasBridge || isLocalPackagedOrigin;
}

export function resolveAiApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (!isDesktopOrAndroidRuntime()) {
    return normalizedPath;
  }
  const envBase = (import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim();
  const base = (envBase || DEFAULT_REMOTE_API_BASE).replace(/\/+$/, '');
  return `${base}${normalizedPath}`;
}

export interface EthanInventoryContextItem {
  sku?: string;
  name?: string;
  category?: string;
  quantity?: number;
  unit?: string;
  sellingPrice?: number;
  reorderLevel?: number;
  status?: string;
}

export interface EthanOnlineOrderContextItem {
  orderNo?: string;
  date?: string;
  customerName?: string;
  channel?: string;
  itemDescription?: string;
  quantity?: number;
  total?: number;
  status?: string;
  paymentStatus?: string;
  paymentMethod?: string;
  paymentRef?: string;
  refundAmount?: number;
  refundDate?: string;
}

export interface EthanContextSnapshot {
  profile: {
    businessName?: string;
    city?: string;
    country?: string;
    currency?: string;
    phone?: string;
    email?: string;
    businessHours?: string;
    operatingStatus?: string;
    orderFormUrl?: string;
  };
  inventory: EthanInventoryContextItem[];
  onlineOrders: EthanOnlineOrderContextItem[];
  totals: {
    totalSalesCount: number;
    totalCustomersCount: number;
    lowStockCount: number;
  };
}

function formatOfflineAmount(amount: number | undefined, currency: string): string {
  const num = Math.round(Number(amount || 0));
  return `${currency} ${num.toLocaleString('en-US')}`;
}

export function buildOfflineEthanReply(
  question: string,
  context: EthanContextSnapshot,
  orderFormUrl?: string
): string {
  const q = question.trim().toLowerCase();
  const profile = context.profile || {};
  const currency = (profile.currency || 'UGX').trim() || 'UGX';
  const businessName = profile.businessName?.trim() || 'Ethan Grain & Produce Store';
  const location = [profile.city, profile.country].filter(Boolean).join(', ') || 'Lumino Market Zone, Busia, Uganda';
  const phone = profile.phone?.trim() || 'Not set';
  const email = profile.email?.trim() || 'Not set';
  const hours = profile.businessHours?.trim() || 'Mon–Sat, 08:00–18:00';
  const inventory = Array.isArray(context.inventory) ? context.inventory : [];
  const orders = Array.isArray(context.onlineOrders) ? context.onlineOrders : [];

  const matchedItems = inventory.filter((item) => {
    const name = (item.name || '').toLowerCase();
    const sku = (item.sku || '').toLowerCase();
    const cat = (item.category || '').toLowerCase();
    return (
      (name.length >= 3 && q.includes(name)) ||
      (sku.length >= 2 && q.includes(sku)) ||
      (cat.length >= 3 && q.includes(cat))
    );
  });

  const sections: string[] = [];

  if (q.includes('low stock') || q.includes('reorder') || q.includes('out of stock') || q.includes('shortage')) {
    const lowItems = inventory.filter((i) => Number(i.quantity || 0) <= Number(i.reorderLevel || 0));
    if (lowItems.length === 0) {
      sections.push(`All ${inventory.length} tracked item(s) at ${businessName} are currently above their reorder levels.`);
    } else {
      const lines = lowItems.slice(0, 12).map(
        (i) =>
          `- ${i.name || 'Item'}: ${i.quantity ?? 0} ${i.unit || 'units'} qty left (reorder at ${i.reorderLevel ?? 0}) · ${formatOfflineAmount(i.sellingPrice, currency)}`
      );
      sections.push(`Low / Out-of-stock items at ${businessName} (${lowItems.length} total):\n${lines.join('\n')}`);
    }
  } else if (q.includes('order') || q.includes('refund') || q.includes('payment') || q.includes('booking')) {
    if (orders.length === 0) {
      sections.push(`No online orders or bookings are recorded yet at ${businessName}.`);
    } else {
      const lines = orders.slice(0, 8).map(
        (o) =>
          `- ${o.orderNo || 'Order'}: ${o.customerName || 'Customer'} (${o.quantity ?? 0} × ${o.itemDescription || 'Item'}) · ${formatOfflineAmount(o.total, currency)} · Status: ${o.status || 'Pending'} · Payment: ${o.paymentStatus || 'Unpaid'}`
      );
      sections.push(
        `Recent online orders & bookings (${orders.length} shown):\n${lines.join('\n')}\n\nNote: Our team will review and confirm your order shortly.`
      );
    }
  } else if (matchedItems.length > 0) {
    const lines = matchedItems.slice(0, 10).map(
      (i) =>
        `- ${i.name || 'Item'}: ${i.quantity ?? 0} ${i.unit || 'units'} qty left · Price: ${formatOfflineAmount(i.sellingPrice, currency)} · ${i.status || 'In Stock'}`
    );
    sections.push(`Matching stock at ${businessName} (${location}):\n${lines.join('\n')}`);
  } else {
    const inStock = inventory.filter((i) => Number(i.quantity || 0) > 0);
    if (inStock.length > 0) {
      const lines = inStock.slice(0, 10).map(
        (i) =>
          `- ${i.name || 'Item'}: ${i.quantity ?? 0} ${i.unit || 'units'} qty left · ${formatOfflineAmount(i.sellingPrice, currency)}`
      );
      sections.push(`Current in-stock catalog at ${businessName} (${location}):\n${lines.join('\n')}`);
    } else {
      sections.push(`No items with remaining stock are recorded yet at ${businessName}.`);
    }
  }

  sections.push(
    `Store Contact & Hours: ${hours} · WhatsApp/Phone: ${phone} · Email: ${email}\n(Answered offline from your saved device data — connect to the internet for live Gemini AI replies.)`
  );

  const cleanFormUrl = (orderFormUrl || profile.orderFormUrl || '').trim();
  if (cleanFormUrl && /^https?:\/\//i.test(cleanFormUrl)) {
    sections.push(`Customer Ordering & Booking Form:\n${cleanFormUrl}`);
  }

  return sections.join('\n\n');
}

