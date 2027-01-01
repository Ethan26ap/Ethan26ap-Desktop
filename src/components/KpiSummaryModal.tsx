import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Landmark,
  Play,
  Plus,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatMoney, localISODate } from '../lib/formatters';
import { POS_ACCOUNTS } from '../lib/ugandaPos';
import { AddableSelect } from './AddableSelect';
import {
  buildDailyKpiBreakdown,
  buildMonthlyKpiBreakdown,
  buildSelectedDateSnapshot,
  buildWorkbookKpiSummary,
  computeExpenseCategoryBreakdown,
  downloadKpiSummaryCsv,
  downloadSelectedDateKpiCsv,
  filterWorkbookByMonth,
  filterWorkbookByYear,
  formatKpiSummaryText,
  formatMonthLabel,
  formatSelectedDateKpiText,
  getCashAtHandDays,
  getWorkbookMonths,
  getWorkbookYears,
} from '../lib/workbookKpiSummary';
import {
  eastAfricaISODate,
  eastAfricaYear,
  YEAR_CLOSE_MONTH_LABELS,
} from '../lib/yearClose';
import type { PosAccountType, SheetId, WorkbookData } from '../types/workbook';

export interface CapitalInjectionInput {
  amount: number;
  date: string;
  account: PosAccountType;
  description: string;
  refNo: string;
  notes: string;
}

interface KpiSummaryModalProps {
  open: boolean;
  onClose: () => void;
  data: WorkbookData;
  onNavigate: (sheet: SheetId) => void;
  onExportExcel: (selectedYear?: string) => void;
  onOpenAutomation: () => void;
  onSaveOpeningCash?: (balance: number, startDate: string) => Promise<void>;
  onAddCapitalInjection?: (input: CapitalInjectionInput) => Promise<void>;
  onDeleteCapitalInjection?: (id: string) => Promise<void>;
  readOnly?: boolean;
  viewerRole?: string;
}

interface MetricRow {
  label: string;
  value: string;
  note?: string;
  tone?: 'default' | 'positive' | 'negative' | 'warn';
}

const MetricListCard: React.FC<{ title: string; rows: MetricRow[] }> = ({ title, rows }) => (
  <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
    <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-display font-bold text-[#1C0E05]">
      {title}
    </div>
    <dl className="divide-y divide-slate-100">
      {rows.map((row) => {
        const valColor =
          row.tone === 'positive'
            ? 'text-emerald-700'
            : row.tone === 'negative'
              ? 'text-red-700'
              : row.tone === 'warn'
                ? 'text-amber-700'
                : 'text-[#1C0E05]';
        return (
          <div key={row.label} className="px-4 py-2.5 flex items-baseline justify-between gap-3">
            <dt className="text-xs text-[#3E200F] min-w-0">
              <span>{row.label}</span>
              {row.note ? <span className="block text-[11px] text-[#633A1E] mt-0.5">{row.note}</span> : null}
            </dt>
            <dd className={`font-mono tabular-nums text-xs sm:text-[13px] font-semibold text-right shrink-0 ${valColor}`}>
              {row.value}
            </dd>
          </div>
        );
      })}
    </dl>
  </div>
);

export const KpiSummaryModal: React.FC<KpiSummaryModalProps> = ({
  open,
  onClose,
  data,
  onNavigate,
  onExportExcel,
  onOpenAutomation,
  onSaveOpeningCash,
  onAddCapitalInjection,
  onDeleteCapitalInjection,
  readOnly = false,
  viewerRole,
}) => {
  const [activeTab, setActiveTab] = useState<'summary' | 'capital'>('summary');
  const [copied, setCopied] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [selectedCashDay, setSelectedCashDay] = useState<string>('');
  const [showFullPeriod, setShowFullPeriod] = useState<boolean>(() => !readOnly);
  const [showStockItems, setShowStockItems] = useState(false);
  const [stockItemsTab, setStockItemsTab] = useState<'opening' | 'closing'>('closing');

  // Capital Injection tab form state
  const [capAmountInput, setCapAmountInput] = useState('');
  const [capDateInput, setCapDateInput] = useState(() => localISODate());
  const [capAccount, setCapAccount] = useState<PosAccountType>('Cash Drawer');
  const [capDescription, setCapDescription] = useState('');
  const [capRefNo, setCapRefNo] = useState('');
  const [capNotes, setCapNotes] = useState('');
  const [capSaving, setCapSaving] = useState(false);
  const [capNotice, setCapNotice] = useState<string | null>(null);
  const [capError, setCapError] = useState<string | null>(null);
  const [confirmDeleteCapId, setConfirmDeleteCapId] = useState<string | null>(null);
  const [deletingCapId, setDeletingCapId] = useState<string | null>(null);

  const savedOpeningCash = data.profile?.openingCashBalance;
  const savedOpeningDate = data.profile?.openingCashDate || '';
  const openingCashStorageKey = `kpi-opening-cash:${data.profile?.ownerId || data.profile?.businessName || 'default'}`;

  const [openingCashInput, setOpeningCashInput] = useState<string>(() => {
    if (savedOpeningCash !== undefined) return savedOpeningCash > 0 ? String(savedOpeningCash) : '';
    try {
      return window.localStorage.getItem(openingCashStorageKey) || '';
    } catch {
      return '';
    }
  });
  const [openingCashDateInput, setOpeningCashDateInput] = useState<string>(savedOpeningDate);
  const [savingOpeningCash, setSavingOpeningCash] = useState(false);
  const [savedOpeningNotice, setSavedOpeningNotice] = useState(false);
  const [openingCashError, setOpeningCashError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (savedOpeningCash !== undefined) {
      setOpeningCashInput(savedOpeningCash > 0 ? String(savedOpeningCash) : '');
    } else {
      try {
        const legacy = window.localStorage.getItem(openingCashStorageKey) || '';
        setOpeningCashInput(legacy);
      } catch {
        setOpeningCashInput('');
      }
    }
    setOpeningCashDateInput(savedOpeningDate);
    setOpeningCashError(null);
    setSavedOpeningNotice(false);
    setCapError(null);
    setCapNotice(null);
    setConfirmDeleteCapId(null);
  }, [open, savedOpeningCash, savedOpeningDate, openingCashStorageKey]);

  const rawOpeningCashBalance = useMemo(() => {
    const cleaned = openingCashInput.replace(/,/g, '').trim();
    if (!cleaned) return 0;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) / 100 : 0;
  }, [openingCashInput]);
  const openingCashBalance = useDeferredValue(rawOpeningCashBalance);

  const cleanOpeningCashDate = /^\d{4}-\d{2}-\d{2}$/.test(openingCashDateInput.trim())
    ? openingCashDateInput.trim()
    : '';

  const isOpeningCashDirty =
    openingCashBalance !== (savedOpeningCash ?? 0) ||
    cleanOpeningCashDate !== savedOpeningDate;

  const handleSaveOpeningCash = async () => {
    if (!onSaveOpeningCash || savingOpeningCash) return;
    const cleaned = openingCashInput.replace(/,/g, '').trim();
    if (cleaned && (!Number.isFinite(Number(cleaned)) || Number(cleaned) < 0)) {
      setOpeningCashError('Enter a non-negative opening cash amount.');
      return;
    }
    if (!isOpeningCashDirty) return;
    setSavingOpeningCash(true);
    setOpeningCashError(null);
    try {
      await onSaveOpeningCash(rawOpeningCashBalance, cleanOpeningCashDate);
      try {
        window.localStorage.removeItem(openingCashStorageKey);
      } catch {
        // ignore storage cleanup errors
      }
      setSavedOpeningNotice(true);
      window.setTimeout(() => setSavedOpeningNotice(false), 2500);
    } catch (err) {
      setOpeningCashError(err instanceof Error ? err.message : 'Could not save opening cash.');
    } finally {
      setSavingOpeningCash(false);
    }
  };

  const capitalEntries = useMemo(() => {
    return (data.posAccounts || [])
      .filter((a) => a.entryType === 'Capital In')
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.refNo || '').localeCompare(a.refNo || ''));
  }, [data.posAccounts]);

  const handleAddCapitalInjection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddCapitalInjection || capSaving) return;
    const cleaned = capAmountInput.replace(/,/g, '').trim();
    const numericAmount = Number(cleaned);
    if (!cleaned || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      setCapError('Enter a valid capital injection amount greater than zero.');
      return;
    }
    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(capDateInput.trim()) ? capDateInput.trim() : '';
    if (!cleanDate) {
      setCapError('Choose the date the capital was added to the business.');
      return;
    }
    setCapSaving(true);
    setCapError(null);
    setCapNotice(null);
    try {
      await onAddCapitalInjection({
        amount: Math.round(numericAmount * 100) / 100,
        date: cleanDate,
        account: capAccount,
        description: capDescription.trim() || `Owner capital injection — ${capAccount}`,
        refNo: capRefNo.trim() || `CAP-${String(capitalEntries.length + 101)}`,
        notes: capNotes.trim(),
      });
      setCapAmountInput('');
      setCapDescription('');
      setCapRefNo('');
      setCapNotes('');
      setSelectedCashDay(cleanDate);
      setCapNotice(
        `Capital injection of ${formatMoney(numericAmount, data.profile?.currency || 'UGX')} saved. It applies to Cash at Hand strictly from ${cleanDate} onward.`
      );
      window.setTimeout(() => setCapNotice(null), 5000);
    } catch (err) {
      setCapError(err instanceof Error ? err.message : 'Failed to save capital injection.');
    } finally {
      setCapSaving(false);
    }
  };

  const handleDeleteCapitalInjection = async (id: string) => {
    if (!onDeleteCapitalInjection || deletingCapId) return;
    setDeletingCapId(id);
    setCapError(null);
    try {
      await onDeleteCapitalInjection(id);
      setConfirmDeleteCapId(null);
      setCapNotice('Capital injection removed and Cash at Hand recalculated.');
      window.setTimeout(() => setCapNotice(null), 4000);
    } catch (err) {
      setCapError(err instanceof Error ? err.message : 'Failed to delete capital injection.');
    } finally {
      setDeletingCapId(null);
    }
  };

  const currentEatYear = eastAfricaYear();
  const availableYears = useMemo(() => getWorkbookYears(data), [data]);
  const [selectedYear, setSelectedYear] = useState<string>(() => eastAfricaYear());
  const effectiveSelectedYear =
    selectedYear === 'all' || availableYears.includes(selectedYear)
      ? selectedYear
      : currentEatYear;
  const yearFilteredData = useMemo(
    () => filterWorkbookByYear(data, effectiveSelectedYear),
    [data, effectiveSelectedYear]
  );

  const availableMonths = useMemo(() => (open ? getWorkbookMonths(yearFilteredData) : []), [open, yearFilteredData]);
  const activeMonth =
    showFullPeriod && selectedMonth !== 'all' && availableMonths.some((m) => m.key === selectedMonth)
      ? selectedMonth
      : 'all';
  const activeScopeLabel =
    activeMonth === 'all'
      ? effectiveSelectedYear === 'all'
        ? 'All Years'
        : effectiveSelectedYear === currentEatYear
          ? `FY ${effectiveSelectedYear} (YTD · 1 Jan – ${eastAfricaISODate()} EAT)`
          : `FY ${effectiveSelectedYear} (1 Jan – 31 Dec EAT)`
      : formatMonthLabel(activeMonth);

  const availableCashDays = useMemo(() => {
    if (!open) return [];
    const scopedData = filterWorkbookByMonth(yearFilteredData, activeMonth);
    return getCashAtHandDays(scopedData).filter((d) =>
      activeMonth === 'all' ? true : d.startsWith(activeMonth)
    );
  }, [open, yearFilteredData, activeMonth]);

  const activeCashDay =
    selectedCashDay && (!showFullPeriod || activeMonth === 'all' || selectedCashDay.startsWith(activeMonth))
      ? selectedCashDay
      : '';

  const monthlyRows = useMemo(
    () =>
      open && showFullPeriod
        ? buildMonthlyKpiBreakdown(yearFilteredData, openingCashBalance, cleanOpeningCashDate || null)
        : [],
    [open, yearFilteredData, showFullPeriod, openingCashBalance, cleanOpeningCashDate]
  );

  const dailyRows = useMemo(
    () =>
      open && showFullPeriod
        ? buildDailyKpiBreakdown(yearFilteredData, activeMonth, openingCashBalance, cleanOpeningCashDate || null)
        : [],
    [open, yearFilteredData, activeMonth, showFullPeriod, openingCashBalance, cleanOpeningCashDate]
  );

  const summary = useMemo(() => {
    if (!open) return null;
    const scopedData = filterWorkbookByMonth(yearFilteredData, activeMonth);
    return buildWorkbookKpiSummary(
      scopedData,
      data,
      activeCashDay || null,
      openingCashBalance,
      cleanOpeningCashDate || null,
      effectiveSelectedYear
    );
  }, [open, yearFilteredData, data, activeMonth, activeCashDay, openingCashBalance, cleanOpeningCashDate, effectiveSelectedYear]);

  const selectedSnapshotDate = activeCashDay || summary?.cashAtHandDate || '';
  const selectedDateSnapshot = useMemo(
    () =>
      open && selectedSnapshotDate
        ? buildSelectedDateSnapshot(data, selectedSnapshotDate, openingCashBalance, cleanOpeningCashDate || null)
        : null,
    [open, data, selectedSnapshotDate, openingCashBalance, cleanOpeningCashDate]
  );

  const selectedDateSales = useMemo(() => {
    if (!open || !selectedSnapshotDate) return [];
    return data.sales
      .filter((s) => (s.date || '').trim().slice(0, 10) === selectedSnapshotDate)
      .sort((a, b) => (a.invoiceNo || '').localeCompare(b.invoiceNo || ''));
  }, [open, data.sales, selectedSnapshotDate]);

  const selectedDateSalesStats = useMemo(() => {
    let total = 0;
    let quantity = 0;
    for (const s of selectedDateSales) {
      total += Number(s.total) || 0;
      quantity += Number(s.quantity) || 0;
    }
    return {
      total: Math.round(total * 100) / 100,
      quantity: Math.round(quantity * 100) / 100,
    };
  }, [selectedDateSales]);

  const selectedDateExpenses = useMemo(() => {
    if (!open || !selectedSnapshotDate) return [];
    return data.expenses
      .filter((e) => (e.date || '').trim().slice(0, 10) === selectedSnapshotDate)
      .sort((a, b) => (a.refNo || '').localeCompare(b.refNo || ''));
  }, [open, data.expenses, selectedSnapshotDate]);

  const selectedDatePurchasesOnDay = useMemo(() => {
    if (!open || !selectedSnapshotDate) return [];
    return data.purchases
      .filter((p) => (p.date || '').trim().slice(0, 10) === selectedSnapshotDate)
      .sort((a, b) => (a.purchaseNo || '').localeCompare(b.purchaseNo || ''));
  }, [open, data.purchases, selectedSnapshotDate]);

  const selectedDatePurchaseStats = useMemo(() => {
    let receivedCount = 0;
    let receivedTotal = 0;
    let receivedQty = 0;
    let orderedTotal = 0;
    for (const p of selectedDatePurchasesOnDay) {
      if (p.status === 'Received') {
        receivedCount += 1;
        receivedTotal += Number(p.totalCost) || 0;
        receivedQty += Number(p.quantity) || 0;
      } else if (p.status === 'Ordered') {
        orderedTotal += Number(p.totalCost) || 0;
      }
    }
    return {
      receivedCount,
      receivedTotal: Math.round(receivedTotal * 100) / 100,
      receivedQty: Math.round(receivedQty * 100) / 100,
      orderedTotal: Math.round(orderedTotal * 100) / 100,
    };
  }, [selectedDatePurchasesOnDay]);

  if (!open || !summary) return null;

  const m = (v: number) => formatMoney(v, summary.currency);

  const capitalTotals = capitalEntries.reduce(
    (acc, entry) => {
      const amt = Number(entry.amount) || 0;
      const d = (entry.date || '').trim().slice(0, 10);
      const isPostedIn = entry.direction === 'In' && entry.status !== 'Pending';
      const isBeforeStart = Boolean(cleanOpeningCashDate && d && d < cleanOpeningCashDate);
      if (isPostedIn && !isBeforeStart) {
        acc.totalPosted += amt;
        if (!selectedSnapshotDate || d <= selectedSnapshotDate) {
          acc.appliedAsOfDate += amt;
        } else {
          acc.futureAmount += amt;
          acc.futureCount += 1;
        }
      } else {
        acc.excludedAmount += amt;
        acc.excludedCount += 1;
      }
      return acc;
    },
    { totalPosted: 0, appliedAsOfDate: 0, futureAmount: 0, futureCount: 0, excludedAmount: 0, excludedCount: 0 }
  );

  const monthlyTotals = monthlyRows.reduce(
    (acc, r) => ({
      invoiceCount: acc.invoiceCount + r.invoiceCount,
      revenue: acc.revenue + r.revenue,
      paidRevenue: acc.paidRevenue + r.paidRevenue,
      cogs: acc.cogs + r.cogs,
      grossProfit: acc.grossProfit + r.grossProfit,
      expenses: acc.expenses + r.expenses,
      netProfit: acc.netProfit + r.netProfit,
      receivedPurchases: acc.receivedPurchases + r.receivedPurchases,
    }),
    {
      invoiceCount: 0,
      revenue: 0,
      paidRevenue: 0,
      cogs: 0,
      grossProfit: 0,
      expenses: 0,
      netProfit: 0,
      receivedPurchases: 0,
    }
  );

  const dailyTotals = dailyRows.reduce(
    (acc, r) => ({
      invoiceCount: acc.invoiceCount + r.invoiceCount,
      revenue: acc.revenue + r.revenue,
      paidRevenue: acc.paidRevenue + r.paidRevenue,
      grossProfit: acc.grossProfit + r.grossProfit,
      expenses: acc.expenses + r.expenses,
      netProfit: acc.netProfit + r.netProfit,
      receivedPurchases: acc.receivedPurchases + r.receivedPurchases,
    }),
    {
      invoiceCount: 0,
      revenue: 0,
      paidRevenue: 0,
      grossProfit: 0,
      expenses: 0,
      netProfit: 0,
      receivedPurchases: 0,
    }
  );

  const monthCount = monthlyRows.length;
  const avgGrossProfit = monthCount > 0 ? monthlyTotals.grossProfit / monthCount : 0;
  const avgNetProfit = monthCount > 0 ? monthlyTotals.netProfit / monthCount : 0;
  const overallGrossMarginPct =
    monthlyTotals.revenue > 0 ? (monthlyTotals.grossProfit / monthlyTotals.revenue) * 100 : 0;
  const overallNetMarginPct =
    monthlyTotals.revenue > 0 ? (monthlyTotals.netProfit / monthlyTotals.revenue) * 100 : 0;

  const bestGrossMonth = monthCount > 0
    ? monthlyRows.reduce((best, r) => (r.grossProfit > best.grossProfit ? r : best), monthlyRows[0])
    : null;
  const bestNetMonth = monthCount > 0
    ? monthlyRows.reduce((best, r) => (r.netProfit > best.netProfit ? r : best), monthlyRows[0])
    : null;

  // Chronological order (oldest -> newest) for charts and MoM comparisons
  const chronologicalProfitRows = [...monthlyRows].sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey)
  );
  const momByMonthKey = new Map<string, number | null>();
  chronologicalProfitRows.forEach((row, idx) => {
    if (idx === 0) {
      momByMonthKey.set(row.monthKey, null);
      return;
    }
    const prev = chronologicalProfitRows[idx - 1];
    if (Math.abs(prev.netProfit) < 0.01) {
      momByMonthKey.set(row.monthKey, null);
      return;
    }
    momByMonthKey.set(
      row.monthKey,
      ((row.netProfit - prev.netProfit) / Math.abs(prev.netProfit)) * 100
    );
  });

  const profitChartData = chronologicalProfitRows.map((row) => ({
    monthKey: row.monthKey,
    name: row.label,
    revenue: Math.round(row.revenue),
    cogs: Math.round(row.cogs),
    grossProfit: Math.round(row.grossProfit),
    grossMarginPct: row.grossMarginPct,
    expenses: Math.round(row.expenses),
    netProfit: Math.round(row.netProfit),
    netMarginPct: row.netMarginPct,
  }));

  const handleCopy = async () => {
    try {
      const text =
        !showFullPeriod && selectedDateSnapshot
          ? formatSelectedDateKpiText(
              summary.businessName,
              summary.currency,
              selectedDateSnapshot,
              selectedDateExpenses,
              selectedDatePurchasesOnDay
            )
          : formatKpiSummaryText(summary, monthlyRows, activeScopeLabel, dailyRows, selectedDateSnapshot);
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // fallback silently if clipboard permission denied
    }
  };

  return (
    <div
      className="kpi-print-overlay fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Workbook Key Performance Summary"
    >
      <div className="kpi-print-card w-full max-w-5xl max-h-[92vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-[#0F172A] text-white flex flex-wrap items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold tracking-tight flex flex-wrap items-center gap-2">
              <span>Workbook Key Performance Summary</span>
              {readOnly ? (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-white/10 text-teal-200 border border-white/15">
                  View Only{viewerRole ? ` · ${viewerRole}` : ''}
                </span>
              ) : null}
            </h2>
            <p className="text-xs text-slate-200 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{summary.businessName}</span>
              <span aria-hidden="true">·</span>
              {showFullPeriod ? (
                <>
                  <span className="font-medium text-teal-300">{activeScopeLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{summary.periodLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{summary.totalRecords} records</span>
                </>
              ) : (
                <>
                  <span className="font-medium text-teal-300">Selected Date</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{selectedDateSnapshot?.date || 'No date'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{selectedDateSnapshot?.invoiceCount ?? 0} sale{(selectedDateSnapshot?.invoiceCount ?? 0) === 1 ? '' : 's'}</span>
                </>
              )}
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied Brief' : 'Copy Brief'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                !showFullPeriod && selectedDateSnapshot
                  ? downloadSelectedDateKpiCsv(
                      summary.businessName,
                      summary.currency,
                      selectedDateSnapshot,
                      selectedDateExpenses,
                      selectedDatePurchasesOnDay
                    )
                  : downloadKpiSummaryCsv(summary, monthlyRows, activeMonth, dailyRows, selectedDateSnapshot)
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={() => onExportExcel(effectiveSelectedYear)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close KPI summary"
              className="p-1.5 rounded-lg text-slate-200 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Navigation Tabs */}
        <div className="no-print px-5 sm:px-6 bg-white border-b border-slate-200 flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('summary')}
            className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'summary'
                ? 'border-[#0F766E] text-[#0F766E]'
                : 'border-transparent text-[#4E2B16] hover:text-[#1C0E05]'
            }`}
          >
            KPI Summary
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('capital');
              if (selectedSnapshotDate) setCapDateInput(selectedSnapshotDate);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'capital'
                ? 'border-[#0F766E] text-[#0F766E]'
                : 'border-transparent text-[#4E2B16] hover:text-[#1C0E05]'
            }`}
          >
            <Landmark className="w-3.5 h-3.5" />
            <span>Capital Injection</span>
            {capitalEntries.length > 0 ? (
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                {capitalEntries.length}
              </span>
            ) : null}
          </button>
        </div>

        {/* Scrollable Executive Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 bg-[#F8FAFC]">
          {activeTab === 'capital' ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs font-medium text-[#4E2B16]">Total Capital Injected</div>
                  <div className="font-mono tabular-nums text-lg font-bold text-[#1C0E05] mt-1">
                    {m(capitalTotals.totalPosted)}
                  </div>
                  <div className="text-[11px] text-[#633A1E] mt-0.5">
                    {capitalEntries.length} entr{capitalEntries.length === 1 ? 'y' : 'ies'} recorded
                  </div>
                </div>
                <div className="bg-white border border-emerald-200 rounded-xl p-4">
                  <div className="text-xs font-medium text-[#4E2B16]">
                    Applied in Cash at Hand ({selectedSnapshotDate || 'Latest'})
                  </div>
                  <div className="font-mono tabular-nums text-lg font-bold text-emerald-700 mt-1">
                    {m(capitalTotals.appliedAsOfDate)}
                  </div>
                  <div className="text-[11px] text-[#633A1E] mt-0.5">
                    Only injections dated on or before {selectedSnapshotDate || 'latest date'}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs font-medium text-[#4E2B16]">Future / Excluded</div>
                  <div className="font-mono tabular-nums text-lg font-bold text-[#1C0E05] mt-1">
                    {m(capitalTotals.futureAmount + capitalTotals.excludedAmount)}
                  </div>
                  <div className="text-[11px] text-[#633A1E] mt-0.5">
                    {capitalTotals.futureCount} future-dated · {capitalTotals.excludedCount} pending/pre-start
                  </div>
                </div>
              </div>

              {!readOnly && onAddCapitalInjection ? (
              <form
                onSubmit={(e) => void handleAddCapitalInjection(e)}
                className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#1C0E05]">
                      Add Capital Injection
                    </h3>
                    <p className="text-[11px] text-[#4E2B16] mt-0.5">
                      Recorded directly into your Cashbook as a posted <span className="font-semibold">Capital In</span> entry. It increases Cash at Hand strictly from the date added forward — earlier dates are never altered.
                    </p>
                  </div>
                </div>

                {capNotice ? (
                  <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
                    {capNotice}
                  </div>
                ) : null}
                {capError ? (
                  <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                    {capError}
                  </div>
                ) : null}
                {cleanOpeningCashDate && capDateInput && capDateInput < cleanOpeningCashDate ? (
                  <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                    Warning: <span className="font-mono font-semibold">{capDateInput}</span> is earlier than your start-of-business opening cash date (<span className="font-mono font-semibold">{cleanOpeningCashDate}</span>). Entries dated before the opening cash date are excluded from Cash at Hand because they should already be part of your Initial Opening Cash.
                  </div>
                ) : null}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-[#2E170A]">
                      Amount ({summary.currency}) *
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="1"
                      step="any"
                      required
                      value={capAmountInput}
                      onChange={(e) => {
                        setCapAmountInput(e.target.value);
                        setCapError(null);
                      }}
                      placeholder="e.g. 500000"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono tabular-nums text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-[#2E170A]">
                      Effective Date *
                    </span>
                    <input
                      type="date"
                      required
                      value={capDateInput}
                      onChange={(e) => {
                        setCapDateInput(e.target.value);
                        setCapError(null);
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                    />
                  </label>

                  <div className="block space-y-1">
                    <span className="text-[11px] font-medium text-[#2E170A]">
                      Received Into Account
                    </span>
                    <AddableSelect
                      value={capAccount}
                      onChange={(val) => setCapAccount(val as PosAccountType)}
                      options={POS_ACCOUNTS.map((a) => ({ value: a.name, label: a.name }))}
                      listKey="pos_accounts"
                      addPlaceholder="Type or select account..."
                      addTitle="Add new account"
                      maxLength={60}
                      selectClassName="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                    />
                  </div>

                  <label className="block space-y-1 sm:col-span-2">
                    <span className="text-[11px] font-medium text-[#2E170A]">
                      Source / Description
                    </span>
                    <input
                      type="text"
                      value={capDescription}
                      onChange={(e) => setCapDescription(e.target.value)}
                      placeholder="e.g. Owner capital top-up from personal savings"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-[#2E170A]">
                      Reference / Voucher No.
                    </span>
                    <input
                      type="text"
                      value={capRefNo}
                      onChange={(e) => setCapRefNo(e.target.value)}
                      placeholder="Auto-generated if blank"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                    />
                  </label>

                  <label className="block space-y-1 sm:col-span-2 lg:col-span-3">
                    <span className="text-[11px] font-medium text-[#2E170A]">
                      Notes (Optional)
                    </span>
                    <input
                      type="text"
                      value={capNotes}
                      onChange={(e) => setCapNotes(e.target.value)}
                      placeholder="Additional context for bookkeeping or investor tracking"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-[11px] text-[#633A1E]">
                    Will apply to Cash at Hand starting <span className="font-mono font-semibold text-[#1C0E05]">{capDateInput || '—'}</span>. Earlier dates remain unchanged.
                  </span>
                  <button
                    type="submit"
                    disabled={capSaving || !onAddCapitalInjection}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{capSaving ? 'Saving...' : 'Record Capital Injection'}</span>
                  </button>
                </div>
              </form>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 text-xs text-[#4E2B16]">
                  View-only mode{viewerRole ? ` (${viewerRole})` : ''}. Click any effective date below to inspect how that capital injection affects Cash at Hand.
                </div>
              )}

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#1C0E05]">
                      Capital Injection History
                    </h3>
                    <p className="text-[11px] text-[#4E2B16] mt-0.5">
                      Click any date to jump to the KPI Summary for that day and confirm Cash at Hand impact.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate('accounts');
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                  >
                    <span>Open Accounts Sheet</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {capitalEntries.length === 0 ? (
                  <p className="px-4 py-8 text-center text-xs text-[#4E2B16]">
                    No capital injections recorded yet. Add one above to inject funds into Cash at Hand from a specific date forward.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-[#4E2B16]">
                          <th className="py-2.5 px-4">Effective Date</th>
                          <th className="py-2.5 px-3">Ref</th>
                          <th className="py-2.5 px-3">Account</th>
                          <th className="py-2.5 px-3">Source / Description</th>
                          <th className="py-2.5 px-3">Effect on Cash at Hand</th>
                          <th className="py-2.5 px-4 text-right">Amount</th>
                          {!readOnly && onDeleteCapitalInjection ? (
                            <th className="py-2.5 px-3 text-right">Action</th>
                          ) : null}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {capitalEntries.map((entry) => {
                          const entryDate = (entry.date || '').trim().slice(0, 10);
                          const isBeforeStart = Boolean(cleanOpeningCashDate && entryDate < cleanOpeningCashDate);
                          const isPending = entry.status === 'Pending';
                          const isOut = entry.direction !== 'In';
                          const isFuture = Boolean(selectedSnapshotDate && entryDate > selectedSnapshotDate);

                          const effectLabel = isBeforeStart
                            ? `Before start date (${cleanOpeningCashDate}) — excluded`
                            : isPending
                              ? 'Pending — excluded until posted'
                              : isOut
                                ? 'Direction Out — excluded'
                                : isFuture
                                  ? `Future — applies from ${entryDate}`
                                  : `Active in Cash at Hand from ${entryDate}`;

                          const effectTone =
                            isBeforeStart || isPending || isOut
                              ? 'text-amber-700'
                              : isFuture
                                ? 'text-slate-600'
                                : 'text-emerald-700 font-medium';

                          return (
                            <tr key={entry.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedCashDay(entryDate);
                                    setActiveTab('summary');
                                  }}
                                  className="text-teal-700 hover:underline font-medium cursor-pointer"
                                  title={`View KPI Summary for ${entryDate}`}
                                >
                                  {entryDate}
                                </button>
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[#2E170A] whitespace-nowrap">
                                {entry.refNo}
                              </td>
                              <td className="py-2.5 px-3 text-[#3E200F] whitespace-nowrap">
                                {entry.account}
                              </td>
                              <td className="py-2.5 px-3 text-[#1C0E05] max-w-[220px] truncate">
                                {entry.description}
                              </td>
                              <td className={`py-2.5 px-3 whitespace-nowrap ${effectTone}`}>
                                {effectLabel}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                                +{m(Number(entry.amount) || 0)}
                              </td>
                              {!readOnly && onDeleteCapitalInjection ? (
                                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                  {confirmDeleteCapId === entry.id ? (
                                    <div className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={deletingCapId === entry.id}
                                        onClick={() => void handleDeleteCapitalInjection(entry.id)}
                                        className="px-2 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                                      >
                                        {deletingCapId === entry.id ? '...' : 'Confirm'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteCapId(null)}
                                        className="px-2 py-1 rounded border border-slate-200 text-[#2E170A] text-[10px] cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteCapId(entry.id)}
                                      title="Delete capital injection"
                                      className="p-1.5 rounded-md text-[#633A1E] hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </td>
                              ) : null}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : (
          <>
          {/* Financial Year Filter Bar */}
          {showFullPeriod && availableYears.length > 0 ? (
            <div className="no-print flex flex-wrap items-center gap-2 pb-2 border-b border-slate-200">
              <span className="text-[11px] font-semibold text-[#1C0E05] mr-1">Financial Year (EAT)</span>
              {availableYears.map((yr) => {
                const closeMeta = (data.yearCloses || []).find((c) => c.year === Number(yr));
                const isCurr = yr === currentEatYear;
                return (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => {
                      setSelectedYear(yr);
                      setSelectedMonth('all');
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-colors cursor-pointer ${
                      effectiveSelectedYear === yr
                        ? 'bg-[#0F766E] text-white'
                        : 'bg-white border border-slate-200 text-[#2E170A] hover:bg-slate-50'
                    }`}
                  >
                    FY {yr} {isCurr ? '(YTD)' : closeMeta ? '· Closed' : ''}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setSelectedYear('all');
                  setSelectedMonth('all');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  effectiveSelectedYear === 'all'
                    ? 'bg-[#0F172A] text-white'
                    : 'bg-white border border-slate-200 text-[#2E170A] hover:bg-slate-50'
                }`}
              >
                All Years
              </button>
              <span className="ml-auto text-[11px] font-medium px-2.5 py-1 rounded-md bg-teal-50 text-teal-800 border border-teal-200">
                {summary.yearReport
                  ? summary.yearReport.isYtd
                    ? `YTD · 1 Jan – ${summary.yearReport.periodEnd} (EAT)`
                    : `Full Year · 1 Jan – 31 Dec ${summary.yearReport.year} (EAT)`
                  : 'All Years Rollup'}
              </span>
            </div>
          ) : null}

          {/* Month Filter Bar (Full Period Mode) */}
          {showFullPeriod && availableMonths.length > 0 ? (
            <div className="no-print flex flex-wrap items-center gap-2 pb-1 border-b border-slate-200">
              <span className="text-[11px] font-medium text-[#4E2B16] mr-1">Month</span>
              <button
                type="button"
                onClick={() => setSelectedMonth('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  activeMonth === 'all'
                    ? 'bg-[#0F172A] text-white'
                    : 'bg-white border border-slate-200 text-[#2E170A] hover:bg-slate-50'
                }`}
              >
                All Months ({availableMonths.length})
              </button>
              {availableMonths.map((mo) => (
                <button
                  key={mo.key}
                  type="button"
                  onClick={() => setSelectedMonth(mo.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                    activeMonth === mo.key
                      ? 'bg-[#0F766E] text-white font-semibold'
                      : 'bg-white border border-slate-200 text-[#2E170A] hover:bg-slate-50'
                  }`}
                >
                  {mo.label}
                </button>
              ))}
            </div>
          ) : null}

          {/* Selected Date Picker */}
          <div className="no-print space-y-2 pb-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="text-[11px] font-medium text-[#4E2B16] mr-1"
                  title="Updates the Selected Date KPI snapshot and automatically carries forward the previous day's closing Cash at Hand as opening cash"
                >
                  Selected Date
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedCashDay('')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    !activeCashDay
                      ? 'bg-[#14532D] text-white'
                      : 'bg-white border border-slate-200 text-[#2E170A] hover:bg-slate-50'
                  }`}
                >
                  Latest{availableCashDays[0] ? ` (${availableCashDays[0]})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCashDay(localISODate())}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    activeCashDay === localISODate()
                      ? 'bg-[#0F766E] text-white font-semibold'
                      : 'bg-white border border-slate-200 text-[#2E170A] hover:bg-slate-50'
                  }`}
                >
                  Today
                </button>
                {availableCashDays.slice(0, 5).map((day) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedCashDay(day)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition-colors cursor-pointer ${
                      activeCashDay === day
                        ? 'bg-[#0F766E] text-white font-semibold'
                        : 'bg-white border border-slate-200 text-[#2E170A] hover:bg-slate-50'
                    }`}
                  >
                    {day}
                  </button>
                ))}
                <input
                  type="date"
                  aria-label="Select any date for daily KPI snapshot and Cash at Hand calculation"
                  value={activeCashDay || summary.cashAtHandDate || localISODate()}
                  onChange={(e) => setSelectedCashDay(e.target.value)}
                  className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-mono text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowFullPeriod((prev) => !prev)}
                className="text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer shrink-0"
              >
                {showFullPeriod ? 'Show Selected Date Only' : 'Show Full / Monthly View'}
              </button>
            </div>

            {/* Start-of-Business Initial Opening Cash */}
            <div className="flex flex-wrap items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2">
              <span className="text-[11px] font-semibold text-[#1C0E05]">
                Initial Opening Cash
              </span>
              {readOnly || !onSaveOpeningCash ? (
                <>
                  <span className="font-mono tabular-nums text-[11px] font-semibold text-[#1C0E05]">
                    {m(savedOpeningCash ?? 0)}
                  </span>
                  {savedOpeningDate ? (
                    <span className="text-[11px] text-[#4E2B16]">
                      as of <span className="font-mono">{savedOpeningDate}</span>
                    </span>
                  ) : null}
                  <span className="text-[11px] text-[#633A1E]">
                    · each day&apos;s closing Cash at Hand automatically rolls into the next day
                  </span>
                </>
              ) : (
                <>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    placeholder="0"
                    value={openingCashInput}
                    onChange={(e) => {
                      setOpeningCashInput(e.target.value);
                      setSavedOpeningNotice(false);
                      setOpeningCashError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleSaveOpeningCash();
                      }
                    }}
                    aria-label={`Initial opening cash balance in ${summary.currency}`}
                    className="w-32 px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-mono tabular-nums text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                  />
                  <span className="text-[11px] text-[#4E2B16]">as of</span>
                  <input
                    type="date"
                    value={openingCashDateInput}
                    onChange={(e) => {
                      setOpeningCashDateInput(e.target.value);
                      setSavedOpeningNotice(false);
                    }}
                    aria-label="Optional start-of-business date for initial opening cash"
                    className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-mono text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveOpeningCash()}
                    disabled={savingOpeningCash || !isOpeningCashDirty}
                    className="px-2.5 py-1 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-40 text-white text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    {savingOpeningCash ? 'Saving...' : 'Save'}
                  </button>
                  {savedOpeningNotice ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                      <Check className="w-3.5 h-3.5" /> Saved
                    </span>
                  ) : null}
                  {openingCashError ? (
                    <span className="text-[11px] font-medium text-red-700">{openingCashError}</span>
                  ) : (
                    <span className="text-[11px] text-[#633A1E]">
                      Start-of-business cash · each day&apos;s closing Cash at Hand automatically rolls into the next day
                    </span>
                  )}
                  {onAddCapitalInjection ? (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('capital');
                        if (selectedSnapshotDate) setCapDateInput(selectedSnapshotDate);
                      }}
                      className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold transition-colors cursor-pointer shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Inject Capital</span>
                    </button>
                  ) : null}
                </>
              )}
            </div>
          </div>

          {/* Selected Date KPI Snapshot & Takeaways */}
          {selectedDateSnapshot ? (
            <div className="bg-teal-50/40 border border-teal-200/80 rounded-xl p-4 sm:p-5 space-y-4">
              {/* Day-Only Summary: Revenue, Gross Profit, Net Profit for Selected Date Only */}
              <div className="space-y-2.5 pb-4 border-b border-teal-200/70">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#1C0E05]">
                      Daily Summary · <span className="font-mono text-teal-800">{selectedDateSnapshot.date}</span> Only
                    </h3>
                    <p className="text-[11px] text-[#4E2B16] mt-0.5">
                      Revenue, Gross Profit, Expenses, and Net Profit from transactions dated {selectedDateSnapshot.date} only (excludes prior and future dates)
                    </p>
                  </div>
                  {activeCashDay ? (
                    <button
                      type="button"
                      onClick={() => setSelectedCashDay('')}
                      className="no-print text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                    >
                      Reset to Latest Day
                    </button>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="bg-white border-2 border-teal-200 rounded-xl p-4 shadow-sm">
                    <div className="text-xs font-semibold text-[#4E2B16]">
                      Daily Revenue ({selectedDateSnapshot.date})
                    </div>
                    <div className="font-mono tabular-nums text-xl font-bold text-[#1C0E05] mt-1">
                      {formatMoney(selectedDateSnapshot.revenue, summary.currency)}
                    </div>
                    <div className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-1">
                      {selectedDateSnapshot.invoiceCount === 0
                        ? '0 sales on this date'
                        : `${selectedDateSnapshot.invoiceCount} sale${selectedDateSnapshot.invoiceCount === 1 ? '' : 's'} · ${selectedDateSnapshot.unitsSoldOnDate.toLocaleString()} unit${selectedDateSnapshot.unitsSoldOnDate === 1 ? '' : 's'} · Paid ${formatMoney(selectedDateSnapshot.paidRevenue, summary.currency)} (${selectedDateSnapshot.collectionRatePct.toFixed(1)}%)`}
                    </div>
                  </div>

                  <div className="bg-white border-2 border-teal-200 rounded-xl p-4 shadow-sm">
                    <div className="text-xs font-semibold text-[#4E2B16]">
                      Daily Gross Profit ({selectedDateSnapshot.date})
                    </div>
                    <div
                      className={`font-mono tabular-nums text-xl font-bold mt-1 ${
                        selectedDateSnapshot.grossProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatMoney(selectedDateSnapshot.grossProfit, summary.currency)}
                    </div>
                    <div className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-1">
                      {selectedDateSnapshot.invoiceCount === 0 && selectedDateSnapshot.cogs === 0
                        ? 'No COGS on this date'
                        : `${selectedDateSnapshot.grossMarginPct.toFixed(1)}% margin · COGS ${formatMoney(selectedDateSnapshot.cogs, summary.currency)}`}
                    </div>
                  </div>

                  <div className="bg-white border-2 border-teal-200 rounded-xl p-4 shadow-sm">
                    <div className="text-xs font-semibold text-[#4E2B16]">
                      Daily Expenses ({selectedDateSnapshot.date})
                    </div>
                    <div className="font-mono tabular-nums text-xl font-bold text-[#1C0E05] mt-1">
                      {formatMoney(selectedDateSnapshot.expenses, summary.currency)}
                    </div>
                    <div className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-1">
                      {selectedDateSnapshot.expenseCount === 0
                        ? '0 expenses on this date'
                        : `${selectedDateSnapshot.expenseCount} entr${selectedDateSnapshot.expenseCount === 1 ? 'y' : 'ies'} · Paid ${formatMoney(selectedDateSnapshot.dayPaidExpenses, summary.currency)}`}
                    </div>
                  </div>

                  <div className="bg-white border-2 border-teal-200 rounded-xl p-4 shadow-sm">
                    <div className="text-xs font-semibold text-[#4E2B16]">
                      Daily Net Profit ({selectedDateSnapshot.date})
                    </div>
                    <div
                      className={`font-mono tabular-nums text-xl font-bold mt-1 ${
                        selectedDateSnapshot.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatMoney(selectedDateSnapshot.netProfit, summary.currency)}
                    </div>
                    <div className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-1">
                      {selectedDateSnapshot.invoiceCount === 0 && selectedDateSnapshot.expenseCount === 0
                        ? 'No revenue or expenses on this date'
                        : `${selectedDateSnapshot.revenue > 0 ? `${selectedDateSnapshot.netMarginPct.toFixed(1)}% margin · ` : ''}Gross − Expenses`}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#1C0E05]">
                    As-of-Date Summary · <span className="font-mono text-teal-800">{selectedDateSnapshot.date}</span>
                  </h3>
                  <p className="text-[11px] text-[#4E2B16] mt-0.5">
                    Cumulative Total Revenue, Gross Profit, Net Profit, and Cost of Goods Left through {selectedDateSnapshot.date}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div
                  className="bg-white border border-teal-100 rounded-xl p-3.5"
                  title={`As of ${selectedDateSnapshot.date}: ${m(selectedDateSnapshot.revenueAsOfDate)} total (${selectedDateSnapshot.invoiceCountAsOfDate} invoices, ${m(selectedDateSnapshot.paidRevenueAsOfDate)} paid) · On ${selectedDateSnapshot.date} only: ${m(selectedDateSnapshot.revenue)} (${selectedDateSnapshot.invoiceCount} invoices)`}
                >
                  <div className="text-xs font-medium text-[#4E2B16]">
                    Total Revenue (as of {selectedDateSnapshot.date})
                  </div>
                  <div className="font-mono tabular-nums text-lg font-bold text-[#1C0E05] mt-1">
                    {formatMoney(selectedDateSnapshot.revenueAsOfDate, summary.currency)}
                  </div>
                  <div className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-1">
                    {selectedDateSnapshot.invoiceCountAsOfDate} inv · {selectedDateSnapshot.collectionRateAsOfDatePct.toFixed(1)}% paid
                  </div>
                  <div className="text-[10px] text-[#633A1E] font-mono tabular-nums mt-0.5">
                    On day: {formatMoney(selectedDateSnapshot.revenue, summary.currency)} ({selectedDateSnapshot.invoiceCount} inv)
                  </div>
                </div>

                <div
                  className="bg-white border border-teal-100 rounded-xl p-3.5"
                  title={`As of ${selectedDateSnapshot.date}: ${m(selectedDateSnapshot.grossProfitAsOfDate)} gross profit (${selectedDateSnapshot.grossMarginAsOfDatePct.toFixed(1)}% margin, COGS ${m(selectedDateSnapshot.cogsAsOfDate)}) · On ${selectedDateSnapshot.date} only: ${m(selectedDateSnapshot.grossProfit)}`}
                >
                  <div className="text-xs font-medium text-[#4E2B16]">
                    Gross Profit (as of {selectedDateSnapshot.date})
                  </div>
                  <div
                    className={`font-mono tabular-nums text-lg font-bold mt-1 ${
                      selectedDateSnapshot.grossProfitAsOfDate >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatMoney(selectedDateSnapshot.grossProfitAsOfDate, summary.currency)}
                  </div>
                  <div className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-1">
                    {selectedDateSnapshot.grossMarginAsOfDatePct.toFixed(1)}% margin · COGS {formatMoney(selectedDateSnapshot.cogsAsOfDate, summary.currency)}
                  </div>
                  <div className="text-[10px] text-[#633A1E] font-mono tabular-nums mt-0.5">
                    On day: {formatMoney(selectedDateSnapshot.grossProfit, summary.currency)}
                  </div>
                </div>

                <div
                  className="bg-white border border-teal-100 rounded-xl p-3.5"
                  title={`As of ${selectedDateSnapshot.date}: ${m(selectedDateSnapshot.netProfitAsOfDate)} net profit (${selectedDateSnapshot.netMarginAsOfDatePct.toFixed(1)}% margin, Expenses ${m(selectedDateSnapshot.expensesAsOfDate)} across ${selectedDateSnapshot.expenseCountAsOfDate} entries) · On ${selectedDateSnapshot.date} only: ${m(selectedDateSnapshot.netProfit)}`}
                >
                  <div className="text-xs font-medium text-[#4E2B16]">
                    Net Profit (as of {selectedDateSnapshot.date})
                  </div>
                  <div
                    className={`font-mono tabular-nums text-lg font-bold mt-1 ${
                      selectedDateSnapshot.netProfitAsOfDate >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatMoney(selectedDateSnapshot.netProfitAsOfDate, summary.currency)}
                  </div>
                  <div className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-1">
                    {selectedDateSnapshot.netMarginAsOfDatePct.toFixed(1)}% margin · Exp {formatMoney(selectedDateSnapshot.expensesAsOfDate, summary.currency)}
                  </div>
                  <div className="text-[10px] text-[#633A1E] font-mono tabular-nums mt-0.5">
                    On day: {formatMoney(selectedDateSnapshot.netProfit, summary.currency)}
                  </div>
                </div>

                <div
                  className="bg-white border border-teal-100 rounded-xl p-3.5"
                  title={`As of ${selectedDateSnapshot.date}: Retail value ${m(selectedDateSnapshot.stockLeftRetailValue)} · ${selectedDateSnapshot.unitsLeft.toLocaleString()} units left${selectedDateSnapshot.reversedFuturePurchaseUnits > 0 ? ` · excludes ${selectedDateSnapshot.reversedFuturePurchaseUnits.toLocaleString()} units received after ${selectedDateSnapshot.date}` : ''}${selectedDateSnapshot.excludedFutureItemCount > 0 ? ` · excludes ${selectedDateSnapshot.excludedFutureItemCount} new SKU${selectedDateSnapshot.excludedFutureItemCount === 1 ? '' : 's'} added after ${selectedDateSnapshot.date}` : ''}`}
                >
                  <div className="text-xs font-medium text-[#4E2B16]">
                    Cost of Goods Left in Store (as of {selectedDateSnapshot.date})
                  </div>
                  <div className="font-mono tabular-nums text-lg font-bold text-teal-800 mt-1">
                    {formatMoney(selectedDateSnapshot.stockLeftValue, summary.currency)}
                  </div>
                  <div className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-1">
                    {selectedDateSnapshot.unitsLeft.toLocaleString()} left · Retail {formatMoney(selectedDateSnapshot.stockLeftRetailValue, summary.currency)}
                  </div>
                  <div className="text-[10px] text-[#633A1E] font-mono tabular-nums mt-0.5">
                    Sold on day: {selectedDateSnapshot.unitsSoldOnDate.toLocaleString()} unit{selectedDateSnapshot.unitsSoldOnDate === 1 ? '' : 's'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-white border border-teal-100 rounded-xl p-3.5">
                  <div className="text-xs font-medium text-[#4E2B16]">
                    Opening Cash ({selectedDateSnapshot.date})
                  </div>
                  <div
                    className={`font-mono tabular-nums text-lg font-bold mt-1 ${
                      selectedDateSnapshot.openingCashForDay >= 0 ? 'text-[#1C0E05]' : 'text-red-700'
                    }`}
                  >
                    {formatMoney(selectedDateSnapshot.openingCashForDay, summary.currency)}
                  </div>
                  <div className="text-[11px] text-[#4E2B16] font-mono mt-1 break-words">
                    {selectedDateSnapshot.previousCashDate
                      ? `Carried forward from ${selectedDateSnapshot.previousCashDate} closing`
                      : selectedDateSnapshot.openingCashDate &&
                          selectedDateSnapshot.date < selectedDateSnapshot.openingCashDate
                        ? `Before start date (${selectedDateSnapshot.openingCashDate})`
                        : `Initial balance${selectedDateSnapshot.openingCashDate ? ` (${selectedDateSnapshot.openingCashDate})` : ' (start of business)'}`}
                  </div>
                </div>

                <div className="bg-white border border-teal-100 rounded-xl p-3.5">
                  <div className="text-xs font-medium text-[#4E2B16]">
                    Day Cash Movement ({selectedDateSnapshot.date})
                  </div>
                  <div
                    className={`font-mono tabular-nums text-lg font-bold mt-1 ${
                      selectedDateSnapshot.dayCashCollected -
                        selectedDateSnapshot.dayPaidExpenses -
                        selectedDateSnapshot.dayStockOutflow >=
                      0
                        ? 'text-emerald-700'
                        : 'text-red-700'
                    }`}
                  >
                    {selectedDateSnapshot.dayCashCollected -
                      selectedDateSnapshot.dayPaidExpenses -
                      selectedDateSnapshot.dayStockOutflow >=
                    0
                      ? '+'
                      : ''}
                    {formatMoney(
                      selectedDateSnapshot.dayCashCollected -
                        selectedDateSnapshot.dayPaidExpenses -
                        selectedDateSnapshot.dayStockOutflow,
                      summary.currency
                    )}
                  </div>
                  <div className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-1 break-words">
                    + {formatMoney(selectedDateSnapshot.dayCashCollected, summary.currency)} collected
                    {selectedDateSnapshot.dayCapitalIn > 0
                      ? ` (incl. ${formatMoney(selectedDateSnapshot.dayCapitalIn, summary.currency)} capital)`
                      : ''}{' '}
                    − {formatMoney(selectedDateSnapshot.dayPaidExpenses, summary.currency)} paid exp −{' '}
                    {formatMoney(selectedDateSnapshot.dayStockOutflow, summary.currency)} stock/PO
                  </div>
                </div>

                <div
                  className="bg-white border border-teal-200 rounded-xl p-3.5"
                  title={`Opening ${m(selectedDateSnapshot.openingCashForDay)} + Day Collected ${m(selectedDateSnapshot.dayCashCollected)} (Paid Sales ${m(selectedDateSnapshot.dayPaidRevenue)}${selectedDateSnapshot.dayCreditRepayments > 0 ? ` + Credit Repaid ${m(selectedDateSnapshot.dayCreditRepayments)}` : ''}${selectedDateSnapshot.dayCapitalIn > 0 ? ` + Capital In ${m(selectedDateSnapshot.dayCapitalIn)}` : ''}) − Day Paid Exp ${m(selectedDateSnapshot.dayPaidExpenses)} − Day Stock/PO ${m(selectedDateSnapshot.dayStockOutflow)}`}
                >
                  <div className="text-xs font-medium text-[#4E2B16]">
                    Closing Cash at Hand ({selectedDateSnapshot.date})
                  </div>
                  <div
                    className={`font-mono tabular-nums text-lg font-bold mt-1 ${
                      selectedDateSnapshot.cashAtHand >= 0 ? 'text-teal-700' : 'text-red-700'
                    }`}
                  >
                    {formatMoney(selectedDateSnapshot.cashAtHand, summary.currency)}
                  </div>
                  <div className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-1 break-words">
                    Carries forward as next day&apos;s Opening Cash
                    {selectedDateSnapshot.cashAtHandUnpaidExpensesExcluded > 0
                      ? ` · Excl. ${formatMoney(selectedDateSnapshot.cashAtHandUnpaidExpensesExcluded, summary.currency)} unpaid bills`
                      : ''}
                  </div>
                </div>
              </div>

              <div className="bg-white border border-teal-100 rounded-xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <h4 className="font-display text-xs font-bold text-[#1C0E05]">
                    Executive Takeaways · {selectedDateSnapshot.date}
                  </h4>
                  <span className="text-[11px] font-mono text-[#633A1E]">
                    {selectedDateSnapshot.invoiceCount} sale{selectedDateSnapshot.invoiceCount === 1 ? '' : 's'} · {selectedDateSnapshot.expenseCount} exp · {selectedDateSnapshot.receivedPurchaseCount} PO
                  </span>
                </div>
                <ul className="space-y-1.5 text-[12.5px] text-[#2E170A] leading-relaxed">
                  {selectedDateSnapshot.highlights.map((text, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="font-mono text-[11px] font-semibold text-teal-700 mt-0.5 shrink-0">
                        0{idx + 1}.
                      </span>
                      <span>{text}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Sales Recorded on Selected Date */}
              <div className="bg-white border border-teal-100 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-display text-xs font-bold text-[#1C0E05]">
                      Sales Recorded on {selectedDateSnapshot.date}
                    </h4>
                    <p className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-0.5">
                      {selectedDateSales.length} sale{selectedDateSales.length === 1 ? '' : 's'} · {selectedDateSalesStats.quantity.toLocaleString()} units
                      {selectedDateSales.length > 0 ? ` · Total ${m(selectedDateSalesStats.total)}` : ''}
                      {selectedDateSnapshot.paidRevenue > 0 || selectedDateSnapshot.revenue !== selectedDateSalesStats.total
                        ? ` · Cash rev ${m(selectedDateSnapshot.revenue)}`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate('sales');
                    }}
                    className="no-print inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                  >
                    <span>Open Sales</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                {selectedDateSales.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-[#4E2B16]">
                          <th className="py-2 px-4">Invoice</th>
                          <th className="py-2 px-3">Item</th>
                          <th className="py-2 px-3">Customer</th>
                          <th className="py-2 px-3 text-right">Qty</th>
                          <th className="py-2 px-3">Status</th>
                          <th className="py-2 px-4 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedDateSales.map((sale) => {
                          const statusColor =
                            sale.status === 'Paid'
                              ? 'text-emerald-700'
                              : sale.status === 'Overdue'
                                ? 'text-red-700'
                                : 'text-amber-700';
                          return (
                            <tr key={sale.id} className="hover:bg-slate-50/70">
                              <td className="py-2 px-4 font-mono text-[#2E170A] whitespace-nowrap">
                                {sale.invoiceNo || '—'}
                              </td>
                              <td className="py-2 px-3 font-medium text-[#1C0E05]">
                                {sale.itemDescription || 'Sale item'}
                              </td>
                              <td className="py-2 px-3 text-[#3E200F] whitespace-nowrap">
                                {sale.customerName || 'Walk-in'}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-[#2E170A]">
                                {(Number(sale.quantity) || 0).toLocaleString()}
                              </td>
                              <td className={`py-2 px-3 text-xs font-medium whitespace-nowrap ${statusColor}`}>
                                {sale.status || 'Paid'}
                              </td>
                              <td className="py-2 px-4 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                                {m(Number(sale.total) || 0)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-slate-200 bg-slate-50/80">
                          <td colSpan={3} className="py-2 px-4 text-xs font-display font-bold text-[#1C0E05]">
                            Total for {selectedDateSnapshot.date}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-xs font-semibold text-[#1C0E05]">
                            {selectedDateSalesStats.quantity.toLocaleString()}
                          </td>
                          <td className="py-2 px-3 text-[11px] font-mono text-[#4E2B16] whitespace-nowrap">
                            Paid {m(selectedDateSnapshot.paidRevenue)}
                          </td>
                          <td className="py-2 px-4 text-right font-mono tabular-nums text-[13px] font-bold text-teal-800 whitespace-nowrap">
                            {m(selectedDateSalesStats.total)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                ) : (
                  <p className="px-4 py-3 text-xs text-[#4E2B16]">
                    No sales recorded on {selectedDateSnapshot.date}.
                  </p>
                )}
              </div>

              {/* Expenses Recorded on Selected Date */}
              <div className="bg-white border border-teal-100 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-display text-xs font-bold text-[#1C0E05]">
                      Expenses Recorded on {selectedDateSnapshot.date}
                    </h4>
                    <p className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-0.5">
                      {selectedDateExpenses.length} entr{selectedDateExpenses.length === 1 ? 'y' : 'ies'} · Total {m(selectedDateSnapshot.expenses)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate('expenses');
                    }}
                    className="no-print inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                  >
                    <span>Open Expenses</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                {selectedDateExpenses.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-[#4E2B16]">
                          <th className="py-2 px-4">Ref</th>
                          <th className="py-2 px-3">Category</th>
                          <th className="py-2 px-3">Description</th>
                          <th className="py-2 px-3">Vendor</th>
                          <th className="py-2 px-3">Status</th>
                          <th className="py-2 px-4 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedDateExpenses.map((exp) => {
                          const statusColor =
                            exp.status === 'Paid'
                              ? 'text-emerald-700'
                              : exp.status === 'Pending'
                                ? 'text-amber-700'
                                : 'text-[#3E200F]';
                          return (
                            <tr key={exp.id} className="hover:bg-slate-50/70">
                              <td className="py-2 px-4 font-mono text-[#2E170A] whitespace-nowrap">
                                {exp.refNo || '—'}
                              </td>
                              <td className="py-2 px-3 text-[#3E200F] whitespace-nowrap">
                                {exp.category || '—'}
                              </td>
                              <td className="py-2 px-3 font-medium text-[#1C0E05]">
                                {exp.description || 'Expense'}
                              </td>
                              <td className="py-2 px-3 text-[#3E200F] whitespace-nowrap">
                                {exp.vendor || '—'}
                              </td>
                              <td className={`py-2 px-3 text-xs font-medium whitespace-nowrap ${statusColor}`}>
                                {exp.status}
                              </td>
                              <td className="py-2 px-4 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                                {m(Number(exp.amount) || 0)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-slate-200 bg-slate-50/80">
                          <td colSpan={5} className="py-2 px-4 text-xs font-display font-bold text-[#1C0E05]">
                            Total Expenses on {selectedDateSnapshot.date}
                          </td>
                          <td className="py-2 px-4 text-right font-mono tabular-nums text-[13px] font-bold text-teal-800 whitespace-nowrap">
                            {m(selectedDateSnapshot.expenses)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                ) : (
                  <p className="px-4 py-3 text-xs text-[#4E2B16]">
                    No expenses recorded on {selectedDateSnapshot.date}.
                  </p>
                )}
              </div>

              {/* Stock Purchases Recorded on Selected Date */}
              <div className="bg-white border border-teal-100 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-display text-xs font-bold text-[#1C0E05]">
                      Stock Purchases Recorded on {selectedDateSnapshot.date}
                    </h4>
                    <p className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-0.5">
                      {selectedDatePurchaseStats.receivedCount} received PO{selectedDatePurchaseStats.receivedCount === 1 ? '' : 's'} · Received {m(selectedDatePurchaseStats.receivedTotal)}
                      {selectedDatePurchaseStats.orderedTotal > 0
                        ? ` · Ordered ${m(selectedDatePurchaseStats.orderedTotal)}`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate('purchases');
                    }}
                    className="no-print inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                  >
                    <span>Open Purchases</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                {selectedDatePurchasesOnDay.length > 0 ? (
                  <div className="overflow-x-auto max-h-[320px] overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                      <thead className="sticky top-0 z-10">
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-[#4E2B16]">
                          <th className="py-2 px-4">PO No</th>
                          <th className="py-2 px-3">Item</th>
                          <th className="py-2 px-3">Supplier</th>
                          <th className="py-2 px-3 text-right">Qty</th>
                          <th className="py-2 px-3">Status</th>
                          <th className="py-2 px-4 text-right">Total Cost</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedDatePurchasesOnDay.map((po) => {
                          const statusColor =
                            po.status === 'Received'
                              ? 'text-emerald-700'
                              : po.status === 'Ordered'
                                ? 'text-amber-700'
                                : 'text-[#3E200F]';
                          return (
                            <tr key={po.id} className="hover:bg-slate-50/70">
                              <td className="py-2 px-4 font-mono text-[#2E170A] whitespace-nowrap">
                                {po.purchaseNo || '—'}
                              </td>
                              <td className="py-2 px-3 font-medium text-[#1C0E05]">
                                {po.itemName || 'Stock item'}
                              </td>
                              <td className="py-2 px-3 text-[#3E200F] whitespace-nowrap">
                                {po.supplier || '—'}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-[#2E170A]">
                                {(Number(po.quantity) || 0).toLocaleString()}
                              </td>
                              <td className={`py-2 px-3 text-xs font-medium whitespace-nowrap ${statusColor}`}>
                                {po.status}
                              </td>
                              <td className="py-2 px-4 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                                {m(Number(po.totalCost) || 0)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot className="sticky bottom-0 z-10">
                        <tr className="border-t border-slate-200 bg-slate-50">
                          <td colSpan={3} className="py-2 px-4 text-xs font-display font-bold text-[#1C0E05]">
                            Received Total on {selectedDateSnapshot.date}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-xs font-semibold text-[#1C0E05]">
                            {selectedDatePurchaseStats.receivedQty.toLocaleString()}
                          </td>
                          <td className="py-2 px-3 text-[11px] font-mono text-[#4E2B16] whitespace-nowrap">
                            {selectedDatePurchaseStats.receivedCount} PO{selectedDatePurchaseStats.receivedCount === 1 ? '' : 's'}
                          </td>
                          <td className="py-2 px-4 text-right font-mono tabular-nums text-[13px] font-bold text-teal-800 whitespace-nowrap">
                            {m(selectedDatePurchaseStats.receivedTotal)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                ) : (
                  <p className="px-4 py-3 text-xs text-[#4E2B16]">
                    No stock purchases recorded on {selectedDateSnapshot.date}.
                  </p>
                )}
              </div>
            </div>
          ) : null}

          {showFullPeriod ? (
          <>
          {/* Headline KPI Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-[#4E2B16]">Total Revenue</div>
              <div className="font-mono tabular-nums text-xl font-bold text-[#1C0E05] mt-1">
                {formatMoney(summary.revenue, summary.currency)}
              </div>
              <div className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-1">
                {summary.collectionRatePct.toFixed(1)}% collected · Avg {formatMoney(summary.avgInvoice, summary.currency)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-[#4E2B16]">Gross Profit</div>
              <div className="font-mono tabular-nums text-xl font-bold text-emerald-700 mt-1">
                {formatMoney(summary.grossProfit, summary.currency)}
              </div>
              <div className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-1">
                {summary.grossMarginPct.toFixed(1)}% gross margin
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-[#4E2B16]">Net Profit</div>
              <div
                className={`font-mono tabular-nums text-xl font-bold mt-1 ${
                  summary.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {formatMoney(summary.netProfit, summary.currency)}
              </div>
              <div className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-1">
                {summary.netMarginPct.toFixed(1)}% net margin · OpEx {summary.opexRatioPct.toFixed(1)}%
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-[#4E2B16]">
                Cash at Hand{summary.cashAtHandDate ? ` · ${summary.cashAtHandDate}` : ''}
              </div>
              <div
                className={`font-mono tabular-nums text-xl font-bold mt-1 ${
                  summary.cashAtHand >= 0 ? 'text-teal-700' : 'text-red-700'
                }`}
              >
                {formatMoney(summary.cashAtHand, summary.currency)}
              </div>
              <div
                className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-1 break-words"
                title={`Opening ${m(summary.openingCashForDay)} (${summary.previousCashDate ? `from ${summary.previousCashDate}` : 'initial'}) + Day Collected ${m(summary.dayCashCollected)}${summary.cashAtHandCapitalInOnDate > 0 ? ` (incl. ${m(summary.cashAtHandCapitalInOnDate)} capital)` : ''} − Day Paid Exp ${m(summary.dayPaidExpenses)} − Day Stock/PO ${m(summary.dayStockOutflow)}`}
              >
                Open {formatMoney(summary.openingCashForDay, summary.currency)} + Day{' '}
                {formatMoney(summary.dayCashCollected, summary.currency)} − (Exp{' '}
                {formatMoney(summary.dayPaidExpenses, summary.currency)} + Stock{' '}
                {formatMoney(summary.dayStockOutflow, summary.currency)})
              </div>
              <div className="text-[10px] text-[#633A1E] font-mono mt-0.5 break-words">
                {summary.previousCashDate
                  ? `Opened from ${summary.previousCashDate} closing`
                  : summary.cashAtHandDate
                    ? `Started from initial balance${summary.openingCashDate ? ` (${summary.openingCashDate})` : ''}`
                    : 'No dated entries'}
                {summary.cashAtHandUnpaidExpensesExcluded > 0
                  ? ` · Excl. ${formatMoney(summary.cashAtHandUnpaidExpensesExcluded, summary.currency)} unpaid bills`
                  : ''}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-[#4E2B16]">Cost of Goods Left in Store (Current)</div>
              <div className="font-mono tabular-nums text-xl font-bold text-teal-800 mt-1">
                {formatMoney(summary.stockLeftValue, summary.currency)}
              </div>
              <div className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-1">
                {summary.totalUnitsLeft.toLocaleString()} units left · Retail {formatMoney(summary.stockLeftRetailValue, summary.currency)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-[#4E2B16]">
                Cumulative Stock / Purchases
                {summary.cashAtHandStockDate
                  ? ` · as of ${summary.cashAtHandStockDate}`
                  : summary.cashAtHandDate
                    ? ` · as of ${summary.cashAtHandDate}`
                    : ''}
              </div>
              <div className="font-mono tabular-nums text-xl font-bold text-[#1C0E05] mt-1">
                {formatMoney(summary.cashAtHandStockTotal, summary.currency)}
              </div>
              <div className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-1 break-words">
                {summary.cashAtHandPurchaseCount} PO ({formatMoney(summary.cashAtHandPurchaseTotal, summary.currency)}) + {summary.cashAtHandInventoryCount} opening inv ({formatMoney(summary.cashAtHandInventoryValue, summary.currency)})
              </div>
            </div>
          </div>

          {/* Executive Key Takeaways */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="font-display text-sm font-bold text-[#1C0E05]">Executive Takeaways</h3>
              <span className="text-[11px] font-mono text-[#633A1E]">
                Generated {summary.generatedAt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })}
              </span>
            </div>
            <ul className="space-y-2 text-[13px] text-[#2E170A] leading-relaxed">
              {summary.highlights.map((text, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="font-mono text-[11px] font-semibold text-teal-700 mt-0.5 shrink-0">
                    0{idx + 1}.
                  </span>
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Financial Year Roll-Forward: Stock, Cash, Carried-Forward Balances & Year Status */}
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-bold text-[#1C0E05] flex items-center justify-between gap-2">
                  <span>Stock Value Roll-Forward (at Cost)</span>
                  <span className="text-[11px] font-mono text-teal-800 font-semibold">
                    {summary.yearReport ? `FY ${summary.yearReport.year}` : 'All Years'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 mt-3 pt-3 border-t border-slate-100">
                  <div>
                    <div className="text-[11px] text-[#4E2B16]">
                      Opening Stock (1 Jan{summary.yearReport ? ` ${summary.yearReport.year}` : ''})
                    </div>
                    <div className="font-mono tabular-nums text-base font-bold text-[#1C0E05] mt-0.5">
                      {formatMoney(summary.openingStockValue, summary.currency)}
                    </div>
                    {summary.yearReport ? (
                      <div className="text-[10px] font-mono text-[#633A1E] mt-0.5">
                        {summary.yearReport.openingStockUnits.toLocaleString()} units carried from 31 Dec {summary.yearReport.yearNumber - 1}
                      </div>
                    ) : null}
                  </div>
                  <div>
                    <div className="text-[11px] text-[#4E2B16]">
                      Closing Stock ({summary.yearReport ? summary.yearReport.periodEnd : 'Today'})
                    </div>
                    <div className="font-mono tabular-nums text-base font-bold text-teal-800 mt-0.5">
                      {formatMoney(summary.closingStockValue, summary.currency)}
                    </div>
                    {summary.yearReport ? (
                      <div className="text-[10px] font-mono text-[#633A1E] mt-0.5">
                        {summary.yearReport.closingStockUnits.toLocaleString()} units remaining at cost
                      </div>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 mt-2.5 pt-2 border-t border-slate-100">
                  <span className="text-[11px] text-[#633A1E]">
                    Carried-forward stock keeps item quantities &amp; unit costs and does not count as new revenue, purchases, or profit.
                  </span>
                  {summary.yearReport ? (
                    <button
                      type="button"
                      onClick={() => setShowStockItems((prev) => !prev)}
                      className="no-print text-[11px] font-semibold text-teal-700 hover:text-teal-800 cursor-pointer shrink-0"
                    >
                      {showStockItems ? 'Hide Stock Items' : 'View Stock Items'}
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-bold text-[#1C0E05] flex items-center justify-between gap-2">
                  <span>Cash at Hand Roll-Forward</span>
                  <span className="text-[11px] font-mono text-teal-800 font-semibold">
                    {summary.yearReport ? `FY ${summary.yearReport.year}` : 'All Years'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 mt-3 pt-3 border-t border-slate-100">
                  <div>
                    <div className="text-[11px] text-[#4E2B16]">
                      Opening Cash (1 Jan{summary.yearReport ? ` ${summary.yearReport.year}` : ''})
                    </div>
                    <div className="font-mono tabular-nums text-base font-bold text-[#1C0E05] mt-0.5">
                      {formatMoney(summary.openingCashYear, summary.currency)}
                    </div>
                    {summary.yearReport ? (
                      <div className="text-[10px] font-mono text-[#633A1E] mt-0.5">
                        From 31 Dec {summary.yearReport.yearNumber - 1} close
                      </div>
                    ) : null}
                  </div>
                  <div>
                    <div className="text-[11px] text-[#4E2B16]">
                      Closing Cash ({summary.yearReport ? summary.yearReport.periodEnd : 'Today'})
                    </div>
                    <div className={`font-mono tabular-nums text-base font-bold mt-0.5 ${summary.closingCashYear >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                      {formatMoney(summary.closingCashYear, summary.currency)}
                    </div>
                    {summary.yearReport && summary.yearReport.priorYearDebtCollected > 0 ? (
                      <div className="text-[10px] font-mono text-emerald-700 mt-0.5">
                        +{m(summary.yearReport.priorYearDebtCollected)} old debt collected (included in FY revenue)
                      </div>
                    ) : null}
                  </div>
                </div>
                <div className="text-[11px] text-[#633A1E] mt-2.5 pt-2 border-t border-slate-100">
                  Closing cash on 31 Dec carries forward to 1 Jan. It is excluded from new revenue and profit.
                </div>
              </div>
            </div>

            {/* Expandable Carried-Forward Stock Items Table (visible on print if toggled open) */}
            {summary.yearReport && showStockItems ? (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-display text-xs font-bold text-[#1C0E05]">
                      {stockItemsTab === 'opening'
                        ? `Opening Stock Carried Into FY ${summary.yearReport.year} (1 Jan ${summary.yearReport.year})`
                        : `Closing Stock Valuation (${summary.yearReport.periodEnd})`}
                    </h4>
                    <p className="text-[11px] text-[#4E2B16] mt-0.5">
                      Item-level quantities and unit costs carried forward at cost
                    </p>
                  </div>
                  <div className="no-print flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setStockItemsTab('opening')}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        stockItemsTab === 'opening' ? 'bg-[#0F172A] text-white' : 'bg-slate-100 text-[#2E170A]'
                      }`}
                    >
                      Opening (1 Jan)
                    </button>
                    <button
                      type="button"
                      onClick={() => setStockItemsTab('closing')}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        stockItemsTab === 'closing' ? 'bg-[#0F766E] text-white' : 'bg-slate-100 text-[#2E170A]'
                      }`}
                    >
                      Closing ({summary.yearReport.periodEnd})
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto max-h-[300px] overflow-y-auto kpi-print-expand">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-[#4E2B16]">
                        <th className="py-2 px-4">SKU</th>
                        <th className="py-2 px-3">Item</th>
                        <th className="py-2 px-3">Unit</th>
                        <th className="py-2 px-3 text-right">Quantity</th>
                        <th className="py-2 px-3 text-right">Unit Cost</th>
                        <th className="py-2 px-4 text-right">Cost Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(stockItemsTab === 'opening'
                        ? summary.yearReport.openingStockItems
                        : summary.yearReport.closingStockItems
                      ).map((item) => (
                        <tr key={item.itemId} className="hover:bg-slate-50/70">
                          <td className="py-2 px-4 font-mono text-[#2E170A]">{item.sku}</td>
                          <td className="py-2 px-3 font-medium text-[#1C0E05]">{item.name}</td>
                          <td className="py-2 px-3 text-[#4E2B16]">{item.unit}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">{item.quantity.toLocaleString()}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">{m(item.unitCost)}</td>
                          <td className="py-2 px-4 text-right font-mono tabular-nums font-semibold text-[#1C0E05]">{m(item.costValue)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-slate-200 bg-slate-50 font-semibold">
                        <td colSpan={3} className="py-2 px-4 text-[#1C0E05]">Total</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {(stockItemsTab === 'opening'
                            ? summary.yearReport.openingStockUnits
                            : summary.yearReport.closingStockUnits
                          ).toLocaleString()}
                        </td>
                        <td className="py-2 px-3" />
                        <td className="py-2 px-4 text-right font-mono tabular-nums text-teal-800">
                          {m(
                            stockItemsTab === 'opening'
                              ? summary.yearReport.openingStockValue
                              : summary.yearReport.closingStockValue
                          )}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            ) : null}

            {/* Unpaid Customer Debts & Supplier Balances (visible across years) */}
            {summary.yearReport ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-bold text-[#1C0E05]">Unpaid Customer Debts (Carried Visible)</span>
                    <span className="font-mono tabular-nums text-sm font-bold text-amber-700">
                      {m(summary.yearReport.unpaidCustomerDebts)}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#633A1E] mt-1">
                    {summary.yearReport.unpaidCustomerDebtItems.length} collectible balance{summary.yearReport.unpaidCustomerDebtItems.length === 1 ? '' : 's'} as of {summary.yearReport.periodEnd} · Credit given in FY {summary.yearReport.year}: <span className="font-mono font-semibold">{m(summary.yearReport.creditGiven)}</span>. Debt repayments count as revenue in the year received.
                  </p>
                  {summary.yearReport.priorYearDebtCollected > 0 ? (
                    <div className="mt-2 px-2.5 py-1.5 rounded bg-emerald-50 border border-emerald-200 text-[11px] font-medium text-emerald-800">
                      Old debts collected in FY {summary.yearReport.year}: <span className="font-mono font-bold">{m(summary.yearReport.priorYearDebtCollected)}</span> (included in FY revenue &amp; proportional COGS)
                    </div>
                  ) : null}
                  {summary.yearReport.writtenOffDebts > 0 ? (
                    <div className="mt-1.5 text-[11px] text-slate-600">
                      Written-off debts excluded from revenue &amp; debts: <span className="font-mono font-semibold">{m(summary.yearReport.writtenOffDebts)}</span>
                    </div>
                  ) : null}
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-bold text-[#1C0E05]">Unpaid Supplier Balances (Carried Visible)</span>
                    <span className="font-mono tabular-nums text-sm font-bold text-[#1C0E05]">
                      {m(summary.yearReport.supplierBalances)}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#633A1E] mt-1">
                    {summary.yearReport.supplierBalanceItems.length} ordered purchase{summary.yearReport.supplierBalanceItems.length === 1 ? '' : 's'} awaiting settlement/receipt as of {summary.yearReport.periodEnd}.
                  </p>
                </div>
              </div>
            ) : null}
          </div>

          {/* Financial Year Monthly P&L Table (Jan–Dec, EAT) + YTD / Full Year Total */}
          {summary.yearReport ? (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#1C0E05]">
                    FY {summary.yearReport.year} Monthly P&amp;L (Jan–Dec, EAT)
                  </h3>
                  <p className="text-[11px] text-[#4E2B16] mt-0.5">
                    {summary.yearReport.isYtd
                      ? `Year-to-date from 1 Jan ${summary.yearReport.year} to ${summary.yearReport.periodEnd} (EAT) · Resets to zero on 1 January`
                      : `Full financial year: 1 Jan ${summary.yearReport.year} to 31 Dec ${summary.yearReport.year} (EAT) · Historical records preserved`}
                  </p>
                </div>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-[#2E170A]">
                  GP = Rev − COGS · NP = GP − Exp
                </span>
              </div>
              <div className="overflow-x-auto kpi-print-expand">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-[#4E2B16]">
                      <th className="py-2.5 px-4">Month</th>
                      <th className="py-2.5 px-3 text-right">Revenue</th>
                      <th className="py-2.5 px-3 text-right">COGS</th>
                      <th className="py-2.5 px-3 text-right">Gross Profit</th>
                      <th className="py-2.5 px-3 text-right">Expenses</th>
                      <th className="py-2.5 px-3 text-right">Net Profit</th>
                      <th className="py-2.5 px-4 text-right">Net Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.yearReport.months.map((row) => (
                      <tr
                        key={row.monthKey}
                        className={row.isFuture ? 'text-slate-400 bg-slate-50/40' : 'hover:bg-slate-50/80'}
                      >
                        <td className="py-2 px-4 font-mono font-semibold whitespace-nowrap">
                          {row.label}
                          {row.isFuture ? <span className="ml-1.5 text-[10px] font-normal">(upcoming)</span> : null}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">{m(row.revenue)}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">{m(row.cogs)}</td>
                        <td className={`py-2 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${row.isFuture ? '' : row.grossProfit >= 0 ? 'text-teal-700' : 'text-red-700'}`}>
                          {m(row.grossProfit)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">{m(row.expenses)}</td>
                        <td className={`py-2 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${row.isFuture ? '' : row.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                          {m(row.netProfit)}
                        </td>
                        <td className="py-2 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          {row.revenue > 0 ? `${row.netMarginPct.toFixed(1)}%` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-300 bg-slate-50 text-xs font-bold">
                      <td className="py-2.5 px-4 font-display text-[#1C0E05] whitespace-nowrap">
                        {summary.yearReport.isYtd
                          ? `YTD Total (1 Jan – ${summary.yearReport.periodEnd})`
                          : `Full Year Total (FY ${summary.yearReport.year})`}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">{m(summary.yearReport.revenue)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">{m(summary.yearReport.cogs)}</td>
                      <td className={`py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap ${summary.yearReport.grossProfit >= 0 ? 'text-teal-700' : 'text-red-700'}`}>
                        {m(summary.yearReport.grossProfit)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">{m(summary.yearReport.expenses)}</td>
                      <td className={`py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap ${summary.yearReport.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                        {m(summary.yearReport.netProfit)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {summary.yearReport.revenue > 0 ? `${summary.yearReport.netMarginPct.toFixed(1)}%` : '—'}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ) : null}

          {/* Expense Breakdown by Category (Monthly Matrix + Year Total when FY selected) */}
          {summary.yearReport ? (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100">
                <h3 className="font-display text-sm font-bold text-[#1C0E05]">
                  Expense Breakdown by Category — Monthly &amp; Year Total (FY {summary.yearReport.year})
                </h3>
                <p className="text-[11px] text-[#4E2B16] mt-0.5">
                  Operating expenses broken down by category across Jan–Dec and total for FY {summary.yearReport.year}
                </p>
              </div>
              {summary.yearReport.expenseCategoryMatrix.length > 0 ? (
                <div className="overflow-x-auto kpi-print-expand">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-medium text-[#4E2B16]">
                        <th className="py-2 px-3 sticky left-0 bg-slate-50 z-10 min-w-[140px]">Category</th>
                        {YEAR_CLOSE_MONTH_LABELS.map((mo) => (
                          <th key={mo} className="py-2 px-2 text-right whitespace-nowrap">{mo}</th>
                        ))}
                        <th className="py-2 px-3 text-right whitespace-nowrap">Year Total</th>
                        <th className="py-2 px-3 text-right whitespace-nowrap">%</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {summary.yearReport.expenseCategoryMatrix.map((row) => (
                        <tr key={row.category} className="hover:bg-slate-50/70">
                          <td className="py-2 px-3 font-semibold text-[#1C0E05] sticky left-0 bg-white z-10 whitespace-nowrap">
                            {row.category}
                          </td>
                          {row.monthly.map((val, idx) => (
                            <td
                              key={`${row.category}-${idx}`}
                              className={`py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap ${
                                val > 0 ? 'text-[#1C0E05]' : 'text-slate-300'
                              }`}
                            >
                              {val > 0 ? Math.round(val).toLocaleString() : '—'}
                            </td>
                          ))}
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-[#1C0E05] whitespace-nowrap">
                            {m(row.total)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-teal-800 whitespace-nowrap">
                            {row.percentage.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-slate-300 bg-slate-50 font-bold text-[#1C0E05]">
                        <td className="py-2 px-3 sticky left-0 bg-slate-50 z-10">Total OpEx</td>
                        {summary.yearReport.monthlyExpenseTotals.map((val, idx) => (
                          <td key={`tot-${idx}`} className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                            {val > 0 ? Math.round(val).toLocaleString() : '—'}
                          </td>
                        ))}
                        <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {m(summary.yearReport.expenses)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-teal-800 whitespace-nowrap">
                          100.0%
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : (
                <p className="px-5 py-4 text-xs text-[#4E2B16]">
                  No operating expenses recorded in FY {summary.yearReport.year}.
                </p>
              )}
            </div>
          ) : summary.expenseCategoryBreakdown.length > 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100">
                <h3 className="font-display text-sm font-bold text-[#1C0E05]">
                  Expense Breakdown by Category (All Years)
                </h3>
                <p className="text-[11px] text-[#4E2B16] mt-0.5">
                  Operating expenses categorized by type and share of total OpEx
                </p>
              </div>
              <div className="overflow-x-auto kpi-print-expand">
                <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-[#4E2B16]">
                      <th className="py-2.5 px-5">Expense Category</th>
                      <th className="py-2.5 px-3 text-right">Entries</th>
                      <th className="py-2.5 px-3 text-right">Total Amount</th>
                      <th className="py-2.5 px-5 text-right">% of OpEx</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.expenseCategoryBreakdown.map((row) => (
                      <tr key={row.category} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-5 font-semibold text-[#1C0E05]">
                          {row.category}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#3E200F]">
                          {row.count}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#1C0E05]">
                          {m(row.amount)}
                        </td>
                        <td className="py-2.5 px-5 text-right font-mono tabular-nums text-teal-800">
                          {row.percentage.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-200 bg-slate-50/80 text-xs">
                      <td className="py-2.5 px-5 font-display font-bold text-[#1C0E05]">
                        Total OpEx
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1C0E05]">
                        {summary.expenseCategoryBreakdown.reduce((sum, r) => sum + r.count, 0)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#1C0E05]">
                        {m(summary.expenses)}
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono tabular-nums font-bold text-teal-800">
                        100.0%
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ) : null}

          {/* Gross Profit & Net Profit by Month Summary */}
          {monthlyRows.length > 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#1C0E05]">
                    Gross Profit &amp; Net Profit by Month
                  </h3>
                  <p className="text-[11px] text-[#4E2B16] mt-0.5">
                    Monthly profitability comparison across {monthCount} month{monthCount === 1 ? '' : 's'} (Revenue − COGS = Gross Profit · Gross Profit − Expenses = Net Profit)
                  </p>
                </div>
                {activeMonth !== 'all' ? (
                  <button
                    type="button"
                    onClick={() => setSelectedMonth('all')}
                    className="no-print text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                  >
                    Show All Months
                  </button>
                ) : null}
              </div>

              {/* 4-Card Monthly Profit Highlights */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 p-4 bg-slate-50/70 border-b border-slate-100">
                <div className="bg-white border border-slate-200 rounded-lg p-3">
                  <div className="text-[11px] font-medium text-[#4E2B16]">Avg Monthly Gross Profit</div>
                  <div
                    className={`font-mono tabular-nums text-sm sm:text-base font-bold mt-0.5 ${
                      avgGrossProfit >= 0 ? 'text-teal-700' : 'text-red-700'
                    }`}
                  >
                    {formatMoney(avgGrossProfit, summary.currency)}
                  </div>
                  <div className="text-[10px] text-[#633A1E] font-mono tabular-nums mt-0.5">
                    {overallGrossMarginPct.toFixed(1)}% weighted margin
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-3">
                  <div className="text-[11px] font-medium text-[#4E2B16]">Avg Monthly Net Profit</div>
                  <div
                    className={`font-mono tabular-nums text-sm sm:text-base font-bold mt-0.5 ${
                      avgNetProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatMoney(avgNetProfit, summary.currency)}
                  </div>
                  <div className="text-[10px] text-[#633A1E] font-mono tabular-nums mt-0.5">
                    {overallNetMarginPct.toFixed(1)}% weighted margin
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-3">
                  <div className="text-[11px] font-medium text-[#4E2B16]">Best Gross Profit Month</div>
                  <div className="font-mono tabular-nums text-sm sm:text-base font-bold text-teal-800 mt-0.5">
                    {bestGrossMonth ? formatMoney(bestGrossMonth.grossProfit, summary.currency) : '—'}
                  </div>
                  <div className="text-[10px] text-[#633A1E] font-mono mt-0.5">
                    {bestGrossMonth ? `${bestGrossMonth.label} (${bestGrossMonth.grossMarginPct.toFixed(1)}%)` : '—'}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-3">
                  <div className="text-[11px] font-medium text-[#4E2B16]">Best Net Profit Month</div>
                  <div
                    className={`font-mono tabular-nums text-sm sm:text-base font-bold mt-0.5 ${
                      bestNetMonth && bestNetMonth.netProfit < 0 ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {bestNetMonth ? formatMoney(bestNetMonth.netProfit, summary.currency) : '—'}
                  </div>
                  <div className="text-[10px] text-[#633A1E] font-mono mt-0.5">
                    {bestNetMonth ? `${bestNetMonth.label} (${bestNetMonth.netMarginPct.toFixed(1)}%)` : '—'}
                  </div>
                </div>
              </div>

              {/* Comparison Bar Chart */}
              <div className="p-4 sm:p-5 border-b border-slate-100">
                <div className="h-[230px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={profitChartData} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 11, fill: '#4E2B16' }}
                        axisLine={{ stroke: '#CBD5E1' }}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={(val: number) => formatMoney(val, summary.currency)}
                        tick={{ fontSize: 10, fill: '#4E2B16' }}
                        axisLine={false}
                        tickLine={false}
                        width={116}
                      />
                      <ReferenceLine y={0} stroke="#94A3B8" strokeWidth={1} />
                      <Tooltip
                        cursor={{ fill: 'rgba(15, 118, 110, 0.06)' }}
                        content={({ active, payload }) => {
                          if (!active || !payload || payload.length === 0) return null;
                          const row = payload[0].payload as (typeof profitChartData)[number];
                          return (
                            <div className="bg-white border border-slate-200 rounded-xl shadow-lg p-3 text-xs space-y-1 min-w-[210px]">
                              <div className="font-display font-bold text-[#1C0E05] border-b border-slate-100 pb-1">
                                {row.name}
                              </div>
                              <div className="flex justify-between gap-4 font-mono tabular-nums">
                                <span className="text-[#4E2B16]">Revenue</span>
                                <span className="font-semibold text-[#1C0E05]">{m(row.revenue)}</span>
                              </div>
                              <div className="flex justify-between gap-4 font-mono tabular-nums">
                                <span className="text-[#4E2B16]">COGS</span>
                                <span className="text-[#2E170A]">{m(row.cogs)}</span>
                              </div>
                              <div className="flex justify-between gap-4 font-mono tabular-nums pt-1 border-t border-slate-100">
                                <span className="text-teal-700 font-semibold">Gross Profit</span>
                                <span className="font-bold text-teal-700">
                                  {m(row.grossProfit)} ({row.grossMarginPct.toFixed(1)}%)
                                </span>
                              </div>
                              <div className="flex justify-between gap-4 font-mono tabular-nums">
                                <span className="text-[#4E2B16]">Expenses</span>
                                <span className="text-[#2E170A]">{m(row.expenses)}</span>
                              </div>
                              <div className="flex justify-between gap-4 font-mono tabular-nums pt-1 border-t border-slate-100">
                                <span className={row.netProfit >= 0 ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                                  Net Profit
                                </span>
                                <span className={`font-bold ${row.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                                  {m(row.netProfit)} ({row.netMarginPct.toFixed(1)}%)
                                </span>
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Legend
                        wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }}
                        iconType="square"
                      />
                      <Bar
                        dataKey="grossProfit"
                        name="Gross Profit"
                        fill="#0F766E"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={34}
                      />
                      <Bar
                        dataKey="netProfit"
                        name="Net Profit"
                        fill="#14532D"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={34}
                      >
                        {profitChartData.map((entry) => (
                          <Cell
                            key={entry.monthKey}
                            fill={entry.netProfit >= 0 ? '#14532D' : '#BE123C'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Focused Monthly Profit Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-[#4E2B16]">
                      <th className="py-2.5 px-5">Month</th>
                      <th className="py-2.5 px-3 text-right">Revenue</th>
                      <th className="py-2.5 px-3 text-right">COGS</th>
                      <th className="py-2.5 px-3 text-right">Gross Profit</th>
                      <th className="py-2.5 px-3 text-right">Gross Margin</th>
                      <th className="py-2.5 px-3 text-right">Expenses</th>
                      <th className="py-2.5 px-3 text-right">Net Profit</th>
                      <th className="py-2.5 px-3 text-right">Net Margin</th>
                      <th className="py-2.5 px-5 text-right">MoM Net</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {monthlyRows.map((row) => {
                      const isSelected = activeMonth === row.monthKey;
                      const mom = momByMonthKey.get(row.monthKey) ?? null;
                      return (
                        <tr
                          key={`profit-${row.monthKey}`}
                          onClick={() =>
                            setSelectedMonth(isSelected ? 'all' : row.monthKey)
                          }
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-teal-50/70' : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <td className={`py-2.5 px-5 font-mono whitespace-nowrap ${isSelected ? 'font-bold text-teal-800' : 'font-semibold text-[#1C0E05]'}`}>
                            {row.label}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1C0E05] whitespace-nowrap">
                            {m(row.revenue)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#4E2B16] whitespace-nowrap">
                            {m(row.cogs)}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${row.grossProfit >= 0 ? 'text-teal-700' : 'text-red-700'}`}>
                            {m(row.grossProfit)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#3E200F] whitespace-nowrap">
                            {row.grossMarginPct.toFixed(1)}%
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#4E2B16] whitespace-nowrap">
                            {m(row.expenses)}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${row.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                            {m(row.netProfit)}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap ${row.netMarginPct >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                            {row.netMarginPct.toFixed(1)}%
                          </td>
                          <td className={`py-2.5 px-5 text-right font-mono tabular-nums text-xs whitespace-nowrap ${
                            mom === null ? 'text-slate-400' : mom >= 0 ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'
                          }`}>
                            {mom === null ? '—' : `${mom >= 0 ? '+' : ''}${mom.toFixed(1)}%`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-200 bg-slate-50/80 text-xs">
                      <td className="py-2.5 px-5 font-display font-bold text-[#1C0E05] whitespace-nowrap">
                        Total / Weighted
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#1C0E05] whitespace-nowrap">
                        {m(monthlyTotals.revenue)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#4E2B16] whitespace-nowrap">
                        {m(monthlyTotals.cogs)}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${monthlyTotals.grossProfit >= 0 ? 'text-teal-700' : 'text-red-700'}`}>
                        {m(monthlyTotals.grossProfit)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                        {overallGrossMarginPct.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#4E2B16] whitespace-nowrap">
                        {m(monthlyTotals.expenses)}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${monthlyTotals.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                        {m(monthlyTotals.netProfit)}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${overallNetMarginPct >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                        {overallNetMarginPct.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono tabular-nums text-[11px] text-[#4E2B16] whitespace-nowrap">
                        —
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ) : null}

          {/* KPI Summary by Month */}
          {monthlyRows.length > 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#1C0E05]">
                    KPI Summary by Month
                  </h3>
                  <p className="text-[11px] text-[#4E2B16] mt-0.5">
                    Click any month row to filter the entire summary to that month
                  </p>
                </div>
                {activeMonth !== 'all' ? (
                  <button
                    type="button"
                    onClick={() => setSelectedMonth('all')}
                    className="no-print text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                  >
                    Show All Months
                  </button>
                ) : null}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-[#4E2B16]">
                      <th className="py-2.5 px-5">Month</th>
                      <th className="py-2.5 px-3 text-right">Inv</th>
                      <th className="py-2.5 px-3 text-right">Revenue</th>
                      <th className="py-2.5 px-3 text-right">Paid</th>
                      <th className="py-2.5 px-3 text-right">Gross Profit</th>
                      <th className="py-2.5 px-3 text-right">Expenses</th>
                      <th className="py-2.5 px-3 text-right">Net Profit</th>
                      <th className="py-2.5 px-3 text-right">Purchases</th>
                      <th className="py-2.5 px-5 text-right">Cash at Hand</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {monthlyRows.map((row) => {
                      const isSelected = activeMonth === row.monthKey;
                      return (
                        <tr
                          key={row.monthKey}
                          onClick={() =>
                            setSelectedMonth(isSelected ? 'all' : row.monthKey)
                          }
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-teal-50/70' : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <td className={`py-2.5 px-5 font-mono whitespace-nowrap ${isSelected ? 'font-bold text-teal-800' : 'font-semibold text-[#1C0E05]'}`}>
                            {row.label}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#3E200F]">
                            {row.invoiceCount}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                            {formatMoney(row.revenue, summary.currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#2E170A] whitespace-nowrap">
                            {formatMoney(row.paidRevenue, summary.currency)}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap ${row.grossProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                            {formatMoney(row.grossProfit, summary.currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#2E170A] whitespace-nowrap">
                            {formatMoney(row.expenses, summary.currency)}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${row.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                            {formatMoney(row.netProfit, summary.currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#2E170A] whitespace-nowrap">
                            {formatMoney(row.receivedPurchases, summary.currency)}
                          </td>
                          <td
                            className={`py-2.5 px-5 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${row.cashAtHand >= 0 ? 'text-teal-700' : 'text-red-700'}`}
                            title={`Initial ${m(openingCashBalance)} · Month Open ${m(row.openingCashForMonth)}${row.previousCashDate ? ` (from ${row.previousCashDate})` : ''} · Cumulative Collected ${m(row.cashAtHandPaidRevenue)}${row.cashAtHandCapitalIn > 0 ? ` (incl. ${m(row.cashAtHandCapitalIn)} capital)` : ''} − Paid Exp ${m(row.latestExpenseAmount)} − Stock/PO ${m(row.latestStockItemCost)}`}
                          >
                            {formatMoney(row.cashAtHand, summary.currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-200 bg-slate-50/80 text-xs">
                      <td className="py-2.5 px-5 font-display font-bold text-[#1C0E05] whitespace-nowrap">
                        All Months
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1C0E05]">
                        {monthlyTotals.invoiceCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#1C0E05] whitespace-nowrap">
                        {formatMoney(monthlyTotals.revenue, summary.currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                        {formatMoney(monthlyTotals.paidRevenue, summary.currency)}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${monthlyTotals.grossProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                        {formatMoney(monthlyTotals.grossProfit, summary.currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                        {formatMoney(monthlyTotals.expenses, summary.currency)}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${monthlyTotals.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                        {formatMoney(monthlyTotals.netProfit, summary.currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                        {formatMoney(monthlyTotals.receivedPurchases, summary.currency)}
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono tabular-nums text-[11px] text-[#4E2B16] whitespace-nowrap">
                        —
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ) : null}

          {/* KPI Summary by Date */}
          {dailyRows.length > 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#1C0E05]">
                    KPI Summary by Date
                  </h3>
                  <p className="text-[11px] text-[#4E2B16] mt-0.5">
                    Click any date row to focus the Selected Date summary · Cash at Hand uses cumulative cash-basis inflows minus paid outflows
                  </p>
                </div>
                {activeCashDay ? (
                  <button
                    type="button"
                    onClick={() => setSelectedCashDay('')}
                    className="no-print text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                  >
                    Reset to Latest Day
                  </button>
                ) : null}
              </div>
              <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                  <thead className="sticky top-0 z-10">
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-[#4E2B16]">
                      <th className="py-2.5 px-5">Date</th>
                      <th className="py-2.5 px-3 text-right">Opening Cash</th>
                      <th className="py-2.5 px-3 text-right">Inv</th>
                      <th className="py-2.5 px-3 text-right">Revenue</th>
                      <th className="py-2.5 px-3 text-right">Paid (Day)</th>
                      <th className="py-2.5 px-3 text-right">Gross Profit</th>
                      <th className="py-2.5 px-3 text-right">Expenses</th>
                      <th className="py-2.5 px-3 text-right">Net Profit</th>
                      <th className="py-2.5 px-3 text-right">Purchases</th>
                      <th className="py-2.5 px-5 text-right">Closing Cash</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dailyRows.map((row) => {
                      const isSelected = (activeCashDay || summary.cashAtHandDate) === row.date;
                      return (
                        <tr
                          key={row.date}
                          onClick={() =>
                            setSelectedCashDay(activeCashDay === row.date ? '' : row.date)
                          }
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-teal-50/70' : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <td className={`py-2.5 px-5 font-mono whitespace-nowrap ${isSelected ? 'font-bold text-teal-800' : 'font-semibold text-[#1C0E05]'}`}>
                            {row.date}
                          </td>
                          <td
                            className="py-2.5 px-3 text-right font-mono tabular-nums text-[#2E170A] whitespace-nowrap"
                            title={
                              row.previousCashDate
                                ? `Carried forward from ${row.previousCashDate} closing`
                                : `Initial opening cash${cleanOpeningCashDate ? ` (${cleanOpeningCashDate})` : ''}`
                            }
                          >
                            {formatMoney(row.openingCashForDay, summary.currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#3E200F]">
                            {row.invoiceCount}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                            {formatMoney(row.revenue, summary.currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#2E170A] whitespace-nowrap">
                            {formatMoney(row.paidRevenue, summary.currency)}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap ${row.grossProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                            {formatMoney(row.grossProfit, summary.currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#2E170A] whitespace-nowrap">
                            {formatMoney(row.expenses, summary.currency)}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${row.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                            {formatMoney(row.netProfit, summary.currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#2E170A] whitespace-nowrap">
                            {formatMoney(row.receivedPurchases, summary.currency)}
                          </td>
                          <td
                            className={`py-2.5 px-5 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${row.cashAtHand >= 0 ? 'text-teal-700' : 'text-red-700'}`}
                            title={`Open ${m(row.openingCashForDay)} + Day Collected ${m(row.dayCashCollected)} − Day Paid Exp ${m(row.dayPaidExpenses)} − Day Stock/PO ${m(row.dayStockOutflow)}`}
                          >
                            {formatMoney(row.cashAtHand, summary.currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="sticky bottom-0 z-10">
                    <tr className="border-t border-slate-200 bg-slate-50 text-xs">
                      <td className="py-2.5 px-5 font-display font-bold text-[#1C0E05] whitespace-nowrap">
                        {dailyRows.length} day{dailyRows.length === 1 ? '' : 's'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[11px] text-[#4E2B16] whitespace-nowrap">
                        —
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1C0E05]">
                        {dailyTotals.invoiceCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#1C0E05] whitespace-nowrap">
                        {formatMoney(dailyTotals.revenue, summary.currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                        {formatMoney(dailyTotals.paidRevenue, summary.currency)}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${dailyTotals.grossProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                        {formatMoney(dailyTotals.grossProfit, summary.currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                        {formatMoney(dailyTotals.expenses, summary.currency)}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${dailyTotals.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                        {formatMoney(dailyTotals.netProfit, summary.currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                        {formatMoney(dailyTotals.receivedPurchases, summary.currency)}
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono tabular-nums text-[11px] text-[#4E2B16] whitespace-nowrap">
                        —
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ) : null}

          {/* 4-Pillar Deep KPI Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <MetricListCard
              title="Profitability & Forecast"
              rows={[
                { label: 'Total Revenue', value: m(summary.revenue) },
                { label: 'Cost of Goods Sold (COGS)', value: m(summary.cogs) },
                { label: 'Gross Profit', value: m(summary.grossProfit), note: `${summary.grossMarginPct.toFixed(1)}% gross margin`, tone: summary.grossProfit >= 0 ? 'positive' : 'negative' },
                { label: 'Operating Expenses', value: m(summary.expenses), note: `${summary.opexRatioPct.toFixed(1)}% of revenue` },
                { label: 'Net Profit / (Loss)', value: m(summary.netProfit), note: `${summary.netMarginPct.toFixed(1)}% net margin`, tone: summary.netProfit >= 0 ? 'positive' : 'negative' },
                { label: 'VAT / Tax Collected', value: m(summary.taxCollected) },
                ...(summary.latestSaleDate
                  ? [
                      {
                        label: `Latest Date Sales (${summary.latestSaleDate})`,
                        value: m(summary.latestDateSalesTotal),
                        note: `${summary.latestDateSales.length} sale${summary.latestDateSales.length === 1 ? '' : 's'} · ${m(summary.latestDateSalesPaidTotal)} paid`,
                        tone: 'positive' as const,
                      },
                    ]
                  : []),
                ...(summary.projectedRevenue3M !== null && summary.projectedNet3M !== null
                  ? [
                      {
                        label: '3-Month Projected Revenue (OLS)',
                        value: m(summary.projectedRevenue3M),
                        note: `Projected net ${m(summary.projectedNet3M)}`,
                      },
                    ]
                  : []),
              ]}
            />

            <MetricListCard
              title="Cash Flow, Receivables & Credit"
              rows={[
                { label: 'Cash Revenue (Received)', value: m(summary.paidRevenue), note: `Full sales ${m(summary.fullSalesValue)} · ${summary.collectionRatePct.toFixed(1)}% paid on sale date`, tone: 'positive' },
                ...(summary.debtRepaymentsReceived > 0
                  ? [
                      {
                        label: 'Debt Repayments Received',
                        value: m(summary.debtRepaymentsReceived),
                        note: 'Counted as revenue & proportional COGS on payment date',
                        tone: 'positive' as const,
                      },
                    ]
                  : []),
                {
                  label: `Cash Collected (as of ${summary.cashAtHandDate || 'Latest Day'})`,
                  value: m(summary.cashAtHandTotalCashCollected),
                  note: `${summary.cashAtHandPaidSalesCount} sale${summary.cashAtHandPaidSalesCount === 1 ? '' : 's'} paid (${m(summary.cashAtHandPaidRevenue)})${summary.cashAtHandCreditRepayments > 0 ? ` + ${m(summary.cashAtHandCreditRepayments)} credit repaid` : ''}${summary.cashAtHandCapitalIn > 0 ? ` + ${m(summary.cashAtHandCapitalIn)} capital in` : ''}`,
                  tone: 'positive',
                },
                ...(summary.cashAtHandCapitalIn > 0
                  ? [
                      {
                        label: `Capital Injections (as of ${summary.cashAtHandDate || 'Latest Day'})`,
                        value: m(summary.cashAtHandCapitalIn),
                        note: `${summary.cashAtHandCapitalInCount} posted capital entr${summary.cashAtHandCapitalInCount === 1 ? 'y' : 'ies'}`,
                        tone: 'positive' as const,
                      },
                    ]
                  : []),
                {
                  label: `Opening Cash (${summary.cashAtHandDate || 'Latest Day'})`,
                  value: m(summary.openingCashForDay),
                  note: summary.previousCashDate
                    ? `Carried from ${summary.previousCashDate} closing`
                    : `Initial balance${summary.openingCashDate ? ` (${summary.openingCashDate})` : ''}`,
                },
                {
                  label: `Cash at Hand (${summary.cashAtHandDate || 'Latest Day'})`,
                  value: m(summary.cashAtHand),
                  note: `Open ${m(summary.openingCashForDay)} + Day ${m(summary.dayCashCollected)}${summary.cashAtHandCapitalInOnDate > 0 ? ` (incl. ${m(summary.cashAtHandCapitalInOnDate)} capital)` : ''} − Paid Exp ${m(summary.dayPaidExpenses)} − Stock/PO ${m(summary.dayStockOutflow)}`,
                  tone: summary.cashAtHand >= 0 ? 'positive' : 'negative',
                },
                {
                  label: `Cumulative Paid Expenses (as of ${summary.cashAtHandDate || 'Latest Day'})`,
                  value: m(summary.cashAtHandExpenseTotal),
                  note: `${summary.cashAtHandExpenseCount} paid entr${summary.cashAtHandExpenseCount === 1 ? 'y' : 'ies'}${summary.cashAtHandUnpaidExpensesExcluded > 0 ? ` · excl. ${m(summary.cashAtHandUnpaidExpensesExcluded)} unpaid/scheduled` : ''}`,
                },
                { label: 'Credit Given', value: m(summary.creditGiven), note: 'Unpaid portion of sales at sale date', tone: summary.creditGiven > 0 ? 'warn' : 'default' },
                { label: 'Outstanding Debts', value: m(summary.outstandingDebts), note: `${summary.overdueCreditCount} overdue (${m(summary.overdueCreditBalance)})`, tone: summary.outstandingDebts > 0 ? 'warn' : 'default' },
                ...(summary.writtenOffDebts > 0
                  ? [
                      {
                        label: 'Written-Off Debts',
                        value: m(summary.writtenOffDebts),
                        note: 'Excluded from revenue & outstanding debts',
                      },
                    ]
                  : []),
                { label: 'Pending Invoices', value: m(summary.pendingRevenue), tone: summary.pendingRevenue > 0 ? 'warn' : 'default' },
                { label: 'Overdue Invoices', value: m(summary.overdueRevenue), tone: summary.overdueRevenue > 0 ? 'negative' : 'positive' },
                { label: 'Days Sales Outstanding (DSO)', value: summary.dsoDays !== null ? `${summary.dsoDays.toFixed(0)} days` : '—' },
                { label: 'Net Accounts & Till Balance', value: m(summary.netCashBalance), note: `${summary.accountBalances.length} wallets / accounts` },
              ]}
            />

            <MetricListCard
              title="Inventory & Procurement"
              rows={[
                { label: 'Cost of Goods Left in Store', value: m(summary.stockLeftValue), note: `${summary.totalUnitsLeft.toLocaleString()} units remaining · Retail ${m(summary.stockLeftRetailValue)}`, tone: 'positive' },
                {
                  label: `Cumulative Stock Purchases / Opening Inv (as of ${summary.cashAtHandStockDate || summary.cashAtHandDate || 'Latest Day'})`,
                  value: m(summary.cashAtHandStockTotal),
                  note: `${summary.cashAtHandPurchaseCount} PO (${m(summary.cashAtHandPurchaseTotal)}) + ${summary.cashAtHandInventoryCount} unlinked opening inv (${m(summary.cashAtHandInventoryValue)})`,
                },
                { label: 'Total Stock Value (Stocked)', value: m(summary.stockValue), note: `${summary.skuCount} tracked SKUs` },
                { label: 'Units Stocked / Sold / Left', value: `${summary.totalUnitsStocked.toLocaleString()} / ${summary.totalUnitsSold.toLocaleString()} / ${summary.totalUnitsLeft.toLocaleString()}`, note: `${summary.overallSellThroughPct.toFixed(1)}% overall sell-through` },
                { label: 'Low / Out of Stock SKUs', value: String(summary.lowOrOutStockCount), tone: summary.lowOrOutStockCount > 0 ? 'warn' : 'positive' },
                { label: 'Inventory Turnover', value: summary.inventoryTurnover !== null ? `${summary.inventoryTurnover.toFixed(2)}×` : '—' },
                { label: 'Received Purchases', value: m(summary.receivedPurchasesTotal), note: summary.orderedPurchasesTotal > 0 ? `${m(summary.orderedPurchasesTotal)} on order` : 'No pending orders' },
                { label: 'Top SKU by Revenue', value: summary.topSkuName ? `${summary.topSkuName}` : '—', note: summary.topSkuName ? `${m(summary.topSkuRevenue)} (${summary.topSkuSharePct.toFixed(1)}%)` : undefined },
                { label: 'Top Supplier by Spend', value: summary.topSupplierName ? `${summary.topSupplierName}` : '—', note: summary.topSupplierName ? `${m(summary.topSupplierSpend)} (${summary.topSupplierSharePct.toFixed(1)}%)` : undefined },
              ]}
            />

            <MetricListCard
              title="POS, EFRIS, Customers & Payroll"
              rows={[
                { label: 'POS Receipts & Volume', value: m(summary.posVolume), note: `${summary.posReceiptCount} receipts (${summary.posRefundedCount} refunded)` },
                { label: 'EFRIS Fiscalized Rate', value: `${summary.efrisFiscalizedRatePct.toFixed(1)}%`, note: `${summary.efrisFiscalizedCount} fiscalized receipts` },
                { label: 'Confirmed Mobile Money', value: m(summary.momoVolume) },
                { label: 'Customers & Concentration', value: `${summary.activeCustomers}/${summary.totalCustomers} active`, note: `Top-3 share ${summary.top3CustomerSharePct.toFixed(1)}% · ${summary.concentrationLevel} (HHI ${Math.round(summary.hhi)})` },
                { label: 'Key / At-Risk Accounts', value: `${summary.keyAccountCount} key · ${summary.atRiskCustomerCount} at risk`, tone: summary.atRiskCustomerCount > 0 ? 'warn' : 'default' },
                { label: 'Active Team & Est. Monthly Payroll', value: m(summary.monthlyPayroll), note: `${summary.activeStaffCount}/${summary.totalStaffCount} active${summary.payrollToRevenuePct !== null ? ` · ${summary.payrollToRevenuePct.toFixed(1)}% of avg monthly sales` : ''}` },
              ]}
            />
          </div>

          {/* Most Recent Date Sales Breakdown */}
          {summary.latestSaleDate && summary.latestDateSales.length > 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#1C0E05]">
                    Most Recent Date Sales
                  </h3>
                  <p className="text-[11px] text-[#4E2B16] font-mono tabular-nums mt-0.5">
                    {summary.latestSaleDate} · {summary.latestDateSales.length} sale{summary.latestDateSales.length === 1 ? '' : 's'} · {summary.latestDateSalesUnits.toLocaleString()} units
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigate('sales');
                  }}
                  className="no-print inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                >
                  <span>Open Sales</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-[#4E2B16]">
                      <th className="py-2.5 px-5">Invoice</th>
                      <th className="py-2.5 px-3">Item</th>
                      <th className="py-2.5 px-3">Customer</th>
                      <th className="py-2.5 px-3 text-right">Qty</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.latestDateSales.map((sale) => {
                      const statusColor =
                        sale.status === 'Paid'
                          ? 'text-emerald-700'
                          : sale.status === 'Overdue'
                            ? 'text-red-700'
                            : 'text-amber-700';
                      return (
                        <tr key={sale.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-5 font-mono text-[#2E170A] whitespace-nowrap">
                            {sale.invoiceNo}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-[#1C0E05]">
                            {sale.itemDescription}
                          </td>
                          <td className="py-2.5 px-3 text-[#3E200F] whitespace-nowrap">
                            {sale.customerName}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#2E170A]">
                            {sale.quantity.toLocaleString()}
                          </td>
                          <td className={`py-2.5 px-3 text-xs font-medium whitespace-nowrap ${statusColor}`}>
                            {sale.status}
                          </td>
                          <td className="py-2.5 px-5 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                            {m(sale.total)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-200 bg-slate-50/80">
                      <td colSpan={3} className="py-2.5 px-5 text-xs font-display font-bold text-[#1C0E05]">
                        Total for {summary.latestSaleDate}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs font-semibold text-[#1C0E05]">
                        {summary.latestDateSalesUnits.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] font-mono text-[#4E2B16] whitespace-nowrap">
                        Paid {m(summary.latestDateSalesPaidTotal)}
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono tabular-nums text-[13px] font-bold text-teal-800 whitespace-nowrap">
                        {m(summary.latestDateSalesTotal)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ) : null}

          {/* Complete 11-Sheet Workbook Roll-Up Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[#1C0E05]">
                Complete Workbook Sheet Roll-Up
              </h3>
              <span className="font-mono text-[11px] text-[#4E2B16]">
                Click any sheet to open
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-[#4E2B16]">
                    <th className="py-2.5 px-5">Sheet</th>
                    <th className="py-2.5 px-3 text-right">Records</th>
                    <th className="py-2.5 px-3">Breakdown</th>
                    <th className="py-2.5 px-3">Primary Metric</th>
                    <th className="py-2.5 px-5 text-right">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.sheetRows.map((row) => (
                    <tr
                      key={row.sheet}
                      onClick={() => {
                        onClose();
                        onNavigate(row.sheet);
                      }}
                      className="hover:bg-teal-50/40 transition-colors cursor-pointer group"
                    >
                      <td className="py-2.5 px-5 font-medium text-[#1C0E05] group-hover:text-teal-800 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          {row.label}
                          <ArrowUpRight className="w-3 h-3 text-[#633A1E] group-hover:text-teal-700 no-print" />
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#2E170A]">
                        {row.records}
                      </td>
                      <td className="py-2.5 px-3 text-[#3E200F] whitespace-nowrap">
                        {row.activeOrDetail}
                      </td>
                      <td className="py-2.5 px-3 text-[#4E2B16] whitespace-nowrap">
                        {row.totalLabel}
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                        {row.totalValue !== null
                          ? m(row.totalValue)
                          : row.sheet === 'customers'
                            ? `${summary.top3CustomerSharePct.toFixed(1)}%`
                            : `${summary.activePosUsers} active`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          </>
          ) : null}
          </>
          )}
        </div>

        {/* Footer Integrity & Quick Actions */}
        <div className="px-6 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs text-[#2E170A]">
            {summary.auditCritical > 0 ? (
              <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
            <span>
              Audit <span className="font-mono font-semibold">{summary.auditPassed}/{summary.auditTotal}</span> passed
              {' · '}
              <span className={summary.auditCritical > 0 ? 'text-red-700 font-medium' : 'text-emerald-700 font-medium'}>
                {summary.auditCritical} critical
              </span>
              {' · '}
              <span className={summary.auditWarnings > 0 ? 'text-amber-700 font-medium' : 'text-[#3E200F]'}>
                {summary.auditWarnings} warnings
              </span>
            </span>
          </div>

          <div className="no-print flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigate('audit');
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-[#2E170A] cursor-pointer"
            >
              Open Audit
            </button>
            {!readOnly ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAutomation();
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  summary.pendingAutomations > 0
                    ? 'bg-[#0F766E] hover:bg-[#115E59] text-white'
                    : 'bg-slate-100 hover:bg-slate-200 text-[#2E170A]'
                }`}
              >
                <Play className="w-3 h-3" />
                {summary.pendingAutomations > 0
                  ? `Automate (${summary.pendingAutomations})`
                  : 'Auto-Sync Check'}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};
