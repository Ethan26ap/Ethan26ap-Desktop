import {
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  commitWrite,
  db,
  getDocOfflineSafe,
  handleFirestoreError,
  isBrowserOnline,
  OperationType,
} from '../firebase';
import { buildDefaultProfile } from './sampleData';
import {
  buildStockLeftByIdMap,
  computeRenumberedSalesInvoices,
  ensureUniqueManualCode,
  localISODate,
  nextUniqueCode,
} from './formatters';
import { sanitizeProfile } from './workbookService';
import {
  buildEfrisQrString,
  generateEfrisFdn,
  generateMomoRef,
  generateVerificationCode,
  getDefaultPermissions,
  hashPosPin,
  nowTimeLabel,
  paymentMethodToAccount,
  paymentMethodToSaleMethod,
} from './ugandaPos';
import {
  clampNum,
  clipStr,
  deriveInventoryStatus,
  LIMITS,
  makeSafeId,
  round2,
  todayISO,
} from './validation';
import { normalizeEmail, normalizeUsername } from './operatorAuth';
import type {
  BusinessProfile,
  CustomerCreditRecord,
  CustomerCreditStatus,
  EfrisStatus,
  InventoryItem,
  PosAccountEntry,
  PosAccountEntryType,
  PosAccountType,
  PosMomoStatus,
  PosPaymentMethod,
  PosReceipt,
  PosReceiptLineItem,
  PosUser,
  PosUserRole,
  PosVatMode,
  SaleRecord,
  WorkspaceMemberLink,
} from '../types/workbook';

export interface CartLineInput {
  item: InventoryItem;
  quantity: number;
  unitPrice: number;
  unitCost?: number;
  balanceDue?: number;
}

export interface CheckoutInput {
  cart: CartLineInput[];
  customerName: string;
  buyerTin: string;
  cashierName: string;
  cashierRole: string;
  discount: number;
  vatMode: PosVatMode;
  vatAmount: number;
  subtotal: number;
  total: number;
  amountTendered: number;
  changeDue: number;
  paymentMethod: PosPaymentMethod;
  momoPhone: string;
  paymentRef: string;
  autoFiscalize: boolean;
  sellerTin: string;
  creditDueDate?: string;
  customerPhone?: string;
  saleDate?: string;
  notes?: string;
}

async function resolveProfileExists(
  ownerId: string,
  hasExistingProfile: boolean,
  forceServerCheck = false
): Promise<boolean> {
  if (hasExistingProfile) return true;
  if (forceServerCheck && isBrowserOnline()) {
    try {
      const wsSnap = await getDocOfflineSafe(doc(db, 'workspaces', ownerId), true);
      if (wsSnap) return wsSnap.exists();
    } catch {
      return false;
    }
  }
  const wsSnap = await getDocOfflineSafe(doc(db, 'workspaces', ownerId), true);
  return Boolean(wsSnap?.exists());
}

function attachWorkspaceIfMissing(
  batch: ReturnType<typeof writeBatch>,
  ownerId: string,
  hasExistingProfile: boolean
): BusinessProfile | null {
  if (hasExistingProfile) return null;
  const fallback = sanitizeProfile(
    ownerId,
    buildDefaultProfile(ownerId, auth.currentUser?.displayName, auth.currentUser?.email)
  );
  batch.set(doc(db, 'workspaces', ownerId), {
    ...fallback,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return fallback;
}

function isReceiptAlreadyRestored(receipt: PosReceipt): boolean {
  return (
    Boolean(receipt.stockRestored) ||
    receipt.status === 'Refunded' ||
    receipt.status === 'Voided' ||
    receipt.efrisStatus === 'Voided'
  );
}

/**
 * Determines whether a receipt deducted Inventory.quantity directly at checkout.
 * Receipts created by the current POS flow (either flagged inventoryDeducted === false
 * or linked to SaleRecord rows prefixed with "POS Receipt ") do NOT deduct Inventory.quantity
 * and instead rely on linked SaleRecord rows to drive Qty Sold and Left in Stock.
 */
function didReceiptDeductInventory(receipt: PosReceipt, currentSales: SaleRecord[]): boolean {
  if (receipt.inventoryDeducted === false) return false;
  if (receipt.inventoryDeducted === true) return true;
  const receiptNoKey = (receipt.receiptNo || '').trim().toLowerCase();
  const explicitIds = new Set<string>([...(receipt.saleIds || []), receipt.saleId].filter(Boolean));
  const hasPosSaleLine = currentSales.some((s) => {
    const matchesId = explicitIds.has(s.id);
    const matchesNo = Boolean(receiptNoKey && (s.invoiceNo || '').trim().toLowerCase() === receiptNoKey);
    return (matchesId || matchesNo) && (s.notes || '').startsWith('POS Receipt ');
  });
  return !hasPosSaleLine;
}

function isPermissionDeniedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  const code = (err as { code?: string })?.code || '';
  return code === 'permission-denied' || msg.includes('missing or insufficient permissions');
}

function resolveReceiptRestockLines(
  receipt: PosReceipt,
  currentInventory: InventoryItem[]
): { item: InventoryItem; quantity: number }[] {
  const byId = new Map<string, InventoryItem>();
  const byName = new Map<string, InventoryItem>();
  const bySku = new Map<string, InventoryItem>();

  for (const inv of currentInventory) {
    byId.set(inv.id, inv);
    const n = inv.name.trim().toLowerCase();
    if (n && !byName.has(n)) byName.set(n, inv);
    const s = (inv.sku || '').trim().toLowerCase();
    if (s && !bySku.has(s)) bySku.set(s, inv);
  }

  const aggregated = new Map<string, { item: InventoryItem; quantity: number }>();
  const addLine = (item: InventoryItem | undefined, rawQty: number) => {
    if (!item || !Number.isFinite(rawQty) || rawQty <= 0) return;
    const prev = aggregated.get(item.id);
    aggregated.set(item.id, {
      item,
      quantity: round2((prev?.quantity ?? 0) + rawQty),
    });
  };

  if (Array.isArray(receipt.lineItems) && receipt.lineItems.length > 0) {
    for (const line of receipt.lineItems) {
      const matched =
        byId.get(line.itemId) ||
        bySku.get((line.sku || '').trim().toLowerCase()) ||
        byName.get((line.name || '').trim().toLowerCase());
      addLine(matched, line.quantity);
    }
    return Array.from(aggregated.values());
  }

  // Fallback for legacy receipts saved before structured lineItems existed:
  // itemsSummary format is "Name (Qty Unit), Name 2 (Qty Unit)"
  const summary = (receipt.itemsSummary || '').trim();
  if (!summary) return [];

  const segments = summary.split(/,\s*(?=[^,()]*\(\s*[\d.,]+(?:\s+[^)]*)?\s*\))/);
  for (const rawSeg of segments) {
    const seg = rawSeg.trim();
    const match = seg.match(/^(.*?)\s*\(\s*([\d.,]+)(?:\s+[^)]*)?\s*\)$/);
    if (!match) continue;
    const nameKey = match[1].trim().toLowerCase();
    const qtyVal = parseFloat(match[2].replace(/,/g, ''));
    const matched = byName.get(nameKey) || bySku.get(nameKey);
    addLine(matched, qtyVal);
  }

  return Array.from(aggregated.values());
}

function applyStockRefundInBatch(
  batch: ReturnType<typeof writeBatch>,
  ownerId: string,
  receipt: PosReceipt,
  currentInventory: InventoryItem[]
): {
  updatedInventory: InventoryItem[];
  restoredUnits: number;
  restoredItems: number;
} {
  const lines = resolveReceiptRestockLines(receipt, currentInventory);
  if (lines.length === 0) {
    return { updatedInventory: currentInventory, restoredUnits: 0, restoredItems: 0 };
  }

  const nextInvMap = new Map(currentInventory.map((item) => [item.id, item]));
  let restoredUnits = 0;
  let restoredItems = 0;

  for (const line of lines) {
    const existingItem = nextInvMap.get(line.item.id);
    if (!existingItem) continue;
    const updatedQty = round2(clampNum(existingItem.quantity + line.quantity, 0, 100000000));
    const updatedStockValue = round2(clampNum(updatedQty * existingItem.unitCost, 0, 1000000000));
    const updatedStatus = deriveInventoryStatus(updatedQty, existingItem.reorderLevel);

    batch.update(doc(db, 'workspaces', ownerId, 'inventory', existingItem.id), {
      quantity: updatedQty,
      stockValue: updatedStockValue,
      status: updatedStatus,
      updatedAt: serverTimestamp(),
    });

    nextInvMap.set(existingItem.id, {
      ...existingItem,
      quantity: updatedQty,
      stockValue: updatedStockValue,
      status: updatedStatus,
    });

    restoredUnits = round2(restoredUnits + line.quantity);
    restoredItems += 1;
  }

  return {
    updatedInventory: Array.from(nextInvMap.values()),
    restoredUnits,
    restoredItems,
  };
}

function findLinkedSaleIds(receipt: PosReceipt, currentSales: SaleRecord[]): string[] {
  const ids = new Set<string>();
  const receiptNoKey = (receipt.receiptNo || '').trim().toLowerCase();
  const explicitIds = new Set<string>(
    [...(receipt.saleIds || []), receipt.saleId].filter(Boolean)
  );
  for (const s of currentSales) {
    if (
      explicitIds.has(s.id) ||
      (receiptNoKey && (s.invoiceNo || '').trim().toLowerCase() === receiptNoKey)
    ) {
      ids.add(s.id);
    }
  }
  return Array.from(ids);
}

function findLinkedAccountIds(
  receipt: PosReceipt,
  currentAccounts: PosAccountEntry[]
): string[] {
  const receiptNoKey = (receipt.receiptNo || '').trim().toLowerCase();
  if (!receiptNoKey) return [];
  const refundRefKey = `rf-${receiptNoKey}`;
  return currentAccounts
    .filter((entry) => {
      const ref = (entry.refNo || '').trim().toLowerCase();
      return (
        (ref === receiptNoKey && entry.entryType === 'Sale In') ||
        (ref === refundRefKey && entry.entryType === 'Refund Out')
      );
    })
    .map((entry) => entry.id);
}

function findLinkedCreditIds(
  receipt: PosReceipt,
  currentCredits: CustomerCreditRecord[],
  onlyUnpaid = false
): string[] {
  const receiptNoKey = (receipt.receiptNo || '').trim().toLowerCase();
  return currentCredits
    .filter((c) => {
      const matches =
        (c.receiptId && c.receiptId === receipt.id) ||
        (receiptNoKey && (c.receiptNo || '').trim().toLowerCase() === receiptNoKey);
      if (!matches) return false;
      return onlyUnpaid ? (Number(c.paidAmount) || 0) <= 0 : true;
    })
    .map((c) => c.id);
}

export async function completePosCheckout(
  ownerId: string,
  hasExistingProfile: boolean,
  input: CheckoutInput,
  currentInventory: InventoryItem[],
  receiptSequence: number,
  existingReceiptNos: string[] = [],
  currentSales: SaleRecord[] = [],
  existingCreditRefs: string[] = []
): Promise<{
  receipt: PosReceipt;
  sale: SaleRecord;
  sales: SaleRecord[];
  accountEntry: PosAccountEntry | null;
  creditRecord: CustomerCreditRecord | null;
  updatedInventory: InventoryItem[];
  createdProfile: BusinessProfile | null;
}> {
  const receiptId = makeSafeId('pos');
  const entryId = makeSafeId('acct');
  const path = `workspaces/${ownerId}/pos_receipts/${receiptId}`;

  const rawSaleDate = (input.saleDate || '').trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawSaleDate) ? rawSaleDate : todayISO();
  const time = clipStr(nowTimeLabel(), 20);
  const receiptNo =
    clipStr(
      existingReceiptNos.length > 0
        ? nextUniqueCode(existingReceiptNos, 'POS-', 4001, 4)
        : `POS-${String(4001 + receiptSequence)}`,
      40
    ) || 'POS-4001';
  const itemsCount = input.cart.reduce((s, l) => s + l.quantity, 0);
  const itemsSummary = clipStr(
    input.cart.map((l) => `${l.item.name || 'Item'} (${l.quantity} ${l.item.unit || 'Unit'})`).join(', '),
    500
  );

  const receiptSubtotal = round2(clampNum(input.subtotal, 0, 1000000000));
  const receiptDiscount = round2(clampNum(input.discount, 0, 1000000000));
  const receiptVatAmount = round2(clampNum(input.vatAmount, 0, 1000000000));
  const receiptTotal = round2(clampNum(input.total, 0, 1000000000));
  const netBeforeVat = round2(Math.max(0, receiptSubtotal - receiptDiscount));

  const isMomo = input.paymentMethod === 'MTN MoMo' || input.paymentMethod === 'Airtel Money';
  const isCredit = input.paymentMethod === 'Credit';
  const momoStatus: PosMomoStatus = isMomo ? 'Confirmed' : 'Not Applicable';
  const paymentRef = clipStr(input.paymentRef || generateMomoRef(input.paymentMethod), 80);

  const fdn = input.autoFiscalize ? clipStr(generateEfrisFdn(), 40) : '';
  const verificationCode = input.autoFiscalize ? clipStr(generateVerificationCode(), 40) : '';
  const qrData = input.autoFiscalize
    ? clipStr(buildEfrisQrString(fdn, verificationCode, input.sellerTin, receiptTotal), 220)
    : '';
  const efrisStatus: EfrisStatus = input.autoFiscalize ? 'Fiscalized' : 'Pending';

  const baseStockLeftMap = buildStockLeftByIdMap(currentInventory, currentSales);
  const salePaymentMethod = paymentMethodToSaleMethod(input.paymentMethod);
  const saleTaxRate = input.vatMode === 'Standard 18%' ? 18 : 0;

  // Create one exact SaleRecord per cart line item so the Sales sheet, Inventory Sold/Left,
  // Credit & Debtors balances, and POS Terminal availability stay synchronized.
  const lineItems: PosReceiptLineItem[] = [];
  const saleRecords: SaleRecord[] = [];
  let remainingDiscount = receiptDiscount;
  let remainingVat = receiptVatAmount;
  let totalPaidNowRaw = 0;
  let totalBalanceDueRaw = 0;
  const resolvedCustomerName =
    clipStr(input.customerName || 'Walk-in Customer', LIMITS.name) || 'Walk-in Customer';

  input.cart.forEach((line, idx) => {
    const isLast = idx === input.cart.length - 1;
    const lineId = makeSafeId('sale');
    const safeQty = round2(clampNum(line.quantity, 0, 100000000));
    const safeUnitPrice = round2(clampNum(line.unitPrice, 0, 100000000));
    const lineGross = round2(safeQty * safeUnitPrice);
    const share = receiptSubtotal > 0 ? lineGross / receiptSubtotal : 1 / Math.max(1, input.cart.length);
    const lineDiscount = isLast ? remainingDiscount : round2(Math.min(remainingDiscount, receiptDiscount * share));
    remainingDiscount = round2(Math.max(0, remainingDiscount - lineDiscount));
    const lineSubtotal = round2(clampNum(Math.max(0, lineGross - lineDiscount), 0, 1000000000));
    const lineTax = isLast ? remainingVat : round2(Math.min(remainingVat, receiptVatAmount * share));
    remainingVat = round2(Math.max(0, remainingVat - lineTax));
    const safeTax = round2(clampNum(lineTax, 0, 1000000000));
    const lineTotal = round2(clampNum(lineSubtotal + safeTax, 0, 1000000000));
    const effectiveUnitPrice = round2(
      clampNum(safeQty > 0 ? lineSubtotal / safeQty : safeUnitPrice, 0, 100000000)
    );
    const safeUnitCost = round2(
      clampNum(
        typeof line.unitCost === 'number' && Number.isFinite(line.unitCost)
          ? line.unitCost
          : Number(line.item.unitCost) || 0,
        0,
        100000000
      )
    );
    const lineCostOfSales = round2(clampNum(safeQty * safeUnitCost, 0, 1000000000));

    const hasExplicitBalance =
      typeof line.balanceDue === 'number' && Number.isFinite(line.balanceDue);
    const lineBalanceDue = hasExplicitBalance
      ? round2(clampNum(line.balanceDue!, 0, lineTotal))
      : isCredit
        ? lineTotal
        : 0;
    const lineAmountPaid = round2(Math.max(0, lineTotal - lineBalanceDue));
    totalPaidNowRaw += lineAmountPaid;
    totalBalanceDueRaw += lineBalanceDue;

    const lineStatus = lineBalanceDue > 0.01 ? ('Pending' as const) : ('Paid' as const);
    const initialLeft = baseStockLeftMap.get(line.item.id) ?? (Number(line.item.quantity) || 0);
    const stockLeft = round2(clampNum(initialLeft - line.quantity, 0, 100000000));

    lineItems.push({
      itemId: clipStr(line.item.id || '', 128),
      sku: clipStr(line.item.sku || '', LIMITS.code),
      name: clipStr(line.item.name || '', LIMITS.name),
      unit: clipStr(line.item.unit || 'Unit', 40),
      quantity: safeQty,
      unitPrice: round2(clampNum(line.unitPrice, 0, 1000000000)),
      unitCost: safeUnitCost,
      stockLeft,
      amountPaid: lineAmountPaid,
      balanceDue: lineBalanceDue,
    });

    saleRecords.push({
      id: lineId,
      ownerId,
      invoiceNo: receiptNo,
      date,
      customerName: resolvedCustomerName,
      itemDescription: clipStr(line.item.name || '', LIMITS.description) || 'POS Counter Sale',
      category: clipStr(line.item.category || 'Dry Grains', LIMITS.category) || 'Dry Grains',
      quantity: safeQty,
      unitPrice: effectiveUnitPrice,
      unitCost: safeUnitCost,
      costOfSales: lineCostOfSales,
      taxRate: saleTaxRate,
      subtotal: lineSubtotal,
      taxAmount: safeTax,
      total: lineTotal,
      amountPaid: lineAmountPaid,
      balanceDue: lineBalanceDue,
      paymentMethod: salePaymentMethod,
      status: lineStatus,
      notes: clipStr(
        `POS Receipt ${receiptNo} · ${input.paymentMethod} (${paymentRef})${line.item.sku ? ` · ${line.item.sku}` : ''}${
          lineBalanceDue > 0.01 ? ` · Paid ${formatSimple(lineAmountPaid)} / Owed ${formatSimple(lineBalanceDue)}` : ''
        }`,
        LIMITS.notes
      ),
    });
  });

  const totalPaidNow = round2(Math.max(0, totalPaidNowRaw));
  const totalBalanceDue = round2(Math.max(0, totalBalanceDueRaw));
  const hasAnyCreditBalance = totalBalanceDue > 0.01;
  const shouldPostAccountEntry = totalPaidNow > 0.01;

  const primarySaleId = saleRecords[0]?.id || makeSafeId('sale');
  const allSaleIds = saleRecords.map((s) => s.id);

  const receiptPayload = {
    receiptNo,
    date,
    time,
    customerName: resolvedCustomerName,
    buyerTin: clipStr(input.buyerTin || '', 40),
    cashierName: clipStr(input.cashierName || 'Owner', 100) || 'Owner',
    cashierRole: clipStr(input.cashierRole || 'Owner', 40),
    itemsSummary: itemsSummary || 'POS Counter Sale',
    itemsCount: round2(clampNum(itemsCount, 0, 1000000)),
    lineItems,
    subtotal: receiptSubtotal,
    discount: receiptDiscount,
    vatMode: input.vatMode,
    vatAmount: receiptVatAmount,
    total: receiptTotal,
    amountTendered: round2(clampNum(hasAnyCreditBalance ? Math.min(input.amountTendered, Math.max(input.amountTendered, totalPaidNow)) : input.amountTendered, 0, 1000000000)),
    changeDue: round2(clampNum(hasAnyCreditBalance ? Math.max(0, input.amountTendered - totalPaidNow) : input.changeDue, 0, 1000000000)),
    balanceDue: totalBalanceDue,
    paymentMethod: input.paymentMethod,
    paymentRef,
    momoPhone: clipStr(input.momoPhone || '', 30),
    momoStatus,
    efrisStatus,
    efrisFdn: fdn,
    efrisVerificationCode: verificationCode,
    efrisQrData: qrData,
    saleId: primarySaleId,
    saleIds: allSaleIds,
    inventoryDeducted: false,
    status: hasAnyCreditBalance ? ('Pending' as const) : ('Completed' as const),
    stockRestored: false,
    notes: clipStr(
      input.notes ||
        `${input.paymentMethod} checkout · Ref ${paymentRef}${fdn ? ` · FDN ${fdn}` : ''}${
          hasAnyCreditBalance ? ` · Balance Owed ${formatSimple(totalBalanceDue)}` : ''
        }`,
      LIMITS.notes
    ),
  };

  void netBeforeVat;

  const targetAccount = isCredit ? 'Cash Drawer' : paymentMethodToAccount(input.paymentMethod);
  const accountPayload = {
    refNo: receiptNo,
    date,
    account: targetAccount,
    counterAccount: '',
    entryType: 'Sale In' as PosAccountEntryType,
    amount: totalPaidNow,
    direction: 'In' as const,
    description:
      clipStr(
        `POS Sale ${receiptNo} — ${receiptPayload.customerName}${hasAnyCreditBalance ? ' (Deposit Paid)' : ''}`,
        LIMITS.description
      ) || `POS Sale ${receiptNo}`,
    operatorName: receiptPayload.cashierName,
    status: 'Posted' as const,
    notes: clipStr(
      `${input.paymentMethod} ref ${paymentRef}${fdn ? ` · EFRIS FDN ${fdn}` : ''}${
        hasAnyCreditBalance ? ` · Remaining credit ${formatSimple(totalBalanceDue)}` : ''
      }`,
      LIMITS.notes
    ),
  };

  const creditId = makeSafeId('crd');
  const defaultDue = new Date();
  defaultDue.setDate(defaultDue.getDate() + 14);
  const dueDate = clipStr(input.creditDueDate || localISODate(defaultDue), 20);
  const owedItemsSummary = clipStr(
    lineItems
      .filter((li) => (li.balanceDue ?? 0) > 0.01)
      .map((li) => `${li.name} (${li.quantity} ${li.unit} · owed ${formatSimple(li.balanceDue ?? 0)})`)
      .join(', ') || receiptPayload.itemsSummary,
    500
  );
  const nextCreditRef = nextUniqueCode(existingCreditRefs, 'CR-', 1001, 4);
  const creditPayload = {
    creditRef: clipStr(nextCreditRef, 40) || 'CR-1001',
    date,
    dueDate,
    customerName: receiptPayload.customerName,
    customerPhone: clipStr(input.customerPhone || input.momoPhone || '', 40),
    receiptId,
    receiptNo,
    saleId: primarySaleId,
    saleIds: allSaleIds,
    itemsSummary: owedItemsSummary,
    originalAmount: receiptPayload.total,
    paidAmount: totalPaidNow,
    balance: totalBalanceDue,
    status: (totalPaidNow > 0.01 ? 'Partial' : 'Open') as CustomerCreditStatus,
    lastPaymentDate: totalPaidNow > 0.01 ? date : '',
    notes: clipStr(
      totalPaidNow > 0.01
        ? `Partial payment via POS ${receiptNo} · Paid ${formatSimple(totalPaidNow)}, Owed ${formatSimple(totalBalanceDue)}`
        : `Credit sale via POS ${receiptNo}`,
      LIMITS.notes
    ),
  };

  const {
    lineItems: _omitLineItems,
    saleIds: _omitSaleIds,
    inventoryDeducted: _omitInvDeducted,
    stockRestored: _omitStockRestored,
    balanceDue: _omitReceiptBalance,
    ...legacyReceiptPayload
  } = receiptPayload;
  void _omitLineItems;
  void _omitSaleIds;
  void _omitInvDeducted;
  void _omitStockRestored;
  void _omitReceiptBalance;

  const {
    saleId: _omitCreditSaleId,
    saleIds: _omitCreditSaleIds,
    ...legacyCreditPayload
  } = creditPayload;
  void _omitCreditSaleId;
  void _omitCreditSaleIds;

  let profileAlreadyExists = hasExistingProfile;
  let failedStep = '';
  let failedPath = path;
  let seqError: unknown = null;
  try {
    profileAlreadyExists = await resolveProfileExists(ownerId, hasExistingProfile);

    let createdProfile: BusinessProfile | null = null;
    const commitCheckoutBatch = async (includeExtendedFields: boolean) => {
      const batch = writeBatch(db);
      createdProfile = attachWorkspaceIfMissing(batch, ownerId, profileAlreadyExists);

      batch.set(doc(db, 'workspaces', ownerId, 'pos_receipts', receiptId), {
        ownerId,
        ...(includeExtendedFields ? receiptPayload : legacyReceiptPayload),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      for (const sRec of saleRecords) {
        const {
          id: sId,
          unitCost: sUnitCost,
          costOfSales: sCostOfSales,
          amountPaid: sAmountPaid,
          balanceDue: sBalanceDue,
          ...coreSalePayload
        } = sRec;
        batch.set(doc(db, 'workspaces', ownerId, 'sales', sId), {
          ...coreSalePayload,
          ...(includeExtendedFields && sUnitCost !== undefined ? { unitCost: sUnitCost } : {}),
          ...(includeExtendedFields && sCostOfSales !== undefined ? { costOfSales: sCostOfSales } : {}),
          ...(includeExtendedFields && sAmountPaid !== undefined ? { amountPaid: sAmountPaid } : {}),
          ...(includeExtendedFields && sBalanceDue !== undefined ? { balanceDue: sBalanceDue } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (hasAnyCreditBalance) {
        batch.set(doc(db, 'workspaces', ownerId, 'customer_credits', creditId), {
          ownerId,
          ...(includeExtendedFields ? creditPayload : legacyCreditPayload),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (shouldPostAccountEntry) {
        batch.set(doc(db, 'workspaces', ownerId, 'pos_accounts', entryId), {
          ownerId,
          ...accountPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Inventory quantity stays equal to Qty Stocked (aligned with Stock Purchases);
      // the SaleRecord rows written above automatically drive Qty Sold and Left in Stock.
      await commitWrite(batch.commit(), 'POS checkout', { waitForServer: true });
    };

    const commitCheckoutSequential = async () => {
      const createdRefs: ReturnType<typeof doc>[] = [];
      const writeOne = async (
        stepName: string,
        docPath: string,
        ref: ReturnType<typeof doc>,
        data: Record<string, unknown>
      ) => {
        try {
          await commitWrite(setDoc(ref, data), `POS ${stepName}`, { waitForServer: true });
          createdRefs.push(ref);
        } catch (err) {
          failedStep = stepName;
          failedPath = docPath;
          seqError = err;
          // Roll back any docs already created in this attempt so no partial checkout remains.
          for (let i = createdRefs.length - 1; i >= 0; i -= 1) {
            try {
              await deleteDoc(createdRefs[i]);
            } catch {
              // Best-effort rollback; preserve original error.
            }
          }
          throw err;
        }
      };

      if (!profileAlreadyExists) {
        const fallback = sanitizeProfile(
          ownerId,
          buildDefaultProfile(ownerId, auth.currentUser?.displayName, auth.currentUser?.email)
        );
        await writeOne('workspace', `workspaces/${ownerId}`, doc(db, 'workspaces', ownerId), {
          ...fallback,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        createdProfile = fallback;
      }

      await writeOne(
        'pos_receipts',
        `workspaces/${ownerId}/pos_receipts/${receiptId}`,
        doc(db, 'workspaces', ownerId, 'pos_receipts', receiptId),
        {
          ownerId,
          ...receiptPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }
      );

      for (const sRec of saleRecords) {
        const { id: sId, unitCost: sUnitCost, costOfSales: sCostOfSales, amountPaid: sAmountPaid, balanceDue: sBalanceDue, ...coreSalePayload } = sRec;
        await writeOne(
          'sales',
          `workspaces/${ownerId}/sales/${sId}`,
          doc(db, 'workspaces', ownerId, 'sales', sId),
          {
            ...coreSalePayload,
            ...(sUnitCost !== undefined ? { unitCost: sUnitCost } : {}),
            ...(sCostOfSales !== undefined ? { costOfSales: sCostOfSales } : {}),
            ...(sAmountPaid !== undefined ? { amountPaid: sAmountPaid } : {}),
            ...(sBalanceDue !== undefined ? { balanceDue: sBalanceDue } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }
        );
      }

      if (hasAnyCreditBalance) {
        await writeOne(
          'customer_credits',
          `workspaces/${ownerId}/customer_credits/${creditId}`,
          doc(db, 'workspaces', ownerId, 'customer_credits', creditId),
          {
            ownerId,
            ...creditPayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }
        );
      }

      if (shouldPostAccountEntry) {
        await writeOne(
          'pos_accounts',
          `workspaces/${ownerId}/pos_accounts/${entryId}`,
          doc(db, 'workspaces', ownerId, 'pos_accounts', entryId),
          {
            ownerId,
            ...accountPayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }
        );
      }
    };

    try {
      await commitCheckoutBatch(true);
    } catch (firstErr) {
      if (!isPermissionDeniedError(firstErr)) throw firstErr;
      if (auth.currentUser) {
        await auth.currentUser.getIdToken(true);
      }
      // Re-verify directly against the server in case local cache falsely assumed
      // /workspaces/{ownerId} existed (which would violate hasWorkspaceAfter).
      profileAlreadyExists = await resolveProfileExists(ownerId, false, true);
      try {
        await commitCheckoutBatch(true);
      } catch (secondErr) {
        if (!isPermissionDeniedError(secondErr)) throw secondErr;
        try {
          // Fallback to the core receipt & sale schema in case the active Firestore
          // ruleset has not yet propagated the extended optional fields.
          await commitCheckoutBatch(false);
          console.warn('POS checkout succeeded using core schema fallback (extended optional fields omitted).');
        } catch (legacyErr) {
          if (!isPermissionDeniedError(legacyErr)) throw legacyErr;
          // Final fallback: write each document individually with rollback on failure so
          // either a multi-doc writeBatch quirk resolves cleanly or the exact denied doc is surfaced.
          await commitCheckoutSequential();
          console.warn('POS checkout succeeded using sequential write fallback.');
        }
      }
    }

    return {
      receipt: { id: receiptId, ownerId, ...receiptPayload },
      sale: saleRecords[0],
      sales: saleRecords,
      accountEntry: shouldPostAccountEntry ? { id: entryId, ownerId, ...accountPayload } : null,
      creditRecord: hasAnyCreditBalance ? { id: creditId, ownerId, ...creditPayload } : null,
      updatedInventory: currentInventory,
      createdProfile,
    };
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error);
    let enrichedError: unknown = error;
    if (isPermissionDeniedError(error)) {
      const issues: string[] = [];
      const uid = auth.currentUser?.uid || '';
      const idRe = /^[a-zA-Z0-9_-]{1,128}$/;
      if (uid !== ownerId) issues.push('uid_mismatch');
      if (!idRe.test(ownerId)) issues.push('ownerId_invalid');
      if (!idRe.test(receiptId)) issues.push('receiptId_invalid');
      if (shouldPostAccountEntry && !idRe.test(entryId)) issues.push('entryId_invalid');
      if (hasAnyCreditBalance && !idRe.test(creditId)) issues.push('creditId_invalid');
      saleRecords.forEach((s, i) => {
        if (!idRe.test(s.id)) issues.push(`sale[${i}].id_invalid`);
      });

      let wsStatus = 'unknown';
      try {
        const wsCheck = await getDoc(doc(db, 'workspaces', ownerId));
        wsStatus = wsCheck.exists() ? 'exists' : 'missing';
      } catch (wsErr) {
        wsStatus = `err:${(wsErr as { code?: string })?.code || 'read'}`;
      }

      let provider = 'unknown';
      try {
        const tokenRes = await auth.currentUser?.getIdTokenResult();
        if (tokenRes?.claims?.email_verified !== true) {
          issues.push(`token_email_verified=${String(tokenRes?.claims?.email_verified)}`);
        }
        provider = String(tokenRes?.signInProvider || 'unknown');
      } catch {
        issues.push('token_check_failed');
      }

      const utf8Len = (s: string) => {
        try {
          return new TextEncoder().encode(s).length;
        } catch {
          return s.length;
        }
      };
      const checkStr = (label: string, val: unknown, min: number, max: number) => {
        if (typeof val !== 'string' || val.length < min || val.length > max) {
          issues.push(`${label}(str:${typeof val}:${typeof val === 'string' ? val.length : 'na'})`);
        } else if (utf8Len(val) > max) {
          issues.push(`${label}(utf8:${utf8Len(val)}>${max})`);
        }
      };
      const checkNum = (label: string, val: unknown, min: number, max: number) => {
        if (typeof val !== 'number' || !Number.isFinite(val) || val < min || val > max) {
          issues.push(`${label}(num:${String(val)})`);
        }
      };

      // Full PosReceipt checks
      checkStr('receipt.receiptNo', receiptPayload.receiptNo, 1, 40);
      checkStr('receipt.date', receiptPayload.date, 4, 20);
      checkStr('receipt.time', receiptPayload.time, 0, 20);
      checkStr('receipt.customerName', receiptPayload.customerName, 1, 120);
      checkStr('receipt.buyerTin', receiptPayload.buyerTin, 0, 40);
      checkStr('receipt.cashierName', receiptPayload.cashierName, 1, 100);
      checkStr('receipt.cashierRole', receiptPayload.cashierRole, 0, 40);
      checkStr('receipt.itemsSummary', receiptPayload.itemsSummary, 1, 500);
      checkNum('receipt.itemsCount', receiptPayload.itemsCount, 0, 1000000);
      if (!Array.isArray(receiptPayload.lineItems) || receiptPayload.lineItems.length > 200) {
        issues.push(`receipt.lineItems(${Array.isArray(receiptPayload.lineItems) ? receiptPayload.lineItems.length : 'na'})`);
      }
      checkNum('receipt.subtotal', receiptPayload.subtotal, 0, 1000000000);
      checkNum('receipt.discount', receiptPayload.discount, 0, 1000000000);
      checkStr('receipt.vatMode', receiptPayload.vatMode, 1, 40);
      checkNum('receipt.vatAmount', receiptPayload.vatAmount, 0, 1000000000);
      checkNum('receipt.total', receiptPayload.total, 0, 1000000000);
      checkNum('receipt.amountTendered', receiptPayload.amountTendered, 0, 1000000000);
      checkNum('receipt.changeDue', receiptPayload.changeDue, 0, 1000000000);
      checkNum('receipt.balanceDue', receiptPayload.balanceDue, 0, 1000000000);
      checkStr('receipt.paymentRef', receiptPayload.paymentRef, 0, 80);
      checkStr('receipt.momoPhone', receiptPayload.momoPhone, 0, 30);
      checkStr('receipt.efrisFdn', receiptPayload.efrisFdn, 0, 40);
      checkStr('receipt.efrisVerificationCode', receiptPayload.efrisVerificationCode, 0, 40);
      checkStr('receipt.efrisQrData', receiptPayload.efrisQrData, 0, 220);
      checkStr('receipt.saleId', receiptPayload.saleId, 0, 128);
      if (!Array.isArray(receiptPayload.saleIds) || receiptPayload.saleIds.length > 200) {
        issues.push(`receipt.saleIds(${Array.isArray(receiptPayload.saleIds) ? receiptPayload.saleIds.length : 'na'})`);
      }
      checkStr('receipt.notes', receiptPayload.notes, 0, 300);
      if (!['Cash', 'MTN MoMo', 'Airtel Money', 'Bank Transfer', 'Split', 'Credit'].includes(receiptPayload.paymentMethod)) {
        issues.push(`receipt.paymentMethod(${receiptPayload.paymentMethod})`);
      }
      if (!['Confirmed', 'Pending', 'Not Applicable', 'Failed'].includes(receiptPayload.momoStatus)) {
        issues.push(`receipt.momoStatus(${receiptPayload.momoStatus})`);
      }
      if (!['Fiscalized', 'Pending', 'Failed', 'Voided'].includes(receiptPayload.efrisStatus)) {
        issues.push(`receipt.efrisStatus(${receiptPayload.efrisStatus})`);
      }
      if (!['Completed', 'Pending', 'Refunded', 'Voided'].includes(receiptPayload.status)) {
        issues.push(`receipt.status(${receiptPayload.status})`);
      }

      // Full Sale checks
      saleRecords.forEach((s, i) => {
        checkStr(`sale[${i}].invoiceNo`, s.invoiceNo, 1, 40);
        checkStr(`sale[${i}].date`, s.date, 4, 20);
        checkStr(`sale[${i}].customerName`, s.customerName, 1, 120);
        checkStr(`sale[${i}].itemDescription`, s.itemDescription, 1, 200);
        checkStr(`sale[${i}].category`, s.category, 1, 60);
        checkNum(`sale[${i}].quantity`, s.quantity, 0, 100000000);
        checkNum(`sale[${i}].unitPrice`, s.unitPrice, 0, 100000000);
        if (s.unitCost !== undefined) checkNum(`sale[${i}].unitCost`, s.unitCost, 0, 100000000);
        if (s.costOfSales !== undefined) checkNum(`sale[${i}].costOfSales`, s.costOfSales, 0, 1000000000);
        checkNum(`sale[${i}].taxRate`, s.taxRate, 0, 100);
        checkNum(`sale[${i}].subtotal`, s.subtotal, 0, 1000000000);
        checkNum(`sale[${i}].taxAmount`, s.taxAmount, 0, 1000000000);
        checkNum(`sale[${i}].total`, s.total, 0, 1000000000);
        if (s.amountPaid !== undefined) checkNum(`sale[${i}].amountPaid`, s.amountPaid, 0, 1000000000);
        if (s.balanceDue !== undefined) checkNum(`sale[${i}].balanceDue`, s.balanceDue, 0, 1000000000);
        checkStr(`sale[${i}].paymentMethod`, s.paymentMethod, 1, 40);
        checkStr(`sale[${i}].status`, s.status, 1, 40);
        checkStr(`sale[${i}].notes`, s.notes, 0, 300);
      });

      // Full Account / Credit checks (matching actual batch writes)
      if (shouldPostAccountEntry) {
        checkStr('acct.refNo', accountPayload.refNo, 1, 40);
        checkStr('acct.date', accountPayload.date, 4, 20);
        checkStr('acct.account', accountPayload.account, 1, 60);
        checkStr('acct.counterAccount', accountPayload.counterAccount, 0, 60);
        checkStr('acct.entryType', accountPayload.entryType, 1, 60);
        checkNum('acct.amount', accountPayload.amount, 0, 1000000000);
        checkStr('acct.description', accountPayload.description, 1, 200);
        checkStr('acct.operatorName', accountPayload.operatorName, 0, 100);
        checkStr('acct.notes', accountPayload.notes, 0, 300);
        if (!['In', 'Out'].includes(accountPayload.direction)) {
          issues.push(`acct.direction(${accountPayload.direction})`);
        }
        if (!['Posted', 'Pending', 'Reconciled'].includes(accountPayload.status)) {
          issues.push(`acct.status(${accountPayload.status})`);
        }
      }
      if (hasAnyCreditBalance) {
        checkStr('credit.creditRef', creditPayload.creditRef, 1, 40);
        checkStr('credit.date', creditPayload.date, 4, 20);
        checkStr('credit.dueDate', creditPayload.dueDate, 0, 20);
        checkStr('credit.customerName', creditPayload.customerName, 1, 120);
        checkStr('credit.customerPhone', creditPayload.customerPhone, 0, 40);
        checkStr('credit.receiptId', creditPayload.receiptId, 0, 128);
        checkStr('credit.receiptNo', creditPayload.receiptNo, 0, 40);
        checkStr('credit.saleId', creditPayload.saleId, 0, 128);
        if (!Array.isArray(creditPayload.saleIds) || creditPayload.saleIds.length > 200) {
          issues.push(`credit.saleIds(${Array.isArray(creditPayload.saleIds) ? creditPayload.saleIds.length : 'na'})`);
        }
        checkStr('credit.itemsSummary', creditPayload.itemsSummary, 0, 500);
        checkNum('credit.originalAmount', creditPayload.originalAmount, 0, 1000000000);
        checkNum('credit.paidAmount', creditPayload.paidAmount, 0, 1000000000);
        checkNum('credit.balance', creditPayload.balance, 0, 1000000000);
        checkStr('credit.lastPaymentDate', creditPayload.lastPaymentDate, 0, 20);
        checkStr('credit.notes', creditPayload.notes, 0, 300);
        if (!['Open', 'Partial', 'Paid', 'Overdue'].includes(creditPayload.status)) {
          issues.push(`credit.status(${creditPayload.status})`);
        }
      }

      if (typeof receiptPayload.inventoryDeducted !== 'boolean') {
        issues.push(`receipt.inventoryDeducted(${typeof receiptPayload.inventoryDeducted})`);
      }
      if (typeof receiptPayload.stockRestored !== 'boolean') {
        issues.push(`receipt.stockRestored(${typeof receiptPayload.stockRestored})`);
      }
      const seqCode = (seqError as { code?: string } | null)?.code || '';
      enrichedError = new Error(
        `${rawMsg} [diag: step=${failedStep || 'batch'}, seqCode=${seqCode || 'na'}, pay=${receiptPayload.paymentMethod}, vat=${receiptPayload.vatMode}, lines=${saleRecords.length}, efris=${receiptPayload.efrisStatus}, acct=${String(shouldPostAccountEntry)}, crd=${String(hasAnyCreditBalance)}, hasProf=${String(hasExistingProfile)}, ws=${wsStatus}, prov=${provider}, legacyTried=true, issues=${issues.length ? issues.join(',') : 'none'}]`
      );
    }
    handleFirestoreError(enrichedError, OperationType.CREATE, failedPath);
  }
}

export async function fiscalizePosReceipt(
  ownerId: string,
  receipt: PosReceipt,
  sellerTin: string
): Promise<PosReceipt> {
  const path = `workspaces/${ownerId}/pos_receipts/${receipt.id}`;
  const fdn = receipt.efrisFdn || generateEfrisFdn();
  const vc = receipt.efrisVerificationCode || generateVerificationCode();
  const qr = clipStr(buildEfrisQrString(fdn, vc, sellerTin, receipt.total), 220);

  const commitFiscalize = async () => {
    await commitWrite(
      updateDoc(doc(db, 'workspaces', ownerId, 'pos_receipts', receipt.id), {
        efrisStatus: 'Fiscalized',
        efrisFdn: fdn,
        efrisVerificationCode: vc,
        efrisQrData: qr,
        updatedAt: serverTimestamp(),
      }),
      'EFRIS receipt',
      { waitForServer: true }
    );
  };

  try {
    try {
      await commitFiscalize();
    } catch (firstErr) {
      const msg = firstErr instanceof Error ? firstErr.message.toLowerCase() : String(firstErr).toLowerCase();
      const code = (firstErr as { code?: string })?.code || '';
      if (code !== 'permission-denied' && !msg.includes('missing or insufficient permissions')) {
        throw firstErr;
      }
      if (auth.currentUser) {
        await auth.currentUser.getIdToken(true);
      }
      await commitFiscalize();
    }

    return {
      ...receipt,
      efrisStatus: 'Fiscalized',
      efrisFdn: fdn,
      efrisVerificationCode: vc,
      efrisQrData: qr,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateMomoPaymentStatus(
  ownerId: string,
  receipt: PosReceipt,
  momoStatus: PosMomoStatus,
  paymentRef: string
): Promise<PosReceipt> {
  const path = `workspaces/${ownerId}/pos_receipts/${receipt.id}`;
  const nextStatus = momoStatus === 'Confirmed' ? 'Completed' : receipt.status;
  const cleanRef = clipStr(paymentRef || receipt.paymentRef, 80);
  try {
    await commitWrite(
      updateDoc(doc(db, 'workspaces', ownerId, 'pos_receipts', receipt.id), {
        momoStatus,
        paymentRef: cleanRef,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      }),
      'MoMo payment status'
    );
    return { ...receipt, momoStatus, paymentRef: cleanRef, status: nextStatus };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function refundPosReceipt(
  ownerId: string,
  receipt: PosReceipt,
  operatorName: string,
  reason: string,
  currentInventory: InventoryItem[] = [],
  currentSales: SaleRecord[] = [],
  currentCustomerCredits: CustomerCreditRecord[] = []
): Promise<{
  updatedReceipt: PosReceipt;
  refundEntry: PosAccountEntry | null;
  updatedInventory: InventoryItem[];
  removedSaleIds: string[];
  removedCreditIds: string[];
  restoredUnits: number;
  restoredItems: number;
}> {
  const path = `workspaces/${ownerId}/pos_receipts/${receipt.id}`;
  const refundEntryId = makeSafeId('acct');
  const noteText =
    clipStr(reason || `Refunded by ${operatorName}`, LIMITS.notes) ||
    'Refunded / voided from POS Checkout';
  const restoredAt = /^\d{4}-\d{2}-\d{2}$/.test(receipt.stockRestoredAt || '')
    ? (receipt.stockRestoredAt as string)
    : todayISO();
  const shouldRestoreStock = !isReceiptAlreadyRestored(receipt);
  const linkedSaleIds = findLinkedSaleIds(receipt, currentSales);
  const isCreditSale = receipt.paymentMethod === 'Credit';
  const linkedCreditIds = isCreditSale
    ? findLinkedCreditIds(receipt, currentCustomerCredits, true)
    : [];

  const refundPayload = {
    refNo: clipStr(`RF-${receipt.receiptNo || receipt.id}`, 40) || 'RF-POS',
    date: todayISO(),
    account: paymentMethodToAccount(receipt.paymentMethod),
    counterAccount: '',
    entryType: 'Refund Out' as PosAccountEntryType,
    amount: round2(clampNum(receipt.total, 0, 1000000000)),
    direction: 'Out' as const,
    description:
      clipStr(
        `Refund for ${receipt.receiptNo || receipt.id} — ${receipt.customerName || 'Customer'}`,
        LIMITS.description
      ) || `Refund for ${receipt.receiptNo || receipt.id}`,
    operatorName: clipStr(operatorName || 'Owner', 100) || 'Owner',
    status: 'Posted' as const,
    notes: noteText,
  };

  try {
    const needsInventoryQtyRestore =
      shouldRestoreStock && didReceiptDeductInventory(receipt, currentSales);
    let refundResult = {
      updatedInventory: currentInventory,
      restoredUnits: 0,
      restoredItems: 0,
    };
    let stockRestoredFlag = Boolean(receipt.stockRestored || shouldRestoreStock);

    const commitRefundBatch = async (includeRestoredMeta: boolean) => {
      const batch = writeBatch(db);
      // Only restore Inventory.quantity directly for legacy receipts that deducted it on checkout.
      // Current POS receipts adjust Left in Stock automatically when linked sales rows are removed.
      refundResult = needsInventoryQtyRestore
        ? applyStockRefundInBatch(batch, ownerId, receipt, currentInventory)
        : { updatedInventory: currentInventory, restoredUnits: 0, restoredItems: 0 };

      const didRestoreStock = needsInventoryQtyRestore && refundResult.restoredItems > 0;
      stockRestoredFlag = Boolean(receipt.stockRestored || didRestoreStock || shouldRestoreStock);

      batch.update(doc(db, 'workspaces', ownerId, 'pos_receipts', receipt.id), {
        status: 'Refunded',
        efrisStatus: 'Voided',
        ...(includeRestoredMeta
          ? { stockRestored: stockRestoredFlag, stockRestoredAt: restoredAt }
          : {}),
        notes: noteText,
        updatedAt: serverTimestamp(),
      });

      if (!isCreditSale) {
        batch.set(doc(db, 'workspaces', ownerId, 'pos_accounts', refundEntryId), {
          ownerId,
          ...refundPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      for (const saleId of linkedSaleIds) {
        batch.delete(doc(db, 'workspaces', ownerId, 'sales', saleId));
      }

      for (const creditId of linkedCreditIds) {
        batch.delete(doc(db, 'workspaces', ownerId, 'customer_credits', creditId));
      }

      await commitWrite(batch.commit(), 'POS refund', { waitForServer: true });
    };

    try {
      await commitRefundBatch(true);
    } catch (firstErr) {
      if (!isPermissionDeniedError(firstErr)) throw firstErr;
      if (auth.currentUser) {
        await auth.currentUser.getIdToken(true);
      }
      await commitRefundBatch(false);
    }

    return {
      updatedReceipt: {
        ...receipt,
        status: 'Refunded',
        efrisStatus: 'Voided',
        stockRestored: stockRestoredFlag,
        stockRestoredAt: restoredAt,
        notes: noteText,
      },
      refundEntry: isCreditSale ? null : { id: refundEntryId, ownerId, ...refundPayload },
      updatedInventory: refundResult.updatedInventory,
      removedSaleIds: linkedSaleIds,
      removedCreditIds: linkedCreditIds,
      restoredUnits: refundResult.restoredUnits,
      restoredItems: refundResult.restoredItems,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createAccountEntry(
  ownerId: string,
  hasExistingProfile: boolean,
  input: {
    refNo: string;
    date: string;
    account: PosAccountType;
    counterAccount?: PosAccountType | '';
    entryType: PosAccountEntryType;
    amount: number;
    direction: 'In' | 'Out';
    description: string;
    operatorName: string;
    notes: string;
  },
  existingRefNos: string[] = []
): Promise<{ entries: PosAccountEntry[]; createdProfile: BusinessProfile | null }> {
  const id = makeSafeId('acct');
  const path = `workspaces/${ownerId}/pos_accounts/${id}`;
  const cleanAmount = round2(clampNum(input.amount, 0, 1000000000));
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    throw new Error('Amount must be greater than zero.');
  }
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test((input.date || '').trim())
    ? input.date.trim()
    : todayISO();
  const effectiveDirection: 'In' | 'Out' = input.entryType === 'Capital In' ? 'In' : input.direction;
  const refMeta =
    input.entryType === 'Capital In'
      ? { prefix: 'CAP-', start: 1001, pad: 4 }
      : input.entryType === 'Deposit / Float'
        ? { prefix: 'FLT-', start: 1001, pad: 4 }
        : { prefix: 'ACC-', start: 101, pad: 3 };
  const cleanRef = ensureUniqueManualCode(
    input.refNo,
    existingRefNos,
    refMeta.prefix,
    refMeta.start,
    refMeta.pad
  );

  try {
    const profileAlreadyExists = await resolveProfileExists(ownerId, hasExistingProfile);
    const batch = writeBatch(db);
    const createdProfile = attachWorkspaceIfMissing(batch, ownerId, profileAlreadyExists);
    const created: PosAccountEntry[] = [];

    if (input.entryType === 'Transfer' && input.counterAccount && input.counterAccount !== input.account) {
      const usedUpper = new Set(existingRefNos.map((r) => (r || '').trim().toUpperCase()).filter(Boolean));
      let baseRef = cleanRef.replace(/-(OUT|IN)$/i, '').slice(0, LIMITS.code - 4) || nextUniqueCode(existingRefNos, 'ACC-', 101, 3);
      let outRef = clipStr(`${baseRef}-OUT`, LIMITS.code);
      let inRef = clipStr(`${baseRef}-IN`, LIMITS.code);
      if (usedUpper.has(outRef.toUpperCase()) || usedUpper.has(inRef.toUpperCase())) {
        let seq = 101;
        do {
          baseRef = `ACC-${String(seq).padStart(3, '0')}`;
          outRef = clipStr(`${baseRef}-OUT`, LIMITS.code);
          inRef = clipStr(`${baseRef}-IN`, LIMITS.code);
          seq += 1;
        } while (usedUpper.has(outRef.toUpperCase()) || usedUpper.has(inRef.toUpperCase()));
      }
      const outPayload = {
        refNo: outRef,
        date: cleanDate,
        account: input.account,
        counterAccount: input.counterAccount,
        entryType: 'Transfer' as PosAccountEntryType,
        amount: cleanAmount,
        direction: 'Out' as const,
        description:
          clipStr(input.description, LIMITS.description) ||
          clipStr(`Transfer to ${input.counterAccount}`, LIMITS.description),
        operatorName: clipStr(input.operatorName, 100) || 'Owner',
        status: 'Posted' as const,
        notes: clipStr(input.notes || '', LIMITS.notes),
      };
      const inId = makeSafeId('acct');
      const inPayload = {
        refNo: inRef,
        date: cleanDate,
        account: input.counterAccount,
        counterAccount: input.account,
        entryType: 'Transfer' as PosAccountEntryType,
        amount: cleanAmount,
        direction: 'In' as const,
        description:
          clipStr(input.description, LIMITS.description) ||
          clipStr(`Transfer from ${input.account}`, LIMITS.description),
        operatorName: clipStr(input.operatorName, 100) || 'Owner',
        status: 'Posted' as const,
        notes: clipStr(input.notes || '', LIMITS.notes),
      };

      batch.set(doc(db, 'workspaces', ownerId, 'pos_accounts', id), {
        ownerId,
        ...outPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'workspaces', ownerId, 'pos_accounts', inId), {
        ownerId,
        ...inPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      created.push({ id, ownerId, ...outPayload }, { id: inId, ownerId, ...inPayload });
    } else {
      const payload = {
        refNo: cleanRef,
        date: cleanDate,
        account: input.account,
        counterAccount: '',
        entryType: input.entryType,
        amount: cleanAmount,
        direction: effectiveDirection,
        description: clipStr(input.description, LIMITS.description) || input.entryType,
        operatorName: clipStr(input.operatorName, 100) || 'Owner',
        status: 'Posted' as const,
        notes: clipStr(input.notes || '', LIMITS.notes),
      };
      batch.set(doc(db, 'workspaces', ownerId, 'pos_accounts', id), {
        ownerId,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created.push({ id, ownerId, ...payload });
    }

    await commitWrite(batch.commit(), 'account entry', { waitForServer: true });
    return { entries: created, createdProfile };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAccountEntryStatus(
  ownerId: string,
  entry: PosAccountEntry,
  status: 'Posted' | 'Pending' | 'Reconciled'
): Promise<PosAccountEntry> {
  const path = `workspaces/${ownerId}/pos_accounts/${entry.id}`;
  try {
    await commitWrite(
      updateDoc(doc(db, 'workspaces', ownerId, 'pos_accounts', entry.id), {
        status,
        updatedAt: serverTimestamp(),
      }),
      'account entry'
    );
    return { ...entry, status };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAccountEntry(ownerId: string, id: string): Promise<void> {
  const path = `workspaces/${ownerId}/pos_accounts/${id}`;
  try {
    await commitWrite(deleteDoc(doc(db, 'workspaces', ownerId, 'pos_accounts', id)), 'account entry');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const VALID_EMAIL_DOC_RE = /^[^/\s]+@[^/\s]+$/;

function sanitizeMemberEmail(raw?: string): string {
  const email = normalizeEmail(raw);
  if (!email || email.length < 3 || email.length > 120 || !VALID_EMAIL_DOC_RE.test(email)) {
    return '';
  }
  return email;
}

/**
 * Looks up whether a verified Firebase Auth user email is linked to an existing
 * shared workspace created in User Management. Returns null if not invited or suspended.
 */
export async function resolveWorkspaceMembership(email: string): Promise<WorkspaceMemberLink | null> {
  const cleanEmail = sanitizeMemberEmail(email);
  if (!cleanEmail) return null;
  try {
    const snap = await getDocOfflineSafe(doc(db, 'member_invites', cleanEmail));
    if (!snap || !snap.exists()) return null;
    const data = snap.data() as Partial<WorkspaceMemberLink>;
    if (
      !data.ownerId ||
      !data.posUserId ||
      !data.role ||
      data.status !== 'Active'
    ) {
      return null;
    }
    return {
      ownerId: data.ownerId,
      memberEmail: data.memberEmail || cleanEmail,
      posUserId: data.posUserId,
      role: data.role,
      status: data.status,
      workspaceName: data.workspaceName || '',
    };
  } catch (error) {
    console.warn('Could not check shared workspace membership:', error);
    return null;
  }
}

export async function upsertPosUser(
  ownerId: string,
  hasExistingProfile: boolean,
  input: {
    username: string;
    fullName: string;
    email?: string;
    previousEmail?: string;
    workspaceName?: string;
    role: PosUserRole;
    phone: string;
    branch: string;
    pin?: string;
    existingPinHash?: string;
    canSell: boolean;
    canDiscount: boolean;
    canFiscalize: boolean;
    canRefund: boolean;
    canManageStock: boolean;
    canViewAccounts: boolean;
    canManageUsers: boolean;
    status: 'Active' | 'Suspended';
    notes: string;
  },
  editId?: string
): Promise<{ user: PosUser; createdProfile: BusinessProfile | null }> {
  const id = editId || makeSafeId('usr');
  const path = `workspaces/${ownerId}/pos_users/${id}`;
  const pinHash =
    input.pin && input.pin.trim().length >= 4
      ? await hashPosPin(ownerId, input.pin.trim())
      : input.existingPinHash || (await hashPosPin(ownerId, '1234'));

  const cleanEmail = sanitizeMemberEmail(input.email);
  const prevEmail = sanitizeMemberEmail(input.previousEmail);
  const workspaceName = clipStr(input.workspaceName || '', 120);

  const payload = {
    username: clipStr(normalizeUsername(input.username), 40) || 'cashier',
    fullName: clipStr(input.fullName, 100) || 'POS Operator',
    email: cleanEmail,
    role: input.role,
    phone: clipStr(input.phone || '', 40),
    branch: clipStr(input.branch || 'Kisenyi Main Counter', 80),
    pinHash,
    canSell: Boolean(input.canSell),
    canDiscount: Boolean(input.canDiscount),
    canFiscalize: Boolean(input.canFiscalize),
    canRefund: Boolean(input.canRefund),
    canManageStock: Boolean(input.canManageStock),
    canViewAccounts: Boolean(input.canViewAccounts),
    canManageUsers: Boolean(input.canManageUsers),
    status: input.status,
    notes: clipStr(input.notes || '', 240),
  };

  const attachMemberSync = async (batch: ReturnType<typeof writeBatch>) => {
    if (prevEmail && prevEmail !== cleanEmail) {
      batch.delete(doc(db, 'workspaces', ownerId, 'members', prevEmail));
      batch.delete(doc(db, 'member_invites', prevEmail));
    }
    if (cleanEmail) {
      const memberPayload = {
        ownerId,
        memberEmail: cleanEmail,
        posUserId: id,
        role: payload.role,
        status: payload.status,
        workspaceName,
      };
      const memberRef = doc(db, 'workspaces', ownerId, 'members', cleanEmail);
      const inviteRef = doc(db, 'member_invites', cleanEmail);
      let memberExists = false;
      let inviteExists = false;
      try {
        const [mSnap, iSnap] = await Promise.all([
          getDocOfflineSafe(memberRef),
          getDocOfflineSafe(inviteRef),
        ]);
        memberExists = Boolean(mSnap && mSnap.exists() && mSnap.data()?.ownerId === ownerId);
        inviteExists = Boolean(iSnap && iSnap.exists() && iSnap.data()?.ownerId === ownerId);
      } catch {
        // Fallback to create path if read is unavailable
      }
      if (memberExists) {
        batch.update(memberRef, { ...memberPayload, updatedAt: serverTimestamp() });
      } else {
        batch.set(memberRef, { ...memberPayload, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      }
      if (inviteExists) {
        batch.update(inviteRef, { ...memberPayload, updatedAt: serverTimestamp() });
      } else {
        batch.set(inviteRef, { ...memberPayload, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      }
    }
  };

  try {
    if (editId) {
      const batch = writeBatch(db);
      batch.update(doc(db, 'workspaces', ownerId, 'pos_users', id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      await attachMemberSync(batch);
      await commitWrite(batch.commit(), 'POS user', { waitForServer: true });
      return { user: { id, ownerId, ...payload }, createdProfile: null };
    }
    const profileAlreadyExists = await resolveProfileExists(ownerId, hasExistingProfile);
    const batch = writeBatch(db);
    const createdProfile = attachWorkspaceIfMissing(batch, ownerId, profileAlreadyExists);
    batch.set(doc(db, 'workspaces', ownerId, 'pos_users', id), {
      ownerId,
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await attachMemberSync(batch);
    await commitWrite(batch.commit(), 'POS user', { waitForServer: true });
    return { user: { id, ownerId, ...payload }, createdProfile };
  } catch (error) {
    handleFirestoreError(error, editId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function togglePosUserStatus(
  ownerId: string,
  user: PosUser,
  nextStatus: 'Active' | 'Suspended',
  workspaceName?: string
): Promise<PosUser> {
  const path = `workspaces/${ownerId}/pos_users/${user.id}`;
  const cleanEmail = sanitizeMemberEmail(user.email);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', ownerId, 'pos_users', user.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    if (cleanEmail) {
      const memberPayload = {
        ownerId,
        memberEmail: cleanEmail,
        posUserId: user.id,
        role: user.role,
        status: nextStatus,
        workspaceName: clipStr(workspaceName || '', 120),
      };
      const memberRef = doc(db, 'workspaces', ownerId, 'members', cleanEmail);
      const inviteRef = doc(db, 'member_invites', cleanEmail);
      try {
        const [mSnap, iSnap] = await Promise.all([
          getDocOfflineSafe(memberRef),
          getDocOfflineSafe(inviteRef),
        ]);
        if (mSnap && mSnap.exists() && mSnap.data()?.ownerId === ownerId) {
          batch.update(memberRef, { ...memberPayload, updatedAt: serverTimestamp() });
        } else {
          batch.set(memberRef, { ...memberPayload, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        }
        if (iSnap && iSnap.exists() && iSnap.data()?.ownerId === ownerId) {
          batch.update(inviteRef, { ...memberPayload, updatedAt: serverTimestamp() });
        } else {
          batch.set(inviteRef, { ...memberPayload, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        }
      } catch {
        // Leave existing invite doc untouched if lookup fails offline
      }
    }
    await commitWrite(batch.commit(), 'POS user', { waitForServer: true });
    return { ...user, status: nextStatus };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePosUser(
  ownerId: string,
  id: string,
  email?: string
): Promise<void> {
  const path = `workspaces/${ownerId}/pos_users/${id}`;
  const cleanEmail = sanitizeMemberEmail(email);
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'workspaces', ownerId, 'pos_users', id));
    if (cleanEmail) {
      batch.delete(doc(db, 'workspaces', ownerId, 'members', cleanEmail));
      batch.delete(doc(db, 'member_invites', cleanEmail));
    }
    await commitWrite(batch.commit(), 'POS user', { waitForServer: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/** Explicit user-action helper to seed sample Ugandan POS users, wallets & opening floats (never runs on mount). */
export async function seedUgandanPosSetup(
  ownerId: string,
  hasExistingProfile: boolean,
  ownerName: string,
  _sellerTin: string
): Promise<{
  users: PosUser[];
  entries: PosAccountEntry[];
  receipts: PosReceipt[];
  createdProfile: BusinessProfile | null;
}> {
  const path = `workspaces/${ownerId}/pos_users`;
  try {
    const profileAlreadyExists = await resolveProfileExists(ownerId, hasExistingProfile);
    const batch = writeBatch(db);
    const createdProfile = attachWorkspaceIfMissing(batch, ownerId, profileAlreadyExists);
    const date = todayISO();

    const defaultPinHash = await hashPosPin(ownerId, '1234');
    const cashierPinHash = await hashPosPin(ownerId, '2025');
    const acctPinHash = await hashPosPin(ownerId, '4321');

    const safeOwnerName = clipStr(ownerName, 100) || 'Samuel Mukasa';
    const usersData: Omit<PosUser, 'createdAt' | 'updatedAt'>[] = [
      {
        id: 'usr-sample-owner',
        ownerId,
        username: 'owner',
        fullName: safeOwnerName,
        role: 'Owner',
        phone: '+256 772 418 290',
        branch: 'Kisenyi Main Counter',
        pinHash: defaultPinHash,
        ...getDefaultPermissions('Owner'),
        status: 'Active',
        notes: 'Default sample PIN: 1234 (change in User Management)',
      },
      {
        id: 'usr-sample-cashier',
        ownerId,
        username: 'esther',
        fullName: 'Esther Nabirye',
        role: 'Cashier',
        phone: '+256 756 204 331',
        branch: 'Counter #1',
        pinHash: cashierPinHash,
        ...getDefaultPermissions('Cashier'),
        status: 'Active',
        notes: 'Retail weighing & MoMo receipts (PIN: 2025)',
      },
      {
        id: 'usr-sample-accountant',
        ownerId,
        username: 'david',
        fullName: 'David Okello',
        role: 'Accountant',
        phone: '+256 783 551 742',
        branch: 'Back Office',
        pinHash: acctPinHash,
        ...getDefaultPermissions('Accountant'),
        status: 'Active',
        notes: 'EFRIS VAT & wallet reconciliation (PIN: 4321)',
      },
    ];

    const entriesData: Omit<PosAccountEntry, 'createdAt' | 'updatedAt'>[] = [
      {
        id: 'acct-sample-cash',
        ownerId,
        refNo: 'FLT-1001',
        date,
        account: 'Cash Drawer',
        counterAccount: '',
        entryType: 'Deposit / Float',
        amount: 500000,
        direction: 'In',
        description: 'Opening morning till float',
        operatorName: safeOwnerName,
        status: 'Reconciled',
        notes: 'Notes & coins counted at 6:30 AM',
      },
      {
        id: 'acct-sample-mtn',
        ownerId,
        refNo: 'OPN-MOMO',
        date,
        account: 'MTN MoMo Wallet',
        counterAccount: '',
        entryType: 'Deposit / Float',
        amount: 1450000,
        direction: 'In',
        description: 'Opening MTN MoMo Merchant balance',
        operatorName: safeOwnerName,
        status: 'Reconciled',
        notes: 'Merchant code *165*3#',
      },
      {
        id: 'acct-sample-airtel',
        ownerId,
        refNo: 'OPN-AIRTEL',
        date,
        account: 'Airtel Money Wallet',
        counterAccount: '',
        entryType: 'Deposit / Float',
        amount: 620000,
        direction: 'In',
        description: 'Opening Airtel Money Merchant balance',
        operatorName: safeOwnerName,
        status: 'Reconciled',
        notes: 'Merchant code *185*9#',
      },
      {
        id: 'acct-sample-bank',
        ownerId,
        refNo: 'OPN-BANK',
        date,
        account: 'Bank Account',
        counterAccount: '',
        entryType: 'Deposit / Float',
        amount: 3200000,
        direction: 'In',
        description: 'Stanbic Uganda business account balance',
        operatorName: safeOwnerName,
        status: 'Reconciled',
        notes: 'Verified with bank statement',
      },
    ];

    const receiptsData: Omit<PosReceipt, 'createdAt' | 'updatedAt'>[] = [];

    for (const u of usersData) {
      const { id, ...rest } = u;
      batch.set(doc(db, 'workspaces', ownerId, 'pos_users', id), {
        ...rest,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const e of entriesData) {
      const { id, ...rest } = e;
      batch.set(doc(db, 'workspaces', ownerId, 'pos_accounts', id), {
        ...rest,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const r of receiptsData) {
      const { id, ...rest } = r;
      batch.set(doc(db, 'workspaces', ownerId, 'pos_receipts', id), {
        ...rest,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await commitWrite(batch.commit());
    return { users: usersData, entries: entriesData, receipts: receiptsData, createdProfile };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function ensurePosReceiptDoc(ownerId: string, receipt: PosReceipt) {
  const { id, ...rest } = receipt;
  await commitWrite(
    setDoc(doc(db, 'workspaces', ownerId, 'pos_receipts', id), {
      ...rest,
      ownerId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    'POS receipt'
  );
}

export const SAMPLE_EFRIS_RECEIPT_IDS = ['pos-sample-1', 'pos-sample-2'] as const;

export async function deletePosReceipt(
  ownerId: string,
  receipt: PosReceipt,
  currentInventory: InventoryItem[] = [],
  currentSales: SaleRecord[] = [],
  currentPosAccounts: PosAccountEntry[] = [],
  currentCustomerCredits: CustomerCreditRecord[] = []
): Promise<{
  updatedInventory: InventoryItem[];
  removedSaleIds: string[];
  removedAccountIds: string[];
  removedCreditIds: string[];
  restoredUnits: number;
  restoredItems: number;
}> {
  const path = `workspaces/${ownerId}/pos_receipts/${receipt.id}`;
  const shouldRestoreStock = !isReceiptAlreadyRestored(receipt);
  const linkedSaleIds = findLinkedSaleIds(receipt, currentSales);
  const linkedAccountIds = findLinkedAccountIds(receipt, currentPosAccounts);
  const linkedCreditIds = findLinkedCreditIds(receipt, currentCustomerCredits, false);

  try {
    const batch = writeBatch(db);
    const needsInventoryQtyRestore =
      shouldRestoreStock && didReceiptDeductInventory(receipt, currentSales);
    const refundResult = needsInventoryQtyRestore
      ? applyStockRefundInBatch(batch, ownerId, receipt, currentInventory)
      : { updatedInventory: currentInventory, restoredUnits: 0, restoredItems: 0 };

    batch.delete(doc(db, 'workspaces', ownerId, 'pos_receipts', receipt.id));
    for (const saleId of linkedSaleIds) {
      batch.delete(doc(db, 'workspaces', ownerId, 'sales', saleId));
    }
    for (const acctId of linkedAccountIds) {
      batch.delete(doc(db, 'workspaces', ownerId, 'pos_accounts', acctId));
    }
    for (const creditId of linkedCreditIds) {
      batch.delete(doc(db, 'workspaces', ownerId, 'customer_credits', creditId));
    }

    await commitWrite(batch.commit(), 'POS receipt deletion', { waitForServer: true });

    return {
      updatedInventory: refundResult.updatedInventory,
      removedSaleIds: linkedSaleIds,
      removedAccountIds: linkedAccountIds,
      removedCreditIds: linkedCreditIds,
      restoredUnits: refundResult.restoredUnits,
      restoredItems: refundResult.restoredItems,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteSaleWithStockSync(
  ownerId: string,
  sale: SaleRecord,
  currentPosReceipts: PosReceipt[],
  currentInventory: InventoryItem[],
  currentSales: SaleRecord[] = [],
  currentPosAccounts: PosAccountEntry[] = [],
  currentCustomerCredits: CustomerCreditRecord[] = []
): Promise<{
  updatedInventory: InventoryItem[];
  updatedSales: SaleRecord[];
  renumberedCount: number;
  updatedReceipt: PosReceipt | null;
  updatedAccount: PosAccountEntry | null;
  updatedCredit: CustomerCreditRecord | null;
  deletedReceiptIds: string[];
  removedAccountIds: string[];
  removedCreditIds: string[];
  restoredUnits: number;
  restoredItems: number;
  isPosLinked: boolean;
}> {
  const path = `workspaces/${ownerId}/sales/${sale.id}`;
  const invoiceKey = (sale.invoiceNo || '').trim().toLowerCase();
  const linkedReceipts = currentPosReceipts.filter(
    (r) =>
      (r.saleIds && r.saleIds.includes(sale.id)) ||
      (r.saleId && r.saleId === sale.id) ||
      (invoiceKey && (r.receiptNo || '').trim().toLowerCase() === invoiceKey)
  );

  const receiptsToDelete = linkedReceipts.filter((r) => {
    const remainingLinkedSales = findLinkedSaleIds(r, currentSales).filter((id) => id !== sale.id);
    const deductedInventory = didReceiptDeductInventory(r, currentSales);
    return deductedInventory || remainingLinkedSales.length === 0;
  });

  const deletedReceiptIds = receiptsToDelete.map((r) => r.id);
  const deletedReceiptIdSet = new Set(deletedReceiptIds);
  const accountIdSet = new Set<string>();
  const creditIdSet = new Set<string>();
  for (const r of receiptsToDelete) {
    for (const aid of findLinkedAccountIds(r, currentPosAccounts)) accountIdSet.add(aid);
    for (const cid of findLinkedCreditIds(r, currentCustomerCredits, false)) creditIdSet.add(cid);
  }
  const removedAccountIds = Array.from(accountIdSet);
  const removedCreditIds = Array.from(creditIdSet);

  const remainingSales = currentSales.filter((s) => s.id !== sale.id);
  const remainingReceipts = currentPosReceipts.filter((r) => !deletedReceiptIdSet.has(r.id));
  const { sales: renumberedSales, changed: renumberedChanges } =
    computeRenumberedSalesInvoices(remainingSales, remainingReceipts, 'RCP-', 1001, 4);

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'workspaces', ownerId, 'sales', sale.id));

    let updatedInventory = currentInventory;
    let restoredUnits = 0;
    let restoredItems = 0;

    for (const r of receiptsToDelete) {
      const shouldRestoreStock =
        !isReceiptAlreadyRestored(r) && didReceiptDeductInventory(r, currentSales);
      if (shouldRestoreStock) {
        const refundResult = applyStockRefundInBatch(batch, ownerId, r, updatedInventory);
        updatedInventory = refundResult.updatedInventory;
        restoredUnits = round2(restoredUnits + refundResult.restoredUnits);
        restoredItems += refundResult.restoredItems;
      }
      batch.delete(doc(db, 'workspaces', ownerId, 'pos_receipts', r.id));
    }

    const receiptsToUpdate = linkedReceipts.filter((r) => !deletedReceiptIdSet.has(r.id));
    let updatedReceipt: PosReceipt | null = null;
    let updatedAccount: PosAccountEntry | null = null;
    let updatedCredit: CustomerCreditRecord | null = null;

    for (const r of receiptsToUpdate) {
      const remainingLinkedIds = findLinkedSaleIds(r, currentSales).filter((id) => id !== sale.id);
      const remainingSaleRows = remainingLinkedIds
        .map((id) => remainingSales.find((s) => s.id === id))
        .filter((s): s is SaleRecord => Boolean(s));
      const nextSubtotal = round2(remainingSaleRows.reduce((sum, s) => sum + (Number(s.subtotal) || 0), 0));
      const nextVatAmount = round2(remainingSaleRows.reduce((sum, s) => sum + (Number(s.taxAmount) || 0), 0));
      const nextTotal = round2(remainingSaleRows.reduce((sum, s) => sum + (Number(s.total) || 0), 0));
      const nextItemsCount = round2(remainingSaleRows.reduce((sum, s) => sum + (Number(s.quantity) || 0), 0));
      const nextItemsSummary = clipStr(
        remainingSaleRows.map((s) => `${s.itemDescription || 'Item'} (${s.quantity})`).join(', '),
        500
      );
      const nextSaleId = remainingLinkedIds[0] || '';
      const nextLineItems = r.lineItems
        ? r.lineItems.filter(
            (li) =>
              li.name.trim().toLowerCase() !== (sale.itemDescription || '').trim().toLowerCase() ||
              li.quantity !== sale.quantity
          )
        : undefined;

      const receiptPatch = {
        saleId: nextSaleId,
        saleIds: remainingLinkedIds,
        itemsCount: nextItemsCount,
        itemsSummary: nextItemsSummary,
        subtotal: nextSubtotal,
        vatAmount: nextVatAmount,
        total: nextTotal,
      };
      batch.update(doc(db, 'workspaces', ownerId, 'pos_receipts', r.id), {
        ...receiptPatch,
        updatedAt: serverTimestamp(),
      });
      updatedReceipt = {
        ...r,
        ...receiptPatch,
        ...(nextLineItems ? { lineItems: nextLineItems } : {}),
      };

      const linkedAccts = findLinkedAccountIds(r, currentPosAccounts);
      for (const acctId of linkedAccts) {
        const acct = currentPosAccounts.find((a) => a.id === acctId);
        if (acct && acct.entryType === 'Sale In') {
          batch.update(doc(db, 'workspaces', ownerId, 'pos_accounts', acctId), {
            amount: nextTotal,
            updatedAt: serverTimestamp(),
          });
          updatedAccount = { ...acct, amount: nextTotal };
        }
      }

      const linkedCrds = findLinkedCreditIds(r, currentCustomerCredits, false);
      for (const cid of linkedCrds) {
        const cr = currentCustomerCredits.find((c) => c.id === cid);
        if (!cr) continue;
        const nextBalance = round2(Math.max(0, nextTotal - (Number(cr.paidAmount) || 0)));
        const nextStatus: CustomerCreditStatus =
          nextBalance <= 0.01 ? 'Paid' : (Number(cr.paidAmount) || 0) > 0 ? 'Partial' : cr.status;
        batch.update(doc(db, 'workspaces', ownerId, 'customer_credits', cid), {
          originalAmount: nextTotal,
          balance: nextBalance,
          status: nextStatus,
          itemsSummary: nextItemsSummary,
          updatedAt: serverTimestamp(),
        });
        updatedCredit = {
          ...cr,
          originalAmount: nextTotal,
          balance: nextBalance,
          status: nextStatus,
          itemsSummary: nextItemsSummary,
        };
      }
    }

    for (const acctId of removedAccountIds) {
      batch.delete(doc(db, 'workspaces', ownerId, 'pos_accounts', acctId));
    }
    for (const creditId of removedCreditIds) {
      batch.delete(doc(db, 'workspaces', ownerId, 'customer_credits', creditId));
    }

    for (const change of renumberedChanges) {
      batch.update(doc(db, 'workspaces', ownerId, 'sales', change.sale.id), {
        invoiceNo: change.newInvoiceNo,
        updatedAt: serverTimestamp(),
      });
    }

    await commitWrite(batch.commit(), 'sale deletion', { waitForServer: true });

    return {
      updatedInventory,
      updatedSales: renumberedSales,
      renumberedCount: renumberedChanges.length,
      updatedReceipt,
      updatedAccount,
      updatedCredit,
      deletedReceiptIds,
      removedAccountIds,
      removedCreditIds,
      restoredUnits,
      restoredItems,
      isPosLinked: linkedReceipts.length > 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function cleanupSampleEfrisReceipts(
  ownerId: string,
  receipts: Pick<PosReceipt, 'id'>[]
): Promise<string[]> {
  const targets = receipts
    .map((r) => r.id)
    .filter((id) => (SAMPLE_EFRIS_RECEIPT_IDS as readonly string[]).includes(id));
  if (targets.length === 0) return [];
  const path = `workspaces/${ownerId}/pos_receipts`;
  try {
    const batch = writeBatch(db);
    for (const id of targets) {
      batch.delete(doc(db, 'workspaces', ownerId, 'pos_receipts', id));
    }
    await commitWrite(batch.commit());
    return targets;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    return [];
  }
}

// ----- Customer Credit / Debtors Ledger -----
export async function createManualCreditRecord(
  ownerId: string,
  hasExistingProfile: boolean,
  input: {
    creditRef: string;
    date: string;
    dueDate: string;
    customerName: string;
    customerPhone: string;
    itemsSummary: string;
    originalAmount: number;
    notes: string;
  },
  existingCreditRefs: string[] = []
): Promise<{ record: CustomerCreditRecord; createdProfile: BusinessProfile | null }> {
  const id = makeSafeId('crd');
  const path = `workspaces/${ownerId}/customer_credits/${id}`;
  const cleanAmount = round2(clampNum(input.originalAmount, 0, 1000000000));
  const payload = {
    creditRef: ensureUniqueManualCode(input.creditRef, existingCreditRefs, 'CR-', 1001, 4),
    date: clipStr(input.date || todayISO(), 20),
    dueDate: clipStr(input.dueDate || '', 20),
    customerName: clipStr(input.customerName, LIMITS.name) || 'Customer',
    customerPhone: clipStr(input.customerPhone || '', 40),
    receiptId: '',
    receiptNo: '',
    itemsSummary: clipStr(input.itemsSummary || 'Manual credit balance', 500),
    originalAmount: cleanAmount,
    paidAmount: 0,
    balance: cleanAmount,
    status: 'Open' as CustomerCreditStatus,
    lastPaymentDate: '',
    notes: clipStr(input.notes || '', LIMITS.notes),
  };

  try {
    const profileAlreadyExists = await resolveProfileExists(ownerId, hasExistingProfile);
    const batch = writeBatch(db);
    const createdProfile = attachWorkspaceIfMissing(batch, ownerId, profileAlreadyExists);
    batch.set(doc(db, 'workspaces', ownerId, 'customer_credits', id), {
      ownerId,
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await commitWrite(batch.commit(), 'credit entry', { waitForServer: true });
    return { record: { id, ownerId, ...payload }, createdProfile };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function recordCreditRepayment(
  ownerId: string,
  credit: CustomerCreditRecord,
  amount: number,
  account: PosAccountType,
  operatorName: string,
  paymentRef: string,
  linkedContext?: {
    sales?: SaleRecord[];
    receipts?: PosReceipt[];
  }
): Promise<{
  updatedCredit: CustomerCreditRecord;
  accountEntry: PosAccountEntry;
  updatedSales: SaleRecord[];
  updatedReceipt: PosReceipt | null;
}> {
  const path = `workspaces/${ownerId}/customer_credits/${credit.id}`;
  const entryId = makeSafeId('acct');
  const cleanPay = round2(clampNum(amount, 0, Math.min(1000000000, Math.max(0, credit.balance))));
  if (cleanPay <= 0) {
    throw new Error('Repayment amount must be greater than zero.');
  }
  const nextPaid = round2(clampNum(credit.paidAmount + cleanPay, 0, 1000000000));
  const nextBalance = round2(clampNum(credit.originalAmount - nextPaid, 0, 1000000000));
  const nextStatus: CustomerCreditStatus =
    nextBalance <= 0.01 ? 'Paid' : 'Partial';
  const payDate = todayISO();
  const cleanNote = clipStr(
    `Repayment ${formatSimple(cleanPay)} via ${account}${paymentRef ? ` (${paymentRef})` : ''}`,
    LIMITS.notes
  );
  const uniqueSuffix = entryId.slice(-4).toUpperCase();

  const accountPayload = {
    refNo:
      clipStr(paymentRef, LIMITS.code) ||
      clipStr(`CRPAY-${credit.creditRef}-${uniqueSuffix}`, LIMITS.code) ||
      `CRPAY-${uniqueSuffix}`,
    date: payDate,
    account,
    counterAccount: '',
    entryType: 'Credit Repayment' as PosAccountEntryType,
    amount: cleanPay,
    direction: 'In' as const,
    description:
      clipStr(`Credit repayment — ${credit.customerName} (${credit.creditRef})`, LIMITS.description) ||
      'Credit repayment',
    operatorName: clipStr(operatorName, 100) || 'Owner',
    status: 'Posted' as const,
    notes: cleanNote,
  };

  // Identify linked SaleRecord rows & PosReceipt to recalculate paid / unpaid per item
  const receiptNoKey = (credit.receiptNo || '').trim().toUpperCase();
  const explicitSaleIds = new Set<string>(
    [...(credit.saleIds || []), credit.saleId || '', credit.receiptId || ''].filter(Boolean)
  );
  const linkedSales = (linkedContext?.sales || []).filter(
    (s) =>
      explicitSaleIds.has(s.id) ||
      (receiptNoKey && (s.invoiceNo || '').trim().toUpperCase() === receiptNoKey)
  );
  const linkedReceipt =
    (linkedContext?.receipts || []).find(
      (r) =>
        (credit.receiptId && r.id === credit.receiptId) ||
        (receiptNoKey && (r.receiptNo || '').trim().toUpperCase() === receiptNoKey)
    ) || null;

  // Allocate repayment across unpaid linked sale lines (in order) so every item recalculates accurately
  let remainingRepay = cleanPay;
  const updatedSales: SaleRecord[] = [];
  for (const s of linkedSales) {
    const sTotal = round2(Math.max(0, Number(s.total) || 0));
    const currentBal =
      typeof s.balanceDue === 'number' && Number.isFinite(s.balanceDue)
        ? round2(clampNum(s.balanceDue, 0, sTotal))
        : typeof s.amountPaid === 'number' && Number.isFinite(s.amountPaid)
          ? round2(clampNum(sTotal - s.amountPaid, 0, sTotal))
          : s.status === 'Paid'
            ? 0
            : sTotal;
    if (currentBal <= 0.01 && nextBalance > 0.01) continue;
    const applied = nextBalance <= 0.01 ? currentBal : round2(Math.min(currentBal, remainingRepay));
    if (applied <= 0 && nextBalance > 0.01) continue;
    remainingRepay = round2(Math.max(0, remainingRepay - applied));
    const sNextBalance = nextBalance <= 0.01 ? 0 : round2(Math.max(0, currentBal - applied));
    const sNextPaid = round2(Math.max(0, sTotal - sNextBalance));
    const sNextStatus: SaleRecord['status'] = sNextBalance <= 0.01 ? 'Paid' : 'Pending';
    updatedSales.push({
      ...s,
      amountPaid: sNextPaid,
      balanceDue: sNextBalance,
      status: sNextStatus,
    });
  }

  let updatedReceipt: PosReceipt | null = null;
  if (linkedReceipt) {
    let remRecRepay = cleanPay;
    const nextLines = (linkedReceipt.lineItems || []).map((li) => {
      const liTotal = round2(Math.max(0, (Number(li.quantity) || 0) * (Number(li.unitPrice) || 0)));
      const liCurBal =
        typeof li.balanceDue === 'number' && Number.isFinite(li.balanceDue)
          ? round2(clampNum(li.balanceDue, 0, liTotal))
          : typeof li.amountPaid === 'number' && Number.isFinite(li.amountPaid)
            ? round2(clampNum(liTotal - li.amountPaid, 0, liTotal))
            : linkedReceipt.status === 'Completed'
              ? 0
              : liTotal;
      const applied = nextBalance <= 0.01 ? liCurBal : round2(Math.min(liCurBal, remRecRepay));
      remRecRepay = round2(Math.max(0, remRecRepay - applied));
      const liNextBal = nextBalance <= 0.01 ? 0 : round2(Math.max(0, liCurBal - applied));
      const liNextPaid = round2(Math.max(0, liTotal - liNextBal));
      return {
        ...li,
        amountPaid: liNextPaid,
        balanceDue: liNextBal,
      };
    });
    updatedReceipt = {
      ...linkedReceipt,
      lineItems: linkedReceipt.lineItems ? nextLines : linkedReceipt.lineItems,
      amountTendered: nextPaid,
      balanceDue: nextBalance,
      status: nextBalance <= 0.01 ? 'Completed' : 'Pending',
    };
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', ownerId, 'customer_credits', credit.id), {
      paidAmount: nextPaid,
      balance: nextBalance,
      status: nextStatus,
      lastPaymentDate: payDate,
      notes: cleanNote,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', ownerId, 'pos_accounts', entryId), {
      ownerId,
      ...accountPayload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    for (const us of updatedSales) {
      batch.update(doc(db, 'workspaces', ownerId, 'sales', us.id), {
        amountPaid: us.amountPaid ?? 0,
        balanceDue: us.balanceDue ?? 0,
        status: us.status,
        updatedAt: serverTimestamp(),
      });
    }
    if (updatedReceipt) {
      batch.update(doc(db, 'workspaces', ownerId, 'pos_receipts', updatedReceipt.id), {
        ...(updatedReceipt.lineItems ? { lineItems: updatedReceipt.lineItems } : {}),
        amountTendered: updatedReceipt.amountTendered,
        balanceDue: updatedReceipt.balanceDue ?? 0,
        status: updatedReceipt.status,
        updatedAt: serverTimestamp(),
      });
    }
    await commitWrite(batch.commit(), 'credit repayment', { waitForServer: true });

    return {
      updatedCredit: {
        ...credit,
        paidAmount: nextPaid,
        balance: nextBalance,
        status: nextStatus,
        lastPaymentDate: payDate,
        notes: cleanNote,
      },
      accountEntry: { id: entryId, ownerId, ...accountPayload },
      updatedSales,
      updatedReceipt,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCreditRecord(ownerId: string, id: string): Promise<void> {
  const path = `workspaces/${ownerId}/customer_credits/${id}`;
  try {
    await commitWrite(deleteDoc(doc(db, 'workspaces', ownerId, 'customer_credits', id)), 'credit entry');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function formatSimple(n: number): string {
  return Math.round(n).toLocaleString('en-UG');
}

