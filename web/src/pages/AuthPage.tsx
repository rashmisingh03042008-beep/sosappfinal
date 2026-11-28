import React, { useState } from 'react';
import { Shield } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useKavach } from '../context/KavachContext';
import { confirmCognitoSignUp, IS_MOCK_MODE, signInUser, signUpUser } from '../lib/auth';

export function AuthPage() {
  const { setAuth } = useKavach();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'signin' | 'signup' | 'confirm'>('signin');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'signin') {
        const session = await signInUser(identifier.trim(), password);
        setAuth(session);
        navigate('/');
      } else if (mode === 'signup') {
        const res = await signUpUser({
          identifier: identifier.trim(),
          password,
          name: name.trim() || 'Kavach User',
        });
        if (res.needsConfirmation) {
          setMode('confirm');
        } else if (res.session) {
          setAuth(res.session);
          navigate('/onboarding');
        }
      } else {
        await confirmCognitoSignUp(identifier.trim(), code.trim());
        const session = await signInUser(identifier.trim(), password);
        setAuth(session);
        navigate('/onboarding');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDemoSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      const session = await signInUser('ananya@kavach.local', 'DemoPass123', 'Ananya Sharma');
      setAuth(session);
      navigate('/');
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message}. Ensure local API server is running on port 4000.`
          : 'Demo sign-in failed',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-between bg-paper px-5 py-8 text-ink dark:bg-night dark:text-[#F4F1EC]">
      <div>
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-ink text-paper dark:bg-[#F4F1EC] dark:text-ink">
            <Shield className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold">Kavach</h1>
            <p className="text-xs text-ink-muted dark:text-[#9AA1AE]">
              Personal safety and emergency dispatch
            </p>
          </div>
        </div>

        <div className="mt-8 rounded-2xl border border-paper-border bg-white p-5 dark:border-night-border dark:bg-night-surface">
          <div className="mb-5 flex gap-2 border-b border-paper-border pb-3 dark:border-night-border">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
              }}
              className={`min-h-[40px] flex-1 rounded-lg text-sm font-semibold ${
                mode === 'signin'
                  ? 'bg-ink text-paper dark:bg-[#F4F1EC] dark:text-ink'
                  : 'text-ink-muted dark:text-[#9AA1AE]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`min-h-[40px] flex-1 rounded-lg text-sm font-semibold ${
                mode === 'signup'
                  ? 'bg-ink text-paper dark:bg-[#F4F1EC] dark:text-ink'
                  : 'text-ink-muted dark:text-[#9AA1AE]'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-[#9AA1AE]">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ananya Sharma"
                  className="min-h-[48px] w-full rounded-xl border border-paper-border bg-paper px-3.5 text-sm focus:border-ink focus:outline-none dark:border-night-border dark:bg-night"
                />
              </div>
            )}

            {mode !== 'confirm' ? (
              <>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-[#9AA1AE]">
                    Phone (+91...) or Email
                  </label>
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="+919876543210 or name@example.com"
                    className="min-h-[48px] w-full rounded-xl border border-paper-border bg-paper px-3.5 text-sm focus:border-ink focus:outline-none dark:border-night-border dark:bg-night"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-[#9AA1AE]">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="min-h-[48px] w-full rounded-xl border border-paper-border bg-paper px-3.5 text-sm focus:border-ink focus:outline-none dark:border-night-border dark:bg-night"
                  />
                </div>
              </>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-[#9AA1AE]">
                  Verification Code
                </label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="6-digit code sent to your email/phone"
                  className="min-h-[48px] w-full rounded-xl border border-paper-border bg-paper px-3.5 text-sm tabular-nums focus:border-ink focus:outline-none dark:border-night-border dark:bg-night"
                />
              </div>
            )}

            {error && (
              <p role="alert" className="rounded-xl bg-signal-soft p-3 text-xs text-signal">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="min-h-[56px] w-full rounded-xl bg-ink text-base font-semibold text-paper transition-colors hover:opacity-90 disabled:opacity-60 dark:bg-[#F4F1EC] dark:text-ink"
            >
              {busy
                ? 'Please wait...'
                : mode === 'signin'
                  ? 'Sign In'
                  : mode === 'signup'
                    ? 'Create Account'
                    : 'Verify & Continue'}
            </button>
          </form>

          {IS_MOCK_MODE && (
            <div className="mt-5 border-t border-paper-border pt-4 dark:border-night-border">
              <p className="mb-2 text-xs text-ink-muted dark:text-[#9AA1AE]">
                Local demo mode is active. Use the seeded account with 3 trusted contacts:
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={handleDemoSignIn}
                className="min-h-[56px] w-full rounded-xl border border-ink bg-paper-subtle text-sm font-semibold text-ink transition-colors hover:bg-paper-border/50 dark:border-[#F4F1EC] dark:bg-night-elevated dark:text-[#F4F1EC]"
              >
                Continue as Demo User (Ananya Sharma)
              </button>
            </div>
          )}
        </div>
      </div>

      <p className="mt-6 text-center text-xs leading-relaxed text-ink-muted dark:text-[#9AA1AE]">
        Trusted contacts receive a browser link — they never need an account or app install.
      </p>
    </div>
  );
}
