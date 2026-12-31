import React, { useEffect, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Play, RefreshCw, X } from 'lucide-react';
import type { AutomationPlan, AutomationTaskKind } from '../lib/ledgerAutomation';
import type { SheetId } from '../types/workbook';

interface AutomationModalProps {
  open: boolean;
  onClose: () => void;
  plan: AutomationPlan;
  running: boolean;
  lastResult: string[] | null;
  onRun: (selectedKinds: Set<AutomationTaskKind>) => Promise<void>;
  onNavigate: (sheet: SheetId) => void;
}

export const AutomationModal: React.FC<AutomationModalProps> = ({
  open,
  onClose,
  plan,
  running,
  lastResult,
  onRun,
  onNavigate,
}) => {
  const [selected, setSelected] = useState<Set<AutomationTaskKind>>(new Set());

  useEffect(() => {
    if (open) {
      setSelected(new Set(plan.tasks.map((t) => t.kind)));
    }
  }, [open, plan.tasks]);

  if (!open) return null;

  const toggleKind = (kind: AutomationTaskKind) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  };

  const selectedCount = plan.tasks
    .filter((t) => selected.has(t.kind))
    .reduce((sum, t) => sum + t.count, 0);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 bg-[#0F172A] text-white flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold">Automate Ledger</h2>
            <p className="text-xs text-slate-200 mt-0.5">
              One-click atomic sync across sheets, master directories, stock valuation, and overdue flags
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close automation panel"
            className="p-1.5 rounded-lg text-slate-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 max-h-[65vh] overflow-y-auto space-y-4">
          {lastResult && lastResult.length > 0 && (
            <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Automation complete</div>
                <div className="mt-0.5 text-emerald-800">{lastResult.join(' · ')}</div>
              </div>
            </div>
          )}

          {plan.tasks.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
              <div className="font-display text-sm font-bold text-[#1C0E05]">
                Your ledger is fully synced
              </div>
              <p className="text-xs text-[#4E2B16] max-w-sm mx-auto leading-relaxed">
                All suppliers, customers, inventory valuations, SKU codes, invoice totals, and overdue flags are up to date. Live Firestore sync keeps every edit reflected immediately.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {plan.tasks.map((task) => {
                const isChecked = selected.has(task.kind);
                return (
                  <label
                    key={task.kind}
                    className={`flex items-start gap-3 p-4 transition-colors cursor-pointer ${
                      isChecked ? 'bg-teal-50/35' : 'bg-white hover:bg-slate-50/70'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleKind(task.kind)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#1C0E05]">{task.label}</span>
                        <span className="font-mono tabular-nums text-xs font-semibold text-teal-700 shrink-0">
                          {task.count} {task.count === 1 ? 'item' : 'items'}
                        </span>
                      </div>
                      <p className="text-xs text-[#3E200F] mt-0.5 leading-relaxed">
                        {task.description}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4E2B16]">
                        <span className="font-mono truncate max-w-[340px]">
                          {task.samples.join(', ')}
                          {task.count > task.samples.length ? ` +${task.count - task.samples.length} more` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            onClose();
                            onNavigate(task.sheet);
                          }}
                          className="inline-flex items-center gap-0.5 font-sans font-semibold text-teal-700 hover:underline shrink-0 cursor-pointer"
                        >
                          View
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <div className="text-xs text-[#4E2B16] font-mono tabular-nums">
            {plan.tasks.length > 0 ? `${selectedCount} update${selectedCount === 1 ? '' : 's'} queued` : '0 pending updates'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-[#2E170A] cursor-pointer"
            >
              Close
            </button>
            {plan.tasks.length > 0 && (
              <button
                type="button"
                disabled={running || selectedCount === 0}
                onClick={() => void onRun(selected)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                {running ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                {running ? 'Running...' : `Run ${selectedCount} Automation${selectedCount === 1 ? '' : 's'}`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
