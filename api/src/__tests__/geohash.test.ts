import { describe, expect, it } from 'vitest';
import {
  computeReportDecayWeight,
  decodeGeohashBounds,
  distanceMeters,
  encodeGeohash,
  getGeohashNeighborhood,
} from '../lib/geohash.js';

describe('Geohash & proximity utilities', () => {
  it('encodes and decodes Bengaluru coordinates accurately', () => {
    const gh = encodeGeohash(12.9716, 77.5946, 5);
    expect(gh).toHaveLength(5);
    expect(gh).toBe('tdr1v');
    const bounds = decodeGeohashBounds(gh);
    expect(bounds.centerLat).toBeCloseTo(12.97, 1);
    expect(bounds.centerLng).toBeCloseTo(77.59, 1);
  });

  it('returns up to 9 distinct neighborhood cells', () => {
    const cells = getGeohashNeighborhood(12.9716, 77.5946, 5);
    expect(cells.length).toBeGreaterThanOrEqual(8);
    expect(cells).toContain('tdr1v');
  });

  it('computes Haversine distance accurately', () => {
    // ~1.11km per 0.01 deg latitude
    const d = distanceMeters(12.97, 77.59, 12.98, 77.59);
    expect(d).toBeGreaterThan(1050);
    expect(d).toBeLessThan(1150);
  });

  it('applies 30-day decay weight to community reports', () => {
    const now = Date.UTC(2026, 10, 27, 12, 0, 0);
    const fresh = new Date(now).toISOString();
    const fifteenDaysAgo = new Date(now - 15 * 24 * 3600 * 1000).toISOString();
    const thirtyOneDaysAgo = new Date(now - 31 * 24 * 3600 * 1000).toISOString();

    expect(computeReportDecayWeight(fresh, now)).toBe(1);
    expect(computeReportDecayWeight(fifteenDaysAgo, now)).toBeCloseTo(0.5, 2);
    expect(computeReportDecayWeight(thirtyOneDaysAgo, now)).toBe(0);
  });
});
