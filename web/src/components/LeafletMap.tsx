import { useEffect, useRef } from 'react';
import L from 'leaflet';

export interface MapMarkerItem {
  id: string;
  lat: number;
  lng: number;
  label: string;
  sublabel?: string;
  tone: 'user' | 'police' | 'hospital' | 'sos';
}

export interface HeatCircleItem {
  id: string;
  lat: number;
  lng: number;
  weightedScore: number;
  count: number;
  label: string;
}

interface LeafletMapProps {
  center: [number, number];
  zoom?: number;
  markers?: MapMarkerItem[];
  trail?: Array<[number, number]>;
  heatCircles?: HeatCircleItem[];
  onMapClick?: (lat: number, lng: number) => void;
  heightClass?: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function LeafletMap({
  center,
  zoom = 14,
  markers = [],
  trail = [],
  heatCircles = [],
  onMapClick,
  heightClass = 'h-72',
}: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView(center, map.getZoom());
  }, [center[0], center[1]]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !onMapClick) return;
    const handler = (e: L.LeafletMouseEvent) => {
      onMapClick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    };
    map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [onMapClick]);

  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    // Draw movement trail
    if (trail.length > 1) {
      L.polyline(trail, {
        color: '#C92A2A',
        weight: 4,
        opacity: 0.85,
      }).addTo(group);
    }

    // Draw time-aware community heat circles
    for (const circle of heatCircles) {
      const intensity = Math.min(0.65, 0.2 + circle.weightedScore * 0.12);
      L.circle([circle.lat, circle.lng], {
        radius: 350 + Math.min(400, circle.count * 60),
        color: '#C92A2A',
        weight: 1.5,
        fillColor: '#C92A2A',
        fillOpacity: intensity,
      })
        .bindPopup(
          `<strong>${escapeHtml(circle.label)}</strong><br/>${circle.count} reports (score ${circle.weightedScore})`,
        )
        .addTo(group);
    }

    // Draw markers using high-contrast circleMarkers (no missing default PNG icon issues in Vite)
    for (const m of markers) {
      const colorMap: Record<MapMarkerItem['tone'], { fill: string; stroke: string; radius: number }> = {
        user: { fill: '#14161A', stroke: '#FAF8F5', radius: 9 },
        sos: { fill: '#C92A2A', stroke: '#FFFFFF', radius: 10 },
        police: { fill: '#1D4ED8', stroke: '#FFFFFF', radius: 8 },
        hospital: { fill: '#1B6B46', stroke: '#FFFFFF', radius: 8 },
      };
      const style = colorMap[m.tone];
      const marker = L.circleMarker([m.lat, m.lng], {
        radius: style.radius,
        color: style.stroke,
        weight: 2.5,
        fillColor: style.fill,
        fillOpacity: 1,
      });
      const popupHtml = m.sublabel
        ? `<strong>${escapeHtml(m.label)}</strong><br/><span style="font-size:12px">${escapeHtml(m.sublabel)}</span>`
        : `<strong>${escapeHtml(m.label)}</strong>`;
      marker.bindPopup(popupHtml).addTo(group);
    }
  }, [markers, trail, heatCircles]);

  return (
    <div
      ref={containerRef}
      className={`w-full overflow-hidden rounded-2xl border border-paper-border dark:border-night-border ${heightClass}`}
      aria-label="Interactive safety map"
    />
  );
}
