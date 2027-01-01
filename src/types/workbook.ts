import { Timestamp } from 'firebase/firestore';

export type SheetId =
  | 'dashboard'
  | 'analytics'
  | 'operations'
  | 'audit'
  | 'pos'
  | 'efris'
  | 'accounts'
  | 'credit'
  | 'users'
  | 'posSummary'
  | 'sales'
  | 'purchases'
  | 'expenses'
  | 'inventory'
  | 'customers'
  | 'suppliers'
  | 'staff'
  | 'onlineOrders'
  | 'workspace'
  | 'stores'
  | 'profile'
  | 'aiTeam'
  | 'updates';

export type CurrencyCode =
  | 'UGX'
  | 'USD'
  | 'EUR'
  | 'GBP'
  | 'KES'
  | 'CAD'
  | 'AUD'
  | 'ZAR'
  | 'NGN'
  | 'INR';

export type OperatingStatus = 'Open' | 'By Appointment' | 'Seasonal' | 'Closed';

export type SalePaymentMethod = 'Bank Transfer' | 'Card' | 'Cash' | 'Mobile Money' | 'Check';
export type SaleStatus = 'Paid' | 'Pending' | 'Overdue';

export type ExpensePaymentMethod =
  | 'Bank Transfer'
  | 'Corporate Card'
  | 'Cash'
  | 'Mobile Money'
  | 'Check';
export type ExpenseStatus = 'Paid' | 'Pending' | 'Scheduled';

export type InventoryStatus = 'In Stock' | 'Low Stock' | 'Out of Stock';
export type PurchaseStatus = 'Received' | 'Ordered' | 'Cancelled';

export type CustomerSegment = 'Enterprise' | 'SMB' | 'Retail' | 'Partner';
export type CustomerStatus = 'Active' | 'Lead' | 'Inactive';
export type SupplierStatus = 'Active' | 'Inactive';

export type PayFrequency = 'Monthly' | 'Bi-Weekly' | 'Hourly';
export type StaffStatus = 'Active' | 'On Leave' | 'Inactive';

export interface BusinessProfile {
  ownerId: string;
  businessName: string;
  tradingName: string;
  tagline: string;
  industry: string;
  businessType: string;
  registrationNumber: string;
  taxId: string;
  currency: CurrencyCode;
  streetAddress: string;
  city: string;
  stateRegion: string;
  postalCode: string;
  country: string;
  phone: string;
  email: string;
  website: string;
  businessHours: string;
  foundedYear: string;
  ownerName: string;
  bankInfo: string;
  invoiceTerms: string;
  operatingStatus: OperatingStatus;
  sampleLoaded: boolean;
  openingCashBalance?: number;
  openingCashDate?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SaleRecord {
  id: string;
  ownerId: string;
  invoiceNo: string;
  date: string;
  customerName: string;
  itemDescription: string;
  category: string;
  quantity: number;
  unitPrice: number;
  unitCost?: number;
  costOfSales?: number;
  taxRate: number;
  subtotal: number;
  taxAmount: number;
  total: number;
  amountPaid?: number;
  balanceDue?: number;
  paymentMethod: SalePaymentMethod;
  status: SaleStatus;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ExpenseRecord {
  id: string;
  ownerId: string;
  refNo: string;
  date: string;
  vendor: string;
  category: string;
  description: string;
  amount: number;
  paymentMethod: ExpensePaymentMethod;
  status: ExpenseStatus;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InventoryItem {
  id: string;
  ownerId: string;
  sku: string;
  name: string;
  category: string;
  supplier: string;
  unit: string;
  quantity: number;
  reorderLevel: number;
  unitCost: number;
  sellingPrice: number;
  stockValue: number;
  location: string;
  status: InventoryStatus;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CustomerRecord {
  id: string;
  ownerId: string;
  code: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  location: string;
  segment: CustomerSegment;
  status: CustomerStatus;
  notes: string;
  marketingSource?: string;
  marketingOptIn?: boolean;
  marketingOptInDate?: string;
  marketingOptOutDate?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SupplierRecord {
  id: string;
  ownerId: string;
  code: string;
  name: string;
  contactPerson: string;
  email: string;
  phone: string;
  location: string;
  category: string;
  status: SupplierStatus;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StaffRecord {
  id: string;
  ownerId: string;
  employeeCode: string;
  fullName: string;
  role: string;
  department: string;
  email: string;
  phone: string;
  payRate: number;
  payFrequency: PayFrequency;
  startDate: string;
  status: StaffStatus;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PurchaseRecord {
  id: string;
  ownerId: string;
  purchaseNo: string;
  date: string;
  supplier: string;
  itemId: string;
  sku: string;
  itemName: string;
  category: string;
  unit: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  paymentMethod: ExpensePaymentMethod;
  status: PurchaseStatus;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type PosPaymentMethod = 'Cash' | 'MTN MoMo' | 'Airtel Money' | 'Bank Transfer' | 'Split' | 'Credit';
export type PosVatMode = 'Standard 18%' | 'Zero-Rated 0%' | 'Exempt';
export type PosMomoStatus = 'Confirmed' | 'Pending' | 'Not Applicable' | 'Failed';
export type EfrisStatus = 'Fiscalized' | 'Pending' | 'Failed' | 'Voided';
export type PosReceiptStatus = 'Completed' | 'Pending' | 'Refunded' | 'Voided';

export interface PosReceiptLineItem {
  itemId: string;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  unitCost?: number;
  stockLeft?: number;
  amountPaid?: number;
  balanceDue?: number;
}

export interface PosReceipt {
  id: string;
  ownerId: string;
  receiptNo: string;
  date: string;
  time: string;
  customerName: string;
  buyerTin: string;
  cashierName: string;
  cashierRole: string;
  itemsSummary: string;
  itemsCount: number;
  lineItems?: PosReceiptLineItem[];
  subtotal: number;
  discount: number;
  vatMode: PosVatMode;
  vatAmount: number;
  total: number;
  amountTendered: number;
  changeDue: number;
  balanceDue?: number;
  paymentMethod: PosPaymentMethod;
  paymentRef: string;
  momoPhone: string;
  momoStatus: PosMomoStatus;
  efrisStatus: EfrisStatus;
  efrisFdn: string;
  efrisVerificationCode: string;
  efrisQrData: string;
  saleId: string;
  saleIds?: string[];
  inventoryDeducted?: boolean;
  status: PosReceiptStatus;
  stockRestored?: boolean;
  stockRestoredAt?: string;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type PosAccountType =
  | 'Cash Drawer'
  | 'MTN MoMo Wallet'
  | 'Airtel Money Wallet'
  | 'Bank Account';

export type PosAccountEntryType =
  | 'Sale In'
  | 'Expense Out'
  | 'Deposit / Float'
  | 'Withdrawal / Drop'
  | 'Transfer'
  | 'Refund Out'
  | 'Shift Close'
  | 'Credit Repayment'
  | 'Capital In';

export interface PosAccountEntry {
  id: string;
  ownerId: string;
  refNo: string;
  date: string;
  account: PosAccountType;
  counterAccount: string;
  entryType: PosAccountEntryType;
  amount: number;
  direction: 'In' | 'Out';
  description: string;
  operatorName: string;
  status: 'Posted' | 'Pending' | 'Reconciled';
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type PosUserRole = 'Owner' | 'Manager' | 'Cashier' | 'Accountant';

export interface PosUser {
  id: string;
  ownerId: string;
  username: string;
  fullName: string;
  email?: string;
  role: PosUserRole;
  phone: string;
  branch: string;
  pinHash: string;
  canSell: boolean;
  canDiscount: boolean;
  canFiscalize: boolean;
  canRefund: boolean;
  canManageStock: boolean;
  canViewAccounts: boolean;
  canManageUsers: boolean;
  status: 'Active' | 'Suspended';
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WorkspaceMemberLink {
  ownerId: string;
  memberEmail: string;
  posUserId: string;
  role: PosUserRole;
  status: 'Active' | 'Suspended';
  workspaceName: string;
}

export type CustomerCreditStatus = 'Open' | 'Partial' | 'Paid' | 'Overdue';

export interface CustomerCreditRecord {
  id: string;
  ownerId: string;
  creditRef: string;
  date: string;
  dueDate: string;
  customerName: string;
  customerPhone: string;
  receiptId: string;
  receiptNo: string;
  saleId?: string;
  saleIds?: string[];
  itemsSummary: string;
  originalAmount: number;
  paidAmount: number;
  balance: number;
  status: CustomerCreditStatus;
  lastPaymentDate: string;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type OnlineOrderChannel = 'WhatsApp' | 'Email' | 'TikTok' | 'Online Web Form' | 'Direct';
export type OnlineOrderStatus = 'Pending' | 'Confirmed' | 'Completed' | 'Cancelled';
export type OnlinePaymentStatus = 'Unpaid' | 'Paid Online' | 'Refunded';
export type OnlinePaymentMethod = 'MTN MoMo' | 'Airtel Money' | 'Bank Transfer' | 'Card' | 'None';

export interface OnlineOrderRecord {
  id: string;
  ownerId: string;
  orderNo: string;
  date: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  deliveryLocation: string;
  channel: OnlineOrderChannel;
  itemDescription: string;
  quantity: number;
  unitPrice: number;
  total: number;
  status: OnlineOrderStatus;
  paymentStatus: OnlinePaymentStatus;
  paymentMethod: OnlinePaymentMethod;
  paymentRef: string;
  refundAmount: number;
  refundDate: string;
  refundReason: string;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface YearCloseStockItem {
  itemId: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  unitCost: number;
  costValue: number;
}

export interface YearCloseRecord {
  id: string;
  ownerId: string;
  year: number;
  periodStart: string;
  periodEnd: string;
  timezone: 'Africa/Kampala';
  status: 'Closed' | 'Reconciled';
  revision: number;
  revenue: number;
  cogs: number;
  grossProfit: number;
  expenses: number;
  netProfit: number;
  openingStockValue: number;
  closingStockValue: number;
  openingCashAtHand: number;
  closingCashAtHand: number;
  unpaidCustomerDebts: number;
  supplierBalances: number;
  priorYearDebtCollected: number;
  closingStockItems: YearCloseStockItem[];
  contentHash: string;
  closedAtIso: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WorkbookData {
  profile: BusinessProfile | null;
  sales: SaleRecord[];
  purchases: PurchaseRecord[];
  expenses: ExpenseRecord[];
  inventory: InventoryItem[];
  customers: CustomerRecord[];
  suppliers?: SupplierRecord[];
  staff: StaffRecord[];
  posReceipts: PosReceipt[];
  posAccounts: PosAccountEntry[];
  posUsers: PosUser[];
  customerCredits: CustomerCreditRecord[];
  onlineOrders: OnlineOrderRecord[];
  yearCloses?: YearCloseRecord[];
}
