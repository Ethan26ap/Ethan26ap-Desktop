import React, { useMemo, useState } from 'react';
import {
  ClipboardList,
  FileSpreadsheet,
  LogOut,
  Menu,
  Sparkles,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { BRAND_LOGO_SRC, DEFAULT_BUSINESS_NAME } from '../lib/authBranding';
import { generateAndDownloadExcelWorkbook } from '../lib/excelExport';
import { formatCompactMoney, formatMoney } from '../lib/formatters';
import { computeLedgerAudit } from '../lib/ledgerAnalytics';
import type { OfflineSessionUser } from '../lib/offlineAuth';
import type { ActiveOperatorInfo } from '../lib/operatorAuth';
import { loadCachedYearCloses } from '../lib/yearClose';
import type { SheetId, WorkbookData } from '../types/workbook';
import { AiAssistantChatWidget } from './AiAssistantChatWidget';
import { AiTeamSheet } from './AiTeamSheet';
import { CustomersSheet } from './CustomersSheet';
import { DashboardSheet } from './DashboardSheet';
import { ExpensesSheet } from './ExpensesSheet';
import { FinancialAnalyticsSheet } from './FinancialAnalyticsSheet';
import { InventorySheet } from './InventorySheet';
import { KpiSummaryModal } from './KpiSummaryModal';
import { LedgerAuditSheet } from './LedgerAuditSheet';
import { MaizeFarmBackdrop } from './MaizeFarmBackdrop';
import { OnlineOrdersSheet } from './OnlineOrdersSheet';
import { OperationsDashboardSheet } from './OperationsDashboardSheet';
import { PosSummarySheet } from './PosSummarySheet';
import { SalesSheet } from './SalesSheet';
import { Sidebar } from './Sidebar';

interface OfflineWorkspaceViewProps {
  session: OfflineSessionUser;
  activeOperator?: ActiveOperatorInfo | null;
  workbook: WorkbookData;
  snapshotSavedAt: string | null;
  orderFormUrl: string;
  onOrderFormUrlChange: (url: string) => void;
  isOnline: boolean;
  onSignInOnline: () => void;
  onLockOffline: () => void;
}

const OFFLINE_TABS: SheetId[] = [
  'dashboard',
  'analytics',
  'operations',
  'audit',
  'aiTeam',
  'posSummary',
  'onlineOrders',
  'sales',
  'inventory',
  'expenses',
  'customers',
];

export const OfflineWorkspaceView: React.FC<OfflineWorkspaceViewProps> = ({
  session,
  activeOperator = null,
  workbook,
  snapshotSavedAt,
  orderFormUrl,
  onOrderFormUrlChange,
  isOnline,
  onSignInOnline,
  onLockOffline,
}) => {
  const [activeSheet, setActiveSheet] = useState<SheetId>('dashboard');
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [aiChatOpen, setAiChatOpen] = useState(false);
  const [kpiSummaryOpen, setKpiSummaryOpen] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const currency = workbook.profile?.currency || 'UGX';
  const businessName = workbook.profile?.businessName || DEFAULT_BUSINESS_NAME;
  const offlineWorkbook = useMemo<WorkbookData>(() => {
    const ownerId = workbook.profile?.ownerId || session.uid;
    if (!ownerId || (workbook.yearCloses && workbook.yearCloses.length > 0)) return workbook;
    const cached = loadCachedYearCloses(ownerId);
    return cached.length > 0 ? { ...workbook, yearCloses: cached } : workbook;
  }, [workbook, session.uid]);

  const dashboardLiveStats = useMemo(() => {
    const rev = workbook.sales.reduce((s, r) => s + (Number(r.total) || 0), 0);
    const exp = workbook.expenses.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const net = rev - exp;
    const netMarginPct = rev > 0 ? Math.round((net / rev) * 1000) / 10 : 0;
    const lowStock = workbook.inventory.filter(
      (i) => i.quantity <= i.reorderLevel
    ).length;
    const audit = computeLedgerAudit(workbook);
    return {
      revenueCompact: formatCompactMoney(rev, currency),
      netMarginPct,
      lowStockCount: lowStock,
      auditIssuesCount: audit.criticalCount + audit.warningCount,
      auditCriticalCount: audit.criticalCount,
    };
  }, [workbook, currency]);

  const savedLabel = useMemo(() => {
    if (!snapshotSavedAt) return 'no cached snapshot yet';
    try {
      return new Date(snapshotSavedAt).toLocaleString([], {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return snapshotSavedAt;
    }
  }, [snapshotSavedAt]);

  const notifyReadOnly = () => {
    setNotice(
      'Offline sign-in mode is view-only. Connect to the internet and click "Sign in online" to save or sync new changes.'
    );
    return Promise.reject(
      new Error('Offline sign-in mode is view-only. Sign in online to save changes.')
    );
  };

  const isOwner = !activeOperator || activeOperator.role === 'Owner';

  const allowedOfflineTabs = useMemo(() => {
    if (!activeOperator || activeOperator.role === 'Owner') {
      return OFFLINE_TABS;
    }
    if (activeOperator.role === 'Manager') {
      return OFFLINE_TABS.filter((tab) => tab !== 'aiTeam');
    }
    return OFFLINE_TABS.filter((tab) => {
      if (tab === 'aiTeam') return false;
      if (tab === 'analytics' || tab === 'audit' || tab === 'expenses') {
        return activeOperator.canViewAccounts;
      }
      if (tab === 'inventory' || tab === 'operations') {
        return activeOperator.canManageStock || activeOperator.canSell;
      }
      if (tab === 'sales' || tab === 'posSummary' || tab === 'customers' || tab === 'onlineOrders') {
        return activeOperator.canSell || activeOperator.canViewAccounts;
      }
      return true;
    });
  }, [activeOperator]);

  const handleSelectSheet = (sheet: SheetId) => {
    if (!OFFLINE_TABS.includes(sheet)) {
      setNotice(
        'This tab requires an online sign-in session. Showing your cached offline workbook sheets.'
      );
      return;
    }
    if (!allowedOfflineTabs.includes(sheet)) {
      setNotice(
        `Access restricted for role "${activeOperator?.role}". Contact an Owner for permission.`
      );
      return;
    }
    setActiveSheet(sheet);
  };

  const handleExportExcel = async (selectedYear?: string) => {
    setExportingExcel(true);
    try {
      await generateAndDownloadExcelWorkbook(
        offlineWorkbook,
        undefined,
        selectedYear
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to export Excel workbook.');
    } finally {
      setExportingExcel(false);
    }
  };

  const syncMeta = {
    connected: false,
    fromCache: true,
    hasPendingWrites: false,
    lastSyncedAt: snapshotSavedAt ? new Date(snapshotSavedAt) : null,
    updateCount: 0,
  };

  return (
    <div className="relative min-h-screen flex">
      <MaizeFarmBackdrop />
      <div className="relative z-10 flex w-full min-w-0">
        <Sidebar
          activeSheet={activeSheet}
          onSelectSheet={handleSelectSheet}
          isOwner={isOwner}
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
          pendingAutomationCount={0}
          onOpenAutomation={() =>
            setNotice('Connect to the internet and sign in online to run automated ledger fixes.')
          }
          userEmail={session.email}
          userName={activeOperator?.fullName || session.displayName}
          activeOperator={
            activeOperator
              ? {
                  fullName: activeOperator.fullName,
                  username: activeOperator.username,
                  role: activeOperator.role,
                }
              : null
          }
          onLockSwitchUser={onLockOffline}
          onOpenChangePassword={() =>
            setNotice('Connect to the internet and sign in online to change your password.')
          }
          onSignOut={onLockOffline}
          desktopOpen={desktopSidebarOpen}
          onToggleDesktop={() => setDesktopSidebarOpen((v) => !v)}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        <div className="flex-1 min-w-0 flex flex-col">
          <header className="v22-glass-bar sticky top-0 z-30 h-14 border-x-0 border-t-0 rounded-none border-b border-white/75 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open sheet tabs"
                className="lg:hidden p-2 -ml-2 rounded-lg text-[#9A3412] hover:bg-orange-50 cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
              <img
                src={BRAND_LOGO_SRC}
                alt={businessName}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-lg object-cover shrink-0 ring-1 ring-[#D49B1A]/60"
              />
              <span className="font-display font-semibold text-sm text-[#23140A] truncate">
                {businessName}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setKpiSummaryOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-orange-200 bg-orange-50 hover:bg-orange-100 text-[#7C2D12] text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <ClipboardList className="w-3.5 h-3.5" />
                <span>KPI Summary</span>
              </button>
              <button
                type="button"
                onClick={() => void handleExportExcel()}
                disabled={exportingExcel}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#166534] hover:bg-[#14532D] disabled:opacity-60 text-white text-xs font-medium whitespace-nowrap cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{exportingExcel ? 'Preparing...' : 'Download Excel'}</span>
              </button>
              <button
                type="button"
                onClick={onSignInOnline}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                <span>{isOnline ? 'Sign in online' : 'Lock / Switch'}</span>
              </button>
              <button
                type="button"
                onClick={onLockOffline}
                title="Lock offline session"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-[#2E170A] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Lock</span>
              </button>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto space-y-5">
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <WifiOff className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <strong>
                    {activeOperator
                      ? `Staff PIN session · ${activeOperator.fullName} (@${activeOperator.username} · ${activeOperator.role})`
                      : 'Offline sign-in session'}
                  </strong>{' '}
                  {!activeOperator && (
                    <>
                      for <span className="font-mono">{session.email}</span>
                    </>
                  )}{' '}
                  · Cached snapshot: {savedLabel}.{' '}
                  {isOnline
                    ? 'Internet is back! Click "Sign in online" for full editing and live sync.'
                    : 'Viewing cached records (read-only until you reconnect and sign in online).'}
                </div>
              </div>
              <button
                type="button"
                onClick={onSignInOnline}
                className="px-3 py-1.5 rounded-lg bg-amber-900 hover:bg-amber-800 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                {isOnline ? 'Sign in online now' : 'Back to Sign In'}
              </button>
            </div>

            {notice && (
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-[#3E200F] flex items-center justify-between gap-3">
                <span>{notice}</span>
                <button
                  type="button"
                  onClick={() => setNotice(null)}
                  className="text-[#184C35] font-semibold hover:underline cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {!snapshotSavedAt && workbook.sales.length === 0 && workbook.inventory.length === 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-[#4E2B16]">
                No cached workbook snapshot is saved on this device yet. Connect to the internet and sign in once to cache your sales, stock, and online orders for offline viewing.
              </div>
            )}

            {activeSheet === 'dashboard' && (
              <DashboardSheet
                data={workbook}
                onNavigate={handleSelectSheet}
                onLoadSample={() =>
                  setNotice('Connect to the internet and sign in online to load sample data.')
                }
                loadingSample={false}
                onExportExcel={() => void handleExportExcel()}
                exportingExcel={exportingExcel}
                syncMeta={syncMeta}
                pendingAutomationCount={0}
                onOpenAutomation={() =>
                  setNotice('Connect to the internet and sign in online to run automation.')
                }
                onOpenKpiSummary={() => setKpiSummaryOpen(true)}
              />
            )}

            {activeSheet === 'analytics' && (
              <FinancialAnalyticsSheet
                data={workbook}
                onNavigate={handleSelectSheet}
                onExportExcel={() => void handleExportExcel()}
              />
            )}
            {activeSheet === 'operations' && (
              <OperationsDashboardSheet data={workbook} onNavigate={handleSelectSheet} />
            )}
            {activeSheet === 'audit' && (
              <LedgerAuditSheet
                data={workbook}
                onNavigate={handleSelectSheet}
              />
            )}
            {activeSheet === 'aiTeam' && (
              <AiTeamSheet
                data={offlineWorkbook}
                isOwner={isOwner}
                onNavigate={handleSelectSheet}
                readOnly
              />
            )}
            {activeSheet === 'posSummary' && (
              <PosSummarySheet data={workbook} currency={currency} />
            )}
            {activeSheet === 'onlineOrders' && (
              <OnlineOrdersSheet
                orders={workbook.onlineOrders || []}
                inventory={workbook.inventory}
                sales={workbook.sales}
                currency={currency}
                businessName={businessName}
                businessPhone={workbook.profile?.phone || ''}
                businessEmail={workbook.profile?.email || session.email}
                onSave={() => notifyReadOnly()}
                onDelete={() => notifyReadOnly()}
                onOpenAiChat={() => setAiChatOpen(true)}
              />
            )}
            {activeSheet === 'sales' && (
              <SalesSheet
                sales={workbook.sales}
                customers={workbook.customers}
                inventory={workbook.inventory}
                purchases={workbook.purchases}
                currency={currency}
                onSave={() => notifyReadOnly()}
                onDelete={() => notifyReadOnly()}
              />
            )}
            {activeSheet === 'inventory' && (
              <InventorySheet
                items={workbook.inventory}
                purchases={workbook.purchases}
                sales={workbook.sales}
                suppliers={workbook.suppliers}
                currency={currency}
                onSave={() => notifyReadOnly()}
                onDelete={() => notifyReadOnly()}
              />
            )}
            {activeSheet === 'expenses' && (
              <ExpensesSheet
                expenses={workbook.expenses}
                currency={currency}
                onSave={() => notifyReadOnly()}
                onDelete={() => notifyReadOnly()}
              />
            )}
            {activeSheet === 'customers' && (
              <CustomersSheet
                customers={workbook.customers}
                sales={workbook.sales}
                currency={currency}
                onSave={() => notifyReadOnly()}
                onDelete={() => notifyReadOnly()}
              />
            )}
          </main>
        </div>
      </div>

      {!aiChatOpen && (
        <button
          type="button"
          onClick={() => setAiChatOpen(true)}
          aria-label="Chat with Ethan"
          className="fixed bottom-6 right-6 z-40 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-gradient-to-r from-[#184C35] to-teal-700 hover:from-[#123828] hover:to-teal-800 text-white text-xs font-semibold shadow-xl border border-emerald-300/30 cursor-pointer"
        >
          <Sparkles className="w-4 h-4 text-emerald-200" />
          <span className="hidden sm:inline">Ethan</span>
        </button>
      )}
      <KpiSummaryModal
        open={kpiSummaryOpen}
        onClose={() => setKpiSummaryOpen(false)}
        data={offlineWorkbook}
        onNavigate={handleSelectSheet}
        onExportExcel={(yr) => void handleExportExcel(yr)}
        onOpenAutomation={() =>
          setNotice('Connect to the internet and sign in online to run automation.')
        }
        readOnly
        viewerRole={activeOperator?.role || 'Offline View'}
      />
      <AiAssistantChatWidget
        workbookData={workbook}
        isOpen={aiChatOpen}
        onClose={() => setAiChatOpen(false)}
        onRequestOpen={() => setAiChatOpen(true)}
        orderFormUrl={orderFormUrl}
        onOrderFormUrlChange={onOrderFormUrlChange}
      />
    </div>
  );
};
