export type SessionType = 'sos' | 'safewalk';
export type SessionStatus = 'active' | 'expired_triggered' | 'safe' | 'cancelled';
export type ReportCategory = 'poor_lighting' | 'harassment' | 'isolated' | 'other';
export type DisguiseMode = 'none' | 'calculator' | 'notes';

export interface UserProfile {
  userId: string;
  name: string;
  phone?: string;
  email?: string;
  sosMessageTemplate: string;
  disguiseMode: DisguiseMode;
  disguisePin: string;
  shakeToSos: boolean;
  darkMode: boolean;
  onboardingComplete: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TrustedContact {
  contactId: string;
  userId: string;
  name: string;
  phone: string;
  relation: string;
  priority: number;
  createdAt: string;
  updatedAt: string;
}

export interface LocationPoint {
  lat: number;
  lng: number;
  accuracy?: number;
  batteryPct?: number;
  charging?: boolean;
  source: 'gps' | 'last_known' | 'manual';
  timestamp: string;
}

export interface SafetySession {
  sessionId: string;
  userId: string;
  userName: string;
  type: SessionType;
  status: SessionStatus;
  token: string;
  clientRequestId?: string;
  destinationNote?: string;
  scheduledEndAt?: string;
  extendedCount: number;
  lastLocation?: LocationPoint;
  smsSentCount: number;
  createdAt: string;
  updatedAt: string;
  markedSafeAt?: string;
  expiresAt: number;
}

export interface SmsDispatchRecord {
  id: string;
  sessionId: string;
  to: string;
  contactName: string;
  body: string;
  provider: 'sns' | 'mock';
  status: 'sent' | 'failed';
  sentAt: string;
}

export interface SosResponse {
  session: SafetySession;
  trackingUrl: string;
  messageBody: string;
  smsDispatches: SmsDispatchRecord[];
  fallbacks: {
    smsUri: string;
    whatsappUri: string;
  };
  deduplicated: boolean;
}

export interface NearbyPlace {
  id: string;
  name: string;
  category: 'police' | 'hospital';
  address: string;
  lat: number;
  lng: number;
  distanceMeters: number;
  phone?: string;
}

export interface CommunityCluster {
  geohash5: string;
  centerLat: number;
  centerLng: number;
  count: number;
  weightedScore: number;
  dominantCategory: ReportCategory;
  latestReportAt: string;
  notes: Array<{ category: ReportCategory; note: string; createdAt: string }>;
}

export interface PublicTrackingData {
  sessionId: string;
  userName: string;
  type: SessionType;
  status: SessionStatus;
  destinationNote?: string;
  scheduledEndAt?: string;
  lastLocation: LocationPoint | null;
  markedSafeAt: string | null;
  updatedAt: string;
  expiresAt: string;
  trail: LocationPoint[];
  audioClips: Array<{
    evidenceId: string;
    chunkIndex: number;
    mimeType: string;
    createdAt: string;
    downloadUrl: string;
  }>;
}
