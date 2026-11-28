import { getStoredAuth } from './auth';
import type {
  CommunityCluster,
  LocationPoint,
  NearbyPlace,
  PublicTrackingData,
  ReportCategory,
  SafetySession,
  SmsDispatchRecord,
  SosResponse,
  TrustedContact,
  UserProfile,
} from '../types';

const DB_KEY = 'kavach_local_db_v1';

interface StoredReport {
  id: string;
  lat: number;
  lng: number;
  category: ReportCategory;
  note?: string;
  createdAt: string;
}

interface LocalDb {
  profiles: Record<string, UserProfile>;
  contacts: Record<string, TrustedContact[]>;
  sessions: Record<string, SafetySession[]>;
  trails: Record<string, LocationPoint[]>;
  dispatches: Record<string, SmsDispatchRecord[]>;
  reports: StoredReport[];
}

function loadDb(): LocalDb {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      return JSON.parse(raw) as LocalDb;
    }
  } catch {
    // ignore corrupted storage
  }
  return {
    profiles: {},
    contacts: {},
    sessions: {},
    trails: {},
    dispatches: {},
    reports: [],
  };
}

function saveDb(db: LocalDb): void {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch {
    // ignore storage quota errors
  }
}

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

function getCurrentUserId(): string {
  return getStoredAuth()?.userId || 'demo_user';
}

function ensureUserSeeded(db: LocalDb, userId: string, identifier?: string, name?: string): void {
  const now = new Date().toISOString();
  if (!db.profiles[userId]) {
    const isDemo = userId === 'user_ananya_demo' || identifier === 'ananya@kavach.local';
    db.profiles[userId] = {
      userId,
      name: name || (isDemo ? 'Ananya Sharma' : 'Kavach User'),
      email: identifier?.includes('@') ? identifier : undefined,
      phone: identifier && !identifier.includes('@') ? identifier : undefined,
      sosMessageTemplate:
        'URGENT: {name} triggered an emergency SOS. Live location: {mapUrl} | Track live: {trackUrl}',
      disguiseMode: 'none',
      disguisePin: '2580',
      shakeToSos: false,
      darkMode: false,
      onboardingComplete: isDemo,
      createdAt: now,
      updatedAt: now,
    };
  }

  if (!db.contacts[userId]) {
    const isDemo = userId === 'user_ananya_demo' || identifier === 'ananya@kavach.local';
    db.contacts[userId] = isDemo
      ? [
          {
            contactId: 'c_demo_1',
            userId,
            name: 'Meera Sharma',
            phone: '+919876543210',
            relation: 'Mother',
            priority: 1,
            createdAt: now,
            updatedAt: now,
          },
          {
            contactId: 'c_demo_2',
            userId,
            name: 'Kavya Patel',
            phone: '+919811223344',
            relation: 'Sister',
            priority: 2,
            createdAt: now,
            updatedAt: now,
          },
          {
            contactId: 'c_demo_3',
            userId,
            name: 'Riya Nair',
            phone: '+919822334455',
            relation: 'Roommate',
            priority: 3,
            createdAt: now,
            updatedAt: now,
          },
        ]
      : [];
  }

  if (!db.sessions[userId]) {
    db.sessions[userId] = [];
  }
}

export function seedMockUser(userId: string, identifier: string, name?: string): void {
  const db = loadDb();
  ensureUserSeeded(db, userId, identifier, name);
  saveDb(db);
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function broadcastTrack(token: string): void {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(`track-${token}`);
      ch.postMessage({ type: 'update', token, ts: Date.now() });
      ch.close();
    }
  } catch {
    // ignore
  }
}

function buildTrackingUrl(token: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin?.startsWith('http')
      ? window.location.origin
      : 'https://kavach.app';
  return `${origin}/track/${token}`;
}

function buildAlertMessage(
  template: string,
  userName: string,
  location: LocationPoint | undefined,
  trackingUrl: string,
): { body: string; smsUri: string; whatsappUri: string } {
  const mapUrl = location
    ? `https://maps.google.com/?q=${location.lat.toFixed(6)},${location.lng.toFixed(6)}`
    : 'Location unavailable';
  const body = (template || 'URGENT: {name} needs help. {mapUrl} {trackUrl}')
    .replace(/\{name\}/g, userName)
    .replace(/\{mapUrl\}/g, mapUrl)
    .replace(/\{trackUrl\}/g, trackingUrl);

  return { body, smsUri: '', whatsappUri: '' };
}

export const mockBackend = {
  async getProfile(): Promise<{ profile: UserProfile }> {
    const db = loadDb();
    const userId = getCurrentUserId();
    ensureUserSeeded(db, userId, getStoredAuth()?.identifier);
    saveDb(db);
    return { profile: db.profiles[userId] };
  },

  async updateProfile(patch: Partial<UserProfile>): Promise<{ profile: UserProfile }> {
    const db = loadDb();
    const userId = getCurrentUserId();
    ensureUserSeeded(db, userId, getStoredAuth()?.identifier);
    db.profiles[userId] = {
      ...db.profiles[userId],
      ...patch,
      userId,
      updatedAt: new Date().toISOString(),
    };
    saveDb(db);
    return { profile: db.profiles[userId] };
  },

  async listContacts(): Promise<{ contacts: TrustedContact[] }> {
    const db = loadDb();
    const userId = getCurrentUserId();
    ensureUserSeeded(db, userId, getStoredAuth()?.identifier);
    saveDb(db);
    return { contacts: [...db.contacts[userId]].sort((a, b) => a.priority - b.priority) };
  },

  async createContact(input: {
    name: string;
    phone: string;
    relation: string;
  }): Promise<{ contact: TrustedContact; contacts: TrustedContact[] }> {
    const db = loadDb();
    const userId = getCurrentUserId();
    ensureUserSeeded(db, userId);
    const now = new Date().toISOString();
    const list = db.contacts[userId];
    const contact: TrustedContact = {
      contactId: uid('c'),
      userId,
      name: input.name,
      phone: input.phone,
      relation: input.relation,
      priority: list.length + 1,
      createdAt: now,
      updatedAt: now,
    };
    list.push(contact);
    saveDb(db);
    return { contact, contacts: [...list].sort((a, b) => a.priority - b.priority) };
  },

  async updateContact(
    contactId: string,
    input: { name?: string; phone?: string; relation?: string },
  ): Promise<{ contact: TrustedContact; contacts: TrustedContact[] }> {
    const db = loadDb();
    const userId = getCurrentUserId();
    ensureUserSeeded(db, userId);
    const list = db.contacts[userId];
    const idx = list.findIndex((c) => c.contactId === contactId);
    if (idx === -1) throw new Error('Contact not found');
    list[idx] = {
      ...list[idx],
      ...input,
      updatedAt: new Date().toISOString(),
    };
    saveDb(db);
    return { contact: list[idx], contacts: [...list].sort((a, b) => a.priority - b.priority) };
  },

  async deleteContact(contactId: string): Promise<{ contacts: TrustedContact[] }> {
    const db = loadDb();
    const userId = getCurrentUserId();
    ensureUserSeeded(db, userId);
    db.contacts[userId] = db.contacts[userId]
      .filter((c) => c.contactId !== contactId)
      .map((c, idx) => ({ ...c, priority: idx + 1 }));
    saveDb(db);
    return { contacts: db.contacts[userId] };
  },

  async reorderContacts(orderedIds: string[]): Promise<{ contacts: TrustedContact[] }> {
    const db = loadDb();
    const userId = getCurrentUserId();
    ensureUserSeeded(db, userId);
    const byId = new Map(db.contacts[userId].map((c) => [c.contactId, c]));
    const reordered: TrustedContact[] = [];
    orderedIds.forEach((id, idx) => {
      const c = byId.get(id);
      if (c) reordered.push({ ...c, priority: idx + 1 });
    });
    db.contacts[userId].forEach((c) => {
      if (!orderedIds.includes(c.contactId)) {
        reordered.push({ ...c, priority: reordered.length + 1 });
      }
    });
    db.contacts[userId] = reordered;
    saveDb(db);
    return { contacts: reordered };
  },

  async triggerSos(payload: {
    clientRequestId: string;
    location?: Omit<LocationPoint, 'timestamp'>;
    triggeredVia: 'button' | 'shake' | 'shortcut';
  }): Promise<SosResponse> {
    const db = loadDb();
    const userId = getCurrentUserId();
    ensureUserSeeded(db, userId);
    const profile = db.profiles[userId];
    const contacts = db.contacts[userId];
    const now = new Date().toISOString();

    const existing = db.sessions[userId].find(
      (s) => s.clientRequestId === payload.clientRequestId && s.status === 'active',
    );
    const loc: LocationPoint | undefined = payload.location
      ? { ...payload.location, timestamp: now }
      : undefined;

    if (existing) {
      const trackingUrl = buildTrackingUrl(existing.token);
      const dispatches = db.dispatches[existing.sessionId] || [];
      const phones = contacts.map((c) => c.phone).join(',');
      const msg = buildAlertMessage(profile.sosMessageTemplate, profile.name, loc, trackingUrl);
      return {
        session: existing,
        trackingUrl,
        messageBody: msg.body,
        smsDispatches: dispatches,
        fallbacks: {
          smsUri: `sms:${phones}?body=${encodeURIComponent(msg.body)}`,
          whatsappUri: `https://wa.me/?text=${encodeURIComponent(msg.body)}`,
        },
        deduplicated: true,
      };
    }

    const token = uid('trk');
    const session: SafetySession = {
      sessionId: uid('sos'),
      userId,
      userName: profile.name,
      type: 'sos',
      status: 'active',
      token,
      clientRequestId: payload.clientRequestId,
      extendedCount: 0,
      lastLocation: loc,
      smsSentCount: contacts.length,
      createdAt: now,
      updatedAt: now,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
    };

    db.sessions[userId].unshift(session);
    db.trails[session.sessionId] = loc ? [loc] : [];

    const trackingUrl = buildTrackingUrl(token);
    const msg = buildAlertMessage(profile.sosMessageTemplate, profile.name, loc, trackingUrl);
    const dispatches: SmsDispatchRecord[] = contacts.map((c) => ({
      id: uid('sms'),
      sessionId: session.sessionId,
      to: c.phone,
      contactName: c.name,
      body: msg.body,
      provider: 'mock',
      status: 'sent',
      sentAt: now,
    }));
    db.dispatches[session.sessionId] = dispatches;
    saveDb(db);
    broadcastTrack(token);

    const phones = contacts.map((c) => c.phone).join(',');
    return {
      session,
      trackingUrl,
      messageBody: msg.body,
      smsDispatches: dispatches,
      fallbacks: {
        smsUri: `sms:${phones}?body=${encodeURIComponent(msg.body)}`,
        whatsappUri: `https://wa.me/?text=${encodeURIComponent(msg.body)}`,
      },
      deduplicated: false,
    };
  },

  async startSafeWalk(payload: {
    durationMinutes: number;
    destinationNote?: string;
    location?: Omit<LocationPoint, 'timestamp'>;
  }): Promise<{ session: SafetySession; trackingUrl: string }> {
    const db = loadDb();
    const userId = getCurrentUserId();
    ensureUserSeeded(db, userId);
    const profile = db.profiles[userId];
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const endIso = new Date(nowMs + payload.durationMinutes * 60_000).toISOString();
    const loc: LocationPoint | undefined = payload.location
      ? { ...payload.location, timestamp: now }
      : undefined;

    const token = uid('trk');
    const session: SafetySession = {
      sessionId: uid('sw'),
      userId,
      userName: profile.name,
      type: 'safewalk',
      status: 'active',
      token,
      destinationNote: payload.destinationNote,
      scheduledEndAt: endIso,
      extendedCount: 0,
      lastLocation: loc,
      smsSentCount: 0,
      createdAt: now,
      updatedAt: now,
      expiresAt: nowMs + 24 * 60 * 60 * 1000,
    };

    db.sessions[userId].unshift(session);
    db.trails[session.sessionId] = loc ? [loc] : [];
    db.dispatches[session.sessionId] = [];
    saveDb(db);
    broadcastTrack(token);

    return { session, trackingUrl: buildTrackingUrl(token) };
  },

  async extendSafeWalk(sessionId: string, addMinutes: number): Promise<{ session: SafetySession }> {
    const db = loadDb();
    const userId = getCurrentUserId();
    ensureUserSeeded(db, userId);
    const session = db.sessions[userId].find((s) => s.sessionId === sessionId);
    if (!session) throw new Error('Session not found');
    const base = session.scheduledEndAt ? new Date(session.scheduledEndAt).getTime() : Date.now();
    session.scheduledEndAt = new Date(Math.max(base, Date.now()) + addMinutes * 60_000).toISOString();
    session.extendedCount += 1;
    session.updatedAt = new Date().toISOString();
    saveDb(db);
    broadcastTrack(session.token);
    return { session };
  },

  async getActiveSession(): Promise<{
    session: SafetySession | null;
    trackingUrl: string | null;
    smsDispatches: SmsDispatchRecord[];
  }> {
    const db = loadDb();
    const userId = getCurrentUserId();
    ensureUserSeeded(db, userId);
    const active = db.sessions[userId].find(
      (s) => s.status === 'active' || s.status === 'expired_triggered',
    );
    if (!active) {
      return { session: null, trackingUrl: null, smsDispatches: [] };
    }
    if (
      active.type === 'safewalk' &&
      active.status === 'active' &&
      active.scheduledEndAt &&
      Date.now() > new Date(active.scheduledEndAt).getTime()
    ) {
      const now = new Date().toISOString();
      active.status = 'expired_triggered';
      active.updatedAt = now;
      if (!db.dispatches[active.sessionId] || db.dispatches[active.sessionId].length === 0) {
        const profile = db.profiles[userId];
        const contacts = db.contacts[userId] || [];
        const trackingUrl = buildTrackingUrl(active.token);
        const msg = buildAlertMessage(
          profile?.sosMessageTemplate || '',
          profile?.name || 'Kavach User',
          active.lastLocation,
          trackingUrl,
        );
        db.dispatches[active.sessionId] = contacts.map((c) => ({
          id: uid('sms'),
          sessionId: active.sessionId,
          to: c.phone,
          contactName: c.name,
          body: msg.body,
          provider: 'mock',
          status: 'sent',
          sentAt: now,
        }));
        active.smsSentCount = contacts.length;
      }
      saveDb(db);
    }
    return {
      session: active,
      trackingUrl: buildTrackingUrl(active.token),
      smsDispatches: db.dispatches[active.sessionId] || [],
    };
  },

  async postSessionLocation(
    sessionId: string,
    point: Omit<LocationPoint, 'timestamp'>,
  ): Promise<{ session: SafetySession; point: LocationPoint }> {
    const db = loadDb();
    const userId = getCurrentUserId();
    ensureUserSeeded(db, userId);
    const session = db.sessions[userId].find((s) => s.sessionId === sessionId);
    if (!session) throw new Error('Session not found');
    const fullPoint: LocationPoint = { ...point, timestamp: new Date().toISOString() };
    session.lastLocation = fullPoint;
    session.updatedAt = fullPoint.timestamp;
    if (!db.trails[sessionId]) db.trails[sessionId] = [];
    db.trails[sessionId].push(fullPoint);
    if (db.trails[sessionId].length > 100) {
      db.trails[sessionId] = db.trails[sessionId].slice(-100);
    }
    saveDb(db);
    broadcastTrack(session.token);
    return { session, point: fullPoint };
  },

  async markSafe(sessionId: string): Promise<{ session: SafetySession }> {
    const db = loadDb();
    const userId = getCurrentUserId();
    ensureUserSeeded(db, userId);
    const session = db.sessions[userId].find((s) => s.sessionId === sessionId);
    if (!session) throw new Error('Session not found');
    const now = new Date().toISOString();
    session.status = 'safe';
    session.markedSafeAt = now;
    session.updatedAt = now;
    saveDb(db);
    broadcastTrack(session.token);
    return { session };
  },

  async getNearbyHelp(
    lat: number,
    lng: number,
    type: 'all' | 'police' | 'hospital' = 'all',
  ): Promise<{ places: NearbyPlace[]; source: 'amazon_location' | 'mock' }> {
    const samples: Array<Omit<NearbyPlace, 'distanceMeters'>> = [
      {
        id: 'p_1',
        name: 'Local Police Station (Main Sector)',
        category: 'police',
        address: 'Main Civic Road, Sector 1',
        lat: lat + 0.0045,
        lng: lng + 0.0032,
        phone: '112',
      },
      {
        id: 'p_2',
        name: 'Women Help Desk & Police Post',
        category: 'police',
        address: 'Market Square',
        lat: lat - 0.0062,
        lng: lng + 0.0051,
        phone: '1091',
      },
      {
        id: 'h_1',
        name: 'District Civil Hospital (24x7 Emergency)',
        category: 'hospital',
        address: 'Hospital Marg',
        lat: lat + 0.0078,
        lng: lng - 0.0041,
        phone: '108',
      },
      {
        id: 'h_2',
        name: 'City Trauma & Medical Centre',
        category: 'hospital',
        address: 'Station Road',
        lat: lat - 0.005,
        lng: lng - 0.0065,
        phone: '102',
      },
    ];

    const places: NearbyPlace[] = samples
      .filter((s) => type === 'all' || s.category === type)
      .map((s) => ({
        ...s,
        distanceMeters: haversineMeters(lat, lng, s.lat, s.lng),
      }))
      .sort((a, b) => a.distanceMeters - b.distanceMeters);

    return { places, source: 'mock' };
  },

  async getCommunityReports(
    lat: number,
    lng: number,
    radiusKm = 6,
  ): Promise<{
    clusters: CommunityCluster[];
    pendingSingleCount: number;
    minimumThreshold: number;
    decayDays: number;
  }> {
    const db = loadDb();
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const recent = db.reports.filter(
      (r) =>
        new Date(r.createdAt).getTime() >= cutoff &&
        haversineMeters(lat, lng, r.lat, r.lng) <= radiusKm * 1000,
    );

    // Group into ~100m cells (3 decimal places ~ 111m)
    const cells = new Map<string, StoredReport[]>();
    for (const r of recent) {
      const key = `${r.lat.toFixed(3)}_${r.lng.toFixed(3)}`;
      const arr = cells.get(key) || [];
      arr.push(r);
      cells.set(key, arr);
    }

    const clusters: CommunityCluster[] = [];
    let pendingSingleCount = 0;

    for (const [key, items] of cells.entries()) {
      if (items.length < 2) {
        pendingSingleCount += items.length;
        continue;
      }
      const avgLat = items.reduce((s, x) => s + x.lat, 0) / items.length;
      const avgLng = items.reduce((s, x) => s + x.lng, 0) / items.length;
      const latest = items.reduce((a, b) => (a.createdAt > b.createdAt ? a : b));
      clusters.push({
        geohash5: key,
        centerLat: avgLat,
        centerLng: avgLng,
        count: items.length,
        weightedScore: items.length,
        dominantCategory: latest.category,
        latestReportAt: latest.createdAt,
        notes: items
          .filter((i) => i.note)
          .map((i) => ({ category: i.category, note: i.note || '', createdAt: i.createdAt })),
      });
    }

    return {
      clusters,
      pendingSingleCount,
      minimumThreshold: 2,
      decayDays: 30,
    };
  },

  async createCommunityReport(payload: {
    lat: number;
    lng: number;
    category: ReportCategory;
    note?: string;
  }): Promise<{ published: boolean; cellReportCount: number; minimumThreshold: number }> {
    const db = loadDb();
    const oneHourAgo = Date.now() - 60 * 60 * 1000;
    const recentCount = db.reports.filter((r) => new Date(r.createdAt).getTime() >= oneHourAgo).length;
    if (recentCount >= 5) {
      throw new Error('Rate limit reached: maximum 5 community reports per hour.');
    }

    const entry: StoredReport = {
      id: uid('rep'),
      lat: payload.lat,
      lng: payload.lng,
      category: payload.category,
      note: payload.note,
      createdAt: new Date().toISOString(),
    };
    db.reports.push(entry);
    saveDb(db);

    const key = `${payload.lat.toFixed(3)}_${payload.lng.toFixed(3)}`;
    const cellReportCount = db.reports.filter(
      (r) => `${r.lat.toFixed(3)}_${r.lng.toFixed(3)}` === key,
    ).length;

    return {
      published: cellReportCount >= 2,
      cellReportCount,
      minimumThreshold: 2,
    };
  },

  async presignAudioEvidence(
    _sessionId: string,
    payload: { chunkIndex: number; mimeType: string; sizeBytes: number },
  ): Promise<{
    evidence: { evidenceId: string; chunkIndex: number };
    uploadUrl: string;
    encryption: string;
  }> {
    return {
      evidence: { evidenceId: uid('aud'), chunkIndex: payload.chunkIndex },
      uploadUrl: 'mock://local-evidence-stored',
      encryption: 'AES-256-GCM',
    };
  },

  async getPublicTracking(token: string): Promise<{ tracking: PublicTrackingData }> {
    const db = loadDb();
    for (const userSessions of Object.values(db.sessions)) {
      const found = userSessions.find((s) => s.token === token);
      if (found) {
        return {
          tracking: {
            sessionId: found.sessionId,
            userName: found.userName,
            type: found.type,
            status: found.status,
            destinationNote: found.destinationNote,
            scheduledEndAt: found.scheduledEndAt,
            lastLocation: found.lastLocation || null,
            markedSafeAt: found.markedSafeAt || null,
            updatedAt: found.updatedAt,
            expiresAt: new Date(found.expiresAt).toISOString(),
            trail: db.trails[found.sessionId] || [],
            audioClips: [],
          },
        };
      }
    }
    throw new Error('Tracking link not found or expired');
  },
};
