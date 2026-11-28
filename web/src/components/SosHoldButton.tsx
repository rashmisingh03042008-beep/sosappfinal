import { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { triggerHaptic } from '../lib/device';

interface SosHoldButtonProps {
  onConfirmTrigger: () => Promise<void>;
  autoStartCancelWindow?: boolean;
  onCancelWindowDismissed?: () => void;
  disabled?: boolean;
}

const HOLD_DURATION_MS = 1500;
const CANCEL_WINDOW_SECONDS = 5;

export function SosHoldButton({
  onConfirmTrigger,
  autoStartCancelWindow = false,
  onCancelWindowDismissed,
  disabled = false,
}: SosHoldButtonProps) {
  const [holding, setHolding] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0); // 0..1
  const [cancelCountdown, setCancelCountdown] = useState<number | null>(
    autoStartCancelWindow ? CANCEL_WINDOW_SECONDS : null,
  );
  const [sending, setSending] = useState(false);

  const holdStartRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (autoStartCancelWindow && cancelCountdown === null && !sending) {
      triggerHaptic([140, 60, 140]);
      setCancelCountdown(CANCEL_WINDOW_SECONDS);
    }
  }, [autoStartCancelWindow, cancelCountdown, sending]);

  const stopHold = useCallback(() => {
    setHolding(false);
    setHoldProgress(0);
    holdStartRef.current = null;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const enterCancelWindow = useCallback(() => {
    stopHold();
    triggerHaptic([150, 60, 150]);
    setCancelCountdown(CANCEL_WINDOW_SECONDS);
  }, [stopHold]);

  const startHold = useCallback(() => {
    if (disabled || cancelCountdown !== null || sending) return;
    setHolding(true);
    holdStartRef.current = performance.now();
    triggerHaptic(35);

    const step = (now: number) => {
      if (holdStartRef.current === null) return;
      const elapsed = now - holdStartRef.current;
      const progress = Math.min(1, elapsed / HOLD_DURATION_MS);
      setHoldProgress(progress);
      if (progress >= 1) {
        enterCancelWindow();
        return;
      }
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  }, [cancelCountdown, disabled, enterCancelWindow, sending]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // 5-second cancel window countdown before firing SOS
  useEffect(() => {
    if (cancelCountdown === null) return;
    if (cancelCountdown <= 0) {
      setCancelCountdown(null);
      setSending(true);
      onConfirmTrigger().finally(() => {
        setSending(false);
        onCancelWindowDismissed?.();
      });
      return;
    }
    const t = window.setTimeout(() => {
      setCancelCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => window.clearTimeout(t);
  }, [cancelCountdown, onCancelWindowDismissed, onConfirmTrigger]);

  const handleCancel = () => {
    setCancelCountdown(null);
    triggerHaptic([40, 40]);
    onCancelWindowDismissed?.();
  };

  if (cancelCountdown !== null) {
    return (
      <div
        role="alertdialog"
        aria-live="assertive"
        aria-label="SOS Cancel Window"
        className="flex w-full flex-col items-center rounded-2xl border-2 border-signal bg-signal-soft p-5 text-center dark:bg-[#2A1215]"
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-signal">
          Sending Emergency Alert In
        </p>
        <div className="my-2 font-display text-5xl font-bold tabular-nums text-signal">
          {cancelCountdown}s
        </div>
        <p className="mb-4 text-sm text-ink-muted dark:text-[#D5CFC6]">
          Alerting trusted contacts with your location and live link.
        </p>
        <div className="flex w-full gap-3">
          <button
            type="button"
            onClick={handleCancel}
            className="flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-xl border border-ink bg-white px-4 text-base font-semibold text-ink transition-colors hover:bg-paper-subtle dark:border-[#F4F1EC] dark:bg-night-surface dark:text-[#F4F1EC]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
            Cancel SOS
          </button>
          <button
            type="button"
            onClick={() => setCancelCountdown(0)}
            className="flex min-h-[56px] flex-1 items-center justify-center rounded-xl bg-signal px-4 text-base font-semibold text-white transition-colors hover:bg-signal-hover"
          >
            Send Now
          </button>
        </div>
      </div>
    );
  }

  const size = 188;
  const strokeWidth = 8;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - holdProgress);

  return (
    <div className="flex flex-col items-center">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        {/* Progress ring SVG */}
        <svg
          width={size}
          height={size}
          className="pointer-events-none absolute inset-0 -rotate-90"
          aria-hidden="true"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-paper-border dark:text-night-border"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#C92A2A"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>

        <button
          type="button"
          disabled={disabled || sending}
          onPointerDown={startHold}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          onPointerCancel={stopHold}
          onKeyDown={(e) => {
            if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
              e.preventDefault();
              startHold();
            }
          }}
          onKeyUp={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              stopHold();
            }
          }}
          aria-label="Hold for 1.5 seconds to trigger SOS emergency alert"
          className={`relative flex h-[160px] w-[160px] select-none flex-col items-center justify-center rounded-full bg-signal text-white shadow-sm transition-transform focus:outline-none focus-visible:ring-4 focus-visible:ring-signal/40 ${
            holding ? 'scale-[0.97] bg-signal-hover' : 'hover:bg-signal-hover'
          } disabled:opacity-60`}
        >
          <ShieldAlert className="mb-1 h-8 w-8" aria-hidden="true" />
          <span className="font-display text-2xl font-bold tracking-wide">
            {sending ? 'SENDING' : 'SOS'}
          </span>
          <span className="mt-0.5 text-xs font-medium text-white/90">
            {holding ? 'Keep holding...' : 'Hold 1.5 sec'}
          </span>
        </button>
      </div>
      <p className="mt-2 text-center text-xs text-ink-muted dark:text-[#9AA1AE]">
        Hold prevents accidental alerts. 5-second cancel window follows.
      </p>
    </div>
  );
}
