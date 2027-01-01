import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  type User,
} from 'firebase/auth';
import {
  doc,
  type DocumentReference,
  type DocumentSnapshot,
  enableNetwork,
  getDoc,
  getDocFromCache,
  getDocFromServer,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentSingleTabManager,
  waitForPendingWrites,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

const FIRESTORE_MEMORY_FALLBACK_KEY = 'ledgersheet_fs_memory_fallback';
const FIRESTORE_RELOAD_TS_KEY = 'ledgersheet_fs_recovery_ts';

function readSessionFlag(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeSessionFlag(key: string, value: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (value === null) {
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, value);
    }
  } catch {
    // ignore storage access issues
  }
}

/**
 * Deletes ONLY Firestore SDK's internal IndexedDB databases (`firestore/...`),
 * never touching the app's own `ledgersheet_offline_cache_v1` snapshots or localStorage.
 */
async function purgeFirestoreInternalIndexedDb(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const dbFactory = indexedDB as IDBFactory & {
      databases?: () => Promise<Array<{ name?: string }>>;
    };
    const names = new Set<string>();
    if (typeof dbFactory.databases === 'function') {
      const list = await dbFactory.databases();
      for (const info of list) {
        if (info.name && info.name.startsWith('firestore')) {
          names.add(info.name);
        }
      }
    }
    const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
    const appName = app.name || '[DEFAULT]';
    names.add(`firestore/${appName}/${firebaseConfig.projectId}/${dbId}/main`);
    names.add(`firestore/${appName}/${firebaseConfig.projectId}/(default)/main`);

    await Promise.all(
      Array.from(names).map(
        (name) =>
          new Promise<void>((resolve) => {
            try {
              const req = indexedDB.deleteDatabase(name);
              req.onsuccess = () => resolve();
              req.onerror = () => resolve();
              req.onblocked = () => resolve();
            } catch {
              resolve();
            }
          })
      )
    );
  } catch {
    // best-effort cleanup
  }
}

function createFirestoreInstance() {
  const baseOptions = {
    experimentalAutoDetectLongPolling: true,
    ignoreUndefinedProperties: true,
  };
  const forceMemoryCache = readSessionFlag(FIRESTORE_MEMORY_FALLBACK_KEY) === '1';
  if (forceMemoryCache) {
    // Clean any corrupted Firestore IndexedDB store in the background while booting safely in memory.
    void purgeFirestoreInternalIndexedDb().then(() => {
      writeSessionFlag(FIRESTORE_MEMORY_FALLBACK_KEY, null);
    });
    return initializeFirestore(
      app,
      {
        ...baseOptions,
        localCache: memoryLocalCache(),
      },
      firebaseConfig.firestoreDatabaseId
    );
  }
  try {
    return initializeFirestore(
      app,
      {
        ...baseOptions,
        localCache: persistentLocalCache({
          tabManager: persistentSingleTabManager({ forceOwnership: true }),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch (err) {
    console.warn('Persistent offline cache unavailable; falling back to memory cache.', err);
    return initializeFirestore(
      app,
      {
        ...baseOptions,
        localCache: memoryLocalCache(),
      },
      firebaseConfig.firestoreDatabaseId
    );
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Fallback silently if browser blocks persistent storage
});
export const loginGoogleProvider = new GoogleAuthProvider();
export const googleProvider = new GoogleAuthProvider();

const LAST_WORKSPACE_EMAIL_KEY = 'workspace_last_email';

function saveLastWorkspaceEmail(email: string | null | undefined): void {
  if (!email) return;
  try {
    window.localStorage.setItem(LAST_WORKSPACE_EMAIL_KEY, email);
  } catch {
    // ignore storage errors
  }
}

export function getLastWorkspaceEmail(): string {
  try {
    return window.localStorage.getItem(LAST_WORKSPACE_EMAIL_KEY) || '';
  } catch {
    return '';
  }
}

export function clearLastWorkspaceEmail(): void {
  try {
    window.localStorage.removeItem(LAST_WORKSPACE_EMAIL_KEY);
  } catch {
    // ignore storage errors
  }
}

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
  'https://www.googleapis.com/auth/forms.body',
  'https://www.googleapis.com/auth/forms.body.readonly',
  'https://www.googleapis.com/auth/forms.responses.readonly',
  'https://www.googleapis.com/auth/chat.spaces',
  'https://www.googleapis.com/auth/chat.spaces.create',
  'https://www.googleapis.com/auth/chat.spaces.readonly',
  'https://www.googleapis.com/auth/chat.messages',
  'https://www.googleapis.com/auth/chat.messages.create',
  'https://www.googleapis.com/auth/chat.messages.readonly',
  'https://www.googleapis.com/auth/chat.memberships.readonly',
  'https://mail.google.com/',
  'https://www.googleapis.com/auth/gmail.addons.current.action.compose',
  'https://www.googleapis.com/auth/gmail.addons.current.message.action',
  'https://www.googleapis.com/auth/gmail.addons.current.message.metadata',
  'https://www.googleapis.com/auth/gmail.addons.current.message.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.insert',
  'https://www.googleapis.com/auth/gmail.labels',
  'https://www.googleapis.com/auth/gmail.metadata',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.settings.basic',
  'https://www.googleapis.com/auth/gmail.settings.sharing',
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/calendar.acls',
  'https://www.googleapis.com/auth/calendar.acls.readonly',
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/calendar.calendarlist',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.calendars',
  'https://www.googleapis.com/auth/calendar.calendars.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.events.freebusy',
  'https://www.googleapis.com/auth/calendar.events.owned',
  'https://www.googleapis.com/auth/calendar.events.owned.readonly',
  'https://www.googleapis.com/auth/calendar.events.public.readonly',
  'https://www.googleapis.com/auth/calendar.events.readonly',
  'https://www.googleapis.com/auth/calendar.freebusy',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.settings.readonly',
] as const;

for (const scope of WORKSPACE_SCOPES) {
  googleProvider.addScope(scope);
}

// Strictly in-memory OAuth access token cache (never stored in localStorage/sessionStorage).
let cachedWorkspaceToken: string | null = null;
const workspaceTokenListeners = new Set<(token: string | null) => void>();

function notifyWorkspaceTokenListeners(): void {
  for (const listener of workspaceTokenListeners) {
    listener(cachedWorkspaceToken);
  }
}

export function setWorkspaceAccessToken(token: string | null): void {
  cachedWorkspaceToken = token;
  notifyWorkspaceTokenListeners();
}

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceToken;
}

export function clearWorkspaceAccessToken(): void {
  if (cachedWorkspaceToken === null) return;
  cachedWorkspaceToken = null;
  notifyWorkspaceTokenListeners();
}

export function subscribeWorkspaceToken(listener: (token: string | null) => void): () => void {
  workspaceTokenListeners.add(listener);
  listener(cachedWorkspaceToken);
  return () => {
    workspaceTokenListeners.delete(listener);
  };
}

// Clear in-memory Workspace token automatically on sign-out.
onAuthStateChanged(auth, (currentUser) => {
  if (currentUser?.email) {
    try {
      window.localStorage.setItem(LAST_WORKSPACE_EMAIL_KEY, currentUser.email);
    } catch {
      // ignore storage errors
    }
  } else if (!currentUser) {
    clearWorkspaceAccessToken();
  }
});

/**
 * Prompts the user via Firebase Auth Google Sign-In popup to obtain a fresh
 * Google Workspace OAuth access token (cached in memory only).
 * Uses login_hint to pre-select the user's remembered Google account.
 */
export async function connectGoogleWorkspace(
  loginHintEmail?: string
): Promise<{ user: User; accessToken: string }> {
  const hint = (loginHintEmail || auth.currentUser?.email || getLastWorkspaceEmail()).trim();
  if (hint) {
    googleProvider.setCustomParameters({ login_hint: hint });
  }
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Could not obtain a Google Workspace access token. Please allow pop-ups and try again.');
  }
  saveLastWorkspaceEmail(result.user.email);
  setWorkspaceAccessToken(credential.accessToken);
  return { user: result.user, accessToken: credential.accessToken };
}

/**
 * Signs into Firebase Auth using a Google OAuth ID token and/or access token
 * obtained from the hosted system-browser authentication bridge (desktop/Android).
 */
export async function signInWithGoogleTokens(
  idToken?: string,
  accessToken?: string
): Promise<User> {
  const cleanIdToken = idToken?.trim() || null;
  const cleanAccessToken = accessToken?.trim() || null;
  if (!cleanIdToken && !cleanAccessToken) {
    throw new Error('Google sign-in did not return a valid credential token.');
  }
  const credential = GoogleAuthProvider.credential(cleanIdToken, cleanAccessToken);
  const result = await signInWithCredential(auth, credential);
  saveLastWorkspaceEmail(result.user.email);
  return result.user;
}

/**
 * Standard Google sign-in requesting only basic profile/email scopes (not the 45 Workspace scopes).
 * Uses signInWithPopup with automatic fallback to signInWithRedirect if pop-ups are blocked.
 */
export async function signInWithGoogleAccount(
  loginHintEmail?: string
): Promise<{ user: User; redirected: false } | { user: null; redirected: true }> {
  const hint = (loginHintEmail || auth.currentUser?.email || getLastWorkspaceEmail()).trim();
  loginGoogleProvider.setCustomParameters(hint ? { login_hint: hint } : {});
  try {
    const result = await signInWithPopup(auth, loginGoogleProvider);
    saveLastWorkspaceEmail(result.user.email);
    return { user: result.user, redirected: false };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, loginGoogleProvider);
      return { user: null, redirected: true };
    }
    throw err;
  }
}

export async function consumePendingGoogleRedirect(): Promise<User | null> {
  const result = await getRedirectResult(auth);
  if (!result?.user) return null;
  saveLastWorkspaceEmail(result.user.email);
  return result.user;
}

export const WORKSPACE_PROJECT_ID = firebaseConfig.projectId;

export function isBrowserOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

type OfflineSyncListener = (pendingCount: number, lastError: string | null) => void;
let pendingOfflineWrites = 0;
let lastOfflineSyncError: string | null = null;
const offlineSyncListeners = new Set<OfflineSyncListener>();

function notifyOfflineSyncListeners(): void {
  for (const listener of offlineSyncListeners) {
    listener(pendingOfflineWrites, lastOfflineSyncError);
  }
}

export function subscribeOfflineWrites(listener: OfflineSyncListener): () => void {
  offlineSyncListeners.add(listener);
  listener(pendingOfflineWrites, lastOfflineSyncError);
  return () => {
    offlineSyncListeners.delete(listener);
  };
}

export function clearOfflineSyncError(): void {
  if (lastOfflineSyncError === null) return;
  lastOfflineSyncError = null;
  notifyOfflineSyncListeners();
}

export interface CommitWriteOptions {
  /**
   * Legacy option preserved for caller compatibility. All writes now commit
   * immediately to Firestore's persistent local cache (IndexedDB) and finish
   * uploading in the background without blocking the UI.
   */
  waitForServer?: boolean;
  timeoutMs?: number;
  /** Optional callback invoked if the background server write fails (for retry/fallback). */
  onBackgroundError?: (error: unknown) => void;
}

/**
 * Ensures Firestore writes (setDoc/updateDoc/deleteDoc/batch.commit) complete
 * instantly without lagging or waiting on network roundtrips. Because Firestore
 * uses persistentLocalCache (IndexedDB), every write is durably saved locally
 * immediately (surviving reloads/restarts) and uploads in FIFO order automatically.
 * Any background server rejection is logged and surfaced via subscribeOfflineWrites
 * (and optional onBackgroundError callback).
 */
export function commitWrite(
  promise: Promise<void>,
  label = 'Changes',
  options?: CommitWriteOptions
): Promise<'synced' | 'queued'> {
  let settled = false;
  let countedAsPending = false;
  let pendingTimer: number | null = null;

  const markPending = () => {
    if (settled || countedAsPending) return;
    countedAsPending = true;
    if (pendingTimer !== null) {
      window.clearTimeout(pendingTimer);
      pendingTimer = null;
    }
    pendingOfflineWrites += 1;
    notifyOfflineSyncListeners();
  };

  if (!isBrowserOnline()) {
    markPending();
  } else if (typeof window !== 'undefined') {
    pendingTimer = window.setTimeout(markPending, 2500);
  }

  promise
    .then(() => {
      settled = true;
      if (pendingTimer !== null) {
        window.clearTimeout(pendingTimer);
        pendingTimer = null;
      }
      if (countedAsPending) {
        pendingOfflineWrites = Math.max(0, pendingOfflineWrites - 1);
        notifyOfflineSyncListeners();
      }
    })
    .catch((err) => {
      settled = true;
      if (pendingTimer !== null) {
        window.clearTimeout(pendingTimer);
        pendingTimer = null;
      }
      if (countedAsPending) {
        pendingOfflineWrites = Math.max(0, pendingOfflineWrites - 1);
      }
      if (options?.onBackgroundError) {
        try {
          options.onBackgroundError(err);
        } catch (cbErr) {
          console.error(`Background fallback failed for ${label}:`, cbErr);
        }
        notifyOfflineSyncListeners();
        return;
      }
      lastOfflineSyncError = `Could not sync ${label}: ${err instanceof Error ? err.message : String(err)}`;
      console.error(lastOfflineSyncError, err);
      notifyOfflineSyncListeners();
    });

  return Promise.resolve('queued');
}

export async function getDocOfflineSafe<T>(
  ref: DocumentReference<T>,
  preferCache = false
): Promise<DocumentSnapshot<T> | null> {
  if (preferCache || !isBrowserOnline()) {
    try {
      const cached = await getDocFromCache(ref);
      if (cached) return cached;
    } catch {
      if (!isBrowserOnline()) return null;
    }
    if (!isBrowserOnline()) return null;
  }
  try {
    return await getDoc(ref);
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('network')) {
      try {
        return await getDocFromCache(ref);
      } catch {
        return null;
      }
    }
    throw err;
  }
}

export async function triggerReconnectSync(forceEnableNetwork = false): Promise<void> {
  if (!isBrowserOnline()) return;
  if (forceEnableNetwork) {
    try {
      await enableNetwork(db);
    } catch {
      // Ignore if network is already active.
    }
  }
  await waitForPendingWrites(db);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('User must be signed in.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

function isFirestoreInternalAssertion(reason: unknown): boolean {
  const text =
    reason instanceof Error
      ? `${reason.name}: ${reason.message}`
      : typeof reason === 'string'
        ? reason
        : String(reason || '');
  return /FIRESTORE.*INTERNAL ASSERTION FAILED|Unexpected state \(ID:\s*[a-z0-9]+\)/i.test(text);
}

let firestoreRecoveryInProgress = false;

function handleFirestoreInternalAssertion(): void {
  if (firestoreRecoveryInProgress || typeof window === 'undefined') return;
  firestoreRecoveryInProgress = true;
  writeSessionFlag(FIRESTORE_MEMORY_FALLBACK_KEY, '1');

  const now = Date.now();
  const lastReloadTs = Number(readSessionFlag(FIRESTORE_RELOAD_TS_KEY) || '0');
  const canAutoReload = !Number.isFinite(lastReloadTs) || now - lastReloadTs > 20_000;

  void Promise.race([
    purgeFirestoreInternalIndexedDb(),
    new Promise<void>((resolve) => window.setTimeout(resolve, 500)),
  ]).finally(() => {
    if (canAutoReload) {
      writeSessionFlag(FIRESTORE_RELOAD_TS_KEY, String(now));
      window.location.reload();
    } else {
      lastOfflineSyncError =
        'Firestore local sync cache reset needed. Please click Reload or refresh this page once.';
      notifyOfflineSyncListeners();
      firestoreRecoveryInProgress = false;
    }
  });
}

if (typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    if (isFirestoreInternalAssertion(event.error || event.message)) {
      event.preventDefault();
      handleFirestoreInternalAssertion();
    }
  });
  window.addEventListener('unhandledrejection', (event) => {
    if (isFirestoreInternalAssertion(event.reason)) {
      event.preventDefault();
      handleFirestoreInternalAssertion();
    }
  });

  if (isBrowserOnline()) {
    void getDocFromServer(doc(db, 'test', 'connection')).catch((error) => {
      if (error instanceof Error && error.message.includes('the client is offline')) {
        console.error('Please check your Firebase configuration.');
      }
    });
  }
}



