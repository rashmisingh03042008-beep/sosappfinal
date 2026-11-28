import React, { useState } from 'react';
import { PhoneIncoming } from 'lucide-react';
import { useKavach } from '../context/KavachContext';

const DELAY_OPTIONS = [
  { label: 'Now', seconds: 0 },
  { label: '5 sec', seconds: 5 },
  { label: '15 sec', seconds: 15 },
  { label: '30 sec', seconds: 30 },
];

export function FakeCallPage() {
  const { scheduleFakeCall, pendingFakeCallSeconds, cancelFakeCall } = useKavach();

  const [callerName, setCallerName] = useState('Dad');
  const [delaySeconds, setDelaySeconds] = useState(5);
  const [ringtone, setRingtone] = useState<'classic' | 'gentle'>('classic');

  const handleSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    scheduleFakeCall({
      callerName: callerName.trim() || 'Dad',
      delaySeconds,
      ringtone,
    });
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold">Fake Incoming Call</h1>
        <p className="mt-1 text-sm text-ink-muted dark:text-[#9AA1AE]">
          Trigger a realistic incoming phone call screen with audio ringtone to step away from
          uncomfortable situations discreetly.
        </p>
      </div>

      <form
        onSubmit={handleSchedule}
        className="space-y-4 rounded-2xl border border-paper-border bg-white p-5 dark:border-night-border dark:bg-night-surface"
      >
        <div>
          <label
            htmlFor="caller-name"
            className="mb-1 block text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-[#9AA1AE]"
          >
            Caller Name
          </label>
          <input
            id="caller-name"
            type="text"
            maxLength={32}
            value={callerName}
            onChange={(e) => setCallerName(e.target.value)}
            placeholder="Dad, Office, Priya"
            className="min-h-[48px] w-full rounded-xl border border-paper-border bg-paper px-3.5 text-sm focus:border-ink focus:outline-none dark:border-night-border dark:bg-night"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {['Dad', 'Mom', 'Office Manager', 'Cab Driver'].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setCallerName(preset)}
                className="rounded-lg border border-paper-border px-2.5 py-1 text-xs font-medium dark:border-night-border"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-[#9AA1AE]">
            Delay Before Ringing
          </span>
          <div className="grid grid-cols-4 gap-2">
            {DELAY_OPTIONS.map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => setDelaySeconds(opt.seconds)}
                className={`min-h-[48px] rounded-xl border text-xs font-semibold ${
                  delaySeconds === opt.seconds
                    ? 'border-ink bg-ink text-paper dark:border-[#F4F1EC] dark:bg-[#F4F1EC] dark:text-ink'
                    : 'border-paper-border bg-paper dark:border-night-border dark:bg-night'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-[#9AA1AE]">
            Ringtone Style
          </span>
          <div className="grid grid-cols-2 gap-2">
            {(['classic', 'gentle'] as const).map((style) => (
              <button
                key={style}
                type="button"
                onClick={() => setRingtone(style)}
                className={`min-h-[48px] rounded-xl border text-sm font-semibold capitalize ${
                  ringtone === style
                    ? 'border-ink bg-ink text-paper dark:border-[#F4F1EC] dark:bg-[#F4F1EC] dark:text-ink'
                    : 'border-paper-border bg-paper dark:border-night-border dark:bg-night'
                }`}
              >
                {style}
              </button>
            ))}
          </div>
        </div>

        {pendingFakeCallSeconds !== null && pendingFakeCallSeconds > 0 ? (
          <button
            type="button"
            onClick={cancelFakeCall}
            className="min-h-[56px] w-full rounded-xl border border-signal bg-signal-soft text-sm font-semibold text-signal"
          >
            Cancel Pending Call ({pendingFakeCallSeconds}s)
          </button>
        ) : (
          <button
            type="submit"
            className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl bg-ink text-base font-semibold text-paper dark:bg-[#F4F1EC] dark:text-ink"
          >
            <PhoneIncoming className="h-5 w-5" aria-hidden="true" />
            {delaySeconds === 0 ? 'Ring Now' : `Schedule Call (${delaySeconds}s)`}
          </button>
        )}
      </form>
    </div>
  );
}
