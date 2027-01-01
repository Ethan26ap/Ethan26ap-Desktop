import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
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
import type { AutomationPlan, AutomationTaskKind, LiveSyncMeta } from './ledgerAutomation';
import {
  buildDefaultProfile,
  buildSampleCustomers,
  buildSampleExpenses,
  buildSampleInventory,
  buildSampleProfile,
  buildSamplePurchases,
  buildSampleSales,
  buildSampleStaff,
  buildSampleSuppliers,
} from './sampleData';
import {
  computePurchasedQtyMap,
  computeRenumberedInventory,
  ensureUniqueManualCode,
  nextUniqueCode,
  sortInventoryBySku,
  sortSalesByInvoice,
} from './formatters';
import {
  clampNum,
  clipStr,
  deriveInventoryStatus,
  LIMITS,
  makeSafeId,
  resolveSalePaymentBreakdown,
  round2,
  todayISO,
} from './validation';
import type {
  BusinessProfile,
  CustomerCreditRecord,
  CustomerRecord,
  ExpenseRecord,
  InventoryItem,
  OnlineOrderRecord,
  PosAccountEntry,
  PosReceipt,
  PosUser,
  PurchaseRecord,
  SaleRecord,
  StaffRecord,
  SupplierRecord,
  WorkbookData,
  YearCloseRecord,
} from '../types/workbook';

function workspaceRef(ownerId: string) {
  return doc(db, 'workspaces', ownerId);
}

function sheetCollection(
  ownerId: string,
  name:
    | 'sales'
    | 'purchases'
    | 'expenses'
    | 'inventory'
    | 'customers'
    | 'suppliers'
    | 'staff'
    | 'pos_receipts'
    | 'pos_accounts'
    | 'pos_users'
    | 'customer_credits'
    | 'online_orders'
    | 'year_closes'
) {
  return collection(db, 'workspaces', ownerId, name);
}

export function sanitizeProfile(ownerId: string, input: Partial<BusinessProfile>): Omit<BusinessProfile, 'createdAt' | 'updatedAt'> {
  return {
    ownerId,
    businessName: clipStr(input.businessName || 'My Business Workbook', LIMITS.businessName) || 'My Business Workbook',
    tradingName: clipStr(input.tradingName || '', LIMITS.tradingName),
    tagline: clipStr(input.tagline || '', LIMITS.tagline),
    industry: clipStr(input.industry || '', LIMITS.industry),
    businessType: clipStr(input.businessType || '', LIMITS.businessType),
    registrationNumber: clipStr(input.registrationNumber || '', LIMITS.registrationNumber),
    taxId: clipStr(input.taxId || '', LIMITS.taxId),
    currency: input.currency || 'UGX',
    streetAddress: clipStr(input.streetAddress || '', LIMITS.streetAddress),
    city: clipStr(input.city || '', LIMITS.city),
    stateRegion: clipStr(input.stateRegion || '', LIMITS.stateRegion),
    postalCode: clipStr(input.postalCode || '', LIMITS.postalCode),
    country: clipStr(input.country || '', LIMITS.country),
    phone: clipStr(input.phone || '', LIMITS.phone),
    email: clipStr(input.email || '', LIMITS.email),
    website: clipStr(input.website || '', LIMITS.website),
    businessHours: clipStr(input.businessHours || '', LIMITS.businessHours),
    foundedYear: clipStr(input.foundedYear || '', LIMITS.foundedYear),
    ownerName: clipStr(input.ownerName || '', LIMITS.ownerName),
    bankInfo: clipStr(input.bankInfo || '', LIMITS.bankInfo),
    invoiceTerms: clipStr(input.invoiceTerms || '', LIMITS.invoiceTerms),
    operatingStatus: input.operatingStatus || 'Open',
    sampleLoaded: Boolean(input.sampleLoaded),
    openingCashBalance: round2(clampNum(input.openingCashBalance ?? 0, 0, 100000000000)),
    openingCashDate: /^\d{4}-\d{2}-\d{2}$/.test(clipStr(input.openingCashDate || '', LIMITS.date))
      ? clipStr(input.openingCashDate || '', LIMITS.date)
      : '',
  };
}

function isTransientError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    msg.includes('client is offline') ||
    msg.includes('unavailable') ||
    msg.includes('deadline-exceeded')
  );
}

export async function loadWorkbook(ownerId: string): Promise<WorkbookData> {
  const runLoad = async (): Promise<WorkbookData> => {
    const profileSnap = await getDocOfflineSafe(workspaceRef(ownerId));
    const profile = profileSnap && profileSnap.exists() ? (profileSnap.data() as BusinessProfile) : null;

    const [
      salesSnap,
      purchasesSnap,
      expensesSnap,
      inventorySnap,
      customersSnap,
      suppliersSnap,
      staffSnap,
      posReceiptsSnap,
      posAccountsSnap,
      posUsersSnap,
      creditsSnap,
      onlineOrdersSnap,
    ] = await Promise.all([
      getDocs(query(sheetCollection(ownerId, 'sales'), where('ownerId', '==', ownerId), limit(500))),
      getDocs(query(sheetCollection(ownerId, 'purchases'), where('ownerId', '==', ownerId), limit(500))),
      getDocs(query(sheetCollection(ownerId, 'expenses'), where('ownerId', '==', ownerId), limit(500))),
      getDocs(query(sheetCollection(ownerId, 'inventory'), where('ownerId', '==', ownerId), limit(500))),
      getDocs(query(sheetCollection(ownerId, 'customers'), where('ownerId', '==', ownerId), limit(500))),
      getDocs(query(sheetCollection(ownerId, 'suppliers'), where('ownerId', '==', ownerId), limit(500))),
      getDocs(query(sheetCollection(ownerId, 'staff'), where('ownerId', '==', ownerId), limit(200))),
      getDocs(query(sheetCollection(ownerId, 'pos_receipts'), where('ownerId', '==', ownerId), limit(500))),
      getDocs(query(sheetCollection(ownerId, 'pos_accounts'), where('ownerId', '==', ownerId), limit(500))),
      getDocs(query(sheetCollection(ownerId, 'pos_users'), where('ownerId', '==', ownerId), limit(100))),
      getDocs(query(sheetCollection(ownerId, 'customer_credits'), where('ownerId', '==', ownerId), limit(500))),
      getDocs(query(sheetCollection(ownerId, 'online_orders'), where('ownerId', '==', ownerId), limit(500))),
    ]);

    const sales = sortSalesByInvoice(
      salesSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SaleRecord, 'id'>) })),
      'RCP-'
    );
    const purchases = purchasesSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PurchaseRecord, 'id'>) }))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const expenses = expensesSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseRecord, 'id'>) }))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const posReceipts = posReceiptsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PosReceipt, 'id'>) }))
      .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
    const posAccounts = posAccountsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PosAccountEntry, 'id'>) }))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const posUsers = posUsersSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PosUser, 'id'>) }));
    const customerCredits = creditsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CustomerCreditRecord, 'id'>) }))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const onlineOrders = onlineOrdersSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<OnlineOrderRecord, 'id'>) }))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const suppliers = suppliersSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SupplierRecord, 'id'>) }))
      .sort((a, b) => (a.code || '').localeCompare(b.code || ''));

    return {
      profile,
      sales,
      purchases,
      expenses,
      inventory: sortInventoryBySku(
        inventorySnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InventoryItem, 'id'>) })),
        'GRN-'
      ),
      customers: customersSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomerRecord, 'id'>) })),
      suppliers,
      staff: staffSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffRecord, 'id'>) })),
      posReceipts,
      posAccounts,
      posUsers,
      customerCredits,
      onlineOrders,
      yearCloses: await getDocs(
        query(sheetCollection(ownerId, 'year_closes'), where('ownerId', '==', ownerId), limit(100))
      )
        .then((snap) =>
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<YearCloseRecord, 'id'>) }))
            .sort((a, b) => (b.year || 0) - (a.year || 0))
        )
        .catch(() => [] as YearCloseRecord[]),
    };
  };

  try {
    return await runLoad();
  } catch (error) {
    if (isTransientError(error)) {
      await new Promise((resolve) => setTimeout(resolve, 900));
      try {
        return await runLoad();
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.LIST, `workspaces/${ownerId}`);
      }
    }
    handleFirestoreError(error, OperationType.LIST, `workspaces/${ownerId}`);
  }
}

export async function saveBusinessProfile(
  ownerId: string,
  hasExistingProfile: boolean,
  input: Partial<BusinessProfile>
): Promise<BusinessProfile> {
  const path = `workspaces/${ownerId}`;
  const clean = sanitizeProfile(ownerId, input);
  try {
    if (hasExistingProfile) {
      const { ownerId: _ignored, ...updateFields } = clean;
      void _ignored;
      await commitWrite(
        updateDoc(workspaceRef(ownerId), {
          ...updateFields,
          updatedAt: serverTimestamp(),
        }),
        'business profile'
      );
    } else {
      await commitWrite(
        setDoc(workspaceRef(ownerId), {
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        'business profile'
      );
    }
    return clean;
  } catch (error) {
    handleFirestoreError(error, hasExistingProfile ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function loadSampleWorkbookData(ownerId: string, hasExistingProfile: boolean): Promise<WorkbookData> {
  const path = `workspaces/${ownerId}`;
  try {
    const batch = writeBatch(db);
    const sampleProfile = sanitizeProfile(
      ownerId,
      buildSampleProfile(ownerId, auth.currentUser?.displayName, auth.currentUser?.email)
    );

    if (hasExistingProfile) {
      const { ownerId: _ignored, ...updateFields } = sampleProfile;
      void _ignored;
      batch.update(workspaceRef(ownerId), {
        ...updateFields,
        sampleLoaded: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(workspaceRef(ownerId), {
        ...sampleProfile,
        sampleLoaded: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const sales = buildSampleSales(ownerId);
    const purchases = buildSamplePurchases(ownerId);
    const expenses = buildSampleExpenses(ownerId);
    const inventory = buildSampleInventory(ownerId);
    const customers = buildSampleCustomers(ownerId);
    const suppliers = buildSampleSuppliers(ownerId);
    const staff = buildSampleStaff(ownerId);

    for (const s of sales) {
      const { id, ...data } = s;
      batch.set(doc(db, 'workspaces', ownerId, 'sales', id), {
        ...data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const p of purchases) {
      const { id, ...data } = p;
      batch.set(doc(db, 'workspaces', ownerId, 'purchases', id), {
        ...data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const e of expenses) {
      const { id, ...data } = e;
      batch.set(doc(db, 'workspaces', ownerId, 'expenses', id), {
        ...data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const i of inventory) {
      const { id, ...data } = i;
      batch.set(doc(db, 'workspaces', ownerId, 'inventory', id), {
        ...data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const c of customers) {
      const { id, ...data } = c;
      batch.set(doc(db, 'workspaces', ownerId, 'customers', id), {
        ...data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const sup of suppliers) {
      const { id, ...data } = sup;
      batch.set(doc(db, 'workspaces', ownerId, 'suppliers', id), {
        ...data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const st of staff) {
      const { id, ...data } = st;
      batch.set(doc(db, 'workspaces', ownerId, 'staff', id), {
        ...data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await commitWrite(batch.commit());
    return {
      profile: sampleProfile,
      sales,
      purchases,
      expenses,
      inventory,
      customers,
      suppliers,
      staff,
      posReceipts: [],
      posAccounts: [],
      posUsers: [],
      customerCredits: [],
      onlineOrders: [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function isPermissionDeniedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  const code = (err as { code?: string })?.code || '';
  return code === 'permission-denied' || msg.includes('missing or insufficient permissions');
}

async function resolveWorkspaceExists(
  ownerId: string,
  hasExistingProfile: boolean,
  forceServerCheck = false
): Promise<boolean> {
  if (hasExistingProfile) return true;
  if (forceServerCheck && isBrowserOnline()) {
    try {
      const wsSnap = await getDocOfflineSafe(workspaceRef(ownerId), true);
      if (wsSnap) return wsSnap.exists();
    } catch {
      return false;
    }
  }
  const wsSnap = await getDocOfflineSafe(workspaceRef(ownerId), true);
  return Boolean(wsSnap?.exists());
}

function attachDefaultWorkspaceInBatch(
  batch: ReturnType<typeof writeBatch>,
  ownerId: string,
  hasExistingProfile: boolean
): BusinessProfile | null {
  if (hasExistingProfile) return null;
  const fallback = sanitizeProfile(
    ownerId,
    buildDefaultProfile(ownerId, auth.currentUser?.displayName, auth.currentUser?.email)
  );
  batch.set(workspaceRef(ownerId), {
    ...fallback,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return fallback;
}

// ----- Sales -----
export async function upsertSale(
  ownerId: string,
  hasExistingProfile: boolean,
  input: Omit<SaleRecord, 'id' | 'ownerId' | 'subtotal' | 'taxAmount' | 'total' | 'createdAt' | 'updatedAt'>,
  editId?: string,
  creditSync?: {
    existingCredits?: CustomerCreditRecord[];
    existingInvoiceNos?: string[];
    customerPhone?: string;
    dueDate?: string;
  }
): Promise<{
  record: SaleRecord;
  createdProfile: BusinessProfile | null;
  syncedCredit: CustomerCreditRecord | null;
}> {
  const id = editId || makeSafeId('sale');
  const path = `workspaces/${ownerId}/sales/${id}`;
  const quantity = clampNum(input.quantity, 0, 100000000);
  const unitPrice = round2(clampNum(input.unitPrice, 0, 100000000));
  const taxRate = round2(clampNum(input.taxRate, 0, 100));
  const subtotal = round2(clampNum(quantity * unitPrice, 0, 1000000000));
  const taxAmount = round2(clampNum(subtotal * (taxRate / 100), 0, 1000000000));
  const total = round2(clampNum(subtotal + taxAmount, 0, 1000000000));
  const { amountPaid, balanceDue } = resolveSalePaymentBreakdown(total, {
    balanceDue: input.balanceDue,
    amountPaid: input.amountPaid,
    status: input.status,
  });
  const effectiveStatus: SaleRecord['status'] =
    balanceDue > 0.01
      ? input.status === 'Overdue'
        ? 'Overdue'
        : 'Pending'
      : 'Paid';

  const hasExplicitUnitCost =
    typeof input.unitCost === 'number' && Number.isFinite(input.unitCost) && input.unitCost >= 0;
  const hasExplicitCostOfSales =
    typeof input.costOfSales === 'number' && Number.isFinite(input.costOfSales) && input.costOfSales >= 0;
  const unitCost = hasExplicitUnitCost
    ? round2(clampNum(input.unitCost!, 0, 100000000))
    : undefined;
  const costOfSales = hasExplicitCostOfSales
    ? round2(clampNum(input.costOfSales!, 0, 1000000000))
    : unitCost !== undefined
      ? round2(clampNum(quantity * unitCost, 0, 1000000000))
      : undefined;

  const resolvedInvoiceNo = creditSync?.existingInvoiceNos
    ? ensureUniqueManualCode(input.invoiceNo, creditSync.existingInvoiceNos, 'RCP-', 1001, 4)
    : clipStr(input.invoiceNo, LIMITS.code) || 'RCP-1001';

  const payload: Omit<SaleRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> = {
    invoiceNo: resolvedInvoiceNo,
    date: clipStr(input.date, LIMITS.date) || todayISO(),
    customerName: clipStr(input.customerName, LIMITS.name) || 'Walk-in Customer',
    itemDescription: clipStr(input.itemDescription, LIMITS.description) || 'Sale Item',
    category: clipStr(input.category, LIMITS.category) || 'General',
    quantity,
    unitPrice,
    ...(unitCost !== undefined ? { unitCost } : {}),
    ...(costOfSales !== undefined ? { costOfSales } : {}),
    taxRate,
    subtotal,
    taxAmount,
    total,
    amountPaid,
    balanceDue,
    paymentMethod: input.paymentMethod,
    status: effectiveStatus,
    notes: clipStr(input.notes || '', LIMITS.notes),
  };

  const {
    unitCost: _omitUnitCost,
    costOfSales: _omitCostOfSales,
    amountPaid: _omitPaid,
    balanceDue: _omitBalance,
    ...corePayload
  } = payload;
  void _omitUnitCost;
  void _omitCostOfSales;
  void _omitPaid;
  void _omitBalance;

  // Match any existing Credit & Debtors entry linked to this sale (avoiding duplicate entries)
  const invUpper = payload.invoiceNo.trim().toUpperCase();
  const existingCredit = (creditSync?.existingCredits || []).find(
    (c) =>
      c.saleId === id ||
      (c.saleIds || []).includes(id) ||
      c.receiptId === id ||
      (invUpper && (c.receiptNo || '').trim().toUpperCase() === invUpper && (c.saleIds || []).length <= 1)
  );
  const isMultiLineCredit = Boolean(existingCredit && (existingCredit.saleIds || []).length > 1);
  const shouldCreateCredit = balanceDue > 0.01 && !existingCredit;
  const shouldUpdateCredit = Boolean(existingCredit) && !isMultiLineCredit;

  const defaultDueObj = new Date(`${payload.date}T12:00:00Z`);
  if (!Number.isNaN(defaultDueObj.getTime())) {
    defaultDueObj.setUTCDate(defaultDueObj.getUTCDate() + 14);
  }
  const fallbackDue = Number.isNaN(defaultDueObj.getTime())
    ? todayISO()
    : defaultDueObj.toISOString().slice(0, 10);
  const resolvedDueDate =
    clipStr(creditSync?.dueDate || existingCredit?.dueDate || fallbackDue, 20) || fallbackDue;
  const resolvedPhone = clipStr(creditSync?.customerPhone || existingCredit?.customerPhone || '', 40);
  const creditId = existingCredit?.id || makeSafeId('crd');
  const creditStatus: CustomerCreditRecord['status'] =
    balanceDue <= 0.01
      ? 'Paid'
      : effectiveStatus === 'Overdue' || (resolvedDueDate && resolvedDueDate < todayISO())
        ? 'Overdue'
        : amountPaid > 0.01
          ? 'Partial'
          : 'Open';
  const existingCreditRefs = (creditSync?.existingCredits || []).map((c) => c.creditRef);
  const nextCreditRef = existingCredit?.creditRef
    ? existingCredit.creditRef
    : nextUniqueCode(existingCreditRefs, 'CR-', 1001, 4);
  const creditPayload: Omit<CustomerCreditRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> = {
    creditRef: clipStr(nextCreditRef, 40) || 'CR-1001',
    date: payload.date,
    dueDate: resolvedDueDate,
    customerName: payload.customerName,
    customerPhone: resolvedPhone,
    receiptId: existingCredit?.receiptId || id,
    receiptNo: payload.invoiceNo,
    saleId: id,
    saleIds: [id],
    itemsSummary: clipStr(`${payload.itemDescription} (${payload.quantity})`, 500),
    originalAmount: total,
    paidAmount: amountPaid,
    balance: balanceDue,
    status: creditStatus,
    lastPaymentDate: existingCredit?.lastPaymentDate || (balanceDue <= 0.01 ? todayISO() : ''),
    notes: clipStr(
      balanceDue > 0.01
        ? `Linked to Sale ${payload.invoiceNo} · Paid ${amountPaid.toLocaleString('en-UG')} · Owed ${balanceDue.toLocaleString('en-UG')}`
        : `Settled in full from Sale ${payload.invoiceNo}`,
      LIMITS.notes
    ),
  };
  let syncedCredit: CustomerCreditRecord | null = null;

  try {
    if (editId) {
      const commitUpdate = async (includeExtendedFields: boolean) => {
        const batch = writeBatch(db);
        batch.update(doc(db, 'workspaces', ownerId, 'sales', id), {
          ...(includeExtendedFields ? payload : corePayload),
          updatedAt: serverTimestamp(),
        });
        if (includeExtendedFields && shouldCreateCredit) {
          batch.set(doc(db, 'workspaces', ownerId, 'customer_credits', creditId), {
            ownerId,
            ...creditPayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          syncedCredit = { id: creditId, ownerId, ...creditPayload };
        } else if (includeExtendedFields && shouldUpdateCredit && existingCredit) {
          batch.update(doc(db, 'workspaces', ownerId, 'customer_credits', existingCredit.id), {
            date: creditPayload.date,
            dueDate: creditPayload.dueDate,
            customerName: creditPayload.customerName,
            customerPhone: creditPayload.customerPhone,
            itemsSummary: creditPayload.itemsSummary,
            originalAmount: creditPayload.originalAmount,
            paidAmount: creditPayload.paidAmount,
            balance: creditPayload.balance,
            status: creditPayload.status,
            notes: creditPayload.notes,
            receiptNo: creditPayload.receiptNo,
            saleId: creditPayload.saleId,
            saleIds: creditPayload.saleIds,
            updatedAt: serverTimestamp(),
          });
          syncedCredit = { id: existingCredit.id, ownerId, ...creditPayload };
        }
        await commitWrite(batch.commit(), 'sale', { waitForServer: true });
      };

      try {
        await commitUpdate(true);
      } catch (firstErr) {
        if (!isPermissionDeniedError(firstErr)) throw firstErr;
        if (auth.currentUser) {
          await auth.currentUser.getIdToken(true);
        }
        try {
          await commitUpdate(true);
        } catch (secondErr) {
          if (!isPermissionDeniedError(secondErr)) throw secondErr;
          syncedCredit = null;
          await commitUpdate(false);
          console.warn('Sale update succeeded using core schema fallback (extended fields omitted).');
        }
      }
      return { record: { id, ownerId, ...payload }, createdProfile: null, syncedCredit };
    }

    let workspaceExists = await resolveWorkspaceExists(ownerId, hasExistingProfile);
    let createdProfile: BusinessProfile | null = null;
    const commitCreate = async (includeExtendedFields: boolean) => {
      const batch = writeBatch(db);
      createdProfile = attachDefaultWorkspaceInBatch(batch, ownerId, workspaceExists);
      batch.set(doc(db, 'workspaces', ownerId, 'sales', id), {
        ownerId,
        ...(includeExtendedFields ? payload : corePayload),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (includeExtendedFields && shouldCreateCredit) {
        batch.set(doc(db, 'workspaces', ownerId, 'customer_credits', creditId), {
          ownerId,
          ...creditPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        syncedCredit = { id: creditId, ownerId, ...creditPayload };
      }
      await commitWrite(batch.commit(), 'sale', { waitForServer: true });
    };

    try {
      await commitCreate(true);
    } catch (firstErr) {
      if (!isPermissionDeniedError(firstErr)) throw firstErr;
      if (auth.currentUser) {
        await auth.currentUser.getIdToken(true);
      }
      workspaceExists = await resolveWorkspaceExists(ownerId, false, true);
      try {
        await commitCreate(true);
      } catch (secondErr) {
        if (!isPermissionDeniedError(secondErr)) throw secondErr;
        syncedCredit = null;
        await commitCreate(false);
        console.warn('Sale create succeeded using core schema fallback (extended fields omitted).');
      }
    }
    return { record: { id, ownerId, ...payload }, createdProfile, syncedCredit };
  } catch (error) {
    handleFirestoreError(error, editId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteSheetRow(
  ownerId: string,
  sheet: 'sales' | 'purchases' | 'expenses' | 'inventory' | 'customers' | 'suppliers' | 'staff',
  id: string
): Promise<void> {
  const path = `workspaces/${ownerId}/${sheet}/${id}`;
  try {
    await commitWrite(deleteDoc(doc(db, 'workspaces', ownerId, sheet, id)), sheet);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ----- Expenses -----
export async function upsertExpense(
  ownerId: string,
  hasExistingProfile: boolean,
  input: Omit<ExpenseRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  editId?: string,
  existingRefNos?: string[]
): Promise<{ record: ExpenseRecord; createdProfile: BusinessProfile | null }> {
  const id = editId || makeSafeId('exp');
  const path = `workspaces/${ownerId}/expenses/${id}`;
  const resolvedRefNo = existingRefNos
    ? ensureUniqueManualCode(input.refNo, existingRefNos, 'EXP-', 2001, 4)
    : clipStr(input.refNo, LIMITS.code) || 'EXP-2001';
  const payload = {
    refNo: resolvedRefNo,
    date: clipStr(input.date, LIMITS.date) || todayISO(),
    vendor: clipStr(input.vendor, LIMITS.name) || 'Vendor',
    category: clipStr(input.category, LIMITS.category) || 'General',
    description: clipStr(input.description, LIMITS.description) || 'Expense',
    amount: round2(clampNum(input.amount, 0, 1000000000)),
    paymentMethod: input.paymentMethod,
    status: input.status,
    notes: clipStr(input.notes || '', LIMITS.notes),
  };

  try {
    if (editId) {
      await commitWrite(
        updateDoc(doc(db, 'workspaces', ownerId, 'expenses', id), {
          ...payload,
          updatedAt: serverTimestamp(),
        }),
        'expense'
      );
      return { record: { id, ownerId, ...payload }, createdProfile: null };
    }
    const workspaceExists = await resolveWorkspaceExists(ownerId, hasExistingProfile);
    const batch = writeBatch(db);
    const createdProfile = attachDefaultWorkspaceInBatch(batch, ownerId, workspaceExists);
    batch.set(doc(db, 'workspaces', ownerId, 'expenses', id), {
      ownerId,
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await commitWrite(batch.commit());
    return { record: { id, ownerId, ...payload }, createdProfile };
  } catch (error) {
    handleFirestoreError(error, editId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

// ----- Inventory -----
function ensureSupplierInBatch(
  batch: ReturnType<typeof writeBatch>,
  ownerId: string,
  rawName: string,
  category: string,
  sourceNote: string,
  currentSuppliers: SupplierRecord[]
): SupplierRecord[] {
  const cleanName = clipStr(rawName || '', LIMITS.name);
  if (!cleanName) return currentSuppliers;
  const key = cleanName.toLowerCase();
  if (currentSuppliers.some((s) => s.name.trim().toLowerCase() === key)) {
    return currentSuppliers;
  }
  const id = makeSafeId('sup');
  const code = nextUniqueCode(
    currentSuppliers.map((s) => s.code),
    'SUP-',
    1,
    3
  );
  const record: SupplierRecord = {
    id,
    ownerId,
    code,
    name: cleanName,
    contactPerson: '',
    email: '',
    phone: '',
    location: '',
    category: clipStr(category || '', LIMITS.category),
    status: 'Active',
    notes: clipStr(sourceNote, LIMITS.notes),
  };
  const { id: _ignoredId, ...data } = record;
  void _ignoredId;
  batch.set(doc(db, 'workspaces', ownerId, 'suppliers', id), {
    ...data,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return [...currentSuppliers, record];
}

export async function upsertInventory(
  ownerId: string,
  hasExistingProfile: boolean,
  input: Omit<InventoryItem, 'id' | 'ownerId' | 'stockValue' | 'status' | 'createdAt' | 'updatedAt'>,
  editId?: string,
  currentSuppliers: SupplierRecord[] = [],
  existingSkus?: string[]
): Promise<{
  record: InventoryItem;
  createdProfile: BusinessProfile | null;
  suppliers: SupplierRecord[];
}> {
  const id = editId || makeSafeId('inv');
  const path = `workspaces/${ownerId}/inventory/${id}`;
  const quantity = clampNum(input.quantity, 0, 100000000);
  const reorderLevel = clampNum(input.reorderLevel, 0, 100000000);
  const unitCost = round2(clampNum(input.unitCost, 0, 100000000));
  const sellingPrice = round2(clampNum(input.sellingPrice, 0, 100000000));
  const stockValue = round2(clampNum(quantity * unitCost, 0, 1000000000));
  const status = deriveInventoryStatus(quantity, reorderLevel);
  const resolvedSku = existingSkus
    ? ensureUniqueManualCode(input.sku, existingSkus, 'GRN-', 101, 3)
    : clipStr(input.sku, LIMITS.code) || 'GRN-101';

  const payload = {
    sku: resolvedSku,
    name: clipStr(input.name, LIMITS.name) || 'Inventory Item',
    category: clipStr(input.category, LIMITS.category) || 'Dry Grains',
    supplier: clipStr(input.supplier || '', LIMITS.name),
    unit: clipStr(input.unit, LIMITS.unit) || 'Units',
    quantity,
    reorderLevel,
    unitCost,
    sellingPrice,
    stockValue,
    location: clipStr(input.location || '', LIMITS.location),
    status,
    notes: clipStr(input.notes || '', LIMITS.notes),
  };

  try {
    const workspaceExists = editId ? true : await resolveWorkspaceExists(ownerId, hasExistingProfile);
    const batch = writeBatch(db);
    let createdProfile: BusinessProfile | null = null;
    if (editId) {
      batch.update(doc(db, 'workspaces', ownerId, 'inventory', id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      createdProfile = attachDefaultWorkspaceInBatch(batch, ownerId, workspaceExists);
      batch.set(doc(db, 'workspaces', ownerId, 'inventory', id), {
        ownerId,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const nextSuppliers = ensureSupplierInBatch(
      batch,
      ownerId,
      payload.supplier,
      payload.category,
      `Auto-added from Inventory (${payload.sku})`,
      currentSuppliers
    );
    await commitWrite(batch.commit());
    return {
      record: { id, ownerId, ...payload },
      createdProfile,
      suppliers: nextSuppliers,
    };
  } catch (error) {
    handleFirestoreError(error, editId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

// ----- Customers -----
export async function upsertCustomer(
  ownerId: string,
  hasExistingProfile: boolean,
  input: Omit<CustomerRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  editId?: string,
  existingCodes?: string[]
): Promise<{ record: CustomerRecord; createdProfile: BusinessProfile | null }> {
  const id = editId || makeSafeId('cust');
  const path = `workspaces/${ownerId}/customers/${id}`;
  const resolvedCode = existingCodes
    ? ensureUniqueManualCode(input.code, existingCodes, 'CUS-', 1, 3)
    : clipStr(input.code, LIMITS.code) || 'CUS-001';
  const payload = {
    code: resolvedCode,
    name: clipStr(input.name, LIMITS.name) || 'Customer',
    company: clipStr(input.company || '', LIMITS.name),
    email: clipStr(input.email || '', LIMITS.email),
    phone: clipStr(input.phone || '', LIMITS.phone),
    location: clipStr(input.location || '', LIMITS.location),
    segment: input.segment,
    status: input.status,
    notes: clipStr(input.notes || '', LIMITS.notes),
    ...(input.marketingSource !== undefined ? { marketingSource: clipStr(input.marketingSource || '', 80) } : {}),
    ...(typeof input.marketingOptIn === 'boolean' ? { marketingOptIn: input.marketingOptIn } : {}),
    ...(input.marketingOptInDate !== undefined ? { marketingOptInDate: clipStr(input.marketingOptInDate || '', 20) } : {}),
    ...(input.marketingOptOutDate !== undefined ? { marketingOptOutDate: clipStr(input.marketingOptOutDate || '', 20) } : {}),
  };

  try {
    if (editId) {
      await commitWrite(
        updateDoc(doc(db, 'workspaces', ownerId, 'customers', id), {
          ...payload,
          updatedAt: serverTimestamp(),
        }),
        'customer'
      );
      return { record: { id, ownerId, ...payload }, createdProfile: null };
    }
    const workspaceExists = await resolveWorkspaceExists(ownerId, hasExistingProfile);
    const batch = writeBatch(db);
    const createdProfile = attachDefaultWorkspaceInBatch(batch, ownerId, workspaceExists);
    batch.set(doc(db, 'workspaces', ownerId, 'customers', id), {
      ownerId,
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await commitWrite(batch.commit());
    return { record: { id, ownerId, ...payload }, createdProfile };
  } catch (error) {
    handleFirestoreError(error, editId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

// ----- Staff & Payroll -----
export async function upsertStaff(
  ownerId: string,
  hasExistingProfile: boolean,
  input: Omit<StaffRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  editId?: string,
  existingEmployeeCodes?: string[]
): Promise<{ record: StaffRecord; createdProfile: BusinessProfile | null }> {
  const id = editId || makeSafeId('stf');
  const path = `workspaces/${ownerId}/staff/${id}`;
  const resolvedEmpCode = existingEmployeeCodes
    ? ensureUniqueManualCode(input.employeeCode, existingEmployeeCodes, 'EMP-', 1, 2)
    : clipStr(input.employeeCode, LIMITS.code) || 'EMP-01';
  const payload = {
    employeeCode: resolvedEmpCode,
    fullName: clipStr(input.fullName, LIMITS.name) || 'Staff Member',
    role: clipStr(input.role, LIMITS.role) || 'Staff',
    department: clipStr(input.department, LIMITS.category) || 'Operations',
    email: clipStr(input.email || '', LIMITS.email),
    phone: clipStr(input.phone || '', LIMITS.phone),
    payRate: round2(clampNum(input.payRate, 0, 100000000)),
    payFrequency: input.payFrequency,
    startDate: clipStr(input.startDate || '', LIMITS.date),
    status: input.status,
    notes: clipStr(input.notes || '', LIMITS.notes),
  };

  try {
    if (editId) {
      await commitWrite(
        updateDoc(doc(db, 'workspaces', ownerId, 'staff', id), {
          ...payload,
          updatedAt: serverTimestamp(),
        }),
        'staff record'
      );
      return { record: { id, ownerId, ...payload }, createdProfile: null };
    }
    const workspaceExists = await resolveWorkspaceExists(ownerId, hasExistingProfile);
    const batch = writeBatch(db);
    const createdProfile = attachDefaultWorkspaceInBatch(batch, ownerId, workspaceExists);
    batch.set(doc(db, 'workspaces', ownerId, 'staff', id), {
      ownerId,
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await commitWrite(batch.commit());
    return { record: { id, ownerId, ...payload }, createdProfile };
  } catch (error) {
    handleFirestoreError(error, editId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

// ----- Stock Purchases (Directly Linked to Inventory & Stock) -----
export async function upsertPurchase(
  ownerId: string,
  hasExistingProfile: boolean,
  input: Omit<PurchaseRecord, 'id' | 'ownerId' | 'totalCost' | 'createdAt' | 'updatedAt'>,
  currentInventory: InventoryItem[],
  previousPurchase?: PurchaseRecord,
  currentSales: SaleRecord[] = [],
  currentPurchases: PurchaseRecord[] = [],
  currentSuppliers: SupplierRecord[] = []
): Promise<{
  record: PurchaseRecord;
  updatedInventory: InventoryItem[];
  updatedPurchases: PurchaseRecord[];
  updatedSales: SaleRecord[];
  suppliers: SupplierRecord[];
  createdProfile: BusinessProfile | null;
}> {
  const editId = previousPurchase?.id;
  const id = editId || makeSafeId('pur');
  const path = `workspaces/${ownerId}/purchases/${id}`;

  const quantity = clampNum(input.quantity, 0, 100000000);
  const unitCost = round2(clampNum(input.unitCost, 0, 100000000));
  const totalCost = round2(clampNum(quantity * unitCost, 0, 1000000000));
  const otherPurchaseNos = currentPurchases
    .filter((p) => p.id !== editId)
    .map((p) => p.purchaseNo);
  const resolvedPurchaseNo = ensureUniqueManualCode(
    input.purchaseNo,
    otherPurchaseNos,
    'PO-',
    3001,
    4
  );

  const payload = {
    purchaseNo: resolvedPurchaseNo,
    date: clipStr(input.date, LIMITS.date) || todayISO(),
    supplier: clipStr(input.supplier, LIMITS.name) || 'Supplier',
    itemId: clipStr(input.itemId, 128),
    sku: clipStr(input.sku, LIMITS.code),
    itemName: clipStr(input.itemName, LIMITS.name) || 'Inventory Item',
    category: clipStr(input.category, LIMITS.category) || 'Dry Grains',
    unit: clipStr(input.unit, LIMITS.unit) || 'Kg',
    quantity,
    unitCost,
    totalCost,
    paymentMethod: input.paymentMethod,
    status: input.status,
    notes: clipStr(input.notes || '', LIMITS.notes),
  };

  try {
    const workspaceExists = editId ? true : await resolveWorkspaceExists(ownerId, hasExistingProfile);
    const batch = writeBatch(db);
    let createdProfile: BusinessProfile | null = null;
    if (!editId) {
      createdProfile = attachDefaultWorkspaceInBatch(batch, ownerId, workspaceExists);
      batch.set(doc(db, 'workspaces', ownerId, 'purchases', id), {
        ownerId,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(doc(db, 'workspaces', ownerId, 'purchases', id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }

    // Calculate atomic inventory adjustments for previous & new linked items
    const nextInvMap = new Map(currentInventory.map((item) => [item.id, item]));
    const qtyDeltas = new Map<string, number>();

    const prevEff = previousPurchase && previousPurchase.status === 'Received' ? previousPurchase.quantity : 0;
    const nextEff = payload.status === 'Received' ? payload.quantity : 0;

    if (previousPurchase && prevEff > 0 && previousPurchase.itemId) {
      qtyDeltas.set(previousPurchase.itemId, (qtyDeltas.get(previousPurchase.itemId) || 0) - prevEff);
    }

    if (nextEff > 0 && payload.itemId) {
      qtyDeltas.set(payload.itemId, (qtyDeltas.get(payload.itemId) || 0) + nextEff);
    }

    const targetItemBefore = payload.itemId ? nextInvMap.get(payload.itemId) : undefined;
    const targetIds = new Set<string>(qtyDeltas.keys());
    if (payload.itemId && targetItemBefore) {
      targetIds.add(payload.itemId);
    }

    let syncedOldNameKey = '';
    let syncedOldSkuKey = '';
    let syncedNewMeta: { name: string; category: string; unit: string; sku: string } | null = null;

    for (const targetId of targetIds) {
      const existingItem = nextInvMap.get(targetId);
      if (!existingItem) continue;

      const qtyDelta = qtyDeltas.get(targetId) || 0;
      const isTargetItem = targetId === payload.itemId;

      const updatedQty = round2(clampNum(existingItem.quantity + qtyDelta, 0, 100000000));

      // Sync Unit Cost on Received purchases only when creating, changing status to Received, or explicitly editing unitCost
      const costChanged =
        !previousPurchase ||
        previousPurchase.status !== 'Received' ||
        previousPurchase.itemId !== payload.itemId ||
        payload.unitCost !== previousPurchase.unitCost;
      const shouldSyncCost = isTargetItem && payload.status === 'Received' && payload.unitCost > 0 && costChanged;
      const updatedCost = shouldSyncCost ? payload.unitCost : existingItem.unitCost;

      // Sync Supplier on edit when changed or when inventory supplier is blank
      const supplierEdited =
        isTargetItem &&
        Boolean(payload.supplier) &&
        (!existingItem.supplier ||
          (Boolean(previousPurchase) && payload.supplier !== previousPurchase?.supplier));
      const updatedSupplier = supplierEdited ? payload.supplier : existingItem.supplier;

      // Sync Item Name / Category / Unit back to the linked Inventory item when changed
      const updatedName = isTargetItem && payload.itemName ? payload.itemName : existingItem.name;
      const updatedCategory =
        isTargetItem && payload.category ? payload.category : existingItem.category;
      const updatedUnit = isTargetItem && payload.unit ? payload.unit : existingItem.unit;

      const updatedStockValue = round2(clampNum(updatedQty * updatedCost, 0, 1000000000));
      const updatedStatus = deriveInventoryStatus(updatedQty, existingItem.reorderLevel);

      const changed =
        updatedQty !== existingItem.quantity ||
        updatedCost !== existingItem.unitCost ||
        updatedSupplier !== existingItem.supplier ||
        updatedName !== existingItem.name ||
        updatedCategory !== existingItem.category ||
        updatedUnit !== existingItem.unit ||
        updatedStockValue !== existingItem.stockValue ||
        updatedStatus !== existingItem.status;

      if (!changed) continue;

      batch.update(doc(db, 'workspaces', ownerId, 'inventory', targetId), {
        name: updatedName,
        category: updatedCategory,
        unit: updatedUnit,
        quantity: updatedQty,
        unitCost: updatedCost,
        supplier: updatedSupplier,
        stockValue: updatedStockValue,
        status: updatedStatus,
        updatedAt: serverTimestamp(),
      });

      nextInvMap.set(targetId, {
        ...existingItem,
        name: updatedName,
        category: updatedCategory,
        unit: updatedUnit,
        quantity: updatedQty,
        unitCost: updatedCost,
        supplier: updatedSupplier,
        stockValue: updatedStockValue,
        status: updatedStatus,
      });

      if (
        isTargetItem &&
        (updatedName !== existingItem.name ||
          updatedCategory !== existingItem.category ||
          updatedUnit !== existingItem.unit)
      ) {
        syncedOldNameKey = existingItem.name.trim().toLowerCase();
        syncedOldSkuKey = (existingItem.sku || '').trim().toLowerCase();
        syncedNewMeta = {
          name: updatedName,
          category: updatedCategory,
          unit: updatedUnit,
          sku: existingItem.sku,
        };
      }
    }

    const savedRecord: PurchaseRecord = { id, ownerId, ...payload };

    // Keep sibling Stock Purchases linked to the edited inventory item in sync
    const syncSiblingPurchase = (p: PurchaseRecord): PurchaseRecord => {
      if (!syncedNewMeta) return p;
      const isSibling =
        p.itemId === payload.itemId ||
        (syncedOldSkuKey && (p.sku || '').trim().toLowerCase() === syncedOldSkuKey);
      if (!isSibling) return p;
      const needsSync =
        p.itemName !== syncedNewMeta.name ||
        p.category !== syncedNewMeta.category ||
        p.unit !== syncedNewMeta.unit;
      if (!needsSync) return p;
      batch.update(doc(db, 'workspaces', ownerId, 'purchases', p.id), {
        itemName: syncedNewMeta.name,
        category: syncedNewMeta.category,
        unit: syncedNewMeta.unit,
        updatedAt: serverTimestamp(),
      });
      return {
        ...p,
        itemName: syncedNewMeta.name,
        category: syncedNewMeta.category,
        unit: syncedNewMeta.unit,
      };
    };
    const updatedPurchases: PurchaseRecord[] = editId
      ? currentPurchases.map((p) => (p.id === id ? savedRecord : syncSiblingPurchase(p)))
      : [savedRecord, ...currentPurchases.map(syncSiblingPurchase)];

    // Keep matching Sales itemDescription in sync when linked Inventory item is renamed
    const updatedSales =
      syncedNewMeta && targetItemBefore && syncedNewMeta.name !== targetItemBefore.name
        ? currentSales.map((s) => {
            const descKey = (s.itemDescription || '').trim().toLowerCase();
            if (!descKey || (descKey !== syncedOldNameKey && (!syncedOldSkuKey || descKey !== syncedOldSkuKey))) {
              return s;
            }
            batch.update(doc(db, 'workspaces', ownerId, 'sales', s.id), {
              itemDescription: syncedNewMeta!.name,
              updatedAt: serverTimestamp(),
            });
            return { ...s, itemDescription: syncedNewMeta!.name };
          })
        : currentSales;

    const nextSuppliers = ensureSupplierInBatch(
      batch,
      ownerId,
      payload.supplier,
      payload.category,
      `Auto-added from Stock Purchase (${payload.purchaseNo})`,
      currentSuppliers
    );

    await commitWrite(batch.commit());
    return {
      record: savedRecord,
      updatedInventory: Array.from(nextInvMap.values()),
      updatedPurchases,
      updatedSales,
      suppliers: nextSuppliers,
      createdProfile,
    };
  } catch (error) {
    handleFirestoreError(error, editId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deletePurchase(
  ownerId: string,
  purchase: PurchaseRecord,
  currentInventory: InventoryItem[]
): Promise<InventoryItem[]> {
  const path = `workspaces/${ownerId}/purchases/${purchase.id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'workspaces', ownerId, 'purchases', purchase.id));

    const nextInvMap = new Map(currentInventory.map((item) => [item.id, item]));
    if (purchase.status === 'Received' && purchase.quantity > 0 && purchase.itemId) {
      const existingItem = nextInvMap.get(purchase.itemId);
      if (existingItem) {
        const updatedQty = round2(Math.max(0, existingItem.quantity - purchase.quantity));
        const updatedStockValue = round2(updatedQty * existingItem.unitCost);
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
      }
    }

    await commitWrite(batch.commit());
    return Array.from(nextInvMap.values());
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface StockPurchaseSyncChange {
  itemId: string;
  sku: string;
  name: string;
  unit: string;
  previousQty: number;
  newQty: number;
}

export async function syncInventoryStockToPurchases(
  ownerId: string,
  currentInventory: InventoryItem[],
  currentPurchases: PurchaseRecord[],
  targetItemIds?: string[]
): Promise<{
  updatedInventory: InventoryItem[];
  syncedCount: number;
  changes: StockPurchaseSyncChange[];
}> {
  const path = `workspaces/${ownerId}/inventory`;
  const purchasedMap = computePurchasedQtyMap(currentInventory, currentPurchases);
  const targetSet = targetItemIds && targetItemIds.length > 0 ? new Set(targetItemIds) : null;

  const changes: StockPurchaseSyncChange[] = [];
  const nextInventory: InventoryItem[] = [];

  try {
    const batch = writeBatch(db);
    for (const item of currentInventory) {
      if (targetSet && !targetSet.has(item.id)) {
        nextInventory.push(item);
        continue;
      }
      const summary = purchasedMap.get(item.id);
      if (!summary || summary.receivedCount === 0) {
        nextInventory.push(item);
        continue;
      }
      const currentQty = round2(Number(item.quantity) || 0);
      const exactQty = round2(clampNum(summary.receivedQty, 0, 100000000));
      if (currentQty === exactQty) {
        nextInventory.push(item);
        continue;
      }

      const updatedStockValue = round2(clampNum(exactQty * item.unitCost, 0, 1000000000));
      const updatedStatus = deriveInventoryStatus(exactQty, item.reorderLevel);

      batch.update(doc(db, 'workspaces', ownerId, 'inventory', item.id), {
        quantity: exactQty,
        stockValue: updatedStockValue,
        status: updatedStatus,
        updatedAt: serverTimestamp(),
      });

      nextInventory.push({
        ...item,
        quantity: exactQty,
        stockValue: updatedStockValue,
        status: updatedStatus,
      });
      changes.push({
        itemId: item.id,
        sku: item.sku,
        name: item.name,
        unit: item.unit,
        previousQty: currentQty,
        newQty: exactQty,
      });
    }

    if (changes.length > 0) {
      await commitWrite(batch.commit());
    }

    return {
      updatedInventory: nextInventory,
      syncedCount: changes.length,
      changes,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adjustInventoryStockLevels(
  ownerId: string,
  item: InventoryItem,
  newStockedQty: number,
  newPurchasedQty: number,
  syncPurchases: boolean,
  currentPurchases: PurchaseRecord[]
): Promise<{
  updatedItem: InventoryItem;
  updatedPurchases: PurchaseRecord[];
  purchaseAdjusted: boolean;
}> {
  const path = `workspaces/${ownerId}/inventory/${item.id}`;
  const cleanStocked = round2(clampNum(newStockedQty, 0, 100000000));
  const cleanPurchased = round2(clampNum(newPurchasedQty, 0, 100000000));
  const updatedStockValue = round2(clampNum(cleanStocked * item.unitCost, 0, 1000000000));
  const updatedStatus = deriveInventoryStatus(cleanStocked, item.reorderLevel);

  const skuKey = (item.sku || '').trim().toLowerCase();
  const nameKey = (item.name || '').trim().toLowerCase();

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', ownerId, 'inventory', item.id), {
      quantity: cleanStocked,
      stockValue: updatedStockValue,
      status: updatedStatus,
      updatedAt: serverTimestamp(),
    });

    const updatedItem: InventoryItem = {
      ...item,
      quantity: cleanStocked,
      stockValue: updatedStockValue,
      status: updatedStatus,
    };

    let updatedPurchases = currentPurchases;
    let purchaseAdjusted = false;

    if (syncPurchases) {
      const currentMap = computePurchasedQtyMap([item], currentPurchases);
      const currentReceived = round2(currentMap.get(item.id)?.receivedQty ?? 0);
      const diff = round2(cleanPurchased - currentReceived);

      if (diff !== 0) {
        purchaseAdjusted = true;
        const matchedIndices: number[] = [];
        currentPurchases.forEach((p, idx) => {
          if (p.status !== 'Received') return;
          const matchesId = Boolean(p.itemId && p.itemId === item.id);
          const matchesSku = Boolean(!matchesId && skuKey && (p.sku || '').trim().toLowerCase() === skuKey);
          const matchesName = Boolean(
            !matchesId && !matchesSku && nameKey && (p.itemName || '').trim().toLowerCase() === nameKey
          );
          if (matchesId || matchesSku || matchesName) {
            matchedIndices.push(idx);
          }
        });

        if (matchedIndices.length === 0 && cleanPurchased > 0) {
          const id = makeSafeId('pur');
          const purchaseNo = nextUniqueCode(
            currentPurchases.map((p) => p.purchaseNo),
            'PO-',
            3001,
            4
          );
          const safeUnitCost = round2(clampNum(item.unitCost, 0, 100000000));
          const newPo: PurchaseRecord = {
            id,
            ownerId,
            purchaseNo,
            date: todayISO(),
            supplier: clipStr(item.supplier, LIMITS.name) || 'Opening / Adjustment',
            itemId: clipStr(item.id, 128),
            sku: clipStr(item.sku, LIMITS.code) || 'SKU-001',
            itemName: clipStr(item.name, LIMITS.name) || 'Inventory Item',
            category: clipStr(item.category, LIMITS.category) || 'Dry Grains',
            unit: clipStr(item.unit, LIMITS.unit) || 'Units',
            quantity: cleanPurchased,
            unitCost: safeUnitCost,
            totalCost: round2(clampNum(cleanPurchased * safeUnitCost, 0, 1000000000)),
            paymentMethod: 'Cash',
            status: 'Received',
            notes: clipStr(
              `Stock purchase reconciliation from Inventory (${item.sku})`,
              LIMITS.notes
            ),
          };
          const { id: _ignored, ...poData } = newPo;
          void _ignored;
          batch.set(doc(db, 'workspaces', ownerId, 'purchases', id), {
            ...poData,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          updatedPurchases = [newPo, ...currentPurchases];
        } else if (matchedIndices.length > 0) {
          // Sort matched indices newest date first
          matchedIndices.sort((a, b) =>
            (currentPurchases[b].date || '').localeCompare(currentPurchases[a].date || '')
          );
          const nextList = [...currentPurchases];
          if (diff > 0) {
            const idx = matchedIndices[0];
            const target = nextList[idx];
            const nextQty = round2(clampNum(target.quantity + diff, 0, 100000000));
            const nextTotal = round2(clampNum(nextQty * target.unitCost, 0, 1000000000));
            batch.update(doc(db, 'workspaces', ownerId, 'purchases', target.id), {
              quantity: nextQty,
              totalCost: nextTotal,
              updatedAt: serverTimestamp(),
            });
            nextList[idx] = { ...target, quantity: nextQty, totalCost: nextTotal };
          } else {
            let remainingToRemove = Math.abs(diff);
            for (const idx of matchedIndices) {
              if (remainingToRemove <= 0) break;
              const target = nextList[idx];
              const deduct = Math.min(target.quantity, remainingToRemove);
              const nextQty = round2(clampNum(target.quantity - deduct, 0, 100000000));
              const nextTotal = round2(clampNum(nextQty * target.unitCost, 0, 1000000000));
              batch.update(doc(db, 'workspaces', ownerId, 'purchases', target.id), {
                quantity: nextQty,
                totalCost: nextTotal,
                updatedAt: serverTimestamp(),
              });
              nextList[idx] = { ...target, quantity: nextQty, totalCost: nextTotal };
              remainingToRemove = round2(remainingToRemove - deduct);
            }
          }
          updatedPurchases = nextList;
        }
      }
    }

    await commitWrite(batch.commit());
    return { updatedItem, updatedPurchases, purchaseAdjusted };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteInventoryAndRenumber(
  ownerId: string,
  deleteId: string,
  currentInventory: InventoryItem[],
  currentPurchases: PurchaseRecord[]
): Promise<{ inventory: InventoryItem[]; purchases: PurchaseRecord[] }> {
  const path = `workspaces/${ownerId}/inventory/${deleteId}`;
  try {
    const remaining = currentInventory.filter((item) => item.id !== deleteId);
    const { ordered, changed, skuById } = computeRenumberedInventory(
      remaining,
      'GRN-',
      101,
      3
    );

    const batch = writeBatch(db);
    batch.delete(doc(db, 'workspaces', ownerId, 'inventory', deleteId));

    for (const c of changed) {
      batch.update(doc(db, 'workspaces', ownerId, 'inventory', c.item.id), {
        sku: c.newSku,
        updatedAt: serverTimestamp(),
      });
    }

    const updatedPurchases = currentPurchases.map((p) => {
      if (!p.itemId) return p;
      const mappedSku = skuById.get(p.itemId);
      if (mappedSku && mappedSku !== p.sku) {
        batch.update(doc(db, 'workspaces', ownerId, 'purchases', p.id), {
          sku: mappedSku,
          updatedAt: serverTimestamp(),
        });
        return { ...p, sku: mappedSku };
      }
      return p;
    });

    await commitWrite(batch.commit());
    return { inventory: ordered, purchases: updatedPurchases };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateInventoryAndSyncLinks(
  ownerId: string,
  editId: string,
  input: Omit<InventoryItem, 'id' | 'ownerId' | 'stockValue' | 'status' | 'createdAt' | 'updatedAt'>,
  previousItem: InventoryItem,
  currentPurchases: PurchaseRecord[],
  currentSales: SaleRecord[],
  currentSuppliers: SupplierRecord[] = []
): Promise<{
  record: InventoryItem;
  purchases: PurchaseRecord[];
  sales: SaleRecord[];
  suppliers: SupplierRecord[];
}> {
  const path = `workspaces/${ownerId}/inventory/${editId}`;
  const quantity = clampNum(input.quantity, 0, 100000000);
  const reorderLevel = clampNum(input.reorderLevel, 0, 100000000);
  const unitCost = round2(clampNum(input.unitCost, 0, 100000000));
  const sellingPrice = round2(clampNum(input.sellingPrice, 0, 100000000));
  const stockValue = round2(quantity * unitCost);
  const status = deriveInventoryStatus(quantity, reorderLevel);

  const payload = {
    sku: clipStr(input.sku, LIMITS.code) || 'SKU-001',
    name: clipStr(input.name, LIMITS.name),
    category: clipStr(input.category, LIMITS.category),
    supplier: clipStr(input.supplier || '', LIMITS.name),
    unit: clipStr(input.unit, LIMITS.unit) || 'Units',
    quantity,
    reorderLevel,
    unitCost,
    sellingPrice,
    stockValue,
    location: clipStr(input.location || '', LIMITS.location),
    status,
    notes: clipStr(input.notes || '', LIMITS.notes),
  };

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', ownerId, 'inventory', editId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });

    const oldNameKey = previousItem.name.trim().toLowerCase();
    const oldSkuKey = (previousItem.sku || '').trim().toLowerCase();

    const updatedPurchases = currentPurchases.map((p) => {
      const isLinked =
        p.itemId === editId ||
        (oldSkuKey && (p.sku || '').trim().toLowerCase() === oldSkuKey);
      if (!isLinked) return p;
      const changed =
        p.sku !== payload.sku ||
        p.itemName !== payload.name ||
        p.category !== payload.category ||
        p.unit !== payload.unit;
      if (!changed) return p;
      batch.update(doc(db, 'workspaces', ownerId, 'purchases', p.id), {
        sku: payload.sku,
        itemName: payload.name,
        category: payload.category,
        unit: payload.unit,
        updatedAt: serverTimestamp(),
      });
      return {
        ...p,
        sku: payload.sku,
        itemName: payload.name,
        category: payload.category,
        unit: payload.unit,
      };
    });

    const updatedSales = currentSales.map((s) => {
      if (previousItem.name === payload.name) return s;
      const descKey = (s.itemDescription || '').trim().toLowerCase();
      if (!descKey || (descKey !== oldNameKey && (!oldSkuKey || descKey !== oldSkuKey))) {
        return s;
      }
      batch.update(doc(db, 'workspaces', ownerId, 'sales', s.id), {
        itemDescription: payload.name,
        updatedAt: serverTimestamp(),
      });
      return { ...s, itemDescription: payload.name };
    });

    const nextSuppliers = ensureSupplierInBatch(
      batch,
      ownerId,
      payload.supplier,
      payload.category,
      `Auto-added from Inventory (${payload.sku})`,
      currentSuppliers
    );

    await commitWrite(batch.commit());
    return {
      record: { id: editId, ownerId, ...payload },
      purchases: updatedPurchases,
      sales: updatedSales,
      suppliers: nextSuppliers,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCustomerAndSyncLinks(
  ownerId: string,
  editId: string,
  input: Omit<CustomerRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  previousCustomer: CustomerRecord,
  currentSales: SaleRecord[],
  currentCredits: CustomerCreditRecord[],
  currentPosReceipts: PosReceipt[] = []
): Promise<{
  record: CustomerRecord;
  sales: SaleRecord[];
  customerCredits: CustomerCreditRecord[];
  posReceipts: PosReceipt[];
}> {
  const path = `workspaces/${ownerId}/customers/${editId}`;
  const payload = {
    code: clipStr(input.code, LIMITS.code) || 'CUS-001',
    name: clipStr(input.name, LIMITS.name),
    company: clipStr(input.company || '', LIMITS.name),
    email: clipStr(input.email || '', LIMITS.email),
    phone: clipStr(input.phone || '', LIMITS.phone),
    location: clipStr(input.location || '', LIMITS.location),
    segment: input.segment,
    status: input.status,
    notes: clipStr(input.notes || '', LIMITS.notes),
    ...(input.marketingSource !== undefined ? { marketingSource: clipStr(input.marketingSource || '', 80) } : {}),
    ...(typeof input.marketingOptIn === 'boolean' ? { marketingOptIn: input.marketingOptIn } : {}),
    ...(input.marketingOptInDate !== undefined ? { marketingOptInDate: clipStr(input.marketingOptInDate || '', 20) } : {}),
    ...(input.marketingOptOutDate !== undefined ? { marketingOptOutDate: clipStr(input.marketingOptOutDate || '', 20) } : {}),
  };

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', ownerId, 'customers', editId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });

    const oldLabel = (previousCustomer.company || previousCustomer.name).trim();
    const newLabel = (payload.company || payload.name).trim();
    const oldLabelKey = oldLabel.toLowerCase();
    const oldNameKey = previousCustomer.name.trim().toLowerCase();

    const updatedSales = currentSales.map((s) => {
      if (!newLabel || oldLabel === newLabel) return s;
      const saleCustKey = (s.customerName || '').trim().toLowerCase();
      if (!saleCustKey || (saleCustKey !== oldLabelKey && saleCustKey !== oldNameKey)) {
        return s;
      }
      batch.update(doc(db, 'workspaces', ownerId, 'sales', s.id), {
        customerName: newLabel,
        updatedAt: serverTimestamp(),
      });
      return { ...s, customerName: newLabel };
    });

    const updatedCredits = currentCredits.map((c) => {
      const credCustKey = (c.customerName || '').trim().toLowerCase();
      if (!credCustKey || (credCustKey !== oldLabelKey && credCustKey !== oldNameKey)) {
        return c;
      }
      const nextName = newLabel || c.customerName;
      const nextPhone = payload.phone || c.customerPhone;
      if (nextName === c.customerName && nextPhone === c.customerPhone) return c;
      batch.update(doc(db, 'workspaces', ownerId, 'customer_credits', c.id), {
        customerName: nextName,
        customerPhone: nextPhone,
        updatedAt: serverTimestamp(),
      });
      return { ...c, customerName: nextName, customerPhone: nextPhone };
    });

    const updatedPosReceipts = currentPosReceipts.map((r) => {
      if (!newLabel || oldLabel === newLabel) return r;
      const recCustKey = (r.customerName || '').trim().toLowerCase();
      if (!recCustKey || (recCustKey !== oldLabelKey && recCustKey !== oldNameKey)) {
        return r;
      }
      batch.update(doc(db, 'workspaces', ownerId, 'pos_receipts', r.id), {
        customerName: newLabel,
        updatedAt: serverTimestamp(),
      });
      return { ...r, customerName: newLabel };
    });

    await commitWrite(batch.commit());
    return {
      record: { id: editId, ownerId, ...payload },
      sales: updatedSales,
      customerCredits: updatedCredits,
      posReceipts: updatedPosReceipts,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ----- Suppliers Directory (Auto-synced from Stock Purchases & Inventory) -----
export async function upsertSupplier(
  ownerId: string,
  hasExistingProfile: boolean,
  input: Omit<SupplierRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  editId?: string,
  existingCodes?: string[]
): Promise<{ record: SupplierRecord; createdProfile: BusinessProfile | null }> {
  const id = editId || makeSafeId('sup');
  const path = `workspaces/${ownerId}/suppliers/${id}`;
  const resolvedCode = existingCodes
    ? ensureUniqueManualCode(input.code, existingCodes, 'SUP-', 1, 3)
    : clipStr(input.code, LIMITS.code) || 'SUP-001';
  const payload = {
    code: resolvedCode,
    name: clipStr(input.name, LIMITS.name) || 'Supplier',
    contactPerson: clipStr(input.contactPerson || '', LIMITS.name),
    email: clipStr(input.email || '', LIMITS.email),
    phone: clipStr(input.phone || '', LIMITS.phone),
    location: clipStr(input.location || '', LIMITS.location),
    category: clipStr(input.category || '', LIMITS.category),
    status: input.status,
    notes: clipStr(input.notes || '', LIMITS.notes),
  };

  try {
    if (editId) {
      await commitWrite(
        updateDoc(doc(db, 'workspaces', ownerId, 'suppliers', id), {
          ...payload,
          updatedAt: serverTimestamp(),
        }),
        'supplier'
      );
      return { record: { id, ownerId, ...payload }, createdProfile: null };
    }
    const workspaceExists = await resolveWorkspaceExists(ownerId, hasExistingProfile);
    const batch = writeBatch(db);
    const createdProfile = attachDefaultWorkspaceInBatch(batch, ownerId, workspaceExists);
    batch.set(doc(db, 'workspaces', ownerId, 'suppliers', id), {
      ownerId,
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await commitWrite(batch.commit());
    return { record: { id, ownerId, ...payload }, createdProfile };
  } catch (error) {
    handleFirestoreError(error, editId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function updateSupplierAndSyncLinks(
  ownerId: string,
  editId: string,
  input: Omit<SupplierRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  previousSupplier: SupplierRecord,
  currentPurchases: PurchaseRecord[],
  currentInventory: InventoryItem[]
): Promise<{
  record: SupplierRecord;
  purchases: PurchaseRecord[];
  inventory: InventoryItem[];
}> {
  const path = `workspaces/${ownerId}/suppliers/${editId}`;
  const payload = {
    code: clipStr(input.code, LIMITS.code) || 'SUP-001',
    name: clipStr(input.name, LIMITS.name),
    contactPerson: clipStr(input.contactPerson || '', LIMITS.name),
    email: clipStr(input.email || '', LIMITS.email),
    phone: clipStr(input.phone || '', LIMITS.phone),
    location: clipStr(input.location || '', LIMITS.location),
    category: clipStr(input.category || '', LIMITS.category),
    status: input.status,
    notes: clipStr(input.notes || '', LIMITS.notes),
  };

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', ownerId, 'suppliers', editId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });

    const oldNameKey = previousSupplier.name.trim().toLowerCase();
    const renamed = payload.name && previousSupplier.name.trim() !== payload.name;

    const updatedPurchases = currentPurchases.map((p) => {
      if (!renamed) return p;
      if ((p.supplier || '').trim().toLowerCase() !== oldNameKey) return p;
      batch.update(doc(db, 'workspaces', ownerId, 'purchases', p.id), {
        supplier: payload.name,
        updatedAt: serverTimestamp(),
      });
      return { ...p, supplier: payload.name };
    });

    const updatedInventory = currentInventory.map((item) => {
      if (!renamed) return item;
      if ((item.supplier || '').trim().toLowerCase() !== oldNameKey) return item;
      batch.update(doc(db, 'workspaces', ownerId, 'inventory', item.id), {
        supplier: payload.name,
        updatedAt: serverTimestamp(),
      });
      return { ...item, supplier: payload.name };
    });

    await commitWrite(batch.commit());
    return {
      record: { id: editId, ownerId, ...payload },
      purchases: updatedPurchases,
      inventory: updatedInventory,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncSuppliersFromEntries(
  ownerId: string,
  hasExistingProfile: boolean,
  currentSuppliers: SupplierRecord[],
  purchases: PurchaseRecord[],
  inventory: InventoryItem[]
): Promise<{
  suppliers: SupplierRecord[];
  addedCount: number;
  createdProfile: BusinessProfile | null;
}> {
  const path = `workspaces/${ownerId}/suppliers`;
  try {
    const batch = writeBatch(db);
    let nextSuppliers = [...currentSuppliers];
    const startCount = nextSuppliers.length;

    const candidates: { name: string; category: string; note: string }[] = [];
    for (const p of purchases) {
      if (p.supplier?.trim()) {
        candidates.push({
          name: p.supplier.trim(),
          category: p.category || '',
          note: `Synced from Stock Purchases (${p.purchaseNo})`,
        });
      }
    }
    for (const i of inventory) {
      if (i.supplier?.trim()) {
        candidates.push({
          name: i.supplier.trim(),
          category: i.category || '',
          note: `Synced from Inventory (${i.sku})`,
        });
      }
    }

    for (const c of candidates) {
      nextSuppliers = ensureSupplierInBatch(
        batch,
        ownerId,
        c.name,
        c.category,
        c.note,
        nextSuppliers
      );
    }

    const addedCount = nextSuppliers.length - startCount;
    if (addedCount === 0) {
      return { suppliers: currentSuppliers, addedCount: 0, createdProfile: null };
    }
    const workspaceExists = await resolveWorkspaceExists(ownerId, hasExistingProfile);
    const createdProfile = attachDefaultWorkspaceInBatch(batch, ownerId, workspaceExists);
    await commitWrite(batch.commit());
    return { suppliers: nextSuppliers, addedCount, createdProfile };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ----- Real-Time Live Firestore Sync (bounded onSnapshot listeners, zero writes inside snapshot) -----
export function subscribeWorkbook(
  ownerId: string,
  onData: (data: WorkbookData) => void,
  onSyncMeta: (meta: LiveSyncMeta) => void,
  onError: (err: unknown) => void
): () => void {
  let state: WorkbookData = {
    profile: null,
    sales: [],
    purchases: [],
    expenses: [],
    inventory: [],
    customers: [],
    suppliers: [],
    staff: [],
    posReceipts: [],
    posAccounts: [],
    posUsers: [],
    customerCredits: [],
    onlineOrders: [],
    yearCloses: [],
  };

  const readySet = new Set<string>();
  const cacheMap = new Map<string, boolean>();
  const pendingMap = new Map<string, boolean>();
  const totalStreams = 13;
  let initialEmitted = false;
  let updateCount = 0;
  let active = true;

  const emit = (streamKey: string, fromCache: boolean, hasPendingWrites: boolean) => {
    if (!active) return;
    readySet.add(streamKey);
    cacheMap.set(streamKey, fromCache);
    pendingMap.set(streamKey, hasPendingWrites);

    const anyCache = Array.from(cacheMap.values()).some(Boolean);
    const anyPending = Array.from(pendingMap.values()).some(Boolean);

    if (initialEmitted) {
      updateCount += 1;
    } else if (readySet.size >= totalStreams) {
      initialEmitted = true;
    }

    if (initialEmitted) {
      onData({ ...state });
      onSyncMeta({
        connected: true,
        fromCache: anyCache,
        hasPendingWrites: anyPending,
        lastSyncedAt: new Date(),
        updateCount,
      });
    }
  };

  const unsubs: (() => void)[] = [];

  unsubs.push(
    onSnapshot(
      workspaceRef(ownerId),
      (snap) => {
        state = {
          ...state,
          profile: snap.exists() ? (snap.data() as BusinessProfile) : null,
        };
        emit('profile', snap.metadata.fromCache, snap.metadata.hasPendingWrites);
      },
      (err) => {
        if (active) onError(err);
      }
    )
  );

  const watchCol = <T extends { id: string }>(
    key:
      | 'sales'
      | 'purchases'
      | 'expenses'
      | 'inventory'
      | 'customers'
      | 'suppliers'
      | 'staff'
      | 'pos_receipts'
      | 'pos_accounts'
      | 'pos_users'
      | 'customer_credits'
      | 'online_orders',
    maxDocs: number,
    assign: (rows: T[]) => void,
    sortFn?: (a: T, b: T) => number
  ) => {
    const q = query(sheetCollection(ownerId, key), where('ownerId', '==', ownerId), limit(maxDocs));
    unsubs.push(
      onSnapshot(
        q,
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T);
          if (sortFn) rows.sort(sortFn);
          assign(rows);
          emit(key, snap.metadata.fromCache, snap.metadata.hasPendingWrites);
        },
        (err) => {
          if (active) onError(err);
        }
      )
    );
  };

  watchCol<SaleRecord>(
    'sales',
    500,
    (rows) => { state = { ...state, sales: sortSalesByInvoice(rows, 'RCP-') }; }
  );
  watchCol<PurchaseRecord>(
    'purchases',
    500,
    (rows) => { state = { ...state, purchases: rows }; },
    (a, b) => (b.date || '').localeCompare(a.date || '')
  );
  watchCol<ExpenseRecord>(
    'expenses',
    500,
    (rows) => { state = { ...state, expenses: rows }; },
    (a, b) => (b.date || '').localeCompare(a.date || '')
  );
  watchCol<InventoryItem>('inventory', 500, (rows) => {
    state = { ...state, inventory: sortInventoryBySku(rows, 'GRN-') };
  });
  watchCol<CustomerRecord>('customers', 500, (rows) => { state = { ...state, customers: rows }; });
  watchCol<SupplierRecord>(
    'suppliers',
    500,
    (rows) => { state = { ...state, suppliers: rows }; },
    (a, b) => (a.code || '').localeCompare(b.code || '')
  );
  watchCol<StaffRecord>('staff', 200, (rows) => { state = { ...state, staff: rows }; });
  watchCol<PosReceipt>(
    'pos_receipts',
    500,
    (rows) => { state = { ...state, posReceipts: rows }; },
    (a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)
  );
  watchCol<PosAccountEntry>(
    'pos_accounts',
    500,
    (rows) => { state = { ...state, posAccounts: rows }; },
    (a, b) => (b.date || '').localeCompare(a.date || '')
  );
  watchCol<PosUser>('pos_users', 100, (rows) => { state = { ...state, posUsers: rows }; });
  watchCol<CustomerCreditRecord>(
    'customer_credits',
    500,
    (rows) => { state = { ...state, customerCredits: rows }; },
    (a, b) => (b.date || '').localeCompare(a.date || '')
  );
  watchCol<OnlineOrderRecord>(
    'online_orders',
    500,
    (rows) => { state = { ...state, onlineOrders: rows }; },
    (a, b) => (b.date || '').localeCompare(a.date || '')
  );

  // Non-blocking listener for financial year close snapshots (so offline/rolling updates never block sheets)
  unsubs.push(
    onSnapshot(
      query(sheetCollection(ownerId, 'year_closes'), where('ownerId', '==', ownerId), limit(100)),
      (snap) => {
        const rows = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<YearCloseRecord, 'id'>) }))
          .sort((a, b) => (b.year || 0) - (a.year || 0));
        state = { ...state, yearCloses: rows };
        if (initialEmitted) {
          onData({ ...state });
        }
      },
      () => {
        // Silently tolerate missing permissions or offline state for optional audit snapshot stream
      }
    )
  );

  return () => {
    active = false;
    for (const u of unsubs) u();
  };
}

const SAFE_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const ALLOWED_EXPENSE_METHODS = new Set([
  'Bank Transfer',
  'Corporate Card',
  'Cash',
  'Mobile Money',
  'Check',
]);
const ALLOWED_EXPENSE_STATUSES = new Set(['Paid', 'Pending', 'Scheduled']);

// ----- Atomic One-Click Ledger Automation Runner -----
export async function runLedgerAutomation(
  ownerId: string,
  hasExistingProfile: boolean,
  currentData: WorkbookData,
  plan: AutomationPlan,
  selectedKinds: Set<AutomationTaskKind>
): Promise<{ appliedCount: number; summary: string[]; skippedPaths?: string[] }> {
  const path = `workspaces/${ownerId}`;
  try {
    const batch = writeBatch(db);
    let baseAppliedCount = 0;
    const summary: string[] = [];
    const skippedPaths: string[] = [];
    let needsWorkspaceCheck = false;

    // 1. Register missing suppliers
    if (selectedKinds.has('suppliers') && plan.missingSuppliers.length > 0) {
      let nextSuppliers = [...(currentData.suppliers || [])];
      const start = nextSuppliers.length;
      for (const s of plan.missingSuppliers) {
        nextSuppliers = ensureSupplierInBatch(
          batch,
          ownerId,
          s.name,
          s.category,
          s.note,
          nextSuppliers
        );
      }
      const added = nextSuppliers.length - start;
      if (added > 0) {
        needsWorkspaceCheck = true;
        baseAppliedCount += added;
        summary.push(`${added} supplier${added === 1 ? '' : 's'} registered`);
      }
    }

    // 2. Register missing customers
    if (selectedKinds.has('customers') && plan.missingCustomers.length > 0) {
      const existingCodes = currentData.customers.map((c) => c.code);
      let added = 0;
      for (const c of plan.missingCustomers) {
        const id = makeSafeId('cust');
        const code = nextUniqueCode(existingCodes, 'CUS-', 1, 3);
        existingCodes.push(code);
        batch.set(doc(db, 'workspaces', ownerId, 'customers', id), {
          ownerId,
          code,
          name: clipStr(c.name, LIMITS.name),
          company: '',
          email: '',
          phone: '',
          location: '',
          segment: 'Retail',
          status: 'Active',
          notes: clipStr(c.note, LIMITS.notes),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        added += 1;
      }
      if (added > 0) {
        needsWorkspaceCheck = true;
        baseAppliedCount += added;
        summary.push(`${added} customer${added === 1 ? '' : 's'} registered`);
      }
    }

    // 3. Recalculate inventory stockValue & status
    if (selectedKinds.has('inventory_status') && plan.inventoryUpdates.length > 0) {
      let count = 0;
      for (const upd of plan.inventoryUpdates) {
        if (!SAFE_DOC_ID_RE.test(upd.id)) {
          skippedPaths.push(`inventory/${upd.id}`);
          continue;
        }
        batch.update(doc(db, 'workspaces', ownerId, 'inventory', upd.id), {
          stockValue: upd.stockValue,
          status: upd.status,
          updatedAt: serverTimestamp(),
        });
        count += 1;
      }
      if (count > 0) {
        baseAppliedCount += count;
        summary.push(`${count} stock valuation/status fixed`);
      }
    }

    // 4. Flag overdue sales invoices
    if (selectedKinds.has('overdue_sales') && plan.overdueSaleUpdates.length > 0) {
      let count = 0;
      for (const upd of plan.overdueSaleUpdates) {
        if (!SAFE_DOC_ID_RE.test(upd.id)) {
          skippedPaths.push(`sales/${upd.id}`);
          continue;
        }
        batch.update(doc(db, 'workspaces', ownerId, 'sales', upd.id), {
          status: 'Overdue',
          updatedAt: serverTimestamp(),
        });
        count += 1;
      }
      if (count > 0) {
        baseAppliedCount += count;
        summary.push(`${count} invoice${count === 1 ? '' : 's'} flagged Overdue`);
      }
    }

    // 5. Flag overdue credit balances
    if (selectedKinds.has('overdue_credits') && plan.overdueCreditUpdates.length > 0) {
      let count = 0;
      for (const upd of plan.overdueCreditUpdates) {
        if (!SAFE_DOC_ID_RE.test(upd.id)) {
          skippedPaths.push(`customer_credits/${upd.id}`);
          continue;
        }
        batch.update(doc(db, 'workspaces', ownerId, 'customer_credits', upd.id), {
          status: 'Overdue',
          updatedAt: serverTimestamp(),
        });
        count += 1;
      }
      if (count > 0) {
        baseAppliedCount += count;
        summary.push(`${count} credit${count === 1 ? '' : 's'} flagged Overdue`);
      }
    }

    // 6. Repair invoice arithmetic
    if (selectedKinds.has('invoice_math') && plan.invoiceMathUpdates.length > 0) {
      let count = 0;
      for (const upd of plan.invoiceMathUpdates) {
        if (!SAFE_DOC_ID_RE.test(upd.id)) {
          skippedPaths.push(`sales/${upd.id}`);
          continue;
        }
        batch.update(doc(db, 'workspaces', ownerId, 'sales', upd.id), {
          subtotal: upd.subtotal,
          taxAmount: upd.taxAmount,
          total: upd.total,
          updatedAt: serverTimestamp(),
        });
        count += 1;
      }
      if (count > 0) {
        baseAppliedCount += count;
        summary.push(`${count} invoice total${count === 1 ? '' : 's'} balanced`);
      }
    }

    // 7. Resolve duplicate inventory SKUs
    if (selectedKinds.has('duplicate_skus') && plan.skuRenumberPlan) {
      let count = 0;
      for (const c of plan.skuRenumberPlan.changed) {
        if (!SAFE_DOC_ID_RE.test(c.item.id)) {
          skippedPaths.push(`inventory/${c.item.id}`);
          continue;
        }
        batch.update(doc(db, 'workspaces', ownerId, 'inventory', c.item.id), {
          sku: c.newSku,
          updatedAt: serverTimestamp(),
        });
        count += 1;
      }
      for (const pu of plan.skuRenumberPlan.purchaseSkuUpdates) {
        if (!SAFE_DOC_ID_RE.test(pu.id)) {
          skippedPaths.push(`purchases/${pu.id}`);
          continue;
        }
        batch.update(doc(db, 'workspaces', ownerId, 'purchases', pu.id), {
          sku: pu.newSku,
          updatedAt: serverTimestamp(),
        });
      }
      if (count > 0) {
        baseAppliedCount += count;
        summary.push(`${count} duplicate SKU${count === 1 ? '' : 's'} renumbered`);
      }
    }

    if (baseAppliedCount > 0 || needsWorkspaceCheck) {
      let addedWorkspace = false;
      if (needsWorkspaceCheck) {
        const workspaceExists = await resolveWorkspaceExists(ownerId, hasExistingProfile);
        addedWorkspace = Boolean(attachDefaultWorkspaceInBatch(batch, ownerId, workspaceExists));
      }
      if (baseAppliedCount > 0 || addedWorkspace) {
        await commitWrite(batch.commit(), 'ledger automation');
      }
    }

    let totalApplied = baseAppliedCount;

    // 8. Automatic month-end cashier salary (30% of monthly Gross Profit)
    // Kept in its own batch with server-existence check & set->update fallback
    // so an existing exp-csal-YYYY-MM doc can never fail createdAt immutability.
    if (selectedKinds.has('cashier_salary') && plan.cashierSalaryUpdates.length > 0) {
      type SalaryOp = {
        id: string;
        path: string;
        ref: ReturnType<typeof doc>;
        action: 'create' | 'update';
        sanitizedPayload: Record<string, unknown>;
      };
      const salaryOps: SalaryOp[] = [];
      let needsSalaryWsCheck = false;

      for (const upd of plan.cashierSalaryUpdates) {
        if (!SAFE_DOC_ID_RE.test(upd.id)) {
          skippedPaths.push(`expenses/${upd.id}`);
          continue;
        }
        const expRef = doc(db, 'workspaces', ownerId, 'expenses', upd.id);
        const safeMethod = ALLOWED_EXPENSE_METHODS.has(upd.paymentMethod)
          ? upd.paymentMethod
          : 'Cash';
        const safeStatus = ALLOWED_EXPENSE_STATUSES.has(upd.status)
          ? upd.status
          : 'Scheduled';
        const safeDate = /^\d{4}-\d{2}-\d{2}$/.test((upd.date || '').trim())
          ? (upd.date || '').trim()
          : todayISO();
        const sanitizedPayload: Record<string, unknown> = {
          refNo: clipStr(upd.refNo, LIMITS.code) || `CSAL-${upd.monthKey}`,
          date: clipStr(safeDate, LIMITS.date) || todayISO(),
          vendor: clipStr(upd.vendor, LIMITS.name) || 'Cashier',
          category: clipStr(upd.category, LIMITS.category) || 'Wages & Labor',
          description: clipStr(upd.description, LIMITS.description) || `Cashier Salary (${upd.monthKey})`,
          amount: round2(clampNum(upd.amount, 0, 1000000000)),
          paymentMethod: safeMethod,
          status: safeStatus,
          notes: clipStr(upd.notes || '', LIMITS.notes),
        };

        let resolvedAction: 'create' | 'update' = upd.action;
        if (
          resolvedAction === 'create' &&
          currentData.expenses.some((e) => e.id === upd.id)
        ) {
          resolvedAction = 'update';
        }
        if (resolvedAction === 'create') needsSalaryWsCheck = true;
        salaryOps.push({
          id: upd.id,
          path: `expenses/${upd.id}`,
          ref: expRef,
          action: resolvedAction,
          sanitizedPayload,
        });
      }

      if (salaryOps.length > 0) {
        const createdCount = salaryOps.filter((op) => op.action === 'create').length;
        const updatedCount = salaryOps.length - createdCount;
        const salaryBatch = writeBatch(db);
        if (needsSalaryWsCheck) {
          const workspaceExists = await resolveWorkspaceExists(ownerId, hasExistingProfile);
          attachDefaultWorkspaceInBatch(salaryBatch, ownerId, workspaceExists);
        }
        for (const op of salaryOps) {
          if (op.action === 'create') {
            salaryBatch.set(op.ref, {
              ownerId,
              ...op.sanitizedPayload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            salaryBatch.update(op.ref, {
              ...op.sanitizedPayload,
              updatedAt: serverTimestamp(),
            });
          }
        }
        await commitWrite(salaryBatch.commit(), 'cashier salary sync', {
          onBackgroundError: (salaryErr) => {
            if (!isPermissionDeniedError(salaryErr)) {
              console.error('[auto-sync] Cashier salary batch failed:', salaryErr);
              return;
            }
            // Retry per doc in the background so existing docs update cleanly without createdAt immutability errors
            void (async () => {
              for (const op of salaryOps) {
                try {
                  if (op.action === 'create') {
                    try {
                      await setDoc(op.ref, {
                        ownerId,
                        ...op.sanitizedPayload,
                        createdAt: serverTimestamp(),
                        updatedAt: serverTimestamp(),
                      });
                    } catch (setErr) {
                      if (!isPermissionDeniedError(setErr)) throw setErr;
                      await updateDoc(op.ref, {
                        ...op.sanitizedPayload,
                        updatedAt: serverTimestamp(),
                      });
                    }
                  } else {
                    await updateDoc(op.ref, {
                      ...op.sanitizedPayload,
                      updatedAt: serverTimestamp(),
                    });
                  }
                } catch (docErr) {
                  if (isPermissionDeniedError(docErr)) {
                    console.warn(`[auto-sync] Skipped ${op.path} due to Firestore rules:`, docErr);
                  } else {
                    console.error(`[auto-sync] Failed ${op.path}:`, docErr);
                  }
                }
              }
            })();
          },
        });

        const totalSalaryOps = createdCount + updatedCount;
        if (totalSalaryOps > 0) {
          totalApplied += totalSalaryOps;
          const parts: string[] = [];
          if (createdCount > 0) parts.push(`${createdCount} posted`);
          if (updatedCount > 0) parts.push(`${updatedCount} adjusted`);
          summary.push(`Cashier salary (30% GP): ${parts.join(', ')}`);
        }
      }
    }

    // 9. Chronological Reference Numbering across Expenses, Sales, Purchases, POS Receipts, Inventory & links
    type ChronoOp = {
      sheet: string;
      path: string;
      ref: ReturnType<typeof doc>;
      data: Record<string, unknown>;
    };
    const chronoOps: ChronoOp[] = [];
    if (selectedKinds.has('chronological_refs') && plan.chronologicalRefPlan.totalChanges > 0) {
      const crp = plan.chronologicalRefPlan;
      const purchaseById = new Map((currentData.purchases || []).map((p) => [p.id, p]));

      for (const u of crp.expenseUpdates) {
        if (!SAFE_DOC_ID_RE.test(u.id)) {
          skippedPaths.push(`expenses/${u.id}`);
          continue;
        }
        chronoOps.push({
          sheet: 'expenses',
          path: `expenses/${u.id}`,
          ref: doc(db, 'workspaces', ownerId, 'expenses', u.id),
          data: {
            refNo: clipStr(u.newRefNo, LIMITS.code) || u.newRefNo,
            updatedAt: serverTimestamp(),
          },
        });
      }
      for (const u of crp.inventoryUpdates) {
        if (!SAFE_DOC_ID_RE.test(u.id)) {
          skippedPaths.push(`inventory/${u.id}`);
          continue;
        }
        chronoOps.push({
          sheet: 'inventory',
          path: `inventory/${u.id}`,
          ref: doc(db, 'workspaces', ownerId, 'inventory', u.id),
          data: {
            sku: clipStr(u.newSku, LIMITS.code) || u.newSku,
            updatedAt: serverTimestamp(),
          },
        });
      }
      for (const u of crp.purchaseUpdates) {
        const existingPurchase = purchaseById.get(u.id);
        if (!SAFE_DOC_ID_RE.test(u.id) || (existingPurchase && !SAFE_DOC_ID_RE.test(existingPurchase.itemId || ''))) {
          skippedPaths.push(`purchases/${u.id}`);
          continue;
        }
        const patch: Record<string, unknown> = {
          purchaseNo: clipStr(u.newPurchaseNo, LIMITS.code) || u.newPurchaseNo,
          updatedAt: serverTimestamp(),
        };
        if (u.newSku) {
          patch.sku = clipStr(u.newSku, LIMITS.code) || u.newSku;
        }
        chronoOps.push({
          sheet: 'purchases',
          path: `purchases/${u.id}`,
          ref: doc(db, 'workspaces', ownerId, 'purchases', u.id),
          data: patch,
        });
      }
      for (const u of crp.posReceiptUpdates) {
        if (!SAFE_DOC_ID_RE.test(u.id)) {
          skippedPaths.push(`pos_receipts/${u.id}`);
          continue;
        }
        chronoOps.push({
          sheet: 'pos_receipts',
          path: `pos_receipts/${u.id}`,
          ref: doc(db, 'workspaces', ownerId, 'pos_receipts', u.id),
          data: {
            receiptNo: clipStr(u.newReceiptNo, LIMITS.code) || u.newReceiptNo,
            updatedAt: serverTimestamp(),
          },
        });
      }
      for (const u of crp.saleUpdates) {
        if (!SAFE_DOC_ID_RE.test(u.id)) {
          skippedPaths.push(`sales/${u.id}`);
          continue;
        }
        const patch: Record<string, unknown> = {
          invoiceNo: clipStr(u.newInvoiceNo, LIMITS.code) || u.newInvoiceNo,
          updatedAt: serverTimestamp(),
        };
        if (u.newNotes !== undefined) {
          patch.notes = clipStr(u.newNotes, LIMITS.notes);
        }
        chronoOps.push({
          sheet: 'sales',
          path: `sales/${u.id}`,
          ref: doc(db, 'workspaces', ownerId, 'sales', u.id),
          data: patch,
        });
      }
      for (const u of crp.posAccountUpdates) {
        if (!SAFE_DOC_ID_RE.test(u.id)) {
          skippedPaths.push(`pos_accounts/${u.id}`);
          continue;
        }
        chronoOps.push({
          sheet: 'pos_accounts',
          path: `pos_accounts/${u.id}`,
          ref: doc(db, 'workspaces', ownerId, 'pos_accounts', u.id),
          data: {
            refNo: clipStr(u.newRefNo, LIMITS.code) || u.newRefNo,
            description: clipStr(u.newDescription, LIMITS.description) || u.newRefNo,
            updatedAt: serverTimestamp(),
          },
        });
      }
      for (const u of crp.creditUpdates) {
        if (!SAFE_DOC_ID_RE.test(u.id)) {
          skippedPaths.push(`customer_credits/${u.id}`);
          continue;
        }
        const patch: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        if (u.newCreditRef) {
          patch.creditRef = clipStr(u.newCreditRef, LIMITS.code) || u.newCreditRef;
        }
        if (u.newReceiptNo !== undefined) {
          patch.receiptNo = clipStr(u.newReceiptNo, LIMITS.code) || u.newReceiptNo;
        }
        if (u.newNotes !== undefined) {
          patch.notes = clipStr(u.newNotes, LIMITS.notes);
        }
        if (Object.keys(patch).length > 1) {
          chronoOps.push({
            sheet: 'customer_credits',
            path: `customer_credits/${u.id}`,
            ref: doc(db, 'workspaces', ownerId, 'customer_credits', u.id),
            data: patch,
          });
        }
      }
      for (const u of crp.onlineOrderUpdates || []) {
        if (!SAFE_DOC_ID_RE.test(u.id)) {
          skippedPaths.push(`online_orders/${u.id}`);
          continue;
        }
        chronoOps.push({
          sheet: 'online_orders',
          path: `online_orders/${u.id}`,
          ref: doc(db, 'workspaces', ownerId, 'online_orders', u.id),
          data: {
            orderNo: clipStr(u.newOrderNo, LIMITS.code) || u.newOrderNo,
            updatedAt: serverTimestamp(),
          },
        });
      }
      for (const u of crp.customerUpdates || []) {
        if (!SAFE_DOC_ID_RE.test(u.id)) {
          skippedPaths.push(`customers/${u.id}`);
          continue;
        }
        chronoOps.push({
          sheet: 'customers',
          path: `customers/${u.id}`,
          ref: doc(db, 'workspaces', ownerId, 'customers', u.id),
          data: {
            code: clipStr(u.newCode, LIMITS.code) || u.newCode,
            updatedAt: serverTimestamp(),
          },
        });
      }
      for (const u of crp.supplierUpdates || []) {
        if (!SAFE_DOC_ID_RE.test(u.id)) {
          skippedPaths.push(`suppliers/${u.id}`);
          continue;
        }
        chronoOps.push({
          sheet: 'suppliers',
          path: `suppliers/${u.id}`,
          ref: doc(db, 'workspaces', ownerId, 'suppliers', u.id),
          data: {
            code: clipStr(u.newCode, LIMITS.code) || u.newCode,
            updatedAt: serverTimestamp(),
          },
        });
      }
      for (const u of crp.staffUpdates || []) {
        if (!SAFE_DOC_ID_RE.test(u.id)) {
          skippedPaths.push(`staff/${u.id}`);
          continue;
        }
        chronoOps.push({
          sheet: 'staff',
          path: `staff/${u.id}`,
          ref: doc(db, 'workspaces', ownerId, 'staff', u.id),
          data: {
            employeeCode: clipStr(u.newEmployeeCode, LIMITS.code) || u.newEmployeeCode,
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    if (chronoOps.length > 0) {
      const appliedSheetCounts = new Map<string, number>();
      const recordApplied = (sheet: string) => {
        appliedSheetCounts.set(sheet, (appliedSheetCounts.get(sheet) || 0) + 1);
      };
      const CHUNK = 400;
      for (let i = 0; i < chronoOps.length; i += CHUNK) {
        const slice = chronoOps.slice(i, i + CHUNK);
        const chunkBatch = writeBatch(db);
        for (const op of slice) {
          chunkBatch.update(op.ref, op.data);
        }
        await commitWrite(chunkBatch.commit(), 'reference numbering', {
          onBackgroundError: (chunkErr) => {
            if (!isPermissionDeniedError(chunkErr)) {
              console.error('[auto-sync] Reference numbering batch failed:', chunkErr);
              return;
            }
            // One legacy doc may fail strict rules validation; isolate per doc in the background.
            void (async () => {
              for (const op of slice) {
                try {
                  await updateDoc(op.ref, op.data);
                } catch (docErr) {
                  if (isPermissionDeniedError(docErr)) {
                    console.warn(`[auto-sync] Skipped ${op.path} due to Firestore rules:`, docErr);
                  } else {
                    console.error(`[auto-sync] Failed ${op.path}:`, docErr);
                  }
                }
              }
            })();
          },
        });
        for (const op of slice) recordApplied(op.sheet);
      }

      let chronoApplied = 0;
      for (const cnt of appliedSheetCounts.values()) chronoApplied += cnt;
      if (chronoApplied > 0) {
        totalApplied += chronoApplied;
        const summaryParts: string[] = [];
        const expCnt = appliedSheetCounts.get('expenses') || 0;
        const saleCnt = appliedSheetCounts.get('sales') || 0;
        const poCnt = appliedSheetCounts.get('purchases') || 0;
        const posCnt = appliedSheetCounts.get('pos_receipts') || 0;
        const skuCnt = appliedSheetCounts.get('inventory') || 0;
        const ordCnt = appliedSheetCounts.get('online_orders') || 0;
        const crdCnt = appliedSheetCounts.get('customer_credits') || 0;
        const accCnt = appliedSheetCounts.get('pos_accounts') || 0;
        const cusCnt = appliedSheetCounts.get('customers') || 0;
        const supCnt = appliedSheetCounts.get('suppliers') || 0;
        const stfCnt = appliedSheetCounts.get('staff') || 0;
        if (expCnt > 0) summaryParts.push(`${expCnt} expenses`);
        if (saleCnt > 0) summaryParts.push(`${saleCnt} sales`);
        if (poCnt > 0) summaryParts.push(`${poCnt} purchases`);
        if (posCnt > 0) summaryParts.push(`${posCnt} POS`);
        if (skuCnt > 0) summaryParts.push(`${skuCnt} SKUs`);
        if (ordCnt > 0) summaryParts.push(`${ordCnt} orders`);
        if (crdCnt > 0) summaryParts.push(`${crdCnt} credits`);
        if (accCnt > 0) summaryParts.push(`${accCnt} cashbook`);
        if (cusCnt > 0) summaryParts.push(`${cusCnt} customers`);
        if (supCnt > 0) summaryParts.push(`${supCnt} suppliers`);
        if (stfCnt > 0) summaryParts.push(`${stfCnt} staff`);
        if (summaryParts.length > 0) {
          summary.push(`Refs ordered by date/time (${summaryParts.join(', ')})`);
        }
      }
    }

    if (totalApplied === 0 && skippedPaths.length === 0) {
      return { appliedCount: 0, summary: [] };
    }

    return {
      appliedCount: totalApplied,
      summary,
      ...(skippedPaths.length > 0 ? { skippedPaths } : {}),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ----- Online Orders & Queries -----
export async function upsertOnlineOrder(
  ownerId: string,
  hasExistingProfile: boolean,
  input: Omit<OnlineOrderRecord, 'id' | 'ownerId' | 'total' | 'createdAt' | 'updatedAt'>,
  editId?: string,
  existingOrderNos?: string[]
): Promise<{ record: OnlineOrderRecord; createdProfile: BusinessProfile | null }> {
  const id = editId || makeSafeId('ord');
  const path = `workspaces/${ownerId}/online_orders/${id}`;
  const quantity = clampNum(input.quantity, 0, 100000000);
  const unitPrice = round2(clampNum(input.unitPrice, 0, 100000000));
  const total = round2(clampNum(quantity * unitPrice, 0, 1000000000));

  const isCancelled = input.status === 'Cancelled';
  const paymentStatus = isCancelled && input.paymentStatus === 'Paid Online' ? 'Refunded' : (input.paymentStatus || 'Unpaid');
  const refundAmount = isCancelled && input.paymentStatus === 'Paid Online' ? total : round2(clampNum(input.refundAmount || 0, 0, 1000000000));
  const refundDate = isCancelled && input.paymentStatus === 'Paid Online' ? (input.refundDate || todayISO()) : (input.refundDate || '');
  const refundReason = isCancelled && input.paymentStatus === 'Paid Online' ? (input.refundReason || 'Auto-refunded upon order void/cancellation') : (input.refundReason || '');
  const resolvedOrderNo = existingOrderNos
    ? ensureUniqueManualCode(input.orderNo, existingOrderNos, 'ORD-', 1001, 4)
    : clipStr(input.orderNo, LIMITS.code) || 'ORD-1001';

  const payload = {
    orderNo: resolvedOrderNo,
    date: clipStr(input.date, LIMITS.date) || todayISO(),
    customerName: clipStr(input.customerName, LIMITS.name) || 'Client',
    customerPhone: clipStr(input.customerPhone || '', 40),
    customerEmail: clipStr(input.customerEmail || '', 120),
    deliveryLocation: clipStr(input.deliveryLocation || '', 120),
    channel: input.channel || 'Online Web Form',
    itemDescription: clipStr(input.itemDescription, LIMITS.description) || 'Produce Order',
    quantity,
    unitPrice,
    total,
    status: input.status || 'Pending',
    paymentStatus,
    paymentMethod: input.paymentMethod || 'None',
    paymentRef: clipStr(input.paymentRef || '', 50),
    refundAmount,
    refundDate,
    refundReason,
    notes: clipStr(input.notes || '', LIMITS.notes),
  };

  try {
    if (editId) {
      await commitWrite(
        updateDoc(doc(db, 'workspaces', ownerId, 'online_orders', id), {
          ...payload,
          updatedAt: serverTimestamp(),
        }),
        'online order'
      );
      return { record: { id, ownerId, ...payload }, createdProfile: null };
    }
    const workspaceExists = await resolveWorkspaceExists(ownerId, hasExistingProfile);
    const batch = writeBatch(db);
    const createdProfile = attachDefaultWorkspaceInBatch(batch, ownerId, workspaceExists);
    batch.set(doc(db, 'workspaces', ownerId, 'online_orders', id), {
      ownerId,
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await commitWrite(batch.commit());
    return { record: { id, ownerId, ...payload }, createdProfile };
  } catch (error) {
    handleFirestoreError(error, editId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteOnlineOrder(ownerId: string, id: string): Promise<void> {
  const path = `workspaces/${ownerId}/online_orders/${id}`;
  try {
    await commitWrite(deleteDoc(doc(db, 'workspaces', ownerId, 'online_orders', id)), 'online order');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
