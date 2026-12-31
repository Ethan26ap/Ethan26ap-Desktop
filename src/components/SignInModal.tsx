import React, { useEffect, useState } from 'react';
import { KeyRound, Mail, MapPin, ShieldCheck, Users, WifiOff, X } from 'lucide-react';
import {
  BRAND_LOGO_SRC,
  DEFAULT_BUSINESS_NAME,
  DEFAULT_LOCATION,
  DEFAULT_WELCOME_MESSAGE,
  getTimeGreeting,
  type LoginBusinessBranding,
} from '../lib/authBranding';
import type { OfflineAccountSummary } from '../lib/offlineAuth';
import type { TerminalRoster } from '../lib/operatorAuth';

type AuthMode = 'signin' | 'usernamePin' | 'signup' | 'reset';

interface SignInModalProps {
  open: boolean;
  onClose: () => void;
  branding: LoginBusinessBranding;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailSignUp: (fullName: string, email: string, password: string) => Promise<void>;
  onPasswordReset: (email: string) => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
  onOpenChangePassword: (initialEmail: string) => void;
  loading: boolean;
  error: string | null;
  notice: string | null;
  onClearFeedback: () => void;
  isOnline?: boolean;
  offlineAccount?: OfflineAccountSummary | null;
  rememberOffline?: boolean;
  onToggleRememberOffline?: (next: boolean) => void;
  onOfflinePinSignIn?: (email: string, pin: string) => Promise<void>;
  onUsernamePinSignIn?: (username: string, pin: string) => Promise<void>;
  terminalRoster?: TerminalRoster | null;
}

export const SignInModal: React.FC<SignInModalProps> = ({
  open,
  onClose,
  branding,
  onEmailSignIn,
  onEmailSignUp,
  onPasswordReset,
  onGoogleSignIn,
  onOpenChangePassword,
  loading,
  error,
  notice,
  onClearFeedback,
  isOnline = true,
  offlineAccount = null,
  rememberOffline = true,
  onToggleRememberOffline,
  onOfflinePinSignIn,
  onUsernamePinSignIn,
  terminalRoster = null,
}) => {
  const [mode, setMode] = useState<AuthMode | 'offlinePin'>('signin');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [staffUsername, setStaffUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [greeting, setGreeting] = useState(() => getTimeGreeting());

  const activeRosterCount =
    terminalRoster?.operators.filter((o) => o.status === 'Active').length || 0;

  useEffect(() => {
    if (!open) return;
    setGreeting(getTimeGreeting());
    const usePinDefault =
      !isOnline &&
      Boolean(offlineAccount?.hasPinVerifier) &&
      !offlineAccount?.hasPasswordVerifier;
    setMode(usePinDefault ? 'offlinePin' : 'signin');
    if (!isOnline && offlineAccount?.email) {
      setUsername((prev) => prev || offlineAccount.email);
    }
    setPassword('');
    setShowPassword(false);
  }, [open, isOnline, offlineAccount?.email, offlineAccount?.hasPinVerifier, offlineAccount?.hasPasswordVerifier]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const displayName = branding.businessName.trim() || DEFAULT_BUSINESS_NAME;
  const displayLocation = branding.location.trim() || DEFAULT_LOCATION;
  const welcomeMessage = branding.welcomeMessage.trim() || DEFAULT_WELCOME_MESSAGE;

  const switchMode = (next: AuthMode | 'offlinePin') => {
    setMode(next);
    setPassword('');
    onClearFeedback();
  };

  const handleCancel = () => {
    if (mode !== 'signin' && mode !== 'usernamePin') {
      switchMode('signin');
      return;
    }
    setPassword('');
    setShowPassword(false);
    onClearFeedback();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'usernamePin') {
      if (!staffUsername.trim()) return;
      await onUsernamePinSignIn?.(staffUsername.trim(), password);
      return;
    }
    if (!username.trim()) return;
    if (mode === 'offlinePin') {
      await onOfflinePinSignIn?.(username.trim(), password);
    } else if (mode === 'signin') {
      await onEmailSignIn(username.trim(), password);
    } else if (mode === 'signup') {
      await onEmailSignUp(fullName.trim(), username.trim(), password);
    } else {
      await onPasswordReset(username.trim());
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="signin-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCancel();
      }}
    >
      <div className="w-full max-w-[440px] bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden">
        {/* Branded Dark Green Header */}
        <header className="relative bg-[#184C35] px-7 py-6 text-white">
          <button
            type="button"
            onClick={handleCancel}
            aria-label="Close sign-in window"
            className="absolute right-4 top-4 p-1.5 rounded-md text-emerald-100/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="pr-8 flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#184C35] ring-1 ring-[#D49B1A]/70 shrink-0">
              <img
                src={BRAND_LOGO_SRC}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <h2
                id="signin-modal-title"
                className="font-display text-xl font-bold text-white leading-tight tracking-tight truncate"
              >
                {displayName}
              </h2>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-emerald-100/90">
                <MapPin className="w-3.5 h-3.5 shrink-0 text-[#F3D266]" />
                <span className="truncate">{displayLocation}</span>
              </p>
            </div>
          </div>
        </header>
        {/* Gold Stripe */}
        <div className="h-1.5 w-full bg-[#D49B1A]" />

        {/* Body */}
        <div className="px-7 py-6">
          <div className="mb-4">
            <h3 className="font-display text-lg font-bold text-[#184C35]">
              {greeting}
            </h3>
            <p className="mt-1 text-sm text-[#3E200F] leading-relaxed">
              {mode === 'usernamePin'
                ? 'Sign in with a staff username and 4–6 digit PIN created in User Management.'
                : mode === 'offlinePin'
                  ? 'Enter your saved Offline Unlock PIN to open your cached workbook.'
                  : mode === 'signin'
                    ? welcomeMessage
                    : mode === 'signup'
                      ? 'Create an authorized account to access the shop workbook.'
                      : 'Enter your registered email to receive a password reset link.'}
            </p>
          </div>

          {/* Primary Sign-In Method Switcher */}
          {(mode === 'signin' || mode === 'usernamePin') && onUsernamePinSignIn && (
            <div className="mb-4 grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200">
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className={`h-9 rounded-md text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  mode === 'signin'
                    ? 'bg-white text-[#184C35] shadow-sm border border-slate-200'
                    : 'text-[#4E2B16] hover:text-[#1C0E05]'
                }`}
              >
                <Mail className="w-3.5 h-3.5" />
                Email &amp; Password
              </button>
              <button
                type="button"
                onClick={() => switchMode('usernamePin')}
                className={`h-9 rounded-md text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  mode === 'usernamePin'
                    ? 'bg-white text-[#184C35] shadow-sm border border-slate-200'
                    : 'text-[#4E2B16] hover:text-[#1C0E05]'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                Username &amp; PIN
              </button>
            </div>
          )}

          {!isOnline && (
            <div className="mb-4 p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2 leading-relaxed">
              <WifiOff className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                {offlineAccount
                  ? `You are offline. Sign in with the saved ${offlineAccount.hasPasswordVerifier && offlineAccount.hasPinVerifier ? 'password or Offline PIN' : offlineAccount.hasPinVerifier ? 'Offline PIN' : 'password'} for ${offlineAccount.email}.`
                  : 'You are offline. Connect to the internet once to sign in and enable offline access on this device.'}
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-xs font-medium text-red-700 leading-relaxed"
            >
              {error}
            </div>
          )}

          {notice && (
            <div className="mb-4 p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 leading-relaxed">
              {notice}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div className="space-y-1">
                <label
                  htmlFor="modal-fullname"
                  className="block text-xs font-semibold text-[#2E170A] tracking-wide"
                >
                  Full Name
                </label>
                <input
                  id="modal-fullname"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Samuel Mukasa"
                  className="w-full h-10 px-3 rounded-md bg-white border border-slate-300 text-sm text-[#1C0E05] placeholder:text-[#633A1E] focus:outline-none focus:ring-2 focus:ring-[#184C35]/20 focus:border-[#184C35]"
                />
              </div>
            )}

            {mode === 'usernamePin' ? (
              <>
                {activeRosterCount === 0 ? (
                  <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-950 leading-relaxed">
                    No staff usernames are synced to this device yet. Have an Owner sign in with <strong>Email &amp; Password</strong> or <strong>Google</strong> once on this device to sync User Management accounts.
                  </div>
                ) : (
                  <div className="px-3 py-2 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-2">
                    <span>
                      <strong>{activeRosterCount}</strong> active staff operator{activeRosterCount === 1 ? '' : 's'} synced on this device
                    </span>
                  </div>
                )}
                <div className="space-y-1">
                  <label
                    htmlFor="modal-staff-username"
                    className="block text-xs font-semibold text-[#2E170A] tracking-wide"
                  >
                    Staff Username
                  </label>
                  <input
                    id="modal-staff-username"
                    type="text"
                    required
                    autoFocus
                    autoComplete="off"
                    value={staffUsername}
                    onChange={(e) => setStaffUsername(e.target.value)}
                    placeholder="e.g. esther"
                    className="w-full h-10 px-3 rounded-md bg-white border border-slate-300 text-sm font-mono text-[#1C0E05] placeholder:text-[#633A1E] focus:outline-none focus:ring-2 focus:ring-[#184C35]/20 focus:border-[#184C35]"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="modal-staff-pin"
                    className="block text-xs font-semibold text-[#2E170A] tracking-wide"
                  >
                    Terminal PIN (4–6 digits)
                  </label>
                  <input
                    id="modal-staff-pin"
                    type={showPassword ? 'text' : 'password'}
                    inputMode="numeric"
                    required
                    minLength={4}
                    maxLength={6}
                    autoComplete="off"
                    value={password}
                    onChange={(e) => setPassword(e.target.value.replace(/\D/g, ''))}
                    placeholder="Enter 4–6 digit PIN"
                    className="w-full h-10 px-3 rounded-md bg-white border border-slate-300 text-sm font-mono tracking-widest text-[#1C0E05] placeholder:text-[#633A1E] focus:outline-none focus:ring-2 focus:ring-[#184C35]/20 focus:border-[#184C35]"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[#2E170A] select-none cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showPassword}
                      onChange={(e) => setShowPassword(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 accent-[#184C35] cursor-pointer"
                    />
                    Show PIN
                  </label>
                  <span className="text-[11px] text-[#4E2B16]">Cached device session</span>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1">
                  <label
                    htmlFor="modal-username"
                    className="block text-xs font-semibold text-[#2E170A] tracking-wide"
                  >
                    Email Address
                  </label>
                  <input
                    id="modal-username"
                    type="email"
                    required
                    autoFocus
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="owner@ethangrainstore.ug"
                    className="w-full h-10 px-3 rounded-md bg-white border border-slate-300 text-sm text-[#1C0E05] placeholder:text-[#633A1E] focus:outline-none focus:ring-2 focus:ring-[#184C35]/20 focus:border-[#184C35]"
                  />
                </div>

                {mode !== 'reset' && (
                  <div className="space-y-1">
                    <label
                      htmlFor="modal-password"
                      className="block text-xs font-semibold text-[#2E170A] tracking-wide"
                    >
                      {mode === 'offlinePin' ? 'Offline Unlock PIN' : 'Password'}
                    </label>
                    <input
                      id="modal-password"
                      type={showPassword ? 'text' : 'password'}
                      inputMode={mode === 'offlinePin' ? 'numeric' : undefined}
                      required
                      minLength={mode === 'offlinePin' ? 4 : 6}
                      maxLength={mode === 'offlinePin' ? 12 : undefined}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        mode === 'offlinePin'
                          ? 'Enter your 4–12 character PIN'
                          : mode === 'signup'
                            ? 'At least 6 characters'
                            : 'Enter password'
                      }
                      className="w-full h-10 px-3 rounded-md bg-white border border-slate-300 text-sm text-[#1C0E05] placeholder:text-[#633A1E] focus:outline-none focus:ring-2 focus:ring-[#184C35]/20 focus:border-[#184C35]"
                    />
                  </div>
                )}

                {mode !== 'reset' && (
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#2E170A] select-none cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showPassword}
                        onChange={(e) => setShowPassword(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 accent-[#184C35] cursor-pointer"
                      />
                      {mode === 'offlinePin' ? 'Show PIN' : 'Show password'}
                    </label>
                {mode === 'signin' && isOnline && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenChangePassword(username.trim());
                    }}
                    className="text-xs font-medium text-[#184C35] hover:underline cursor-pointer"
                  >
                    Change password
                  </button>
                )}
                  </div>
                )}
              </>
            )}

            {mode === 'signin' && isOnline && onToggleRememberOffline && (
              <label className="flex items-center gap-2 text-xs text-[#3E200F] select-none cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberOffline}
                  onChange={(e) => onToggleRememberOffline(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 accent-[#184C35] cursor-pointer"
                />
                <span>Enable offline sign-in on this device</span>
              </label>
            )}

            <div className="flex items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={loading || (mode === 'usernamePin' && activeRosterCount === 0)}
                className="flex-1 h-11 rounded-md bg-[#166534] hover:bg-[#14532D] disabled:opacity-60 text-white text-sm font-bold tracking-wide uppercase transition-colors cursor-pointer"
              >
                {loading
                  ? 'Please wait...'
                  : mode === 'usernamePin'
                    ? 'SIGN IN WITH PIN'
                    : mode === 'offlinePin'
                      ? 'UNLOCK OFFLINE'
                      : mode === 'signin'
                        ? isOnline
                          ? 'SIGN IN'
                          : 'SIGN IN OFFLINE'
                        : mode === 'signup'
                          ? 'CREATE ACCOUNT'
                          : 'SEND RESET LINK'}
              </button>
              <button
                type="button"
                onClick={handleCancel}
                disabled={loading}
                className="h-11 px-6 rounded-md bg-slate-200 hover:bg-slate-300 disabled:opacity-60 text-[#1C0E05] text-sm font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#3E200F]">
            {mode === 'signin' ? (
              <>
                {isOnline ? (
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className="font-medium text-[#184C35] hover:underline cursor-pointer"
                  >
                    Create account
                  </button>
                ) : offlineAccount?.hasPinVerifier && onOfflinePinSignIn ? (
                  <button
                    type="button"
                    onClick={() => switchMode('offlinePin')}
                    className="inline-flex items-center gap-1 font-medium text-[#184C35] hover:underline cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    Use Offline PIN
                  </button>
                ) : (
                  <span className="text-[#633A1E]">Offline mode</span>
                )}
                {isOnline && (
                  <button
                    type="button"
                    onClick={() => switchMode('reset')}
                    className="text-[#3E200F] hover:text-[#1C0E05] hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="font-medium text-[#184C35] hover:underline cursor-pointer"
              >
                Back to Sign In
              </button>
            )}
          </div>

          <div className="mt-4 pt-4 border-t border-slate-100 space-y-2">
            {offlineAccount?.hasPinVerifier && onOfflinePinSignIn && mode === 'signin' && isOnline && (
              <button
                type="button"
                onClick={() => switchMode('offlinePin')}
                disabled={loading}
                className="w-full h-9 flex items-center justify-center gap-2 rounded-md border border-[#184C35]/25 bg-[#EEF5F1] hover:bg-[#E1EEE7] disabled:opacity-60 text-[#184C35] text-xs font-semibold transition-colors cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Unlock with Offline PIN
              </button>
            )}
            <button
              type="button"
              onClick={() => void onGoogleSignIn()}
              disabled={loading || !isOnline}
              title={!isOnline ? 'Google sign-in requires an internet connection' : undefined}
              className="w-full h-10 flex items-center justify-center gap-2 rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed text-[#2E170A] text-xs font-semibold transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-[#184C35]" />
              {isOnline ? 'Continue with Google' : 'Google sign-in requires internet'}
            </button>
          </div>
        </div>

        <footer className="px-7 py-3 bg-slate-50 border-t border-slate-200 text-center text-[11px] font-medium text-[#4E2B16]">
          Secure access | All sign-in activity is recorded
        </footer>
      </div>
    </div>
  );
};
