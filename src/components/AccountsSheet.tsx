import React, { useMemo, useState } from 'react';
import { Check, Download, Plus, Trash2 } from 'lucide-react';
import {
  createAccountEntry,
  deleteAccountEntry,
  updateAccountEntryStatus,
} from '../lib/posService';
import {
  accountEmoji,
  exportRowsToCSV,
  formatAmountUG,
  POS_ACCOUNTS,
} from '../lib/ugandaPos';
import { nextUniqueCode } from '../lib/formatters';
import { todayISO } from '../lib/validation';
import type {
  BusinessProfile,
  CurrencyCode,
  PosAccountEntry,
  PosAccountEntryType,
  PosAccountType,
} from '../types/workbook';
import { AddableSelect } from './AddableSelect';
import { FormField, inputClass, selectClass } from './FormPrimitives';

interface AccountsSheetProps {
  ownerId: string;
  hasProfile: boolean;
  entries: PosAccountEntry[];
  currency: CurrencyCode;
  operatorName: string;
  onEntriesAdded: (newEntries: PosAccountEntry[], createdProfile: BusinessProfile | null) => void;
  onEntryUpdated: (updated: PosAccountEntry) => void;
  onEntryDeleted: (id: string) => void;
}

const ENTRY_TYPES: { value: PosAccountEntryType; label: string; defaultDir: 'In' | 'Out' }[] = [
  { value: 'Capital In', label: 'Capital Injection (Owner / Investor)', defaultDir: 'In' },
  { value: 'Deposit / Float', label: 'Deposit / Opening Float', defaultDir: 'In' },
  { value: 'Withdrawal / Drop', label: 'Withdrawal / Cash Drop', defaultDir: 'Out' },
  { value: 'Transfer', label: 'Transfer Between Wallets', defaultDir: 'Out' },
  { value: 'Expense Out', label: 'Expense / Supplier Payout', defaultDir: 'Out' },
  { value: 'Shift Close', label: 'Shift Close Adjustment', defaultDir: 'In' },
];

export const AccountsSheet: React.FC<AccountsSheetProps> = ({
  ownerId,
  hasProfile,
  entries,
  currency,
  operatorName,
  onEntriesAdded,
  onEntryUpdated,
  onEntryDeleted,
}) => {
  const [accountFilter, setAccountFilter] = useState<'All' | PosAccountType>('All');
  const [account, setAccount] = useState<PosAccountType>('Cash Drawer');
  const [counterAccount, setCounterAccount] = useState<PosAccountType>('Bank Account');
  const [entryType, setEntryType] = useState<PosAccountEntryType>('Deposit / Float');
  const [direction, setDirection] = useState<'In' | 'Out'>('In');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [refNo, setRefNo] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const balances = useMemo(() => {
    const map: Record<PosAccountType, { inAmt: number; outAmt: number; balance: number }> = {
      'Cash Drawer': { inAmt: 0, outAmt: 0, balance: 0 },
      'MTN MoMo Wallet': { inAmt: 0, outAmt: 0, balance: 0 },
      'Airtel Money Wallet': { inAmt: 0, outAmt: 0, balance: 0 },
      'Bank Account': { inAmt: 0, outAmt: 0, balance: 0 },
    };
    for (const e of entries) {
      if (e.status === 'Pending') continue;
      const bucket = map[e.account];
      if (!bucket) continue;
      if (e.direction === 'In') bucket.inAmt += e.amount;
      else bucket.outAmt += e.amount;
      bucket.balance = bucket.inAmt - bucket.outAmt;
    }
    return map;
  }, [entries]);

  const totalLiquidity = useMemo(
    () => Object.values(balances).reduce((s, b) => s + b.balance, 0),
    [balances]
  );

  const filteredEntries = useMemo(
    () =>
      entries
        .filter((e) => accountFilter === 'All' || e.account === accountFilter)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [entries, accountFilter]
  );

  const handleTypeChange = (next: PosAccountEntryType) => {
    setEntryType(next);
    const meta = ENTRY_TYPES.find((t) => t.value === next);
    if (meta) setDirection(meta.defaultDir);
  };

  const duplicateRefEntry = useMemo(() => {
    const clean = refNo.trim().toUpperCase();
    if (!clean) return null;
    if (entryType === 'Transfer') {
      const base = clean.replace(/-(OUT|IN)$/i, '');
      return (
        entries.find((e) => {
          const r = (e.refNo || '').trim().toUpperCase();
          return r === clean || r === `${base}-OUT` || r === `${base}-IN`;
        }) || null
      );
    }
    return entries.find((e) => (e.refNo || '').trim().toUpperCase() === clean) || null;
  }, [entries, refNo, entryType]);

  const suggestedRefPlaceholder = useMemo(() => {
    const existing = entries.map((e) => e.refNo);
    if (entryType === 'Capital In') return nextUniqueCode(existing, 'CAP-', 1001, 4);
    if (entryType === 'Deposit / Float') return nextUniqueCode(existing, 'FLT-', 1001, 4);
    return nextUniqueCode(existing, 'ACC-', 101, 3);
  }, [entries, entryType]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmt = Number(amount);
    if (!Number.isFinite(numericAmt) || numericAmt <= 0) {
      setNotice('Enter a valid amount greater than zero.');
      return;
    }
    if (duplicateRefEntry) {
      setNotice(`Reference "${refNo.trim()}" already exists in Cashbook. Leave blank or choose another.`);
      return;
    }
    if (entryType === 'Transfer' && counterAccount === account) {
      setNotice('Choose two different accounts for a wallet transfer.');
      return;
    }
    setSaving(true);
    try {
      const effectiveDirection = entryType === 'Capital In' ? 'In' : direction;
      const existingRefs = entries.map((entry) => entry.refNo);
      const resolvedRef = refNo.trim() || suggestedRefPlaceholder;
      const result = await createAccountEntry(
        ownerId,
        hasProfile,
        {
          refNo: resolvedRef,
          date,
          account,
          counterAccount: entryType === 'Transfer' ? counterAccount : '',
          entryType,
          amount: numericAmt,
          direction: effectiveDirection,
          description: description || `${entryType} — ${account}`,
          operatorName,
          notes,
        },
        existingRefs
      );
      onEntriesAdded(result.entries, result.createdProfile);
      setAmount('');
      setRefNo('');
      setDescription('');
      setNotes('');
      setNotice(
        entryType === 'Transfer'
          ? `Transferred ${formatAmountUG(numericAmt, currency)} from ${account} to ${counterAccount}.`
          : `Saved ${entryType} (${formatAmountUG(numericAmt, currency)}) to ${account}.`
      );
      window.setTimeout(() => setNotice(null), 4000);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to save cashbook entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    exportRowsToCSV(
      'uganda-pos-accounts-cashbook.csv',
      ['Ref No', 'Date', 'Account', 'Type', 'Direction', 'Amount', 'Description', 'Operator', 'Status'],
      filteredEntries.map((e) => [
        e.refNo,
        e.date,
        e.account,
        e.entryType,
        e.direction,
        e.amount,
        e.description,
        e.operatorName,
        e.status,
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="v22-glass-bar flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 rounded-2xl">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#1C0E05]">
            🏦 Accounts &amp; Cashbook Wallets 🇺🇬
          </h1>
          <p className="text-sm text-[#4E2B16] mt-0.5">
            Track live balances across your Cash Drawer, MTN MoMo, Airtel Money &amp; Bank accounts. Total Liquidity:{' '}
            <strong className="font-mono text-[#14532D] tabular-nums">
              {formatAmountUG(totalLiquidity, currency)}
            </strong>
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#2E170A] cursor-pointer shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Cashbook (.csv)</span>
        </button>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          {notice}
        </div>
      )}

      {/* Wallet Balance Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {POS_ACCOUNTS.map((acc) => {
          const stats = balances[acc.name];
          const active = accountFilter === acc.name;
          return (
            <button
              key={acc.name}
              type="button"
              onClick={() => setAccountFilter(active ? 'All' : acc.name)}
              className={`text-left rounded-xl border p-4 transition-all cursor-pointer ${
                active
                  ? 'bg-emerald-50/70 border-[#166534] ring-1 ring-[#166534]/30'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-lg">{acc.emoji}</span>
                <span className="text-[11px] font-medium text-[#4E2B16]">
                  {active ? 'Filtered' : 'View Ledger'}
                </span>
              </div>
              <div className="text-sm font-bold text-[#1C0E05] mt-2">{acc.name}</div>
              <div className="text-[11px] text-[#4E2B16]">{acc.subtitle}</div>
              <div
                className={`font-mono text-lg font-bold tabular-nums mt-3 ${
                  stats.balance < 0 ? 'text-rose-700' : 'text-[#14532D]'
                }`}
              >
                {formatAmountUG(stats.balance, currency)}
              </div>
              <div className="text-[11px] font-mono text-[#4E2B16] mt-1 tabular-nums">
                In {formatAmountUG(stats.inAmt, currency)} · Out {formatAmountUG(stats.outAmt, currency)}
              </div>
            </button>
          );
        })}
      </div>

      {/* Inline Entry / Transfer Form */}
      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-[#1C0E05]">
            ➕ Record Float, Deposit, Withdrawal or Wallet Transfer
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <FormField label="Entry Type">
            <AddableSelect
              value={entryType}
              onChange={(val) => handleTypeChange(val as PosAccountEntryType)}
              options={ENTRY_TYPES.map((t) => ({ value: t.value, label: t.label }))}
              listKey="pos_entry_types"
              addPlaceholder="New entry type..."
              addTitle="Add new entry type"
              maxLength={60}
            />
          </FormField>

          <FormField label={entryType === 'Transfer' ? 'From Account' : 'Account'}>
            <AddableSelect
              value={account}
              onChange={(val) => setAccount(val as PosAccountType)}
              options={POS_ACCOUNTS.map((a) => ({ value: a.name, label: `${a.emoji} ${a.name}` }))}
              listKey="pos_accounts"
              addPlaceholder="New account / wallet..."
              addTitle="Add new account"
              maxLength={60}
            />
          </FormField>

          {entryType === 'Transfer' ? (
            <FormField label="To Account">
              <AddableSelect
                value={counterAccount}
                onChange={(val) => setCounterAccount(val as PosAccountType)}
                options={POS_ACCOUNTS.map((a) => ({ value: a.name, label: `${a.emoji} ${a.name}` }))}
                listKey="pos_accounts"
                addPlaceholder="New account / wallet..."
                addTitle="Add new account"
                maxLength={60}
              />
            </FormField>
          ) : (
            <FormField label="Direction">
              <select
                value={entryType === 'Capital In' ? 'In' : direction}
                disabled={entryType === 'Capital In'}
                onChange={(e) => setDirection(e.target.value as 'In' | 'Out')}
                className={`${selectClass} disabled:opacity-70 disabled:cursor-not-allowed`}
              >
                <option value="In">Cash / Funds In (+)</option>
                {entryType !== 'Capital In' && <option value="Out">Cash / Funds Out (-)</option>}
              </select>
            </FormField>
          )}

          <FormField label={`Amount (${currency})`} required>
            <input
              type="number"
              min={1}
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g. 250000"
              className={`${inputClass} font-mono tabular-nums`}
            />
          </FormField>

          <FormField label="Date">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={inputClass}
            />
          </FormField>

          <FormField label="Ref / Voucher No.">
            <div className="space-y-1">
              <input
                type="text"
                value={refNo}
                onChange={(e) => setRefNo(e.target.value)}
                placeholder={`Auto: ${suggestedRefPlaceholder}`}
                className={`${inputClass} font-mono ${duplicateRefEntry ? 'border-rose-400 focus:border-rose-500' : ''}`}
              />
              {duplicateRefEntry && (
                <p className="text-[11px] font-medium text-rose-700">
                  Ref {duplicateRefEntry.refNo} already exists.
                </p>
              )}
            </div>
          </FormField>

          <FormField label="Description" className="lg:col-span-2">
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Morning float, MoMo to Stanbic transfer, bank drop"
              className={inputClass}
            />
          </FormField>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional notes or receipt number..."
            className={`${inputClass} max-w-md`}
          />
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#166534] hover:bg-[#14532D] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{saving ? 'Posting...' : entryType === 'Transfer' ? 'Post Transfer' : 'Post Entry'}</span>
          </button>
        </div>
      </form>

      {/* Cashbook Ledger Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-bold text-[#1C0E05]">
            Account Ledger ({filteredEntries.length} entries)
          </div>
          {accountFilter !== 'All' && (
            <button
              type="button"
              onClick={() => setAccountFilter('All')}
              className="text-xs font-medium text-teal-700 hover:underline cursor-pointer"
            >
              Show all accounts
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[#3E200F]">
                <th className="py-3 px-4 font-semibold">Ref</th>
                <th className="py-3 px-4 font-semibold">Date</th>
                <th className="py-3 px-4 font-semibold">Account</th>
                <th className="py-3 px-4 font-semibold">Type</th>
                <th className="py-3 px-4 font-semibold">Description</th>
                <th className="py-3 px-4 font-semibold text-right">Amount</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[#4E2B16]">
                    No cashbook entries yet. Record your opening float above or complete a POS checkout.
                  </td>
                </tr>
              ) : (
                filteredEntries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-semibold text-[#1C0E05]">
                      {entry.refNo}
                    </td>
                    <td className="py-3 px-4 font-mono text-[#3E200F] tabular-nums whitespace-nowrap">
                      {entry.date}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-medium text-[#1C0E05]">
                      {accountEmoji(entry.account)} {entry.account}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-[#3E200F]">
                      {entry.entryType}
                    </td>
                    <td className="py-3 px-4 text-[#2E170A] max-w-xs truncate">
                      {entry.description}
                    </td>
                    <td
                      className={`py-3 px-4 font-mono font-semibold text-right tabular-nums whitespace-nowrap ${
                        entry.direction === 'In' ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {entry.direction === 'In' ? '+' : '-'}
                      {formatAmountUG(entry.amount, currency)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={
                          entry.status === 'Reconciled' ? 'text-emerald-700 font-semibold' : 'text-[#3E200F]'
                        }
                      >
                        {entry.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {entry.status !== 'Reconciled' && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const upd = await updateAccountEntryStatus(ownerId, entry, 'Reconciled');
                                onEntryUpdated(upd);
                              } catch (err) {
                                setNotice(err instanceof Error ? err.message : 'Failed to reconcile entry.');
                              }
                            }}
                            title="Mark Reconciled"
                            className="p-1.5 rounded-md border border-emerald-200 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await deleteAccountEntry(ownerId, entry.id);
                              onEntryDeleted(entry.id);
                            } catch (err) {
                              setNotice(err instanceof Error ? err.message : 'Failed to delete entry.');
                            }
                          }}
                          title="Delete entry"
                          className="p-1.5 rounded-md text-[#633A1E] hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
