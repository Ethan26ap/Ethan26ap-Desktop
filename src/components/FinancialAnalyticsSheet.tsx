import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, Download, FileSpreadsheet, TrendingDown, TrendingUp } from 'lucide-react';
import { exportRowsToCSV, formatCompactMoney, formatMoney } from '../lib/formatters';
import { buildCashRevenueLedger } from '../lib/cashRevenue';
import {
  buildMonthlyPLSeries,
  computeFinancialRatios,
  computeOLSForecast,
  computeProfitBridge,
} from '../lib/ledgerAnalytics';
import type { SheetId, WorkbookData } from '../types/workbook';
import { SheetHeader } from './FormPrimitives';

interface FinancialAnalyticsSheetProps {
  data: WorkbookData;
  onNavigate: (sheet: SheetId) => void;
  onExportExcel: () => void;
}

type RangeKey = 'all' | '12m' | '6m' | '90d';

const PIE_COLORS = ['#C2410C', '#431407', '#EA580C', '#F59E0B', '#FDBA74', '#FED7AA'];

function withinRange(iso: string, range: RangeKey): boolean {
  if (range === 'all' || !iso) return true;
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return true;
  const now = new Date();
  const days = range === '90d' ? 90 : range === '6m' ? 183 : 365;
  const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  return d >= cutoff;
}

export const FinancialAnalyticsSheet: React.FC<FinancialAnalyticsSheetProps> = ({
  data,
  onNavigate,
  onExportExcel,
}) => {
  const [range, setRange] = useState<RangeKey>('all');
  const [selectedMetric, setSelectedMetric] = useState<'net' | 'revenue' | 'expenses'>('net');
  const [showForecast, setShowForecast] = useState(true);
  const currency = data.profile?.currency || 'UGX';

  const filteredSales = useMemo(
    () => data.sales.filter((s) => withinRange(s.date, range)),
    [data.sales, range]
  );
  const filteredExpenses = useMemo(
    () => data.expenses.filter((e) => withinRange(e.date, range)),
    [data.expenses, range]
  );

  const rangeStartDate = useMemo(() => {
    if (range === 'all') return undefined;
    const now = new Date();
    const days = range === '90d' ? 90 : range === '6m' ? 183 : 365;
    const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    return cutoff.toISOString().slice(0, 10);
  }, [range]);

  const ratios = useMemo(
    () =>
      computeFinancialRatios(
        data,
        data.sales,
        filteredExpenses,
        rangeStartDate ? { startDate: rangeStartDate } : undefined
      ),
    [data, filteredExpenses, rangeStartDate]
  );

  const bridgeSteps = useMemo(() => computeProfitBridge(ratios), [ratios]);

  const monthlyPL = useMemo(
    () =>
      buildMonthlyPLSeries(data.sales, filteredExpenses, data.inventory, data.purchases, {
        posReceipts: data.posReceipts,
        posAccounts: data.posAccounts,
        customerCredits: data.customerCredits,
        startDate: rangeStartDate,
      }),
    [data.sales, filteredExpenses, data.inventory, data.purchases, data.posReceipts, data.posAccounts, data.customerCredits, rangeStartDate]
  );

  const forecast = useMemo(() => computeOLSForecast(monthlyPL, 3), [monthlyPL]);

  const chartData = showForecast && monthlyPL.length >= 2 ? forecast.points : monthlyPL;

  const cashLedger = useMemo(() => buildCashRevenueLedger(data), [data]);

  const filteredCashEvents = useMemo(() => {
    if (!rangeStartDate) return cashLedger.events;
    return cashLedger.events.filter((ev) => ev.date >= rangeStartDate);
  }, [cashLedger, rangeStartDate]);

  const saleById = useMemo(() => {
    const map = new Map<string, typeof data.sales[number]>();
    for (const s of data.sales) {
      map.set(s.id, s);
    }
    return map;
  }, [data.sales]);

  const acctById = useMemo(() => {
    return (data.posAccounts || []).map((a) => ({
      id: a.id,
      method: a.account || 'Cash',
    }));
  }, [data.posAccounts]);

  const revenueByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const ev of filteredCashEvents) {
      const linked = ev.saleId ? saleById.get(ev.saleId) : undefined;
      const cat = linked?.category || 'General';
      map.set(cat, (map.get(cat) || 0) + ev.revenue);
    }
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 }))
      .filter((row) => Math.abs(row.value) > 0.009)
      .sort((a, b) => b.value - a.value);
  }, [filteredCashEvents, saleById]);

  const paymentMix = useMemo(() => {
    const map = new Map<string, number>();
    for (const ev of filteredCashEvents) {
      const linked = ev.saleId ? saleById.get(ev.saleId) : undefined;
      let acctMethod: string | undefined;
      if (ev.id.startsWith('rep-') || ev.id.startsWith('rf-')) {
        const rest = ev.id.startsWith('rep-') ? ev.id.slice(4) : ev.id.slice(3);
        const matched = acctById.find((a) => rest === `${a.id}-unlinked` || rest.startsWith(`${a.id}-`));
        acctMethod = matched?.method;
      }
      const method = acctMethod || linked?.paymentMethod || 'Cash';
      map.set(method, (map.get(method) || 0) + ev.revenue);
    }
    return Array.from(map.entries())
      .map(([method, total]) => ({ method, total: Math.round(total * 100) / 100 }))
      .filter((row) => Math.abs(row.total) > 0.009)
      .sort((a, b) => b.total - a.total);
  }, [filteredCashEvents, saleById, acctById]);

  const statusRows = [
    { label: 'Received Revenue (Cash Basis)', amount: ratios.revenue, tone: 'bg-emerald-600', textTone: 'text-emerald-700' },
    { label: 'Credit Given (at Sale)', amount: ratios.creditGiven, tone: 'bg-amber-500', textTone: 'text-amber-700' },
    { label: 'Outstanding Debts', amount: ratios.outstandingDebts, tone: 'bg-red-600', textTone: 'text-red-700' },
    ...(ratios.writtenOffDebts > 0.01
      ? [{ label: 'Written-Off Debts', amount: ratios.writtenOffDebts, tone: 'bg-stone-500', textTone: 'text-stone-700' }]
      : []),
  ];

  const handleExportPLCSV = () => {
    exportRowsToCSV(
      'monthly-profit-loss-statement',
      [
        { key: 'month', label: 'Month' },
        { key: 'revenue', label: 'Revenue' },
        { key: 'cogs', label: 'COGS' },
        { key: 'grossProfit', label: 'Gross Profit' },
        { key: 'expenses', label: 'Operating Expenses' },
        { key: 'net', label: 'Net Profit' },
        { key: 'margin', label: 'Net Margin %' },
        { key: 'cumulative', label: 'Cumulative Net' },
      ],
      monthlyPL.map((row) => ({
        month: row.month,
        revenue: Math.round(row.revenue),
        cogs: Math.round(row.cogs),
        grossProfit: Math.round(row.grossProfit),
        expenses: Math.round(row.expenses),
        net: Math.round(row.net),
        margin: row.margin.toFixed(1),
        cumulative: Math.round(row.cumulative),
      }))
    );
  };

  return (
    <div className="space-y-6">
      <SheetHeader
        title="Financial Analytics"
        description="Profit & loss waterfall, financial ratios, OLS trend forecasting, revenue mix, and receivables health."
        secondaryAction={
          <div className="v22-glass-tab flex items-center gap-1 p-1 rounded-xl">
            {(
              [
                ['all', 'All Time'],
                ['12m', '12M'],
                ['6m', '6M'],
                ['90d', '90D'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setRange(k)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  range === k
                    ? 'bg-white text-[#7C2D12] shadow-xs'
                    : 'text-[#4A2511] hover:text-[#23140A]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        }
        primaryActionLabel="Export Excel"
        onPrimaryAction={onExportExcel}
      />

      {/* Primary KPI Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="v32-kpi-card rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#4E2B16]">
            <span>Net Profit (Rev − COGS − Exp)</span>
            {ratios.netProfit >= 0 ? (
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            ) : (
              <TrendingDown className="w-4 h-4 text-red-600" />
            )}
          </div>
          <div
            className={`font-mono tabular-nums text-2xl font-semibold mt-2 ${
              ratios.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatMoney(ratios.netProfit, currency)}
          </div>
          <div className="text-xs text-[#4E2B16] mt-1.5 font-mono tabular-nums">
            Net margin {ratios.netMarginPct.toFixed(1)}% · Gross {ratios.grossMarginPct.toFixed(1)}%
          </div>
        </div>

        <div className="v32-kpi-card rounded-2xl p-5">
          <div className="text-xs font-medium text-[#4E2B16]">Gross Profit</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-[#23140A] mt-2">
            {formatMoney(ratios.grossProfit, currency)}
          </div>
          <div className="text-xs text-[#4E2B16] mt-1.5 font-mono tabular-nums">
            Rev {formatCompactMoney(ratios.revenue, currency)} − COGS {formatCompactMoney(ratios.cogs, currency)}
          </div>
        </div>

        <div className="v32-kpi-card rounded-2xl p-5">
          <div className="text-xs font-medium text-[#4E2B16]">Collection Rate &amp; DSO</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-[#23140A] mt-2">
            {ratios.collectionRatePct.toFixed(1)}%
          </div>
          <div className="text-xs text-[#4E2B16] mt-1.5 font-mono tabular-nums">
            DSO {ratios.dsoDays !== null ? `${Math.round(ratios.dsoDays)} days` : '—'} · Avg inv {formatCompactMoney(ratios.avgInvoice, currency)}
          </div>
        </div>

        <div className="v32-kpi-card rounded-2xl p-5">
          <div className="text-xs font-medium text-[#4E2B16]">Operating Efficiency</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-[#23140A] mt-2">
            {ratios.opexRatioPct.toFixed(1)}%
            <span className="text-xs font-normal text-[#4E2B16] ml-1.5">OpEx / Rev</span>
          </div>
          <div className="text-xs text-[#4E2B16] mt-1.5 font-mono tabular-nums">
            Inv. turnover {ratios.inventoryTurnover !== null ? `${ratios.inventoryTurnover.toFixed(1)}×/yr` : '—'} · Tax {formatCompactMoney(ratios.taxCollected, currency)}
          </div>
        </div>
      </section>

      {/* P&L Waterfall Bridge + Revenue Mix */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 v32-card rounded-2xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="font-display text-base font-bold text-[#23140A]">
                Profit &amp; Loss Bridge (Waterfall)
              </h2>
              <p className="text-xs text-[#4E2B16] mt-0.5">
                How Sales Revenue flows through COGS and operating expenses to Net Profit
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="text-xs font-semibold text-orange-700 hover:text-orange-900 hover:underline whitespace-nowrap shrink-0 cursor-pointer self-start"
            >
              Open Audit &amp; Forecasting
            </button>
          </div>
          <div className="h-[260px] w-full">
            {ratios.revenue > 0 || ratios.expenses > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bridgeSteps} barSize={52}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#FFEDD5" />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: '#3A1C0B', fontSize: 12 }}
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
                    formatter={(_val, _name, item) => {
                      const payload = item?.payload as { displayValue?: number } | undefined;
                      return [formatMoney(payload?.displayValue ?? 0, currency), 'Amount'];
                    }}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid rgba(234, 88, 12, 0.25)',
                      boxShadow: '0 14px 32px -12px rgba(154, 52, 18, 0.28)',
                      color: '#23140A',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="base" stackId="wf" fill="transparent" isAnimationActive={false} />
                  <Bar dataKey="value" stackId="wf" radius={[4, 4, 0, 0]}>
                    {bridgeSteps.map((step) => (
                      <Cell key={step.name} fill={step.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center border border-dashed border-orange-200 rounded-xl text-sm text-[#4E2B16]">
                Add sales and expenses to render the profit bridge.
              </div>
            )}
          </div>
        </div>

        <div className="xl:col-span-4 v32-card rounded-2xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#23140A]">Revenue by Category</h2>
              <p className="text-xs text-[#4E2B16] mt-0.5">Share of total sales</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="text-xs font-semibold text-orange-700 hover:text-orange-900 hover:underline cursor-pointer"
            >
              Sales sheet
            </button>
          </div>
          {revenueByCategory.length > 0 ? (
            <>
              <div className="h-[175px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={revenueByCategory}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={74}
                      paddingAngle={2}
                    >
                      {revenueByCategory.map((entry, idx) => (
                        <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val) => formatMoney(Number(val), currency)}
                      contentStyle={{
                        borderRadius: '10px',
                        border: '1px solid rgba(234, 88, 12, 0.25)',
                        boxShadow: '0 14px 32px -12px rgba(154, 52, 18, 0.28)',
                        color: '#23140A',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 space-y-2">
                {revenueByCategory.slice(0, 4).map((item, idx) => (
                  <div key={item.name} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-[#3A1C0B] truncate">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                      />
                      <span className="truncate">{item.name}</span>
                    </span>
                    <span className="font-mono tabular-nums font-medium text-[#23140A] shrink-0 ml-2">
                      {formatCompactMoney(item.value, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center border border-dashed border-orange-200 rounded-xl text-sm text-[#4E2B16] py-10">
              No category data yet.
            </div>
          )}
        </div>
      </section>

      {/* Interactive Trend & OLS Forecast Chart */}
      <section className="v32-card rounded-2xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="font-display text-base font-bold text-[#23140A]">
              Performance Trend &amp; Linear Forecast
            </h2>
            <p className="text-xs text-[#4E2B16] mt-0.5">
              {selectedMetric === 'revenue' && forecast.revenueModel
                ? `OLS fit R² = ${forecast.revenueModel.rSquared.toFixed(2)} · Slope ${forecast.revenueModel.slope >= 0 ? '+' : ''}${formatCompactMoney(forecast.revenueModel.slope, currency)}/mo`
                : 'Toggle metrics and 3-month OLS projection (* denotes forecast months)'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {monthlyPL.length >= 2 && (
              <button
                type="button"
                onClick={() => setShowForecast((v) => !v)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  showForecast
                    ? 'v32-btn-dark text-white border border-transparent'
                    : 'bg-white text-[#4A2511] border border-orange-200/80 hover:bg-orange-50'
                }`}
              >
                {showForecast ? 'Forecast On (+3M)' : 'Show +3M Forecast'}
              </button>
            )}
            <div className="flex items-center gap-1 p-1 bg-orange-100/80 border border-orange-200/70 rounded-xl">
              {(
                [
                  ['net', 'Cumulative Net'],
                  ['revenue', 'Revenue'],
                  ['expenses', 'Expenses'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedMetric(key)}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    selectedMetric === key
                      ? 'bg-white text-[#7C2D12] shadow-xs'
                      : 'text-[#4A2511] hover:text-[#23140A]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="h-[270px] w-full">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData}>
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
                <Bar
                  dataKey={
                    selectedMetric === 'net'
                      ? 'cumulative'
                      : selectedMetric === 'revenue'
                        ? 'revenue'
                        : 'expenses'
                  }
                  name={
                    selectedMetric === 'net'
                      ? 'Cumulative Net Profit'
                      : selectedMetric === 'revenue'
                        ? 'Revenue'
                        : 'Expenses'
                  }
                  radius={[4, 4, 0, 0]}
                  maxBarSize={42}
                >
                  {chartData.map((pt) => {
                    const isFc = Boolean((pt as { isForecast?: boolean }).isForecast);
                    const base = selectedMetric === 'expenses' ? '#7C2D12' : '#EA580C';
                    return (
                      <Cell
                        key={pt.sortKey}
                        fill={isFc ? '#FDBA74' : base}
                        fillOpacity={isFc ? 0.65 : 1}
                      />
                    );
                  })}
                </Bar>
                {selectedMetric === 'revenue' && monthlyPL.length >= 2 && (
                  <Line
                    type="monotone"
                    dataKey="revenueTrend"
                    name="OLS Trend"
                    stroke="#431407"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={false}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex flex-col items-center justify-center border border-dashed border-orange-200 rounded-xl text-sm text-[#4E2B16] gap-3">
              <span>No transactions in this timeframe yet.</span>
              <button
                type="button"
                onClick={() => onNavigate('sales')}
                className="v32-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Add Sales Data
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Receivables Status & Payment Channels */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-5 v32-card rounded-2xl p-6">
          <h2 className="font-display text-base font-bold text-[#23140A]">Invoice Status Health</h2>
          <p className="text-xs text-[#4E2B16] mt-0.5 mb-5">Collected vs. outstanding receivables</p>
          <div className="space-y-4">
            {statusRows.map((row) => {
              const base = Math.max(ratios.fullSalesValue, ratios.revenue, ratios.outstandingDebts, 0);
              const pct = base > 0 ? Math.min(100, (row.amount / base) * 100) : 0;
              return (
                <div key={row.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className={`font-semibold ${row.textTone}`}>{row.label}</span>
                    <span className="font-mono tabular-nums text-[#23140A]">
                      {formatMoney(row.amount, currency)}
                      <span className="text-xs text-[#633A1E] ml-1.5">{pct.toFixed(0)}%</span>
                    </span>
                  </div>
                  <div className="h-2 w-full bg-orange-100/80 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${row.tone}`}
                      style={{ width: `${Math.max(pct, row.amount > 0 ? 3 : 0)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="mt-6 inline-flex items-center gap-1.5 text-xs font-semibold text-orange-700 hover:text-orange-900 hover:underline cursor-pointer"
          >
            Review open invoices
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="xl:col-span-7 v32-card rounded-2xl p-6">
          <h2 className="font-display text-base font-bold text-[#23140A]">Payment Channel Mix</h2>
          <p className="text-xs text-[#4E2B16] mt-0.5 mb-4">Revenue volume by payment method</p>
          <div className="h-[210px] w-full">
            {paymentMix.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={paymentMix} layout="vertical" margin={{ left: 10, right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#FFEDD5" />
                  <XAxis
                    type="number"
                    tickFormatter={(v) => formatCompactMoney(Number(v), currency)}
                    tick={{ fill: '#4E2B16', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="method"
                    width={106}
                    tick={{ fill: '#3A1C0B', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val) => formatMoney(Number(val), currency)}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid rgba(234, 88, 12, 0.25)',
                      boxShadow: '0 14px 32px -12px rgba(154, 52, 18, 0.28)',
                      color: '#23140A',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="total" name="Revenue" fill="#C2410C" radius={[0, 4, 4, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center border border-dashed border-orange-200 rounded-xl text-sm text-[#4E2B16]">
                No payment method records yet.
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Monthly P&L Summary Table */}
      <section className="v32-card rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-orange-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-bold text-[#23140A]">
              Monthly Profit &amp; Loss Statement
            </h2>
            <p className="text-xs text-[#4E2B16] mt-0.5">
              Gross Profit = Revenue − COGS · Net Profit = Revenue − COGS − Operating Expenses
            </p>
          </div>
          {monthlyPL.length > 0 && (
            <button
              type="button"
              onClick={handleExportPLCSV}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-orange-200/80 bg-white hover:bg-orange-50 text-[#4A2511] hover:text-[#23140A] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-orange-600" />
              Export P&amp;L CSV
            </button>
          )}
        </div>
        {monthlyPL.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-orange-50/65 text-xs text-[#4A2511] border-b border-orange-200/75">
                <tr>
                  <th className="py-2.5 px-6 font-semibold">Month</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Revenue</th>
                  <th className="py-2.5 px-4 font-semibold text-right">COGS</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Gross Profit</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Expenses</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Net Profit</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Margin</th>
                  <th className="py-2.5 px-6 font-semibold text-right">Cumulative</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-orange-100/80">
                {monthlyPL.map((row) => (
                  <tr key={row.sortKey} className="hover:bg-orange-50/70">
                    <td className="py-2.5 px-6 font-medium text-[#23140A]">{row.month}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#23140A] whitespace-nowrap">
                      {formatMoney(row.revenue, currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#4E2B16] whitespace-nowrap">
                      {formatMoney(row.cogs, currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#23140A] whitespace-nowrap">
                      {formatMoney(row.grossProfit, currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#4E2B16] whitespace-nowrap">
                      {formatMoney(row.expenses, currency)}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                        row.net >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatMoney(row.net, currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#4E2B16] whitespace-nowrap">
                      {row.margin.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-6 text-right font-mono tabular-nums font-medium text-[#23140A] whitespace-nowrap">
                      {formatMoney(row.cumulative, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-orange-50/75 border-t border-orange-200/75 font-semibold">
                <tr>
                  <td className="py-2.5 px-6 text-[#23140A]">Total</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#23140A] whitespace-nowrap">
                    {formatMoney(ratios.revenue, currency)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#4A2511] whitespace-nowrap">
                    {formatMoney(ratios.cogs, currency)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#23140A] whitespace-nowrap">
                    {formatMoney(ratios.grossProfit, currency)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#4A2511] whitespace-nowrap">
                    {formatMoney(ratios.expenses, currency)}
                  </td>
                  <td
                    className={`py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                      ratios.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatMoney(ratios.netProfit, currency)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#4A2511] whitespace-nowrap">
                    {ratios.netMarginPct.toFixed(1)}%
                  </td>
                  <td className="py-2.5 px-6 text-right font-mono tabular-nums text-[#23140A] whitespace-nowrap">
                    {formatMoney(ratios.netProfit, currency)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="p-8 text-center text-sm text-[#4E2B16]">
            Add sales and expenses entries to generate your monthly P&amp;L table.
          </div>
        )}
      </section>
    </div>
  );
};
