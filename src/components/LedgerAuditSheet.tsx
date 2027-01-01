import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ArrowUpRight, CheckCircle2, Download, ShieldAlert } from 'lucide-react';
import { exportRowsToCSV, formatCompactMoney, formatMoney } from '../lib/formatters';
import {
  buildMonthlyPLSeries,
  computeAgingSchedule,
  computeCustomerRFM,
  computeLedgerAudit,
  computeOLSForecast,
  computeParetoSKUs,
  computeSupplierAnalytics,
  computeWeekdaySeasonality,
  type AuditSeverity,
} from '../lib/ledgerAnalytics';
import type { SheetId, WorkbookData } from '../types/workbook';
import { SheetHeader } from './FormPrimitives';

interface LedgerAuditSheetProps {
  data: WorkbookData;
  onNavigate: (sheet: SheetId) => void;
}

type AuditTab = 'forecast' | 'pareto' | 'concentration' | 'quality';

const SEVERITY_STYLE: Record<AuditSeverity, string> = {
  critical: 'text-red-700 font-semibold',
  warning: 'text-amber-700 font-semibold',
  info: 'text-[#4A2511] font-medium',
};

const SEVERITY_LABEL: Record<AuditSeverity, string> = {
  critical: 'Critical',
  warning: 'Warning',
  info: 'Review',
};

export const LedgerAuditSheet: React.FC<LedgerAuditSheetProps> = ({ data, onNavigate }) => {
  const [activeTab, setActiveTab] = useState<AuditTab>('forecast');
  const [abcFilter, setAbcFilter] = useState<'ALL' | 'A' | 'B' | 'C'>('ALL');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | AuditSeverity>('ALL');
  const currency = data.profile?.currency || 'UGX';

  const cashContext = useMemo(
    () => ({
      posReceipts: data.posReceipts,
      posAccounts: data.posAccounts,
      customerCredits: data.customerCredits,
    }),
    [data.posReceipts, data.posAccounts, data.customerCredits]
  );

  const monthly = useMemo(
    () => buildMonthlyPLSeries(data.sales, data.expenses, data.inventory, data.purchases, cashContext),
    [data.sales, data.expenses, data.inventory, data.purchases, cashContext]
  );

  const forecast = useMemo(() => computeOLSForecast(monthly, 3), [monthly]);
  const weekday = useMemo(() => computeWeekdaySeasonality(data.sales), [data.sales]);
  const paretoRows = useMemo(
    () => computeParetoSKUs(data.inventory, data.sales, data.purchases, cashContext),
    [data.inventory, data.sales, data.purchases, cashContext]
  );
  const { rows: rfmRows, concentration } = useMemo(
    () => computeCustomerRFM(data.customers, data.sales, data.customerCredits || [], cashContext),
    [data.customers, data.sales, data.customerCredits, cashContext]
  );
  const supplierRows = useMemo(
    () => computeSupplierAnalytics(data.suppliers || [], data.purchases, data.inventory),
    [data.suppliers, data.purchases, data.inventory]
  );
  const agingBuckets = useMemo(
    () => computeAgingSchedule(data.sales, data.customerCredits || []),
    [data.sales, data.customerCredits]
  );
  const audit = useMemo(() => computeLedgerAudit(data), [data]);

  const filteredPareto = useMemo(
    () => (abcFilter === 'ALL' ? paretoRows : paretoRows.filter((r) => r.abcClass === abcFilter)),
    [paretoRows, abcFilter]
  );

  const filteredFindings = useMemo(
    () =>
      severityFilter === 'ALL'
        ? audit.findings
        : audit.findings.filter((f) => f.severity === severityFilter),
    [audit.findings, severityFilter]
  );

  const totalAging = agingBuckets.reduce((s, b) => s + b.totalAmount, 0);
  const overdue60Plus = agingBuckets
    .filter((b) => b.bucket === '61-90 Days' || b.bucket === '90+ Days')
    .reduce((s, b) => s + b.totalAmount, 0);

  const paretoChartData = useMemo(
    () =>
      paretoRows.slice(0, 10).map((r) => ({
        name: r.itemName.length > 14 ? `${r.itemName.slice(0, 12)}…` : r.itemName,
        fullName: r.itemName,
        revenue: Math.round(r.revenue),
        cumulative: Number(r.cumulativeSharePct.toFixed(1)),
        abcClass: r.abcClass,
      })),
    [paretoRows]
  );

  const classCounts = useMemo(
    () => ({
      A: paretoRows.filter((r) => r.abcClass === 'A').length,
      B: paretoRows.filter((r) => r.abcClass === 'B').length,
      C: paretoRows.filter((r) => r.abcClass === 'C').length,
    }),
    [paretoRows]
  );

  const handleExportAuditCSV = () => {
    exportRowsToCSV(
      'ledger-audit-findings',
      [
        { key: 'severity', label: 'Severity' },
        { key: 'category', label: 'Category' },
        { key: 'sheet', label: 'Sheet' },
        { key: 'reference', label: 'Reference' },
        { key: 'title', label: 'Finding' },
        { key: 'metric', label: 'Metric' },
        { key: 'detail', label: 'Details' },
      ],
      audit.findings.map((f) => ({
        severity: SEVERITY_LABEL[f.severity],
        category: f.category,
        sheet: f.sheet,
        reference: f.reference,
        title: f.title,
        metric: f.metric || '',
        detail: f.detail,
      }))
    );
  };

  const handleExportParetoCSV = () => {
    exportRowsToCSV(
      'sku-pareto-unit-economics',
      [
        { key: 'abcClass', label: 'ABC Class' },
        { key: 'sku', label: 'SKU' },
        { key: 'itemName', label: 'Item Name' },
        { key: 'category', label: 'Category' },
        { key: 'qtyStocked', label: 'Qty Stocked' },
        { key: 'qtySold', label: 'Qty Sold' },
        { key: 'qtyLeft', label: 'Qty Left' },
        { key: 'revenue', label: 'Revenue' },
        { key: 'cogs', label: 'COGS' },
        { key: 'grossProfit', label: 'Gross Profit' },
        { key: 'grossMarginPct', label: 'Gross Margin %' },
        { key: 'sellThroughPct', label: 'Sell-Through %' },
        { key: 'revenueSharePct', label: 'Revenue Share %' },
        { key: 'cumulativeSharePct', label: 'Cumulative %' },
      ],
      paretoRows.map((r) => ({
        ...r,
        grossMarginPct: r.grossMarginPct.toFixed(1),
        sellThroughPct: r.sellThroughPct.toFixed(1),
        revenueSharePct: r.revenueSharePct.toFixed(1),
        cumulativeSharePct: r.cumulativeSharePct.toFixed(1),
      }))
    );
  };

  return (
    <div className="space-y-6">
      <SheetHeader
        title="Audit & Forecasting"
        description="Statistical trend regression, Pareto (ABC) SKU profitability, concentration risk, aging schedules, and automated ledger reconciliation."
        secondaryAction={
          <button
            type="button"
            onClick={activeTab === 'pareto' ? handleExportParetoCSV : handleExportAuditCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-orange-200/80 bg-white/90 hover:bg-orange-50 text-[#4A2511] hover:text-[#23140A] text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4 text-orange-600" />
            {activeTab === 'pareto' ? 'Export ABC CSV' : 'Export Audit CSV'}
          </button>
        }
      />

      {/* Executive Reconciliation Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setActiveTab('quality')}
          className="text-left v32-kpi-card rounded-2xl p-5 cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#4E2B16]">
            <span>Reconciliation Checks</span>
            {audit.criticalCount > 0 ? (
              <ShieldAlert className="w-4 h-4 text-red-600" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            )}
          </div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-[#23140A] mt-2">
            {audit.checksPassed} / {audit.checksRun}
          </div>
          <div className="text-xs text-[#4E2B16] mt-1.5 font-mono tabular-nums">
            <span className={audit.criticalCount > 0 ? 'text-red-700 font-medium' : 'text-emerald-700 font-medium'}>
              {audit.criticalCount} critical
            </span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>{audit.warningCount} warnings</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('forecast')}
          className="text-left v32-kpi-card rounded-2xl p-5 cursor-pointer"
        >
          <div className="text-xs font-medium text-[#4E2B16]">3-Month Projected Revenue</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-[#23140A] mt-2">
            {monthly.length >= 2 ? formatCompactMoney(forecast.projectedRevenue3M, currency) : '—'}
          </div>
          <div className="text-xs text-[#4E2B16] mt-1.5 font-mono tabular-nums">
            {forecast.revenueModel
              ? `R² ${forecast.revenueModel.rSquared.toFixed(2)} · Slope ${forecast.revenueModel.slope >= 0 ? '+' : ''}${formatCompactMoney(forecast.revenueModel.slope, currency)}/mo`
              : 'Need ≥ 2 months of sales'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('pareto')}
          className="text-left v32-kpi-card rounded-2xl p-5 cursor-pointer"
        >
          <div className="text-xs font-medium text-[#4E2B16]">Class A Revenue Drivers</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-[#23140A] mt-2">
            {classCounts.A} <span className="text-sm font-normal text-[#4E2B16]">SKUs</span>
          </div>
          <div className="text-xs text-[#4E2B16] mt-1.5 font-mono tabular-nums">
            A: {classCounts.A} · B: {classCounts.B} · C: {classCounts.C} (80/15/5 rule)
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('concentration')}
          className="text-left v32-kpi-card rounded-2xl p-5 cursor-pointer"
        >
          <div className="text-xs font-medium text-[#4E2B16]">Buyer Concentration (HHI)</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-[#23140A] mt-2">
            {concentration.hhi.toLocaleString()}
          </div>
          <div className="text-xs mt-1.5 font-mono tabular-nums">
            <span
              className={
                concentration.level === 'High'
                  ? 'text-red-700 font-medium'
                  : concentration.level === 'Moderate'
                    ? 'text-amber-700 font-medium'
                    : 'text-emerald-700 font-medium'
              }
            >
              {concentration.level} risk
            </span>
            <span className="text-orange-500 mx-1.5" aria-hidden="true">·</span>
            <span className="text-[#4E2B16]">Top 3: {concentration.top3SharePct.toFixed(1)}%</span>
          </div>
        </button>
      </section>

      {/* Segmented Workspace Sub-Navigation */}
      <div className="v22-glass-tab flex flex-wrap items-center gap-1 p-1 rounded-xl w-fit">
        {(
          [
            ['forecast', 'Forecasting & Trends'],
            ['pareto', 'Pareto (ABC) & Margins'],
            ['concentration', 'Concentration & Aging'],
            ['quality', `Anomalies & Audit (${audit.findings.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === id
                ? 'bg-white text-[#7C2D12] shadow-xs'
                : 'text-[#4A2511] hover:text-[#23140A]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: FORECASTING & TRENDS */}
      {activeTab === 'forecast' && (
        <div className="space-y-5">
          <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-8 v32-card rounded-2xl p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
                <div>
                  <h2 className="font-display text-base font-bold text-[#23140A]">
                    Revenue Linear Trend &amp; 3-Month Forecast
                  </h2>
                  <p className="text-xs text-[#4E2B16] mt-0.5">
                    Ordinary least squares (OLS) regression fit on monthly totals (* denotes projected months)
                  </p>
                </div>
                {forecast.revenueModel && (
                  <div className="text-xs font-mono tabular-nums text-[#4A2511] shrink-0">
                    R² = {forecast.revenueModel.rSquared.toFixed(3)}
                  </div>
                )}
              </div>

              <div className="h-[290px] w-full">
                {forecast.points.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={forecast.points}>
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
                        width={68}
                      />
                      <Tooltip
                        formatter={(val, name) => [formatMoney(Number(val), currency), String(name)]}
                        contentStyle={{
                          borderRadius: '10px',
                          border: '1px solid rgba(234, 88, 12, 0.25)',
                          boxShadow: '0 14px 32px -12px rgba(154, 52, 18, 0.28)',
                          color: '#23140A',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="revenue" name="Revenue" radius={[4, 4, 0, 0]} maxBarSize={38}>
                        {forecast.points.map((pt) => (
                          <Cell
                            key={pt.sortKey}
                            fill={pt.isForecast ? '#FDBA74' : '#EA580C'}
                            fillOpacity={pt.isForecast ? 0.65 : 1}
                          />
                        ))}
                      </Bar>
                      <Line
                        type="monotone"
                        dataKey="revenueTrend"
                        name="OLS Trendline"
                        stroke="#431407"
                        strokeWidth={2}
                        strokeDasharray="5 4"
                        dot={{ r: 3, fill: '#431407' }}
                      />
                      <Line
                        type="monotone"
                        dataKey="net"
                        name="Net Profit"
                        stroke="#16A34A"
                        strokeWidth={2}
                        dot={{ r: 3, fill: '#16A34A' }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center border border-dashed border-orange-200 rounded-xl text-sm text-[#4E2B16]">
                    Add sales across at least two months to generate a forecast model.
                  </div>
                )}
              </div>
            </div>

            <div className="xl:col-span-4 v32-card rounded-2xl p-6 flex flex-col justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-[#23140A]">Model Diagnostics</h2>
                <p className="text-xs text-[#4E2B16] mt-0.5 mb-5">
                  Statistical summary computed from recorded ledger months
                </p>
                <div className="divide-y divide-orange-100/80 text-sm">
                  <div className="py-3 flex items-center justify-between gap-2">
                    <span className="text-[#4A2511]">Observed Months</span>
                    <span className="font-mono tabular-nums font-medium text-[#23140A]">
                      {monthly.length}
                    </span>
                  </div>
                  <div className="py-3 flex items-center justify-between gap-2">
                    <span className="text-[#4A2511]">Avg Monthly Revenue</span>
                    <span className="font-mono tabular-nums font-medium text-[#23140A]">
                      {formatMoney(forecast.avgMonthlyRevenue, currency)}
                    </span>
                  </div>
                  <div className="py-3 flex items-center justify-between gap-2">
                    <span className="text-[#4A2511]">Latest MoM Revenue</span>
                    <span
                      className={`font-mono tabular-nums font-medium ${
                        forecast.revenueCagrOrMomPct === null
                          ? 'text-[#633A1E]'
                          : forecast.revenueCagrOrMomPct >= 0
                            ? 'text-emerald-700'
                            : 'text-red-700'
                      }`}
                    >
                      {forecast.revenueCagrOrMomPct === null
                        ? '—'
                        : `${forecast.revenueCagrOrMomPct >= 0 ? '+' : ''}${forecast.revenueCagrOrMomPct.toFixed(1)}%`}
                    </span>
                  </div>
                  <div className="py-3 flex items-center justify-between gap-2">
                    <span className="text-[#4A2511]">Monthly Rev Slope</span>
                    <span className="font-mono tabular-nums font-medium text-[#23140A]">
                      {forecast.revenueModel
                        ? `${forecast.revenueModel.slope >= 0 ? '+' : ''}${formatCompactMoney(forecast.revenueModel.slope, currency)}`
                        : '—'}
                    </span>
                  </div>
                  <div className="py-3 flex items-center justify-between gap-2">
                    <span className="text-[#4A2511]">Monthly Expense Slope</span>
                    <span className="font-mono tabular-nums font-medium text-[#23140A]">
                      {forecast.expenseModel
                        ? `${forecast.expenseModel.slope >= 0 ? '+' : ''}${formatCompactMoney(forecast.expenseModel.slope, currency)}`
                        : '—'}
                    </span>
                  </div>
                  <div className="py-3 flex items-center justify-between gap-2">
                    <span className="text-[#4A2511]">Projected 3M Net Profit</span>
                    <span
                      className={`font-mono tabular-nums font-semibold ${
                        monthly.length < 2
                          ? 'text-[#633A1E]'
                          : forecast.projectedNet3M >= 0
                            ? 'text-emerald-700'
                            : 'text-red-700'
                      }`}
                    >
                      {monthly.length >= 2 ? formatMoney(forecast.projectedNet3M, currency) : '—'}
                    </span>
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-[#633A1E] mt-4 leading-relaxed">
                Linear trend projections assume current pricing and volume momentum continue without seasonal shocks. Use alongside R² to judge fit strength.
              </p>
            </div>
          </section>

          <section className="v32-card rounded-2xl p-6">
            <div className="mb-4">
              <h2 className="font-display text-base font-bold text-[#23140A]">
                Day-of-Week Sales Distribution
              </h2>
              <p className="text-xs text-[#4E2B16] mt-0.5">
                Identifies peak trading days for staffing and market-day inventory prep
              </p>
            </div>
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weekday}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#FFEDD5" />
                  <XAxis
                    dataKey="day"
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
                    formatter={(val, name) => [
                      name === 'count' ? `${val} invoices` : formatMoney(Number(val), currency),
                      name === 'count' ? 'Transactions' : 'Revenue',
                    ]}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid rgba(234, 88, 12, 0.25)',
                      boxShadow: '0 14px 32px -12px rgba(154, 52, 18, 0.28)',
                      color: '#23140A',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="revenue" name="Revenue" fill="#C2410C" radius={[4, 4, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: PARETO (ABC) & UNIT ECONOMICS */}
      {activeTab === 'pareto' && (
        <div className="space-y-5">
          <section className="v32-card rounded-2xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="font-display text-base font-bold text-[#23140A]">
                  Pareto Revenue Curve (Top 10 SKUs)
                </h2>
                <p className="text-xs text-[#4E2B16] mt-0.5">
                  Bars show item revenue; line tracks cumulative revenue share against the 80% Class A threshold
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-orange-100/80 border border-orange-200/70 rounded-xl self-start">
                {(['ALL', 'A', 'B', 'C'] as const).map((cls) => (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => setAbcFilter(cls)}
                    className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      abcFilter === cls
                        ? 'bg-white text-[#7C2D12] shadow-xs'
                        : 'text-[#4A2511] hover:text-[#23140A]'
                    }`}
                  >
                    {cls === 'ALL' ? 'All SKUs' : `Class ${cls}`}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-[270px] w-full">
              {paretoChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={paretoChartData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#FFEDD5" />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: '#4E2B16', fontSize: 11 }}
                      axisLine={{ stroke: '#FED7AA' }}
                      tickLine={false}
                    />
                    <YAxis
                      yAxisId="left"
                      tickFormatter={(v) => formatCompactMoney(Number(v), currency)}
                      tick={{ fill: '#4E2B16', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={64}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      domain={[0, 100]}
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fill: '#4E2B16', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={44}
                    />
                    <Tooltip
                      formatter={(val, name) =>
                        name === 'Cumulative %'
                          ? `${Number(val).toFixed(1)}%`
                          : formatMoney(Number(val), currency)
                      }
                      contentStyle={{
                        borderRadius: '10px',
                        border: '1px solid rgba(234, 88, 12, 0.25)',
                        boxShadow: '0 14px 32px -12px rgba(154, 52, 18, 0.28)',
                        color: '#23140A',
                        fontSize: '12px',
                      }}
                    />
                    <ReferenceLine
                      yAxisId="right"
                      y={80}
                      stroke="#D97706"
                      strokeDasharray="4 4"
                      label={{ value: '80%', position: 'insideTopRight', fill: '#B45309', fontSize: 11 }}
                    />
                    <Bar yAxisId="left" dataKey="revenue" name="Revenue" radius={[4, 4, 0, 0]} maxBarSize={40}>
                      {paretoChartData.map((entry) => (
                        <Cell
                          key={entry.fullName}
                          fill={
                            entry.abcClass === 'A'
                              ? '#EA580C'
                              : entry.abcClass === 'B'
                                ? '#9A3412'
                                : '#FDBA74'
                          }
                        />
                      ))}
                    </Bar>
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="cumulative"
                      name="Cumulative %"
                      stroke="#D97706"
                      strokeWidth={2}
                      dot={{ r: 3, fill: '#D97706' }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center border border-dashed border-orange-200 rounded-xl text-sm text-[#4E2B16]">
                  Add inventory and sales records to view Pareto SKU classification.
                </div>
              )}
            </div>
          </section>

          <section className="v32-card rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-orange-100 flex items-center justify-between">
              <div>
                <h2 className="font-display text-sm font-bold text-[#23140A]">
                  SKU Unit Economics &amp; Sell-Through Matrix
                </h2>
                <p className="text-xs text-[#4E2B16] mt-0.5">
                  Gross profit computed strictly from linked Inventory / Purchase unit cost basis
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-[#4E2B16]">
                {filteredPareto.length} items
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-orange-50/65 text-xs text-[#4A2511] border-b border-orange-200/75">
                  <tr>
                    <th className="py-2.5 px-5 font-semibold">Class</th>
                    <th className="py-2.5 px-4 font-semibold">SKU / Item</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Sold / Stocked</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Left</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Revenue</th>
                    <th className="py-2.5 px-4 font-semibold text-right">COGS</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Gross Profit</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Margin</th>
                    <th className="py-2.5 px-5 font-semibold text-right">Share / Cum.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-orange-100/80">
                  {filteredPareto.map((row) => (
                    <tr key={row.key} className="hover:bg-orange-50/70">
                      <td className="py-2.5 px-5 font-mono text-xs font-semibold text-[#23140A]">
                        <span
                          className={
                            row.abcClass === 'A'
                              ? 'text-orange-700'
                              : row.abcClass === 'B'
                                ? 'text-[#4A2511]'
                                : 'text-[#633A1E]'
                          }
                        >
                          {row.abcClass}
                        </span>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-[#23140A]">{row.itemName}</div>
                        <div className="text-[11px] font-mono text-[#633A1E]">
                          {row.sku} · {row.category}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#4A2511] whitespace-nowrap">
                        {row.qtySold} / {row.inInventory ? row.qtyStocked : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums text-xs whitespace-nowrap ${
                          row.inInventory && row.qtyLeft < 0
                            ? 'text-red-700 font-semibold'
                            : 'text-[#4A2511]'
                        }`}
                      >
                        {row.inInventory ? row.qtyLeft : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#23140A] whitespace-nowrap">
                        {formatMoney(row.revenue, currency)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#4E2B16] whitespace-nowrap">
                        {formatMoney(row.cogs, currency)}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          row.grossProfit < 0 ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatMoney(row.grossProfit, currency)}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums text-xs whitespace-nowrap ${
                          row.grossMarginPct < 0
                            ? 'text-red-700 font-semibold'
                            : 'text-[#4A2511]'
                        }`}
                      >
                        {row.revenue > 0 ? `${row.grossMarginPct.toFixed(1)}%` : '—'}
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono tabular-nums text-xs text-[#4E2B16] whitespace-nowrap">
                        {row.revenueSharePct.toFixed(1)}% / {row.cumulativeSharePct.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                  {filteredPareto.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-sm text-[#4E2B16]">
                        No SKUs match this classification filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: CONCENTRATION & AGING */}
      {activeTab === 'concentration' && (
        <div className="space-y-5">
          <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-6 v32-card rounded-2xl p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-display text-base font-bold text-[#23140A]">
                    Receivables &amp; Credit Aging Schedule
                  </h2>
                  <p className="text-xs text-[#4E2B16] mt-0.5">
                    Pending/overdue invoices and open credit balances bucketed by age
                  </p>
                </div>
                <span className="font-mono tabular-nums text-xs text-[#4A2511]">
                  Total {formatCompactMoney(totalAging, currency)}
                </span>
              </div>
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={agingBuckets}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#FFEDD5" />
                    <XAxis
                      dataKey="bucket"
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
                      formatter={(val, name) => [formatMoney(Number(val), currency), String(name)]}
                      contentStyle={{
                        borderRadius: '10px',
                        border: '1px solid rgba(234, 88, 12, 0.25)',
                        boxShadow: '0 14px 32px -12px rgba(154, 52, 18, 0.28)',
                        color: '#23140A',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="invoiceAmount" stackId="a" name="Open Invoices" fill="#EA580C" maxBarSize={48} />
                    <Bar dataKey="creditAmount" stackId="a" name="Credit Ledger" fill="#D97706" radius={[4, 4, 0, 0]} maxBarSize={48} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-4 pt-3 border-t border-orange-100 flex items-center justify-between text-xs text-[#4E2B16]">
                <span>61+ days past date / due date</span>
                <span className={`font-mono tabular-nums font-semibold ${overdue60Plus > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                  {formatMoney(overdue60Plus, currency)}
                </span>
              </div>
            </div>

            <div className="xl:col-span-6 v32-card rounded-2xl p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-display text-base font-bold text-[#23140A]">
                    Supplier Spend &amp; Cost Variance
                  </h2>
                  <p className="text-xs text-[#4E2B16] mt-0.5">
                    Procurement share and peak unit-cost drift vs. catalog cost
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('suppliers')}
                  className="text-xs font-semibold text-orange-700 hover:text-orange-900 hover:underline cursor-pointer"
                >
                  Suppliers
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-orange-50/65 text-xs text-[#4A2511] border-b border-orange-200/75">
                    <tr>
                      <th className="py-2 px-3 font-semibold">Supplier</th>
                      <th className="py-2 px-3 font-semibold text-right">POs / SKUs</th>
                      <th className="py-2 px-3 font-semibold text-right">Spend Share</th>
                      <th className="py-2 px-3 font-semibold text-right">Cost Drift</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-orange-100/80">
                    {supplierRows.slice(0, 8).map((s) => (
                      <tr key={s.name} className="hover:bg-orange-50/70">
                        <td className="py-2 px-3">
                          <div className="font-medium text-[#23140A] truncate max-w-[180px]">{s.name}</div>
                          {!s.inDirectory && (
                            <div className="text-[11px] text-amber-700">Not in directory</div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-xs text-[#4E2B16]">
                          {s.poCount} / {s.skuCount}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-xs text-[#23140A] whitespace-nowrap">
                          {formatCompactMoney(s.totalSpend, currency)}{' '}
                          <span className="text-[#633A1E]">({s.spendSharePct.toFixed(0)}%)</span>
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-mono tabular-nums text-xs whitespace-nowrap ${
                            s.maxCostVariancePct !== null && Math.abs(s.maxCostVariancePct) > 10
                              ? 'text-amber-700 font-semibold'
                              : 'text-[#4E2B16]'
                          }`}
                        >
                          {s.maxCostVariancePct === null
                            ? '—'
                            : `${s.maxCostVariancePct >= 0 ? '+' : ''}${s.maxCostVariancePct.toFixed(1)}%`}
                        </td>
                      </tr>
                    ))}
                    {supplierRows.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-sm text-[#4E2B16]">
                          No supplier purchase records yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <section className="v32-card rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-orange-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold text-[#23140A]">
                  Customer RFM Analysis (Recency, Frequency, Monetary)
                </h2>
                <p className="text-xs text-[#4E2B16] mt-0.5">
                  HHI {concentration.hhi.toLocaleString()} ({concentration.level} concentration) · Top 1 buyer: {concentration.top1SharePct.toFixed(1)}% · Top 3: {concentration.top3SharePct.toFixed(1)}% · Top 5: {concentration.top5SharePct.toFixed(1)}%
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('customers')}
                className="text-xs font-semibold text-orange-700 hover:text-orange-900 hover:underline cursor-pointer"
              >
                Customers sheet
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-orange-50/65 text-xs text-[#4A2511] border-b border-orange-200/75">
                  <tr>
                    <th className="py-2.5 px-5 font-semibold">Customer</th>
                    <th className="py-2.5 px-4 font-semibold">Tier</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Recency</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Orders</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Avg Order</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Total Spend</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Share</th>
                    <th className="py-2.5 px-5 font-semibold text-right">Open Credit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-orange-100/80">
                  {rfmRows.map((c) => (
                    <tr key={c.name} className="hover:bg-orange-50/70">
                      <td className="py-2.5 px-5">
                        <div className="font-medium text-[#23140A]">{c.name}</div>
                        <div className="text-[11px] text-[#633A1E]">
                          {c.segment}
                          {!c.inDirectory && ' · Not in directory'}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium text-[#4A2511]">
                        <span
                          className={
                            c.tier === 'Key Account'
                              ? 'text-orange-700 font-semibold'
                              : c.tier === 'At Risk'
                                ? 'text-amber-700 font-semibold'
                                : 'text-[#4E2B16]'
                          }
                        >
                          {c.tier}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#4E2B16]">
                        {c.recencyDays === null ? '—' : `${c.recencyDays}d`}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#4A2511]">
                        {c.frequency}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#4A2511] whitespace-nowrap">
                        {formatMoney(c.avgOrderValue, currency)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-[#23140A] whitespace-nowrap">
                        {formatMoney(c.monetary, currency)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#4E2B16]">
                        {c.revenueSharePct.toFixed(1)}%
                      </td>
                      <td
                        className={`py-2.5 px-5 text-right font-mono tabular-nums text-xs whitespace-nowrap ${
                          c.openCredit > 0 ? 'text-amber-700 font-semibold' : 'text-[#633A1E]'
                        }`}
                      >
                        {c.openCredit > 0 ? formatMoney(c.openCredit, currency) : '—'}
                      </td>
                    </tr>
                  ))}
                  {rfmRows.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-sm text-[#4E2B16]">
                        No sales or credit records yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: DATA QUALITY & OUTLIERS */}
      {activeTab === 'quality' && (
        <div className="space-y-5">
          {/* Statistical Distribution Thresholds Table */}
          <section className="v32-card rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-orange-100">
              <h2 className="font-display text-sm font-bold text-[#23140A]">
                Tukey IQR Outlier Bounds (Median &amp; Upper Fence)
              </h2>
              <p className="text-xs text-[#4E2B16] mt-0.5">
                Transactions exceeding Q3 + 1.5 × IQR are flagged automatically for review (requires n ≥ 4)
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-orange-50/65 text-xs text-[#4A2511] border-b border-orange-200/75">
                  <tr>
                    <th className="py-2.5 px-5 font-semibold">Ledger Sheet</th>
                    <th className="py-2.5 px-4 font-semibold text-right">n</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Q1 (25th)</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Median</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Q3 (75th)</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Upper Fence</th>
                    <th className="py-2.5 px-5 font-semibold text-right">Flagged</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-orange-100/80">
                  {audit.outlierSummaries.map((s) => (
                    <tr key={s.sheet}>
                      <td className="py-2.5 px-5 font-medium text-[#23140A]">{s.sheet}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#4E2B16]">
                        {s.sampleSize}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#4E2B16] whitespace-nowrap">
                        {formatMoney(s.q1, currency)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs font-medium text-[#23140A] whitespace-nowrap">
                        {formatMoney(s.median, currency)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#4E2B16] whitespace-nowrap">
                        {formatMoney(s.q3, currency)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#4A2511] whitespace-nowrap">
                        {formatMoney(s.upperFence, currency)}
                      </td>
                      <td
                        className={`py-2.5 px-5 text-right font-mono tabular-nums text-xs font-semibold ${
                          s.outlierCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {s.outlierCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Filterable Findings Log */}
          <section className="v32-card rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-orange-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-bold text-[#23140A]">
                  Automated Reconciliation &amp; Anomaly Log
                </h2>
                <p className="text-xs text-[#4E2B16] mt-0.5">
                  {audit.checksPassed} of {audit.checksRun} automated integrity checks passed cleanly
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-orange-100/80 border border-orange-200/70 rounded-xl self-start">
                {(
                  [
                    ['ALL', `All (${audit.findings.length})`],
                    ['critical', `Critical (${audit.criticalCount})`],
                    ['warning', `Warning (${audit.warningCount})`],
                    ['info', `Review (${audit.infoCount})`],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSeverityFilter(k)}
                    className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      severityFilter === k
                        ? 'bg-white text-[#7C2D12] shadow-xs'
                        : 'text-[#4A2511] hover:text-[#23140A]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {filteredFindings.length > 0 ? (
              <div className="divide-y divide-orange-100/80">
                {filteredFindings.map((f) => (
                  <div
                    key={f.id}
                    className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-orange-50/60"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className={SEVERITY_STYLE[f.severity]}>
                          {SEVERITY_LABEL[f.severity]}
                        </span>
                        <span className="text-orange-500" aria-hidden="true">·</span>
                        <span className="text-[#4E2B16]">{f.category}</span>
                        <span className="text-orange-500" aria-hidden="true">·</span>
                        <span className="font-mono text-[#4A2511]">{f.reference}</span>
                        {f.metric && (
                          <>
                            <span className="text-orange-500" aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums font-medium text-[#23140A]">
                              {f.metric}
                            </span>
                          </>
                        )}
                      </div>
                      <div className="text-sm font-medium text-[#23140A]">{f.title}</div>
                      <p className="text-xs text-[#4E2B16] max-w-3xl leading-relaxed">{f.detail}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(f.sheet)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-orange-700 hover:text-orange-900 hover:underline whitespace-nowrap shrink-0 cursor-pointer self-start md:self-center"
                    >
                      Open sheet
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-10 text-center text-sm text-[#4E2B16] flex flex-col items-center gap-2">
                {severityFilter === 'ALL' ? (
                  <>
                    <CheckCircle2 className="w-6 h-6 text-emerald-600" />
                    <span className="font-medium text-[#23140A]">All automated ledger checks passed.</span>
                    <span className="text-xs text-[#4E2B16]">
                      No duplicate references, negative margins, or statistical outliers detected.
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-5 h-5 text-orange-400" />
                    <span>No findings in this severity level.</span>
                  </>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
