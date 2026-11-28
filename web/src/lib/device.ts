import type { LocationPoint } from '../types';

const LAST_KNOWN_KEY = 'kavach_last_known_location_v1';

export type GpsReadStatus = 'ok' | 'timeout_fallback' | 'denied_fallback' | 'unavailable';

export interface GpsReadingResult {
  location?: Omit<LocationPoint, 'timestamp'>;
  status: GpsReadStatus;
  message?: string;
}

export function getSavedLastKnownLocation(): Omit<LocationPoint, 'timestamp'> | undefined {
  try {
    const raw = localStorage.getItem(LAST_KNOWN_KEY);
    if (!raw) return undefined;
    return JSON.parse(raw) as Omit<LocationPoint, 'timestamp'>;
  } catch {
    return undefined;
  }
}

export function saveLastKnownLocation(loc: Omit<LocationPoint, 'timestamp'>): void {
  try {
    localStorage.setItem(LAST_KNOWN_KEY, JSON.stringify(loc));
  } catch {
    // Ignore storage quota errors
  }
}

export async function readBatteryStatus(): Promise<{ batteryPct?: number; charging?: boolean }> {
  try {
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{ level: number; charging: boolean }>;
    };
    if (!nav.getBattery) return {};
    const bat = await nav.getBattery();
    return {
      batteryPct: Math.round(bat.level * 100),
      charging: bat.charging,
    };
  } catch {
    return {};
  }
}

/**
 * Reads GPS coordinates with graceful fallback to the last known location
 * if GPS times out or permission is denied, surfacing the exact state to the UI.
 */
export async function getLocationWithFallback(timeoutMs = 7000): Promise<GpsReadingResult> {
  const battery = await readBatteryStatus();
  const lastKnown = getSavedLastKnownLocation();

  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return lastKnown
      ? {
          location: { ...lastKnown, ...battery, source: 'last_known' },
          status: 'unavailable',
          message: 'GPS hardware unavailable. Using last known location.',
        }
      : {
          status: 'unavailable',
          message: 'GPS unavailable on this browser.',
        };
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const point: Omit<LocationPoint, 'timestamp'> = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy),
          ...battery,
          source: 'gps',
        };
        saveLastKnownLocation(point);
        resolve({ location: point, status: 'ok' });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          if (lastKnown) {
            resolve({
              location: { ...lastKnown, ...battery, source: 'last_known' },
              status: 'denied_fallback',
              message: 'Location permission denied. Using last saved location.',
            });
          } else {
            resolve({
              status: 'denied_fallback',
              message: 'Location permission denied. Enable GPS or use SMS fallback.',
            });
          }
          return;
        }

        // Timeout or position unavailable -> fall back to last known location
        if (lastKnown) {
          resolve({
            location: { ...lastKnown, ...battery, source: 'last_known' },
            status: 'timeout_fallback',
            message: 'GPS signal timed out. Using last known location.',
          });
        } else {
          resolve({
            status: 'timeout_fallback',
            message: 'GPS signal timed out and no prior location is saved.',
          });
        }
      },
      {
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 15000,
      },
    );
  });
}

export function triggerHaptic(pattern: number | number[]): void {
  try {
    if ('vibrate' in navigator) {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported environments
  }
}

export function buildClientSideFallbackLinks(params: {
  userName: string;
  phones: string[];
  location?: Omit<LocationPoint, 'timestamp'>;
  trackingUrl?: string;
}): { smsUri: string; whatsappUri: string; text: string } {
  const mapPart = params.location
    ? `https://maps.google.com/?q=${params.location.lat.toFixed(6)},${params.location.lng.toFixed(6)}`
    : 'Location unavailable';
  const trackPart = params.trackingUrl ? ` Live: ${params.trackingUrl}` : '';
  const sourceNote = params.location?.source === 'last_known' ? ' [Last known GPS]' : '';
  const text = `EMERGENCY SOS from ${params.userName}. I need help immediately. Map: ${mapPart}${trackPart}${sourceNote}`;
  const encoded = encodeURIComponent(text);
  const smsUri =
    params.phones.length > 0 ? `sms:${params.phones.join(',')}?body=${encoded}` : `sms:?body=${encoded}`;
  const firstDigits = params.phones[0] ? params.phones[0].replace(/[^\d]/g, '') : '';
  const whatsappUri = firstDigits
    ? `https://wa.me/${firstDigits}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;

  return { smsUri, whatsappUri, text };
}
