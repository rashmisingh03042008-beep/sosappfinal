import React, { useState } from 'react';
import { Clock, ShieldAlert } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useKavach } from '../context/KavachContext';

const PRESETS = [
  { label: '15 min', minutes: 15, note: 'Short walk' },
  { label: '25 min', minutes: 25, note: 'Standard commute' },
  { label: '45 min', minutes: 45, note: 'Longer cab/transit' },
  { label: '15 sec (Demo)', minutes: 0.25, note: 'Fast auto-trigger test' },
];

export function SafeWalkPage() {
  const { startSafeWalk, activeSession } = useKavach();
  const navigate = useNavigate();

  const [minutes, setMinutes] = useState<number>(25);
  const [destinationNote, setDestinationNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await startSafeWalk(minutes, destinationNote);
      navigate('/session');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start Safe Walk');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold">Safe Walk Timer</h1>
        <p className="mt-1 text-sm leading-relaxed text-ink-muted dark:text-[#9AA1AE]">
          Set when you expect to arrive safely. An AWS EventBridge schedule watches in the cloud —
          if you do not check in before the timer expires, your trusted contacts are alerted
          automatically even if your phone is turned off or lost.
        </p>
      </div>

      {activeSession && (
        <div className="rounded-2xl border border-signal bg-signal-soft p-4 text-sm text-signal dark:bg-[#2A1215]">
          <p className="font-semibold">
            You already have an active {activeSession.type === 'sos' ? 'SOS' : 'Safe Walk'} session.
          </p>
          <button
            type="button"
            onClick={() => navigate('/session')}
            className="mt-2 font-semibold underline"
          >
            Go to active session
          </button>
        </div>
      )}

      <form
        onSubmit={handleStart}
        className="space-y-5 rounded-2xl border border-paper-border bg-white p-5 dark:border-night-border dark:bg-night-surface"
      >
        <div>
          <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-[#9AA1AE]">
            Expected Arrival Time
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setMinutes(p.minutes)}
                className={`flex min-h-[58px] flex-col items-start justify-center rounded-xl border px-3.5 py-2 text-left transition-colors ${
                  minutes === p.minutes
                    ? 'border-ink bg-ink text-paper dark:border-[#F4F1EC] dark:bg-[#F4F1EC] dark:text-ink'
                    : 'border-paper-border bg-paper hover:bg-paper-subtle dark:border-night-border dark:bg-night'
                }`}
              >
                <span className="text-sm font-bold tabular-nums">{p.label}</span>
                <span
                  className={`text-[11px] ${
                    minutes === p.minutes
                      ? 'text-paper/80 dark:text-ink/80'
                      : 'text-ink-muted dark:text-[#9AA1AE]'
                  }`}
                >
                  {p.note}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <label
            htmlFor="custom-minutes"
            className="mb-1 block text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-[#9AA1AE]"
          >
            Custom Duration (Minutes)
          </label>
          <input
            id="custom-minutes"
            type="number"
            min={0.25}
            max={240}
            step={0.25}
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value) || 1)}
            className="min-h-[48px] w-full rounded-xl border border-paper-border bg-paper px-3.5 text-base font-semibold tabular-nums focus:border-ink focus:outline-none dark:border-night-border dark:bg-night"
          />
        </div>

        <div>
          <label
            htmlFor="destination-note"
            className="mb-1 block text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-[#9AA1AE]"
          >
            Route or Destination Note (Optional)
          </label>
          <input
            id="destination-note"
            type="text"
            maxLength={140}
            value={destinationNote}
            onChange={(e) => setDestinationNote(e.target.value)}
            placeholder="e.g., Indiranagar Metro to Apartment, Auto KA-01"
            className="min-h-[48px] w-full rounded-xl border border-paper-border bg-paper px-3.5 text-sm focus:border-ink focus:outline-none dark:border-night-border dark:bg-night"
          />
        </div>

        <div className="rounded-xl bg-paper-subtle p-3.5 text-xs leading-relaxed text-ink-muted dark:bg-night-elevated dark:text-[#9AA1AE]">
          <div className="flex items-center gap-2 font-semibold text-ink dark:text-[#F4F1EC]">
            <Clock className="h-4 w-4" aria-hidden="true" />
            60-second pre-expiry warning
          </div>
          <p className="mt-1">
            We alert you 60 seconds before the timer expires so you can tap &ldquo;I am safe&rdquo;
            or extend by 5–15 minutes before contacts receive an SMS.
          </p>
        </div>

        {error && (
          <p role="alert" className="rounded-xl bg-signal-soft p-3 text-xs text-signal">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl bg-ink text-base font-semibold text-paper transition-colors hover:opacity-90 disabled:opacity-60 dark:bg-[#F4F1EC] dark:text-ink"
        >
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          {busy ? 'Scheduling Safe Walk...' : 'Start Safe Walk'}
        </button>
      </form>
    </div>
  );
}
