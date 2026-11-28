import { useState } from 'react';
import { Bell, CheckCircle2, MapPin, Mic, Smartphone } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useKavach } from '../context/KavachContext';
import { api } from '../lib/api';

const STEPS = [
  {
    key: 'location',
    title: 'Location Access',
    icon: MapPin,
    explanation:
      'Kavach reads your GPS coordinates only when you trigger SOS, start a Safe Walk, or open the Nearby Help map. Session coordinates auto-delete after 12 hours.',
    buttonLabel: 'Allow Location',
  },
  {
    key: 'notifications',
    title: 'Timer & Alert Notifications',
    icon: Bell,
    explanation:
      'Used to sound a 60-second warning before your Safe Walk timer expires so you can check in or extend before contacts are alerted.',
    buttonLabel: 'Allow Notifications',
  },
  {
    key: 'motion',
    title: 'Shake-to-SOS & Quick Shortcut',
    icon: Smartphone,
    explanation:
      'Shake detection works only while Kavach is open in the foreground (browser security limitation). For locked screens, install Kavach to your home screen to use the one-tap SOS shortcut.',
    buttonLabel: 'Acknowledge & Enable Motion',
  },
  {
    key: 'audio',
    title: 'Optional Audio Evidence',
    icon: Mic,
    explanation:
      'During an SOS session, you can optionally record encrypted 10-second audio clips stored privately and shared only via expiring links on your tracking page.',
    buttonLabel: 'Test Microphone Access (Optional)',
  },
] as const;

export function OnboardingPage() {
  const { setProfile } = useKavach();
  const navigate = useNavigate();
  const [stepIdx, setStepIdx] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [shakeEnabled, setShakeEnabled] = useState(false);

  const current = STEPS[stepIdx];
  const Icon = current.icon;

  const requestCurrentPermission = async () => {
    setStatusMsg(null);
    if (current.key === 'location') {
      if ('geolocation' in navigator) {
        navigator.geolocation.getCurrentPosition(
          () => setStatusMsg('Location permission granted.'),
          () =>
            setStatusMsg(
              'Location permission denied or unavailable. You can still trigger SOS with manual/last-known fallback.',
            ),
          { timeout: 6000 },
        );
      } else {
        setStatusMsg('Geolocation is not supported in this browser.');
      }
      return;
    }

    if (current.key === 'notifications') {
      if ('Notification' in window) {
        const perm = await Notification.requestPermission();
        setStatusMsg(
          perm === 'granted'
            ? 'Notifications enabled.'
            : 'Notifications declined. In-app visual and vibration warnings will still run.',
        );
      } else {
        setStatusMsg('Browser notifications unsupported here.');
      }
      return;
    }

    if (current.key === 'motion') {
      const DME = window.DeviceMotionEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (DME && typeof DME.requestPermission === 'function') {
        try {
          const res = await DME.requestPermission();
          setShakeEnabled(res === 'granted');
          setStatusMsg(
            res === 'granted'
              ? 'Foreground shake detection enabled.'
              : 'Motion permission denied. Use the SOS hold button or home-screen shortcut.',
          );
          return;
        } catch {
          setStatusMsg('Motion permission prompt unavailable.');
          return;
        }
      }
      setShakeEnabled(true);
      setStatusMsg('Foreground shake detection enabled.');
      return;
    }

    if (current.key === 'audio') {
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream.getTracks().forEach((t) => t.stop());
          setStatusMsg('Microphone ready for encrypted SOS audio clips.');
        } catch {
          setStatusMsg('Microphone access declined. SOS alerts still work normally without audio.');
        }
      } else {
        setStatusMsg('Audio recording is not supported in this browser.');
      }
    }
  };

  const finishOnboarding = async () => {
    try {
      const res = await api.updateProfile({
        onboardingComplete: true,
        shakeToSos: shakeEnabled,
      });
      setProfile(res.profile);
    } catch {
      // Ignore if offline
    }
    navigate('/');
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-between bg-paper px-5 py-8 text-ink dark:bg-night dark:text-[#F4F1EC]">
      <div>
        <div className="flex items-center justify-between text-xs font-medium text-ink-muted dark:text-[#9AA1AE]">
          <span>
            Setup · Step {stepIdx + 1} of {STEPS.length}
          </span>
          <button type="button" onClick={finishOnboarding} className="underline">
            Skip setup
          </button>
        </div>

        {/* Progress bar */}
        <div className="mt-3 grid grid-cols-4 gap-1.5">
          {STEPS.map((s, idx) => (
            <div
              key={s.key}
              className={`h-1.5 rounded-full ${
                idx <= stepIdx ? 'bg-ink dark:bg-[#F4F1EC]' : 'bg-paper-border dark:bg-night-border'
              }`}
            />
          ))}
        </div>

        <div className="mt-8 rounded-2xl border border-paper-border bg-white p-6 dark:border-night-border dark:bg-night-surface">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-paper-subtle text-ink dark:bg-night-elevated dark:text-[#F4F1EC]">
            <Icon className="h-6 w-6" aria-hidden="true" />
          </div>

          <h1 className="mt-5 font-display text-2xl font-bold">{current.title}</h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted dark:text-[#9AA1AE]">
            {current.explanation}
          </p>

          {statusMsg && (
            <div className="mt-4 flex items-start gap-2 rounded-xl bg-paper-subtle p-3 text-xs text-ink dark:bg-night-elevated dark:text-[#F4F1EC]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-safe" aria-hidden="true" />
              <span>{statusMsg}</span>
            </div>
          )}

          <button
            type="button"
            onClick={requestCurrentPermission}
            className="mt-6 min-h-[56px] w-full rounded-xl border border-ink bg-white px-4 text-sm font-semibold text-ink transition-colors hover:bg-paper-subtle dark:border-[#F4F1EC] dark:bg-night-elevated dark:text-[#F4F1EC]"
          >
            {current.buttonLabel}
          </button>
        </div>
      </div>

      <div className="mt-6 flex gap-3">
        {stepIdx > 0 && (
          <button
            type="button"
            onClick={() => {
              setStatusMsg(null);
              setStepIdx((i) => i - 1);
            }}
            className="min-h-[56px] flex-1 rounded-xl border border-paper-border bg-white text-sm font-semibold text-ink dark:border-night-border dark:bg-night-surface dark:text-[#F4F1EC]"
          >
            Back
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setStatusMsg(null);
            if (stepIdx < STEPS.length - 1) {
              setStepIdx((i) => i + 1);
            } else {
              finishOnboarding();
            }
          }}
          className="min-h-[56px] flex-[2] rounded-xl bg-ink text-base font-semibold text-paper transition-colors hover:opacity-90 dark:bg-[#F4F1EC] dark:text-ink"
        >
          {stepIdx < STEPS.length - 1 ? 'Continue' : 'Finish Setup'}
        </button>
      </div>
    </div>
  );
}
