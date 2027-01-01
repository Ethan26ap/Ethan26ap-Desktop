export type NativeUpdateState = 'idle' | 'downloading' | 'installing' | 'up-to-date' | 'failed';

export interface NativeUpdateStatus {
  state: NativeUpdateState;
  message?: string;
  version?: string;
}

export interface LedgerDesktopBridge {
  isDesktop: true;
  updateNow?: () => void | Promise<void>;
}

declare global {
  interface Window {
    ledgerDesktop?: LedgerDesktopBridge;
    __ledgerUpdateStatus?: NativeUpdateStatus;
    __ledgerOnUpdateStatus?: (status: NativeUpdateStatus) => void;
  }
}

export {};
