export type NativeUpdateState = 'idle' | 'downloading' | 'installing' | 'up-to-date' | 'failed';

export interface NativeUpdateStatus {
  state: NativeUpdateState;
  message?: string;
  version?: string;
}

export interface LedgerDesktopBridge {
  isDesktop: true;
  isAndroid?: boolean;
  updateNow?: () => void | Promise<void>;
  openExternal?: (url: string) => void;
  supportsExternalGoogleAuth?: boolean;
  consumePendingGoogleAuth?: () => string;
}

export interface LedgerAndroidAuthResponse {
  accessToken: string;
  grantedScopes?: string[];
}

export interface LedgerAndroidAuthError {
  code?: 'cancelled' | 'network_error' | 'forbidden' | 'invalid_scopes' | 'sign_in_required' | 'failed' | 'unavailable' | string;
  message: string;
}

export interface LedgerAndroidAuth {
  isAvailable?: () => boolean;
  requestWorkspaceToken: (
    scopes: string[] | string,
    options?: { hint?: string }
  ) => Promise<LedgerAndroidAuthResponse>;
}

declare global {
  interface Window {
    ledgerDesktop?: LedgerDesktopBridge;
    ledgerAndroidAuth?: LedgerAndroidAuth;
    __ledgerAuthCallbacks?: Record<
      string,
      {
        resolve: (result: LedgerAndroidAuthResponse) => void;
        reject: (error: LedgerAndroidAuthError) => void;
      }
    >;
    __ledgerUpdateStatus?: NativeUpdateStatus;
    __ledgerOnUpdateStatus?: (status: NativeUpdateStatus) => void;
    __ledgerOnGoogleAuthCallback?: (callbackUrl: string) => void;
  }
}

export {};
