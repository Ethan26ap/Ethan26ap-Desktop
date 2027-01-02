import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  Building2,
  Check,
  ChevronRight,
  FileCode2,
  FileSpreadsheet,
  ImageDown,
  Lock,
  Mail,
  Menu,
  PanelLeft,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { AccountsSheet } from './components/AccountsSheet';
import { AutomationModal } from './components/AutomationModal';
import { BusinessProfileSheet } from './components/BusinessProfileSheet';
import { CashierSalaryWhatsAppModal } from './components/CashierSalaryWhatsAppModal';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { CreditLedgerSheet } from './components/CreditLedgerSheet';
import { CustomersSheet } from './components/CustomersSheet';
import { DashboardSheet } from './components/DashboardSheet';
import { EfrisMoMoSheet } from './components/EfrisMoMoSheet';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExpensesSheet } from './components/ExpensesSheet';
import { FinancialAnalyticsSheet } from './components/FinancialAnalyticsSheet';
import { FloatingDashboardTabs } from './components/FloatingDashboardTabs';
import { FloatingQuickDock } from './components/FloatingQuickDock';
import { ImagePreviewModal } from './components/ImagePreviewModal';
import { InventorySheet } from './components/InventorySheet';
import { KpiSummaryModal } from './components/KpiSummaryModal';
import { LedgerAuditSheet } from './components/LedgerAuditSheet';
import { MaizeFarmBackdrop } from './components/MaizeFarmBackdrop';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OperationsDashboardSheet } from './components/OperationsDashboardSheet';
import { PersistentDashboardStrip } from './components/PersistentDashboardStrip';
import { PosSummarySheet } from './components/PosSummarySheet';
import { PosTerminalSheet } from './components/PosTerminalSheet';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SalesSheet } from './components/SalesSheet';
import { ScrollFlyIn } from './components/ScrollReveal';
import { Sidebar, type DashboardLiveStats } from './components/Sidebar';
import { SignInView } from './components/SignInView';
import { StaffSheet } from './components/StaffSheet';
import { StockPurchasesSheet } from './components/StockPurchasesSheet';
import { SuppliersSheet } from './components/SuppliersSheet';
import { UserManagementSheet } from './components/UserManagementSheet';
import { OnlineOrdersSheet } from './components/OnlineOrdersSheet';
import { StoreLocatorSheet } from './components/StoreLocatorSheet';
import { AiAssistantChatWidget, type AutoOrderTrigger } from './components/AiAssistantChatWidget';
import { OfflinePinModal } from './components/OfflinePinModal';
import { DesktopLockScreen } from './components/DesktopLockScreen';
import { OfflineWorkspaceView } from './components/OfflineWorkspaceView';
import { TerminalLockScreen } from './components/TerminalLockScreen';
import { WorkspaceHubSheet } from './components/WorkspaceHubSheet';
import { UpdatesSyncSheet } from './components/UpdatesSyncSheet';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  clearOfflineAccount,
  getOfflineAccountSummary,
  loadOfflineWorkbookSnapshot,
  saveOfflineGoogleAccount,
  saveOfflinePasswordVerifier,
  saveOfflineWorkbookSnapshot,
  verifyOfflineSignIn,
  type OfflineAccountSummary,
  type OfflineSessionUser,
} from './lib/offlineAuth';
import {
  clearActiveOperatorId,
  getTerminalRoster,
  loadActiveOperatorId,
  recordAuthAuditEvent,
  saveActiveOperatorId,
  syncTerminalRoster,
  verifyOperatorUsernamePin,
  type ActiveOperatorInfo,
  type TerminalRoster,
} from './lib/operatorAuth';
import {
  auth,
  clearLastWorkspaceEmail,
  clearWorkspaceAccessToken,
  consumePendingGoogleRedirect,
  getLastWorkspaceEmail,
  isBrowserOnline,
  signInWithGoogleAccount,
  signInWithGoogleTokens,
} from './firebase';
import { resolveAiApiUrl } from './lib/aiApiClient';
import {
  DEFAULT_BUSINESS_NAME,
  DEFAULT_LOCATION,
  DEFAULT_PHONE,
  DEFAULT_TAGLINE,
  DEFAULT_WELCOME_MESSAGE,
  formatLocationFromProfile,
  type LoginBusinessBranding,
} from './lib/authBranding';
import { generateAndDownloadExcelWorkbook } from './lib/excelExport';
import {
  downloadFormBuilderBAS,
  downloadVBAMacroModule,
  getBrandedSignInBuilderModule,
} from './lib/vbaMacros';
import {
  cleanupSampleEfrisReceipts,
  createAccountEntry,
  deleteAccountEntry,
  deleteSaleWithStockSync,
  resolveWorkspaceMembership,
  SAMPLE_EFRIS_RECEIPT_IDS,
  seedUgandanPosSetup,
} from './lib/posService';
import { appendBarcodeToNotes, hashPosPin, roleEmoji } from './lib/ugandaPos';
import {
  formatCompactMoney,
  nextUniqueCode,
  sortInventoryBySku,
  sortSalesByInvoice,
} from './lib/formatters';
import { buildDefaultProfile } from './lib/sampleData';
import { todayISO } from './lib/validation';
import { computeFinancialRatios, computeLedgerAudit } from './lib/ledgerAnalytics';
import {
  eastAfricaYear,
  ensureAutomaticYearCloses,
  loadCachedYearCloses,
} from './lib/yearClose';
import {
  buildCashierSalaryWhatsAppMessage,
  getCashierSalarySlipKey,
  isEffectedCashierSalaryExpense,
  loadSentSalarySlipKeys,
  markSalarySlipSent,
  planLedgerAutomation,
  resolveCashierRecipients,
  type AutomationTaskKind,
  type LiveSyncMeta,
} from './lib/ledgerAutomation';
import {
  adjustInventoryStockLevels,
  deleteInventoryAndRenumber,
  deletePurchase,
  deleteSheetRow,
  loadSampleWorkbookData,
  loadWorkbook,
  runLedgerAutomation,
  saveBusinessProfile,
  syncInventoryStockToPurchases,
  subscribeWorkbook,
  syncSuppliersFromEntries,
  updateCustomerAndSyncLinks,
  updateInventoryAndSyncLinks,
  updateSupplierAndSyncLinks,
  upsertCustomer,
  upsertExpense,
  upsertInventory,
  upsertPurchase,
  upsertSale,
  upsertStaff,
  upsertSupplier,
  upsertOnlineOrder,
  deleteOnlineOrder,
} from './lib/workbookService';
import { AiTeamSheet } from './components/AiTeamSheet';
import type {
  BusinessProfile,
  PosUser,
  SheetId,
  WorkbookData,
  WorkspaceMemberLink,
} from './types/workbook';

const SHEET_LABELS: Record<SheetId, string> = {
  dashboard: 'Executive Overview',
  analytics: 'Financial Analytics',
  operations: 'Operations & Growth',
  audit: 'Audit & Forecasting',
  pos: '🛒 POS Checkout',
  efris: '📱 EFRIS & MoMo',
  accounts: '🏦 Accounts & Till',
  credit: '📒 Credit & Debtors',
  users: '👥 User Management',
  posSummary: '📊 POS Summary',
  sales: 'Sales & Invoices',
  purchases: 'Stock Purchases',
  expenses: 'Expenses & Bills',
  inventory: 'Inventory & Stock',
  customers: 'Customers & Clients',
  suppliers: 'Suppliers Directory',
  staff: 'Team & Payroll',
  onlineOrders: '💬 Online Orders & AI',
  workspace: '☁️ Google Workspace',
  stores: '🗺️ Store Locations & Map',
  profile: 'Business Profile',
  aiTeam: 'AI Team',
  updates: '🔄 Updates & Sync',
};

const BRANDING_STORAGE_KEY = 'ug_grain_login_branding';

function loadSavedBranding(): LoginBusinessBranding {
  try {
    const raw = window.localStorage.getItem(BRANDING_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LoginBusinessBranding>;
      return {
        businessName:
          typeof parsed.businessName === 'string'
            ? parsed.businessName
            : DEFAULT_BUSINESS_NAME,
        location:
          typeof parsed.location === 'string'
            ? parsed.location
            : DEFAULT_LOCATION,
        phone:
          typeof parsed.phone === 'string'
            ? parsed.phone
            : DEFAULT_PHONE,
        tagline:
          typeof parsed.tagline === 'string'
            ? parsed.tagline
            : DEFAULT_TAGLINE,
        welcomeMessage:
          typeof parsed.welcomeMessage === 'string'
            ? parsed.welcomeMessage
            : DEFAULT_WELCOME_MESSAGE,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    businessName: DEFAULT_BUSINESS_NAME,
    location: DEFAULT_LOCATION,
    phone: DEFAULT_PHONE,
    tagline: DEFAULT_TAGLINE,
    welcomeMessage: DEFAULT_WELCOME_MESSAGE,
  };
}

function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/operation-not-allowed') {
    return 'Email & Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → Email/Password). Enable it there or use Continue with Google.';
  }
  if (code === 'auth/wrong-password' || code === 'auth/invalid-credential' || code === 'auth/user-not-found') {
    return 'Wrong username or password. Please check your details and try again.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Switch to Sign In instead.';
  }
  if (code === 'auth/weak-password') {
    return 'Password should be at least 6 characters long.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  return err instanceof Error
    ? err.message.replace('Firebase: ', '')
    : 'Authentication failed. Please try again.';
}

const EMPTY_DATA: WorkbookData = {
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

const INITIAL_SYNC_META: LiveSyncMeta = {
  connected: false,
  fromCache: false,
  hasPendingWrites: false,
  lastSyncedAt: null,
  updateCount: 0,
};

function upsertUniqueById<T extends { id: string }>(
  list: T[],
  incoming: T,
  position: 'start' | 'end' = 'start'
): T[] {
  if (list.some((item) => item.id === incoming.id)) {
    return list.map((item) => (item.id === incoming.id ? incoming : item));
  }
  return position === 'start' ? [incoming, ...list] : [...list, incoming];
}

function prependManyUniqueById<T extends { id: string }>(list: T[], incoming: T[]): T[] {
  const incomingIds = new Set(incoming.map((item) => item.id));
  return [...incoming, ...list.filter((item) => !incomingIds.has(item.id))];
}

function WorkbookApp() {
  const isOnline = useOnlineStatus();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [verifyingCheck, setVerifyingCheck] = useState(false);
  const [offlineAccount, setOfflineAccount] = useState<OfflineAccountSummary | null>(() =>
    getOfflineAccountSummary()
  );
  const [offlineSession, setOfflineSession] = useState<OfflineSessionUser | null>(null);
  const [offlineOperator, setOfflineOperator] = useState<ActiveOperatorInfo | null>(null);
  const [terminalRoster, setTerminalRoster] = useState<TerminalRoster | null>(() =>
    getTerminalRoster()
  );
  const [linkedWorkspace, setLinkedWorkspace] = useState<WorkspaceMemberLink | null>(null);
  const [membershipResolved, setMembershipResolved] = useState(false);
  const [terminalLocked, setTerminalLocked] = useState(false);
  const [desktopLocked, setDesktopLocked] = useState(() => 'ledgerDesktop' in window);
  const [offlineSnapshot, setOfflineSnapshot] = useState<{
    savedAt: string;
    data: WorkbookData;
  } | null>(null);
  const [rememberOffline, setRememberOffline] = useState(true);
  const [offlinePinModalOpen, setOfflinePinModalOpen] = useState(false);

  const [activeSheet, setActiveSheet] = useState<SheetId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState<boolean>(() => {
    try {
      const raw = window.localStorage.getItem('ledgersheet_sidebar_open');
      return raw === null ? true : raw === '1';
    } catch {
      return true;
    }
  });
  const [dataLoading, setDataLoading] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportedFile, setExportedFile] = useState<string | null>(null);
  const [branding, setBranding] = useState<LoginBusinessBranding>(() => loadSavedBranding());
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [changePasswordEmail, setChangePasswordEmail] = useState('');
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [restockItemId, setRestockItemId] = useState<string | null>(null);
  const [formPreviewOpen, setFormPreviewOpen] = useState(false);
  const [activePosUserId, setActivePosUserId] = useState<string | null>(null);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinTargetId, setPinTargetId] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinChecking, setPinChecking] = useState(false);
  const [seedingPos, setSeedingPos] = useState(false);
  const [workbook, setWorkbook] = useState<WorkbookData>(EMPTY_DATA);
  const [syncMeta, setSyncMeta] = useState<LiveSyncMeta>(INITIAL_SYNC_META);
  const [automationOpen, setAutomationOpen] = useState(false);
  const [automationRunning, setAutomationRunning] = useState(false);
  const [automationResult, setAutomationResult] = useState<string[] | null>(null);
  const [kpiSummaryOpen, setKpiSummaryOpen] = useState(false);
  const [aiChatOpen, setAiChatOpen] = useState(false);
  const [autoTriggerOrder, setAutoTriggerOrder] = useState<AutoOrderTrigger | null>(null);
  const DEFAULT_ORDER_FORM_URL =
    'https://docs.google.com/forms/d/e/1FAIpQLSfQJiNCNLzXlXWUApmM-MlhLVSZN5OFYsgCt8HtwGliuKqeFA/viewform';
  const [orderFormUrl, setOrderFormUrl] = useState<string>(() => {
    try {
      return window.localStorage.getItem('ethan_order_form_url') || DEFAULT_ORDER_FORM_URL;
    } catch {
      return DEFAULT_ORDER_FORM_URL;
    }
  });
  const handleOrderFormUrlChange = useCallback((nextUrl: string) => {
    const clean = nextUrl.trim();
    setOrderFormUrl(clean);
    try {
      if (clean) {
        window.localStorage.setItem('ethan_order_form_url', clean);
      } else {
        window.localStorage.removeItem('ethan_order_form_url');
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleDesktopSidebar = useCallback(() => {
    setDesktopSidebarOpen((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('ledgersheet_sidebar_open', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const automationPlan = useMemo(() => planLedgerAutomation(workbook), [workbook]);

  const dashboardLiveStats = useMemo<DashboardLiveStats>(() => {
    const activeCurrency = workbook.profile?.currency || 'UGX';
    const ratios = computeFinancialRatios(workbook);
    const audit = computeLedgerAudit(workbook);
    const lowStockCount = workbook.inventory.filter(
      (i) => i.status === 'Low Stock' || i.status === 'Out of Stock'
    ).length;
    return {
      revenueCompact: formatCompactMoney(ratios.revenue, activeCurrency),
      netMarginPct: ratios.netMarginPct,
      lowStockCount,
      auditIssuesCount: audit.criticalCount + audit.warningCount,
      auditCriticalCount: audit.criticalCount,
    };
  }, [workbook]);

  const persistBranding = useCallback((next: LoginBusinessBranding) => {
    setBranding(next);
    try {
      window.localStorage.setItem(BRANDING_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }, []);

  const syncBrandingFromProfile = useCallback(
    (profile: BusinessProfile | null) => {
      if (!profile) return;
      setBranding((prev) => {
        const next: LoginBusinessBranding = {
          businessName: profile.businessName?.trim() || prev.businessName || DEFAULT_BUSINESS_NAME,
          location: formatLocationFromProfile(profile),
          phone: profile.phone?.trim() || prev.phone || DEFAULT_PHONE,
          tagline: profile.tagline?.trim() || prev.tagline || DEFAULT_TAGLINE,
          welcomeMessage: prev.welcomeMessage || DEFAULT_WELCOME_MESSAGE,
        };
        try {
          window.localStorage.setItem(BRANDING_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore storage errors
        }
        return next;
      });
    },
    []
  );

  const workspaceOwnerId = linkedWorkspace?.ownerId || user?.uid || '';

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        setOfflineSession(null);
        setOfflineOperator(null);
        setOfflineSnapshot(null);
        setOfflineAccount(getOfflineAccountSummary());
        setMembershipResolved(false);
      } else {
        setLinkedWorkspace(null);
        setMembershipResolved(true);
        setTerminalLocked(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Resolve whether this verified Email & Password / Google user is an invited member of another workspace.
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setLinkedWorkspace(null);
      setMembershipResolved(true);
      return;
    }
    let cancelled = false;
    setMembershipResolved(false);
    void resolveWorkspaceMembership(user.email || '').then((link) => {
      if (cancelled) return;
      if (link && link.ownerId !== user.uid && link.status === 'Active') {
        setLinkedWorkspace(link);
        setActivePosUserId(link.posUserId);
        saveActiveOperatorId(link.ownerId, link.posUserId);
      } else {
        setLinkedWorkspace(null);
        const restored = loadActiveOperatorId(user.uid);
        if (restored) setActivePosUserId(restored);
      }
      setMembershipResolved(true);
    });
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  // Keep local terminal roster synced for Username & PIN sign-in on this device.
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !membershipResolved || dataLoading) return;
    if (!workspaceOwnerId) return;
    if (workbook.posUsers.length === 0) return;
    const synced = syncTerminalRoster(
      workspaceOwnerId,
      user.email || '',
      user.displayName || 'Workspace Owner',
      workbook.profile?.businessName || branding.businessName || DEFAULT_BUSINESS_NAME,
      workbook.posUsers
    );
    if (synced) setTerminalRoster(synced);
  }, [
    authReady,
    user,
    membershipResolved,
    dataLoading,
    workspaceOwnerId,
    workbook.posUsers,
    workbook.profile?.businessName,
    branding.businessName,
  ]);

  // Debounced snapshot cache in IndexedDB so offline sign-in opens the latest workbook immediately.
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !membershipResolved || dataLoading || !workspaceOwnerId) return;
    const hasContent =
      Boolean(workbook.profile) ||
      workbook.sales.length > 0 ||
      workbook.inventory.length > 0 ||
      workbook.customers.length > 0 ||
      (workbook.onlineOrders || []).length > 0;
    if (!hasContent) return;
    const timer = window.setTimeout(() => {
      void saveOfflineWorkbookSnapshot(workspaceOwnerId, workbook);
    }, 100);
    return () => window.clearTimeout(timer);
  }, [authReady, user, membershipResolved, dataLoading, workspaceOwnerId, workbook]);

  const fetchAll = useCallback(
    async (uid: string) => {
      setDataLoading(true);
      setBannerError(null);
      try {
        const loaded = await loadWorkbook(uid);
        setWorkbook(loaded);
        syncBrandingFromProfile(loaded.profile);
        setSyncMeta((prev) => ({
          connected: true,
          fromCache: false,
          hasPendingWrites: false,
          lastSyncedAt: new Date(),
          updateCount: prev.updateCount + 1,
        }));
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : 'Unable to load workbook data.');
      } finally {
        setDataLoading(false);
      }
    },
    [syncBrandingFromProfile]
  );

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !membershipResolved || !workspaceOwnerId) {
      setWorkbook(EMPTY_DATA);
      setSyncMeta(INITIAL_SYNC_META);
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    setBannerError(null);
    const unsub = subscribeWorkbook(
      workspaceOwnerId,
      (nextData) => {
        setWorkbook(nextData);
        syncBrandingFromProfile(nextData.profile);
        setDataLoading(false);
        setBannerError(null);
      },
      (meta) => {
        setSyncMeta(meta);
      },
      (err) => {
        setBannerError(err instanceof Error ? err.message : 'Live sync connection interrupted.');
        setDataLoading(false);
      }
    );

    return unsub;
  }, [authReady, user, membershipResolved, workspaceOwnerId, syncBrandingFromProfile]);

  const cleanedSampleEfrisRef = useRef<string | null>(null);
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !workspaceOwnerId || dataLoading || !isBrowserOnline()) return;
    if (cleanedSampleEfrisRef.current === workspaceOwnerId) return;
    const hasSamples = workbook.posReceipts.some((r) =>
      (SAMPLE_EFRIS_RECEIPT_IDS as readonly string[]).includes(r.id)
    );
    if (!hasSamples) return;
    cleanedSampleEfrisRef.current = workspaceOwnerId;
    void cleanupSampleEfrisReceipts(workspaceOwnerId, workbook.posReceipts).then((removedIds) => {
      if (removedIds.length > 0) {
        const removedSet = new Set(removedIds);
        setWorkbook((prev) => ({
          ...prev,
          posReceipts: prev.posReceipts.filter((r) => !removedSet.has(r.id)),
        }));
      }
    });
  }, [authReady, user, workspaceOwnerId, dataLoading, workbook.posReceipts]);

  // Automatic Financial Year Close (1 Jan – 31 Dec, East Africa Time)
  const yearCloseRunningRef = useRef(false);
  const lastYearCloseSigRef = useRef<string | null>(null);
  const [onlineRetryTick, setOnlineRetryTick] = useState(0);

  useEffect(() => {
    const onOnline = () => setOnlineRetryTick((n) => n + 1);
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  const yearCloseSig = useMemo(() => {
    if (!authReady || !user || !user.emailVerified || !workspaceOwnerId || dataLoading || !workbook.profile) {
      return '';
    }
    const salesSum = workbook.sales.reduce((s, r) => s + (r.total || 0), 0);
    const expSum = workbook.expenses.reduce((s, r) => s + (r.amount || 0), 0);
    const purSum = workbook.purchases.reduce((s, r) => s + (r.totalCost || 0), 0);
    const invSum = workbook.inventory.reduce((s, r) => s + (r.quantity || 0) * (r.unitCost || 0), 0);
    const accSum = workbook.posAccounts.reduce((s, r) => s + (r.amount || 0), 0);
    const credSum = workbook.customerCredits.reduce((s, r) => s + (r.balance || 0), 0);
    return [
      workspaceOwnerId,
      eastAfricaYear(),
      onlineRetryTick,
      workbook.profile.openingCashBalance || 0,
      workbook.profile.openingCashDate || '',
      workbook.sales.length,
      Math.round(salesSum),
      workbook.expenses.length,
      Math.round(expSum),
      workbook.purchases.length,
      Math.round(purSum),
      workbook.inventory.length,
      Math.round(invSum),
      workbook.posAccounts.length,
      Math.round(accSum),
      workbook.customerCredits.length,
      Math.round(credSum),
    ].join('|');
  }, [
    authReady,
    user,
    workspaceOwnerId,
    dataLoading,
    onlineRetryTick,
    workbook.profile,
    workbook.sales,
    workbook.expenses,
    workbook.purchases,
    workbook.inventory,
    workbook.posAccounts,
    workbook.customerCredits,
  ]);

  useEffect(() => {
    if (!yearCloseSig || !workspaceOwnerId || yearCloseRunningRef.current) return;
    if (lastYearCloseSigRef.current === yearCloseSig) return;

    // Immediately show any locally cached closed-year records while online check runs
    const cached = loadCachedYearCloses(workspaceOwnerId);
    if (cached.length > 0 && (!workbook.yearCloses || workbook.yearCloses.length === 0)) {
      setWorkbook((prev) =>
        prev.yearCloses && prev.yearCloses.length > 0 ? prev : { ...prev, yearCloses: cached }
      );
    }

    yearCloseRunningRef.current = true;
    lastYearCloseSigRef.current = yearCloseSig;
    void ensureAutomaticYearCloses(workspaceOwnerId, workbook, {
      openingCashBalance: workbook.profile?.openingCashBalance,
      openingCashDate: workbook.profile?.openingCashDate,
    })
      .then((res) => {
        if (res.records.length === 0) return;
        setWorkbook((prev) => {
          const prevKey = (prev.yearCloses || [])
            .map((r) => `${r.year}:${r.revision}:${r.contentHash}`)
            .sort()
            .join('|');
          const nextKey = res.records
            .map((r) => `${r.year}:${r.revision}:${r.contentHash}`)
            .sort()
            .join('|');
          return prevKey === nextKey ? prev : { ...prev, yearCloses: res.records };
        });
      })
      .catch(() => {
        lastYearCloseSigRef.current = null;
      })
      .finally(() => {
        yearCloseRunningRef.current = false;
      });
  }, [yearCloseSig, workspaceOwnerId, workbook]);

  const autoSalaryRunningRef = useRef(false);
  const lastAutoSalarySigRef = useRef<string | null>(null);
  const autoSalaryUpdates = automationPlan.cashierSalaryUpdates;
  const autoSalarySig = useMemo(() => {
    if (!user || !workspaceOwnerId || autoSalaryUpdates.length === 0) return '';
    return `${workspaceOwnerId}|${autoSalaryUpdates
      .map((u) => `${u.id}:${u.action}:${u.amount}:${u.status}:${u.date}:${u.vendor}`)
      .join('|')}`;
  }, [user, workspaceOwnerId, autoSalaryUpdates]);

  const [sentSalaryKeys, setSentSalaryKeys] = useState<Set<string>>(() => new Set());
  const [salaryWaModalOpen, setSalaryWaModalOpen] = useState(false);
  const [salaryWaNotice, setSalaryWaNotice] = useState<string | null>(null);
  const justEffectedSalaryIdsRef = useRef<Set<string>>(new Set());
  const autoSalaryWaTriedRef = useRef<Set<string>>(new Set());
  const autoSalaryWaRunningRef = useRef(false);

  useEffect(() => {
    if (!user || !workspaceOwnerId) {
      setSentSalaryKeys(new Set());
      autoSalaryWaTriedRef.current.clear();
      justEffectedSalaryIdsRef.current.clear();
      return;
    }
    setSentSalaryKeys(loadSentSalarySlipKeys(workspaceOwnerId));
  }, [user, workspaceOwnerId]);

  const cashierRecipients = useMemo(
    () => resolveCashierRecipients(workbook),
    [workbook.posUsers, workbook.staff]
  );

  const pendingSalarySlips = useMemo(
    () =>
      workbook.expenses
        .filter(
          (exp) =>
            isEffectedCashierSalaryExpense(exp) &&
            !sentSalaryKeys.has(getCashierSalarySlipKey(exp))
        )
        .sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    [workbook.expenses, sentSalaryKeys]
  );

  const handleMarkSalarySent = useCallback(
    (slipKey: string) => {
      if (!user || !workspaceOwnerId) return;
      const updated = markSalarySlipSent(workspaceOwnerId, slipKey);
      setSentSalaryKeys(updated);
    },
    [user, workspaceOwnerId]
  );

  const handleMarkAllSalariesSent = useCallback(
    (slipKeys: string[]) => {
      if (!user || !workspaceOwnerId) return;
      let latest = loadSentSalarySlipKeys(workspaceOwnerId);
      for (const k of slipKeys) {
        latest = markSalarySlipSent(workspaceOwnerId, k);
      }
      setSentSalaryKeys(latest);
      setSalaryWaModalOpen(false);
    },
    [user, workspaceOwnerId]
  );

  useEffect(() => {
    if (!autoSalarySig) {
      lastAutoSalarySigRef.current = null;
      return;
    }
    if (
      !authReady ||
      !user ||
      !user.emailVerified ||
      dataLoading ||
      automationRunning
    ) {
      return;
    }
    if (
      autoSalaryRunningRef.current ||
      chronoRefRunningRef.current ||
      lastAutoSalarySigRef.current === autoSalarySig
    ) {
      return;
    }

    autoSalaryRunningRef.current = true;
    lastAutoSalarySigRef.current = autoSalarySig;
    const newlyPaidIds = automationPlan.cashierSalaryUpdates
      .filter((u) => u.status === 'Paid' && u.amount > 0)
      .map((u) => u.id);
    void runLedgerAutomation(
      workspaceOwnerId,
      Boolean(workbook.profile),
      workbook,
      automationPlan,
      new Set<AutomationTaskKind>(['cashier_salary'])
    )
      .then(({ appliedCount, summary, skippedPaths }) => {
        if (skippedPaths && skippedPaths.length > 0) {
          console.warn('[auto-salary] Skipped legacy entries:', skippedPaths);
        }
        if (appliedCount > 0 && newlyPaidIds.length > 0) {
          for (const id of newlyPaidIds) {
            justEffectedSalaryIdsRef.current.add(id);
          }
        }
      })
      .catch((err) => {
        console.warn(
          '[auto-salary] Background sync error:',
          err instanceof Error ? err.message : err
        );
      })
      .finally(() => {
        autoSalaryRunningRef.current = false;
      });
  }, [
    authReady,
    user,
    dataLoading,
    automationRunning,
    autoSalarySig,
    automationPlan,
    workbook,
    workspaceOwnerId,
  ]);

  const chronoRefRunningRef = useRef(false);
  const lastChronoRefSigRef = useRef<string | null>(null);
  const chronoPlan = automationPlan.chronologicalRefPlan;
  const chronoRefSig = useMemo(() => {
    if (!user || chronoPlan.totalChanges === 0) return '';
    return [
      workspaceOwnerId,
      ...chronoPlan.expenseUpdates.map((u) => `E:${u.id}:${u.newRefNo}`),
      ...chronoPlan.inventoryUpdates.map((u) => `I:${u.id}:${u.newSku}`),
      ...chronoPlan.purchaseUpdates.map((u) => `P:${u.id}:${u.newPurchaseNo}:${u.newSku || ''}`),
      ...chronoPlan.posReceiptUpdates.map((u) => `R:${u.id}:${u.newReceiptNo}`),
      ...chronoPlan.saleUpdates.map((u) => `S:${u.id}:${u.newInvoiceNo}`),
      ...chronoPlan.posAccountUpdates.map((u) => `A:${u.id}:${u.newRefNo}:${u.newDescription}`),
      ...chronoPlan.creditUpdates.map((u) => `C:${u.id}:${u.newCreditRef || ''}:${u.newReceiptNo || ''}`),
      ...chronoPlan.onlineOrderUpdates.map((u) => `O:${u.id}:${u.newOrderNo}`),
      ...chronoPlan.customerUpdates.map((u) => `CU:${u.id}:${u.newCode}`),
      ...chronoPlan.supplierUpdates.map((u) => `SU:${u.id}:${u.newCode}`),
      ...chronoPlan.staffUpdates.map((u) => `ST:${u.id}:${u.newEmployeeCode}`),
    ].join('|');
  }, [user, chronoPlan, workspaceOwnerId]);

  useEffect(() => {
    if (!chronoRefSig) {
      lastChronoRefSigRef.current = null;
      return;
    }
    if (
      !authReady ||
      !user ||
      !user.emailVerified ||
      dataLoading ||
      automationRunning ||
      Boolean(autoSalarySig && lastAutoSalarySigRef.current !== autoSalarySig)
    ) {
      return;
    }
    if (
      chronoRefRunningRef.current ||
      autoSalaryRunningRef.current ||
      lastChronoRefSigRef.current === chronoRefSig
    ) {
      return;
    }

    chronoRefRunningRef.current = true;
    lastChronoRefSigRef.current = chronoRefSig;
    void runLedgerAutomation(
      workspaceOwnerId,
      Boolean(workbook.profile),
      workbook,
      automationPlan,
      new Set<AutomationTaskKind>(['chronological_refs'])
    )
      .then(({ appliedCount, summary, skippedPaths }) => {
        if (skippedPaths && skippedPaths.length > 0) {
          console.warn('[chrono-refs] Skipped legacy entries:', skippedPaths);
        }
      })
      .catch((err) => {
        console.warn(
          '[chrono-refs] Background sync error:',
          err instanceof Error ? err.message : err
        );
      })
      .finally(() => {
        chronoRefRunningRef.current = false;
      });
  }, [
    authReady,
    user,
    dataLoading,
    automationRunning,
    autoSalarySig,
    chronoRefSig,
    automationPlan,
    workbook,
    workspaceOwnerId,
  ]);

  useEffect(() => {
    if (
      !authReady ||
      !user ||
      !user.emailVerified ||
      dataLoading ||
      !isBrowserOnline() ||
      !syncMeta.lastSyncedAt ||
      pendingSalarySlips.length === 0 ||
      autoSalaryWaRunningRef.current
    ) {
      return;
    }

    const untried = pendingSalarySlips.filter(
      (slip) => !autoSalaryWaTriedRef.current.has(getCashierSalarySlipKey(slip))
    );
    if (untried.length === 0) return;

    const bizName =
      workbook.profile?.businessName?.trim() || branding.businessName || 'Your Business';
    const curr = workbook.profile?.currency || 'UGX';
    const validRecipients = cashierRecipients.filter((r) => Boolean(r.intlPhone));
    const shouldPromptModal = untried.some((s) => justEffectedSalaryIdsRef.current.has(s.id));

    autoSalaryWaRunningRef.current = true;
    for (const s of untried) {
      autoSalaryWaTriedRef.current.add(getCashierSalarySlipKey(s));
    }

    void (async () => {
      try {
        if (validRecipients.length === 0) {
          setSalaryWaNotice(
            'Add a valid cashier phone number in User Management or Staff to enable direct WhatsApp delivery.'
          );
          if (shouldPromptModal) setSalaryWaModalOpen(true);
          return;
        }

        const idToken = await user.getIdToken();
        let apiConfigured = true;
        let totalSent = 0;
        let anyFailed = false;

        for (const slip of untried) {
          const slipKey = getCashierSalarySlipKey(slip);
          let slipAllOk = true;
          let slipSent = 0;

          for (const recipient of validRecipients) {
            const message = buildCashierSalaryWhatsAppMessage(slip, recipient.name, bizName, curr);
            const res = await fetch('/api/whatsapp/send-salary', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${idToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                recipients: [{ name: recipient.name, phone: recipient.phone }],
                message,
              }),
            });

            if (!res.ok) {
              slipAllOk = false;
              anyFailed = true;
              continue;
            }
            const data = (await res.json()) as {
              configured?: boolean;
              sent?: number;
              failed?: number;
            };
            if (data.configured === false) {
              apiConfigured = false;
              slipAllOk = false;
              break;
            }
            if ((data.sent || 0) > 0 && (data.failed || 0) === 0) {
              slipSent += data.sent || 0;
              totalSent += data.sent || 0;
            } else {
              slipAllOk = false;
              anyFailed = true;
            }
          }

          if (!apiConfigured) break;

          if (slipAllOk && slipSent > 0) {
            const updated = markSalarySlipSent(workspaceOwnerId, slipKey);
            setSentSalaryKeys(updated);
            justEffectedSalaryIdsRef.current.delete(slip.id);
          }
        }

        if (!apiConfigured) {
          setSalaryWaNotice(
            'Ready to send via WhatsApp link below. Configure WhatsApp Business Cloud API keys in server secrets for hands-free background sending.'
          );
          if (shouldPromptModal) setSalaryWaModalOpen(true);
        } else if (anyFailed) {
          setSalaryWaNotice(
            'Some automatic WhatsApp salary messages could not be delivered. You can send them directly below.'
          );
          if (shouldPromptModal) setSalaryWaModalOpen(true);
        } else if (totalSent > 0) {
          setSalaryWaNotice(null);
          setExportedFile(
            `WhatsApp salary confirmation sent to ${validRecipients.map((r) => r.name).join(', ')}`
          );
          window.setTimeout(() => setExportedFile(null), 5000);
        }
      } catch {
        setSalaryWaNotice(
          'Could not reach the automatic WhatsApp service. Use the one-click WhatsApp button below.'
        );
        if (shouldPromptModal) setSalaryWaModalOpen(true);
      } finally {
        autoSalaryWaRunningRef.current = false;
      }
    })();
  }, [
    authReady,
    user,
    dataLoading,
    syncMeta.lastSyncedAt,
    pendingSalarySlips,
    cashierRecipients,
    workbook.profile,
    branding.businessName,
  ]);

  const openOfflineSession = async (session: OfflineSessionUser) => {
    const snap = await loadOfflineWorkbookSnapshot(session.uid);
    setOfflineSnapshot(snap);
    setOfflineSession(session);
    if (snap?.data?.profile) {
      syncBrandingFromProfile(snap.data.profile);
    }
    setAuthError(null);
    setAuthNotice(null);
  };

  const PENDING_ANDROID_AUTH_KEY = 'ledgersheet_pending_android_google_auth';

  const generateAuthState = () => {
    const bytes = new Uint8Array(24);
    if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i += 1) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  };

  const isAndroidPackagedRuntime = () => {
    if (typeof window === 'undefined') return false;
    return Boolean(
      window.ledgerDesktop?.isAndroid ||
        (window.location.hostname === 'localhost' &&
          window.location.protocol === 'https:' &&
          !window.location.port)
    );
  };

  const isDesktopPackagedRuntime = () => {
    if (typeof window === 'undefined') return false;
    return Boolean(
      !isAndroidPackagedRuntime() &&
        window.location.hostname === 'localhost' &&
        window.location.port === '47615'
    );
  };

  const completeSignedInGoogleUser = useCallback(
    (signedInUser: User, shouldRememberOffline: boolean) => {
      setDesktopLocked(false);
      setTerminalLocked(false);
      recordAuthAuditEvent({
        actor: signedInUser.displayName || signedInUser.email || 'Google User',
        method: 'google',
        outcome: 'success',
        detail: `Signed in via Google (${signedInUser.email || 'no email'}).`,
      });
      if (shouldRememberOffline) {
        const summary = saveOfflineGoogleAccount(signedInUser);
        setOfflineAccount(summary);
      }
      setAuthError(null);
      setAuthNotice(null);
    },
    []
  );

  const handleAndroidAuthCallbackUrl = useCallback(
    async (rawUrl: string) => {
      const cleanUrl = (rawUrl || '').trim();
      if (!cleanUrl || !cleanUrl.toLowerCase().startsWith('ledgersheet://auth-callback')) return;

      const hashIndex = cleanUrl.indexOf('#');
      const queryIndex = cleanUrl.indexOf('?');
      const rawParams =
        hashIndex >= 0
          ? cleanUrl.slice(hashIndex + 1)
          : queryIndex >= 0
            ? cleanUrl.slice(queryIndex + 1)
            : '';
      const params = new URLSearchParams(rawParams);
      const returnedState = params.get('state') || '';
      const idToken = params.get('id_token') || '';
      const accessToken = params.get('access_token') || '';
      const errorParam = params.get('error') || '';

      let expectedState = '';
      let shouldRememberOffline = rememberOffline;
      try {
        const rawSaved = window.localStorage.getItem(PENDING_ANDROID_AUTH_KEY);
        if (rawSaved) {
          const parsed = JSON.parse(rawSaved) as {
            state?: string;
            rememberOffline?: boolean;
            expiresAt?: number;
          };
          if (parsed.expiresAt && Date.now() < parsed.expiresAt && parsed.state) {
            expectedState = parsed.state;
            if (typeof parsed.rememberOffline === 'boolean') {
              shouldRememberOffline = parsed.rememberOffline;
            }
          }
        }
        window.localStorage.removeItem(PENDING_ANDROID_AUTH_KEY);
      } catch {
        // ignore storage errors
      }
      try {
        window.ledgerDesktop?.consumePendingGoogleAuth?.();
      } catch {
        // ignore bridge cleanup errors
      }

      if (!expectedState || returnedState !== expectedState) {
        setAuthLoading(false);
        setAuthError('Google sign-in session expired or did not match. Please try again.');
        return;
      }

      if (errorParam === 'cancelled') {
        setAuthLoading(false);
        setAuthNotice('Google sign-in was cancelled.');
        return;
      }

      if (errorParam) {
        setAuthLoading(false);
        setAuthError(errorParam);
        return;
      }

      setAuthLoading(true);
      setAuthError(null);
      setAuthNotice('Completing Google sign-in...');
      try {
        const signedInUser = await signInWithGoogleTokens(idToken, accessToken);
        completeSignedInGoogleUser(signedInUser, shouldRememberOffline);
      } catch (err) {
        recordAuthAuditEvent({
          actor: 'Google User',
          method: 'google',
          outcome: 'failed',
          detail: formatAuthError(err),
        });
        setAuthNotice(null);
        setAuthError(formatAuthError(err));
      } finally {
        setAuthLoading(false);
      }
    },
    [completeSignedInGoogleUser, rememberOffline]
  );

  const desktopPollRunIdRef = useRef(0);

  useEffect(() => {
    let active = true;

    void consumePendingGoogleRedirect()
      .then((redirectedUser) => {
        if (active && redirectedUser) {
          completeSignedInGoogleUser(redirectedUser, rememberOffline);
        }
      })
      .catch((err) => {
        if (active) {
          setAuthError(formatAuthError(err));
        }
      });

    window.__ledgerOnGoogleAuthCallback = (callbackUrl: string) => {
      if (active) {
        void handleAndroidAuthCallbackUrl(callbackUrl);
      }
    };

    const checkPendingAndroidAuth = () => {
      if (!active || !window.ledgerDesktop?.consumePendingGoogleAuth) return;
      const pendingUrl = window.ledgerDesktop.consumePendingGoogleAuth();
      if (pendingUrl) {
        void handleAndroidAuthCallbackUrl(pendingUrl);
      }
    };

    checkPendingAndroidAuth();
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        checkPendingAndroidAuth();
      }
    };
    window.addEventListener('focus', checkPendingAndroidAuth);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      active = false;
      desktopPollRunIdRef.current += 1;
      if (window.__ledgerOnGoogleAuthCallback) {
        delete window.__ledgerOnGoogleAuthCallback;
      }
      window.removeEventListener('focus', checkPendingAndroidAuth);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [completeSignedInGoogleUser, handleAndroidAuthCallbackUrl, rememberOffline]);

  const probeGoogleAuthBridge = async (): Promise<boolean> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(resolveAiApiUrl('/api/google-auth-bridge?ping=1'), {
        method: 'GET',
        signal: controller.signal,
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      window.clearTimeout(timer);
    }
  };

  const openExternalBrowserUrl = (url: string) => {
    if (window.ledgerDesktop?.openExternal) {
      window.ledgerDesktop.openExternal(url);
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleGoogleSignIn = async () => {
    setDesktopLocked(false);
    setTerminalLocked(false);
    if (!isBrowserOnline()) {
      setAuthError(
        'Google sign-in requires an internet connection. Sign in offline with your saved password, Offline Unlock PIN, or staff Username & PIN.'
      );
      return;
    }
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const hint = getLastWorkspaceEmail().trim();

      if (isAndroidPackagedRuntime()) {
        if (
          typeof window !== 'undefined' &&
          window.ledgerAndroidAuth &&
          typeof window.ledgerAndroidAuth.requestWorkspaceToken === 'function'
        ) {
          try {
            const res = await window.ledgerAndroidAuth.requestWorkspaceToken(
              ['openid', 'email', 'profile'],
              { hint }
            );
            if (res?.accessToken) {
              const signedInUser = await signInWithGoogleTokens(undefined, res.accessToken);
              completeSignedInGoogleUser(signedInUser, rememberOffline);
              return;
            }
          } catch (nativeErr: unknown) {
            const errObj =
              nativeErr && typeof nativeErr === 'object'
                ? (nativeErr as { code?: string; message?: string })
                : null;
            const code = errObj?.code || '';
            const rawMsg =
              errObj?.message || (nativeErr instanceof Error ? nativeErr.message : String(nativeErr));
            if (code === 'cancelled' || rawMsg.toLowerCase().includes('cancel')) {
              setAuthNotice('Google sign-in was cancelled.');
              return;
            }
            if (
              code === 'network_error' ||
              rawMsg.toLowerCase().includes('network') ||
              !navigator.onLine
            ) {
              setAuthError('Network error connecting to Google. Please check your internet connection.');
              return;
            }
            if (
              code === 'forbidden' ||
              code === 'permission_denied' ||
              rawMsg.toLowerCase().includes('denied')
            ) {
              setAuthError('Permission was denied for Google sign-in.');
              return;
            }
            // If native authorization fails with another code, fall through to browser bridge fallback
          }
        }

        if (!window.ledgerDesktop?.supportsExternalGoogleAuth) {
          setAuthError(
            'Install the latest Android APK update to enable Google sign-in on this device, or sign in with your email and password.'
          );
          return;
        }
        const bridgeAvailable = await probeGoogleAuthBridge();
        if (!bridgeAvailable) {
          setAuthError(
            'Could not reach the online Google sign-in service. Check your connection or sign in with email and password.'
          );
          return;
        }
        const state = generateAuthState();
        try {
          window.localStorage.setItem(
            PENDING_ANDROID_AUTH_KEY,
            JSON.stringify({
              state,
              rememberOffline,
              expiresAt: Date.now() + 10 * 60 * 1000,
            })
          );
        } catch {
          // ignore storage errors
        }
        const params = new URLSearchParams({
          platform: 'android',
          state,
          callback: 'ledgersheet://auth-callback',
        });
        if (hint) params.set('login_hint', hint);
        const bridgeUrl = `${resolveAiApiUrl('/api/google-auth-bridge')}?${params.toString()}`;
        setAuthNotice(
          'Complete Google sign-in in your browser, then tap Return to App if it does not switch back automatically.'
        );
        openExternalBrowserUrl(bridgeUrl);
        return;
      }

      if (isDesktopPackagedRuntime()) {
        const bridgeAvailable = await probeGoogleAuthBridge();
        if (bridgeAvailable) {
          const state = generateAuthState();
          const params = new URLSearchParams({
            platform: 'desktop',
            state,
            callback: 'http://localhost:47615/google-auth-callback',
          });
          if (hint) params.set('login_hint', hint);
          const bridgeUrl = `${resolveAiApiUrl('/api/google-auth-bridge')}?${params.toString()}`;
          const pollRunId = desktopPollRunIdRef.current + 1;
          desktopPollRunIdRef.current = pollRunId;

          setAuthNotice('Complete Google sign-in in your browser window to return automatically.');
          setAuthLoading(false);
          openExternalBrowserUrl(bridgeUrl);

          void (async () => {
            try {
              const deadline = Date.now() + 120_000;
              while (Date.now() < deadline && desktopPollRunIdRef.current === pollRunId) {
                await new Promise((resolve) => window.setTimeout(resolve, 1000));
                if (desktopPollRunIdRef.current !== pollRunId || auth.currentUser) return;

                let pollRes: Response;
                try {
                  pollRes = await fetch(`/google-auth-poll?state=${encodeURIComponent(state)}`, {
                    cache: 'no-store',
                  });
                } catch {
                  continue;
                }
                if (!pollRes.ok) {
                  throw new Error('Could not complete Google sign-in handoff.');
                }
                const payload = (await pollRes.json()) as {
                  status?: string;
                  idToken?: string;
                  accessToken?: string;
                  error?: string;
                };
                if (payload.status === 'pending') continue;
                if (payload.status === 'error') {
                  if (payload.error === 'cancelled') {
                    setAuthNotice('Google sign-in was cancelled.');
                    return;
                  }
                  throw new Error(payload.error || 'Google sign-in failed.');
                }
                if (payload.status === 'complete') {
                  setAuthLoading(true);
                  const signedInUser = await signInWithGoogleTokens(
                    payload.idToken,
                    payload.accessToken
                  );
                  completeSignedInGoogleUser(signedInUser, rememberOffline);
                  setAuthLoading(false);
                  return;
                }
              }
              if (desktopPollRunIdRef.current === pollRunId && !auth.currentUser) {
                setAuthNotice(null);
                setAuthError('Google sign-in timed out. Please try again.');
              }
            } catch (pollErr) {
              if (desktopPollRunIdRef.current === pollRunId && !auth.currentUser) {
                recordAuthAuditEvent({
                  actor: 'Google User',
                  method: 'google',
                  outcome: 'failed',
                  detail: formatAuthError(pollErr),
                });
                setAuthNotice(null);
                setAuthError(formatAuthError(pollErr));
                setAuthLoading(false);
              }
            }
          })();
          return;
        }
      }

      const result = await signInWithGoogleAccount(hint);
      if (result.redirected || !result.user) {
        setAuthNotice('Redirecting to Google sign-in...');
        return;
      }
      completeSignedInGoogleUser(result.user, rememberOffline);
    } catch (err) {
      recordAuthAuditEvent({
        actor: 'Google User',
        method: 'google',
        outcome: 'failed',
        detail: formatAuthError(err),
      });
      setAuthNotice(null);
      setAuthError(formatAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleUsernamePinSignIn = async (username: string, pin: string) => {
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const res = await verifyOperatorUsernamePin(username, pin);
      if (!res.ok) {
        setAuthError(res.message);
        return;
      }
      const snap = await loadOfflineWorkbookSnapshot(res.operator.ownerId);
      setOfflineSnapshot(snap);
      setOfflineOperator(res.operator);
      setOfflineSession({
        uid: res.operator.ownerId,
        email: res.operator.email || res.ownerEmail || `${res.operator.username}@terminal`,
        displayName: res.operator.fullName,
        emailVerified: true,
        authMethod: 'password',
        unlockedAt: new Date().toISOString(),
      });
      saveActiveOperatorId(res.operator.ownerId, res.operator.id);
      if (snap?.data?.profile) {
        syncBrandingFromProfile(snap.data.profile);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleOfflinePinSignIn = async (email: string, pin: string) => {
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const check = await verifyOfflineSignIn(email, pin, 'pin');
      if (!check.ok) {
        setAuthError(check.message);
        return;
      }
      setOfflineOperator(null);
      await openOfflineSession(check.session);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    setDesktopLocked(false);
    setTerminalLocked(false);
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      if (!isBrowserOnline()) {
        const check = await verifyOfflineSignIn(email, password, 'password');
        if (!check.ok) {
          recordAuthAuditEvent({
            actor: email,
            method: 'email',
            outcome: 'failed',
            detail: check.message,
          });
          setAuthError(check.message);
          return;
        }
        setOfflineOperator(null);
        await openOfflineSession(check.session);
        return;
      }
      const cred = await signInWithEmailAndPassword(auth, email, password);
      recordAuthAuditEvent({
        actor: cred.user.displayName || cred.user.email || email,
        method: 'email',
        outcome: 'success',
        detail: `Signed in via Email & Password (${cred.user.email || email}).`,
      });
      if (rememberOffline) {
        const summary = await saveOfflinePasswordVerifier(cred.user, password);
        if (summary) setOfflineAccount(summary);
      } else {
        clearOfflineAccount();
        setOfflineAccount(null);
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/network-request-failed') {
        const check = await verifyOfflineSignIn(email, password, 'password');
        if (check.ok) {
          setOfflineOperator(null);
          await openOfflineSession(check.session);
          return;
        }
        setAuthError(check.message);
        return;
      }
      const msg = formatAuthError(err);
      recordAuthAuditEvent({
        actor: email,
        method: 'email',
        outcome: 'failed',
        detail: msg,
      });
      setAuthError(msg);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleEmailSignUp = async (fullName: string, email: string, password: string) => {
    setDesktopLocked(false);
    setTerminalLocked(false);
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (fullName) {
        await updateProfile(cred.user, { displayName: fullName });
      }
      if (rememberOffline) {
        const summary = await saveOfflinePasswordVerifier(cred.user, password);
        if (summary) setOfflineAccount(summary);
      }
      await sendEmailVerification(cred.user);
      setAuthNotice(`Verification link sent to ${email}. Check your inbox to unlock the workbook sheets.`);
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePasswordReset = async (email: string) => {
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await sendPasswordResetEmail(auth, email);
      setAuthNotice(`Password reset link sent to ${email}. Check your inbox.`);
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const canDesktopLock = (uid: string) => {
    const saved = getOfflineAccountSummary();
    return Boolean(saved && saved.uid === uid && (saved.hasPinVerifier || saved.hasPasswordVerifier));
  };

  const handleSignOut = async () => {
    // Desktop: lock instead of ending the session, so the workbook stays editable offline.
    if ('ledgerDesktop' in window && user && canDesktopLock(user.uid)) {
      clearWorkspaceAccessToken();
      setOfflineAccount(getOfflineAccountSummary());
      setDesktopLocked(true);
      return;
    }
    await endSession();
  };

  const endSession = async () => {
    if ('ledgerDesktop' in window && !isBrowserOnline()) return;
    if (user) {
      recordAuthAuditEvent({
        actor: activePosUser?.fullName || user.displayName || user.email || 'User',
        username: activePosUser?.username,
        role: activePosUser?.role || 'Owner',
        method: 'system',
        outcome: 'sign_out',
        detail: 'Signed out of workspace session.',
      });
    }
    setDesktopLocked(false);
    setTerminalLocked(false);
    setLinkedWorkspace(null);
    clearActiveOperatorId();
    clearWorkspaceAccessToken();
    clearLastWorkspaceEmail();
    await signOut(auth);
    setAuthError(null);
    setAuthNotice(null);
    setActiveSheet('dashboard');
  };

  const handleSaveProfile = async (input: Partial<BusinessProfile>) => {
    if (!user || !workspaceOwnerId) return;
    if (linkedWorkspace) {
      throw new Error('Only the primary workspace owner can update the Business Profile settings.');
    }
    const saved = await saveBusinessProfile(workspaceOwnerId, Boolean(workbook.profile), input);
    setWorkbook((prev) => ({ ...prev, profile: saved }));
    syncBrandingFromProfile(saved);
  };

  const handleLoadSample = async () => {
    if (!user || !workspaceOwnerId) return;
    if (linkedWorkspace) {
      setBannerError('Only the primary workspace owner can load sample data into this workspace.');
      return;
    }
    setLoadingSample(true);
    try {
      const sample = await loadSampleWorkbookData(workspaceOwnerId, Boolean(workbook.profile));
      setWorkbook(sample);
    } finally {
      setLoadingSample(false);
    }
  };

  const handleExportExcel = async (selectedYear?: string) => {
    setExportingExcel(true);
    setBannerError(null);
    try {
      const filename = await generateAndDownloadExcelWorkbook(
        workbook,
        branding.welcomeMessage,
        selectedYear
      );
      setExportedFile(filename);
      window.setTimeout(() => setExportedFile(null), 5000);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to generate Excel workbook.');
    } finally {
      setExportingExcel(false);
    }
  };

  const handleDownloadVBA = () => {
    const biz = workbook.profile?.businessName || branding.businessName || DEFAULT_BUSINESS_NAME;
    const loc = workbook.profile ? formatLocationFromProfile(workbook.profile) : branding.location || DEFAULT_LOCATION;
    const filename = downloadVBAMacroModule({
      businessName: biz,
      location: loc,
      welcomeMessage: branding.welcomeMessage || DEFAULT_WELCOME_MESSAGE,
      currency: workbook.profile?.currency || 'UGX',
    });
    setExportedFile(filename);
    window.setTimeout(() => setExportedFile(null), 5000);
  };

  const getVbaOptions = () => ({
    businessName: workbook.profile?.businessName || branding.businessName || DEFAULT_BUSINESS_NAME,
    location: workbook.profile
      ? formatLocationFromProfile(workbook.profile)
      : branding.location || DEFAULT_LOCATION,
    welcomeMessage: branding.welcomeMessage || DEFAULT_WELCOME_MESSAGE,
    currency: workbook.profile?.currency || ('UGX' as const),
  });

  const handleDownloadFormBuilder = () => {
    const filename = downloadFormBuilderBAS(getVbaOptions());
    setExportedFile(filename);
    window.setTimeout(() => setExportedFile(null), 5000);
  };

  const handleOpenFormPreview = () => {
    setFormPreviewOpen(true);
  };

  const handleUpdateWelcomeMessage = (msg: string) => {
    persistBranding({ ...branding, welcomeMessage: msg });
  };

  const handleTriggerBackgroundAutomation = async (selectedKinds?: Set<AutomationTaskKind>) => {
    if (!user || !workspaceOwnerId || automationRunning) return;
    const kindsToRun =
      selectedKinds ||
      new Set<AutomationTaskKind>(automationPlan.tasks.map((t) => t.kind));
    if (kindsToRun.size === 0) return;

    setAutomationRunning(true);
    try {
      const { appliedCount, summary } = await runLedgerAutomation(
        workspaceOwnerId,
        Boolean(workbook.profile),
        workbook,
        automationPlan,
        kindsToRun
      );
      if (appliedCount > 0) {
        setAutomationResult(summary);
      }
    } catch (err) {
      console.warn('[ledger-automation] Background automation silent error:', err);
    } finally {
      setAutomationRunning(false);
    }
  };

  const handleOpenAutomation = () => {
    // Run automation quietly in the background without popping up any modal or notification banner
    void handleTriggerBackgroundAutomation();
  };

  const handleRunAutomation = async (selectedKinds: Set<AutomationTaskKind>) => {
    await handleTriggerBackgroundAutomation(selectedKinds);
  };

  const handleSeedPosSample = async () => {
    if (!user || !workspaceOwnerId) return;
    setSeedingPos(true);
    setBannerError(null);
    try {
      const ownerName = user.displayName || workbook.profile?.businessName || 'Samuel Mukasa';
      const sellerTin = workbook.profile?.taxId || 'TIN-1018492034';
      const { users, entries, receipts, createdProfile } = await seedUgandanPosSetup(
        workspaceOwnerId,
        Boolean(workbook.profile),
        ownerName,
        sellerTin
      );
      setWorkbook((prev) => ({
        ...prev,
        profile: prev.profile || createdProfile,
        posUsers: [...users, ...prev.posUsers.filter((u) => !users.some((nu) => nu.id === u.id))],
        posAccounts: [...entries, ...prev.posAccounts.filter((e) => !entries.some((ne) => ne.id === e.id))],
        posReceipts: [...receipts, ...prev.posReceipts.filter((r) => !receipts.some((nr) => nr.id === r.id))],
      }));
      if (users[0]) {
        setActivePosUserId(users[0].id);
      }
      setExportedFile('POS sample team & wallets loaded');
      window.setTimeout(() => setExportedFile(null), 4000);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Could not load sample POS setup.');
    } finally {
      setSeedingPos(false);
    }
  };

  const openOperatorSwitcher = () => {
    const activeUsers = workbook.posUsers.filter((u) => u.status === 'Active');
    if (activeUsers.length === 0) {
      setActiveSheet('users');
      return;
    }
    setPinTargetId(activePosUserId || activeUsers[0].id);
    setPinInput('');
    setPinError(null);
    setPinModalOpen(true);
  };

  const handleVerifyOperatorPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const target = workbook.posUsers.find((u) => u.id === pinTargetId && u.status === 'Active');
    if (!target) {
      setPinError('Please choose an active staff member.');
      return;
    }
    if (!pinInput.trim()) {
      setPinError('Enter the 4–6 digit PIN to switch operator.');
      return;
    }
    setPinChecking(true);
    setPinError(null);
    try {
      const candidateHash = await hashPosPin(workspaceOwnerId, pinInput.trim());
      if (candidateHash !== target.pinHash) {
        recordAuthAuditEvent({
          actor: target.fullName,
          username: target.username,
          role: target.role,
          method: 'pin',
          outcome: 'failed',
          detail: 'Failed operator switch PIN attempt.',
        });
        setPinError('Incorrect PIN. Please try again.');
        return;
      }
      setActivePosUserId(target.id);
      saveActiveOperatorId(workspaceOwnerId, target.id);
      recordAuthAuditEvent({
        actor: target.fullName,
        username: target.username,
        role: target.role,
        method: 'pin',
        outcome: 'switched',
        detail: `Switched active terminal operator to @${target.username}.`,
      });
      setPinModalOpen(false);
      setPinInput('');
    } finally {
      setPinChecking(false);
    }
  };

  if (!authReady || (user && user.emailVerified && !membershipResolved)) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] flex items-center justify-center">
        <div className="text-sm text-[#4E2B16]">Loading workbook...</div>
      </div>
    );
  }

  if (user && desktopLocked && offlineAccount && canDesktopLock(user.uid)) {
    return (
      <DesktopLockScreen
        account={offlineAccount}
        onUnlock={() => setDesktopLocked(false)}
        onSwitchAccount={() => void endSession()}
      />
    );
  }

  if (user && user.emailVerified && terminalLocked) {
    return (
      <TerminalLockScreen
        businessName={workbook.profile?.businessName || branding.businessName || DEFAULT_BUSINESS_NAME}
        signedInEmail={user.email || ''}
        operators={workbook.posUsers}
        onUnlockWithPin={async (uname, pin) => {
          const res = await verifyOperatorUsernamePin(uname, pin, {
            ownerId: workspaceOwnerId,
            ownerEmail: user.email || '',
            ownerDisplayName: user.displayName || 'Workspace Owner',
            posUsers: workbook.posUsers,
          });
          if (!res.ok) return res.message;
          setActivePosUserId(res.operator.id);
          saveActiveOperatorId(workspaceOwnerId, res.operator.id);
          setTerminalLocked(false);
          return null;
        }}
        onSwitchWithEmailPassword={async (email, password) => {
          if (!isBrowserOnline()) {
            return 'Internet connection is required to switch Email & Password accounts.';
          }
          try {
            const cred = await signInWithEmailAndPassword(auth, email, password);
            recordAuthAuditEvent({
              actor: cred.user.displayName || cred.user.email || email,
              method: 'email',
              outcome: 'switched',
              detail: `Switched cloud account to ${cred.user.email || email}.`,
            });
            setTerminalLocked(false);
            return null;
          } catch (err) {
            const msg = formatAuthError(err);
            recordAuthAuditEvent({
              actor: email,
              method: 'email',
              outcome: 'failed',
              detail: msg,
            });
            return msg;
          }
        }}
        onSignOut={endSession}
      />
    );
  }

  if (!user) {
    if (offlineSession) {
      return (
        <OfflineWorkspaceView
          session={offlineSession}
          activeOperator={offlineOperator}
          workbook={offlineSnapshot?.data || EMPTY_DATA}
          snapshotSavedAt={offlineSnapshot?.savedAt || null}
          orderFormUrl={orderFormUrl}
          onOrderFormUrlChange={handleOrderFormUrlChange}
          isOnline={isOnline}
          onSignInOnline={() => {
            setOfflineSession(null);
            setOfflineOperator(null);
            setOfflineSnapshot(null);
            setAuthError(null);
            setAuthNotice(
              isOnline
                ? 'Sign in below to reconnect to live sync.'
                : 'Connect to the internet to switch to an online session.'
            );
          }}
          onLockOffline={() => {
            setOfflineSession(null);
            setOfflineOperator(null);
            setOfflineSnapshot(null);
          }}
        />
      );
    }
    return (
      <>
        <SignInView
          branding={branding}
          onEmailSignIn={handleEmailSignIn}
          onEmailSignUp={handleEmailSignUp}
          onPasswordReset={handlePasswordReset}
          onGoogleSignIn={handleGoogleSignIn}
          onOpenChangePassword={(initialEmail) => {
            setChangePasswordEmail(initialEmail);
            setChangePasswordOpen(true);
          }}
          loading={authLoading}
          error={authError}
          notice={authNotice}
          onClearFeedback={() => {
            setAuthError(null);
            setAuthNotice(null);
          }}
          isOnline={isOnline}
          offlineAccount={offlineAccount}
          rememberOffline={rememberOffline}
          onToggleRememberOffline={setRememberOffline}
          onOfflinePinSignIn={handleOfflinePinSignIn}
          onUsernamePinSignIn={handleUsernamePinSignIn}
          terminalRoster={terminalRoster}
        />
        <ChangePasswordModal
          open={changePasswordOpen}
          onClose={() => setChangePasswordOpen(false)}
          branding={branding}
          user={null}
          initialEmail={changePasswordEmail}
        />
      </>
    );
  }

  if (!user.emailVerified) {
    return (
      <div className="min-h-screen bg-[#EEF2F6] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-sm">
          <div className="mx-auto w-12 h-12 rounded-full bg-teal-50 text-teal-700 flex items-center justify-center mb-4">
            <Mail className="w-6 h-6" />
          </div>
          <h2 className="font-display text-xl font-bold text-[#1C0E05]">Verify your email address</h2>
          <p className="text-sm text-[#3E200F] mt-2 leading-relaxed">
            To protect the grain shop sheets and Excel exports from unauthorized access, please click the verification link sent to{' '}
            <span className="font-medium text-[#1C0E05]">{user.email}</span>.
          </p>
          {authNotice && (
            <div className="mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              {authNotice}
            </div>
          )}
          {authError && (
            <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {authError}
            </div>
          )}
          <div className="mt-6 space-y-2.5">
            <button
              type="button"
              disabled={verifyingCheck}
              onClick={async () => {
                setVerifyingCheck(true);
                setAuthError(null);
                try {
                  await user.reload();
                  if (auth.currentUser?.emailVerified) {
                    setUser({ ...auth.currentUser } as User);
                    window.location.reload();
                  } else {
                    setAuthError('Email is not verified yet. Please check your inbox and try again.');
                  }
                } finally {
                  setVerifyingCheck(false);
                }
              }}
              className="w-full py-2.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
            >
              {verifyingCheck ? 'Checking...' : "I've Verified — Open Workbook"}
            </button>
            <button
              type="button"
              onClick={async () => {
                setAuthError(null);
                setAuthNotice(null);
                try {
                  await sendEmailVerification(user);
                  setAuthNotice('A new verification link has been sent to your email.');
                } catch (err) {
                  setAuthError(formatAuthError(err));
                }
              }}
              className="w-full py-2.5 rounded-lg border border-slate-200 text-[#2E170A] hover:bg-slate-50 text-xs font-semibold cursor-pointer"
            >
              Resend Verification Email
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="w-full py-2 text-xs text-[#4E2B16] hover:text-[#1C0E05] cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const businessName = workbook.profile?.businessName || branding.businessName || 'Ethan Grain & Produce Store';
  const currency = workbook.profile?.currency || 'UGX';

  const activePosUser: PosUser | null =
    workbook.posUsers.find((u) => u.id === activePosUserId && u.status === 'Active') ||
    workbook.posUsers.find((u) => u.role === 'Owner' && u.status === 'Active') ||
    null;

  const activeOperator = activePosUser
    ? {
        name: activePosUser.fullName,
        role: activePosUser.role,
        canSell: activePosUser.canSell,
        canDiscount: activePosUser.canDiscount,
        canFiscalize: activePosUser.canFiscalize,
        canRefund: activePosUser.canRefund,
        canManageStock: activePosUser.canManageStock || activePosUser.role === 'Owner',
      }
    : {
        name: user.displayName || 'Workspace Owner',
        role: 'Owner',
        canSell: true,
        canDiscount: true,
        canFiscalize: true,
        canRefund: true,
        canManageStock: true,
      };

  return (
    <div className="relative min-h-screen flex">
      <MaizeFarmBackdrop />
      <div className="relative z-10 flex w-full min-w-0">
      <Sidebar
        activeSheet={activeSheet}
        onSelectSheet={setActiveSheet}
        isOwner={!linkedWorkspace && activeOperator.role === 'Owner'}
        profile={workbook.profile}
        counts={{
          sales: workbook.sales.length,
          purchases: workbook.purchases.length,
          expenses: workbook.expenses.length,
          inventory: workbook.inventory.length,
          customers: workbook.customers.length,
          suppliers: (workbook.suppliers || []).length,
          staff: workbook.staff.length,
          posReceipts: workbook.posReceipts.length,
          posUsers: workbook.posUsers.length,
          customerCredits: workbook.customerCredits.filter((c) => c.balance > 0.01).length,
          onlineOrders: (workbook.onlineOrders || []).length,
        }}
        dashboardLiveStats={dashboardLiveStats}
        syncMeta={syncMeta}
        pendingAutomationCount={automationPlan.totalActions}
        automationRunning={automationRunning}
        onOpenAutomation={handleOpenAutomation}
        userEmail={user.email}
        userName={user.displayName}
        activeOperator={
          activePosUser
            ? {
                fullName: activePosUser.fullName,
                username: activePosUser.username,
                role: activePosUser.role,
              }
            : null
        }
        onLockSwitchUser={
          workbook.posUsers.some((u) => u.status === 'Active')
            ? () => {
                recordAuthAuditEvent({
                  actor: activePosUser?.fullName || user.displayName || user.email || 'User',
                  username: activePosUser?.username,
                  role: activePosUser?.role || 'Owner',
                  method: 'system',
                  outcome: 'switched',
                  detail: 'Locked terminal to switch user.',
                });
                setTerminalLocked(true);
              }
            : undefined
        }
        onOpenChangePassword={() => {
          setChangePasswordEmail(user.email || '');
          setChangePasswordOpen(true);
        }}
        onOpenOfflinePin={() => setOfflinePinModalOpen(true)}
        onSignOut={handleSignOut}
        desktopOpen={desktopSidebarOpen}
        onToggleDesktop={toggleDesktopSidebar}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Workspace Bar */}
        <header className="v22-glass-bar sticky top-0 z-30 h-14 border-x-0 border-t-0 rounded-none border-b border-white/75 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open sheet tabs"
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#9A3412] hover:bg-orange-50 transition-colors cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={toggleDesktopSidebar}
              aria-label={desktopSidebarOpen ? 'Collapse tabs list' : 'Show floating tabs list'}
              title={desktopSidebarOpen ? 'Float tabs out' : 'Float tabs in'}
              className="hidden lg:inline-flex items-center justify-center p-2 -ml-2 rounded-lg text-[#4A2511] hover:text-[#7C2D12] hover:bg-orange-50 transition-colors cursor-pointer"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 text-sm min-w-0">
              <span className="font-medium text-[#3E200F] truncate hidden sm:inline max-w-[220px]">
                {businessName}
              </span>
              <ChevronRight className="w-4 h-4 text-orange-600 shrink-0 hidden sm:inline" />
              <span className="font-display font-semibold text-[#23140A] whitespace-nowrap truncate">
                {SHEET_LABELS[activeSheet]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleExportExcel()}
              disabled={exportingExcel}
              title="Download full 17-sheet Excel ledger workbook with Login portal, Users & Privileges, Suppliers, POS & EFRIS, Accounts & Till, Credit & Debtors, and VBA guide (.xlsx)"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#166534] hover:bg-[#14532D] disabled:opacity-60 text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              {exportedFile?.endsWith('.xlsx') ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5" />
              )}
              <span>{exportingExcel ? 'Preparing...' : 'Download Excel'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadVBA}
              title="Download VBA macro module (.bas) to import in Excel and Save As .xlsm"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#166534]/30 bg-emerald-50 hover:bg-emerald-100 text-[#14532D] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {exportedFile?.endsWith('.bas') ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <FileCode2 className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">VBA (.bas)</span>
            </button>
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={handleOpenFormPreview}
              title="View and download Branded Login UserForm design image (.jpg)"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-orange-200/80 bg-white hover:bg-orange-50 hover:border-orange-300 text-[#7C2D12] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ImageDown className="w-3.5 h-3.5 text-orange-600" />
              <span className="hidden xl:inline">Form Design</span>
            </button>
            <button
              type="button"
              onClick={() => void fetchAll(workspaceOwnerId)}
              disabled={dataLoading}
              title="Refresh workbook data"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-orange-200/80 bg-white text-xs font-medium text-[#7C2D12] hover:bg-orange-50 hover:border-orange-300 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-orange-600 ${dataLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            {activeSheet !== 'profile' && (
              <button
                type="button"
                onClick={() => setActiveSheet('profile')}
                className="v32-btn-dark inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Building2 className="w-3.5 h-3.5 text-orange-200" />
                <span className="hidden md:inline">Business Details</span>
              </button>
            )}
          </div>
        </header>

        {/* Active Sheet Viewport */}
        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24">
          {exportedFile && !exportedFile.startsWith('Ledger automated:') && (
            <div className="mb-5 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-sm text-emerald-900">
              <Check className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                {exportedFile.startsWith('POS sample') ? (
                  <>{exportedFile} — ready for counter sales, EFRIS receipts, and mobile money wallets.</>
                ) : (
                  <>
                    Downloaded <span className="font-mono font-medium">{exportedFile}</span>
                    {exportedFile.endsWith('.bas')
                      ? ' — open your workbook in Excel, press Alt + F11 → File → Import File, then Save As .xlsm.'
                      : exportedFile.endsWith('.jpg')
                        ? ' — use this reference image while designing frmSignIn in Excel’s Visual Basic Editor.'
                        : ' with 17 linked sheets including the branded Login portal, Users & Role Privileges, Suppliers, Stock Purchases linked to Inventory, POS & EFRIS, Accounts & Till, Credit & Debtors, Settings, AuditLog, and VBA Macros guide.'}
                  </>
                )}
              </span>
            </div>
          )}
          {bannerError && (
            <div className="mb-5 p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-sm text-amber-900 break-words">
                {(() => {
                  try {
                    const parsed = JSON.parse(bannerError);
                    if (parsed?.error) {
                      if (String(parsed.error).toLowerCase().includes('offline')) {
                        return 'Could not reach the database yet. Check your internet connection and click Retry.';
                      }
                      return String(parsed.error);
                    }
                  } catch {
                    // keep plain text
                  }
                  return bannerError;
                })()}
              </div>
              <button
                type="button"
                onClick={() => void fetchAll(workspaceOwnerId)}
                disabled={dataLoading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-900 hover:bg-amber-800 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${dataLoading ? 'animate-spin' : ''}`} />
                Retry Connection
              </button>
            </div>
          )}

          {dataLoading && !workbook.profile && workbook.sales.length === 0 ? (
            <div className="space-y-5 animate-pulse">
              <div className="h-44 rounded-xl bg-slate-200/70" />
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="h-28 rounded-xl bg-slate-200/70" />
                <div className="h-28 rounded-xl bg-slate-200/70" />
                <div className="h-28 rounded-xl bg-slate-200/70" />
                <div className="h-28 rounded-xl bg-slate-200/70" />
              </div>
              <div className="h-72 rounded-xl bg-slate-200/70" />
            </div>
          ) : (
            <>
              {(activeSheet === 'dashboard' ||
                activeSheet === 'analytics' ||
                activeSheet === 'operations' ||
                activeSheet === 'audit') && (
                <FloatingDashboardTabs
                  activeSheet={activeSheet}
                  onNavigate={setActiveSheet}
                  stats={dashboardLiveStats}
                  syncMeta={syncMeta}
                  pendingAutomationCount={automationPlan.totalActions}
                  automationRunning={automationRunning}
                  onOpenAutomation={handleOpenAutomation}
                  onOpenKpiSummary={() => setKpiSummaryOpen(true)}
                  desktopSidebarOpen={desktopSidebarOpen}
                  onToggleDesktopSidebar={toggleDesktopSidebar}
                />
              )}

              {activeSheet !== 'dashboard' &&
                activeSheet !== 'analytics' &&
                activeSheet !== 'operations' &&
                activeSheet !== 'audit' &&
                activeSheet !== 'pos' && (
                  <PersistentDashboardStrip
                    data={workbook}
                    activeSheet={activeSheet}
                    onNavigate={setActiveSheet}
                    syncMeta={syncMeta}
                    pendingAutomationCount={automationPlan.totalActions}
                    automationRunning={automationRunning}
                    onOpenAutomation={handleOpenAutomation}
                  />
                )}

              <ScrollFlyIn resetKey={activeSheet}>
              {activeSheet === 'dashboard' && (
                <DashboardSheet
                  data={workbook}
                  onNavigate={setActiveSheet}
                  onLoadSample={handleLoadSample}
                  loadingSample={loadingSample}
                  onExportExcel={() => void handleExportExcel()}
                  exportingExcel={exportingExcel}
                  syncMeta={syncMeta}
                  pendingAutomationCount={automationPlan.totalActions}
                  automationRunning={automationRunning}
                  onOpenAutomation={handleOpenAutomation}
                  onOpenKpiSummary={() => setKpiSummaryOpen(true)}
                />
              )}

              {activeSheet === 'analytics' && (
                <FinancialAnalyticsSheet
                  data={workbook}
                  onNavigate={setActiveSheet}
                  onExportExcel={() => void handleExportExcel()}
                />
              )}

              {activeSheet === 'operations' && (
                <OperationsDashboardSheet
                  data={workbook}
                  onNavigate={setActiveSheet}
                />
              )}

              {activeSheet === 'audit' && (
                <LedgerAuditSheet
                  data={workbook}
                  onNavigate={setActiveSheet}
                />
              )}

              {activeSheet === 'pos' && (
                <PosTerminalSheet
                  ownerId={workspaceOwnerId}
                  hasProfile={Boolean(workbook.profile)}
                  profile={workbook.profile}
                  inventory={workbook.inventory}
                  sales={workbook.sales}
                  customers={workbook.customers}
                  posReceipts={workbook.posReceipts}
                  posAccounts={workbook.posAccounts}
                  customerCredits={workbook.customerCredits}
                  currency={currency}
                  activeOperator={activeOperator}
                  posUsers={workbook.posUsers}
                  onSwitchOperatorClick={openOperatorSwitcher}
                  onOpenKpiSummary={() => setKpiSummaryOpen(true)}
                  onGoToInventory={() => setActiveSheet('inventory')}
                  onGoToRestock={(itemId) => {
                    setRestockItemId(itemId);
                    setActiveSheet('purchases');
                  }}
                  onLinkBarcodeToItem={async (item, barcode) => {
                    const nextNotes = appendBarcodeToNotes(item.notes, barcode);
                    const { record, createdProfile, suppliers: nextSuppliers } = await upsertInventory(
                      workspaceOwnerId,
                      Boolean(workbook.profile),
                      {
                        sku: item.sku,
                        name: item.name,
                        category: item.category,
                        supplier: item.supplier || '',
                        unit: item.unit,
                        quantity: item.quantity,
                        reorderLevel: item.reorderLevel,
                        unitCost: item.unitCost,
                        sellingPrice: item.sellingPrice,
                        location: item.location || '',
                        notes: nextNotes,
                      },
                      item.id,
                      workbook.suppliers || [],
                      workbook.inventory.filter((i) => i.id !== item.id).map((i) => i.sku)
                    );
                    setWorkbook((prev) => ({
                      ...prev,
                      profile: prev.profile || createdProfile,
                      inventory: sortInventoryBySku(upsertUniqueById(prev.inventory, record), 'GRN-'),
                      suppliers: nextSuppliers,
                    }));
                    return record;
                  }}
                  onCheckoutComplete={({ receipt, sale, sales: lineSales, accountEntry, creditRecord, updatedInventory, createdProfile }) => {
                    const addedSales = lineSales && lineSales.length > 0 ? lineSales : [sale];
                    setWorkbook((prev) => {
                      let nextSales = prev.sales;
                      for (const s of addedSales) {
                        nextSales = upsertUniqueById(nextSales, s);
                      }
                      return {
                        ...prev,
                        profile: prev.profile || createdProfile,
                        posReceipts: upsertUniqueById(prev.posReceipts, receipt),
                        sales: sortSalesByInvoice(nextSales, 'RCP-'),
                        posAccounts: accountEntry ? upsertUniqueById(prev.posAccounts, accountEntry) : prev.posAccounts,
                        customerCredits: creditRecord ? upsertUniqueById(prev.customerCredits, creditRecord) : prev.customerCredits,
                        inventory: updatedInventory,
                      };
                    });
                  }}
                  onReceiptUpdated={(updated, refundEntry, updatedInventory, removedSaleIds, removedCreditIds) => {
                    setWorkbook((prev) => ({
                      ...prev,
                      posReceipts: prev.posReceipts.map((r) => (r.id === updated.id ? updated : r)),
                      posAccounts: refundEntry ? upsertUniqueById(prev.posAccounts, refundEntry) : prev.posAccounts,
                      inventory: updatedInventory ?? prev.inventory,
                      sales:
                        removedSaleIds && removedSaleIds.length > 0
                          ? prev.sales.filter((s) => !removedSaleIds.includes(s.id))
                          : prev.sales,
                      customerCredits:
                        removedCreditIds && removedCreditIds.length > 0
                          ? prev.customerCredits.filter((c) => !removedCreditIds.includes(c.id))
                          : prev.customerCredits,
                    }));
                  }}
                  onReceiptDeleted={(receiptId, updatedInventory, removedSaleIds, removedAccountIds, removedCreditIds) => {
                    setWorkbook((prev) => ({
                      ...prev,
                      posReceipts: prev.posReceipts.filter((r) => r.id !== receiptId),
                      inventory: updatedInventory ?? prev.inventory,
                      sales:
                        removedSaleIds && removedSaleIds.length > 0
                          ? prev.sales.filter((s) => !removedSaleIds.includes(s.id))
                          : prev.sales,
                      posAccounts:
                        removedAccountIds && removedAccountIds.length > 0
                          ? prev.posAccounts.filter((a) => !removedAccountIds.includes(a.id))
                          : prev.posAccounts,
                      customerCredits:
                        removedCreditIds && removedCreditIds.length > 0
                          ? prev.customerCredits.filter((c) => !removedCreditIds.includes(c.id))
                          : prev.customerCredits,
                    }));
                  }}
                />
              )}

              {activeSheet === 'efris' && (
                <EfrisMoMoSheet
                  ownerId={workspaceOwnerId}
                  profile={workbook.profile}
                  receipts={workbook.posReceipts}
                  inventory={workbook.inventory}
                  sales={workbook.sales}
                  posAccounts={workbook.posAccounts}
                  customerCredits={workbook.customerCredits}
                  currency={currency}
                  activeOperator={activeOperator}
                  onReceiptUpdated={(updated, refundEntry, updatedInventory, removedSaleIds, removedCreditIds) => {
                    setWorkbook((prev) => ({
                      ...prev,
                      posReceipts: prev.posReceipts.map((r) => (r.id === updated.id ? updated : r)),
                      posAccounts: refundEntry ? upsertUniqueById(prev.posAccounts, refundEntry) : prev.posAccounts,
                      inventory: updatedInventory ?? prev.inventory,
                      sales:
                        removedSaleIds && removedSaleIds.length > 0
                          ? prev.sales.filter((s) => !removedSaleIds.includes(s.id))
                          : prev.sales,
                      customerCredits:
                        removedCreditIds && removedCreditIds.length > 0
                          ? prev.customerCredits.filter((c) => !removedCreditIds.includes(c.id))
                          : prev.customerCredits,
                    }));
                  }}
                  onReceiptDeleted={(receiptId, updatedInventory, removedSaleIds, removedAccountIds, removedCreditIds) => {
                    setWorkbook((prev) => ({
                      ...prev,
                      posReceipts: prev.posReceipts.filter((r) => r.id !== receiptId),
                      inventory: updatedInventory ?? prev.inventory,
                      sales:
                        removedSaleIds && removedSaleIds.length > 0
                          ? prev.sales.filter((s) => !removedSaleIds.includes(s.id))
                          : prev.sales,
                      posAccounts:
                        removedAccountIds && removedAccountIds.length > 0
                          ? prev.posAccounts.filter((a) => !removedAccountIds.includes(a.id))
                          : prev.posAccounts,
                      customerCredits:
                        removedCreditIds && removedCreditIds.length > 0
                          ? prev.customerCredits.filter((c) => !removedCreditIds.includes(c.id))
                          : prev.customerCredits,
                    }));
                  }}
                />
              )}

              {activeSheet === 'accounts' && (
                <AccountsSheet
                  ownerId={workspaceOwnerId}
                  hasProfile={Boolean(workbook.profile)}
                  entries={workbook.posAccounts}
                  currency={currency}
                  operatorName={activeOperator.name}
                  onEntriesAdded={(newEntries, createdProfile) => {
                    setWorkbook((prev) => ({
                      ...prev,
                      profile: prev.profile || createdProfile,
                      posAccounts: prependManyUniqueById(prev.posAccounts, newEntries),
                    }));
                  }}
                  onEntryUpdated={(updated) => {
                    setWorkbook((prev) => ({
                      ...prev,
                      posAccounts: prev.posAccounts.map((e) => (e.id === updated.id ? updated : e)),
                    }));
                  }}
                  onEntryDeleted={(id) => {
                    setWorkbook((prev) => ({
                      ...prev,
                      posAccounts: prev.posAccounts.filter((e) => e.id !== id),
                    }));
                  }}
                />
              )}

              {activeSheet === 'credit' && (
                <CreditLedgerSheet
                  ownerId={workspaceOwnerId}
                  hasProfile={Boolean(workbook.profile)}
                  profile={workbook.profile}
                  credits={workbook.customerCredits}
                  customers={workbook.customers}
                  sales={workbook.sales}
                  posReceipts={workbook.posReceipts}
                  currency={currency}
                  operatorName={activeOperator.name}
                  onCreditAdded={(record, createdProfile) => {
                    setWorkbook((prev) => ({
                      ...prev,
                      profile: prev.profile || createdProfile,
                      customerCredits: upsertUniqueById(prev.customerCredits, record),
                    }));
                  }}
                  onRepaymentRecorded={(updatedCredit, accountEntry, updatedSales, updatedReceipt) => {
                    setWorkbook((prev) => {
                      const salesPatch = new Map((updatedSales || []).map((s) => [s.id, s]));
                      return {
                        ...prev,
                        customerCredits: prev.customerCredits.map((c) =>
                          c.id === updatedCredit.id ? updatedCredit : c
                        ),
                        posAccounts: upsertUniqueById(prev.posAccounts, accountEntry),
                        sales:
                          salesPatch.size > 0
                            ? prev.sales.map((s) => salesPatch.get(s.id) ?? s)
                            : prev.sales,
                        posReceipts: updatedReceipt
                          ? prev.posReceipts.map((r) =>
                              r.id === updatedReceipt.id ? updatedReceipt : r
                            )
                          : prev.posReceipts,
                      };
                    });
                  }}
                  onCreditDeleted={(id) => {
                    setWorkbook((prev) => ({
                      ...prev,
                      customerCredits: prev.customerCredits.filter((c) => c.id !== id),
                    }));
                  }}
                />
              )}

              {activeSheet === 'users' && (
                <UserManagementSheet
                  ownerId={workspaceOwnerId}
                  workspaceName={businessName}
                  hasProfile={Boolean(workbook.profile)}
                  users={workbook.posUsers}
                  activeUserId={activePosUser?.id || null}
                  canManageUsers={activePosUser ? activePosUser.canManageUsers || activePosUser.role === 'Owner' : !linkedWorkspace}
                  onSelectActiveUser={(selected) => {
                    setActivePosUserId(selected.id);
                    saveActiveOperatorId(workspaceOwnerId, selected.id);
                  }}
                  onUserSaved={(saved, _isEdit, createdProfile) => {
                    setWorkbook((prev) => ({
                      ...prev,
                      profile: prev.profile || createdProfile,
                      posUsers: upsertUniqueById(prev.posUsers, saved),
                    }));
                  }}
                  onUserDeleted={(id) => {
                    setWorkbook((prev) => ({
                      ...prev,
                      posUsers: prev.posUsers.filter((u) => u.id !== id),
                    }));
                    if (activePosUserId === id) {
                      setActivePosUserId(null);
                    }
                  }}
                  onSeedPosSample={handleSeedPosSample}
                  seeding={seedingPos}
                />
              )}

              {activeSheet === 'posSummary' && (
                <PosSummarySheet data={workbook} currency={currency} />
              )}

              {activeSheet === 'sales' && (
                <SalesSheet
                  sales={workbook.sales}
                  customers={workbook.customers}
                  inventory={workbook.inventory}
                  purchases={workbook.purchases}
                  currency={currency}
                  profile={workbook.profile}
                  posReceipts={workbook.posReceipts}
                  onSave={async (input, editId, creditOptions) => {
                    const matchedCustomer = workbook.customers.find(
                      (c) =>
                        (c.company || c.name).trim().toLowerCase() ===
                        input.customerName.trim().toLowerCase()
                    );
                    const { record, createdProfile, syncedCredit } = await upsertSale(
                      workspaceOwnerId,
                      Boolean(workbook.profile),
                      input,
                      editId,
                      {
                        existingCredits: workbook.customerCredits,
                        existingInvoiceNos: [
                          ...workbook.sales.filter((s) => s.id !== editId).map((s) => s.invoiceNo),
                          ...workbook.posReceipts.map((r) => r.receiptNo),
                        ],
                        customerPhone: creditOptions?.customerPhone || matchedCustomer?.phone || '',
                        dueDate: creditOptions?.dueDate,
                      }
                    );
                    setWorkbook((prev) => ({
                      ...prev,
                      profile: prev.profile || createdProfile,
                      sales: sortSalesByInvoice(upsertUniqueById(prev.sales, record), 'RCP-'),
                      customerCredits: syncedCredit
                        ? upsertUniqueById(prev.customerCredits, syncedCredit)
                        : prev.customerCredits,
                    }));
                    return record;
                  }}
                  onDelete={async (id) => {
                    const targetSale = workbook.sales.find((r) => r.id === id);
                    if (!targetSale) {
                      await deleteSheetRow(workspaceOwnerId, 'sales', id);
                      setWorkbook((prev) => ({ ...prev, sales: prev.sales.filter((r) => r.id !== id) }));
                      return 'Sale deleted — Stock Left recalculated automatically.';
                    }
                    const {
                      updatedInventory,
                      updatedSales,
                      renumberedCount,
                      updatedReceipt,
                      updatedAccount,
                      updatedCredit,
                      deletedReceiptIds,
                      removedAccountIds,
                      removedCreditIds,
                      restoredUnits,
                      restoredItems,
                      isPosLinked,
                    } = await deleteSaleWithStockSync(
                      workspaceOwnerId,
                      targetSale,
                      workbook.posReceipts,
                      workbook.inventory,
                      workbook.sales,
                      workbook.posAccounts,
                      workbook.customerCredits
                    );
                    setWorkbook((prev) => ({
                      ...prev,
                      sales: updatedSales,
                      inventory: updatedInventory,
                      posReceipts: prev.posReceipts
                        .filter((r) => !deletedReceiptIds.includes(r.id))
                        .map((r) => (updatedReceipt && r.id === updatedReceipt.id ? updatedReceipt : r)),
                      posAccounts: prev.posAccounts
                        .filter((a) => !removedAccountIds.includes(a.id))
                        .map((a) => (updatedAccount && a.id === updatedAccount.id ? updatedAccount : a)),
                      customerCredits: prev.customerCredits
                        .filter((c) => !removedCreditIds.includes(c.id))
                        .map((c) => (updatedCredit && c.id === updatedCredit.id ? updatedCredit : c)),
                    }));
                    const renumSuffix =
                      renumberedCount > 0
                        ? ` ${renumberedCount} invoice${renumberedCount === 1 ? '' : 's'} automatically renumbered.`
                        : '';
                    if (isPosLinked && deletedReceiptIds.length > 0 && restoredItems > 0) {
                      return `Sale ${targetSale.invoiceNo} & matching URA EFRIS invoice deleted — ${restoredUnits} unit(s) across ${restoredItems} item(s) automatically refunded to Inventory & Stock Left recalculated.${renumSuffix}`;
                    }
                    if (isPosLinked && deletedReceiptIds.length > 0) {
                      return `Sale ${targetSale.invoiceNo} & matching URA EFRIS invoice automatically deleted — Stock Left recalculated.${renumSuffix}`;
                    }
                    if (isPosLinked) {
                      return `Sale line ${targetSale.invoiceNo} deleted — Stock Left recalculated (other items on this POS receipt remain).${renumSuffix}`;
                    }
                    return `Sale ${targetSale.invoiceNo} deleted — Stock Left automatically recalculated in Inventory.${renumSuffix}`;
                  }}
                />
              )}

              {activeSheet === 'purchases' && (
                <StockPurchasesSheet
                  purchases={workbook.purchases}
                  inventory={workbook.inventory}
                  suppliers={workbook.suppliers || []}
                  currency={currency}
                  preselectedItemId={restockItemId}
                  onClearPreselected={() => setRestockItemId(null)}
                  onViewInventory={() => setActiveSheet('inventory')}
                  onSave={async (input, previousPurchase) => {
                    const {
                      updatedInventory,
                      updatedPurchases,
                      updatedSales,
                      suppliers: nextSuppliers,
                      createdProfile,
                    } = await upsertPurchase(
                      workspaceOwnerId,
                      Boolean(workbook.profile),
                      input,
                      workbook.inventory,
                      previousPurchase,
                      workbook.sales,
                      workbook.purchases,
                      workbook.suppliers || []
                    );
                    setWorkbook((prev) => ({
                      ...prev,
                      profile: prev.profile || createdProfile,
                      purchases: updatedPurchases,
                      inventory: updatedInventory,
                      sales: updatedSales,
                      suppliers: nextSuppliers,
                    }));
                  }}
                  onDelete={async (purchase) => {
                    const updatedInventory = await deletePurchase(
                      workspaceOwnerId,
                      purchase,
                      workbook.inventory
                    );
                    setWorkbook((prev) => ({
                      ...prev,
                      purchases: prev.purchases.filter((r) => r.id !== purchase.id),
                      inventory: updatedInventory,
                    }));
                  }}
                />
              )}

              {activeSheet === 'expenses' && (
                <ExpensesSheet
                  expenses={workbook.expenses}
                  currency={currency}
                  businessName={workbook.profile?.businessName || branding.businessName}
                  posUsers={workbook.posUsers}
                  staff={workbook.staff}
                  sentSalarySlipKeys={sentSalaryKeys}
                  onOpenSalaryWhatsApp={() => setSalaryWaModalOpen(true)}
                  onSave={async (input, editId) => {
                    const { record, createdProfile } = await upsertExpense(
                      workspaceOwnerId,
                      Boolean(workbook.profile),
                      input,
                      editId,
                      workbook.expenses.filter((r) => r.id !== editId).map((r) => r.refNo)
                    );
                    setWorkbook((prev) => ({
                      ...prev,
                      profile: prev.profile || createdProfile,
                      expenses: upsertUniqueById(prev.expenses, record),
                    }));
                  }}
                  onDelete={async (id) => {
                    await deleteSheetRow(workspaceOwnerId, 'expenses', id);
                    setWorkbook((prev) => ({
                      ...prev,
                      expenses: prev.expenses.filter((r) => r.id !== id),
                    }));
                  }}
                />
              )}

              {activeSheet === 'stores' && (
                <StoreLocatorSheet
                  data={workbook}
                  currency={currency}
                  onOpenBusinessProfile={() => setActiveSheet('profile')}
                />
              )}

              {activeSheet === 'inventory' && (
                <InventorySheet
                  items={workbook.inventory}
                  purchases={workbook.purchases}
                  sales={workbook.sales}
                  suppliers={workbook.suppliers || []}
                  currency={currency}
                  onRestock={(itemId) => {
                    setRestockItemId(itemId);
                    setActiveSheet('purchases');
                  }}
                  onSyncFromPurchases={async (targetItemIds) => {
                    const { updatedInventory, syncedCount, changes } =
                      await syncInventoryStockToPurchases(
                        workspaceOwnerId,
                        workbook.inventory,
                        workbook.purchases,
                        targetItemIds
                      );
                    if (syncedCount > 0) {
                      setWorkbook((prev) => ({
                        ...prev,
                        inventory: updatedInventory,
                      }));
                      if (syncedCount === 1) {
                        const c = changes[0];
                        return `Synced ${c.name} (${c.sku}): Qty Stocked updated from ${c.previousQty} to ${c.newQty} ${c.unit} to match Stock Purchases.`;
                      }
                      return `Synced ${syncedCount} items in Inventory to match exact Received quantities from Stock Purchases.`;
                    }
                    return 'All linked Inventory items already match exact Received quantities from Stock Purchases.';
                  }}
                  onAdjustStock={async (item, newStockedQty, newPurchasedQty, syncPurchases) => {
                    const { updatedItem, updatedPurchases, purchaseAdjusted } =
                      await adjustInventoryStockLevels(
                        workspaceOwnerId,
                        item,
                        newStockedQty,
                        newPurchasedQty,
                        syncPurchases,
                        workbook.purchases
                      );
                    setWorkbook((prev) => ({
                      ...prev,
                      inventory: prev.inventory.map((r) =>
                        r.id === updatedItem.id ? updatedItem : r
                      ),
                      purchases: updatedPurchases,
                    }));
                    return `Adjusted ${item.name}: Stocked set to ${updatedItem.quantity} ${item.unit}${
                      purchaseAdjusted ? ` and Stock Purchases updated to ${newPurchasedQty} ${item.unit}` : ''
                    }.`;
                  }}
                  onSave={async (input, editId) => {
                    if (editId) {
                      const prevItem = workbook.inventory.find((r) => r.id === editId);
                      if (prevItem) {
                        const synced = await updateInventoryAndSyncLinks(
                          workspaceOwnerId,
                          editId,
                          input,
                          prevItem,
                          workbook.purchases,
                          workbook.sales,
                          workbook.suppliers || []
                        );
                        setWorkbook((prev) => ({
                          ...prev,
                          inventory: prev.inventory.map((r) =>
                            r.id === editId ? synced.record : r
                          ),
                          purchases: synced.purchases,
                          sales: synced.sales,
                          suppliers: synced.suppliers,
                        }));
                        return;
                      }
                    }
                    const {
                      record,
                      createdProfile,
                      suppliers: nextSuppliers,
                    } = await upsertInventory(
                      workspaceOwnerId,
                      Boolean(workbook.profile),
                      input,
                      editId,
                      workbook.suppliers || [],
                      workbook.inventory.filter((i) => i.id !== editId).map((i) => i.sku)
                    );
                    setWorkbook((prev) => ({
                      ...prev,
                      profile: prev.profile || createdProfile,
                      inventory: sortInventoryBySku(upsertUniqueById(prev.inventory, record), 'GRN-'),
                      suppliers: nextSuppliers,
                    }));
                  }}
                  onDelete={async (id) => {
                    const updated = await deleteInventoryAndRenumber(
                      workspaceOwnerId,
                      id,
                      workbook.inventory,
                      workbook.purchases
                    );
                    setWorkbook((prev) => ({
                      ...prev,
                      inventory: updated.inventory,
                      purchases: updated.purchases,
                    }));
                  }}
                />
              )}

              {activeSheet === 'customers' && (
                <CustomersSheet
                  customers={workbook.customers}
                  sales={workbook.sales}
                  currency={currency}
                  onSave={async (input, editId) => {
                    if (editId) {
                      const prevCust = workbook.customers.find((r) => r.id === editId);
                      if (prevCust) {
                        const synced = await updateCustomerAndSyncLinks(
                          workspaceOwnerId,
                          editId,
                          input,
                          prevCust,
                          workbook.sales,
                          workbook.customerCredits || [],
                          workbook.posReceipts || []
                        );
                        setWorkbook((prev) => ({
                          ...prev,
                          customers: prev.customers.map((r) =>
                            r.id === editId ? synced.record : r
                          ),
                          sales: synced.sales,
                          customerCredits: synced.customerCredits,
                          posReceipts: synced.posReceipts,
                        }));
                        return;
                      }
                    }
                    const { record, createdProfile } = await upsertCustomer(
                      workspaceOwnerId,
                      Boolean(workbook.profile),
                      input,
                      editId,
                      workbook.customers.filter((c) => c.id !== editId).map((c) => c.code)
                    );
                    setWorkbook((prev) => ({
                      ...prev,
                      profile: prev.profile || createdProfile,
                      customers: upsertUniqueById(prev.customers, record),
                    }));
                  }}
                  onDelete={async (id) => {
                    await deleteSheetRow(workspaceOwnerId, 'customers', id);
                    setWorkbook((prev) => ({
                      ...prev,
                      customers: prev.customers.filter((r) => r.id !== id),
                    }));
                  }}
                />
              )}

              {activeSheet === 'suppliers' && (
                <SuppliersSheet
                  suppliers={workbook.suppliers || []}
                  purchases={workbook.purchases}
                  inventory={workbook.inventory}
                  currency={currency}
                  onSave={async (input, editId) => {
                    if (editId) {
                      const prevSup = (workbook.suppliers || []).find((r) => r.id === editId);
                      if (prevSup) {
                        const synced = await updateSupplierAndSyncLinks(
                          workspaceOwnerId,
                          editId,
                          input,
                          prevSup,
                          workbook.purchases,
                          workbook.inventory
                        );
                        setWorkbook((prev) => ({
                          ...prev,
                          suppliers: (prev.suppliers || []).map((r) =>
                            r.id === editId ? synced.record : r
                          ),
                          purchases: synced.purchases,
                          inventory: synced.inventory,
                        }));
                        return;
                      }
                    }
                    const { record, createdProfile } = await upsertSupplier(
                      workspaceOwnerId,
                      Boolean(workbook.profile),
                      input,
                      editId,
                      (workbook.suppliers || []).filter((s) => s.id !== editId).map((s) => s.code)
                    );
                    setWorkbook((prev) => ({
                      ...prev,
                      profile: prev.profile || createdProfile,
                      suppliers: upsertUniqueById(prev.suppliers || [], record, 'end'),
                    }));
                  }}
                  onDelete={async (id) => {
                    await deleteSheetRow(workspaceOwnerId, 'suppliers', id);
                    setWorkbook((prev) => ({
                      ...prev,
                      suppliers: (prev.suppliers || []).filter((r) => r.id !== id),
                    }));
                  }}
                  onSyncFromEntries={async () => {
                    const result = await syncSuppliersFromEntries(
                      workspaceOwnerId,
                      Boolean(workbook.profile),
                      workbook.suppliers || [],
                      workbook.purchases,
                      workbook.inventory
                    );
                    setWorkbook((prev) => ({
                      ...prev,
                      profile: prev.profile || result.createdProfile,
                      suppliers: result.suppliers,
                    }));
                    return result.addedCount;
                  }}
                />
              )}

              {activeSheet === 'staff' && (
                <StaffSheet
                  staff={workbook.staff}
                  currency={currency}
                  onSave={async (input, editId) => {
                    const { record, createdProfile } = await upsertStaff(
                      workspaceOwnerId,
                      Boolean(workbook.profile),
                      input,
                      editId,
                      workbook.staff.filter((s) => s.id !== editId).map((s) => s.employeeCode)
                    );
                    setWorkbook((prev) => ({
                      ...prev,
                      profile: prev.profile || createdProfile,
                      staff: upsertUniqueById(prev.staff, record),
                    }));
                  }}
                  onDelete={async (id) => {
                    await deleteSheetRow(workspaceOwnerId, 'staff', id);
                    setWorkbook((prev) => ({ ...prev, staff: prev.staff.filter((r) => r.id !== id) }));
                  }}
                />
              )}

              {activeSheet === 'onlineOrders' && (
                <OnlineOrdersSheet
                  orders={workbook.onlineOrders || []}
                  inventory={workbook.inventory}
                  sales={workbook.sales}
                  currency={currency}
                  businessName={businessName}
                  businessPhone={workbook.profile?.phone || branding.phone}
                  businessEmail={workbook.profile?.email || user.email || ''}
                  onSave={async (input, editId) => {
                    const { record, createdProfile } = await upsertOnlineOrder(
                      workspaceOwnerId,
                      Boolean(workbook.profile),
                      input,
                      editId,
                      (workbook.onlineOrders || []).filter((o) => o.id !== editId).map((o) => o.orderNo)
                    );
                    setWorkbook((prev) => ({
                      ...prev,
                      profile: prev.profile || createdProfile,
                      onlineOrders: upsertUniqueById(prev.onlineOrders || [], record),
                    }));
                    if (!editId) {
                      setAutoTriggerOrder({
                        token: `${record.id}-${Date.now()}`,
                        order: record,
                        kind: 'new',
                      });
                    } else if (
                      record.status === 'Cancelled' &&
                      (record.refundAmount > 0 || record.paymentStatus === 'Refunded')
                    ) {
                      setAutoTriggerOrder({
                        token: `${record.id}-refund-${Date.now()}`,
                        order: record,
                        kind: 'refund',
                      });
                    }
                  }}
                  onDelete={async (id) => {
                    await deleteOnlineOrder(workspaceOwnerId, id);
                    setWorkbook((prev) => ({
                      ...prev,
                      onlineOrders: (prev.onlineOrders || []).filter((o) => o.id !== id),
                    }));
                  }}
                  onConvertToSale={async (order) => {
                    const existingInvoicePool = [
                      ...workbook.sales.map((s) => s.invoiceNo),
                      ...workbook.posReceipts.map((r) => r.receiptNo),
                    ];
                    const invoiceNo = nextUniqueCode(existingInvoicePool, 'RCP-', 1001, 4);
                    const payMethod =
                      order.paymentMethod === 'Bank Transfer'
                        ? 'Bank Transfer'
                        : order.paymentMethod === 'Card'
                          ? 'Card'
                          : order.paymentMethod === 'MTN MoMo' ||
                              order.paymentMethod === 'Airtel Money'
                            ? 'Mobile Money'
                            : 'Cash';
                    const saleRes = await upsertSale(
                      workspaceOwnerId,
                      Boolean(workbook.profile),
                      {
                        invoiceNo,
                        date: todayISO(),
                        customerName: order.customerName,
                        itemDescription: order.itemDescription,
                        category: 'Online Order',
                        quantity: order.quantity,
                        unitPrice: order.unitPrice,
                        taxRate: 0,
                        paymentMethod: payMethod,
                        status: order.paymentStatus === 'Paid Online' ? 'Paid' : 'Pending',
                        notes: `Converted from online order ${order.orderNo} (${order.channel})${
                          order.paymentRef ? ` · Ref: ${order.paymentRef}` : ''
                        }`,
                      },
                      undefined,
                      {
                        existingCredits: workbook.customerCredits,
                        existingInvoiceNos: existingInvoicePool,
                        customerPhone: order.customerPhone || '',
                      }
                    );
                    const orderRes = await upsertOnlineOrder(
                      workspaceOwnerId,
                      true,
                      {
                        orderNo: order.orderNo,
                        date: order.date,
                        customerName: order.customerName,
                        customerPhone: order.customerPhone || '',
                        customerEmail: order.customerEmail || '',
                        deliveryLocation: order.deliveryLocation || '',
                        channel: order.channel,
                        itemDescription: order.itemDescription,
                        quantity: order.quantity,
                        unitPrice: order.unitPrice,
                        status: 'Completed',
                        paymentStatus: order.paymentStatus || 'Unpaid',
                        paymentMethod: order.paymentMethod || 'None',
                        paymentRef: order.paymentRef || '',
                        refundAmount: order.refundAmount || 0,
                        refundDate: order.refundDate || '',
                        refundReason: order.refundReason || '',
                        notes: order.notes || '',
                      },
                      order.id
                    );
                    setWorkbook((prev) => ({
                      ...prev,
                      profile: prev.profile || saleRes.createdProfile,
                      sales: sortSalesByInvoice([saleRes.record, ...prev.sales]),
                      customerCredits: saleRes.syncedCredit
                        ? upsertUniqueById(prev.customerCredits, saleRes.syncedCredit)
                        : prev.customerCredits,
                      onlineOrders: upsertUniqueById(prev.onlineOrders || [], orderRes.record),
                    }));
                  }}
                  onOpenAiChat={() => setAiChatOpen(true)}
                  onOpenWorkspace={() => setActiveSheet('workspace')}
                />
              )}

              {activeSheet === 'workspace' && (
                <WorkspaceHubSheet
                  data={workbook}
                  onImportOnlineOrder={async (draft) => {
                    const { record, createdProfile } = await upsertOnlineOrder(
                      workspaceOwnerId,
                      Boolean(workbook.profile),
                      draft,
                      undefined,
                      (workbook.onlineOrders || []).map((o) => o.orderNo)
                    );
                    setWorkbook((prev) => ({
                      ...prev,
                      profile: prev.profile || createdProfile,
                      onlineOrders: [record, ...(prev.onlineOrders || [])],
                    }));
                    setAutoTriggerOrder({
                      token: `${record.id}-import-${Date.now()}`,
                      order: record,
                      kind: 'new',
                    });
                  }}
                  onNavigateOrders={() => setActiveSheet('onlineOrders')}
                  onOrderFormUrlChange={handleOrderFormUrlChange}
                />
              )}

              {activeSheet === 'profile' && (
                <BusinessProfileSheet
                  ownerId={workspaceOwnerId}
                  profile={workbook.profile}
                  welcomeMessage={branding.welcomeMessage}
                  onChangeWelcomeMessage={handleUpdateWelcomeMessage}
                  onOpenChangePassword={() => {
                    setChangePasswordEmail(user.email || '');
                    setChangePasswordOpen(true);
                  }}
                  onPreviewFormImage={handleOpenFormPreview}
                  onDownloadFormBuilder={handleDownloadFormBuilder}
                  onSave={handleSaveProfile}
                />
              )}
              {activeSheet === 'aiTeam' && (
                <AiTeamSheet
                  data={workbook}
                  isOwner={!linkedWorkspace && activeOperator.role === 'Owner'}
                  onNavigate={setActiveSheet}
                  onSaveCustomer={async (customer, patch) => {
                    const input = {
                      code: customer.code,
                      name: customer.name,
                      company: customer.company,
                      email: customer.email,
                      phone: customer.phone,
                      location: customer.location,
                      segment: customer.segment,
                      status: customer.status,
                      notes: customer.notes,
                      marketingSource: patch.marketingSource ?? customer.marketingSource,
                      marketingOptIn: patch.marketingOptIn ?? customer.marketingOptIn,
                      marketingOptInDate: patch.marketingOptInDate ?? customer.marketingOptInDate,
                      marketingOptOutDate: patch.marketingOptOutDate ?? customer.marketingOptOutDate,
                    };
                    const synced = await updateCustomerAndSyncLinks(
                      workspaceOwnerId,
                      customer.id,
                      input,
                      customer,
                      workbook.sales,
                      workbook.customerCredits || [],
                      workbook.posReceipts || []
                    );
                    setWorkbook((prev) => ({
                      ...prev,
                      customers: prev.customers.map((r) =>
                        r.id === customer.id ? synced.record : r
                      ),
                      sales: synced.sales,
                      customerCredits: synced.customerCredits,
                      posReceipts: synced.posReceipts,
                    }));
                  }}
                />
              )}
              {activeSheet === 'updates' && (
                <UpdatesSyncSheet
                  syncMeta={syncMeta}
                  onRefreshData={workspaceOwnerId ? () => fetchAll(workspaceOwnerId) : undefined}
                />
              )}
              </ScrollFlyIn>
            </>
          )}
        </main>
      </div>

      <ChangePasswordModal
        open={changePasswordOpen}
        onClose={() => setChangePasswordOpen(false)}
        branding={branding}
        user={user}
        initialEmail={changePasswordEmail || user.email || ''}
      />
      <OfflinePinModal
        open={offlinePinModalOpen}
        onClose={() => setOfflinePinModalOpen(false)}
        user={user}
        offlineAccount={offlineAccount}
        onAccountUpdated={setOfflineAccount}
      />
      <ImagePreviewModal
        open={formPreviewOpen}
        onClose={() => setFormPreviewOpen(false)}
        imageUrl="/assets/branded-login-userform.jpg"
        title="Branded Login UserForm Design (frmSignIn)"
        filename="branded-login-userform-design.jpg"
        vbaCode={getBrandedSignInBuilderModule(getVbaOptions())}
        onDownloadVba={handleDownloadFormBuilder}
      />
      <AutomationModal
        open={automationOpen}
        onClose={() => setAutomationOpen(false)}
        plan={automationPlan}
        running={automationRunning}
        lastResult={automationResult}
        onRun={handleRunAutomation}
        onNavigate={setActiveSheet}
      />
      <CashierSalaryWhatsAppModal
        open={salaryWaModalOpen}
        onClose={() => setSalaryWaModalOpen(false)}
        slips={pendingSalarySlips}
        recipients={cashierRecipients}
        businessName={workbook.profile?.businessName || branding.businessName}
        currency={currency}
        statusNote={salaryWaNotice}
        onMarkSent={handleMarkSalarySent}
        onMarkAllSent={handleMarkAllSalariesSent}
      />
      <KpiSummaryModal
        open={kpiSummaryOpen}
        onClose={() => setKpiSummaryOpen(false)}
        data={workbook}
        onNavigate={setActiveSheet}
        onExportExcel={(yr) => void handleExportExcel(yr)}
        onOpenAutomation={handleOpenAutomation}
        readOnly={activeOperator.role === 'Cashier'}
        viewerRole={activeOperator.role}
        onSaveOpeningCash={async (balance, date) => {
          const base = workbook.profile || buildDefaultProfile(workspaceOwnerId, user.displayName, user.email);
          await handleSaveProfile({
            ...base,
            openingCashBalance: balance,
            openingCashDate: date,
          });
        }}
        onAddCapitalInjection={async (input) => {
          const result = await createAccountEntry(
            workspaceOwnerId,
            Boolean(workbook.profile),
            {
              refNo: input.refNo,
              date: input.date,
              account: input.account,
              counterAccount: '',
              entryType: 'Capital In',
              amount: input.amount,
              direction: 'In',
              description: input.description,
              operatorName: activeOperator.name,
              notes: input.notes,
            },
            workbook.posAccounts.map((e) => e.refNo)
          );
          setWorkbook((prev) => ({
            ...prev,
            profile: prev.profile || result.createdProfile,
            posAccounts: prependManyUniqueById(prev.posAccounts, result.entries),
          }));
        }}
        onDeleteCapitalInjection={async (id) => {
          await deleteAccountEntry(workspaceOwnerId, id);
          setWorkbook((prev) => ({
            ...prev,
            posAccounts: prev.posAccounts.filter((e) => e.id !== id),
          }));
        }}
      />
      <FloatingQuickDock
        activeSheet={activeSheet}
        pendingAutomationCount={automationPlan.totalActions}
        automationRunning={automationRunning}
        onNavigate={setActiveSheet}
        onOpenAutomation={handleOpenAutomation}
        onOpenKpiSummary={() => setKpiSummaryOpen(true)}
        onToggleSidebar={() => {
          if (window.matchMedia('(min-width: 1024px)').matches) {
            toggleDesktopSidebar();
          } else {
            setMobileMenuOpen((v) => !v);
          }
        }}
      />
      {!aiChatOpen && (
        <button
          type="button"
          onClick={() => setAiChatOpen(true)}
          aria-label="Chat with Ethan"
          className="fixed bottom-6 right-6 z-40 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-gradient-to-r from-[#184C35] to-teal-700 hover:from-[#123828] hover:to-teal-800 text-white text-xs font-semibold shadow-xl border border-emerald-300/30 transition-all cursor-pointer"
        >
          <Sparkles className="w-4 h-4 text-emerald-200" />
          <span className="hidden sm:inline">Ethan</span>
        </button>
      )}
      <AiAssistantChatWidget
        workbookData={workbook}
        isOpen={aiChatOpen}
        onClose={() => setAiChatOpen(false)}
        onRequestOpen={() => setAiChatOpen(true)}
        autoTriggerOrder={autoTriggerOrder}
        orderFormUrl={orderFormUrl}
        onOrderFormUrlChange={handleOrderFormUrlChange}
      />

      {pinModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="bg-[#14532D] px-5 py-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-[#D49B1A]" />
                <h3 className="font-display font-bold text-sm">Switch POS Operator</h3>
              </div>
              <button
                type="button"
                onClick={() => setPinModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-emerald-100 cursor-pointer"
                aria-label="Close operator switcher"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleVerifyOperatorPin(e)} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#2E170A] mb-1.5">
                  Staff Member
                </label>
                <select
                  value={pinTargetId}
                  onChange={(e) => {
                    setPinTargetId(e.target.value);
                    setPinError(null);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  {workbook.posUsers
                    .filter((u) => u.status === 'Active')
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {roleEmoji(u.role)} {u.fullName} ({u.role})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2E170A] mb-1.5">
                  Enter 4–6 Digit PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value.replace(/\D/g, ''));
                    setPinError(null);
                  }}
                  placeholder="••••"
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 font-mono text-center text-lg tracking-[0.4em] focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              {pinError && (
                <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {pinError}
                </div>
              )}
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPinModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-[#3E200F] hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pinChecking}
                  className="px-4 py-2 rounded-lg bg-[#166534] hover:bg-[#14532D] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {pinChecking ? 'Checking...' : '🔓 Unlock Shift'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkbookApp />
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
