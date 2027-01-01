import type {
  CurrencyCode,
  CustomerSegment,
  CustomerStatus,
  ExpensePaymentMethod,
  ExpenseStatus,
  InventoryStatus,
  OperatingStatus,
  PayFrequency,
  PurchaseStatus,
  SalePaymentMethod,
  SaleStatus,
  StaffStatus,
  SupplierStatus,
} from '../types/workbook';

export const CURRENCIES: CurrencyCode[] = [
  'UGX',
  'USD',
  'KES',
  'EUR',
  'GBP',
  'CAD',
  'AUD',
  'ZAR',
  'NGN',
  'INR',
];

export const OPERATING_STATUSES: OperatingStatus[] = [
  'Open',
  'By Appointment',
  'Seasonal',
  'Closed',
];

export const SALE_PAYMENT_METHODS: SalePaymentMethod[] = [
  'Mobile Money',
  'Cash',
  'Bank Transfer',
  'Card',
  'Check',
];
export const SALE_STATUSES: SaleStatus[] = ['Paid', 'Pending', 'Overdue'];

export const EXPENSE_PAYMENT_METHODS: ExpensePaymentMethod[] = [
  'Mobile Money',
  'Cash',
  'Bank Transfer',
  'Corporate Card',
  'Check',
];
export const EXPENSE_STATUSES: ExpenseStatus[] = ['Paid', 'Pending', 'Scheduled'];
export const PURCHASE_STATUSES: PurchaseStatus[] = ['Received', 'Ordered', 'Cancelled'];

export const CUSTOMER_SEGMENTS: CustomerSegment[] = ['Retail', 'SMB', 'Enterprise', 'Partner'];
export const CUSTOMER_STATUSES: CustomerStatus[] = ['Active', 'Lead', 'Inactive'];
export const SUPPLIER_STATUSES: SupplierStatus[] = ['Active', 'Inactive'];

export const PAY_FREQUENCIES: PayFrequency[] = ['Monthly', 'Bi-Weekly', 'Hourly'];
export const STAFF_STATUSES: StaffStatus[] = ['Active', 'On Leave', 'Inactive'];

export const SALE_CATEGORIES = [
  'Dry Grains',
  'Beans & Legumes',
  'Posho & Flour',
  'Groundnuts & Simsim',
  'Rice',
  'Root Tubers',
  'Wholesale Bags',
  'Other',
];

export const EXPENSE_CATEGORIES = [
  'Farm / Stock Purchase',
  'Market Stall Rent',
  'Transport & Boda',
  'Milling & Grinding',
  'Packaging & Sacks',
  'Utilities & Water',
  'Mobile Money Fees',
  'Wages & Labor',
  'KCCA License & Tax',
  'Other',
];

export const INVENTORY_CATEGORIES = [
  'Maize & Posho',
  'Beans & Peas',
  'Rice',
  'Millet & Sorghum',
  'Groundnuts & Simsim',
  'Cassava & Tubers',
  'Packaging Sacks',
  'Other',
];

export const STAFF_DEPARTMENTS = [
  'Management',
  'Shop Counter',
  'Stock & Weighing',
  'Milling',
  'Delivery & Boda',
  'Bookkeeping',
];

export const PRODUCE_UNITS = ['Kg', '50kg Bag', '100kg Bag', 'Tin (20L)', 'Sack', 'Pack', 'Crates'];

export const LIMITS = {
  businessName: 120,
  tradingName: 120,
  tagline: 180,
  industry: 80,
  businessType: 60,
  registrationNumber: 60,
  taxId: 60,
  streetAddress: 160,
  city: 80,
  stateRegion: 80,
  postalCode: 24,
  country: 80,
  phone: 40,
  email: 120,
  website: 160,
  businessHours: 120,
  foundedYear: 10,
  ownerName: 100,
  bankInfo: 160,
  invoiceTerms: 200,
  code: 40,
  date: 20,
  name: 120,
  description: 200,
  category: 60,
  unit: 30,
  location: 80,
  role: 80,
  notes: 300,
} as const;

export function clipStr(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function clampNum(value: number | string, min = 0, max = 100000000): number {
  const num = typeof value === 'number' ? value : parseFloat(value);
  if (!Number.isFinite(num)) return min;
  return Math.min(Math.max(num, min), max);
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function deriveInventoryStatus(quantity: number, reorderLevel: number): InventoryStatus {
  if (quantity <= 0) return 'Out of Stock';
  if (quantity <= reorderLevel) return 'Low Stock';
  return 'In Stock';
}

/**
 * Computes consistent amountPaid and balanceDue for any sale or POS line item,
 * guaranteeing 0 <= balanceDue <= total and amountPaid = round2(total - balanceDue).
 */
export function resolveSalePaymentBreakdown(
  total: number,
  options: {
    balanceDue?: number | null;
    amountPaid?: number | null;
    status?: 'Paid' | 'Pending' | 'Overdue';
  } = {}
): { amountPaid: number; balanceDue: number } {
  const safeTotal = round2(clampNum(total, 0, 1000000000));
  if (safeTotal <= 0) {
    return { amountPaid: 0, balanceDue: 0 };
  }
  if (typeof options.balanceDue === 'number' && Number.isFinite(options.balanceDue)) {
    const balanceDue = round2(clampNum(options.balanceDue, 0, safeTotal));
    return {
      balanceDue,
      amountPaid: round2(Math.max(0, safeTotal - balanceDue)),
    };
  }
  if (typeof options.amountPaid === 'number' && Number.isFinite(options.amountPaid)) {
    const amountPaid = round2(clampNum(options.amountPaid, 0, safeTotal));
    return {
      amountPaid,
      balanceDue: round2(Math.max(0, safeTotal - amountPaid)),
    };
  }
  if (options.status === 'Pending' || options.status === 'Overdue') {
    return { amountPaid: 0, balanceDue: safeTotal };
  }
  return { amountPaid: safeTotal, balanceDue: 0 };
}

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
