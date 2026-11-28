export type SessionType = 'sos' | 'safewalk';
export type SessionStatus = 'active' | 'expired_triggered' | 'safe' | 'cancelled';

export type ReportCategory = 'poor_lighting' | 'harassment' | 'isolated' | 'other';

export interface UserProfile {
  userId: string;
  name: string;
  phone?: string;
  email?: string;
  sosMessageTemplate: string;
  disguiseMode: 'none' | 'calculator' | 'notes';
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
  phone: string; // Normalized +91XXXXXXXXXX
  relation: string;
  priority: number; // 1 = highest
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
  scheduleName?: string;
  lastLocation?: LocationPoint;
  smsSentCount: number;
  createdAt: string;
  updatedAt: string;
  markedSafeAt?: string;
  expiresAt: number; // Unix epoch seconds for DynamoDB TTL
}

export interface AudioEvidenceItem {
  evidenceId: string;
  sessionId: string;
  userId: string;
  s3Key: string;
  chunkIndex: number;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  expiresAt: number;
}

export interface CommunityReport {
  reportId: string;
  userId: string;
  geohash5: string;
  lat: number;
  lng: number;
  category: ReportCategory;
  note?: string;
  createdAt: string;
  expiresAt: number; // 30 days TTL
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
