import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Info,
  Megaphone,
  Receipt,
  Settings2,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { auth } from '../firebase';
import { resolveAiApiUrl } from '../lib/aiApiClient';
import {
  DEFAULT_AI_TEAM_CONFIG,
  runAiTeamAnalysis,
  type AiTeamAssistantId,
  type AiTeamConfig,
  type AiTeamSeverity,
} from '../lib/aiTeamEngine';
import { formatMoney } from '../lib/formatters';
import type { CustomerRecord, SheetId, WorkbookData } from '../types/workbook';
import { MarketingAgentPanel } from './MarketingAgentPanel';

interface AiTeamSheetProps {
  data: WorkbookData;
  isOwner: boolean;
  onNavigate: (sheet: SheetId) => void;
  onSaveCustomer?: (customer: CustomerRecord, patch: Partial<CustomerRecord>) => Promise<void>;
  readOnly?: boolean;
}

const CONFIG_STORAGE_PREFIX = 'ledgersheet_ai_team_config_v1_';

function loadConfig(ownerId: string): AiTeamConfig {
  try {
    const raw = window.localStorage.getItem(`${CONFIG_STORAGE_PREFIX}${ownerId || 'default'}`);
    if (!raw) return DEFAULT_AI_TEAM_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AiTeamConfig>;
    return {
      ...DEFAULT_AI_TEAM_CONFIG,
      ...parsed,
      itemExtraCosts: parsed.itemExtraCosts && typeof parsed.itemExtraCosts === 'object' ? parsed.itemExtraCosts : {},
      physicalCounts: parsed.physicalCounts && typeof parsed.physicalCounts === 'object' ? parsed.physicalCounts : {},
    };
  } catch {
    return DEFAULT_AI_TEAM_CONFIG;
  }
}

function saveConfig(ownerId: string, config: AiTeamConfig): void {
  try {
    window.localStorage.setItem(`${CONFIG_STORAGE_PREFIX}${ownerId || 'default'}`, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

const SEVERITY_LABEL: Record<AiTeamSeverity, string> = {
  critical: 'Urgent',
  warning: 'Attention',
  info: 'Missing data',
  ok: 'On track',
};

const SEVERITY_TEXT_CLASS: Record<AiTeamSeverity, string> = {
  critical: 'text-red-700',
  warning: 'text-amber-700',
  info: 'text-slate-600',
  ok: 'text-emerald-700',
};

export const AiTeamSheet: React.FC<AiTeamSheetProps> = ({
  data,
  isOwner,
  onNavigate,
  onSaveCustomer,
  readOnly = false,
}) => {
  const ownerKey = data.profile?.ownerId || 'default';
  const [config, setConfig] = useState<AiTeamConfig>(() => loadConfig(ownerKey));
  const [activeAssistant, setActiveAssistant] = useState<AiTeamAssistantId>('profit');
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : false));

  // Gemini runs online across web, desktop, and Android via the server-side proxy (never offline)
  const canUseGeminiOnline = isOnline && !readOnly;

  const [aiExplanations, setAiExplanations] = useState<Partial<Record<AiTeamAssistantId | 'summary', string>>>({});
  const [aiLoadingKey, setAiLoadingKey] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiDrafts, setAiDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    setConfig(loadConfig(ownerKey));
  }, [ownerKey]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const updateConfig = (patch: Partial<AiTeamConfig>) => {
    setConfig((prev) => {
      const next: AiTeamConfig = { ...prev, ...patch };
      saveConfig(ownerKey, next);
      return next;
    });
  };

  const updateItemExtra = (key: string, field: 'transport' | 'loading' | 'packaging', raw: string) => {
    const cleanKey = key.trim().toLowerCase();
    const num = raw.trim() === '' ? undefined : Math.max(0, Number(raw) || 0);
    setConfig((prev) => {
      const current = { ...(prev.itemExtraCosts[cleanKey] || {}) };
      if (num === undefined) {
        delete current[field];
      } else {
        current[field] = num;
      }
      const nextExtras = { ...prev.itemExtraCosts };
      if (Object.keys(current).length === 0) {
        delete nextExtras[cleanKey];
      } else {
        nextExtras[cleanKey] = current;
      }
      const next = { ...prev, itemExtraCosts: nextExtras };
      saveConfig(ownerKey, next);
      return next;
    });
  };

  const updatePhysicalCount = (itemId: string, raw: string) => {
    const parsed = raw.trim() === '' ? undefined : Math.max(0, Number(raw));
    setConfig((prev) => {
      const nextCounts = { ...prev.physicalCounts };
      if (parsed === undefined || !Number.isFinite(parsed)) {
        delete nextCounts[itemId];
      } else {
        nextCounts[itemId] = parsed;
      }
      const next = { ...prev, physicalCounts: nextCounts };
      saveConfig(ownerKey, next);
      return next;
    });
  };

  const report = useMemo(() => runAiTeamAnalysis(data, config), [data, config]);
  const currency = report.currency;

  if (!isOwner) {
    return (
      <div className="max-w-xl mx-auto my-12 bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
        <ShieldAlert className="w-8 h-8 text-amber-700 mx-auto" />
        <h2 className="font-display text-lg font-bold text-[#1C0E05]">Owner access only</h2>
        <p className="text-sm text-[#4E2B16]">
          The AI Team tab contains store margins, debts, and expenses and can only be opened by the primary store owner.
        </p>
      </div>
    );
  }

  const assistantTabs: Array<{
    id: AiTeamAssistantId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    severity: AiTeamSeverity;
    risk: number;
  }> = [
    { id: 'profit', label: 'Profit Analyst', icon: TrendingUp, severity: report.assistants.profit.severity, risk: report.assistants.profit.moneyAtRiskUgx },
    { id: 'stock', label: 'Stock Keeper', icon: Boxes, severity: report.assistants.stock.severity, risk: report.assistants.stock.moneyAtRiskUgx },
    { id: 'debt', label: 'Debt Collector', icon: Wallet, severity: report.assistants.debt.severity, risk: report.assistants.debt.moneyAtRiskUgx },
    { id: 'expenses', label: 'Expense Controller', icon: Receipt, severity: report.assistants.expenses.severity, risk: report.assistants.expenses.moneyAtRiskUgx },
    { id: 'sales', label: 'Sales Manager', icon: Users, severity: report.assistants.sales.severity, risk: report.assistants.sales.moneyAtRiskUgx },
    { id: 'marketing', label: 'Marketing Agent', icon: Megaphone, severity: 'ok', risk: 0 },
  ];

  const current = activeAssistant === 'marketing' ? null : report.assistants[activeAssistant];

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 2000);
    } catch {
      setCopiedKey(null);
    }
  };

  const callGeminiExplain = async (target: AiTeamAssistantId | 'summary') => {
    if (!canUseGeminiOnline || target === 'marketing') return;
    setAiError(null);
    setAiLoadingKey(target);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        throw new Error('Sign in with your verified owner account to use Gemini explanations.');
      }
      const payload =
        target === 'summary'
          ? {
              assistantId: 'summary',
              assistantName: 'Daily Top 3 Summary',
              mode: 'explain',
              businessName: data.profile?.businessName || 'Grain & Produce Store',
              currency,
              moneyAtRiskUgx: report.totalEstimatedRiskUgx,
              moneyAtRiskLabel: 'Combined estimated exposure across all assistants',
              findings: report.dailySummary.map(
                (item, idx) =>
                  `${idx + 1}. ${item.assistantName}: ${item.finding} (${formatMoney(item.moneyAtRiskUgx, currency)} at risk)`
              ),
              dataGaps: Array.from(
                new Set([
                  ...report.assistants.profit.dataGaps,
                  ...report.assistants.stock.dataGaps,
                  ...report.assistants.debt.dataGaps,
                ])
              ).slice(0, 6),
              recommendedAction: report.dailySummary.map((d) => d.title).join('; '),
            }
          : {
              assistantId: target,
              assistantName: report.assistants[target].name,
              mode: 'explain',
              businessName: data.profile?.businessName || 'Grain & Produce Store',
              currency,
              moneyAtRiskUgx: report.assistants[target].moneyAtRiskUgx,
              moneyAtRiskLabel: report.assistants[target].moneyAtRiskLabel,
              findings: report.assistants[target].findings,
              dataGaps: report.assistants[target].dataGaps,
              recommendedAction: `${report.assistants[target].recommendedAction.title}: ${report.assistants[target].recommendedAction.detail}`,
            };

      const res = await fetch(resolveAiApiUrl('/api/ai-team-explain'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!res.ok || !json.text) {
        throw new Error(json.error || `Request failed (${res.status})`);
      }
      setAiExplanations((prev) => ({ ...prev, [target]: json.text }));
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate explanation right now.');
    } finally {
      setAiLoadingKey(null);
    }
  };

  const callGeminiDraft = async (
    draftKey: string,
    assistantId: 'debt' | 'sales',
    draftContext: Record<string, unknown>
  ) => {
    if (!canUseGeminiOnline) return;
    setAiError(null);
    setAiLoadingKey(draftKey);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        throw new Error('Sign in with your verified owner account to draft messages with Gemini.');
      }
      const res = await fetch(resolveAiApiUrl('/api/ai-team-explain'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          assistantId,
          assistantName: assistantId === 'debt' ? 'Debt Collector' : 'Sales Manager',
          mode: 'draft-message',
          businessName: data.profile?.businessName || 'Grain & Produce Store',
          currency,
          paymentInfo: data.profile?.bankInfo || '',
          draftContext,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!res.ok || !json.text) {
        throw new Error(json.error || `Request failed (${res.status})`);
      }
      setAiDrafts((prev) => ({ ...prev, [draftKey]: json.text! }));
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to draft message right now.');
    } finally {
      setAiLoadingKey(null);
    }
  };

  const flagLabel = (flag: string): string => {
    switch (flag) {
      case 'oversold':
        return 'Oversold';
      case 'out':
        return 'Out of stock';
      case 'low':
        return 'Low stock';
      case 'slow-moving':
        return 'Slow-moving';
      case 'ageing':
        return 'Ageing';
      case 'count-short':
        return 'Shortage';
      case 'count-over':
        return 'Surplus';
      default:
        return flag;
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto space-y-6 pb-8">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold text-[#1C0E05] tracking-tight">
            AI Team
          </h2>
          <p className="text-xs text-[#4E2B16] flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>Owner only</span>
            <span aria-hidden="true">·</span>
            <span>Read-only (no automatic changes or messages)</span>
            <span aria-hidden="true">·</span>
            <span>Figures calculated locally as of {report.referenceDate}</span>
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {!canUseGeminiOnline && (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 pr-1">
              <WifiOff className="w-3.5 h-3.5" />
              <span>Offline</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#1C0E05] whitespace-nowrap cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>{settingsOpen ? 'Hide settings' : 'Margins & costs'}</span>
          </button>
        </div>
      </div>

      {/* Local Settings Panel (saved locally, never edits store records) */}
      {settingsOpen && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#1C0E05]">
              Pricing &amp; alert settings (stored on this device only)
            </h3>
            <span className="text-xs text-slate-500">
              Never modifies your Inventory, Sales, or Expense records.
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <label className="space-y-1 block">
              <span className="text-[#4E2B16] font-medium">Target margin (%)</span>
              <input
                type="number"
                min={0}
                max={90}
                step={1}
                value={config.targetMarginPct}
                onChange={(e) => updateConfig({ targetMarginPct: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono tabular-nums text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[#4E2B16] font-medium">Default transport / unit ({currency})</span>
              <input
                type="number"
                min={0}
                step={100}
                value={config.transportCostPerUnit}
                onChange={(e) => updateConfig({ transportCostPerUnit: Math.max(0, Number(e.target.value) || 0) })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono tabular-nums text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[#4E2B16] font-medium">Default loading / unit ({currency})</span>
              <input
                type="number"
                min={0}
                step={100}
                value={config.loadingCostPerUnit}
                onChange={(e) => updateConfig({ loadingCostPerUnit: Math.max(0, Number(e.target.value) || 0) })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono tabular-nums text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[#4E2B16] font-medium">Default packaging / unit ({currency})</span>
              <input
                type="number"
                min={0}
                step={100}
                value={config.packagingCostPerUnit}
                onChange={(e) => updateConfig({ packagingCostPerUnit: Math.max(0, Number(e.target.value) || 0) })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono tabular-nums text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[#4E2B16] font-medium">Slow-moving stock (days)</span>
              <input
                type="number"
                min={1}
                value={config.slowMovingDays}
                onChange={(e) => updateConfig({ slowMovingDays: Math.max(1, Number(e.target.value) || 30) })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono tabular-nums text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[#4E2B16] font-medium">Ageing stock (days)</span>
              <input
                type="number"
                min={1}
                value={config.ageingDays}
                onChange={(e) => updateConfig({ ageingDays: Math.max(1, Number(e.target.value) || 60) })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono tabular-nums text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[#4E2B16] font-medium">Inactive customer (days)</span>
              <input
                type="number"
                min={1}
                value={config.inactiveCustomerDays}
                onChange={(e) => updateConfig({ inactiveCustomerDays: Math.max(1, Number(e.target.value) || 30) })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono tabular-nums text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[#4E2B16] font-medium">Default credit term (days)</span>
              <input
                type="number"
                min={0}
                value={config.overdueDefaultDays}
                onChange={(e) => updateConfig({ overdueDefaultDays: Math.max(0, Number(e.target.value) || 7) })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono tabular-nums text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </label>
          </div>
          <p className="text-[11px] text-slate-600">
            Tip: If you sell both 100kg bags and 1kg items, leave defaults at 0 and enter exact transport, loading, and packaging costs per item in the Profit Analyst table below.
          </p>
        </div>
      )}

      {/* Daily Summary: 3 Most Urgent Actions */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-[#1C0E05]">
              Daily summary — 3 most urgent actions
            </h3>
            <p className="text-xs text-[#4E2B16]">
              Total estimated exposure across all five assistants:{' '}
              <span className="font-mono tabular-nums font-semibold text-[#1C0E05]">
                {formatMoney(report.totalEstimatedRiskUgx, currency)}
              </span>
            </p>
          </div>
          {canUseGeminiOnline && (
            <button
              type="button"
              disabled={aiLoadingKey === 'summary'}
              onClick={() => void callGeminiExplain('summary')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{aiLoadingKey === 'summary' ? 'Explaining...' : 'Explain summary with Gemini'}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 border-t border-slate-200 pt-4">
          {report.dailySummary.map((item, idx) => (
            <div
              key={item.id}
              className={`flex flex-col justify-between gap-3 py-3 md:py-0 ${idx === 0 ? 'md:pr-5' : idx === 1 ? 'md:px-5' : 'md:pl-5'}`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#4E2B16]">
                    0{idx + 1}. {item.assistantName}
                  </span>
                  <span className={`font-semibold ${SEVERITY_TEXT_CLASS[item.severity]}`}>
                    {SEVERITY_LABEL[item.severity]}
                  </span>
                </div>
                <div className="font-display text-sm font-bold text-[#1C0E05] leading-snug">
                  {item.title}
                </div>
                <p className="text-xs text-[#3E200F] leading-relaxed">{item.finding}</p>
              </div>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="font-mono tabular-nums text-xs font-bold text-[#1C0E05]">
                  {formatMoney(item.moneyAtRiskUgx, currency)}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveAssistant(item.assistantId)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline whitespace-nowrap cursor-pointer"
                >
                  <span>Inspect</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {aiExplanations.summary && (
          <div className="border-t border-slate-200 pt-3 text-xs text-[#1C0E05] leading-relaxed whitespace-pre-line">
            <span className="font-semibold text-[#0F766E]">Gemini explanation: </span>
            {aiExplanations.summary}
          </div>
        )}
      </section>

      {/* Assistant Selector Tabs */}
      <div
        role="tablist"
        aria-label="AI Team assistants"
        className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200"
      >
        {assistantTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeAssistant === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveAssistant(tab.id);
                setAiError(null);
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? 'bg-white text-[#1C0E05] shadow-xs border border-slate-200'
                  : 'text-[#4E2B16] hover:text-[#1C0E05] hover:bg-white/60 border border-transparent'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#0F766E]' : ''}`} />
              <span>{tab.label}</span>
              {tab.severity === 'critical' && (
                <span className="text-[11px] font-normal text-red-700">Urgent</span>
              )}
            </button>
          );
        })}
      </div>

      {aiError && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs text-red-800 flex items-center justify-between gap-3">
          <span>{aiError}</span>
          <button
            type="button"
            onClick={() => setAiError(null)}
            className="font-semibold hover:underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Active Assistant Detail Panel */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {activeAssistant === 'marketing' || !current ? (
          <div className="p-5">
            <MarketingAgentPanel
              data={data}
              config={config}
              currency={currency}
              isOnline={isOnline}
              readOnly={readOnly}
              onNavigate={onNavigate}
              onSaveCustomer={onSaveCustomer}
            />
          </div>
        ) : (
        <>
        {/* Top Assistant Bar */}
        <div className="p-5 border-b border-slate-200 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-lg font-bold text-[#1C0E05]">{current.name}</h3>
              <span className={`text-xs font-semibold ${SEVERITY_TEXT_CLASS[current.severity]}`}>
                · {SEVERITY_LABEL[current.severity]}
              </span>
            </div>
            <p className="text-xs text-[#4E2B16]">{current.role}</p>
          </div>
          {canUseGeminiOnline ? (
            <button
              type="button"
              disabled={aiLoadingKey === current.id}
              onClick={() => void callGeminiExplain(current.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-xs font-semibold text-[#1C0E05] whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#0F766E]" />
              <span>{aiLoadingKey === current.id ? 'Explaining...' : 'Explain findings with Gemini'}</span>
            </button>
          ) : (
            <span className="text-xs text-slate-500">
              Gemini explanations run in the online app only.
            </span>
          )}
        </div>

        {/* 4 Summary Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 border-b border-slate-200">
          <div className="p-4 space-y-1">
            <div className="text-xs text-[#4E2B16]">Estimated money at risk</div>
            <div className="font-mono tabular-nums text-lg font-bold text-[#1C0E05]">
              {formatMoney(current.moneyAtRiskUgx, currency)}
            </div>
            <div className="text-[11px] text-slate-500">{current.moneyAtRiskLabel}</div>
          </div>
          <div className="p-4 space-y-1">
            <div className="text-xs text-[#4E2B16]">Key findings</div>
            <div className="font-mono tabular-nums text-lg font-bold text-[#1C0E05]">
              {current.findings.length}
            </div>
            <div className="text-[11px] text-slate-500">From your current records</div>
          </div>
          <div className="p-4 space-y-1">
            <div className="text-xs text-[#4E2B16]">Records used</div>
            <div className="font-mono tabular-nums text-lg font-bold text-[#1C0E05]">
              {current.recordsUsed.reduce((s, r) => s + r.count, 0)}
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              {current.recordsUsed.map((r) => `${r.label}: ${r.count}`).join(' · ')}
            </div>
          </div>
          <div className="p-4 space-y-1">
            <div className="text-xs text-[#4E2B16]">Missing data notes</div>
            <div className="font-mono tabular-nums text-lg font-bold text-[#1C0E05]">
              {current.dataGaps.length}
            </div>
            <div className="text-[11px] text-slate-500">
              {current.dataGaps.length === 0 ? 'All required fields present' : 'Not guessed'}
            </div>
          </div>
        </div>

        {/* Findings + Recommended Action + Gemini Explanation + Data Gaps */}
        <div className="p-5 grid grid-cols-1 lg:grid-cols-3 gap-6 border-b border-slate-200">
          <div className="lg:col-span-2 space-y-3">
            <h4 className="text-xs font-bold text-[#1C0E05]">What it found</h4>
            <ul className="space-y-2 text-xs text-[#3E200F] leading-relaxed">
              {current.findings.map((line, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" aria-hidden="true" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            {aiExplanations[current.id] && (
              <div className="pt-3 mt-3 border-t border-slate-200 text-xs text-[#1C0E05] leading-relaxed whitespace-pre-line">
                <span className="font-semibold text-[#0F766E]">Gemini explanation: </span>
                {aiExplanations[current.id]}
              </div>
            )}
            <p className="text-[11px] text-slate-500 pt-1">
              How risk is calculated: {current.moneyAtRiskExplanation}
            </p>
          </div>

          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
              <div className="text-xs font-bold text-[#1C0E05]">Recommended action</div>
              <div className="text-sm font-semibold text-[#1C0E05]">
                {current.recommendedAction.title}
              </div>
              <p className="text-xs text-[#3E200F] leading-relaxed">
                {current.recommendedAction.detail}
              </p>
              <button
                type="button"
                onClick={() => onNavigate(current.recommendedAction.targetSheet)}
                className="inline-flex items-center gap-1.5 mt-1 px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold cursor-pointer"
              >
                <span>{current.recommendedAction.targetLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="text-xs space-y-1.5">
              <div className="font-bold text-[#1C0E05]">Records used</div>
              {current.recordsUsed.map((rec) => (
                <div key={rec.label} className="flex items-baseline justify-between gap-2 text-[#3E200F]">
                  <span>{rec.label}</span>
                  <span className="font-mono tabular-nums text-slate-600">{rec.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Missing Data Notes */}
        {current.dataGaps.length > 0 && (
          <div className="px-5 py-3.5 bg-amber-50/70 border-b border-slate-200 space-y-1.5">
            <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span>Missing data (not guessed)</span>
            </div>
            <ul className="space-y-1 text-xs text-amber-950">
              {current.dataGaps.map((gap, i) => (
                <li key={i}>• {gap}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Assistant-Specific Detailed Table */}
        <div className="p-5 overflow-x-auto">
          {activeAssistant === 'profit' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="text-xs font-bold text-[#1C0E05]">
                  Product margin &amp; suggested selling price (target margin: {config.targetMarginPct}%)
                </h4>
                <span className="text-[11px] text-slate-500">
                  Formula: (unit cost + transport + loading + packaging) ÷ (1 − target margin), rounded up to 100 {currency}.
                </span>
              </div>
              {report.assistants.profit.products.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No products or sales recorded yet.</p>
              ) : (
                <table className="w-full text-xs border-collapse min-w-[820px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-[#4E2B16] text-left">
                      <th className="py-2 pr-3 font-semibold">Product</th>
                      <th className="py-2 px-2 font-semibold text-right">Qty sold</th>
                      <th className="py-2 px-2 font-semibold text-right">Avg price</th>
                      <th className="py-2 px-2 font-semibold text-right">Unit cost</th>
                      <th className="py-2 px-2 font-semibold text-right">Transp.</th>
                      <th className="py-2 px-2 font-semibold text-right">Loading</th>
                      <th className="py-2 px-2 font-semibold text-right">Pack.</th>
                      <th className="py-2 px-2 font-semibold text-right">Margin</th>
                      <th className="py-2 px-2 font-semibold text-right">Profit</th>
                      <th className="py-2 px-2 font-semibold text-right">Suggested</th>
                      <th className="py-2 pl-2 font-semibold text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.assistants.profit.products.map((row) => {
                      const ov = config.itemExtraCosts[row.key] || {};
                      return (
                        <tr key={row.key} className="hover:bg-slate-50/70">
                          <td className="py-2.5 pr-3 text-[#1C0E05] font-medium">
                            {row.itemName}
                            <span className="text-[11px] text-slate-500 ml-1">({row.unit})</span>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums">{row.qtySold}</td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums">{formatMoney(row.avgSellingPrice, currency)}</td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                            {row.unitCost !== null ? formatMoney(row.unitCost, currency) : 'Missing'}
                          </td>
                          <td className="py-1.5 px-1 text-right">
                            <input
                              type="number"
                              min={0}
                              placeholder={String(config.transportCostPerUnit)}
                              value={ov.transport ?? ''}
                              onChange={(e) => updateItemExtra(row.key, 'transport', e.target.value)}
                              aria-label={`Transport cost per unit for ${row.itemName}`}
                              className="w-20 px-1.5 py-1 text-right rounded border border-slate-200 font-mono tabular-nums text-[11px]"
                            />
                          </td>
                          <td className="py-1.5 px-1 text-right">
                            <input
                              type="number"
                              min={0}
                              placeholder={String(config.loadingCostPerUnit)}
                              value={ov.loading ?? ''}
                              onChange={(e) => updateItemExtra(row.key, 'loading', e.target.value)}
                              aria-label={`Loading cost per unit for ${row.itemName}`}
                              className="w-20 px-1.5 py-1 text-right rounded border border-slate-200 font-mono tabular-nums text-[11px]"
                            />
                          </td>
                          <td className="py-1.5 px-1 text-right">
                            <input
                              type="number"
                              min={0}
                              placeholder={String(config.packagingCostPerUnit)}
                              value={ov.packaging ?? ''}
                              onChange={(e) => updateItemExtra(row.key, 'packaging', e.target.value)}
                              aria-label={`Packaging cost per unit for ${row.itemName}`}
                              className="w-20 px-1.5 py-1 text-right rounded border border-slate-200 font-mono tabular-nums text-[11px]"
                            />
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                            {row.marginPct !== null ? `${row.marginPct}%` : '—'}
                          </td>
                          <td className={`py-2.5 px-2 text-right font-mono tabular-nums ${row.grossProfit !== null && row.grossProfit < 0 ? 'text-red-700 font-semibold' : ''}`}>
                            {row.grossProfit !== null ? formatMoney(row.grossProfit, currency) : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-[#0F766E]">
                            {row.suggestedPrice !== null ? formatMoney(row.suggestedPrice, currency) : '—'}
                          </td>
                          <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                            {row.status === 'below-cost' && <span className="text-red-700 font-semibold">Below cost</span>}
                            {row.status === 'below-target' && <span className="text-amber-700 font-semibold">Below target</span>}
                            {row.status === 'missing-cost' && <span className="text-slate-500">Cost missing</span>}
                            {row.status === 'healthy' && <span className="text-emerald-700 font-medium">Healthy</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeAssistant === 'stock' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="text-xs font-bold text-[#1C0E05]">
                  Stock health &amp; physical count check (counts stay on this device only)
                </h4>
                <span className="text-[11px] text-slate-500">
                  Slow-moving: {config.slowMovingDays}+ days no sale · Ageing: {config.ageingDays}+ days stocked
                </span>
              </div>
              {report.assistants.stock.items.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No inventory items recorded yet.</p>
              ) : (
                <table className="w-full text-xs border-collapse min-w-[780px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-[#4E2B16] text-left">
                      <th className="py-2 pr-3 font-semibold">Item</th>
                      <th className="py-2 px-2 font-semibold text-right">Recorded</th>
                      <th className="py-2 px-2 font-semibold text-right">Reorder</th>
                      <th className="py-2 px-2 font-semibold text-right">Physical count</th>
                      <th className="py-2 px-2 font-semibold text-right">Diff.</th>
                      <th className="py-2 px-2 font-semibold text-right">Diff. value</th>
                      <th className="py-2 px-2 font-semibold text-right">Age (days)</th>
                      <th className="py-2 px-2 font-semibold text-right">No sale (days)</th>
                      <th className="py-2 pl-2 font-semibold text-right">Flags</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.assistants.stock.items.map((row) => (
                      <tr key={row.itemId} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pr-3 font-medium text-[#1C0E05]">
                          {row.name}
                          <span className="text-[11px] text-slate-500 ml-1">({row.unit})</span>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">{row.recordedQty}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-500">{row.reorderLevel}</td>
                        <td className="py-1.5 px-1 text-right">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            placeholder="Enter"
                            value={config.physicalCounts[row.itemId] ?? ''}
                            onChange={(e) => updatePhysicalCount(row.itemId, e.target.value)}
                            aria-label={`Physical count for ${row.name}`}
                            className="w-20 px-2 py-1 text-right rounded border border-slate-200 font-mono tabular-nums text-[11px]"
                          />
                        </td>
                        <td className={`py-2.5 px-2 text-right font-mono tabular-nums ${row.varianceQty !== null && row.varianceQty < 0 ? 'text-red-700 font-semibold' : row.varianceQty !== null && row.varianceQty > 0 ? 'text-amber-700 font-semibold' : ''}`}>
                          {row.varianceQty === null ? '—' : row.varianceQty > 0 ? `+${row.varianceQty}` : row.varianceQty}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          {row.varianceValueUgx !== null ? formatMoney(row.varianceValueUgx, currency) : '—'}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          {row.ageDays !== null ? row.ageDays : 'Unknown'}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          {row.daysSinceLastSale !== null ? row.daysSinceLastSale : 'No sales'}
                        </td>
                        <td className="py-2.5 pl-2 text-right text-[11px] whitespace-nowrap">
                          {row.flags.length === 0 ? (
                            <span className="text-emerald-700">OK</span>
                          ) : (
                            <span className={row.flags.includes('count-short') || row.flags.includes('oversold') || row.flags.includes('out') ? 'text-red-700 font-semibold' : 'text-amber-700 font-semibold'}>
                              {row.flags.map(flagLabel).join(' · ')}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeAssistant === 'debt' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="text-xs font-bold text-[#1C0E05]">
                  Debt follow-up priority ({formatMoney(report.assistants.debt.totalOpenDebt, currency)} outstanding debts · {formatMoney(report.assistants.debt.creditGiven, currency)} credit given · {formatMoney(report.assistants.debt.totalOverdueDebt, currency)} overdue{report.assistants.debt.writtenOffDebts > 0 ? ` · ${formatMoney(report.assistants.debt.writtenOffDebts, currency)} written off` : ''})
                </h4>
                <span className="text-[11px] text-slate-500">
                  Draft messages are never sent automatically — review and copy to WhatsApp/SMS yourself.
                </span>
              </div>
              {report.assistants.debt.debtors.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>No open customer debts found.</span>
                </p>
              ) : (
                <div className="divide-y divide-slate-200 border-t border-slate-200">
                  {report.assistants.debt.debtors.map((d) => {
                    const draftKey = `debt-${d.id}`;
                    const message = aiDrafts[draftKey] || d.draftMessage;
                    return (
                      <div key={d.id} className="py-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="font-mono text-slate-500">#{d.priorityRank}</span>
                            <span className="font-bold text-[#1C0E05] text-sm">{d.customerName}</span>
                            <span className="text-slate-500">· {d.ref}</span>
                            <span className="text-slate-500">· {d.customerPhone || 'No phone recorded'}</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className={d.isOverdue ? 'text-red-700 font-semibold' : 'text-amber-700 font-medium'}>
                              {d.isOverdue ? `${d.daysOverdue} days overdue` : `Due ${d.dueDate}`}
                              {d.dueDateSource === 'default-term' ? ' (default term)' : ''}
                            </span>
                            <span className="font-mono tabular-nums text-sm font-bold text-[#1C0E05]">
                              {formatMoney(d.balance, currency)}
                            </span>
                          </div>
                        </div>
                        <div className="text-xs text-[#3E200F] bg-slate-50 border border-slate-200 rounded-lg p-3 leading-relaxed">
                          {message}
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {canUseGeminiOnline && (
                            <button
                              type="button"
                              disabled={aiLoadingKey === draftKey}
                              onClick={() =>
                                void callGeminiDraft(draftKey, 'debt', {
                                  messageType: 'debt-reminder',
                                  customerName: d.customerName,
                                  amountText: formatMoney(d.balance, currency),
                                  ref: d.ref,
                                  dueDate: d.dueDate,
                                  daysOverdue: d.daysOverdue,
                                  itemsSummary: d.itemsSummary,
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#1C0E05] cursor-pointer disabled:opacity-60"
                            >
                              <Sparkles className="w-3.5 h-3.5 text-[#0F766E]" />
                              <span>{aiLoadingKey === draftKey ? 'Drafting...' : 'Polish draft with Gemini'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void copyText(draftKey, message)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold cursor-pointer"
                          >
                            {copiedKey === draftKey ? <Check className="w-3.5 h-3.5" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                            <span>{copiedKey === draftKey ? 'Copied' : 'Copy message'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeAssistant === 'expenses' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="text-xs font-bold text-[#1C0E05]">
                  Expenses by category (total: {formatMoney(report.assistants.expenses.totalExpenses, currency)})
                </h4>
                <span className="text-[11px] text-slate-500">
                  {report.assistants.expenses.monthsAvailable >= 2
                    ? `Comparing ${report.assistants.expenses.latestMonthKey} vs ${report.assistants.expenses.previousMonthKey}`
                    : `${report.assistants.expenses.monthsAvailable} month recorded`}
                </span>
              </div>
              {report.assistants.expenses.categories.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No expenses recorded yet.</p>
              ) : (
                <table className="w-full text-xs border-collapse min-w-[680px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-[#4E2B16] text-left">
                      <th className="py-2 pr-3 font-semibold">Category</th>
                      <th className="py-2 px-2 font-semibold text-right">Entries</th>
                      <th className="py-2 px-2 font-semibold text-right">Total</th>
                      <th className="py-2 px-2 font-semibold text-right">Share</th>
                      <th className="py-2 px-2 font-semibold text-right">Latest month</th>
                      <th className="py-2 px-2 font-semibold text-right">Prev. month</th>
                      <th className="py-2 px-2 font-semibold text-right">Change</th>
                      <th className="py-2 pl-2 font-semibold text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.assistants.expenses.categories.map((cat) => (
                      <tr key={cat.category} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pr-3 font-medium text-[#1C0E05]">{cat.category}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">{cat.count}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold">{formatMoney(cat.totalAmount, currency)}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">{cat.sharePct}%</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">{formatMoney(cat.latestMonthAmount, currency)}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          {cat.previousMonthAmount !== null ? formatMoney(cat.previousMonthAmount, currency) : '—'}
                        </td>
                        <td className={`py-2.5 px-2 text-right font-mono tabular-nums ${cat.isUnusualIncrease ? 'text-red-700 font-semibold' : ''}`}>
                          {cat.changeAmount !== null
                            ? `${cat.changeAmount > 0 ? '+' : ''}${formatMoney(cat.changeAmount, currency)}${cat.changePct !== null ? ` (${cat.changePct > 0 ? '+' : ''}${cat.changePct}%)` : ''}`
                            : '—'}
                        </td>
                        <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                          {cat.isUnusualIncrease ? (
                            <span className="text-red-700 font-semibold">Unusual jump</span>
                          ) : (
                            <span className="text-slate-500">Normal</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {report.assistants.expenses.outliers.length > 0 && (
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <div className="text-xs font-bold text-[#1C0E05] flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                    <span>High single expenses above normal range</span>
                  </div>
                  <div className="space-y-1 text-xs text-[#3E200F]">
                    {report.assistants.expenses.outliers.map((o) => (
                      <div key={o.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>{o.date} · {o.category} · {o.vendor} ({o.refNo})</span>
                        <span className="font-mono tabular-nums font-semibold">
                          {formatMoney(o.amount, currency)} (normal ceiling: {formatMoney(o.fence, currency)})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeAssistant === 'sales' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-[#1C0E05]">Best products by revenue</h4>
                  {report.assistants.sales.bestProducts.length === 0 ? (
                    <p className="text-xs text-slate-500">No sales recorded yet.</p>
                  ) : (
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-[#4E2B16] text-left">
                          <th className="py-1.5 pr-2 font-semibold">Product</th>
                          <th className="py-1.5 px-2 font-semibold text-right">Qty</th>
                          <th className="py-1.5 px-2 font-semibold text-right">Revenue</th>
                          <th className="py-1.5 pl-2 font-semibold text-right">Profit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {report.assistants.sales.bestProducts.slice(0, 8).map((p) => (
                          <tr key={p.itemName}>
                            <td className="py-2 pr-2 font-medium text-[#1C0E05]">{p.itemName}</td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums">{p.qtySold}</td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums">{formatMoney(p.revenue, currency)}</td>
                            <td className="py-2 pl-2 text-right font-mono tabular-nums">
                              {p.grossProfit !== null ? formatMoney(p.grossProfit, currency) : 'Missing cost'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-[#1C0E05]">Best named customers</h4>
                  {report.assistants.sales.bestCustomers.length === 0 ? (
                    <p className="text-xs text-slate-500">No named customer sales recorded yet.</p>
                  ) : (
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-[#4E2B16] text-left">
                          <th className="py-1.5 pr-2 font-semibold">Customer</th>
                          <th className="py-1.5 px-2 font-semibold text-right">Orders</th>
                          <th className="py-1.5 px-2 font-semibold text-right">Total spent</th>
                          <th className="py-1.5 pl-2 font-semibold text-right">Last buy</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {report.assistants.sales.bestCustomers.slice(0, 8).map((c) => (
                          <tr key={c.name}>
                            <td className="py-2 pr-2 font-medium text-[#1C0E05]">{c.name}</td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums">{c.orderCount}</td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums">{formatMoney(c.totalSpent, currency)}</td>
                            <td className="py-2 pl-2 text-right font-mono tabular-nums text-slate-600">{c.lastOrderDate || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 space-y-3">
                <h4 className="text-xs font-bold text-[#1C0E05]">
                  Inactive customers ({config.inactiveCustomerDays}+ days since last purchase) &amp; draft offers
                </h4>
                {report.assistants.sales.inactiveCustomers.length === 0 ? (
                  <p className="text-xs text-slate-500">No inactive repeat customers flagged.</p>
                ) : (
                  <div className="divide-y divide-slate-200 border-t border-slate-200">
                    {report.assistants.sales.inactiveCustomers.map((c) => {
                      const draftKey = `sales-${c.name}`;
                      const message = aiDrafts[draftKey] || c.draftOfferMessage;
                      return (
                        <div key={c.name} className="py-4 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-x-2">
                              <span className="font-bold text-[#1C0E05] text-sm">{c.name}</span>
                              <span className="text-slate-500">· {c.phone || 'No phone recorded'}</span>
                              <span className="text-slate-500">· Last item: {c.lastItem || 'Unknown'}</span>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="text-amber-700 font-semibold">{c.daysSinceLastOrder} days inactive</span>
                              <span className="font-mono tabular-nums font-bold text-[#1C0E05]">
                                Avg {formatMoney(c.avgOrderValue, currency)}
                              </span>
                            </div>
                          </div>
                          <div className="text-xs text-[#3E200F] bg-slate-50 border border-slate-200 rounded-lg p-3 leading-relaxed">
                            {message}
                          </div>
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {canUseGeminiOnline && (
                              <button
                                type="button"
                                disabled={aiLoadingKey === draftKey}
                                onClick={() =>
                                  void callGeminiDraft(draftKey, 'sales', {
                                    messageType: 'win-back',
                                    customerName: c.name,
                                    daysInactive: c.daysSinceLastOrder || 0,
                                    lastItem: c.lastItem,
                                  })
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#1C0E05] cursor-pointer disabled:opacity-60"
                              >
                                <Sparkles className="w-3.5 h-3.5 text-[#0F766E]" />
                                <span>{aiLoadingKey === draftKey ? 'Drafting...' : 'Polish offer with Gemini'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void copyText(draftKey, message)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold cursor-pointer"
                            >
                              {copiedKey === draftKey ? <Check className="w-3.5 h-3.5" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                              <span>{copiedKey === draftKey ? 'Copied' : 'Copy offer'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
        </>
        )}
      </section>
    </div>
  );
};
