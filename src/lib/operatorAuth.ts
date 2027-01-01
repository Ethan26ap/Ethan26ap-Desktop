import { hashPosPin } from './ugandaPos';
import type { PosUser, PosUserRole } from '../types/workbook';

const TERMINAL_ROSTER_KEY = 'ledgersheet_terminal_users_v1';
const OPERATOR_LOCK_KEY = 'ledgersheet_operator_lock_v1';
const ACTIVE_OPERATOR_SESSION_KEY = 'ledgersheet_active_operator_v1';
const AUTH_AUDIT_LOG_KEY = 'ledgersheet_auth_audit_v1';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const MAX_AUDIT_ENTRIES = 100;

export interface CachedOperatorProfile {
  id: string;
  username: string;
  fullName: string;
  email?: string;
  role: PosUserRole;
  phone: string;
  branch: string;
  pinHash: string;
  canSell: boolean;
  canDiscount: boolean;
  canFiscalize: boolean;
  canRefund: boolean;
  canManageStock: boolean;
  canViewAccounts: boolean;
  canManageUsers: boolean;
  status: 'Active' | 'Suspended';
}

export interface TerminalRoster {
  ownerId: string;
  ownerEmail: string;
  ownerDisplayName: string;
  businessName: string;
  syncedAt: string;
  operators: CachedOperatorProfile[];
}

export interface ActiveOperatorInfo {
  id: string;
  ownerId: string;
  username: string;
  fullName: string;
  email?: string;
  role: PosUserRole;
  branch: string;
  canSell: boolean;
  canDiscount: boolean;
  canFiscalize: boolean;
  canRefund: boolean;
  canManageStock: boolean;
  canViewAccounts: boolean;
  canManageUsers: boolean;
}

export interface AuthAuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  username?: string;
  role?: string;
  method: 'email' | 'google' | 'pin' | 'offline_pin' | 'system';
  outcome: 'success' | 'failed' | 'locked' | 'switched' | 'sign_out';
  detail: string;
}

interface LockState {
  failedAttempts: number;
  lockedUntil: number;
}

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').replace(/\s+/g, '').toLowerCase();
}

export function normalizeEmail(raw: string | undefined): string {
  return (raw || '').trim().toLowerCase();
}

/** Constant-time string comparison for credential hashes. */
export function constantTimeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function getAuthAuditLog(): AuthAuditEntry[] {
  try {
    const raw = window.localStorage.getItem(AUTH_AUDIT_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_AUDIT_ENTRIES) as AuthAuditEntry[];
  } catch {
    return [];
  }
}

export function recordAuthAuditEvent(
  event: Omit<AuthAuditEntry, 'id' | 'timestamp'>
): AuthAuditEntry[] {
  const entry: AuthAuditEntry = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    actor: event.actor.trim().slice(0, 120) || 'Unknown',
    ...(event.username ? { username: event.username.slice(0, 40) } : {}),
    ...(event.role ? { role: event.role.slice(0, 40) } : {}),
    method: event.method,
    outcome: event.outcome,
    detail: event.detail.trim().slice(0, 200),
  };
  const next = [entry, ...getAuthAuditLog()].slice(0, MAX_AUDIT_ENTRIES);
  try {
    window.localStorage.setItem(AUTH_AUDIT_LOG_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function clearAuthAuditLog(): void {
  try {
    window.localStorage.removeItem(AUTH_AUDIT_LOG_KEY);
  } catch {
    // Ignore storage errors
  }
}

function readOperatorLockState(): LockState {
  try {
    const raw = window.localStorage.getItem(OPERATOR_LOCK_KEY);
    if (!raw) return { failedAttempts: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<LockState>;
    return {
      failedAttempts: Number(parsed.failedAttempts) || 0,
      lockedUntil: Number(parsed.lockedUntil) || 0,
    };
  } catch {
    return { failedAttempts: 0, lockedUntil: 0 };
  }
}

function writeOperatorLockState(state: LockState): void {
  try {
    window.localStorage.setItem(OPERATOR_LOCK_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

export function resetOperatorLockState(): void {
  try {
    window.localStorage.removeItem(OPERATOR_LOCK_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getOperatorLockRemainingMinutes(): number {
  const lock = readOperatorLockState();
  if (lock.lockedUntil <= Date.now()) return 0;
  return Math.max(1, Math.ceil((lock.lockedUntil - Date.now()) / 60_000));
}

export function syncTerminalRoster(
  ownerId: string,
  ownerEmail: string,
  ownerDisplayName: string,
  businessName: string,
  posUsers: PosUser[]
): TerminalRoster | null {
  if (!ownerId) return null;
  const operators: CachedOperatorProfile[] = posUsers
    .filter((u) => Boolean(u.id && u.username && u.pinHash))
    .map((u) => ({
      id: u.id,
      username: normalizeUsername(u.username),
      fullName: u.fullName,
      ...(u.email ? { email: normalizeEmail(u.email) } : {}),
      role: u.role,
      phone: u.phone || '',
      branch: u.branch || '',
      pinHash: u.pinHash,
      canSell: Boolean(u.canSell),
      canDiscount: Boolean(u.canDiscount),
      canFiscalize: Boolean(u.canFiscalize),
      canRefund: Boolean(u.canRefund),
      canManageStock: Boolean(u.canManageStock),
      canViewAccounts: Boolean(u.canViewAccounts),
      canManageUsers: Boolean(u.canManageUsers),
      status: u.status === 'Suspended' ? 'Suspended' : 'Active',
    }));

  const roster: TerminalRoster = {
    ownerId,
    ownerEmail: normalizeEmail(ownerEmail),
    ownerDisplayName: (ownerDisplayName || 'Workspace Owner').trim(),
    businessName: (businessName || 'UG Online Produce Store').trim(),
    syncedAt: new Date().toISOString(),
    operators,
  };
  try {
    window.localStorage.setItem(TERMINAL_ROSTER_KEY, JSON.stringify(roster));
  } catch {
    // Ignore storage errors
  }
  return roster;
}

export function getTerminalRoster(): TerminalRoster | null {
  try {
    const raw = window.localStorage.getItem(TERMINAL_ROSTER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TerminalRoster>;
    if (!parsed?.ownerId || !Array.isArray(parsed.operators)) return null;
    return parsed as TerminalRoster;
  } catch {
    return null;
  }
}

export function clearTerminalRoster(): void {
  try {
    window.localStorage.removeItem(TERMINAL_ROSTER_KEY);
    window.localStorage.removeItem(OPERATOR_LOCK_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function saveActiveOperatorId(ownerId: string, operatorId: string | null): void {
  try {
    if (!ownerId || !operatorId) {
      window.sessionStorage.removeItem(ACTIVE_OPERATOR_SESSION_KEY);
      return;
    }
    window.sessionStorage.setItem(
      ACTIVE_OPERATOR_SESSION_KEY,
      JSON.stringify({ ownerId, operatorId })
    );
  } catch {
    // Ignore storage errors
  }
}

export function loadActiveOperatorId(ownerId: string): string | null {
  try {
    const raw = window.sessionStorage.getItem(ACTIVE_OPERATOR_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { ownerId?: string; operatorId?: string };
    if (parsed?.ownerId === ownerId && typeof parsed.operatorId === 'string') {
      return parsed.operatorId;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearActiveOperatorId(): void {
  try {
    window.sessionStorage.removeItem(ACTIVE_OPERATOR_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export type OperatorPinVerifyResult =
  | {
      ok: true;
      operator: ActiveOperatorInfo;
      ownerEmail: string;
      ownerDisplayName: string;
      source: 'live' | 'cached';
    }
  | {
      ok: false;
      locked?: boolean;
      message: string;
    };

/**
 * Verifies a staff username + 4–6 digit PIN against either the live Firestore
 * posUsers list (when signed in and locked) or the device's synced terminal roster.
 * Enforces constant-time hash comparison, lockout after 5 failures, and generic
 * error messages so usernames cannot be enumerated.
 */
export async function verifyOperatorUsernamePin(
  rawUsername: string,
  rawPin: string,
  liveContext?: {
    ownerId: string;
    ownerEmail: string;
    ownerDisplayName: string;
    posUsers: PosUser[];
  }
): Promise<OperatorPinVerifyResult> {
  const lockedMins = getOperatorLockRemainingMinutes();
  if (lockedMins > 0) {
    return {
      ok: false,
      locked: true,
      message: `Too many failed PIN attempts. Sign-in is temporarily locked for ${lockedMins} minute${lockedMins === 1 ? '' : 's'}.`,
    };
  }

  const username = normalizeUsername(rawUsername);
  const pin = rawPin.trim();
  if (!username || pin.length < 4) {
    return {
      ok: false,
      message: 'Enter both your username and 4–6 digit PIN.',
    };
  }

  const source: 'live' | 'cached' = liveContext ? 'live' : 'cached';
  const roster = liveContext
    ? {
        ownerId: liveContext.ownerId,
        ownerEmail: normalizeEmail(liveContext.ownerEmail),
        ownerDisplayName: liveContext.ownerDisplayName,
        operators: liveContext.posUsers.map((u) => ({
          id: u.id,
          username: normalizeUsername(u.username),
          fullName: u.fullName,
          email: u.email ? normalizeEmail(u.email) : undefined,
          role: u.role,
          phone: u.phone || '',
          branch: u.branch || '',
          pinHash: u.pinHash,
          canSell: Boolean(u.canSell),
          canDiscount: Boolean(u.canDiscount),
          canFiscalize: Boolean(u.canFiscalize),
          canRefund: Boolean(u.canRefund),
          canManageStock: Boolean(u.canManageStock),
          canViewAccounts: Boolean(u.canViewAccounts),
          canManageUsers: Boolean(u.canManageUsers),
          status: u.status,
        })),
      }
    : getTerminalRoster();

  if (!roster || roster.operators.length === 0) {
    return {
      ok: false,
      message:
        'No staff usernames are synced to this device yet. Have an Owner sign in with Email & Password or Google once first.',
    };
  }

  const candidateHash = await hashPosPin(roster.ownerId, pin);
  const target = roster.operators.find((op) => op.username === username);

  // Constant-time compare even when username is missing to reduce timing variance.
  const storedHash = target?.pinHash || '0'.repeat(candidateHash.length);
  const hashMatches = Boolean(target) && constantTimeEqualStr(candidateHash, storedHash);
  const isActive = target?.status === 'Active';

  if (!target || !hashMatches || !isActive) {
    const lock = readOperatorLockState();
    const attempts = lock.failedAttempts + 1;
    if (attempts >= MAX_FAILED_ATTEMPTS) {
      writeOperatorLockState({
        failedAttempts: attempts,
        lockedUntil: Date.now() + LOCKOUT_MS,
      });
      recordAuthAuditEvent({
        actor: username,
        username,
        method: 'pin',
        outcome: 'locked',
        detail: `Terminal locked for 15 minutes after ${attempts} failed PIN attempts.`,
      });
      return {
        ok: false,
        locked: true,
        message: 'Too many failed PIN attempts. Username & PIN sign-in is locked for 15 minutes.',
      };
    }
    writeOperatorLockState({ failedAttempts: attempts, lockedUntil: 0 });
    const left = MAX_FAILED_ATTEMPTS - attempts;
    recordAuthAuditEvent({
      actor: target?.fullName || username,
      username,
      role: target?.role,
      method: 'pin',
      outcome: 'failed',
      detail:
        target && hashMatches && !isActive
          ? 'Rejected suspended operator account.'
          : `Invalid username or PIN (${left} attempt${left === 1 ? '' : 's'} remaining).`,
    });
    return {
      ok: false,
      message:
        target && hashMatches && !isActive
          ? 'This operator account is suspended. Contact an Owner to reactivate it.'
          : `Invalid username or PIN. ${left} attempt${left === 1 ? '' : 's'} remaining.`,
    };
  }

  resetOperatorLockState();
  recordAuthAuditEvent({
    actor: target.fullName,
    username: target.username,
    role: target.role,
    method: source === 'live' ? 'pin' : 'offline_pin',
    outcome: 'success',
    detail:
      source === 'live'
        ? `Signed in via Username & PIN (live workspace).`
        : `Signed in via Username & PIN (cached terminal session).`,
  });

  return {
    ok: true,
    source,
    ownerEmail: roster.ownerEmail,
    ownerDisplayName: roster.ownerDisplayName,
    operator: {
      id: target.id,
      ownerId: roster.ownerId,
      username: target.username,
      fullName: target.fullName,
      email: target.email,
      role: target.role,
      branch: target.branch,
      canSell: target.canSell,
      canDiscount: target.canDiscount,
      canFiscalize: target.canFiscalize,
      canRefund: target.canRefund,
      canManageStock: target.canManageStock,
      canViewAccounts: target.canViewAccounts,
      canManageUsers: target.canManageUsers,
    },
  };
}
