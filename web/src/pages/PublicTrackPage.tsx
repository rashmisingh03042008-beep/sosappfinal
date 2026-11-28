import { useCallback, useEffect, useState } from 'react';
import { Battery, Clock, ExternalLink, RefreshCw, Shield, ShieldCheck, Volume2 } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { LeafletMap } from '../components/LeafletMap';
import { api } from '../lib/api';
import type { PublicTrackingData } from '../types';

export function PublicTrackPage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<PublicTrackingData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await api.getPublicTracking(token);
      setData(res.tracking);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tracking session unavailable');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 5000);
    return () => window.clearInterval(timer);
  }, [load]);

  if (loading) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-lg items-center justify-center bg-paper p-6 text-sm text-ink-muted">
        Loading live tracking session...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center bg-paper p-6 text-center text-ink">
        <Shield className="h-10 w-10 text-ink-muted" aria-hidden="true" />
        <h1 className="mt-4 font-display text-2xl font-bold">Tracking Link Unavailable</h1>
        <p className="mt-2 text-sm text-ink-muted">
          {error || 'This tracking link has expired or does not exist.'}
        </p>
      </div>
    );
  }

  const isSafe = data.status === 'safe';
  const isCritical = data.type === 'sos' || data.status === 'expired_triggered';
  const latest = data.lastLocation;
  const center: [number, number] = latest ? [latest.lat, latest.lng] : [12.9716, 77.5946];
  const trailCoords: Array<[number, number]> = data.trail.map((pt) => [pt.lat, pt.lng]);

  return (
    <div className="mx-auto min-h-dvh w-full max-w-lg bg-paper px-4 py-5 text-ink">
      {/* Header */}
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-ink text-paper">
            <Shield className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <div className="font-display text-lg font-bold">Kavach Live Track</div>
            <div className="text-xs text-ink-muted">No login required · Auto-refreshes every 5s</div>
          </div>
        </div>
        <button
          type="button"
          onClick={load}
          aria-label="Refresh tracking status"
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-paper-border bg-white"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Status Card */}
      <div
        className={`mb-4 rounded-2xl border p-4 ${
          isSafe
            ? 'border-safe bg-safe-soft text-safe'
            : isCritical
              ? 'border-signal bg-signal-soft text-signal'
              : 'border-paper-border bg-white text-ink'
        }`}
      >
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
          {isSafe ? (
            <>
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Marked Safe
            </>
          ) : data.status === 'expired_triggered' ? (
            <>Safe Walk Expired — Immediate Check Needed</>
          ) : data.type === 'sos' ? (
            <>Emergency SOS Active</>
          ) : (
            <>Safe Walk in Progress</>
          )}
        </div>
        <h1 className="mt-1 font-display text-2xl font-bold text-ink">{data.userName}</h1>
        {data.destinationNote && (
          <p className="mt-0.5 text-sm text-ink-muted">Destination: {data.destinationNote}</p>
        )}
        {isSafe && data.markedSafeAt && (
          <p className="mt-1 text-xs font-medium">
            Confirmed safe at {new Date(data.markedSafeAt).toLocaleTimeString()}
          </p>
        )}
      </div>

      {/* Live Map */}
      {latest ? (
        <LeafletMap
          center={center}
          zoom={15}
          markers={[
            {
              id: 'live-user',
              lat: latest.lat,
              lng: latest.lng,
              label: data.userName,
              sublabel: `Updated ${new Date(latest.timestamp).toLocaleTimeString()}`,
              tone: isSafe ? 'user' : 'sos',
            },
          ]}
          trail={trailCoords}
          heightClass="h-80"
        />
      ) : (
        <div className="flex h-56 items-center justify-center rounded-2xl border border-paper-border bg-white text-sm text-ink-muted">
          Waiting for initial GPS coordinates...
        </div>
      )}

      {/* Telemetry Details */}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-paper-border bg-white p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            Last GPS Update
          </div>
          <div className="mt-1 text-sm font-semibold tabular-nums">
            {latest ? new Date(latest.timestamp).toLocaleTimeString() : 'Pending'}
          </div>
          {latest?.source === 'last_known' && (
            <div className="text-[11px] text-ink-muted">Last known position</div>
          )}
        </div>

        <div className="rounded-2xl border border-paper-border bg-white p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
            <Battery className="h-3.5 w-3.5" aria-hidden="true" />
            Device Battery
          </div>
          <div className="mt-1 text-sm font-semibold tabular-nums">
            {latest?.batteryPct !== undefined ? `${latest.batteryPct}%` : 'Unavailable'}
          </div>
          {latest?.charging && <div className="text-[11px] text-safe">Charging</div>}
        </div>
      </div>

      {latest && (
        <a
          href={`https://www.google.com/maps/dir/?api=1&destination=${latest.lat},${latest.lng}`}
          target="_blank"
          rel="noreferrer"
          className="mt-4 flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl bg-ink text-sm font-semibold text-paper"
        >
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          Open Exact Coordinates in Google Maps
        </a>
      )}

      {/* Optional Audio Evidence Clips */}
      {data.audioClips.length > 0 && (
        <div className="mt-4 space-y-2 rounded-2xl border border-paper-border bg-white p-4">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-muted">
            <Volume2 className="h-4 w-4" aria-hidden="true" />
            Audio Evidence Clips (Expiring Links)
          </div>
          {data.audioClips.map((clip) => (
            <div key={clip.evidenceId} className="rounded-xl bg-paper-subtle p-2.5">
              <div className="mb-1 text-xs font-medium">
                Chunk #{clip.chunkIndex + 1} · {new Date(clip.createdAt).toLocaleTimeString()}
              </div>
              <audio controls src={clip.downloadUrl} className="w-full" />
            </div>
          ))}
        </div>
      )}

      <p className="mt-5 text-center text-xs text-ink-muted">
        Link expires automatically at {new Date(data.expiresAt).toLocaleString()}.
      </p>
    </div>
  );
}
