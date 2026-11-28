const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

/**
 * Encodes latitude and longitude into a base32 geohash string.
 * Precision 5 corresponds to ~4.9km x 4.9km cells, ideal for community safety clustering.
 */
export function encodeGeohash(lat: number, lng: number, precision = 5): string {
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new Error('Coordinates out of range');
  }
  let idx = 0;
  let bit = 0;
  let evenBit = true;
  let geohash = '';

  let latMin = -90;
  let latMax = 90;
  let lngMin = -180;
  let lngMax = 180;

  while (geohash.length < precision) {
    if (evenBit) {
      const lngMid = (lngMin + lngMax) / 2;
      if (lng >= lngMid) {
        idx = idx * 2 + 1;
        lngMin = lngMid;
      } else {
        idx = idx * 2;
        lngMax = lngMid;
      }
    } else {
      const latMid = (latMin + latMax) / 2;
      if (lat >= latMid) {
        idx = idx * 2 + 1;
        latMin = latMid;
      } else {
        idx = idx * 2;
        latMax = latMid;
      }
    }
    evenBit = !evenBit;

    if (++bit === 5) {
      geohash += BASE32.charAt(idx);
      bit = 0;
      idx = 0;
    }
  }

  return geohash;
}

export function decodeGeohashBounds(geohash: string): {
  latMin: number;
  latMax: number;
  lngMin: number;
  lngMax: number;
  centerLat: number;
  centerLng: number;
} {
  let evenBit = true;
  let latMin = -90;
  let latMax = 90;
  let lngMin = -180;
  let lngMax = 180;

  for (const ch of geohash.toLowerCase()) {
    const idx = BASE32.indexOf(ch);
    if (idx === -1) throw new Error(`Invalid geohash character: ${ch}`);

    for (let n = 4; n >= 0; n--) {
      const bitN = (idx >> n) & 1;
      if (evenBit) {
        const lngMid = (lngMin + lngMax) / 2;
        if (bitN === 1) lngMin = lngMid;
        else lngMax = lngMid;
      } else {
        const latMid = (latMin + latMax) / 2;
        if (bitN === 1) latMin = latMid;
        else latMax = latMid;
      }
      evenBit = !evenBit;
    }
  }

  return {
    latMin,
    latMax,
    lngMin,
    lngMax,
    centerLat: (latMin + latMax) / 2,
    centerLng: (lngMin + lngMax) / 2,
  };
}

/**
 * Returns the target geohash and its 8 adjacent neighbor cells for boundary-safe proximity queries.
 */
export function getGeohashNeighborhood(lat: number, lng: number, precision = 5): string[] {
  const centerHash = encodeGeohash(lat, lng, precision);
  const bounds = decodeGeohashBounds(centerHash);
  const latDelta = bounds.latMax - bounds.latMin;
  const lngDelta = bounds.lngMax - bounds.lngMin;

  const set = new Set<string>([centerHash]);
  for (const dLat of [-latDelta, 0, latDelta]) {
    for (const dLng of [-lngDelta, 0, lngDelta]) {
      const nLat = Math.max(-89.999, Math.min(89.999, bounds.centerLat + dLat));
      let nLng = bounds.centerLng + dLng;
      if (nLng > 180) nLng -= 360;
      if (nLng < -180) nLng += 360;
      set.add(encodeGeohash(nLat, nLng, precision));
    }
  }
  return Array.from(set);
}

/**
 * Haversine distance in meters between two WGS84 coordinates.
 */
export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Computes recency weight in [0, 1] over a 30-day decay window.
 */
export function computeReportDecayWeight(createdAtIso: string, nowMs = Date.now(), maxAgeDays = 30): number {
  const createdMs = new Date(createdAtIso).getTime();
  if (Number.isNaN(createdMs)) return 0;
  const ageDays = Math.max(0, (nowMs - createdMs) / (1000 * 60 * 60 * 24));
  if (ageDays >= maxAgeDays) return 0;
  // Smooth decay: fresh report = 1.0, 15 days = 0.5, 30 days = 0.0
  return Number((1 - ageDays / maxAgeDays).toFixed(4));
}
