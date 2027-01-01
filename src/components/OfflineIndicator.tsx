import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw, WifiOff, X } from 'lucide-react';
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
  const [syncingOnReconnect, setSyncingOnReconnect] = useState(false);
  const [justSynced, setJustSynced] = useState(false);
  const wasOfflineRef = useRef(!isOnline);
  const syncedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return subscribeOfflineWrites((count, err) => {
      setPendingCount(count);
      setSyncError(err);
    });
  }, []);

  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
      setJustSynced(false);
      return;
    }

    if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      let cancelled = false;
      setSyncingOnReconnect(true);
      void triggerReconnectSync(true)
        .then(() => {
          if (cancelled) return;
          setSyncingOnReconnect(false);
          setJustSynced(true);
          if (syncedTimerRef.current) window.clearTimeout(syncedTimerRef.current);
          syncedTimerRef.current = window.setTimeout(() => {
            setJustSynced(false);
          }, 3500);
        })
        .catch(() => {
          if (!cancelled) setSyncingOnReconnect(false);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [isOnline]);

  useEffect(() => {
    return () => {
      if (syncedTimerRef.current) window.clearTimeout(syncedTimerRef.current);
    };
  }, []);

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

  if (syncingOnReconnect || pendingCount > 0) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-sky-50 border border-sky-300 shadow-lg text-xs font-semibold text-sky-950 max-w-[calc(100vw-2rem)]"
      >
        <RefreshCw className="w-4 h-4 text-sky-700 shrink-0 animate-spin" />
        <span>
          Back online — syncing {pendingCount > 0 ? `${pendingCount} saved change${pendingCount === 1 ? '' : 's'}` : 'offline changes'}...
        </span>
      </div>
    );
  }

  if (justSynced) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-300 shadow-lg text-xs font-semibold text-emerald-950 max-w-[calc(100vw-2rem)]"
      >
        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
        <span>All offline changes synced.</span>
      </div>
    );
  }

  return null;
};
