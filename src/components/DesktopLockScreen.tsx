import { useState, type FormEvent } from 'react';
import { verifyOfflineSignIn, type OfflineAccountSummary } from '../lib/offlineAuth';

interface Props {
  account: OfflineAccountSummary;
  onUnlock: () => void;
  onSwitchAccount: () => void;
}

/** Desktop only: locks the screen while keeping the session, so offline edits still save and sync. */
export function DesktopLockScreen({ account, onUnlock, onSwitchAccount }: Props) {
  const [kind, setKind] = useState<'pin' | 'password'>(account.hasPinVerifier ? 'pin' : 'password');
  const [secret, setSecret] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const result = await verifyOfflineSignIn(account.email, secret, kind);
    setBusy(false);
    if (result.ok === false) {
      setError(result.message);
      return;
    }
    onUnlock();
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FAFBF9] p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold text-[#184C35]">UG Online Produce Store is locked</h1>
        <p className="text-sm text-slate-600">{account.email}</p>
        <label className="block text-sm font-medium">
          {kind === 'pin' ? 'Offline unlock PIN' : 'Password'}
          <input
            type="password"
            autoFocus
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button disabled={busy || !secret} className="w-full rounded-lg bg-[#184C35] py-2 font-semibold text-white disabled:opacity-50">
          Unlock
        </button>
        {account.hasPinVerifier && account.hasPasswordVerifier && (
          <button type="button" className="w-full text-sm text-[#184C35] underline" onClick={() => { setKind(kind === 'pin' ? 'password' : 'pin'); setSecret(''); setError(''); }}>
            Use {kind === 'pin' ? 'password' : 'PIN'} instead
          </button>
        )}
        <button type="button" className="w-full text-sm text-slate-500 underline" onClick={onSwitchAccount}>
          Sign out and use another account (needs internet)
        </button>
      </form>
    </div>
  );
}
