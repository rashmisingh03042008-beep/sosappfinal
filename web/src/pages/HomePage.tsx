import { useEffect, useState } from 'react';
import { ArrowRight, Clock, ShieldCheck, Users } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { QuickDialBar } from '../components/QuickDialBar';
import { SosHoldButton } from '../components/SosHoldButton';
import { useKavach } from '../context/KavachContext';

export function HomePage() {
  const {
    profile,
    contacts,
    activeSession,
    triggerSos,
    shakeCountdownActive,
    cancelShakeCountdown,
  } = useKavach();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [shortcutTriggered, setShortcutTriggered] = useState(false);

  // Support PWA Quick-Launch Shortcut (/?action=sos)
  useEffect(() => {
    if (searchParams.get('action') === 'sos') {
      setShortcutTriggered(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleConfirmTrigger = async () => {
    const via = shakeCountdownActive ? 'shake' : shortcutTriggered ? 'shortcut' : 'button';
    const session = await triggerSos(via);
    if (session) {
      navigate('/session');
    }
  };

  return (
    <div className="flex flex-1 flex-col justify-between gap-5">
      {/* Upper half: calm status & Safe Walk entry */}
      <div className="space-y-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            {profile?.name ? `Stay covered, ${profile.name.split(' ')[0]}` : 'Personal Safety'}
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted dark:text-[#9AA1AE]">
            {contacts.length > 0
              ? `${contacts.length} trusted contact${contacts.length > 1 ? 's' : ''} ready for instant alerts.`
              : 'Add at least one trusted contact so SOS alerts reach someone you trust.'}
          </p>
        </div>

        {contacts.length === 0 && (
          <Link
            to="/contacts"
            className="flex min-h-[56px] items-center justify-between rounded-2xl border border-signal bg-signal-soft px-4 py-3 text-sm font-semibold text-signal dark:bg-[#2A1215]"
          >
            <span className="flex items-center gap-2">
              <Users className="h-4 w-4" aria-hidden="true" />
              Add your first trusted contact
            </span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}

        {activeSession ? (
          <Link
            to="/session"
            className={`flex min-h-[72px] items-center justify-between rounded-2xl border p-4 transition-colors ${
              activeSession.type === 'sos' || activeSession.status === 'expired_triggered'
                ? 'border-signal bg-signal-soft text-signal dark:bg-[#2A1215]'
                : 'border-ink bg-white text-ink dark:border-[#F4F1EC] dark:bg-night-surface dark:text-[#F4F1EC]'
            }`}
          >
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
                <span className="h-2.5 w-2.5 rounded-full bg-signal animate-pulse" />
                {activeSession.type === 'sos'
                  ? 'SOS Alert Active'
                  : activeSession.status === 'expired_triggered'
                    ? 'Safe Walk Overdue — Contacts Alerted'
                    : 'Safe Walk Timer Active'}
              </div>
              <p className="mt-1 text-sm font-medium">
                Tap to manage session, extend timer, or mark safe
              </p>
            </div>
            <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" />
          </Link>
        ) : (
          <Link
            to="/safewalk"
            className="flex min-h-[72px] items-center justify-between rounded-2xl border border-paper-border bg-white p-4 transition-colors hover:bg-paper-subtle dark:border-night-border dark:bg-night-surface dark:hover:bg-night-elevated"
          >
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-paper-subtle dark:bg-night-elevated">
                <Clock className="h-5 w-5 text-ink dark:text-[#F4F1EC]" aria-hidden="true" />
              </div>
              <div>
                <div className="text-base font-semibold">Start Safe Walk Timer</div>
                <p className="text-xs text-ink-muted dark:text-[#9AA1AE]">
                  Alerts contacts automatically if you do not check in — even if your phone dies.
                </p>
              </div>
            </div>
            <ArrowRight className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
          </Link>
        )}

        {profile?.shakeToSos && (
          <div className="flex items-center gap-2 rounded-xl border border-paper-border bg-paper-subtle px-3 py-2 text-xs text-ink-muted dark:border-night-border dark:bg-night-surface dark:text-[#9AA1AE]">
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Shake-to-SOS is armed while this app remains open in the foreground.</span>
          </div>
        )}
      </div>

      {/* Lower half: thumb-reachable SOS control & always-visible Quick-Dial */}
      <div className="mt-auto space-y-5 pt-2">
        <SosHoldButton
          onConfirmTrigger={handleConfirmTrigger}
          autoStartCancelWindow={shakeCountdownActive || shortcutTriggered}
          onCancelWindowDismissed={() => {
            cancelShakeCountdown();
            setShortcutTriggered(false);
          }}
        />
        <QuickDialBar />
      </div>
    </div>
  );
}
