import React, { useEffect, useRef } from 'react';
import {
  BarChart3,
  BookOpen,
  Briefcase,
  Building2,
  Gauge,
  Globe,
  KeyRound,
  Landmark,
  LayoutDashboard,
  LogOut,
  MapPin,
  MessageSquare,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  PieChart,
  Play,
  Receipt,
  RefreshCw,
  ScanSearch,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  TrendingUp,
  Truck,
  UserCheck,
  Users,
  Warehouse,
  WifiOff,
  X,
} from 'lucide-react';
import { BRAND_LOGO_SRC } from '../lib/authBranding';
import type { LiveSyncMeta } from '../lib/ledgerAutomation';
import type { BusinessProfile, SheetId } from '../types/workbook';

export interface DashboardLiveStats {
  revenueCompact: string;
  netMarginPct: number;
  lowStockCount: number;
  auditIssuesCount: number;
  auditCriticalCount: number;
}

export interface SheetTabItem {
  id: SheetId;
  index: string;
  label: string;
  count?: number;
  liveText?: string;
  liveTone?: 'neutral' | 'positive' | 'warning' | 'danger';
  emoji?: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface SidebarProps {
  activeSheet: SheetId;
  onSelectSheet: (id: SheetId) => void;
  profile: BusinessProfile | null;
  counts: {
    sales: number;
    purchases: number;
    expenses: number;
    inventory: number;
    customers: number;
    suppliers: number;
    staff: number;
    posReceipts: number;
    posUsers: number;
    customerCredits: number;
    onlineOrders: number;
  };
  dashboardLiveStats: DashboardLiveStats;
  syncMeta: LiveSyncMeta;
  pendingAutomationCount: number;
  automationRunning?: boolean;
  onOpenAutomation: () => void;
  userEmail?: string | null;
  userName?: string | null;
  activeOperator?: {
    fullName: string;
    username?: string;
    role: string;
  } | null;
  onLockSwitchUser?: () => void;
  onOpenChangePassword: () => void;
  onOpenOfflinePin?: () => void;
  onSignOut: () => void;
  desktopOpen: boolean;
  onToggleDesktop: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  isOwner?: boolean;
}

const EMBLEM_SRC = BRAND_LOGO_SRC;

interface SidebarNavScrollListProps {
  openKey: string;
  children: React.ReactNode;
}

const SidebarNavScrollList: React.FC<SidebarNavScrollListProps> = ({ openKey, children }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const items = Array.from(container.querySelectorAll<HTMLElement>('[data-tab-fly]'));
    if (prefersReduced || typeof IntersectionObserver === 'undefined') {
      for (const el of items) {
        el.dataset.tabState = 'in';
        el.style.transitionDelay = '';
      }
      return;
    }

    const updateProgress = () => {
      const bar = progressRef.current;
      if (!bar) return;
      const maxScroll = container.scrollHeight - container.clientHeight;
      if (maxScroll <= 12) {
        bar.style.opacity = '0';
        bar.style.transform = 'scaleY(0)';
        return;
      }
      const ratio = Math.min(1, Math.max(0, container.scrollTop / maxScroll));
      bar.style.opacity = '1';
      bar.style.transform = `scaleY(${Math.max(0.08, ratio)})`;
    };

    const observer = new IntersectionObserver(
      (entries) => {
        let waveIdx = 0;
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          if (entry.isIntersecting) {
            const delay = Math.min(waveIdx * 36, 200);
            el.style.transitionDelay = `${delay}ms`;
            el.dataset.tabState = 'in';
            waveIdx += 1;
          } else {
            // Reset off-viewport tabs so scrolling up and down replays the flying animation
            el.style.transitionDelay = '';
            el.dataset.tabState = 'out';
          }
        }
      },
      {
        root: container,
        threshold: 0.08,
        rootMargin: '12px 0px -8px 0px',
      }
    );

    // Trigger crisp initial cascade wave whenever the drawer opens
    const containerRect = container.getBoundingClientRect();
    let initialWave = 0;
    for (const el of items) {
      el.style.transitionDelay = '';
      el.dataset.tabState = 'out';
      const rect = el.getBoundingClientRect();
      const inInitialView =
        containerRect.height > 0 &&
        rect.bottom > containerRect.top &&
        rect.top < containerRect.bottom;
      if (inInitialView) {
        const delay = Math.min(initialWave * 38, 260);
        initialWave += 1;
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            el.style.transitionDelay = `${delay}ms`;
            el.dataset.tabState = 'in';
          });
        });
      }
      observer.observe(el);
    }

    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        updateProgress();
      });
    };

    updateProgress();
    container.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      observer.disconnect();
      container.removeEventListener('scroll', onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [openKey]);

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      {/* Live vertical scroll progress indicator along right edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-2 bottom-2 right-1 w-[2px] rounded-full bg-white/5 overflow-hidden z-10"
      >
        <div
          ref={progressRef}
          className="w-full h-full origin-top bg-gradient-to-b from-orange-400 via-amber-400 to-yellow-300 transition-opacity duration-200"
          style={{ transform: 'scaleY(0)', opacity: 0 }}
        />
      </div>

      <div
        ref={scrollRef}
        className="sidebar-fly-list flex-1 overflow-y-auto overflow-x-hidden py-3.5 px-2.5 space-y-5 scroll-smooth"
      >
        {children}
      </div>
    </div>
  );
};

export const Sidebar: React.FC<SidebarProps> = ({
  activeSheet,
  onSelectSheet,
  profile,
  counts,
  dashboardLiveStats,
  syncMeta,
  pendingAutomationCount,
  automationRunning = false,
  onOpenAutomation,
  userEmail,
  userName,
  activeOperator = null,
  onLockSwitchUser,
  onOpenChangePassword,
  onOpenOfflinePin,
  onSignOut,
  desktopOpen,
  onToggleDesktop,
  mobileOpen,
  onCloseMobile,
  isOwner = false,
}) => {
  const businessName = profile?.businessName || 'Ethan Grain & Produce Store';
  const locationLabel = [profile?.city, profile?.country].filter(Boolean).join(', ') || 'Kampala, Uganda';

  const dashboardTabs: SheetTabItem[] = [
    {
      id: 'dashboard',
      index: '01',
      label: 'Executive Overview',
      icon: LayoutDashboard,
      liveText: dashboardLiveStats.revenueCompact,
      liveTone: 'neutral',
    },
    {
      id: 'analytics',
      index: '02',
      label: 'Financial Analytics',
      icon: BarChart3,
      liveText: `${dashboardLiveStats.netMarginPct.toFixed(1)}%`,
      liveTone: dashboardLiveStats.netMarginPct >= 0 ? 'positive' : 'danger',
    },
    {
      id: 'operations',
      index: '03',
      label: 'Operations & Growth',
      icon: Gauge,
      liveText: dashboardLiveStats.lowStockCount > 0 ? `${dashboardLiveStats.lowStockCount} low` : 'OK',
      liveTone: dashboardLiveStats.lowStockCount > 0 ? 'warning' : 'positive',
    },
    {
      id: 'audit',
      index: '04',
      label: 'Audit & Forecasting',
      icon: ScanSearch,
      liveText:
        dashboardLiveStats.auditIssuesCount > 0 ? `${dashboardLiveStats.auditIssuesCount} alerts` : 'Clean',
      liveTone:
        dashboardLiveStats.auditCriticalCount > 0
          ? 'danger'
          : dashboardLiveStats.auditIssuesCount > 0
            ? 'warning'
            : 'positive',
    },
    ...(isOwner
      ? [
          {
            id: 'aiTeam' as SheetId,
            index: '05',
            label: 'AI Team',
            icon: Briefcase,
            liveText: 'Owner',
            liveTone: 'neutral' as const,
          },
        ]
      : []),
  ];

  const posTabs: SheetTabItem[] = [
    { id: 'pos', index: '05', label: 'POS Checkout', emoji: '🛒', icon: ShoppingCart },
    { id: 'efris', index: '06', label: 'EFRIS & MoMo', count: counts.posReceipts, emoji: '📱', icon: Smartphone },
    { id: 'accounts', index: '07', label: 'Accounts & Till', emoji: '🏦', icon: Landmark },
    { id: 'credit', index: '08', label: 'Credit & Debtors', count: counts.customerCredits, emoji: '📒', icon: BookOpen },
    { id: 'users', index: '09', label: 'User Management', count: counts.posUsers, emoji: '👥', icon: ShieldCheck },
    { id: 'posSummary', index: '10', label: 'POS Summary', emoji: '📊', icon: PieChart },
  ];

  const onlineTabs: SheetTabItem[] = [
    { id: 'onlineOrders', index: '11', label: 'Online Orders & AI', count: counts.onlineOrders, icon: MessageSquare },
    { id: 'workspace', index: '12', label: 'Google Workspace', emoji: '☁️', icon: Globe },
    { id: 'stores', index: '13', label: 'Store Locations & Map', emoji: '🗺️', icon: MapPin },
    { id: 'updates', index: '14', label: 'Updates & Sync', emoji: '🔄', icon: RefreshCw },
  ];

  const sheetTabs: SheetTabItem[] = [
    { id: 'sales', index: '13', label: 'Sales', count: counts.sales, icon: TrendingUp },
    { id: 'purchases', index: '14', label: 'Stock Purchases', count: counts.purchases, icon: Truck },
    { id: 'expenses', index: '15', label: 'Expenses', count: counts.expenses, icon: Receipt },
    { id: 'inventory', index: '16', label: 'Inventory', count: counts.inventory, icon: Package },
    { id: 'customers', index: '17', label: 'Customers', count: counts.customers, icon: Users },
    { id: 'suppliers', index: '18', label: 'Suppliers', count: counts.suppliers, icon: Warehouse },
    { id: 'staff', index: '19', label: 'Team & Payroll', count: counts.staff, icon: UserCheck },
    { id: 'profile', index: '20', label: 'Business Profile', icon: Building2 },
  ];

  const handleTabClick = (id: SheetId) => {
    onSelectSheet(id);
    onCloseMobile();
  };

  const liveToneClass = (tone: SheetTabItem['liveTone'], isActive: boolean) => {
    if (tone === 'positive') return isActive ? 'text-emerald-700 font-semibold' : 'text-emerald-300';
    if (tone === 'warning') return isActive ? 'text-amber-700 font-semibold' : 'text-amber-300';
    if (tone === 'danger') return isActive ? 'text-rose-700 font-semibold' : 'text-rose-300';
    return isActive ? 'text-orange-700 font-semibold' : 'text-orange-50';
  };

  const renderTab = (tab: SheetTabItem, flyStyle: 'glide' | 'swing' | 'lift') => {
    const Icon = tab.icon;
    const isActive = activeSheet === tab.id;
    return (
      <button
        key={tab.id}
        type="button"
        data-tab-fly={flyStyle}
        data-tab-state="in"
        onClick={() => handleTabClick(tab.id)}
        aria-current={isActive ? 'page' : undefined}
        className={`group relative flex items-center justify-between gap-2 px-3 py-2.5 text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 cursor-pointer ${
          isActive
            ? 'bg-white text-[#7C2D12] font-semibold shadow-[0_10px_24px_-8px_rgba(251,146,60,0.68)]'
            : 'text-orange-50 hover:text-white hover:bg-white/15'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`font-mono text-[10px] tabular-nums shrink-0 ${
              isActive ? 'text-orange-700 font-semibold' : 'text-orange-100 group-hover:text-white'
            }`}
          >
            {tab.index}
          </span>
          {tab.emoji ? (
            <span className="text-sm leading-none w-4 text-center shrink-0 transition-transform duration-150 group-hover:scale-110" aria-hidden="true">
              {tab.emoji}
            </span>
          ) : (
            <Icon
              className={`w-4 h-4 shrink-0 transition-transform duration-150 group-hover:scale-110 ${
                isActive ? 'text-orange-700' : 'text-orange-100 group-hover:text-white'
              }`}
            />
          )}
          <span className="text-[13px] whitespace-nowrap truncate">{tab.label}</span>
        </div>

        {tab.liveText ? (
          <span
            className={`font-mono text-[10px] tabular-nums shrink-0 ${liveToneClass(tab.liveTone, isActive)}`}
          >
            {tab.liveText}
          </span>
        ) : typeof tab.count === 'number' ? (
          <span
            className={`font-mono text-[11px] tabular-nums shrink-0 ${
              isActive ? 'text-orange-800 font-semibold' : 'text-orange-100 group-hover:text-white'
            }`}
          >
            {tab.count}
          </span>
        ) : null}
      </button>
    );
  };

  const syncLabel = syncMeta.hasPendingWrites
    ? 'Syncing...'
    : syncMeta.connected && !syncMeta.fromCache
      ? `Live${syncMeta.lastSyncedAt ? ` · ${syncMeta.lastSyncedAt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })}` : ''}`
      : syncMeta.fromCache
        ? 'Cached'
        : 'Connecting...';

  const navContent = (mode: 'desktop' | 'mobile') => (
    <aside
      className={`v22-glass-dark flex flex-col w-[276px] text-orange-50 select-none shrink-0 overflow-hidden ${
        mode === 'desktop'
          ? 'h-[calc(100vh-1.5rem)] rounded-2xl border border-orange-100/22'
          : 'h-full shadow-2xl border-r border-orange-100/22'
      }`}
    >
      {/* Business Identity Block + Live Sync */}
      <div className="px-4 pt-4 pb-4 border-b border-white/10">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => handleTabClick('dashboard')}
            className="flex items-center gap-3 text-left group min-w-0 cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl overflow-hidden bg-[#184C35] shrink-0 ring-1 ring-[#D49B1A]/60 shadow-[0_0_18px_-4px_rgba(212,155,26,0.45)] flex items-center justify-center">
              <img
                src={EMBLEM_SRC}
                alt={businessName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-white truncate leading-snug group-hover:text-orange-200 transition-colors">
                {businessName}
              </div>
              <div className="flex items-center gap-1 text-[11px] text-orange-100 truncate mt-0.5">
                <MapPin className="w-3 h-3 shrink-0 text-orange-200" />
                <span className="truncate">{locationLabel}</span>
              </div>
            </div>
          </button>

          {mode === 'desktop' ? (
            <button
              type="button"
              onClick={onToggleDesktop}
              title="Float tabs out"
              aria-label="Collapse floating tabs panel"
              className="p-1.5 rounded-lg text-orange-100 hover:text-white hover:bg-white/15 transition-colors cursor-pointer shrink-0"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation"
              className="p-1.5 rounded-lg text-orange-100 hover:text-white hover:bg-white/15 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Real Firestore Live Sync Status */}
        <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-2 font-mono tabular-nums text-orange-50/90">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                syncMeta.hasPendingWrites
                  ? 'bg-amber-300 animate-pulse'
                  : syncMeta.connected && !syncMeta.fromCache
                    ? 'bg-orange-400 animate-live-dot'
                    : 'bg-stone-400'
              }`}
              aria-hidden="true"
            />
            {syncLabel}
          </span>
          <button
            type="button"
            disabled={automationRunning}
            onClick={() => {
              onCloseMobile();
              onOpenAutomation();
            }}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer ${
              pendingAutomationCount > 0
                ? 'bg-amber-500/25 text-amber-200 hover:bg-amber-500/35'
                : 'text-orange-100 hover:text-white hover:bg-white/15'
            }`}
          >
            {automationRunning ? (
              <RefreshCw className="w-2.5 h-2.5 animate-spin" />
            ) : (
              <Play className="w-2.5 h-2.5" />
            )}
            <span>
              {automationRunning
                ? 'Syncing...'
                : pendingAutomationCount > 0
                ? `Fix ${pendingAutomationCount}`
                : 'Ledger Synced'}
            </span>
          </button>
        </div>
      </div>

      {/* Vertically Aligned Grouped Workbook Sheet Tabs with Scroll Flying Animations */}
      <SidebarNavScrollList
        openKey={mode === 'desktop' ? `d-${desktopOpen ? '1' : '0'}` : `m-${mobileOpen ? '1' : '0'}`}
      >
        <div>
          <div
            data-tab-fly="heading"
            data-tab-state="in"
            className="px-2.5 mb-2 flex items-center justify-between text-[11px] font-semibold text-orange-100 tracking-wide"
          >
            <span>Dashboards</span>
            <span className="font-mono text-[10px] text-orange-100">Live</span>
          </div>
          <nav className="flex flex-col gap-0.5" aria-label="Dashboard pages">
            {dashboardTabs.map((tab) => renderTab(tab, 'glide'))}
          </nav>
        </div>

        <div>
          <div
            data-tab-fly="heading"
            data-tab-state="in"
            className="px-2.5 mb-2 text-[11px] font-semibold text-amber-200 tracking-wide"
          >
            🇺🇬 POS System (Uganda)
          </div>
          <nav className="flex flex-col gap-0.5" aria-label="POS System tabs">
            {posTabs.map((tab) => renderTab(tab, 'swing'))}
          </nav>
        </div>

        <div>
          <div
            data-tab-fly="heading"
            data-tab-state="in"
            className="px-2.5 mb-2 text-[11px] font-semibold text-emerald-200 tracking-wide"
          >
            Online &amp; Workspace
          </div>
          <nav className="flex flex-col gap-0.5" aria-label="Online Orders and Google Workspace tabs">
            {onlineTabs.map((tab) => renderTab(tab, 'glide'))}
          </nav>
        </div>

        <div>
          <div
            data-tab-fly="heading"
            data-tab-state="in"
            className="px-2.5 mb-2 text-[11px] font-semibold text-orange-100 tracking-wide"
          >
            Data Entry Sheets
          </div>
          <nav className="flex flex-col gap-0.5" aria-label="Workbook sheet tabs">
            {sheetTabs.map((tab) => renderTab(tab, 'lift'))}
          </nav>
        </div>

        {/* Quick Business Metadata Card inside Sidebar */}
        {profile?.phone || profile?.businessHours ? (
          <div
            data-tab-fly="lift"
            data-tab-state="in"
            className="mx-1 px-3 py-3 rounded-xl bg-white/10 border border-orange-200/25 text-[11px] text-orange-50 space-y-1.5"
          >
            {profile.industry && (
              <div className="text-white font-semibold truncate">{profile.industry}</div>
            )}
            {profile.phone && <div className="font-mono tabular-nums truncate text-orange-50">{profile.phone}</div>}
            {profile.businessHours && <div className="text-orange-100 leading-relaxed">{profile.businessHours}</div>}
          </div>
        ) : null}
      </SidebarNavScrollList>

      {/* Account Footer */}
      <div className="px-4 py-3 border-t border-white/15 bg-[#190A03]/55">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">
              {activeOperator?.fullName || userName || 'Workspace Owner'}
            </div>
            <div className="text-[11px] text-orange-100 truncate">
              {activeOperator
                ? `${activeOperator.username ? `@${activeOperator.username} · ` : ''}${activeOperator.role}`
                : userEmail || ''}
            </div>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            {onLockSwitchUser && (
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  onLockSwitchUser();
                }}
                title="Lock terminal & switch user"
                aria-label="Lock terminal and switch user"
                className="p-2 rounded-lg text-amber-200 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                <Users className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onOpenChangePassword();
              }}
              title="Change password"
              aria-label="Change password"
              className="p-2 rounded-lg text-orange-100 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
            </button>
            {onOpenOfflinePin && (
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  onOpenOfflinePin();
                }}
                title="Offline sign-in PIN"
                aria-label="Offline sign-in PIN"
                className="p-2 rounded-lg text-orange-100 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                <WifiOff className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onSignOut}
              title="Sign out"
              aria-label="Sign out"
              className="p-2 rounded-lg text-orange-100 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop Floating Animated Drawer */}
      <div
        className={`hidden lg:flex h-screen sticky top-0 shrink-0 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          desktopOpen
            ? 'w-[300px] p-3 pr-0 opacity-100 translate-x-0'
            : 'w-0 p-0 opacity-0 -translate-x-8 pointer-events-none'
        }`}
        aria-hidden={!desktopOpen}
      >
        {navContent('desktop')}
      </div>

      {/* Desktop Floating Edge Handle when tucked out */}
      <button
        type="button"
        onClick={onToggleDesktop}
        aria-label="Open floating dashboard tabs"
        title="Show floating tabs list"
        className={`hidden lg:inline-flex items-center gap-1.5 fixed left-3 top-[68px] z-40 px-3 py-2 rounded-xl bg-[#431407]/95 hover:bg-orange-600 backdrop-blur-xl text-white text-xs font-semibold border border-orange-300/25 shadow-[0_14px_32px_-8px_rgba(154,52,18,0.58)] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
          desktopOpen
            ? 'opacity-0 -translate-x-6 pointer-events-none'
            : 'opacity-100 translate-x-0'
        }`}
      >
        <PanelLeftOpen className="w-3.5 h-3.5" />
        <span>Tabs</span>
        {pendingAutomationCount > 0 && (
          <span className="ml-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-[#23140A] font-mono text-[10px] font-bold flex items-center justify-center">
            {pendingAutomationCount > 99 ? '99+' : pendingAutomationCount}
          </span>
        )}
      </button>

      {/* Mobile Floating Animated Drawer */}
      <div
        className={`fixed inset-0 z-50 lg:hidden flex transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          mobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden={!mobileOpen}
      >
        <div
          className="fixed inset-0 bg-[#190A03]/65 backdrop-blur-[2px]"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
        <div
          className={`relative z-10 flex h-full transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {navContent('mobile')}
        </div>
      </div>
    </>
  );
};
