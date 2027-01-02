import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, WifiOff, X } from 'lucide-react';
import {
  clearOfflineSyncError,
  subscribeOfflineWrites,
  triggerReconnectSync,
} from '../firebase';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const [pendingCount, setPendingCount] = useState(0);
  const [syncError, setSyncError] = useState<string | null>(null);
  const wasOfflineRef = useRef(!isOnline);

  useEffect(() => {
    return subscribeOfflineWrites((count, err) => {
      setPendingCount(count);
      setSyncError(err);
    });
  }, []);

  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
      return;
    }

    if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      void triggerReconnectSync(true).catch(() => {
        // Handled via subscribeOfflineWrites syncError listener
      });
    }
  }, [isOnline]);

  if (syncError) {
    return (
      <div
        role="alert"
        className="fixed top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-red-50 border border-red-300 shadow-lg text-xs font-semibold text-red-950 w-[calc(100vw-2rem)] max-w-md"
      >
        <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
        <span className="flex-1">{syncError}</span>
        <button
          type="button"
          onClick={clearOfflineSyncError}
          aria-label="Dismiss sync error"
          className="p-0.5 rounded hover:bg-red-100 text-red-800 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  if (!isOnline) {
    const isDesktopOrAndroid = typeof window !== 'undefined' && 'ledgerDesktop' in window;
    if (isDesktopOrAndroid) {
      return null;
    }
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-300 shadow-lg text-xs font-semibold text-amber-950 max-w-[calc(100vw-2rem)]"
      >
        <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
        <span>
          {pendingCount > 0
            ? `Offline — ${pendingCount} saved change${pendingCount === 1 ? '' : 's'} queued on this device; auto-syncs when back online.`
            : 'Offline — changes auto-save on this device and sync when back online.'}
        </span>
      </div>
    );
  }

  // Back online sync runs quietly in the background without popping up in the window
  return null;
};
