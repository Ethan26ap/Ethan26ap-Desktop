import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  buildItemStockSalesSummary,
  exportRowsToCSV,
  formatMoney,
} from '../lib/formatters';
import type { CurrencyCode, InventoryItem, SaleRecord } from '../types/workbook';
import { StatusText } from './FormPrimitives';

interface ItemStockSalesSummaryProps {
  inventory: InventoryItem[];
  sales: SaleRecord[];
  currency: CurrencyCode;
  filenamePrefix: string;
}

type SummaryFilter = 'All' | 'Sold Only' | 'Low / Out';

export const ItemStockSalesSummary: React.FC<ItemStockSalesSummaryProps> = ({
  inventory,
  sales,
  currency,
  filenamePrefix,
}) => {
  const [filter, setFilter] = useState<SummaryFilter>('All');

  const allRows = useMemo(
    () => buildItemStockSalesSummary(inventory, sales),
    [inventory, sales]
  );

  const rows = useMemo(() => {
    if (filter === 'Sold Only') return allRows.filter((r) => r.qtySold > 0);
    if (filter === 'Low / Out') {
      return allRows.filter(
        (r) => r.inInventory && (r.status === 'Low Stock' || r.status === 'Out of Stock')
      );
    }
    return allRows;
  }, [allRows, filter]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        qtyStocked: Math.round((acc.qtyStocked + r.qtyStocked) * 100) / 100,
        qtySold: Math.round((acc.qtySold + r.qtySold) * 100) / 100,
        qtyLeft: Math.round((acc.qtyLeft + (r.qtyLeft ?? 0)) * 100) / 100,
        salesRevenue: Math.round((acc.salesRevenue + r.salesRevenue) * 100) / 100,
      }),
      { qtyStocked: 0, qtySold: 0, qtyLeft: 0, salesRevenue: 0 }
    );
  }, [rows]);

  if (allRows.length === 0) return null;

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-sm font-bold text-[#1C0E05]">
            Item Summary — Quantity Sold &amp; Left in Stock
          </h2>
          <p className="text-xs text-[#4E2B16] mt-0.5">
            Left in stock = Quantity stocked (Inventory) minus quantity sold (Sales). Automatically refunds and recalculates when a sale or URA EFRIS invoice is deleted or voided.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
            {(['All', 'Sold Only', 'Low / Out'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                  filter === tab
                    ? 'bg-white text-[#1C0E05] shadow-sm'
                    : 'text-[#3E200F] hover:text-[#1C0E05]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              exportRowsToCSV(
                filenamePrefix,
                [
                  { key: 'sku', label: 'SKU' },
                  { key: 'itemName', label: 'Item' },
                  { key: 'category', label: 'Category' },
                  { key: 'unit', label: 'Unit' },
                  { key: 'qtyStocked', label: 'Qty Stocked' },
                  { key: 'qtySold', label: 'Qty Sold' },
                  { key: 'qtyLeft', label: 'Left in Stock' },
                  { key: 'salesRevenue', label: 'Sales Revenue' },
                  { key: 'status', label: 'Status' },
                ],
                rows.map((r) => ({
                  ...r,
                  qtyStocked: r.inInventory ? r.qtyStocked : '',
                  qtyLeft: r.qtyLeft === null ? '' : r.qtyLeft,
                }))
              )
            }
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-medium text-[#2E170A] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        {rows.length > 0 ? (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-[#4E2B16] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium whitespace-nowrap">SKU</th>
                <th className="py-2.5 px-4 font-medium">Item</th>
                <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Qty Stocked</th>
                <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Qty Sold</th>
                <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Left in Stock</th>
                <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Sales Revenue</th>
                <th className="py-2.5 px-4 font-medium whitespace-nowrap">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row.key} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-2.5 px-4 font-mono text-xs font-medium text-[#1C0E05] whitespace-nowrap">
                    {row.sku}
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="text-[#1C0E05] font-medium">{row.itemName}</div>
                    {row.category && (
                      <div className="text-[11px] text-[#633A1E]">{row.category}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#2E170A] whitespace-nowrap">
                    {row.inInventory ? (
                      <>
                        {row.qtyStocked}{' '}
                        <span className="font-normal text-[#633A1E] text-[11px]">{row.unit}</span>
                      </>
                    ) : (
                      <span className="text-[#633A1E]">—</span>
                    )}
                  </td>
                  <td
                    className={`py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                      row.qtySold > 0 ? 'font-semibold text-amber-700' : 'text-[#633A1E]'
                    }`}
                  >
                    {row.qtySold}{' '}
                    <span className="font-normal text-[#633A1E] text-[11px]">{row.unit}</span>
                  </td>
                  <td
                    className={`py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                      row.qtyLeft === null
                        ? 'text-[#633A1E]'
                        : row.qtyLeft <= 0 || row.status === 'Out of Stock'
                          ? 'font-semibold text-red-700'
                          : row.status === 'Low Stock'
                            ? 'font-semibold text-amber-700'
                            : 'font-semibold text-teal-700'
                    }`}
                  >
                    {row.qtyLeft === null ? (
                      '—'
                    ) : (
                      <>
                        {row.qtyLeft}{' '}
                        <span className="font-normal text-[#633A1E] text-[11px]">{row.unit}</span>
                      </>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#2E170A] whitespace-nowrap">
                    {row.salesRevenue > 0 ? formatMoney(row.salesRevenue, currency) : '—'}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    {row.inInventory ? (
                      <StatusText status={row.status} />
                    ) : (
                      <span className="text-xs font-medium text-[#633A1E]">Unlisted</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50 border-t border-slate-200 text-xs font-semibold text-[#1C0E05]">
              <tr>
                <td className="py-2.5 px-4 font-mono" colSpan={2}>
                  TOTAL ({rows.length} item{rows.length === 1 ? '' : 's'})
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                  {totals.qtyStocked}
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-800 whitespace-nowrap">
                  {totals.qtySold}
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-teal-800 whitespace-nowrap">
                  {totals.qtyLeft}
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatMoney(totals.salesRevenue, currency)}
                </td>
                <td className="py-2.5 px-4" />
              </tr>
            </tfoot>
          </table>
        ) : (
          <div className="p-8 text-center text-sm text-[#4E2B16]">
            No items match this filter.
          </div>
        )}
      </div>
    </section>
  );
};
