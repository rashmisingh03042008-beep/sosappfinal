import { useEffect, useState } from 'react';
import { MicOff, Phone, PhoneOff, Volume2 } from 'lucide-react';
import { ringtonePlayer } from '../lib/ringtone';

interface FakeCallOverlayProps {
  callerName: string;
  onEnd: () => void;
}

export function FakeCallOverlay({ callerName, onEnd }: FakeCallOverlayProps) {
  const [answered, setAnswered] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(false);

  useEffect(() => {
    if (!answered) return;
    const t = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [answered]);

  const handleAccept = () => {
    ringtonePlayer.stop();
    setAnswered(true);
  };

  const handleDeclineOrEnd = () => {
    ringtonePlayer.stop();
    onEnd();
  };

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');

  return (
    <div
      role="dialog"
      aria-label={`Incoming call from ${callerName}`}
      className="fixed inset-0 z-50 flex flex-col justify-between bg-[#0D0F12] px-6 py-12 text-[#F4F1EC]"
    >
      <div className="mt-8 flex flex-col items-center text-center">
        <span className="text-xs font-semibold uppercase tracking-widest text-[#9AA1AE]">
          {answered ? 'Call in progress' : 'Incoming mobile call'}
        </span>
        <div className="mt-6 flex h-24 w-24 items-center justify-center rounded-full border border-[#2A2F3A] bg-[#16191F] font-display text-3xl font-bold">
          {callerName.trim().slice(0, 1).toUpperCase() || 'C'}
        </div>
        <h1 className="mt-5 font-display text-3xl font-semibold">{callerName}</h1>
        <p className="mt-2 text-base tabular-nums text-[#9AA1AE]">
          {answered ? `${mins}:${secs}` : 'Mobile +91 98111 22233'}
        </p>
      </div>

      {answered ? (
        <div className="mx-auto flex w-full max-w-xs flex-col items-center gap-8">
          <div className="grid w-full grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className={`flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-2xl border ${
                muted
                  ? 'border-[#F4F1EC] bg-[#F4F1EC] text-[#0D0F12]'
                  : 'border-[#2A2F3A] bg-[#16191F] text-[#F4F1EC]'
              }`}
            >
              <MicOff className="h-5 w-5" aria-hidden="true" />
              <span className="text-xs font-medium">Mute</span>
            </button>
            <button
              type="button"
              onClick={() => setSpeaker((s) => !s)}
              className={`flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-2xl border ${
                speaker
                  ? 'border-[#F4F1EC] bg-[#F4F1EC] text-[#0D0F12]'
                  : 'border-[#2A2F3A] bg-[#16191F] text-[#F4F1EC]'
              }`}
            >
              <Volume2 className="h-5 w-5" aria-hidden="true" />
              <span className="text-xs font-medium">Speaker</span>
            </button>
          </div>
          <button
            type="button"
            onClick={handleDeclineOrEnd}
            aria-label="End call"
            className="flex h-[68px] w-[68px] items-center justify-center rounded-full bg-signal text-white"
          >
            <PhoneOff className="h-7 w-7" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="mx-auto flex w-full max-w-xs items-center justify-around pb-6">
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleDeclineOrEnd}
              aria-label="Decline call"
              className="flex h-[68px] w-[68px] items-center justify-center rounded-full bg-signal text-white"
            >
              <PhoneOff className="h-7 w-7" aria-hidden="true" />
            </button>
            <span className="text-xs text-[#9AA1AE]">Decline</span>
          </div>

          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleAccept}
              aria-label="Accept call"
              className="flex h-[68px] w-[68px] items-center justify-center rounded-full bg-safe text-white"
            >
              <Phone className="h-7 w-7" aria-hidden="true" />
            </button>
            <span className="text-xs text-[#9AA1AE]">Accept</span>
          </div>
        </div>
      )}
    </div>
  );
}
