import React, { useEffect, useMemo, useRef } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  Clock,
  FileSpreadsheet,
  Globe,
  Mail,
  MapPin,
  PencilLine,
  Phone,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  User,
} from 'lucide-react';
import {
  computeStockLeftValuation,
  estimateMonthlyPayroll,
  formatAddressLine,
  formatCompactMoney,
  formatDateShort,
  formatMoney,
} from '../lib/formatters';
import { buildCashMonthlyMap, buildCashRevenueLedger } from '../lib/cashRevenue';
import { computeFinancialRatios, computeLedgerAudit } from '../lib/ledgerAnalytics';
import { buildLiveActivityFeed, type LiveSyncMeta } from '../lib/ledgerAutomation';
import type { SheetId, WorkbookData } from '../types/workbook';
import { BRAND_LOGO_SRC } from '../lib/authBranding';
import grainStoreImg from '../assets/images/grain_produce_store.jpg';
import { StatusText } from './FormPrimitives';

interface DashboardSheetProps {
  data: WorkbookData;
  onNavigate: (sheet: SheetId) => void;
  onLoadSample: () => void;
  loadingSample: boolean;
  onExportExcel: () => void;
  exportingExcel: boolean;
  syncMeta: LiveSyncMeta;
  pendingAutomationCount: number;
  automationRunning?: boolean;
  onOpenAutomation: () => void;
  onOpenKpiSummary: () => void;
}

const EMBLEM_SRC = BRAND_LOGO_SRC;

export const DashboardSheet: React.FC<DashboardSheetProps> = ({
  data,
  onNavigate,
  onLoadSample,
  loadingSample,
  onExportExcel,
  exportingExcel,
  syncMeta,
  pendingAutomationCount,
  automationRunning = false,
  onOpenAutomation,
  onOpenKpiSummary,
}) => {
  const { profile, sales, expenses, inventory, customers, staff } = data;
  const heroImgRef = useRef<HTMLImageElement>(null);
  const heroCanvasRef = useRef<HTMLCanvasElement>(null);
  const activityFeed = useMemo(() => buildLiveActivityFeed(data, 8), [data]);
  const recentSales = useMemo(
    () =>
      [...sales]
        .sort((a, b) => {
          const dateCmp = (b.date || '').localeCompare(a.date || '');
          if (dateCmp !== 0) return dateCmp;
          return (b.invoiceNo || '').localeCompare(a.invoiceNo || '', undefined, {
            numeric: true,
            sensitivity: 'base',
          });
        })
        .slice(0, 5),
    [sales]
  );

  // Automatic JavaScript hero animation: smooth Ken Burns drift + sunlit maize pollen motes
  useEffect(() => {
    const canvas = heroCanvasRef.current;
    const img = heroImgRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let w = canvas.clientWidth || 800;
    let h = canvas.clientHeight || 220;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      w = Math.max(1, rect.width);
      h = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const particles = Array.from({ length: 24 }, (_, i) => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: 8 + Math.random() * 14,
      vy: -3 - Math.random() * 6,
      r: 1.1 + Math.random() * 2.1,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.25 + (i % 4) * 0.12,
    }));

    const draw = (t: number, dt: number) => {
      if (img && !prefersReduced) {
        const px = Math.sin(t * 0.11) * 2.1;
        const py = Math.cos(t * 0.08) * 1.4;
        const sc = 1.07 + Math.sin(t * 0.095) * 0.032;
        img.style.transform = `translate3d(${px.toFixed(2)}%, ${py.toFixed(2)}%, 0) scale(${sc.toFixed(4)})`;
      }

      ctx.clearRect(0, 0, w, h);

      // Gentle shifting sunlit sweep across the grain store
      const sweepX = w * (0.28 + Math.sin(t * 0.22) * 0.42);
      const sweep = ctx.createRadialGradient(sweepX, h * 0.22, 10, sweepX, h * 0.22, w * 0.38);
      sweep.addColorStop(0, 'rgba(254, 240, 199, 0.24)');
      sweep.addColorStop(0.45, 'rgba(251, 146, 60, 0.1)');
      sweep.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = sweep;
      ctx.fillRect(0, 0, w, h);

      // Drifting golden sunlit pollen motes
      for (const p of particles) {
        if (!prefersReduced) {
          p.x += (p.vx + Math.sin(t * 0.8 + p.phase) * 5) * dt;
          p.y += (p.vy + Math.cos(t * 0.7 + p.phase) * 2.5) * dt;
          if (p.x > w + 12) p.x = -12;
          if (p.y < -12) {
            p.y = h + 12;
            p.x = Math.random() * w;
          }
        }
        const twinkle = 0.55 + Math.sin(t * 1.8 + p.phase) * 0.45;
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 2.8);
        grad.addColorStop(0, `rgba(254, 249, 195, ${(p.alpha * twinkle).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(254, 249, 195, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    let rafId = 0;
    const t0 = performance.now();
    let prev = t0;

    if (prefersReduced) {
      draw(0, 0);
    } else {
      const loop = (now: number) => {
        if (document.visibilityState === 'visible') {
          const dt = Math.min(0.05, Math.max(0.001, (now - prev) / 1000));
          draw((now - t0) / 1000, dt);
        }
        prev = now;
        rafId = window.requestAnimationFrame(loop);
      };
      rafId = window.requestAnimationFrame(loop);
    }

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, []);

  const currency = profile?.currency || 'UGX';
  const businessName = profile?.businessName || 'Ethan Grain & Produce Store';
  const fullAddress = formatAddressLine({
    streetAddress: profile?.streetAddress,
    city: profile?.city,
    stateRegion: profile?.stateRegion,
    postalCode: profile?.postalCode,
    country: profile?.country,
  });

  const ratios = useMemo(() => computeFinancialRatios(data), [data]);
  const audit = useMemo(() => computeLedgerAudit(data), [data]);

  const stats = useMemo(() => {
    const stockValuation = computeStockLeftValuation(inventory, sales);
    const activeCustomers = customers.filter((c) => c.status === 'Active').length;
    const activeStaff = staff.filter((st) => st.status === 'Active');
    const monthlyPayroll = activeStaff.reduce(
      (sum, st) => sum + estimateMonthlyPayroll(st.payRate, st.payFrequency),
      0
    );
    return {
      totalRevenue: ratios.revenue,
      paidRevenue: ratios.paidRevenue,
      pendingRevenue: ratios.pendingRevenue + ratios.overdueRevenue,
      totalExpenses: ratios.expenses,
      totalCOGS: ratios.cogs,
      grossProfit: ratios.grossProfit,
      grossMarginPct: ratios.grossMarginPct,
      netProfit: ratios.netProfit,
      profitMargin: ratios.netMarginPct,
      dsoDays: ratios.dsoDays,
      inventoryTurnover: ratios.inventoryTurnover,
      stockValue: ratios.stockValue,
      costOfGoodsLeft: stockValuation.costOfGoodsLeft,
      retailValueLeft: stockValuation.retailValueLeft,
      unitsLeft: stockValuation.unitsLeft,
      sellThroughPct: stockValuation.sellThroughPct,
      lowStockCount: stockValuation.lowOrOutStockCount,
      activeCustomers,
      activeStaffCount: activeStaff.length,
      monthlyPayroll,
    };
  }, [ratios, inventory, sales, customers, staff]);

  const cashLedger = useMemo(() => buildCashRevenueLedger(data), [data]);

  const monthlyChartData = useMemo(() => {
    const bucket = new Map<string, { month: string; sortKey: string; revenue: number; expenses: number }>();
    const ensure = (iso: string) => {
      const key = (iso || '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(key)) return null;
      if (!bucket.has(key)) {
        const d = new Date(`${key}-01T00:00:00`);
        const label = Number.isNaN(d.getTime())
          ? key
          : d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
        bucket.set(key, { month: label, sortKey: key, revenue: 0, expenses: 0 });
      }
      return bucket.get(key)!;
    };
    const monthlyCash = buildCashMonthlyMap(cashLedger);
    for (const [monthKey, vals] of monthlyCash.entries()) {
      const b = ensure(`${monthKey}-01`);
      if (b) b.revenue += vals.cashRevenue;
    }
    for (const e of expenses) {
      const b = ensure(e.date);
      if (b) b.expenses += Number(e.amount) || 0;
    }
    return Array.from(bucket.values())
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
      .slice(-6)
      .map((item) => ({
        month: item.month,
        Revenue: Math.round(item.revenue * 100) / 100,
        Expenses: Math.round(item.expenses * 100) / 100,
      }));
  }, [cashLedger, expenses]);

  const expenseBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of expenses) {
      const cat = e.category || 'Other';
      map.set(cat, (map.get(cat) || 0) + (Number(e.amount) || 0));
    }
    const entries = Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((sum, [, val]) => sum + val, 0);
    return entries.slice(0, 5).map(([category, amount]) => ({
      category,
      amount,
      share: total > 0 ? (amount / total) * 100 : 0,
    }));
  }, [expenses]);

  const hasAnyRows =
    sales.length > 0 ||
    expenses.length > 0 ||
    inventory.length > 0 ||
    customers.length > 0 ||
    staff.length > 0;

  return (
    <div className="space-y-6">
      {/* Dynamic Executive Business Profile Header Card */}
      <section className="v32-card v22-glass-hero rounded-2xl overflow-hidden">
        <div className="relative px-6 sm:px-8 pt-8 pb-7 bg-[#2B1206] overflow-hidden">
          <img
            ref={heroImgRef}
            src={grainStoreImg}
            alt="Grain and produce store interior"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-85 brightness-[0.78] contrast-[1.08] saturate-[1.05] will-change-transform"
            style={{ transform: 'scale(1.07)' }}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#1B0A03]/88 via-[#431407]/58 to-[#2B1206]/42" />
          {/* Automatic JavaScript sunlit overlay + drifting motes */}
          <canvas
            ref={heroCanvasRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 w-full h-full block"
          />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="flex items-start gap-4 sm:gap-5 min-w-0">
              <div className="w-16 h-16 sm:w-[74px] sm:h-[74px] rounded-2xl overflow-hidden bg-[#184C35] ring-2 ring-[#D49B1A]/60 shadow-[0_12px_30px_-8px_rgba(24,76,53,0.65)] shrink-0 transition-transform duration-300 hover:scale-105">
                <img
                  src={EMBLEM_SRC}
                  alt={businessName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-orange-50 font-medium drop-shadow-[0_1px_1px_rgba(27,10,3,0.45)]">
                  <span>{profile?.industry || 'UG Online Produce Store'}</span>
                  <span aria-hidden="true" className="text-orange-200/90">·</span>
                  <span>{profile?.businessType || 'Company'}</span>
                  {profile?.foundedYear && (
                    <>
                      <span aria-hidden="true" className="text-orange-200/90">·</span>
                      <span className="font-mono tabular-nums">Est. {profile.foundedYear}</span>
                    </>
                  )}
                  <span aria-hidden="true" className="text-orange-200/90">·</span>
                  <span className="text-amber-100 font-semibold">
                    {profile?.operatingStatus || 'Open'}
                  </span>
                  <span aria-hidden="true" className="text-orange-200/90">·</span>
                  <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-white/95">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        syncMeta.hasPendingWrites
                          ? 'bg-amber-300 animate-pulse'
                          : syncMeta.connected && !syncMeta.fromCache
                            ? 'bg-orange-300 animate-live-dot'
                            : 'bg-stone-400'
                      }`}
                      aria-hidden="true"
                    />
                    {syncMeta.hasPendingWrites
                      ? 'Syncing...'
                      : syncMeta.connected && !syncMeta.fromCache
                        ? `Live${syncMeta.lastSyncedAt ? ` · ${syncMeta.lastSyncedAt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })}` : ''}`
                        : syncMeta.fromCache
                          ? 'Cached'
                          : 'Connecting'}
                  </span>
                </div>
                <h1
                  className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1.5 drop-shadow-[0_1px_2px_rgba(27,10,3,0.45)]"
                  style={{ textWrap: 'balance' }}
                >
                  {businessName}
                </h1>
                <p className="text-sm text-white/95 mt-1 max-w-2xl leading-relaxed drop-shadow-[0_1px_1px_rgba(27,10,3,0.4)]">
                  {profile?.tagline || 'Configure your business name, address, tax ID, and operating details to personalize every sheet.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onExportExcel}
                disabled={exportingExcel}
                className="v32-btn-primary inline-flex items-center gap-2 px-4 py-2.5 rounded-xl disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer ring-1 ring-white/25"
              >
                <FileSpreadsheet className="w-4 h-4" />
                {exportingExcel ? 'Preparing .xlsx...' : 'Download Excel (.xlsx)'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-[#23140A] hover:bg-orange-50 hover:-translate-y-0.5 shadow-[0_8px_22px_-10px_rgba(255,255,255,0.45)] text-sm font-semibold transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <PencilLine className="w-4 h-4 text-orange-600" />
                Edit Business Details
              </button>
            </div>
          </div>
        </div>

        {/* Full Business Details Grid (Unboxed, Hairline Orange Dividers) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-orange-100/80 text-sm bg-white/82 backdrop-blur-md">
          <div className="p-5 flex items-start gap-3 hover:bg-orange-50/45 transition-colors">
            <MapPin className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#4E2B16]">Business Location</div>
              <div className="text-[#23140A] font-medium mt-0.5 leading-snug">
                {fullAddress || 'Add street address, city & country'}
              </div>
            </div>
          </div>

          <div className="p-5 flex items-start gap-3 hover:bg-orange-50/45 transition-colors">
            <Phone className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-medium text-[#4E2B16]">Direct Contact</div>
              <div className="text-[#23140A] font-mono tabular-nums text-[13px] truncate">
                {profile?.phone || 'Phone not added'}
              </div>
              <div className="flex items-center gap-1.5 text-[#4E2B16] text-xs truncate">
                <Mail className="w-3 h-3 shrink-0 text-orange-400" />
                <span className="truncate">{profile?.email || 'Email not added'}</span>
              </div>
            </div>
          </div>

          <div className="p-5 flex items-start gap-3 hover:bg-orange-50/45 transition-colors">
            <Clock className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-medium text-[#4E2B16]">Hours &amp; Website</div>
              <div className="text-[#23140A] text-[13px] leading-snug">
                {profile?.businessHours || 'Hours not set'}
              </div>
              {profile?.website && (
                <div className="flex items-center gap-1.5 text-orange-700 text-xs truncate">
                  <Globe className="w-3 h-3 shrink-0" />
                  <span className="truncate">{profile.website}</span>
                </div>
              )}
            </div>
          </div>

          <div className="p-5 flex items-start gap-3 hover:bg-orange-50/45 transition-colors">
            <User className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-medium text-[#4E2B16]">Registration &amp; Tax</div>
              <div className="text-[#23140A] font-mono text-[13px] tabular-nums truncate">
                {profile?.registrationNumber || 'No Reg #'} · {currency}
              </div>
              <div className="text-xs text-[#4E2B16] font-mono tabular-nums truncate">
                {profile?.taxId ? `Tax ID: ${profile.taxId}` : 'Add Tax / VAT ID'}
                {profile?.ownerName ? ` · ${profile.ownerName}` : ''}
              </div>
            </div>
          </div>
        </div>

        {(profile?.bankInfo || profile?.invoiceTerms) && (
          <div className="px-5 py-3 bg-orange-50/55 border-t border-orange-100/90 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-xs text-[#4E2B16]">
            {profile.bankInfo && (
              <span>
                <span className="font-semibold text-[#7C2D12]">Settlement Account:</span>{' '}
                <span className="font-mono text-[#23140A]">{profile.bankInfo}</span>
              </span>
            )}
            {profile.invoiceTerms && (
              <span>
                <span className="font-semibold text-[#7C2D12]">Terms:</span> {profile.invoiceTerms}
              </span>
            )}
          </div>
        )}
      </section>

      {/* Automated Data Quality & One-Click Automation Strip */}
      {hasAnyRows && (
        <section className="v32-card rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="flex items-center gap-3 min-w-0">
            {audit.criticalCount > 0 ? (
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
            <div className="text-xs sm:text-[13px] text-[#4A2511]">
              <span className="font-semibold text-[#23140A]">Ledger Reconciliation:</span>{' '}
              <span className="font-mono tabular-nums">
                {audit.checksPassed}/{audit.checksRun} checks passed
              </span>
              <span className="mx-2 text-orange-500" aria-hidden="true">·</span>
              <span className={audit.criticalCount > 0 ? 'text-rose-700 font-medium' : 'text-emerald-700 font-medium'}>
                {audit.criticalCount} critical
              </span>
              <span className="mx-2 text-orange-500" aria-hidden="true">·</span>
              <span className={audit.warningCount > 0 ? 'text-amber-700 font-medium' : 'text-[#4E2B16]'}>
                {audit.warningCount} warnings
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenKpiSummary}
              className="v32-btn-dark px-3.5 py-1.5 rounded-xl text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              KPI Summary
            </button>
            <button
              type="button"
              onClick={onOpenAutomation}
              disabled={automationRunning}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                pendingAutomationCount > 0
                  ? 'v32-btn-primary text-white'
                  : 'bg-orange-50 hover:bg-orange-100 text-[#9A3412] border border-orange-200/80'
              }`}
            >
              {automationRunning ? (
                <RefreshCw className="w-3 h-3 animate-spin" />
              ) : (
                <Play className="w-3 h-3" />
              )}
              {automationRunning
                ? 'Syncing...'
                : pendingAutomationCount > 0
                ? `Automate (${pendingAutomationCount})`
                : 'Ledger Synced'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="text-xs font-semibold text-orange-700 hover:text-orange-900 hover:underline whitespace-nowrap cursor-pointer transition-colors"
            >
              Review findings
            </button>
          </div>
        </section>
      )}

      {/* Starter Prompt Banner if Workbook Is Empty */}
      {!hasAnyRows && (
        <section className="v32-card rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-xl">
            <h2 className="font-display text-lg font-bold text-[#23140A]">
              Start entering records into your sheets
            </h2>
            <p className="text-sm text-[#4E2B16] mt-1 leading-relaxed">
              Use any vertical tab on the left to open its data entry form, or populate a sample set of business records across all sheets to preview the live charts and summaries.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-orange-200 bg-white hover:bg-orange-50 hover:border-orange-300 text-[#7C2D12] text-sm font-medium transition-all cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-orange-600" />
              Add First Sale
            </button>
            <button
              type="button"
              onClick={onLoadSample}
              disabled={loadingSample}
              className="v32-btn-primary inline-flex items-center gap-2 px-4 py-2.5 rounded-xl disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              {loadingSample ? 'Loading Sample...' : 'Load Sample Business Data'}
            </button>
          </div>
        </section>
      )}

      {/* 6-Card Executive KPI Grid (3x2 balanced layout) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('sales')}
          className="v32-kpi-card text-left rounded-2xl p-5 cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#4E2B16]">
            <span>Revenue (Received)</span>
            <ArrowUpRight className="w-4 h-4 text-orange-600 group-hover:text-orange-800 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
          </div>
          <div className="font-mono tabular-nums text-xl font-semibold text-[#23140A] mt-2.5 tracking-tight">
            {formatMoney(stats.totalRevenue, currency)}
          </div>
          <div className="text-xs text-[#4E2B16] mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span className="font-mono tabular-nums">
              Sales {formatCompactMoney(ratios.fullSalesValue, currency)}
            </span>
            <span aria-hidden="true" className="text-orange-500">·</span>
            <span className="text-emerald-700 font-medium font-mono tabular-nums">
              {ratios.debtRepaymentsReceived > 0
                ? `+${formatCompactMoney(ratios.debtRepaymentsReceived, currency)} debt paid`
                : `${ratios.invoiceCount} inv`}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('analytics')}
          className="v32-kpi-card text-left rounded-2xl p-5 cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#4E2B16]">
            <span>Gross Profit</span>
            <ArrowUpRight className="w-4 h-4 text-orange-600 group-hover:text-orange-800 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
          </div>
          <div
            className={`font-mono tabular-nums text-xl font-semibold mt-2.5 tracking-tight ${
              stats.grossProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatMoney(stats.grossProfit, currency)}
          </div>
          <div className="text-xs text-[#4E2B16] mt-2.5 font-mono tabular-nums">
            {stats.grossMarginPct.toFixed(1)}% · COGS {formatCompactMoney(stats.totalCOGS, currency)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('expenses')}
          className="v32-kpi-card text-left rounded-2xl p-5 cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#4E2B16]">
            <span>Total Expenses</span>
            <ArrowUpRight className="w-4 h-4 text-orange-600 group-hover:text-orange-800 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
          </div>
          <div className="font-mono tabular-nums text-xl font-semibold text-[#23140A] mt-2.5 tracking-tight">
            {formatMoney(stats.totalExpenses, currency)}
          </div>
          <div className="text-xs text-[#4E2B16] mt-2.5 flex items-center gap-1.5">
            <span className="font-mono tabular-nums">{expenses.length} bills</span>
            <span aria-hidden="true" className="text-orange-500">·</span>
            <span className="font-mono tabular-nums">
              DSO {stats.dsoDays !== null ? `${Math.round(stats.dsoDays)}d` : '—'}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('analytics')}
          className="v32-kpi-card text-left rounded-2xl p-5 cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#4E2B16]">
            <span>Net Profit</span>
            <ArrowUpRight className="w-4 h-4 text-orange-600 group-hover:text-orange-800 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
          </div>
          <div
            className={`font-mono tabular-nums text-xl font-semibold mt-2.5 tracking-tight ${
              stats.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatMoney(stats.netProfit, currency)}
          </div>
          <div className="text-xs text-[#4E2B16] mt-2.5 font-mono tabular-nums">
            Net margin {stats.profitMargin.toFixed(1)}%
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="v32-kpi-card text-left rounded-2xl p-5 cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#4E2B16]">
            <span>Cost of Goods Left</span>
            <ArrowUpRight className="w-4 h-4 text-orange-600 group-hover:text-orange-800 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
          </div>
          <div className="font-mono tabular-nums text-xl font-semibold text-teal-800 mt-2.5 tracking-tight">
            {formatMoney(stats.costOfGoodsLeft, currency)}
          </div>
          <div className="text-xs text-[#4E2B16] mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span className="font-mono tabular-nums">
              {stats.unitsLeft.toLocaleString()} units left
            </span>
            <span aria-hidden="true" className="text-orange-500">·</span>
            <span className="font-mono tabular-nums">
              Retail {formatCompactMoney(stats.retailValueLeft, currency)}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="v32-kpi-card text-left rounded-2xl p-5 cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#4E2B16]">
            <span>Inventory Value (Stocked)</span>
            <ArrowUpRight className="w-4 h-4 text-orange-600 group-hover:text-orange-800 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
          </div>
          <div className="font-mono tabular-nums text-xl font-semibold text-[#23140A] mt-2.5 tracking-tight">
            {formatMoney(stats.stockValue, currency)}
          </div>
          <div className="text-xs text-[#4E2B16] mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span className="font-mono tabular-nums">
              {stats.inventoryTurnover !== null ? `${stats.inventoryTurnover.toFixed(1)}×/yr` : `${inventory.length} SKUs`}
            </span>
            <span aria-hidden="true" className="text-orange-500">·</span>
            <span className={stats.lowStockCount > 0 ? 'text-amber-700 font-medium' : 'text-emerald-700 font-medium'}>
              {stats.lowStockCount > 0 ? `${stats.lowStockCount} need reorder` : 'Stock healthy'}
            </span>
          </div>
        </button>
      </section>

      {/* Separate Credit Given & Outstanding Debts visibility */}
      <section className="v32-card rounded-2xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-orange-100/80 text-sm">
        <button
          type="button"
          onClick={() => onNavigate('credit')}
          className="text-left px-5 py-3.5 hover:bg-orange-50/55 transition-colors cursor-pointer"
        >
          <div className="text-xs text-[#4E2B16]">Credit Given</div>
          <div className="font-mono tabular-nums text-base font-semibold text-[#23140A] mt-0.5">
            {formatMoney(ratios.creditGiven, currency)}
          </div>
          <div className="text-[11px] text-[#4E2B16]">Unpaid at time of sale</div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('credit')}
          className="text-left px-5 py-3.5 hover:bg-orange-50/55 transition-colors cursor-pointer"
        >
          <div className="text-xs text-[#4E2B16]">Outstanding Debts</div>
          <div className={`font-mono tabular-nums text-base font-semibold mt-0.5 ${ratios.outstandingDebts > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
            {formatMoney(ratios.outstandingDebts, currency)}
          </div>
          <div className="text-[11px] text-[#4E2B16]">Collectible unpaid balances</div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('credit')}
          className="text-left px-5 py-3.5 hover:bg-orange-50/55 transition-colors cursor-pointer"
        >
          <div className="text-xs text-[#4E2B16]">Debt Repayments Received</div>
          <div className="font-mono tabular-nums text-base font-semibold text-emerald-700 mt-0.5">
            {formatMoney(ratios.debtRepaymentsReceived, currency)}
          </div>
          <div className="text-[11px] text-[#4E2B16]">Counted on payment date</div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('sales')}
          className="text-left px-5 py-3.5 hover:bg-orange-50/55 transition-colors cursor-pointer"
        >
          <div className="text-xs text-[#4E2B16]">Full Recorded Sales</div>
          <div className="font-mono tabular-nums text-base font-semibold text-[#23140A] mt-0.5">
            {formatMoney(ratios.fullSalesValue, currency)}
          </div>
          <div className="text-[11px] text-[#4E2B16]">
            {ratios.writtenOffDebts > 0
              ? `Written off: ${formatCompactMoney(ratios.writtenOffDebts, currency)}`
              : `${ratios.collectionRatePct.toFixed(0)}% paid on sale date`}
          </div>
        </button>
      </section>

      {/* Analytics Row */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 v32-card rounded-2xl p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-base font-bold text-[#23140A]">
                Revenue vs. Expenses
              </h2>
              <p className="text-xs text-[#4E2B16] mt-0.5">Monthly cash received (sales + debt repayments) vs. Expenses</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[#4A2511] shrink-0">
              <span className="flex items-center gap-1.5 font-medium">
                <span className="w-2.5 h-2.5 rounded-sm bg-gradient-to-b from-orange-600 to-amber-500 shadow-[0_0_8px_rgba(234,88,12,0.45)]" />
                Revenue
              </span>
              <span className="flex items-center gap-1.5 font-medium">
                <span className="w-2.5 h-2.5 rounded-sm bg-orange-200 border border-orange-300/60" />
                Expenses
              </span>
            </div>
          </div>

          <div className="h-[268px] w-full">
            {monthlyChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyChartData} barGap={6}>
                  <defs>
                    <linearGradient id="v32RevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#C2410C" stopOpacity={1} />
                      <stop offset="55%" stopColor="#EA580C" stopOpacity={0.96} />
                      <stop offset="100%" stopColor="#FB923C" stopOpacity={0.88} />
                    </linearGradient>
                    <linearGradient id="v32ExpGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#FDBA74" stopOpacity={0.95} />
                      <stop offset="100%" stopColor="#FFEDD5" stopOpacity={0.85} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#FFEDD5" />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: '#4E2B16', fontSize: 12 }}
                    axisLine={{ stroke: '#FED7AA' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatCompactMoney(Number(v), currency)}
                    tick={{ fill: '#4E2B16', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={64}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(234, 88, 12, 0.06)' }}
                    formatter={(value) => formatMoney(Number(value), currency)}
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid rgba(234, 88, 12, 0.25)',
                      backgroundColor: 'rgba(255, 255, 255, 0.96)',
                      boxShadow: '0 14px 32px -12px rgba(154, 52, 18, 0.28)',
                      fontSize: '12px',
                      color: '#23140A',
                    }}
                  />
                  <Bar dataKey="Revenue" fill="url(#v32RevGrad)" radius={[6, 6, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="Expenses" fill="url(#v32ExpGrad)" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center border border-dashed border-orange-200 rounded-xl text-sm text-[#4E2B16] bg-orange-50/80">
                Add sales and expenses entries to visualize monthly trends.
              </div>
            )}
          </div>
        </div>

        <div className="xl:col-span-5 v32-card rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-display text-base font-bold text-[#23140A]">
                  Expense Allocation
                </h2>
                <p className="text-xs text-[#4E2B16] mt-0.5">Top spending categories</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('expenses')}
                className="text-xs font-semibold text-orange-700 hover:text-orange-900 hover:underline cursor-pointer transition-colors"
              >
                Open sheet
              </button>
            </div>

            {expenseBreakdown.length > 0 ? (
              <div className="space-y-4 mt-2">
                {expenseBreakdown.map((item) => (
                  <div key={item.category} className="space-y-1.5 group">
                    <div className="flex items-center justify-between text-sm gap-2">
                      <span className="text-[#23140A] font-medium truncate group-hover:text-orange-800 transition-colors">
                        {item.category}
                      </span>
                      <span className="font-mono tabular-nums text-[#23140A] shrink-0 text-[13px]">
                        {formatMoney(item.amount, currency)}
                        <span className="text-[#4E2B16] ml-1.5 text-xs">
                          {item.share.toFixed(0)}%
                        </span>
                      </span>
                    </div>
                    <div className="h-2.5 w-full bg-orange-100/80 rounded-full overflow-hidden">
                      <div
                        className="h-full v32-glow-bar rounded-full"
                        style={{ width: `${Math.max(item.share, 3)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-12 text-center text-sm text-[#4E2B16] border border-dashed border-orange-200 rounded-xl bg-orange-50/80">
                No expenses recorded yet.
              </div>
            )}
          </div>

          <div className="pt-5 mt-6 border-t border-orange-100 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="text-left group cursor-pointer p-3 rounded-xl hover:bg-orange-50/80 border border-transparent hover:border-orange-200/75 transition-all"
            >
              <div className="text-xs text-[#4E2B16] group-hover:text-orange-800 transition-colors">
                Active Customers
              </div>
              <div className="font-mono tabular-nums text-lg font-semibold text-[#23140A] mt-0.5">
                {stats.activeCustomers}
                <span className="text-xs font-medium text-[#4E2B16] ml-1">
                  / {customers.length}
                </span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('staff')}
              className="text-left group cursor-pointer p-3 rounded-xl hover:bg-orange-50/80 border border-transparent hover:border-orange-200/75 transition-all"
            >
              <div className="text-xs text-[#4E2B16] group-hover:text-orange-800 transition-colors">
                Est. Monthly Payroll
              </div>
              <div className="font-mono tabular-nums text-lg font-semibold text-[#23140A] mt-0.5">
                {formatCompactMoney(stats.monthlyPayroll, currency)}
                <span className="text-xs font-medium text-[#4E2B16] ml-1">
                  ({stats.activeStaffCount})
                </span>
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* Recent Sheet Activity Tables */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="v32-card rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-orange-100 flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-[#23140A]">Recent Sales Invoices</h2>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="text-xs font-semibold text-orange-700 hover:text-orange-900 hover:underline cursor-pointer transition-colors"
            >
              Manage Sales
            </button>
          </div>
          {sales.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-orange-50/65 text-xs text-[#4A2511] border-b border-orange-100">
                  <tr>
                    <th className="py-2.5 px-5 font-medium">Invoice</th>
                    <th className="py-2.5 px-4 font-medium">Customer</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-5 font-medium text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-orange-100/80">
                  {recentSales.map((sale) => (
                    <tr
                      key={sale.id}
                      onClick={() => onNavigate('sales')}
                      className="hover:bg-orange-50/70 transition-colors cursor-pointer"
                    >
                      <td className="py-2.5 px-5">
                        <div className="font-mono text-xs font-medium text-[#23140A]">{sale.invoiceNo}</div>
                        <div className="text-[11px] text-[#4E2B16]">{formatDateShort(sale.date)}</div>
                      </td>
                      <td className="py-2.5 px-4 text-[#4A2511] truncate max-w-[160px]">{sale.customerName}</td>
                      <td className="py-2.5 px-4">
                        <StatusText status={sale.status} />
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono tabular-nums font-medium text-[#23140A] whitespace-nowrap">
                        {formatMoney(sale.total, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-sm text-[#4E2B16]">No sales entries yet.</div>
          )}
        </div>

        <div className="v32-card rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-orange-100 flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-[#23140A]">Recent Expenses</h2>
            <button
              type="button"
              onClick={() => onNavigate('expenses')}
              className="text-xs font-semibold text-orange-700 hover:text-orange-900 hover:underline cursor-pointer transition-colors"
            >
              Manage Expenses
            </button>
          </div>
          {expenses.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-orange-50/65 text-xs text-[#4A2511] border-b border-orange-100">
                  <tr>
                    <th className="py-2.5 px-5 font-medium">Reference</th>
                    <th className="py-2.5 px-4 font-medium">Vendor</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-5 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-orange-100/80">
                  {expenses.slice(0, 5).map((exp) => (
                    <tr
                      key={exp.id}
                      onClick={() => onNavigate('expenses')}
                      className="hover:bg-orange-50/70 transition-colors cursor-pointer"
                    >
                      <td className="py-2.5 px-5">
                        <div className="font-mono text-xs font-medium text-[#23140A]">{exp.refNo}</div>
                        <div className="text-[11px] text-[#4E2B16]">{formatDateShort(exp.date)}</div>
                      </td>
                      <td className="py-2.5 px-4 text-[#4A2511] truncate max-w-[160px]">{exp.vendor}</td>
                      <td className="py-2.5 px-4">
                        <StatusText status={exp.status} />
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono tabular-nums font-medium text-[#23140A] whitespace-nowrap">
                        {formatMoney(exp.amount, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-sm text-[#4E2B16]">No expense entries yet.</div>
          )}
        </div>
      </section>

      {/* Live Merged Activity Stream */}
      {activityFeed.length > 0 && (
        <section className="v32-card rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-orange-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-[#23140A]">
                Live Ledger Activity Stream
              </h2>
              <p className="text-xs text-[#4E2B16] mt-0.5">
                Unified chronological feed across Sales, Stock Purchases, Expenses, and POS Receipts
              </p>
            </div>
            <span className="font-mono tabular-nums text-[11px] text-orange-700 font-medium">
              {syncMeta.updateCount > 0 ? `${syncMeta.updateCount} live updates` : 'Real-time connected'}
            </span>
          </div>
          <div className="divide-y divide-orange-100/80">
            {activityFeed.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.sheet)}
                className="w-full text-left px-6 py-3 flex items-center justify-between gap-4 hover:bg-orange-50/65 hover:pl-7 transition-all duration-200 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-semibold text-[#23140A]">{item.type}</span>
                    <span className="text-orange-500" aria-hidden="true">·</span>
                    <span className="font-mono text-[#4A2511]">{item.ref}</span>
                    <span className="text-orange-500" aria-hidden="true">·</span>
                    <span className="text-[#4E2B16]">{formatDateShort(item.date)}</span>
                    <span className="text-orange-500" aria-hidden="true">·</span>
                    <StatusText status={item.status} />
                  </div>
                  <div className="text-sm text-[#23140A] truncate mt-0.5">
                    {item.title}
                    {item.subtitle ? <span className="text-[#4E2B16]"> — {item.subtitle}</span> : null}
                  </div>
                </div>
                <div
                  className={`font-mono tabular-nums text-sm font-semibold whitespace-nowrap shrink-0 ${
                    item.direction === 'in' ? 'text-emerald-700' : 'text-[#9A3412]'
                  }`}
                >
                  {item.direction === 'in' ? '+' : '−'}
                  {formatMoney(item.amount, currency)}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
