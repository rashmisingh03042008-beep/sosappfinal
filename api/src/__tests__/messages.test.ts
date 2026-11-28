import { describe, expect, it } from 'vitest';
import {
  buildMarkedSafeMessage,
  buildSmsFallbackUri,
  buildSosMessage,
  buildTrackingUrl,
  buildWhatsAppFallbackUri,
} from '../lib/messages.js';

describe('Message builder', () => {
  it('builds SOS message with Google Maps and tracking link', () => {
    const trackUrl = buildTrackingUrl('https://kavach.app', 'abc123');
    const msg = buildSosMessage({
      userName: 'Ananya',
      location: {
        lat: 12.9716,
        lng: 77.5946,
        batteryPct: 42,
        source: 'gps',
        timestamp: '2026-11-27T10:00:00Z',
      },
      trackingUrl: trackUrl,
      reason: 'sos',
    });

    expect(msg).toContain('Ananya');
    expect(msg).toContain('https://kavach.app/track/abc123');
    expect(msg).toContain('https://maps.google.com/?q=12.971600,77.594600');
  });

  it('annotates last_known GPS source when live GPS timed out', () => {
    const msg = buildSosMessage({
      userName: 'Ananya',
      location: {
        lat: 12.9716,
        lng: 77.5946,
        source: 'last_known',
        timestamp: '2026-11-27T09:50:00Z',
      },
      trackingUrl: 'https://kavach.app/track/xyz',
      reason: 'sos',
    });

    expect(msg).toContain('[Last known GPS]');
  });

  it('builds Safe Walk expiry alert with destination note', () => {
    const msg = buildSosMessage({
      userName: 'Ananya',
      location: {
        lat: 28.6139,
        lng: 77.209,
        batteryPct: 18,
        source: 'gps',
        timestamp: '2026-11-27T10:00:00Z',
      },
      trackingUrl: 'https://kavach.app/track/sw1',
      reason: 'safewalk_expired',
      destinationNote: 'Indiranagar Metro to Home',
    });

    expect(msg).toContain('SAFE WALK ALERT');
    expect(msg).toContain('Indiranagar Metro to Home');
    expect(msg).toContain('(Battery 18%)');
  });

  it('builds sms: and wa.me fallback URIs cleanly', () => {
    const smsUri = buildSmsFallbackUri(['+919876543210', '+919811122233'], 'Help me');
    const waUri = buildWhatsAppFallbackUri('+919876543210', 'Help me');
    const safeMsg = buildMarkedSafeMessage('Ananya');

    expect(smsUri).toBe('sms:+919876543210,+919811122233?body=Help%20me');
    expect(waUri).toBe('https://wa.me/919876543210?text=Help%20me');
    expect(safeMsg).toContain('SAFE');
  });
});
