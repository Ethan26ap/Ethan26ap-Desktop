import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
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
  persistentMultipleTabManager,
  waitForPendingWrites,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function createFirestoreInstance() {
  const baseOptions = {
    experimentalForceLongPolling: true,
    experimentalLongPollingOptions: { timeoutSeconds: 15 },
    ignoreUndefinedProperties: true,
  };
  try {
    return initializeFirestore(
      app,
      {
        ...baseOptions,
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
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
export const googleProvider = new GoogleAuthProvider();

const LAST_WORKSPACE_EMAIL_KEY = 'workspace_last_email';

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
  if (result.user.email) {
    try {
      window.localStorage.setItem(LAST_WORKSPACE_EMAIL_KEY, result.user.email);
    } catch {
      // ignore storage errors
    }
  }
  setWorkspaceAccessToken(credential.accessToken);
  return { user: result.user, accessToken: credential.accessToken };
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
   * When true and the browser is online, wait for the Firestore server write to
   * actually settle instead of resolving early as 'queued' after timeoutMs.
   * Ensures real server errors (such as permission-denied) propagate directly
   * to the caller's retry/fallback/error-handling logic.
   */
  waitForServer?: boolean;
  timeoutMs?: number;
}

/**
 * Ensures Firestore writes (setDoc/updateDoc/deleteDoc/batch.commit) never hang
 * when offline or on flaky connections. While offline, Firestore queues the write
 * in IndexedDB immediately (surviving reloads/restarts) and syncs automatically
 * once connectivity returns.
 */
export function commitWrite(
  promise: Promise<void>,
  label = 'Changes',
  options?: CommitWriteOptions
): Promise<'synced' | 'queued'> {
  if (!isBrowserOnline()) {
    pendingOfflineWrites += 1;
    notifyOfflineSyncListeners();
    promise
      .then(() => {
        pendingOfflineWrites = Math.max(0, pendingOfflineWrites - 1);
        notifyOfflineSyncListeners();
      })
      .catch((err) => {
        pendingOfflineWrites = Math.max(0, pendingOfflineWrites - 1);
        lastOfflineSyncError = `Could not sync ${label}: ${err instanceof Error ? err.message : String(err)}`;
        console.error(lastOfflineSyncError, err);
        notifyOfflineSyncListeners();
      });
    return Promise.resolve('queued');
  }

  const waitForServer = Boolean(options?.waitForServer);
  const timeoutMs = options?.timeoutMs ?? 3500;

  return new Promise<'synced' | 'queued'>((resolve, reject) => {
    let settled = false;
    let timer: number | null = null;

    const markQueued = () => {
      if (settled) return;
      settled = true;
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('offline', handleOffline);
      }
      pendingOfflineWrites += 1;
      notifyOfflineSyncListeners();
      resolve('queued');
    };

    const handleOffline = () => {
      markQueued();
    };

    const cleanup = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('offline', handleOffline);
      }
    };

    if (waitForServer) {
      if (typeof window !== 'undefined') {
        window.addEventListener('offline', handleOffline, { once: true });
      }
    } else {
      timer = window.setTimeout(markQueued, timeoutMs);
    }

    promise
      .then(() => {
        cleanup();
        if (settled) {
          pendingOfflineWrites = Math.max(0, pendingOfflineWrites - 1);
          notifyOfflineSyncListeners();
        } else {
          settled = true;
          resolve('synced');
        }
      })
      .catch((err) => {
        cleanup();
        if (settled) {
          pendingOfflineWrites = Math.max(0, pendingOfflineWrites - 1);
          lastOfflineSyncError = `Could not sync ${label}: ${err instanceof Error ? err.message : String(err)}`;
          console.error(lastOfflineSyncError, err);
          notifyOfflineSyncListeners();
        } else {
          settled = true;
          reject(err);
        }
      });
  });
}

export async function getDocOfflineSafe<T>(
  ref: DocumentReference<T>
): Promise<DocumentSnapshot<T> | null> {
  if (!isBrowserOnline()) {
    try {
      return await getDocFromCache(ref);
    } catch {
      return null;
    }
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

export async function triggerReconnectSync(): Promise<void> {
  if (!isBrowserOnline()) return;
  try {
    await enableNetwork(db);
  } catch {
    // Ignore if network is already active.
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



