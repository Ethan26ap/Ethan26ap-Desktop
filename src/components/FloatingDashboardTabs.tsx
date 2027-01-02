import React, { useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Gauge,
  LayoutDashboard,
  PanelLeft,
  Play,
  RefreshCw,
  ScanSearch,
} from 'lucide-react';
import type { LiveSyncMeta } from '../lib/ledgerAutomation';
import type { SheetId } from '../types/workbook';
import type { DashboardLiveStats } from './Sidebar';

interface FloatingDashboardTabsProps {
  activeSheet: SheetId;
  onNavigate: (sheet: SheetId) => void;
  stats: DashboardLiveStats;
  syncMeta: LiveSyncMeta;
  pendingAutomationCount: number;
  automationRunning?: boolean;
  onOpenAutomation: () => void;
  onOpenKpiSummary: () => void;
  desktopSidebarOpen: boolean;
  onToggleDesktopSidebar: () => void;
}

export const FloatingDashboardTabs: React.FC<FloatingDashboardTabsProps> = ({
  activeSheet,
  onNavigate,
  stats,
  syncMeta,
  pendingAutomationCount,
  automationRunning = false,
  onOpenAutomation,
  onOpenKpiSummary,
  desktopSidebarOpen,
  onToggleDesktopSidebar,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  const tabs: {
    id: SheetId;
    index: string;
    label: string;
    liveValue: string;
    tone: 'neutral' | 'positive' | 'warning' | 'danger';
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      id: 'dashboard',
      index: '01',
      label: 'Executive Overview',
      liveValue: stats.revenueCompact,
      tone: 'neutral',
      icon: LayoutDashboard,
    },
    {
      id: 'analytics',
      index: '02',
      label: 'Financial Analytics',
      liveValue: `${stats.netMarginPct.toFixed(1)}% margin`,
      tone: stats.netMarginPct >= 0 ? 'positive' : 'danger',
      icon: BarChart3,
    },
    {
      id: 'operations',
      index: '03',
      label: 'Operations & Growth',
      liveValue: stats.lowStockCount > 0 ? `${stats.lowStockCount} low stock` : 'Stock healthy',
      tone: stats.lowStockCount > 0 ? 'warning' : 'positive',
      icon: Gauge,
    },
    {
      id: 'audit',
      index: '04',
      label: 'Audit & Forecasting',
      liveValue: stats.auditIssuesCount > 0 ? `${stats.auditIssuesCount} alerts` : 'All clear',
      tone:
        stats.auditCriticalCount > 0
          ? 'danger'
          : stats.auditIssuesCount > 0
            ? 'warning'
            : 'positive',
      icon: ScanSearch,
    },
  ];

  const toneClass = (tone: 'neutral' | 'positive' | 'warning' | 'danger', isActive: boolean) => {
    if (isActive) {
      if (tone === 'warning') return 'text-amber-200';
      if (tone === 'danger') return 'text-rose-200';
      return 'text-orange-100';
    }
    if (tone === 'positive') return 'text-emerald-700';
    if (tone === 'warning') return 'text-amber-700';
    if (tone === 'danger') return 'text-rose-700';
    return 'text-orange-700';
  };

  return (
    <div
      className="v22-glass-bar sticky top-[62px] z-20 mb-6 rounded-2xl transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
      aria-label="Floating dashboard tabs"
    >
      {/* Top Compact Bar */}
      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onToggleDesktopSidebar}
            className="hidden lg:inline-flex items-center gap-1.5 text-xs font-semibold text-[#4A2511] hover:text-orange-700 transition-colors cursor-pointer"
            title={desktopSidebarOpen ? 'Hide side tabs list' : 'Show side tabs list'}
          >
            <PanelLeft className="w-3.5 h-3.5" />
            <span>{desktopSidebarOpen ? 'Hide List' : 'Show List'}</span>
          </button>
          <span className="hidden lg:inline text-orange-500" aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-[#4E2B16]">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                syncMeta.hasPendingWrites
                  ? 'bg-amber-500 animate-pulse'
                  : syncMeta.connected && !syncMeta.fromCache
                    ? 'bg-orange-500 animate-live-dot'
                    : 'bg-stone-400'
              }`}
              aria-hidden="true"
            />
            {syncMeta.hasPendingWrites
              ? 'Syncing live'
              : syncMeta.connected && !syncMeta.fromCache
                ? 'Live dashboards'
                : syncMeta.fromCache
                  ? 'Cached'
                  : 'Connecting'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenKpiSummary}
            className="v32-btn-dark inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <ClipboardList className="w-3 h-3 text-orange-300" />
            <span>KPI Summary</span>
          </button>

          <button
            type="button"
            onClick={onOpenAutomation}
            disabled={automationRunning}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              pendingAutomationCount > 0
                ? 'v32-btn-primary text-white'
                : 'bg-orange-50 hover:bg-orange-100 border border-orange-200/80 text-orange-800'
            }`}
          >
            {automationRunning ? (
              <RefreshCw className="w-3 h-3 animate-spin" />
            ) : (
              <Play className="w-3 h-3" />
            )}
            <span>
              {automationRunning
                ? 'Syncing...'
                : pendingAutomationCount > 0
                ? `Automate (${pendingAutomationCount})`
                : 'Ledger Synced'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-orange-200/80 bg-white hover:bg-orange-50 text-xs font-medium text-[#4A2511] hover:text-orange-800 transition-colors cursor-pointer"
          >
            {collapsed ? (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Show Tabs</span>
              </>
            ) : (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Float Out</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Smooth Collapsible 4-Tab Live Grid */}
      <div
        className={`grid transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          collapsed
            ? 'grid-rows-[0fr] opacity-0 pointer-events-none'
            : 'grid-rows-[1fr] opacity-100'
        }`}
      >
        <div className="overflow-hidden">
          <div className="px-3 pb-3 pt-1.5 border-t border-orange-100/80 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeSheet === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onNavigate(tab.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`group text-left rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-all duration-200 cursor-pointer ${
                    isActive
                      ? 'bg-gradient-to-br from-[#431407] via-[#9A3412] to-[#EA580C] text-white shadow-[0_12px_26px_-10px_rgba(194,65,12,0.62)] ring-1 ring-orange-400/40 -translate-y-0.5'
                      : 'v22-glass-tab text-[#1C0E05] hover:-translate-y-0.5'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${
                        isActive
                          ? 'bg-white/15 text-orange-100 ring-1 ring-white/20'
                          : 'bg-white text-orange-700 border border-orange-200/70 shadow-xs'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div
                        className={`font-display text-xs font-bold truncate ${
                          isActive ? 'text-white' : 'text-[#23140A]'
                        }`}
                      >
                        {tab.index}. {tab.label}
                      </div>
                      <div
                        className={`font-mono text-[11px] tabular-nums truncate mt-0.5 ${toneClass(
                          tab.tone,
                          isActive
                        )}`}
                      >
                        {tab.liveValue}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
