import React, { useState } from 'react';
import { History, KeyRound, Lock, Mail, Pencil, RefreshCw, ShieldCheck, Trash2, UserPlus, X } from 'lucide-react';
import {
  clearAuthAuditLog,
  getAuthAuditLog,
  normalizeEmail,
  normalizeUsername,
  type AuthAuditEntry,
} from '../lib/operatorAuth';
import {
  deletePosUser,
  togglePosUserStatus,
  upsertPosUser,
} from '../lib/posService';
import {
  getDefaultPermissions,
  POS_ROLES,
  roleEmoji,
} from '../lib/ugandaPos';
import type {
  BusinessProfile,
  PosUser,
  PosUserRole,
} from '../types/workbook';
import { FormField, inputClass, selectClass } from './FormPrimitives';

interface UserManagementSheetProps {
  ownerId: string;
  workspaceName?: string;
  hasProfile: boolean;
  users: PosUser[];
  activeUserId: string | null;
  canManageUsers?: boolean;
  onSelectActiveUser: (user: PosUser) => void;
  onUserSaved: (user: PosUser, isEdit: boolean, createdProfile: BusinessProfile | null) => void;
  onUserDeleted: (id: string) => void;
  onSeedPosSample: () => Promise<void>;
  seeding: boolean;
}

const PERMISSION_KEYS: { key: keyof ReturnType<typeof getDefaultPermissions>; label: string }[] = [
  { key: 'canSell', label: '🛒 Make Sales' },
  { key: 'canDiscount', label: '🏷️ Discounts' },
  { key: 'canFiscalize', label: '🧾 EFRIS Fiscalize' },
  { key: 'canRefund', label: '↩️ Refund / Void' },
  { key: 'canManageStock', label: '📦 Manage Stock' },
  { key: 'canViewAccounts', label: '🏦 View Accounts' },
  { key: 'canManageUsers', label: '👥 Manage Users' },
];

export const UserManagementSheet: React.FC<UserManagementSheetProps> = ({
  ownerId,
  workspaceName,
  hasProfile,
  users,
  activeUserId,
  canManageUsers = true,
  onSelectActiveUser,
  onUserSaved,
  onUserDeleted,
  onSeedPosSample,
  seeding,
}) => {
  const [editId, setEditId] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<PosUserRole>('Cashier');
  const [phone, setPhone] = useState('');
  const [branch, setBranch] = useState('Kisenyi Main Counter');
  const [pin, setPin] = useState('');
  const [perms, setPerms] = useState(getDefaultPermissions('Cashier'));
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [resetTarget, setResetTarget] = useState<PosUser | null>(null);
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [auditEntries, setAuditEntries] = useState<AuthAuditEntry[]>(() => getAuthAuditLog());

  const activeOwnerCount = users.filter((u) => u.role === 'Owner' && u.status === 'Active').length;
  const isLastActiveOwner = (u: PosUser) =>
    u.role === 'Owner' && u.status === 'Active' && activeOwnerCount <= 1;

  const resetForm = () => {
    setEditId(null);
    setUsername('');
    setFullName('');
    setEmail('');
    setRole('Cashier');
    setPhone('');
    setBranch('Kisenyi Main Counter');
    setPin('');
    setPerms(getDefaultPermissions('Cashier'));
    setNotes('');
    setFormError(null);
  };

  const startEdit = (u: PosUser) => {
    setEditId(u.id);
    setUsername(u.username);
    setFullName(u.fullName);
    setEmail(u.email || '');
    setRole(u.role);
    setPhone(u.phone);
    setBranch(u.branch);
    setPin('');
    setPerms({
      canSell: u.canSell,
      canDiscount: u.canDiscount,
      canFiscalize: u.canFiscalize,
      canRefund: u.canRefund,
      canManageStock: u.canManageStock,
      canViewAccounts: u.canViewAccounts,
      canManageUsers: u.canManageUsers,
    });
    setNotes(u.notes);
    setFormError(null);
  };

  const handleRoleChange = (nextRole: PosUserRole) => {
    setRole(nextRole);
    setPerms(getDefaultPermissions(nextRole));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanUser = normalizeUsername(username);
    const cleanEmail = normalizeEmail(email);
    if (!fullName.trim() || !cleanUser) {
      setFormError('Enter both a full name and a username (letters or numbers, no spaces).');
      return;
    }
    const dupUser = users.find(
      (u) => u.id !== editId && normalizeUsername(u.username) === cleanUser
    );
    if (dupUser) {
      setFormError(`Username "@${cleanUser}" is already assigned to ${dupUser.fullName}.`);
      return;
    }
    if (cleanEmail) {
      if (!/^[^/\s]+@[^/\s]+\.[^/\s]+$/.test(cleanEmail)) {
        setFormError('Enter a valid login email address (e.g. esther@yourshop.ug).');
        return;
      }
      const dupEmail = users.find(
        (u) => u.id !== editId && u.email && normalizeEmail(u.email) === cleanEmail
      );
      if (dupEmail) {
        setFormError(`Email "${cleanEmail}" is already linked to ${dupEmail.fullName}.`);
        return;
      }
    }
    if (!editId && pin.trim().length < 4) {
      setFormError('Enter a 4–6 digit terminal PIN for the new operator.');
      return;
    }
    setSaving(true);
    try {
      const existing = editId ? users.find((u) => u.id === editId) : undefined;
      const result = await upsertPosUser(
        ownerId,
        hasProfile,
        {
          username: cleanUser,
          fullName,
          email: cleanEmail,
          previousEmail: existing?.email,
          workspaceName,
          role,
          phone,
          branch,
          pin: pin.trim() || undefined,
          existingPinHash: existing?.pinHash,
          ...perms,
          status: existing?.status || 'Active',
          notes,
        },
        editId || undefined
      );
      onUserSaved(result.user, Boolean(editId), result.createdProfile);
      setNotice(
        editId
          ? `Updated ${result.user.fullName}${result.user.email ? ` (linked to ${result.user.email})` : ''}.`
          : `Added ${result.user.fullName} (${result.user.role}). They can now sign in with @${result.user.username} + PIN${result.user.email ? ` or ${result.user.email} + password` : ''}.`
      );
      resetForm();
      window.setTimeout(() => setNotice(null), 5000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save operator profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="v22-glass-bar flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 rounded-2xl">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#1C0E05]">
            👥 POS User Management &amp; Roles
          </h1>
          <p className="text-sm text-[#4E2B16] mt-0.5">
            Create cashiers, managers, and accountants with SHA-256 hashed 4-digit PINs and granular terminal permissions.
          </p>
        </div>
        {users.length === 0 && (
          <button
            type="button"
            disabled={seeding}
            onClick={() => void onSeedPosSample()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#166534] hover:bg-[#14532D] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{seeding ? 'Setting up...' : '🇺🇬 Load Sample POS Users & Wallets'}</span>
          </button>
        )}
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          {notice}
        </div>
      )}

      {/* Role Legend */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {POS_ROLES.map((r) => (
          <div key={r.role} className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <div className="text-sm font-bold text-[#1C0E05]">
              {r.emoji} {r.role}
            </div>
            <p className="text-xs text-[#4E2B16] leading-relaxed">{r.description}</p>
          </div>
        ))}
      </div>

      {!canManageUsers && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 flex items-center gap-2.5 text-sm text-amber-950">
          <Lock className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            Read-only view. Only an <strong>Owner / Admin</strong> operator can add new users, reset PINs, deactivate, or remove user profiles.
          </span>
        </div>
      )}

      {/* Add / Edit Operator Form (Admin / Owner only) */}
      {canManageUsers && (
      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-[#1C0E05]">
            {editId ? '✏️ Edit POS Operator' : '➕ Add POS Operator'}
          </h2>
          {editId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-medium text-[#3E200F] hover:text-[#1C0E05] underline cursor-pointer"
            >
              Cancel edit
            </button>
          )}
        </div>

        {formError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            {formError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <FormField label="Full Name" required>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Esther Nabirye"
              className={inputClass}
            />
          </FormField>
          <FormField label="Username (for PIN sign-in)" required>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. esther"
              className={`${inputClass} font-mono`}
            />
          </FormField>
          <FormField label="Login Email (optional — Email & Password sign-in)">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. esther@yourshop.ug"
              className={inputClass}
            />
          </FormField>
          <FormField label="Role">
            <select
              value={role}
              onChange={(e) => handleRoleChange(e.target.value as PosUserRole)}
              className={selectClass}
            >
              {POS_ROLES.map((r) => (
                <option key={r.role} value={r.role}>
                  {r.emoji} {r.role}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Phone (+256)">
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+256 772 000 000"
              className={`${inputClass} font-mono`}
            />
          </FormField>
          <FormField label="Counter / Branch">
            <input
              type="text"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              placeholder="e.g. Kisenyi Main Counter"
              className={inputClass}
            />
          </FormField>
          <FormField label={editId ? 'New PIN (leave blank to keep)' : 'Terminal PIN (4–6 digits)'} required={!editId}>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="e.g. 2025"
              className={`${inputClass} font-mono tracking-widest`}
            />
          </FormField>
        </div>
        <p className="text-[11px] text-[#4E2B16] leading-relaxed">
          Every operator can sign in on this terminal with <strong>@username + PIN</strong>. Add their <strong>Login Email</strong> to also let them sign in from any device using their own <strong>Email &amp; Password</strong> (or Google) account.
        </p>

        {/* Permissions Checkboxes */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <div className="text-xs font-semibold text-[#2E170A]">Assigned Terminal Permissions</div>
          <div className="flex flex-wrap gap-3">
            {PERMISSION_KEYS.map((pk) => (
              <label
                key={pk.key}
                className="inline-flex items-center gap-2 text-xs text-[#2E170A] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={perms[pk.key]}
                  onChange={(e) => setPerms((p) => ({ ...p, [pk.key]: e.target.checked }))}
                  className="w-4 h-4 accent-[#166534]"
                />
                <span>{pk.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional shift notes..."
            className={`${inputClass} max-w-md`}
          />
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#166534] hover:bg-[#14532D] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : editId ? 'Save Operator Changes' : 'Add Operator'}</span>
          </button>
        </div>
      </form>
      )}

      {/* Operators Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[#3E200F]">
                <th className="py-3 px-4 font-semibold">Operator</th>
                <th className="py-3 px-4 font-semibold">Role</th>
                <th className="py-3 px-4 font-semibold">Branch / Phone</th>
                <th className="py-3 px-4 font-semibold">Key Permissions</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#4E2B16]">
                    No POS operators configured yet. Add one above or click Load Sample POS Users &amp; Wallets.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isActive = activeUserId === u.id;
                  const permList = PERMISSION_KEYS.filter((p) => u[p.key]).map((p) => p.label.split(' ').slice(1).join(' '));
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#1C0E05]">
                          {u.fullName} {isActive && <span className="text-emerald-700 font-normal">· Active at till</span>}
                        </div>
                        <div className="font-mono text-[11px] text-[#4E2B16]">@{u.username}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-semibold text-emerald-800">
                            <KeyRound className="w-2.5 h-2.5" />
                            Username + PIN
                          </span>
                          {u.email && (
                            <span
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-semibold text-amber-900"
                              title={u.email}
                            >
                              <Mail className="w-2.5 h-2.5" />
                              {u.email}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-medium whitespace-nowrap">
                        {roleEmoji(u.role)} {u.role}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-[#1C0E05]">{u.branch}</div>
                        <div className="font-mono text-[11px] text-[#4E2B16]">{u.phone || '—'}</div>
                      </td>
                      <td className="py-3 px-4 text-[#3E200F] max-w-xs">
                        {permList.join(' · ') || 'View only'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={!canManageUsers || isLastActiveOwner(u)}
                          title={
                            !canManageUsers
                              ? 'Admin privilege required'
                              : isLastActiveOwner(u)
                                ? 'Cannot deactivate the last active Owner'
                                : 'Toggle Active / Suspended'
                          }
                          onClick={async () => {
                            if (!canManageUsers || isLastActiveOwner(u)) return;
                            const updated = await togglePosUserStatus(
                              ownerId,
                              u,
                              u.status === 'Active' ? 'Suspended' : 'Active',
                              workspaceName
                            );
                            onUserSaved(updated, true, null);
                            setNotice(`${u.fullName} is now ${updated.status}.`);
                            window.setTimeout(() => setNotice(null), 3500);
                          }}
                          className={`text-xs font-semibold disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer ${
                            u.status === 'Active' ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {u.status}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {u.status === 'Active' && !isActive && (
                            <button
                              type="button"
                              onClick={() => onSelectActiveUser(u)}
                              className="px-2.5 py-1 rounded-md border border-[#166534]/30 bg-emerald-50 hover:bg-emerald-100 text-[#14532D] text-[11px] font-semibold cursor-pointer"
                            >
                              Switch
                            </button>
                          )}
                          {canManageUsers && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTarget(u);
                                  setNewPin('');
                                  setConfirmPin('');
                                  setResetError(null);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-semibold cursor-pointer"
                                title="Reset operator PIN"
                              >
                                <KeyRound className="w-3 h-3" />
                                <span>Reset PIN</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => startEdit(u)}
                                className="p-1.5 rounded-md border border-slate-200 text-[#3E200F] hover:bg-slate-100 cursor-pointer"
                                title="Edit operator"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              {confirmDeleteId === u.id ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await deletePosUser(ownerId, u.id, u.email);
                                      onUserDeleted(u.id);
                                      setConfirmDeleteId(null);
                                      setNotice(`Removed user profile ${u.fullName}.`);
                                      window.setTimeout(() => setNotice(null), 3500);
                                    }}
                                    className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-1.5 py-1 rounded-md border border-slate-200 text-[#3E200F] text-[11px] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isLastActiveOwner(u)}
                                  onClick={() => setConfirmDeleteId(u.id)}
                                  className="p-1.5 rounded-md text-[#633A1E] hover:text-rose-600 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                  title={
                                    isLastActiveOwner(u)
                                      ? 'Cannot remove the last active Owner'
                                      : 'Remove operator'
                                  }
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Admin Reset PIN Modal */}
      {resetTarget && canManageUsers && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setResetTarget(null);
          }}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (newPin.trim().length < 4) {
                setResetError('Enter a 4–6 digit numeric PIN.');
                return;
              }
              if (newPin !== confirmPin) {
                setResetError('PIN entries do not match.');
                return;
              }
              setSaving(true);
              try {
                const res = await upsertPosUser(
                  ownerId,
                  hasProfile,
                  {
                    username: resetTarget.username,
                    fullName: resetTarget.fullName,
                    email: resetTarget.email,
                    previousEmail: resetTarget.email,
                    workspaceName,
                    role: resetTarget.role,
                    phone: resetTarget.phone,
                    branch: resetTarget.branch,
                    pin: newPin.trim(),
                    existingPinHash: resetTarget.pinHash,
                    canSell: resetTarget.canSell,
                    canDiscount: resetTarget.canDiscount,
                    canFiscalize: resetTarget.canFiscalize,
                    canRefund: resetTarget.canRefund,
                    canManageStock: resetTarget.canManageStock,
                    canViewAccounts: resetTarget.canViewAccounts,
                    canManageUsers: resetTarget.canManageUsers,
                    status: resetTarget.status,
                    notes: resetTarget.notes,
                  },
                  resetTarget.id
                );
                onUserSaved(res.user, true, res.createdProfile);
                setNotice(`PIN reset for ${resetTarget.fullName} (@${resetTarget.username}).`);
                setResetTarget(null);
                window.setTimeout(() => setNotice(null), 4000);
              } finally {
                setSaving(false);
              }
            }}
            className="w-full max-w-sm bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <header className="bg-[#184C35] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold">🔑 Reset Operator PIN</h3>
                <p className="text-xs text-emerald-100 mt-0.5">
                  {resetTarget.fullName} (@{resetTarget.username})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1 rounded-md text-emerald-100 hover:bg-white/10 cursor-pointer"
                aria-label="Close reset PIN dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </header>
            <div className="h-1 bg-[#D49B1A]" />
            <div className="p-5 space-y-3.5">
              {resetError && (
                <div className="p-2.5 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {resetError}
                </div>
              )}
              <FormField label="New PIN (4–6 digits)" required>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  value={newPin}
                  onChange={(e) => {
                    setNewPin(e.target.value.replace(/\D/g, ''));
                    setResetError(null);
                  }}
                  placeholder="Enter new PIN"
                  className={`${inputClass} font-mono tracking-widest`}
                />
              </FormField>
              <FormField label="Confirm New PIN" required>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={confirmPin}
                  onChange={(e) => {
                    setConfirmPin(e.target.value.replace(/\D/g, ''));
                    setResetError(null);
                  }}
                  placeholder="Re-enter PIN"
                  className={`${inputClass} font-mono tracking-widest`}
                />
              </FormField>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#2E170A] hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-[#166534] hover:bg-[#14532D] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                >
                  {saving ? 'Resetting...' : 'Save New PIN'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Recent Sign-In Activity (Device Audit Log) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/70">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#184C35]" />
            <h2 className="font-display text-sm font-bold text-[#1C0E05]">
              Recent Sign-In Activity (This Device)
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAuditEntries(getAuthAuditLog())}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-[#3E200F] cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              Refresh
            </button>
            {canManageUsers && auditEntries.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  clearAuthAuditLog();
                  setAuditEntries([]);
                }}
                className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-rose-50 text-[11px] font-semibold text-rose-700 cursor-pointer"
              >
                Clear Log
              </button>
            )}
          </div>
        </div>
        {auditEntries.length === 0 ? (
          <div className="py-6 text-center text-xs text-[#4E2B16]">
            No sign-in activity recorded on this device yet.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-64 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[#3E200F]">
                <tr>
                  <th className="py-2 px-4 font-semibold">Time</th>
                  <th className="py-2 px-4 font-semibold">Actor</th>
                  <th className="py-2 px-4 font-semibold">Method</th>
                  <th className="py-2 px-4 font-semibold">Outcome</th>
                  <th className="py-2 px-4 font-semibold">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditEntries.slice(0, 20).map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/60">
                    <td className="py-2 px-4 font-mono text-[11px] text-[#4E2B16] whitespace-nowrap">
                      {new Date(entry.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2 px-4 whitespace-nowrap">
                      <span className="font-semibold text-[#1C0E05]">{entry.actor}</span>
                      {entry.role && (
                        <span className="ml-1.5 text-[11px] text-[#4E2B16]">({entry.role})</span>
                      )}
                    </td>
                    <td className="py-2 px-4 font-mono text-[11px] uppercase text-[#3E200F] whitespace-nowrap">
                      {entry.method === 'offline_pin' ? 'PIN (Offline)' : entry.method}
                    </td>
                    <td className="py-2 px-4 whitespace-nowrap">
                      <span
                        className={`text-[11px] font-semibold ${
                          entry.outcome === 'failed' || entry.outcome === 'locked'
                            ? 'text-rose-700'
                            : entry.outcome === 'sign_out'
                              ? 'text-[#4E2B16]'
                              : 'text-emerald-700'
                        }`}
                      >
                        {entry.outcome.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-2 px-4 text-[#3E200F]">{entry.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
