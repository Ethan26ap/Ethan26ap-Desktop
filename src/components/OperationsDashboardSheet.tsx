import React, { useMemo } from 'react';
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
import { AlertCircle, ArrowUpRight, Package, UserCheck, Users } from 'lucide-react';
import { buildCashRevenueLedger } from '../lib/cashRevenue';
import { estimateMonthlyPayroll, formatCompactMoney, formatMoney } from '../lib/formatters';
import type { SheetId, WorkbookData } from '../types/workbook';
import { SheetHeader, StatusText } from './FormPrimitives';

interface OperationsDashboardSheetProps {
  data: WorkbookData;
  onNavigate: (sheet: SheetId) => void;
}

const STOCK_COLORS = ['#16A34A', '#D97706', '#DC2626'];

export const OperationsDashboardSheet: React.FC<OperationsDashboardSheetProps> = ({
  data,
  onNavigate,
}) => {
  const { inventory, customers, sales, staff, profile } = data;
  const currency = profile?.currency || 'UGX';

  const stockHealth = useMemo(() => {
    const inStock = inventory.filter((i) => i.status === 'In Stock').length;
    const lowStock = inventory.filter((i) => i.status === 'Low Stock').length;
    const outStock = inventory.filter((i) => i.status === 'Out of Stock').length;
    return [
      { name: 'In Stock', value: inStock },
      { name: 'Low Stock', value: lowStock },
      { name: 'Out of Stock', value: outStock },
    ].filter((s) => s.value > 0);
  }, [inventory]);

  const reorderQueue = useMemo(
    () =>
      inventory
        .filter((i) => i.status === 'Low Stock' || i.status === 'Out of Stock')
        .sort((a, b) => a.quantity - b.quantity),
    [inventory]
  );

  const topCustomers = useMemo(() => {
    const ledger = buildCashRevenueLedger(data);
    const totals = new Map<string, number>();
    for (const ev of ledger.events) {
      const name = (ev.customerName || 'Walk-in Customer').trim();
      totals.set(name, (totals.get(name) || 0) + ev.revenue);
    }
    return Array.from(totals.entries())
      .filter(([, revenue]) => revenue > 0)
      .map(([name, revenue]) => ({
        name: name.length > 18 ? `${name.slice(0, 16)}…` : name,
        fullName: name,
        revenue: Math.round(revenue * 100) / 100,
      }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);
  }, [data]);

  const departmentStats = useMemo(() => {
    const map = new Map<string, { department: string; count: number; payroll: number }>();
    for (const st of staff) {
      if (!map.has(st.department)) {
        map.set(st.department, { department: st.department, count: 0, payroll: 0 });
      }
      const entry = map.get(st.department)!;
      entry.count += 1;
      if (st.status === 'Active') {
        entry.payroll += estimateMonthlyPayroll(st.payRate, st.payFrequency);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.payroll - a.payroll);
  }, [staff]);

  const segmentCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of customers) {
      map.set(c.segment, (map.get(c.segment) || 0) + 1);
    }
    return Array.from(map.entries()).map(([segment, count]) => ({ segment, count }));
  }, [customers]);

  const totalRetailPotential = inventory.reduce((sum, i) => sum + i.quantity * i.sellingPrice, 0);
  const totalCostBasis = inventory.reduce((sum, i) => sum + i.stockValue, 0);
  const activePayroll = staff
    .filter((s) => s.status === 'Active')
    .reduce((sum, s) => sum + estimateMonthlyPayroll(s.payRate, s.payFrequency), 0);

  return (
    <div className="space-y-6">
      <SheetHeader
        title="Operations & Growth Dashboard"
        description="Live visibility across inventory health, reorder alerts, top accounts, and team payroll by department."
        primaryActionLabel="Manage Inventory"
        onPrimaryAction={() => onNavigate('inventory')}
      />

      {/* Operations KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="text-left v32-kpi-card rounded-2xl p-5 cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#4E2B16]">
            <span>Stock Retail Potential</span>
            <Package className="w-4 h-4 text-orange-600" />
          </div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-[#23140A] mt-2">
            {formatMoney(totalRetailPotential, currency)}
          </div>
          <div className="text-xs text-[#4E2B16] mt-1.5 font-mono tabular-nums">
            Cost basis {formatCompactMoney(totalCostBasis, currency)}
          </div>
        </button>

        <div className="v32-kpi-card rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#4E2B16]">
            <span>Reorder Alerts</span>
            <AlertCircle
              className={`w-4 h-4 ${reorderQueue.length > 0 ? 'text-amber-600' : 'text-emerald-600'}`}
            />
          </div>
          <div
            className={`font-mono tabular-nums text-2xl font-semibold mt-2 ${
              reorderQueue.length > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {reorderQueue.length}
          </div>
          <div className="text-xs text-[#4E2B16] mt-1.5">
            {reorderQueue.length > 0 ? 'SKUs low or out of stock' : 'All items above reorder level'}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('customers')}
          className="text-left v32-kpi-card rounded-2xl p-5 cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#4E2B16]">
            <span>Client Accounts</span>
            <Users className="w-4 h-4 text-orange-600" />
          </div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-[#23140A] mt-2">
            {customers.length}
          </div>
          <div className="text-xs text-[#4E2B16] mt-1.5">
            {customers.filter((c) => c.status === 'Active').length} active ·{' '}
            {customers.filter((c) => c.status === 'Lead').length} leads
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('staff')}
          className="text-left v32-kpi-card rounded-2xl p-5 cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#4E2B16]">
            <span>Active Payroll / Mo</span>
            <UserCheck className="w-4 h-4 text-orange-600" />
          </div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-[#23140A] mt-2">
            {formatMoney(activePayroll, currency)}
          </div>
          <div className="text-xs text-[#4E2B16] mt-1.5">
            {staff.filter((s) => s.status === 'Active').length} active team members
          </div>
        </button>
      </section>

      {/* Top Customers + Stock Health */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 v32-card rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#23140A]">Top Accounts by Revenue</h2>
              <p className="text-xs text-[#4E2B16] mt-0.5">Highest value clients from your Sales sheet</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="text-xs font-semibold text-orange-700 hover:text-orange-900 hover:underline cursor-pointer"
            >
              Open Customers
            </button>
          </div>
          <div className="h-[240px] w-full">
            {topCustomers.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topCustomers} layout="vertical" margin={{ left: 10, right: 20 }}>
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
                    dataKey="name"
                    width={120}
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
                  <Bar dataKey="revenue" name="Total Sales" fill="#EA580C" radius={[0, 4, 4, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center border border-dashed border-orange-200 rounded-xl text-sm text-[#4E2B16]">
                Add sales invoices to rank your top customers.
              </div>
            )}
          </div>
        </div>

        <div className="xl:col-span-5 v32-card rounded-2xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h2 className="font-display text-base font-bold text-[#23140A]">Inventory Stock Health</h2>
              <p className="text-xs text-[#4E2B16] mt-0.5">SKU distribution by availability</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-orange-700 hover:text-orange-900 hover:underline cursor-pointer"
            >
              Inventory
            </button>
          </div>

          {stockHealth.length > 0 ? (
            <div className="flex-1 flex flex-col justify-center">
              <div className="h-[175px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={stockHealth}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={74}
                      paddingAngle={2}
                    >
                      {stockHealth.map((entry) => {
                        const colorIdx =
                          entry.name === 'In Stock' ? 0 : entry.name === 'Low Stock' ? 1 : 2;
                        return <Cell key={entry.name} fill={STOCK_COLORS[colorIdx]} />;
                      })}
                    </Pie>
                    <Tooltip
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
              <div className="flex items-center justify-center gap-5 text-xs text-[#3A1C0B] mt-2">
                {stockHealth.map((s) => {
                  const dot =
                    s.name === 'In Stock'
                      ? 'bg-emerald-600'
                      : s.name === 'Low Stock'
                        ? 'bg-amber-500'
                        : 'bg-red-600';
                  return (
                    <span key={s.name} className="inline-flex items-center gap-1.5 font-medium">
                      <span className={`w-2.5 h-2.5 rounded-sm ${dot}`} />
                      {s.name}: <span className="font-mono tabular-nums">{s.value}</span>
                    </span>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center border border-dashed border-orange-200 rounded-xl text-sm text-[#4E2B16] py-10">
              No inventory SKUs added yet.
            </div>
          )}
        </div>
      </section>

      {/* Reorder Queue & Workforce Breakdown */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-6 v32-card rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-orange-100 flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-bold text-[#23140A]">Reorder Action Queue</h2>
              <p className="text-xs text-[#4E2B16] mt-0.5">Items at or below reorder threshold</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-orange-700 hover:text-orange-900 hover:underline cursor-pointer"
            >
              Update stock
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {reorderQueue.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-orange-50/65 text-xs text-[#4A2511] border-b border-orange-200/75">
                  <tr>
                    <th className="py-2.5 px-5 font-semibold">SKU / Item</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Qty / Min</th>
                    <th className="py-2.5 px-5 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-orange-100/80">
                  {reorderQueue.map((item) => (
                    <tr key={item.id} className="hover:bg-orange-50/70">
                      <td className="py-2.5 px-5">
                        <div className="font-medium text-[#23140A]">{item.name}</div>
                        <div className="font-mono text-[11px] text-[#633A1E]">
                          {item.sku} {item.supplier ? `· ${item.supplier}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#4A2511]">
                        {item.quantity} / {item.reorderLevel}
                      </td>
                      <td className="py-2.5 px-5">
                        <StatusText status={item.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-sm text-[#4E2B16]">
              No reorder alerts right now. Stock levels look healthy.
            </div>
          )}
        </div>

        <div className="xl:col-span-6 v32-card rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-bold text-[#23140A]">Payroll by Department</h2>
              <p className="text-xs text-[#4E2B16] mt-0.5">Active monthly compensation breakdown</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('staff')}
              className="text-xs font-semibold text-orange-700 hover:text-orange-900 hover:underline cursor-pointer"
            >
              Team sheet
            </button>
          </div>
          {departmentStats.length > 0 ? (
            <div className="space-y-3.5">
              {departmentStats.map((d) => {
                const share = activePayroll > 0 ? (d.payroll / activePayroll) * 100 : 0;
                return (
                  <div key={d.department} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#23140A]">
                        {d.department}{' '}
                        <span className="text-[#633A1E] font-normal">({d.count})</span>
                      </span>
                      <span className="font-mono tabular-nums font-medium text-[#23140A]">
                        {formatMoney(d.payroll, currency)}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-orange-100/80 rounded-full overflow-hidden">
                      <div
                        className="h-full v32-glow-bar rounded-full"
                        style={{ width: `${Math.max(share, 4)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-[#4E2B16] border border-dashed border-orange-200 rounded-xl">
              No staff members recorded yet.
            </div>
          )}

          {segmentCounts.length > 0 && (
            <div className="pt-4 border-t border-orange-100">
              <div className="text-xs font-medium text-[#4E2B16] mb-2">Customer Segments</div>
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-[#3A1C0B]">
                {segmentCounts.map((seg) => (
                  <span key={seg.segment}>
                    {seg.segment}:{' '}
                    <span className="font-mono tabular-nums font-semibold text-[#23140A]">
                      {seg.count}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
