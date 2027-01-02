import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, LayoutDashboard, Play, RefreshCw } from 'lucide-react';
import {
  calculateTotalCOGS,
  computeStockLeftValuation,
  estimateMonthlyPayroll,
  formatCompactMoney,
  formatMoney,
} from '../lib/formatters';
import type { LiveSyncMeta } from '../lib/ledgerAutomation';
import type { SheetId, WorkbookData } from '../types/workbook';

interface PersistentDashboardStripProps {
  data: WorkbookData;
  activeSheet: SheetId;
  onNavigate: (sheet: SheetId) => void;
  syncMeta: LiveSyncMeta;
  pendingAutomationCount: number;
  automationRunning?: boolean;
  onOpenAutomation: () => void;
}

function formatSyncTime(date: Date | null): string {
  if (!date) return 'Connecting...';
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export const PersistentDashboardStrip: React.FC<PersistentDashboardStripProps> = ({
  data,
  activeSheet,
  onNavigate,
  syncMeta,
  pendingAutomationCount,
  automationRunning = false,
  onOpenAutomation,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const currency = data.profile?.currency || 'UGX';

  const metrics = useMemo(() => {
    const totalRevenue = data.sales.reduce((sum, s) => sum + (Number(s.total) || 0), 0);
    const collectedRevenue = data.sales
      .filter((s) => s.status === 'Paid')
      .reduce((sum, s) => sum + (Number(s.total) || 0), 0);
    const totalExpenses = data.expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const receivedPurchases = data.purchases
      .filter((p) => p.status === 'Received')
      .reduce((sum, p) => sum + (Number(p.totalCost) || 0), 0);
    const totalCOGS = calculateTotalCOGS(data.sales, data.inventory, data.purchases);
    const grossProfit = totalRevenue - totalCOGS;
    const grossMargin = totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0;
    const netProfit = grossProfit - totalExpenses;
    const profitMargin = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;
    const stockValuation = computeStockLeftValuation(data.inventory, data.sales);
    const stockValue = data.inventory.reduce((sum, i) => {
      const stored = Number(i.stockValue);
      if (Number.isFinite(stored) && stored > 0) return sum + stored;
      return sum + Math.max(0, Number(i.quantity) || 0) * Math.max(0, Number(i.unitCost) || 0);
    }, 0);
    const lowOrOutCount = stockValuation.lowOrOutStockCount;
    const activeCustomers = data.customers.filter((c) => c.status === 'Active').length;
    const activeStaff = data.staff.filter((s) => s.status === 'Active');
    const monthlyPayroll = activeStaff.reduce(
      (sum, s) => sum + estimateMonthlyPayroll(s.payRate, s.payFrequency),
      0
    );

    return {
      totalRevenue,
      collectedRevenue,
      totalExpenses,
      totalCOGS,
      grossProfit,
      grossMargin,
      receivedPurchases,
      netProfit,
      profitMargin,
      stockValue,
      costOfGoodsLeft: stockValuation.costOfGoodsLeft,
      unitsLeft: stockValuation.unitsLeft,
      lowOrOutCount,
      activeCustomers,
      activeStaffCount: activeStaff.length,
      monthlyPayroll,
    };
  }, [data]);

  const kpis: {
    id: SheetId;
    label: string;
    value: string;
    sub: string;
    tone?: 'positive' | 'negative' | 'warn';
  }[] = [
    {
      id: 'sales',
      label: 'Revenue',
      value: formatMoney(metrics.totalRevenue, currency),
      sub: `Collected ${formatCompactMoney(metrics.collectedRevenue, currency)}`,
    },
    {
      id: 'analytics',
      label: 'Gross Profit',
      value: formatMoney(metrics.grossProfit, currency),
      sub: `${metrics.grossMargin.toFixed(1)}% · COGS ${formatCompactMoney(metrics.totalCOGS, currency)}`,
      tone: metrics.grossProfit >= 0 ? 'positive' : 'negative',
    },
    {
      id: 'expenses',
      label: 'Expenses',
      value: formatMoney(metrics.totalExpenses, currency),
      sub: `Purchases ${formatCompactMoney(metrics.receivedPurchases, currency)}`,
    },
    {
      id: 'analytics',
      label: 'Net Profit',
      value: formatMoney(metrics.netProfit, currency),
      sub: `Net margin ${metrics.profitMargin.toFixed(1)}%`,
      tone: metrics.netProfit >= 0 ? 'positive' : 'negative',
    },
    {
      id: 'inventory',
      label: 'Cost Left in Store',
      value: formatMoney(metrics.costOfGoodsLeft, currency),
      sub:
        metrics.lowOrOutCount > 0
          ? `${metrics.unitsLeft.toLocaleString()} left · ${metrics.lowOrOutCount} low/out`
          : `${metrics.unitsLeft.toLocaleString()} left · Stocked ${formatCompactMoney(metrics.stockValue, currency)}`,
      tone: metrics.lowOrOutCount > 0 ? 'warn' : 'positive',
    },
    {
      id: 'customers',
      label: 'Active Clients',
      value: String(metrics.activeCustomers),
      sub: `${metrics.activeStaffCount} staff · ${formatCompactMoney(metrics.monthlyPayroll, currency)}/mo`,
    },
  ];

  // Genuine live connection telemetry indicator (no decorative dots)
  const syncDotClass = syncMeta.hasPendingWrites
    ? 'bg-amber-300 animate-pulse'
    : syncMeta.connected && !syncMeta.fromCache
      ? 'bg-orange-300 animate-live-dot'
      : 'bg-stone-400';

  const syncLabel = syncMeta.hasPendingWrites
    ? 'Syncing...'
    : syncMeta.connected && !syncMeta.fromCache
      ? `Live · ${formatSyncTime(syncMeta.lastSyncedAt)}`
      : syncMeta.fromCache
        ? 'Cached'
        : 'Connecting';

  return (
    <section
      aria-label="Live floating dashboard summary"
      className="v22-glass-bar sticky top-[62px] z-20 mb-6 rounded-2xl overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
    >
      <div className="bg-gradient-to-r from-[#2B1206] via-[#7C2D12] to-[#C2410C] px-4 py-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="inline-flex items-center gap-2 text-xs font-semibold text-white hover:text-amber-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LayoutDashboard className="w-3.5 h-3.5 text-orange-200" />
            <span>Live Dashboard</span>
          </button>
          <span className="hidden sm:inline text-white/60" aria-hidden="true">|</span>
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-orange-100 whitespace-nowrap">
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${syncDotClass}`} aria-hidden="true" />
            {syncLabel}
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenAutomation}
            disabled={automationRunning}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              pendingAutomationCount > 0
                ? 'bg-orange-500 hover:bg-orange-400 text-white shadow-[0_0_16px_-2px_rgba(251,146,60,0.65)]'
                : 'bg-white/14 hover:bg-white/24 text-orange-100'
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
            aria-label={collapsed ? 'Expand dashboard strip' : 'Collapse dashboard strip'}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-50 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="hidden md:inline">{collapsed ? 'Show' : 'Float Out'}</span>
            {collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      <div
        className={`grid transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          collapsed ? 'grid-rows-[0fr] opacity-0 pointer-events-none' : 'grid-rows-[1fr] opacity-100'
        }`}
      >
        <div className="overflow-hidden">
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-orange-100/90">
            {kpis.map((kpi) => {
              const isCurrent = activeSheet === kpi.id;
              const valueColor =
                kpi.tone === 'positive'
                  ? 'text-emerald-700'
                  : kpi.tone === 'negative'
                    ? 'text-rose-700'
                    : 'text-[#7C2D12]';
              const subColor = kpi.tone === 'warn' ? 'text-amber-700 font-medium' : 'text-[#4E2B16]';
              return (
                <button
                  key={kpi.label}
                  type="button"
                  onClick={() => onNavigate(kpi.id)}
                  className={`px-4 py-3 text-left transition-all duration-200 cursor-pointer ${
                    isCurrent
                      ? 'bg-orange-50/90 shadow-[inset_0_-2px_0_0_#ea580c]'
                      : 'hover:bg-orange-50/55'
                  }`}
                >
                  <div className="text-[11px] font-medium text-[#4E2B16]">
                    {kpi.label}
                  </div>
                  <div className={`font-mono tabular-nums text-sm sm:text-[15px] font-bold mt-0.5 truncate ${valueColor}`}>
                    {kpi.value}
                  </div>
                  <div className={`text-[11px] mt-0.5 truncate ${subColor}`}>{kpi.sub}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
