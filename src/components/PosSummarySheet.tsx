import React, { useMemo } from 'react';
import { Printer } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { buildCashRevenueLedger } from '../lib/cashRevenue';
import {
  accountEmoji,
  formatAmountUG,
  paymentEmoji,
  POS_ACCOUNTS,
} from '../lib/ugandaPos';
import type { CurrencyCode, WorkbookData } from '../types/workbook';

interface PosSummarySheetProps {
  data: WorkbookData;
  currency: CurrencyCode;
}

const CHANNEL_COLORS: Record<string, string> = {
  Cash: '#166534',
  'MTN MoMo': '#D97706',
  'Airtel Money': '#BE123C',
  'Bank Transfer': '#0F766E',
  Split: '#475569',
};

export const PosSummarySheet: React.FC<PosSummarySheetProps> = ({ data, currency }) => {
  const { posReceipts, posAccounts, inventory, purchases, expenses, sales, posUsers } = data;

  const summary = useMemo(() => {
    const activeReceipts = posReceipts.filter((r) => r.status !== 'Refunded' && r.status !== 'Voided');
    const cashLedger = buildCashRevenueLedger(data);
    const posRevenue = activeReceipts.reduce((s, r) => {
      // Cash received on POS receipt (exclude unpaid credit balance until repaid)
      const total = Math.max(0, Number(r.total) || 0);
      const bal = typeof r.balanceDue === 'number' && Number.isFinite(r.balanceDue)
        ? Math.max(0, Math.min(r.balanceDue, total))
        : r.paymentMethod === 'Credit' && r.status === 'Pending'
          ? total
          : 0;
      return s + Math.max(0, total - bal);
    }, 0);
    const cashRevenueTotal = cashLedger.totalCashRevenue;
    const totalCOGS = cashLedger.totalRecognizedCogs;
    const totalVat = activeReceipts.reduce((s, r) => s + r.vatAmount, 0);
    const totalDiscounts = activeReceipts.reduce((s, r) => s + r.discount, 0);
    const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
    const fiscalizedCount = activeReceipts.filter((r) => r.efrisStatus === 'Fiscalized').length;
    const lowStockCount = inventory.filter((i) => i.status === 'Low Stock' || i.status === 'Out of Stock').length;
    const stockValuation = inventory.reduce((s, i) => s + i.stockValue, 0);

    const byChannelMap = new Map<string, number>();
    for (const r of activeReceipts) {
      const total = Math.max(0, Number(r.total) || 0);
      const bal = typeof r.balanceDue === 'number' && Number.isFinite(r.balanceDue)
        ? Math.max(0, Math.min(r.balanceDue, total))
        : r.paymentMethod === 'Credit' && r.status === 'Pending'
          ? total
          : 0;
      const paidOnReceipt = Math.max(0, total - bal);
      if (paidOnReceipt > 0) {
        byChannelMap.set(r.paymentMethod, (byChannelMap.get(r.paymentMethod) || 0) + paidOnReceipt);
      }
    }
    const channelData = Array.from(byChannelMap.entries()).map(([name, value]) => ({
      name,
      value,
      color: CHANNEL_COLORS[name] || '#334155',
    }));

    const byDayMap = new Map<string, number>();
    for (const ev of cashLedger.events) {
      if (!ev.date) continue;
      byDayMap.set(ev.date, (byDayMap.get(ev.date) || 0) + ev.revenue);
    }
    const dailyData = Array.from(byDayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-10)
      .map(([date, revenue]) => ({ date: date.slice(5), revenue }));

    const byCashierMap = new Map<string, { receipts: number; revenue: number; vat: number }>();
    for (const r of activeReceipts) {
      const entry = byCashierMap.get(r.cashierName) || { receipts: 0, revenue: 0, vat: 0 };
      const total = Math.max(0, Number(r.total) || 0);
      const bal = typeof r.balanceDue === 'number' && Number.isFinite(r.balanceDue)
        ? Math.max(0, Math.min(r.balanceDue, total))
        : r.paymentMethod === 'Credit' && r.status === 'Pending'
          ? total
          : 0;
      entry.receipts += 1;
      entry.revenue += Math.max(0, total - bal);
      entry.vat += r.vatAmount;
      byCashierMap.set(r.cashierName, entry);
    }
    const cashierRows = Array.from(byCashierMap.entries())
      .map(([name, stats]) => ({ name, ...stats }))
      .sort((a, b) => b.revenue - a.revenue);

    const walletBalances = POS_ACCOUNTS.map((acc) => {
      const net = posAccounts
        .filter((e) => e.account === acc.name)
        .reduce((s, e) => s + (e.direction === 'In' ? e.amount : -e.amount), 0);
      return { ...acc, balance: net };
    });
    const totalWalletBalance = walletBalances.reduce((s, w) => s + w.balance, 0);

    return {
      activeCount: activeReceipts.length,
      refundedCount: posReceipts.filter((r) => r.status === 'Refunded').length,
      posRevenue,
      cashRevenueTotal,
      creditGiven: cashLedger.totalCreditGiven,
      outstandingDebts: cashLedger.totalOutstandingDebts,
      debtRepayments: cashLedger.totalDebtRepayments,
      totalVat,
      totalDiscounts,
      totalExpenses,
      totalCOGS,
      fiscalizedCount,
      lowStockCount,
      stockValuation,
      channelData,
      dailyData,
      cashierRows,
      walletBalances,
      totalWalletBalance,
      grossProfitEstimate: cashRevenueTotal - totalCOGS,
      netProfitEstimate: cashRevenueTotal - totalCOGS - totalExpenses,
    };
  }, [data, posReceipts, posAccounts, inventory, expenses]);

  return (
    <div className="space-y-5">
      <div className="v22-glass-bar flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 rounded-2xl print:bg-white print:border-0 print:shadow-none print:px-0 print:py-0 print:mb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#1C0E05]">
            📊 Comprehensive POS Summary &amp; Z-Report 🇺🇬
          </h1>
          <p className="text-sm text-[#4E2B16] mt-0.5">
            {data.profile?.businessName || 'Ethan Grain & Produce Store'} · Combined view of POS receipts, EFRIS VAT, Mobile Money wallets, stock &amp; operators.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold cursor-pointer shrink-0 print:hidden"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>Print Z-Report</span>
        </button>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-[#4E2B16]">🛒 POS Cash Revenue Received</div>
          <div className="font-mono text-2xl font-bold text-[#14532D] tabular-nums mt-1.5">
            {formatAmountUG(summary.posRevenue, currency)}
          </div>
          <div className="text-[11px] text-[#4E2B16] mt-1 tabular-nums">
            {summary.activeCount} active · {summary.refundedCount} refunded{summary.debtRepayments > 0 ? ` · +${formatAmountUG(summary.debtRepayments, currency)} debt paid` : ''}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-[#4E2B16]">🧾 URA EFRIS VAT Collected</div>
          <div className="font-mono text-2xl font-bold text-[#1C0E05] tabular-nums mt-1.5">
            {formatAmountUG(summary.totalVat, currency)}
          </div>
          <div className="text-[11px] text-[#4E2B16] mt-1 tabular-nums">
            {summary.fiscalizedCount} fiscalized receipts
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-[#4E2B16]">🏦 Combined Wallet Liquidity</div>
          <div className="font-mono text-2xl font-bold text-teal-800 tabular-nums mt-1.5">
            {formatAmountUG(summary.totalWalletBalance, currency)}
          </div>
          <div className="text-[11px] text-[#4E2B16] mt-1">
            Cash + MTN MoMo + Airtel + Bank
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-[#4E2B16]">📈 Total Workbook Profit (Cash Basis)</div>
          <div
            className={`font-mono text-2xl font-bold tabular-nums mt-1.5 ${
              summary.netProfitEstimate >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatAmountUG(summary.netProfitEstimate, currency)}
          </div>
          <div className="text-[11px] text-[#4E2B16] mt-1 tabular-nums">
            Gross Profit {formatAmountUG(summary.grossProfitEstimate, currency)} · Exp {formatAmountUG(summary.totalExpenses, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-[#4E2B16]">📒 Credit Given / Outstanding Debts</div>
          <div className="font-mono text-lg font-bold text-amber-700 tabular-nums mt-1.5">
            {formatAmountUG(summary.outstandingDebts, currency)}
            <span className="text-xs font-normal text-[#4E2B16] ml-1">owed</span>
          </div>
          <div className="text-[11px] text-[#4E2B16] mt-1 tabular-nums">
            Credit given: {formatAmountUG(summary.creditGiven, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-[#4E2B16]">📦 Inventory Stock Value</div>
          <div className="font-mono text-2xl font-bold text-[#1C0E05] tabular-nums mt-1.5">
            {formatAmountUG(summary.stockValuation, currency)}
          </div>
          <div className="text-[11px] text-amber-700 mt-1 tabular-nums">
            {summary.lowStockCount} item{summary.lowStockCount === 1 ? '' : 's'} low or out of stock
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-[#4E2B16]">👥 Active POS Operators</div>
          <div className="font-mono text-2xl font-bold text-[#1C0E05] tabular-nums mt-1.5">
            {posUsers.filter((u) => u.status === 'Active').length}
          </div>
          <div className="text-[11px] text-[#4E2B16] mt-1 tabular-nums">
            Discounts granted: {formatAmountUG(summary.totalDiscounts, currency)}
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="font-display text-base font-bold text-[#1C0E05] mb-4">
            📱 Payment Channel Split
          </h2>
          {summary.channelData.length === 0 ? (
            <div className="h-[240px] flex items-center justify-center text-xs text-[#633A1E]">
              Complete a POS checkout to see Cash vs MTN MoMo vs Airtel Money breakdown.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={summary.channelData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {summary.channelData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: unknown) => formatAmountUG(Number(val) || 0, currency)}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2.5 text-xs">
                {summary.channelData.map((ch) => (
                  <div key={ch.name} className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: ch.color }}
                      />
                      <span className="truncate font-medium text-[#2E170A]">
                        {paymentEmoji(ch.name)} {ch.name}
                      </span>
                    </div>
                    <span className="font-mono font-semibold tabular-nums text-[#1C0E05] shrink-0">
                      {formatAmountUG(ch.value, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="font-display text-base font-bold text-[#1C0E05] mb-4">
            📈 Daily Counter Revenue Trend
          </h2>
          {summary.dailyData.length === 0 ? (
            <div className="h-[240px] flex items-center justify-center text-xs text-[#633A1E]">
              No daily POS receipts recorded yet.
            </div>
          ) : (
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.dailyData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} width={64} />
                  <Tooltip
                    formatter={(val: unknown) => formatAmountUG(Number(val) || 0, currency)}
                  />
                  <Bar dataKey="revenue" fill="#166534" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Wallets & Cashier Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-bold text-[#1C0E05]">
            🏦 Account &amp; Mobile Money Balances
          </div>
          <div className="divide-y divide-slate-100">
            {summary.walletBalances.map((w) => (
              <div key={w.name} className="px-5 py-3 flex items-center justify-between text-xs">
                <div>
                  <div className="font-semibold text-[#1C0E05]">
                    {accountEmoji(w.name)} {w.name}
                  </div>
                  <div className="text-[11px] text-[#4E2B16]">{w.subtitle}</div>
                </div>
                <div className="font-mono font-bold tabular-nums text-[#14532D]">
                  {formatAmountUG(w.balance, currency)}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-bold text-[#1C0E05]">
            👥 Cashier Performance Breakdown
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[#3E200F]">
                  <th className="py-2.5 px-4 font-semibold">Operator</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Receipts</th>
                  <th className="py-2.5 px-4 font-semibold text-right">VAT</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.cashierRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-[#633A1E]">
                      Operator totals appear here after POS sales are completed.
                    </td>
                  </tr>
                ) : (
                  summary.cashierRows.map((c) => (
                    <tr key={c.name}>
                      <td className="py-2.5 px-4 font-semibold text-[#1C0E05]">{c.name}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{c.receipts}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatAmountUG(c.vat, currency)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-[#14532D]">
                        {formatAmountUG(c.revenue, currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
