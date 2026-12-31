import React, { useEffect, useState } from 'react';
import { KeyRound, Lock, Users, WifiOff } from 'lucide-react';
import {
  BRAND_LOGO_SRC,
  DEFAULT_BUSINESS_NAME,
  DEFAULT_LOCATION,
  DEFAULT_PHONE,
  DEFAULT_TAGLINE,
  formatFullDate,
  getTimeGreeting,
  type LoginBusinessBranding,
} from '../lib/authBranding';
import type { OfflineAccountSummary } from '../lib/offlineAuth';
import type { TerminalRoster } from '../lib/operatorAuth';
import { PWAInstallButton } from './PWAInstallButton';
import { SignInModal } from './SignInModal';

export type { LoginBusinessBranding };

interface SignInViewProps {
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

const FEATURES = [
  'Sales, purchases & stock control',
  'Credit, debtors & supplier tracking',
  'Live dashboards & smart insights',
  'Role-based, fully audited access',
];

const SIGN_IN_STEPS = [
  'Click SIGN IN to open the access window',
  'Choose Email & Password (cloud sync) or Username & PIN (staff terminal)',
  'Use your account credentials created in User Management',
];

export const SignInView: React.FC<SignInViewProps> = ({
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
  const [modalOpen, setModalOpen] = useState(false);
  const [exitNotice, setExitNotice] = useState(false);
  const [greeting, setGreeting] = useState(() => getTimeGreeting());
  const [todayLabel, setTodayLabel] = useState(() => formatFullDate());

  useEffect(() => {
    const id = window.setInterval(() => {
      setGreeting(getTimeGreeting());
      setTodayLabel(formatFullDate());
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const displayName = branding.businessName.trim() || DEFAULT_BUSINESS_NAME;
  const displayLocation = branding.location.trim() || DEFAULT_LOCATION;
  const displayPhone = branding.phone.trim() || DEFAULT_PHONE;
  const systemTitle = branding.tagline.trim() || DEFAULT_TAGLINE;
  const year = new Date().getFullYear();

  const handleOpenSignIn = () => {
    setExitNotice(false);
    onClearFeedback();
    setModalOpen(true);
  };

  const handleNeedHelp = () => {
    setExitNotice(false);
    const el = document.getElementById('help-faq');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleExit = () => {
    setModalOpen(false);
    onClearFeedback();
    setExitNotice(true);
  };

  const handleBackToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div id="top" className="min-h-screen bg-[#FAFBF9] text-[#1C0E05]">
      <div className="max-w-[960px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
        {/* Top Gold Accent Bar */}
        <div className="h-1.5 w-full bg-[#D49B1A]" />

        {/* Main 50/50 Split Login Portal Card */}
        <section className="grid grid-cols-1 md:grid-cols-2 bg-white shadow-sm overflow-hidden">
          {/* Left Dark Forest Green Brand Panel */}
          <div className="bg-[#184C35] text-white px-7 sm:px-9 py-9 sm:py-11 flex flex-col justify-between gap-7">
            <div className="space-y-6">
              <div>
                <div className="mb-5 w-20 h-20 rounded-2xl overflow-hidden bg-[#184C35] ring-2 ring-[#D49B1A]/75 shadow-lg">
                  <img
                    src={BRAND_LOGO_SRC}
                    alt={displayName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <p className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#D4A92A]">
                  WELCOME TO
                </p>
                <h1 className="mt-3 font-display text-3xl sm:text-[38px] font-bold leading-[1.12] tracking-tight text-white">
                  {displayName}
                </h1>
              </div>

              <div>
                <p className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#D4A92A]">
                  LOCATION
                </p>
                <p className="mt-1.5 text-[15px] font-bold text-white leading-snug">
                  {displayLocation}
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <p className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#D4A92A]">
                    CONTACT
                  </p>
                  <p className="mt-1 font-mono tabular-nums text-[15px] font-bold text-white">
                    {displayPhone}
                  </p>
                </div>

                <div>
                  <p className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#D4A92A]">
                    SYSTEM
                  </p>
                  <p className="mt-1 text-sm font-medium text-emerald-50">
                    {systemTitle}
                  </p>
                </div>
              </div>

              <ul className="space-y-2.5 pt-1">
                {FEATURES.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm text-emerald-50/95">
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-white shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <p className="text-xs italic text-emerald-50 pt-2">
              {todayLabel}
            </p>
          </div>

          {/* Right White Action Panel */}
          <div className="bg-white px-7 sm:px-10 py-9 sm:py-11 flex flex-col justify-center">
            <p className="text-xs font-bold tracking-[0.12em] uppercase text-[#1D6B48]">
              {greeting}
            </p>
            <h2 className="mt-1.5 font-display text-3xl sm:text-[34px] font-bold text-[#184C35] tracking-tight leading-tight">
              Welcome back
            </h2>
            <p className="mt-2.5 text-sm text-[#3E200F] leading-relaxed max-w-md">
              Sign in to manage sales, stock, customers and finances for {displayName}. Your dashboards are one click away.
            </p>

            {/* How to Sign In Steps */}
            <div className="mt-6">
              <p className="text-[11px] font-bold tracking-[0.12em] uppercase text-[#9A6700]">
                HOW TO SIGN IN
              </p>
              <ol className="mt-3 space-y-2.5">
                {SIGN_IN_STEPS.map((step, i) => (
                  <li key={step} className="flex items-start gap-2.5 text-sm text-[#1C0E05]">
                    <span className="mt-0.5 w-5 h-5 rounded-full border border-slate-400 text-[11px] font-semibold text-[#2E170A] flex items-center justify-center shrink-0">
                      {i + 1}
                    </span>
                    <span className="leading-snug">{step}</span>
                  </li>
                ))}
              </ol>
            </div>

            {/* Big Rounded Green Gradient SIGN IN Button with Gold Border */}
            <div className="mt-7 space-y-3">
              <button
                type="button"
                onClick={handleOpenSignIn}
                className="w-full h-14 rounded-xl bg-gradient-to-b from-[#1F6E48] to-[#144630] hover:from-[#1B603F] hover:to-[#0F3926] border-2 border-[#C89B2E] shadow-md text-white font-display text-lg font-bold tracking-[0.06em] uppercase transition-all active:scale-[0.99] cursor-pointer"
              >
                {isOnline ? 'SIGN IN' : 'SIGN IN OFFLINE'}
              </button>

              {/* Secondary Access-Control Buttons */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setExitNotice(false);
                    onClearFeedback();
                    onOpenChangePassword('');
                  }}
                  className="h-11 px-3 rounded-md bg-[#EEF5F1] hover:bg-[#E1EEE7] border border-[#184C35] text-[#184C35] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Change Password</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenSignIn}
                  className="h-11 px-3 rounded-md bg-amber-50 hover:bg-amber-100 border border-[#D49B1A] text-amber-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Manage Users (Admin)</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleNeedHelp}
                  className="h-11 rounded-md bg-[#EEF5F1] hover:bg-[#E1EEE7] border-2 border-[#184C35] text-[#184C35] text-sm font-bold underline underline-offset-2 transition-colors cursor-pointer"
                >
                  Need help?
                </button>
                <button
                  type="button"
                  onClick={handleExit}
                  className="h-11 rounded-md bg-white hover:bg-rose-50 border-2 border-rose-800 text-rose-800 text-sm font-bold tracking-wide uppercase transition-colors cursor-pointer"
                >
                  EXIT
                </button>
              </div>

              <PWAInstallButton variant="portal" />
            </div>

            {exitNotice && (
              <div className="mt-4 p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                Workbook locked. Close this browser tab to exit safely, or click <strong>SIGN IN</strong> to continue.
              </div>
            )}

            <p className="mt-4 flex items-start gap-2 text-[11px] italic text-[#4E2B16] leading-relaxed">
              <Lock className="w-3.5 h-3.5 text-[#4E2B16] shrink-0 mt-0.5 not-italic" />
              <span>
                All sign-in attempts are recorded. Unauthorised access is prohibited. Three failed attempts close the workbook.
              </span>
            </p>
          </div>
        </section>

        {/* Bottom Gold Accent Bar under Split Card */}
        <div className="h-1.5 w-full bg-[#D49B1A]" />

        {/* Session Status Banner */}
        <div className="mt-6">
          <p className="text-center text-[11px] font-bold tracking-[0.12em] uppercase text-[#3E200F] mb-1.5">
            SESSION STATUS
          </p>
          <div className="border-[3px] border-[#184C35] bg-white p-1">
            <div className="bg-[#B5780C] text-white text-center font-display text-sm sm:text-base font-bold py-2.5 tracking-wide flex items-center justify-center gap-2">
              {!isOnline && <WifiOff className="w-4 h-4 shrink-0" />}
              <span>
                {!isOnline
                  ? offlineAccount
                    ? `Offline — ready for ${offlineAccount.email}`
                    : 'Offline — connect once to enable offline sign-in'
                  : terminalRoster && terminalRoster.operators.some((o) => o.status === 'Active')
                    ? `Not signed in · ${terminalRoster.operators.filter((o) => o.status === 'Active').length} staff operator(s) ready for Username & PIN`
                    : 'Not signed in'}
              </span>
            </div>
          </div>
        </div>

        {/* Access Profiles & Privileges Summary */}
        <section className="mt-7">
          <h3 className="font-display text-sm font-bold tracking-[0.06em] uppercase text-[#184C35] mb-2.5">
            USER PROFILES &amp; PRIVILEGES
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { role: 'Admin / Owner', desc: 'Full workbook access, plus add users, reset passwords, deactivate & remove profiles.' },
              { role: 'Manager', desc: 'Sales, purchases, stock, payroll, POS, wallets & reports (no Admin user controls).' },
              { role: 'Cashier', desc: 'POS counter, sales, inventory lookup, customers & credit desk.' },
              { role: 'Accountant', desc: 'Expenses, wallets & till, credit ledger, payroll & audit review.' },
            ].map((item) => (
              <div key={item.role} className="bg-white border border-slate-200 px-3.5 py-3">
                <div className="h-1 bg-[#D49B1A] -mx-3.5 -mt-3 mb-2.5" />
                <div className="font-display text-xs font-bold text-[#184C35]">{item.role}</div>
                <p className="mt-1 text-[11px] text-[#3E200F] leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Help & FAQ Section */}
        <section id="help-faq" className="mt-8 scroll-mt-6">
          <h3 className="font-display text-base font-bold tracking-[0.06em] uppercase text-[#184C35] mb-3">
            HELP &amp; FAQ
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Card 1 */}
            <article className="bg-white border border-slate-200 overflow-hidden">
              <div className="h-1.5 bg-[#D49B1A]" />
              <div className="bg-[#EEF5F1] px-4 py-2.5 font-display text-sm font-bold text-[#184C35]">
                Email &amp; Password vs Username &amp; PIN?
              </div>
              <div className="px-4 py-3 text-xs text-[#3E200F] leading-relaxed">
                Add a staff member&apos;s Login Email in User Management to give them full cloud access from any device with Email &amp; Password. On the shop counter, any operator can also switch instantly with their username and 4–6 digit PIN.
              </div>
            </article>

            {/* Card 2 */}
            <article className="bg-white border border-slate-200 overflow-hidden">
              <div className="h-1.5 bg-[#D49B1A]" />
              <div className="bg-[#EEF5F1] px-4 py-2.5 font-display text-sm font-bold text-[#184C35]">
                Forgot your password or PIN?
              </div>
              <div className="px-4 py-3 text-xs text-[#3E200F] leading-relaxed">
                Use Forgot password for email accounts, or ask an Owner to reset your terminal PIN from User Management. PINs and passwords are never stored in readable form.
              </div>
            </article>

            {/* Card 3 */}
            <article className="bg-white border border-slate-200 overflow-hidden">
              <div className="h-1.5 bg-[#D49B1A]" />
              <div className="bg-[#EEF5F1] px-4 py-2.5 font-display text-sm font-bold text-[#184C35]">
                Locked out?
              </div>
              <div className="px-4 py-3 text-xs text-[#3E200F] leading-relaxed">
                After 5 failed PIN attempts, terminal sign-in pauses for 15 minutes to protect your data. Every sign-in attempt is recorded in the User Management audit log.
              </div>
            </article>

            {/* Card 4 */}
            <article className="bg-white border border-slate-200 overflow-hidden">
              <div className="h-1.5 bg-[#D49B1A]" />
              <div className="bg-[#EEF5F1] px-4 py-2.5 font-display text-sm font-bold text-[#184C35]">
                Contact support
              </div>
              <div className="px-4 py-3 text-xs text-[#3E200F] leading-relaxed">
                Call <span className="font-mono font-medium text-[#1C0E05]">{displayPhone}</span> or visit {displayLocation}.
              </div>
            </article>
          </div>
        </section>

        {/* Bottom Footer Row */}
        <footer className="mt-7 pt-4 border-t border-slate-200 flex items-center justify-between gap-4 text-xs text-[#4E2B16]">
          <span>
            © {year} {displayName} · Secure access
          </span>
          <button
            type="button"
            onClick={handleBackToTop}
            className="font-semibold text-[#184C35] hover:underline cursor-pointer whitespace-nowrap"
          >
            ▲ Back to top
          </button>
        </footer>
      </div>

      {/* Branded Login Form Window opened directly on clicking SIGN IN */}
      <SignInModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        branding={branding}
        onEmailSignIn={onEmailSignIn}
        onEmailSignUp={onEmailSignUp}
        onPasswordReset={onPasswordReset}
        onGoogleSignIn={onGoogleSignIn}
        onOpenChangePassword={onOpenChangePassword}
        loading={loading}
        error={error}
        notice={notice}
        onClearFeedback={onClearFeedback}
        isOnline={isOnline}
        offlineAccount={offlineAccount}
        rememberOffline={rememberOffline}
        onToggleRememberOffline={onToggleRememberOffline}
        onOfflinePinSignIn={onOfflinePinSignIn}
        onUsernamePinSignIn={onUsernamePinSignIn}
        terminalRoster={terminalRoster}
      />
    </div>
  );
};
