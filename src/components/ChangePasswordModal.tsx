import React, { useEffect, useState } from 'react';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updatePassword,
  type User,
} from 'firebase/auth';
import { MapPin, X } from 'lucide-react';
import { auth } from '../firebase';
import {
  BRAND_LOGO_SRC,
  DEFAULT_BUSINESS_NAME,
  DEFAULT_LOCATION,
  getTimeGreeting,
  type LoginBusinessBranding,
} from '../lib/authBranding';
import { saveOfflinePasswordVerifier } from '../lib/offlineAuth';

interface ChangePasswordModalProps {
  open: boolean;
  onClose: () => void;
  branding: LoginBusinessBranding;
  user: User | null;
  initialEmail?: string;
}

function mapPasswordError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
    return 'Incorrect current password. Please check your password and try again.';
  }
  if (code === 'auth/weak-password') {
    return 'New password must be at least 6 characters long.';
  }
  if (code === 'auth/requires-recent-login') {
    return 'For your security, please sign out and sign in again before changing your password.';
  }
  if (code === 'auth/user-not-found') {
    return 'No account found with that username (email address).';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Email & Password sign-in is not enabled yet in Firebase Console (Authentication → Sign-in method → Email/Password).';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many failed attempts. Please wait a moment and try again.';
  }
  return err instanceof Error
    ? err.message.replace('Firebase: ', '')
    : 'Unable to update password. Please try again.';
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({
  open,
  onClose,
  branding,
  user,
  initialEmail = '',
}) => {
  const [username, setUsername] = useState(user?.email || initialEmail);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [greeting, setGreeting] = useState(() => getTimeGreeting());

  useEffect(() => {
    if (!open) return;
    setGreeting(getTimeGreeting());
    setUsername(user?.email || initialEmail);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setResetMode(false);
    setError(null);
    setNotice(null);
  }, [open, user?.email, initialEmail]);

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
  const hasPasswordProvider = user
    ? user.providerData.some((p) => p.providerId === 'password')
    : true;

  const handleCancel = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setError(null);
    setNotice(null);
    onClose();
  };

  const handleSendResetLink = async () => {
    const targetEmail = (user?.email || username).trim();
    if (!targetEmail) {
      setError('Please enter your username (email address) first.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await sendPasswordResetEmail(auth, targetEmail);
      setNotice(`A password reset link has been sent to ${targetEmail}. Check your inbox.`);
    } catch (err) {
      setError(mapPasswordError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (resetMode) {
      await handleSendResetLink();
      return;
    }

    if (!currentPassword) {
      setError('Please enter your current password.');
      return;
    }
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('Please choose a new password that is different from your current password.');
      return;
    }

    setSubmitting(true);
    try {
      if (user && user.email) {
        const credential = EmailAuthProvider.credential(user.email, currentPassword);
        await reauthenticateWithCredential(user, credential);
        await updatePassword(user, newPassword);
        await saveOfflinePasswordVerifier(user, newPassword).catch(() => {});
      } else {
        const targetEmail = username.trim();
        if (!targetEmail) {
          setError('Please enter your username (email address).');
          setSubmitting(false);
          return;
        }
        const cred = await signInWithEmailAndPassword(auth, targetEmail, currentPassword);
        await updatePassword(cred.user, newPassword);
        await saveOfflinePasswordVerifier(cred.user, newPassword).catch(() => {});
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice('Your password has been changed successfully.');
    } catch (err) {
      setError(mapPasswordError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-password-heading"
    >
      <div className="w-full max-w-[440px] bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden">
        {/* Dark Green Branded Header */}
        <div className="relative bg-[#14532D] px-7 py-6 text-white">
          <button
            type="button"
            onClick={handleCancel}
            aria-label="Close change password window"
            className="absolute right-4 top-4 p-1.5 rounded-md text-emerald-100/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="pr-8 flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl overflow-hidden bg-[#184C35] ring-1 ring-[#D49B1A]/70 shrink-0">
              <img
                src={BRAND_LOGO_SRC}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <h2
                id="change-password-heading"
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
        </div>
        {/* Gold Stripe */}
        <div className="h-1.5 w-full bg-[#D4A017]" />

        {/* Body */}
        <div className="px-7 py-6">
          <div className="mb-5">
            <h3 className="font-display text-lg font-bold text-[#1C0E05]">
              {greeting}
            </h3>
            <p className="mt-1 text-sm text-[#3E200F] leading-relaxed">
              {resetMode
                ? 'Enter your username (email) to receive a password reset link.'
                : 'Change your account password below to keep your workbook secure.'}
            </p>
          </div>

          {!hasPasswordProvider && user ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-sm text-[#2E170A] leading-relaxed">
                This account signs in with Google (<span className="font-medium text-[#1C0E05]">{user.email}</span>). You can send a password setup link to your email if you would also like to sign in with a password.
              </div>
              {error && (
                <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700 leading-relaxed">
                  {error}
                </div>
              )}
              {notice && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 leading-relaxed">
                  {notice}
                </div>
              )}
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSendResetLink()}
                  className="flex-1 h-11 rounded-md bg-[#166534] hover:bg-[#14532D] disabled:opacity-60 text-white text-sm font-bold tracking-wide uppercase transition-colors cursor-pointer"
                >
                  {submitting ? 'Sending...' : 'SEND RESET LINK'}
                </button>
                <button
                  type="button"
                  onClick={handleCancel}
                  className="h-11 px-6 rounded-md bg-slate-200 hover:bg-slate-300 text-[#1C0E05] text-sm font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {(!user || resetMode) && (
                <div className="space-y-1">
                  <label htmlFor="cp-username" className="block text-xs font-semibold text-[#2E170A] tracking-wide">
                    Username (Email)
                  </label>
                  <input
                    id="cp-username"
                    type="email"
                    required
                    autoComplete="username"
                    readOnly={Boolean(user?.email)}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="owner@ethangrainstore.ug"
                    className="w-full h-10 px-3 rounded-md bg-white border border-slate-300 text-sm text-[#1C0E05] placeholder:text-[#633A1E] focus:outline-none focus:ring-2 focus:ring-[#166534]/20 focus:border-[#166534] read-only:bg-slate-50"
                  />
                </div>
              )}

              {!resetMode && (
                <>
                  <div className="space-y-1">
                    <label htmlFor="cp-current" className="block text-xs font-semibold text-[#2E170A] tracking-wide">
                      Current Password
                    </label>
                    <input
                      id="cp-current"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter current password"
                      className="w-full h-10 px-3 rounded-md bg-white border border-slate-300 text-sm text-[#1C0E05] placeholder:text-[#633A1E] focus:outline-none focus:ring-2 focus:ring-[#166534]/20 focus:border-[#166534]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="cp-new" className="block text-xs font-semibold text-[#2E170A] tracking-wide">
                      New Password
                    </label>
                    <input
                      id="cp-new"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className="w-full h-10 px-3 rounded-md bg-white border border-slate-300 text-sm text-[#1C0E05] placeholder:text-[#633A1E] focus:outline-none focus:ring-2 focus:ring-[#166534]/20 focus:border-[#166534]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="cp-confirm" className="block text-xs font-semibold text-[#2E170A] tracking-wide">
                      Confirm New Password
                    </label>
                    <input
                      id="cp-confirm"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="w-full h-10 px-3 rounded-md bg-white border border-slate-300 text-sm text-[#1C0E05] placeholder:text-[#633A1E] focus:outline-none focus:ring-2 focus:ring-[#166534]/20 focus:border-[#166534]"
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#2E170A] select-none cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showPassword}
                        onChange={(e) => setShowPassword(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 accent-[#166534] cursor-pointer"
                      />
                      Show password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setResetMode(true);
                        setError(null);
                        setNotice(null);
                      }}
                      className="text-xs font-medium text-[#166534] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                </>
              )}

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-md bg-red-50 border border-red-200 text-xs font-medium text-red-700 leading-relaxed"
                >
                  {error}
                </div>
              )}

              {notice && (
                <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 leading-relaxed">
                  {notice}
                </div>
              )}

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 h-11 rounded-md bg-[#166534] hover:bg-[#14532D] disabled:opacity-60 text-white text-sm font-bold tracking-wide uppercase transition-colors cursor-pointer"
                >
                  {submitting
                    ? 'Please wait...'
                    : resetMode
                      ? 'SEND RESET LINK'
                      : 'UPDATE PASSWORD'}
                </button>
                <button
                  type="button"
                  onClick={handleCancel}
                  className="h-11 px-6 rounded-md bg-slate-200 hover:bg-slate-300 text-[#1C0E05] text-sm font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              {resetMode && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setResetMode(false);
                      setError(null);
                      setNotice(null);
                    }}
                    className="text-xs font-medium text-[#3E200F] hover:text-[#1C0E05] cursor-pointer"
                  >
                    Back to Change Password
                  </button>
                </div>
              )}
            </form>
          )}
        </div>

        {/* Matching Footer Line */}
        <div className="px-7 py-3 bg-slate-50 border-t border-slate-200 text-center text-[11px] font-medium text-[#4E2B16]">
          Secure access | All sign-in activity is recorded
        </div>
      </div>
    </div>
  );
};
