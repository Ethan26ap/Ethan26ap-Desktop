import React, { useState } from 'react';
import { KeyRound, LogOut, Mail, ShieldCheck, Users } from 'lucide-react';
import { BRAND_LOGO_SRC, DEFAULT_BUSINESS_NAME } from '../lib/authBranding';
import { roleEmoji } from '../lib/ugandaPos';
import type { PosUser } from '../types/workbook';

interface TerminalLockScreenProps {
  businessName: string;
  signedInEmail: string;
  operators: PosUser[];
  onUnlockWithPin: (username: string, pin: string) => Promise<string | null>;
  onSwitchWithEmailPassword: (email: string, password: string) => Promise<string | null>;
  onSignOut: () => Promise<void>;
}

export const TerminalLockScreen: React.FC<TerminalLockScreenProps> = ({
  businessName,
  signedInEmail,
  operators,
  onUnlockWithPin,
  onSwitchWithEmailPassword,
  onSignOut,
}) => {
  const [method, setMethod] = useState<'pin' | 'email'>('pin');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeOps = operators.filter((u) => u.status === 'Active');
  const displayName = businessName.trim() || DEFAULT_BUSINESS_NAME;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const err =
        method === 'pin'
          ? await onUnlockWithPin(username.trim(), pin)
          : await onSwitchWithEmailPassword(email.trim(), password);
      if (err) {
        setError(err);
      } else {
        setPin('');
        setPassword('');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0F2C1F]/95 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <header className="bg-[#184C35] text-white px-6 py-5 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl overflow-hidden bg-[#184C35] ring-1 ring-[#D49B1A]/70 shrink-0">
            <img
              src={BRAND_LOGO_SRC}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-lg font-bold leading-tight truncate">
              {displayName}
            </h1>
            <p className="text-xs text-emerald-100/90 mt-0.5 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#F3D266] shrink-0" />
              <span className="truncate">UG Online Produce Store · Terminal locked · Live cloud sync paused</span>
            </p>
          </div>
        </header>
        <div className="h-1.5 bg-[#D49B1A]" />

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setMethod('pin');
                setError(null);
              }}
              className={`h-9 rounded-md text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                method === 'pin'
                  ? 'bg-white text-[#184C35] shadow-sm border border-slate-200'
                  : 'text-[#4E2B16] hover:text-[#1C0E05]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Username &amp; PIN
            </button>
            <button
              type="button"
              onClick={() => {
                setMethod('email');
                setError(null);
              }}
              className={`h-9 rounded-md text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                method === 'email'
                  ? 'bg-white text-[#184C35] shadow-sm border border-slate-200'
                  : 'text-[#4E2B16] hover:text-[#1C0E05]'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              Email &amp; Password
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-md bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 leading-relaxed"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {method === 'pin' ? (
              <>
                {activeOps.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#4E2B16]">
                      Select operator
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeOps.map((op) => {
                        const selected = username.toLowerCase() === op.username.toLowerCase();
                        return (
                          <button
                            key={op.id}
                            type="button"
                            onClick={() => {
                              setUsername(op.username);
                              setError(null);
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#184C35] border-[#184C35] text-white'
                                : 'bg-slate-50 border-slate-200 text-[#2E170A] hover:bg-emerald-50 hover:border-emerald-200'
                            }`}
                          >
                            {roleEmoji(op.role)} {op.fullName.split(' ')[0]} (@{op.username})
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <label htmlFor="lock-username" className="block text-xs font-semibold text-[#2E170A]">
                    Staff Username
                  </label>
                  <input
                    id="lock-username"
                    type="text"
                    required
                    autoComplete="off"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. esther"
                    className="w-full h-10 px-3 rounded-md bg-white border border-slate-300 text-sm font-mono text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-[#184C35]/20 focus:border-[#184C35]"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="lock-pin" className="block text-xs font-semibold text-[#2E170A]">
                    Terminal PIN (4–6 digits)
                  </label>
                  <input
                    id="lock-pin"
                    type={showSecret ? 'text' : 'password'}
                    inputMode="numeric"
                    required
                    minLength={4}
                    maxLength={6}
                    autoComplete="off"
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="Enter PIN"
                    className="w-full h-10 px-3 rounded-md bg-white border border-slate-300 text-sm font-mono tracking-widest text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-[#184C35]/20 focus:border-[#184C35]"
                  />
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1">
                  <label htmlFor="lock-email" className="block text-xs font-semibold text-[#2E170A]">
                    Email Address
                  </label>
                  <input
                    id="lock-email"
                    type="email"
                    required
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="staff@yourshop.ug"
                    className="w-full h-10 px-3 rounded-md bg-white border border-slate-300 text-sm text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-[#184C35]/20 focus:border-[#184C35]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="lock-password" className="block text-xs font-semibold text-[#2E170A]">
                    Password
                  </label>
                  <input
                    id="lock-password"
                    type={showSecret ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full h-10 px-3 rounded-md bg-white border border-slate-300 text-sm text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-[#184C35]/20 focus:border-[#184C35]"
                  />
                </div>
              </>
            )}

            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#2E170A] select-none cursor-pointer">
              <input
                type="checkbox"
                checked={showSecret}
                onChange={(e) => setShowSecret(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 accent-[#184C35] cursor-pointer"
              />
              {method === 'pin' ? 'Show PIN' : 'Show password'}
            </label>

            <button
              type="submit"
              disabled={busy}
              className="w-full h-11 rounded-md bg-[#166534] hover:bg-[#14532D] disabled:opacity-60 text-white text-sm font-bold tracking-wide uppercase inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              {busy ? 'Verifying...' : method === 'pin' ? 'Unlock & Switch User' : 'Sign In Account'}
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-[#4E2B16]">
            <span className="truncate">Cloud session: {signedInEmail}</span>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1 font-semibold text-rose-700 hover:text-rose-800 shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
