import React, { useEffect, useState } from 'react';
import { type User } from 'firebase/auth';
import { ShieldCheck, Trash2, WifiOff, X } from 'lucide-react';
import {
  clearOfflineAccount,
  removeOfflineUnlockPin,
  saveOfflineUnlockPin,
  type OfflineAccountSummary,
} from '../lib/offlineAuth';

interface OfflinePinModalProps {
  open: boolean;
  onClose: () => void;
  user: User;
  offlineAccount: OfflineAccountSummary | null;
  onAccountUpdated: (next: OfflineAccountSummary | null) => void;
}

export const OfflinePinModal: React.FC<OfflinePinModalProps> = ({
  open,
  onClose,
  user,
  offlineAccount,
  onAccountUpdated,
}) => {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPin('');
    setConfirmPin('');
    setError(null);
    setNotice(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const clean = pin.trim();
    if (clean.length < 4 || clean.length > 12) {
      setError('Enter a PIN between 4 and 12 digits or characters.');
      return;
    }
    if (clean !== confirmPin.trim()) {
      setError('The two PIN entries do not match.');
      return;
    }
    setBusy(true);
    try {
      const updated = await saveOfflineUnlockPin(user, clean);
      onAccountUpdated(updated);
      setPin('');
      setConfirmPin('');
      setNotice('Offline unlock PIN saved on this device.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save offline PIN.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemovePin = () => {
    const updated = removeOfflineUnlockPin();
    onAccountUpdated(updated);
    setNotice('Offline unlock PIN removed from this device.');
    setError(null);
  };

  const handleClearDevice = () => {
    clearOfflineAccount();
    onAccountUpdated(null);
    setNotice('Offline sign-in data removed from this device.');
    setError(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="offline-pin-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden">
        <header className="relative bg-[#184C35] px-6 py-5 text-white">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close offline sign-in settings"
            className="absolute right-4 top-4 p-1.5 rounded-md text-emerald-100/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2.5 pr-8">
            <WifiOff className="w-5 h-5 text-[#F3D266] shrink-0" />
            <div>
              <h2 id="offline-pin-modal-title" className="font-display text-lg font-bold leading-tight">
                Offline Sign-In PIN
              </h2>
              <p className="text-xs text-emerald-100 mt-0.5 truncate">
                {user.email}
              </p>
            </div>
          </div>
        </header>
        <div className="h-1 bg-[#D49B1A]" />

        <div className="p-6 space-y-4">
          <p className="text-xs text-[#3E200F] leading-relaxed">
            Set a private PIN for this device so you can unlock your cached workbook even when there is no internet connection (ideal if you sign in with Google). Your PIN is stored securely as a salted hash and never in plain text.
          </p>

          <div className="flex items-center gap-2 text-xs text-[#184C35] bg-[#EEF5F1] border border-[#184C35]/20 rounded-lg px-3 py-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              {offlineAccount?.hasPinVerifier
                ? 'Offline PIN is active on this device.'
                : offlineAccount?.hasPasswordVerifier
                  ? 'Email password offline sign-in is active. Add a PIN too if desired.'
                  : 'No offline PIN set yet on this device.'}
            </span>
          </div>

          {error && (
            <div role="alert" className="p-3 rounded-md bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {notice && (
            <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
              {notice}
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="offline-pin-input" className="block text-xs font-semibold text-[#2E170A]">
                {offlineAccount?.hasPinVerifier ? 'New Offline PIN' : 'Create Offline PIN'}
              </label>
              <input
                id="offline-pin-input"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                minLength={4}
                maxLength={12}
                required
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="4 to 12 digits or characters"
                className="w-full h-10 px-3 rounded-md bg-white border border-slate-300 text-sm text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-[#184C35]/20 focus:border-[#184C35]"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="offline-pin-confirm" className="block text-xs font-semibold text-[#2E170A]">
                Confirm PIN
              </label>
              <input
                id="offline-pin-confirm"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                minLength={4}
                maxLength={12}
                required
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                placeholder="Re-enter PIN"
                className="w-full h-10 px-3 rounded-md bg-white border border-slate-300 text-sm text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-[#184C35]/20 focus:border-[#184C35]"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 h-10 rounded-md bg-[#166534] hover:bg-[#14532D] disabled:opacity-60 text-white text-xs font-bold uppercase tracking-wide cursor-pointer"
              >
                {busy ? 'Saving...' : 'Save Offline PIN'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="h-10 px-4 rounded-md bg-slate-200 hover:bg-slate-300 text-[#1C0E05] text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </form>

          {(offlineAccount?.hasPinVerifier || offlineAccount?.hasPasswordVerifier) && (
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              {offlineAccount?.hasPinVerifier && (
                <button
                  type="button"
                  onClick={handleRemovePin}
                  className="inline-flex items-center gap-1 text-[#4E2B16] hover:text-red-700 font-medium cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove PIN
                </button>
              )}
              <button
                type="button"
                onClick={handleClearDevice}
                className="text-red-700 hover:underline font-medium cursor-pointer ml-auto"
              >
                Disable offline sign-in
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
