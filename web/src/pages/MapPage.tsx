import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, MapPin, Navigation, Phone, Plus } from 'lucide-react';
import { HeatCircleItem, LeafletMap, MapMarkerItem } from '../components/LeafletMap';
import { api } from '../lib/api';
import { getLocationWithFallback } from '../lib/device';
import type { CommunityCluster, NearbyPlace, ReportCategory } from '../types';

const DEFAULT_COORDS: [number, number] = [12.9718, 77.6412]; // Bengaluru Indiranagar default for demo if GPS unavailable

const CATEGORY_LABELS: Record<ReportCategory, string> = {
  poor_lighting: 'Poor lighting',
  harassment: 'Harassment',
  isolated: 'Isolated area',
  other: 'Other concern',
};

export function MapPage() {
  const [tab, setTab] = useState<'nearby' | 'community'>('nearby');
  const [coords, setCoords] = useState<[number, number]>(DEFAULT_COORDS);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);

  const [placeFilter, setPlaceFilter] = useState<'all' | 'police' | 'hospital'>('all');
  const [places, setPlaces] = useState<NearbyPlace[]>([]);
  const [placeSource, setPlaceSource] = useState<string>('mock');

  const [clusters, setClusters] = useState<CommunityCluster[]>([]);
  const [pendingCount, setPendingCount] = useState(0);

  const [showReportForm, setShowReportForm] = useState(false);
  const [reportCoords, setReportCoords] = useState<[number, number]>(DEFAULT_COORDS);
  const [reportCategory, setReportCategory] = useState<ReportCategory>('poor_lighting');
  const [reportNote, setReportNote] = useState('');
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    getLocationWithFallback(5000).then((res) => {
      if (res.location) {
        const next: [number, number] = [res.location.lat, res.location.lng];
        setCoords(next);
        setReportCoords(next);
      }
      if (res.message) setGpsNotice(res.message);
    });
  }, []);

  const loadNearby = useCallback(async () => {
    try {
      const res = await api.getNearbyHelp(coords[0], coords[1], placeFilter);
      setPlaces(res.places);
      setPlaceSource(res.source);
    } catch {
      // Offline
    }
  }, [coords, placeFilter]);

  const loadCommunity = useCallback(async () => {
    try {
      const res = await api.getCommunityReports(coords[0], coords[1], 10);
      setClusters(res.clusters);
      setPendingCount(res.pendingSingleCount);
    } catch {
      // Offline
    }
  }, [coords]);

  useEffect(() => {
    if (tab === 'nearby') loadNearby();
    else loadCommunity();
  }, [tab, loadNearby, loadCommunity]);

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setReportFeedback(null);
    try {
      const res = await api.createCommunityReport({
        lat: reportCoords[0],
        lng: reportCoords[1],
        category: reportCategory,
        note: reportNote.trim() || undefined,
      });
      setReportFeedback(
        res.published
          ? 'Report recorded and published to the community safety layer.'
          : `Report recorded (${res.cellReportCount}/${res.minimumThreshold} needed in this area before public display).`,
      );
      setReportNote('');
      setShowReportForm(false);
      loadCommunity();
    } catch (err) {
      setReportFeedback(err instanceof Error ? err.message : 'Unable to submit report');
    } finally {
      setSubmitting(false);
    }
  };

  const nearbyMarkers: MapMarkerItem[] = [
    {
      id: 'me',
      lat: coords[0],
      lng: coords[1],
      label: 'Your Location',
      tone: 'user',
    },
    ...places.map((p) => ({
      id: p.id,
      lat: p.lat,
      lng: p.lng,
      label: p.name,
      sublabel: `${p.distanceMeters}m away · ${p.address}`,
      tone: p.category,
    })),
  ];

  const communityMarkers: MapMarkerItem[] = [
    {
      id: 'me',
      lat: coords[0],
      lng: coords[1],
      label: 'Your Location',
      tone: 'user',
    },
    ...(showReportForm
      ? [
          {
            id: 'draft-report',
            lat: reportCoords[0],
            lng: reportCoords[1],
            label: 'Selected Report Spot',
            tone: 'sos' as const,
          },
        ]
      : []),
  ];

  const heatCircles: HeatCircleItem[] = clusters.map((c) => ({
    id: c.geohash5,
    lat: c.centerLat,
    lng: c.centerLng,
    weightedScore: c.weightedScore,
    count: c.count,
    label: CATEGORY_LABELS[c.dominantCategory],
  }));

  const formatDist = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold">Safety Map</h1>
        <button
          type="button"
          onClick={() => setCoords(DEFAULT_COORDS)}
          className="text-xs font-medium text-ink-muted underline dark:text-[#9AA1AE]"
        >
          Demo Area (Bengaluru)
        </button>
      </div>

      {gpsNotice && (
        <p className="rounded-xl bg-paper-subtle px-3 py-2 text-xs text-ink-muted dark:bg-night-surface dark:text-[#9AA1AE]">
          {gpsNotice}
        </p>
      )}

      {/* Mode Switch */}
      <div className="grid grid-cols-2 gap-2 rounded-xl border border-paper-border bg-white p-1 dark:border-night-border dark:bg-night-surface">
        <button
          type="button"
          onClick={() => setTab('nearby')}
          className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${
            tab === 'nearby'
              ? 'bg-ink text-paper dark:bg-[#F4F1EC] dark:text-ink'
              : 'text-ink-muted dark:text-[#9AA1AE]'
          }`}
        >
          Nearby Help
        </button>
        <button
          type="button"
          onClick={() => setTab('community')}
          className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${
            tab === 'community'
              ? 'bg-ink text-paper dark:bg-[#F4F1EC] dark:text-ink'
              : 'text-ink-muted dark:text-[#9AA1AE]'
          }`}
        >
          Community Layer
        </button>
      </div>

      <LeafletMap
        center={coords}
        zoom={14}
        markers={tab === 'nearby' ? nearbyMarkers : communityMarkers}
        heatCircles={tab === 'community' ? heatCircles : []}
        onMapClick={
          tab === 'community' && showReportForm
            ? (lat, lng) => setReportCoords([lat, lng])
            : undefined
        }
        heightClass="h-64"
      />

      {tab === 'nearby' ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1.5">
              {(['all', 'police', 'hospital'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setPlaceFilter(f)}
                  className={`min-h-[40px] rounded-xl border px-3 text-xs font-semibold capitalize ${
                    placeFilter === f
                      ? 'border-ink bg-ink text-paper dark:border-[#F4F1EC] dark:bg-[#F4F1EC] dark:text-ink'
                      : 'border-paper-border bg-white text-ink dark:border-night-border dark:bg-night-surface dark:text-[#F4F1EC]'
                  }`}
                >
                  {f === 'all' ? 'All' : f === 'police' ? 'Police' : 'Hospitals'}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-ink-muted dark:text-[#9AA1AE]">
              {placeSource === 'amazon_location' ? 'Amazon Location' : 'Local Directory'}
            </span>
          </div>

          <ul className="space-y-2.5">
            {places.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-paper-border bg-white p-3.5 dark:border-night-border dark:bg-night-surface"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${
                        p.category === 'police' ? 'bg-[#1D4ED8]' : 'bg-safe'
                      }`}
                    />
                    <span className="truncate text-sm font-semibold">{p.name}</span>
                  </div>
                  <p className="mt-0.5 truncate pl-4 text-xs text-ink-muted dark:text-[#9AA1AE]">
                    {formatDist(p.distanceMeters)} · {p.address}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {p.phone && (
                    <a
                      href={`tel:${p.phone}`}
                      aria-label={`Call ${p.name}`}
                      className="flex h-11 w-11 items-center justify-center rounded-xl border border-paper-border dark:border-night-border"
                    >
                      <Phone className="h-4 w-4" aria-hidden="true" />
                    </a>
                  )}
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Navigate to ${p.name}`}
                    className="flex h-11 items-center gap-1 rounded-xl bg-ink px-3 text-xs font-semibold text-paper dark:bg-[#F4F1EC] dark:text-ink"
                  >
                    <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                    Go
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-ink-muted dark:text-[#9AA1AE]">
              Areas with 2+ verified reports appear. Reports decay over 30 days.
            </p>
            <button
              type="button"
              onClick={() => setShowReportForm((v) => !v)}
              className="flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl bg-ink px-3 text-xs font-semibold text-paper dark:bg-[#F4F1EC] dark:text-ink"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Report Spot
            </button>
          </div>

          {reportFeedback && (
            <div className="rounded-xl border border-paper-border bg-white p-3 text-xs dark:border-night-border dark:bg-night-surface">
              {reportFeedback}
            </div>
          )}

          {showReportForm && (
            <form
              onSubmit={handleSubmitReport}
              className="space-y-3 rounded-2xl border border-paper-border bg-white p-4 dark:border-night-border dark:bg-night-surface"
            >
              <div className="flex items-center justify-between text-xs text-ink-muted dark:text-[#9AA1AE]">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  Tap map to adjust pin: {reportCoords[0].toFixed(4)}, {reportCoords[1].toFixed(4)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(CATEGORY_LABELS) as ReportCategory[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setReportCategory(cat)}
                    className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold ${
                      reportCategory === cat
                        ? 'border-ink bg-ink text-paper dark:border-[#F4F1EC] dark:bg-[#F4F1EC] dark:text-ink'
                        : 'border-paper-border bg-paper dark:border-night-border dark:bg-night'
                    }`}
                  >
                    {CATEGORY_LABELS[cat]}
                  </button>
                ))}
              </div>

              <textarea
                rows={2}
                maxLength={220}
                value={reportNote}
                onChange={(e) => setReportNote(e.target.value)}
                placeholder="Optional factual note (e.g., streetlights not working after 9 PM)"
                className="w-full rounded-xl border border-paper-border bg-paper p-3 text-sm focus:border-ink focus:outline-none dark:border-night-border dark:bg-night"
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowReportForm(false)}
                  className="min-h-[48px] flex-1 rounded-xl border border-paper-border text-sm font-semibold dark:border-night-border"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[48px] flex-1 rounded-xl bg-ink text-sm font-semibold text-paper dark:bg-[#F4F1EC] dark:text-ink"
                >
                  {submitting ? 'Submitting...' : 'Submit Report'}
                </button>
              </div>
            </form>
          )}

          {clusters.length === 0 ? (
            <div className="rounded-2xl border border-paper-border bg-white p-4 text-sm text-ink-muted dark:border-night-border dark:bg-night-surface dark:text-[#9AA1AE]">
              No published unsafe-spot clusters near this coordinate.
              {pendingCount > 0 && ` (${pendingCount} uncorroborated report awaiting 2nd report.)`}
            </div>
          ) : (
            <ul className="space-y-2.5">
              {clusters.map((c) => (
                <li
                  key={c.geohash5}
                  className="rounded-2xl border border-paper-border bg-white p-4 dark:border-night-border dark:bg-night-surface"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-signal">
                      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                      {CATEGORY_LABELS[c.dominantCategory]}
                    </span>
                    <span className="text-xs font-medium text-ink-muted tabular-nums dark:text-[#9AA1AE]">
                      {c.count} reports · weight {c.weightedScore}
                    </span>
                  </div>
                  {c.notes[0] && (
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-muted dark:text-[#9AA1AE]">
                      &ldquo;{c.notes[0].note}&rdquo;
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
