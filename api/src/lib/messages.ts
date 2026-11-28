import type { LocationPoint } from '../types.js';

export const DEFAULT_SOS_TEMPLATE =
  'EMERGENCY SOS from {{name}}. I need immediate help. Live location: {{trackUrl}} | Map: {{mapsUrl}}';

export function buildGoogleMapsUrl(lat: number, lng: number): string {
  return `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function buildTrackingUrl(baseUrl: string, token: string): string {
  const trimmed = baseUrl.replace(/\/+$/, '');
  return `${trimmed}/track/${token}`;
}

export interface SosMessageInput {
  userName: string;
  template?: string;
  location?: LocationPoint;
  trackingUrl: string;
  reason: 'sos' | 'safewalk_expired';
  destinationNote?: string;
}

export function buildSosMessage(input: SosMessageInput): string {
  const mapsUrl = input.location
    ? buildGoogleMapsUrl(input.location.lat, input.location.lng)
    : 'Location unavailable';

  const batteryNote =
    input.location?.batteryPct !== undefined ? ` (Battery ${Math.round(input.location.batteryPct)}%)` : '';
  const sourceNote =
    input.location?.source === 'last_known' ? ' [Last known GPS]' : '';

  if (input.reason === 'safewalk_expired') {
    const dest = input.destinationNote ? ` Destination: ${input.destinationNote}.` : '';
    return `KAVACH SAFE WALK ALERT: ${input.userName} did not check in on time.${dest} Live tracking${batteryNote}${sourceNote}: ${input.trackingUrl} | Map: ${mapsUrl}`;
  }

  const rawTemplate = (input.template && input.template.trim()) || DEFAULT_SOS_TEMPLATE;
  let rendered = rawTemplate
    .replace(/\{\{name\}\}/g, input.userName)
    .replace(/\{\{mapsUrl\}\}/g, mapsUrl)
    .replace(/\{\{trackUrl\}\}/g, input.trackingUrl)
    .replace(/\{\{battery\}\}/g, batteryNote.trim())
    .replace(/\{\{time\}\}/g, new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }));

  if (!rendered.includes(input.trackingUrl)) {
    rendered += ` Live: ${input.trackingUrl}`;
  }
  if (input.location && !rendered.includes(mapsUrl)) {
    rendered += ` Map: ${mapsUrl}`;
  }
  if (sourceNote) {
    rendered += sourceNote;
  }
  return rendered.trim();
}

export function buildMarkedSafeMessage(userName: string): string {
  return `KAVACH UPDATE: ${userName} has marked themselves SAFE. Thank you for staying alert.`;
}

export function buildSmsFallbackUri(phones: string[], message: string): string {
  const encoded = encodeURIComponent(message);
  if (phones.length === 0) {
    return `sms:?body=${encoded}`;
  }
  return `sms:${phones.join(',')}?body=${encoded}`;
}

export function buildWhatsAppFallbackUri(phone: string | undefined, message: string): string {
  const encoded = encodeURIComponent(message);
  if (!phone) {
    return `https://wa.me/?text=${encoded}`;
  }
  const digits = phone.replace(/[^\d]/g, '');
  return `https://wa.me/${digits}?text=${encoded}`;
}
