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

declare global {
  interface Window {
    ledgerDesktop?: LedgerDesktopBridge;
    __ledgerUpdateStatus?: NativeUpdateStatus;
    __ledgerOnUpdateStatus?: (status: NativeUpdateStatus) => void;
    __ledgerOnGoogleAuthCallback?: (callbackUrl: string) => void;
  }
}

export {};
