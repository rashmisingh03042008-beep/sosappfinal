import { useEffect, useRef, useState } from 'react';
import {
  Battery,
  Check,
  Copy,
  ExternalLink,
  MessageSquare,
  Mic,
  Phone,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Square,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useKavach } from '../context/KavachContext';
import { api } from '../lib/api';

export function ActiveSessionPage() {
  const {
    activeSession,
    trackingUrl,
    smsDispatches,
    fallbacks,
    extendSafeWalk,
    markSafe,
    triggerSos,
    lastSyncTick,
    trackingIntervalSeconds,
  } = useKavach();
  const navigate = useNavigate();

  const [nowMs, setNowMs] = useState(Date.now());
  const [copied, setCopied] = useState(false);
  const [recordingAudio, setRecordingAudio] = useState(false);
  const [audioChunksUploaded, setAudioChunksUploaded] = useState(0);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunkCounterRef = useRef(0);

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    return () => {
      recorderRef.current?.stop();
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  if (!activeSession) {
    return (
      <div className="space-y-4 rounded-2xl border border-paper-border bg-white p-6 text-center dark:border-night-border dark:bg-night-surface">
        <ShieldCheck className="mx-auto h-10 w-10 text-safe" aria-hidden="true" />
        <h1 className="font-display text-xl font-bold">No Active Session</h1>
        <p className="text-sm text-ink-muted dark:text-[#9AA1AE]">
          You have no active SOS or Safe Walk session running.
        </p>
        <Link
          to="/"
          className="inline-flex min-h-[52px] items-center justify-center rounded-xl bg-ink px-6 text-sm font-semibold text-paper dark:bg-[#F4F1EC] dark:text-ink"
        >
          Return Home
        </Link>
      </div>
    );
  }

  const isSos = activeSession.type === 'sos' || activeSession.status === 'expired_triggered';
  const scheduledEndMs = activeSession.scheduledEndAt
    ? new Date(activeSession.scheduledEndAt).getTime()
    : null;
  const remainingSec = scheduledEndMs ? Math.max(0, Math.ceil((scheduledEndMs - nowMs) / 1000)) : 0;
  const isPreWarning =
    activeSession.type === 'safewalk' &&
    activeSession.status === 'active' &&
    remainingSec > 0 &&
    remainingSec <= 60;

  const formatCountdown = (totalSec: number) => {
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const publicRelativePath =
    activeSession.token && activeSession.token !== 'offline-queued'
      ? `/track/${activeSession.token}`
      : null;

  const fullShareUrl =
    trackingUrl ||
    (publicRelativePath ? `${window.location.origin}${publicRelativePath}` : null);

  const handleCopy = async () => {
    if (!fullShareUrl) return;
    await navigator.clipboard.writeText(fullShareUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const toggleAudioRecording = async () => {
    setAudioError(null);
    if (recordingAudio) {
      recorderRef.current?.stop();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      setRecordingAudio(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setAudioError('Audio recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/ogg';
      const recorder = new MediaRecorder(stream, { mimeType });
      recorderRef.current = recorder;

      recorder.ondataavailable = async (event) => {
        if (!event.data || event.data.size === 0 || activeSession.token === 'offline-queued') return;
        const idx = chunkCounterRef.current++;
        try {
          const presign = await api.presignAudioEvidence(activeSession.sessionId, {
            chunkIndex: idx,
            mimeType,
            sizeBytes: event.data.size,
          });
          if (!presign.uploadUrl.startsWith('mock://')) {
            await fetch(presign.uploadUrl, {
              method: 'PUT',
              headers: { 'Content-Type': mimeType },
              body: event.data,
            });
          }
          setAudioChunksUploaded((c) => c + 1);
        } catch {
          setAudioError('Audio chunk queued/failed to upload due to network error.');
        }
      };

      // Record in 8-second chunks for reliable upload even if interrupted
      recorder.start(8000);
      setRecordingAudio(true);
    } catch {
      setAudioError('Microphone permission denied. Audio evidence disabled.');
    }
  };

  const handleMarkSafe = async () => {
    setBusyAction(true);
    try {
      if (recordingAudio) {
        recorderRef.current?.stop();
        streamRef.current?.getTracks().forEach((t) => t.stop());
      }
      await markSafe();
      navigate('/');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Primary Active Banner */}
      <div
        className={`rounded-2xl border p-5 ${
          isSos
            ? 'border-signal bg-signal-soft dark:bg-[#2A1215]'
            : isPreWarning
              ? 'border-[#B45309] bg-[#FEF3C7] dark:bg-[#2B200B]'
              : 'border-paper-border bg-white dark:border-night-border dark:bg-night-surface'
        }`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="relative flex h-3 w-3">
              <span
                className={`absolute inline-flex h-full w-full rounded-full opacity-75 animate-kavach-pulse ${
                  isSos ? 'bg-signal' : 'bg-ink dark:bg-[#F4F1EC]'
                }`}
              />
              <span
                className={`relative inline-flex h-3 w-3 rounded-full ${
                  isSos ? 'bg-signal' : 'bg-ink dark:bg-[#F4F1EC]'
                }`}
              />
            </span>
            <span className="text-xs font-bold uppercase tracking-wider">
              {activeSession.status === 'expired_triggered'
                ? 'Safe Walk Overdue — Contacts Alerted'
                : activeSession.type === 'sos'
                  ? 'SOS Emergency Active'
                  : 'Safe Walk Active'}
            </span>
          </div>
          <span className="flex items-center gap-1 text-xs text-ink-muted tabular-nums dark:text-[#9AA1AE]">
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            Every {trackingIntervalSeconds}s
          </span>
        </div>

        {activeSession.type === 'safewalk' && activeSession.status === 'active' && scheduledEndMs && (
          <div className="mt-4">
            <div className="text-xs text-ink-muted dark:text-[#9AA1AE]">Time remaining</div>
            <div className="font-display text-4xl font-bold tabular-nums">
              {formatCountdown(remainingSec)}
            </div>
            {activeSession.destinationNote && (
              <p className="mt-1 text-sm text-ink-muted dark:text-[#9AA1AE]">
                Route: {activeSession.destinationNote}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => extendSafeWalk(5)}
                className="min-h-[48px] flex-1 rounded-xl border border-ink bg-white px-3 text-sm font-semibold text-ink dark:border-[#F4F1EC] dark:bg-night dark:text-[#F4F1EC]"
              >
                +5 min
              </button>
              <button
                type="button"
                onClick={() => extendSafeWalk(10)}
                className="min-h-[48px] flex-1 rounded-xl border border-ink bg-white px-3 text-sm font-semibold text-ink dark:border-[#F4F1EC] dark:bg-night dark:text-[#F4F1EC]"
              >
                +10 min
              </button>
              <button
                type="button"
                onClick={() => triggerSos('button')}
                className="min-h-[48px] flex-1 rounded-xl bg-signal px-3 text-sm font-semibold text-white"
              >
                Escalate SOS
              </button>
            </div>
          </div>
        )}

        {/* Telemetry strip */}
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-black/10 pt-3 text-xs text-ink-muted dark:border-white/10 dark:text-[#9AA1AE]">
          {activeSession.lastLocation ? (
            <span className="tabular-nums">
              GPS: {activeSession.lastLocation.lat.toFixed(4)},{' '}
              {activeSession.lastLocation.lng.toFixed(4)} ({activeSession.lastLocation.source})
            </span>
          ) : (
            <span>Acquiring GPS coordinates...</span>
          )}
          {activeSession.lastLocation?.batteryPct !== undefined && (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Battery className="h-3.5 w-3.5" aria-hidden="true" />
              {activeSession.lastLocation.batteryPct}%
            </span>
          )}
          {lastSyncTick && (
            <span>Updated {new Date(lastSyncTick).toLocaleTimeString()}</span>
          )}
        </div>
      </div>

      {/* Public Live Tracking Link Card */}
      {fullShareUrl && (
        <div className="rounded-2xl border border-paper-border bg-white p-4 dark:border-night-border dark:bg-night-surface">
          <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-[#9AA1AE]">
            Live Contact Tracking Link (No Login Required)
          </div>
          <p className="mt-1 break-all text-xs font-medium text-ink dark:text-[#F4F1EC]">
            {fullShareUrl}
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-paper-border bg-paper text-sm font-semibold dark:border-night-border dark:bg-night"
            >
              {copied ? <Check className="h-4 w-4 text-safe" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copied' : 'Copy Link'}
            </button>
            {publicRelativePath && (
              <Link
                to={publicRelativePath}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-ink bg-white text-sm font-semibold text-ink dark:border-[#F4F1EC] dark:bg-night-elevated dark:text-[#F4F1EC]"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                Open Viewer
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Optional Encrypted Audio Evidence Recorder */}
      {isSos && (
        <div className="rounded-2xl border border-paper-border bg-white p-4 dark:border-night-border dark:bg-night-surface">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold">Encrypted Audio Evidence</div>
              <p className="text-xs text-ink-muted dark:text-[#9AA1AE]">
                Records 8s encrypted chunks (SSE-KMS) shared via expiring links.
              </p>
            </div>
            <button
              type="button"
              onClick={toggleAudioRecording}
              className={`flex min-h-[48px] shrink-0 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold ${
                recordingAudio
                  ? 'bg-signal text-white'
                  : 'border border-ink bg-paper text-ink dark:border-[#F4F1EC] dark:bg-night dark:text-[#F4F1EC]'
              }`}
            >
              {recordingAudio ? (
                <>
                  <Square className="h-4 w-4" aria-hidden="true" />
                  Stop ({audioChunksUploaded})
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  Record
                </>
              )}
            </button>
          </div>
          {audioChunksUploaded > 0 && (
            <p className="mt-2 text-xs font-medium text-safe">
              {audioChunksUploaded} encrypted audio chunk(s) uploaded.
            </p>
          )}
          {audioError && <p className="mt-2 text-xs text-signal">{audioError}</p>}
        </div>
      )}

      {/* SMS / WhatsApp Fallbacks & Dispatch Log */}
      {(fallbacks || smsDispatches.length > 0) && (
        <div className="space-y-3 rounded-2xl border border-paper-border bg-white p-4 dark:border-night-border dark:bg-night-surface">
          <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-[#9AA1AE]">
            Alert Delivery & Client Fallbacks
          </div>

          {fallbacks && (
            <div className="grid grid-cols-2 gap-2">
              <a
                href={fallbacks.smsUri}
                className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-paper-border bg-paper text-sm font-semibold dark:border-night-border dark:bg-night"
              >
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
                Send via SMS
              </a>
              <a
                href={fallbacks.whatsappUri}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-paper-border bg-paper text-sm font-semibold dark:border-night-border dark:bg-night"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                WhatsApp Alert
              </a>
            </div>
          )}

          {smsDispatches.length > 0 && (
            <ul className="space-y-1.5 text-xs">
              {smsDispatches.map((d) => (
                <li
                  key={d.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-paper-subtle px-3 py-2 dark:bg-night-elevated"
                >
                  <span className="truncate">
                    <strong>{d.contactName}</strong> ({d.to})
                  </span>
                  <div className="flex shrink-0 items-center gap-2">
                    <a
                      href={`tel:${d.to}`}
                      className="inline-flex items-center gap-1 rounded-md border border-paper-border bg-white px-2 py-1 font-semibold text-ink dark:border-night-border dark:bg-night dark:text-[#F4F1EC]"
                    >
                      <Phone className="h-3 w-3" aria-hidden="true" />
                      Call
                    </a>
                    <span
                      className={`font-semibold uppercase ${
                        d.status === 'failed' ? 'text-signal' : 'text-safe'
                      }`}
                    >
                      {d.provider === 'mock'
                        ? 'Simulated — no SMS sent'
                        : d.status === 'sent'
                          ? 'Submitted to SNS'
                          : 'Failed'}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Mark Safe Primary Action */}
      <button
        type="button"
        disabled={busyAction}
        onClick={handleMarkSafe}
        className="flex min-h-[60px] w-full items-center justify-center gap-2 rounded-2xl bg-safe text-base font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
      >
        <ShieldCheck className="h-5 w-5" aria-hidden="true" />
        {busyAction ? 'Updating...' : 'I am safe — End Session'}
      </button>

      {activeSession.type === 'safewalk' && activeSession.status === 'active' && (
        <div className="flex items-center justify-center gap-1.5 text-xs text-ink-muted dark:text-[#9AA1AE]">
          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Do not close if you want live GPS updates, though server expiry still fires.</span>
        </div>
      )}
    </div>
  );
}
