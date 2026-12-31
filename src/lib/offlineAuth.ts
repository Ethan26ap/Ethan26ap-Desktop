import type { User } from 'firebase/auth';
import type { WorkbookData } from '../types/workbook';

const OFFLINE_ACCOUNT_KEY = 'ledgersheet_offline_auth_v1';
const OFFLINE_LOCK_KEY = 'ledgersheet_offline_lock_v1';
const OFFLINE_DB_NAME = 'ledgersheet_offline_cache_v1';
const OFFLINE_STORE_NAME = 'workbook_snapshots';

const PBKDF2_ITERATIONS = 120_000;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

interface StoredOfflineVerifier {
  saltB64: string;
  hashB64: string;
  iterations: number;
}

interface StoredOfflineRecord {
  uid: string;
  email: string;
  displayName: string | null;
  emailVerified: boolean;
  authMethod: 'password' | 'google';
  lastVerifiedAt: string;
  passwordVerifier?: StoredOfflineVerifier;
  pinVerifier?: StoredOfflineVerifier;
}

interface LockState {
  failedAttempts: number;
  lockedUntil: number;
}

export interface OfflineAccountSummary {
  uid: string;
  email: string;
  displayName: string | null;
  emailVerified: boolean;
  authMethod: 'password' | 'google';
  hasPasswordVerifier: boolean;
  hasPinVerifier: boolean;
  lastVerifiedAt: string;
}

export interface OfflineSessionUser {
  uid: string;
  email: string;
  displayName: string | null;
  emailVerified: boolean;
  authMethod: 'password' | 'google';
  unlockedAt: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function deriveVerifier(
  secret: string,
  salt?: Uint8Array,
  iterations = PBKDF2_ITERATIONS
): Promise<StoredOfflineVerifier> {
  const usedSalt = salt ?? crypto.getRandomValues(new Uint8Array(16));
  const encoder = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(usedSalt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
  return {
    saltB64: bytesToBase64(usedSalt),
    hashB64: bytesToBase64(new Uint8Array(bits)),
    iterations,
  };
}

async function verifySecret(secret: string, stored: StoredOfflineVerifier): Promise<boolean> {
  if (!secret || !stored?.saltB64 || !stored?.hashB64) return false;
  const salt = base64ToBytes(stored.saltB64);
  const expected = base64ToBytes(stored.hashB64);
  const candidate = await deriveVerifier(secret, salt, stored.iterations || PBKDF2_ITERATIONS);
  return constantTimeEqual(base64ToBytes(candidate.hashB64), expected);
}

function readStoredRecord(): StoredOfflineRecord | null {
  try {
    const raw = window.localStorage.getItem(OFFLINE_ACCOUNT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredOfflineRecord>;
    if (!parsed?.uid || !parsed?.email) return null;
    return parsed as StoredOfflineRecord;
  } catch {
    return null;
  }
}

function writeStoredRecord(record: StoredOfflineRecord): void {
  try {
    window.localStorage.setItem(OFFLINE_ACCOUNT_KEY, JSON.stringify(record));
  } catch {
    // ignore storage errors
  }
}

function readLockState(): LockState {
  try {
    const raw = window.localStorage.getItem(OFFLINE_LOCK_KEY);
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

function writeLockState(state: LockState): void {
  try {
    window.localStorage.setItem(OFFLINE_LOCK_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function resetLockState(): void {
  try {
    window.localStorage.removeItem(OFFLINE_LOCK_KEY);
  } catch {
    // ignore storage errors
  }
}

function toSummary(rec: StoredOfflineRecord): OfflineAccountSummary {
  return {
    uid: rec.uid,
    email: rec.email,
    displayName: rec.displayName,
    emailVerified: Boolean(rec.emailVerified),
    authMethod: rec.authMethod,
    hasPasswordVerifier: Boolean(rec.passwordVerifier?.hashB64),
    hasPinVerifier: Boolean(rec.pinVerifier?.hashB64),
    lastVerifiedAt: rec.lastVerifiedAt,
  };
}

export function getOfflineAccountSummary(): OfflineAccountSummary | null {
  const rec = readStoredRecord();
  return rec ? toSummary(rec) : null;
}

export function clearOfflineAccount(): void {
  try {
    window.localStorage.removeItem(OFFLINE_ACCOUNT_KEY);
    window.localStorage.removeItem(OFFLINE_LOCK_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function saveOfflinePasswordVerifier(
  user: User,
  password: string
): Promise<OfflineAccountSummary | null> {
  if (!user.email || !password || typeof crypto?.subtle === 'undefined') return null;
  const existing = readStoredRecord();
  const sameUser = existing?.uid === user.uid;
  const passwordVerifier = await deriveVerifier(password);
  const next: StoredOfflineRecord = {
    uid: user.uid,
    email: user.email.toLowerCase(),
    displayName: user.displayName || null,
    emailVerified: user.emailVerified,
    authMethod: 'password',
    lastVerifiedAt: new Date().toISOString(),
    passwordVerifier,
    pinVerifier: sameUser ? existing?.pinVerifier : undefined,
  };
  writeStoredRecord(next);
  resetLockState();
  return toSummary(next);
}

export function saveOfflineGoogleAccount(user: User): OfflineAccountSummary | null {
  if (!user.email) return null;
  const existing = readStoredRecord();
  const sameUser = existing?.uid === user.uid;
  const next: StoredOfflineRecord = {
    uid: user.uid,
    email: user.email.toLowerCase(),
    displayName: user.displayName || null,
    emailVerified: user.emailVerified,
    authMethod: 'google',
    lastVerifiedAt: new Date().toISOString(),
    passwordVerifier: sameUser ? existing?.passwordVerifier : undefined,
    pinVerifier: sameUser ? existing?.pinVerifier : undefined,
  };
  writeStoredRecord(next);
  return toSummary(next);
}

export async function saveOfflineUnlockPin(
  user: User,
  pin: string
): Promise<OfflineAccountSummary> {
  const cleanPin = pin.trim();
  if (cleanPin.length < 4 || cleanPin.length > 12) {
    throw new Error('Offline unlock PIN must be between 4 and 12 characters.');
  }
  if (!user.email) {
    throw new Error('An authenticated email account is required to save an offline PIN.');
  }
  if (typeof crypto?.subtle === 'undefined') {
    throw new Error('Secure cryptography is unavailable in this browser.');
  }
  const existing = readStoredRecord();
  const sameUser = existing?.uid === user.uid;
  const pinVerifier = await deriveVerifier(cleanPin);
  const next: StoredOfflineRecord = {
    uid: user.uid,
    email: user.email.toLowerCase(),
    displayName: user.displayName || null,
    emailVerified: user.emailVerified,
    authMethod: sameUser ? existing!.authMethod : 'google',
    lastVerifiedAt: new Date().toISOString(),
    passwordVerifier: sameUser ? existing?.passwordVerifier : undefined,
    pinVerifier,
  };
  writeStoredRecord(next);
  resetLockState();
  return toSummary(next);
}

export function removeOfflineUnlockPin(): OfflineAccountSummary | null {
  const existing = readStoredRecord();
  if (!existing) return null;
  const next: StoredOfflineRecord = {
    ...existing,
    pinVerifier: undefined,
  };
  writeStoredRecord(next);
  return toSummary(next);
}

export async function verifyOfflineSignIn(
  email: string,
  secret: string,
  kind: 'password' | 'pin'
): Promise<{ ok: true; session: OfflineSessionUser } | { ok: false; message: string }> {
  const lock = readLockState();
  if (lock.lockedUntil > Date.now()) {
    const minutes = Math.max(1, Math.ceil((lock.lockedUntil - Date.now()) / 60_000));
    return {
      ok: false,
      message: `Too many failed offline attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}, or connect to the internet to sign in.`,
    };
  }

  const stored = readStoredRecord();
  if (!stored) {
    return {
      ok: false,
      message: 'No offline account is saved on this device yet. Connect to the internet once to enable offline sign-in.',
    };
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail && normalizedEmail !== stored.email.toLowerCase()) {
    return {
      ok: false,
      message: `Only ${stored.email} is cached for offline sign-in on this device.`,
    };
  }

  const verifier = kind === 'pin' ? stored.pinVerifier : stored.passwordVerifier;
  if (!verifier) {
    return {
      ok: false,
      message:
        kind === 'pin'
          ? 'No offline unlock PIN is set on this device yet. Connect online once and set a PIN to unlock offline.'
          : 'No offline password is saved for this account. Connect online once with Email & Password or use your Offline Unlock PIN.',
    };
  }

  const matched = await verifySecret(secret, verifier);
  if (!matched) {
    const attempts = lock.failedAttempts + 1;
    if (attempts >= MAX_FAILED_ATTEMPTS) {
      writeLockState({ failedAttempts: attempts, lockedUntil: Date.now() + LOCKOUT_MS });
      return {
        ok: false,
        message: 'Too many failed offline attempts. Offline sign-in is locked for 15 minutes.',
      };
    }
    writeLockState({ failedAttempts: attempts, lockedUntil: 0 });
    const left = MAX_FAILED_ATTEMPTS - attempts;
    return {
      ok: false,
      message: `Incorrect ${kind === 'pin' ? 'offline PIN' : 'password'}. ${left} attempt${left === 1 ? '' : 's'} remaining.`,
    };
  }

  resetLockState();
  return {
    ok: true,
    session: {
      uid: stored.uid,
      email: stored.email,
      displayName: stored.displayName,
      emailVerified: stored.emailVerified,
      authMethod: stored.authMethod,
      unlockedAt: new Date().toISOString(),
    },
  };
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(OFFLINE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(OFFLINE_STORE_NAME)) {
          db.createObjectStore(OFFLINE_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveOfflineWorkbookSnapshot(
  uid: string,
  data: WorkbookData
): Promise<void> {
  if (!uid) return;
  const db = await openOfflineDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(OFFLINE_STORE_NAME, 'readwrite');
      tx.objectStore(OFFLINE_STORE_NAME).put(
        { savedAt: new Date().toISOString(), data },
        uid
      );
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadOfflineWorkbookSnapshot(
  uid: string
): Promise<{ savedAt: string; data: WorkbookData } | null> {
  if (!uid) return null;
  const db = await openOfflineDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(OFFLINE_STORE_NAME, 'readonly');
      const req = tx.objectStore(OFFLINE_STORE_NAME).get(uid);
      req.onsuccess = () => {
        const value = req.result as { savedAt?: string; data?: WorkbookData } | undefined;
        db.close();
        if (value?.data && value?.savedAt) {
          resolve({ savedAt: value.savedAt, data: value.data });
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}
