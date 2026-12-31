import React, { useEffect, useState, useCallback } from 'react';
import {
  CheckCircle2,
  Cloud,
  Download,
  ExternalLink,
  RefreshCw,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { waitForPendingWrites } from 'firebase/firestore';
import { db } from '../firebase';
import type { LiveSyncMeta } from '../lib/ledgerAutomation';

interface UpdatesSyncSheetProps {
  syncMeta: LiveSyncMeta;
  onRefreshData?: () => Promise<void>;
}

export const UpdatesSyncSheet: React.FC<UpdatesSyncSheetProps> = ({ syncMeta, onRefreshData }) => {
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [updateStatus, setUpdateStatus] = useState<'checking' | 'up-to-date' | 'update-available' | 'offline' | 'error'>('checking');
  const [latestRelease, setLatestRelease] = useState<{ tag: string; name: string; url: string } | null>(null);
  const [lastCheckTime, setLastCheckTime] = useState<Date | null>(null);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [syncSuccessMessage, setSyncSuccessMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const buildNumber = typeof process !== 'undefined' && process.env?.BUILD_NUMBER ? process.env.BUILD_NUMBER : '';
  const githubRepo = (typeof process !== 'undefined' && process.env?.GITHUB_REPOSITORY) || 'oumabrian/ledgersheet';

  const installedVersionLabel = buildNumber ? `v${buildNumber}` : 'Online version';
  const installedNum = buildNumber ? parseInt(buildNumber.replace(/\D/g, ''), 10) || 0 : 0;

  const checkForUpdates = useCallback(async () => {
    if (!navigator.onLine) {
      setUpdateStatus('offline');
      setLastCheckTime(new Date());
      return;
    }
    setUpdateStatus('checking');
    try {
      const res = await fetch(`https://api.github.com/repos/${githubRepo}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!res.ok) {
        throw new Error(`GitHub API error: ${res.status}`);
      }
      const data = await res.json();
      const tagName = String(data.tag_name || data.name || '');
      const remoteNum = parseInt(tagName.replace(/\D/g, ''), 10) || 0;

      setLatestRelease({
        tag: tagName,
        name: data.name || tagName,
        url: data.html_url || `https://github.com/${githubRepo}/releases/latest`,
      });
      setLastCheckTime(new Date());

      if (installedNum > 0 && remoteNum > installedNum) {
        setUpdateStatus('update-available');
      } else {
        setUpdateStatus('up-to-date');
      }
    } catch {
      setUpdateStatus('error');
      setLastCheckTime(new Date());
    }
  }, [githubRepo, installedNum]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void checkForUpdates();
    };
    const handleOffline = () => {
      setIsOnline(false);
      setUpdateStatus('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Check at startup
    void checkForUpdates();

    // Check every hour
    const interval = window.setInterval(() => {
      void checkForUpdates();
    }, 3600000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.clearInterval(interval);
    };
  }, [checkForUpdates]);

  const handleSyncNow = async () => {
    if (!navigator.onLine) {
      setSyncError('Device is offline. Connect to the internet to sync with Firestore.');
      return;
    }
    setSyncing(true);
    setSyncError(null);
    setSyncSuccessMessage(null);
    try {
      await waitForPendingWrites(db);
      if (onRefreshData) {
        await onRefreshData();
      }
      setSyncSuccessMessage('Sync successful: all changes confirmed by Firestore server.');
      window.setTimeout(() => setSyncSuccessMessage(null), 4000);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Sync failed. Could not confirm with Firestore.');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
        <div>
          <h2 className="font-display text-lg font-bold text-[#1C0E05] flex items-center gap-2">
            <RefreshCw className="w-5 h-5 text-teal-700" />
            <span>Updates &amp; Data Sync</span>
          </h2>
          <p className="text-xs text-[#4E2B16] mt-1">
            Manage application updates across online, desktop &amp; Android apps, and monitor Firestore cloud synchronization.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold ${
            isOnline ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200'
          }`}>
            {isOnline ? <Wifi className="w-3.5 h-3.5 text-emerald-600" /> : <WifiOff className="w-3.5 h-3.5 text-amber-600" />}
            <span>{isOnline ? 'Online' : 'Offline'}</span>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Version & Update Check Card */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[#1C0E05] flex items-center gap-2">
              <Download className="w-4 h-4 text-teal-700" />
              <span>Application Version &amp; Updates</span>
            </h3>
            <span className="font-mono text-xs px-2.5 py-1 rounded-lg bg-slate-100 text-[#1C0E05] font-bold">
              {installedVersionLabel}
            </span>
          </div>

          <div className="space-y-3 pt-2 text-xs text-[#3E200F]">
            <div className="flex items-center justify-between py-2 border-b border-slate-100">
              <span className="text-[#4E2B16]">Repository</span>
              <span className="font-mono text-[#1C0E05] font-semibold">{githubRepo}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-slate-100">
              <span className="text-[#4E2B16]">Last Checked</span>
              <span className="font-mono text-[#1C0E05]">
                {lastCheckTime ? lastCheckTime.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) : 'Just now'}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-slate-100">
              <span className="text-[#4E2B16]">Update Status</span>
              <div>
                {updateStatus === 'checking' && <span className="text-amber-600 font-semibold animate-pulse">Checking...</span>}
                {updateStatus === 'up-to-date' && <span className="text-emerald-700 font-semibold inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Up to date</span>}
                {updateStatus === 'offline' && <span className="text-amber-700 font-semibold">Offline</span>}
                {updateStatus === 'error' && <span className="text-red-700 font-semibold">Could not check</span>}
                {updateStatus === 'update-available' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                    Update Available ({latestRelease?.tag})
                  </span>
                )}
              </div>
            </div>
          </div>

          {updateStatus === 'update-available' && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
              <div className="font-semibold">Update available. Keep the app open for 2 minutes with internet on, then fully close and reopen it.</div>
              {latestRelease?.url && (
                <a
                  href={latestRelease.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-teal-700 hover:underline font-semibold"
                >
                  <span>View release notes on GitHub</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          <div className="pt-2">
            <button
              type="button"
              disabled={updateStatus === 'checking'}
              onClick={() => void checkForUpdates()}
              className="w-full py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${updateStatus === 'checking' ? 'animate-spin' : ''}`} />
              <span>Check for Updates</span>
            </button>
          </div>
        </div>

        {/* Data Sync Card */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[#1C0E05] flex items-center gap-2">
              <Cloud className="w-4 h-4 text-teal-700" />
              <span>Firestore Cloud Synchronization</span>
            </h3>
            <span className={`font-mono text-xs px-2.5 py-1 rounded-lg font-semibold ${
              syncMeta.hasPendingWrites ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900'
            }`}>
              {syncMeta.hasPendingWrites ? 'Pending Uploads' : 'Fully Synced'}
            </span>
          </div>

          <div className="space-y-3 pt-2 text-xs text-[#3E200F]">
            <div className="flex items-center justify-between py-2 border-b border-slate-100">
              <span className="text-[#4E2B16]">Connection State</span>
              <span className={`font-semibold ${syncMeta.connected && !syncMeta.fromCache ? 'text-emerald-700' : 'text-amber-700'}`}>
                {syncMeta.connected && !syncMeta.fromCache ? 'Connected Live' : syncMeta.fromCache ? 'Cached / Offline Mode' : 'Connecting...'}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-slate-100">
              <span className="text-[#4E2B16]">Pending Local Changes</span>
              <span className="font-mono font-semibold text-[#1C0E05]">
                {syncMeta.hasPendingWrites ? 'Changes waiting to upload' : 'None (all changes synchronized)'}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-slate-100">
              <span className="text-[#4E2B16]">Last Synced At</span>
              <span className="font-mono text-[#1C0E05]">
                {syncMeta.lastSyncedAt ? syncMeta.lastSyncedAt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) : 'Just now'}
              </span>
            </div>
          </div>

          {syncSuccessMessage && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
              {syncSuccessMessage}
            </div>
          )}
          {syncError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {syncError}
            </div>
          )}

          <div className="pt-2">
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSyncNow()}
              className="w-full py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Cloud className={`w-3.5 h-3.5 ${syncing ? 'animate-bounce' : ''}`} />
              <span>{syncing ? 'Confirming with Firestore...' : 'Sync Now'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
