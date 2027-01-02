import React, { useState } from 'react';
import {
  ClipboardList,
  LayoutDashboard,
  PanelLeft,
  Play,
  Receipt,
  RefreshCw,
  ShoppingCart,
  SlidersHorizontal,
  TrendingUp,
  Truck,
  X,
} from 'lucide-react';
import type { SheetId } from '../types/workbook';

interface FloatingQuickDockProps {
  activeSheet: SheetId;
  pendingAutomationCount: number;
  automationRunning?: boolean;
  onNavigate: (sheet: SheetId) => void;
  onOpenAutomation: () => void;
  onOpenKpiSummary: () => void;
  onToggleSidebar: () => void;
}

export const FloatingQuickDock: React.FC<FloatingQuickDockProps> = ({
  activeSheet,
  pendingAutomationCount,
  automationRunning = false,
  onNavigate,
  onOpenAutomation,
  onOpenKpiSummary,
  onToggleSidebar,
}) => {
  const [expanded, setExpanded] = useState(false);

  const actions: { id: SheetId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: 'Live Home', icon: LayoutDashboard },
    { id: 'pos', label: 'POS', icon: ShoppingCart },
    { id: 'sales', label: 'Sales', icon: TrendingUp },
    { id: 'purchases', label: 'Purchases', icon: Truck },
    { id: 'expenses', label: 'Expenses', icon: Receipt },
  ];

  return (
    <div
      className="fixed bottom-4 right-4 z-40 flex items-center gap-1.5"
      aria-label="Floating quick actions"
    >
      <div
        className={`v22-glass-dark flex items-center gap-1 px-2 py-1.5 rounded-2xl border border-orange-100/28 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] origin-right ${
          expanded
            ? 'opacity-100 translate-x-0 scale-100 pointer-events-auto'
            : 'opacity-0 translate-x-4 scale-95 pointer-events-none'
        }`}
        aria-hidden={!expanded}
      >
        <button
          type="button"
          onClick={onToggleSidebar}
          title="Toggle floating tabs list"
          className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium text-orange-100 hover:bg-white/15 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <PanelLeft className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Tabs</span>
        </button>
        <div className="w-px h-5 bg-orange-300/20 mx-0.5" aria-hidden="true" />
        {actions.map((act) => {
          const Icon = act.icon;
          const isActive = activeSheet === act.id;
          return (
            <button
              key={act.id}
              type="button"
              onClick={() => onNavigate(act.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-gradient-to-r from-orange-600 to-amber-500 text-white shadow-[0_6px_16px_-6px_rgba(251,146,60,0.8)]'
                  : 'text-orange-50 hover:bg-white/15 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{act.label}</span>
            </button>
          );
        })}
        <div className="w-px h-5 bg-orange-300/20 mx-0.5" aria-hidden="true" />
        <button
          type="button"
          onClick={onOpenKpiSummary}
          title="Open workbook KPI summary report"
          className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-white bg-orange-600/90 hover:bg-orange-500 shadow-[0_6px_16px_-6px_rgba(234,88,12,0.75)] transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ClipboardList className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">KPIs</span>
        </button>
        <button
          type="button"
          onClick={onOpenAutomation}
          disabled={automationRunning}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            pendingAutomationCount > 0
              ? 'bg-amber-400 hover:bg-amber-300 text-stone-950'
              : 'bg-white/10 hover:bg-white/20 text-white'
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
      </div>

      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-label={expanded ? 'Collapse quick dock' : 'Open floating quick dock'}
        className="relative h-11 w-11 rounded-full bg-gradient-to-br from-orange-500 to-orange-700 hover:from-orange-400 hover:to-orange-600 text-white shadow-[0_12px_30px_-6px_rgba(194,65,12,0.68)] border border-orange-200/35 flex items-center justify-center transition-all duration-200 hover:scale-105 cursor-pointer"
      >
        {expanded ? <X className="w-4 h-4" /> : <SlidersHorizontal className="w-4 h-4" />}
        {!expanded && pendingAutomationCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-stone-950 font-mono text-[10px] font-bold flex items-center justify-center">
            {pendingAutomationCount > 99 ? '99+' : pendingAutomationCount}
          </span>
        )}
      </button>
    </div>
  );
};
