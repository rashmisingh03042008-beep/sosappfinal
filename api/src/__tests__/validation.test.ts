import { describe, expect, it } from 'vitest';
import {
  contactCreateSchema,
  normalizeIndianPhone,
  reportCreateSchema,
  sosTriggerSchema,
} from '../lib/validation.js';

describe('Validation & India +91 phone normalization', () => {
  it('normalizes valid Indian mobile formats to +91XXXXXXXXXX', () => {
    expect(normalizeIndianPhone('9876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('+91 98765-43210')).toBe('+919876543210');
    expect(normalizeIndianPhone('09876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('919876543210')).toBe('+919876543210');
  });

  it('rejects invalid phone numbers', () => {
    expect(() => normalizeIndianPhone('1234567890')).toThrow();
    expect(() => normalizeIndianPhone('+14155551234')).toThrow();
    expect(() => normalizeIndianPhone('98765')).toThrow();
  });

  it('validates trusted contact create schema', () => {
    const parsed = contactCreateSchema.parse({
      name: 'Meera Sharma',
      phone: '98111 22233',
      relation: 'Mother',
    });
    expect(parsed.phone).toBe('+919811122233');
  });

  it('validates SOS trigger payload and rejects malformed coordinates', () => {
    const okPayload = sosTriggerSchema.parse({
      clientRequestId: 'sos-req-123456',
      location: { lat: 12.97, lng: 77.59, batteryPct: 80, source: 'gps' },
    });
    expect(okPayload.triggeredVia).toBe('button');

    expect(() =>
      reportCreateSchema.parse({
        lat: 120,
        lng: 77.59,
        category: 'poor_lighting',
      }),
    ).toThrow();
  });
});
