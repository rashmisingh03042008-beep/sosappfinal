import { getStoredAuth, IS_MOCK_MODE } from './auth';
import { mockBackend } from './mockBackend';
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

export const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(
  /\/+$/,
  '',
);

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export function getAuthHeaders(): Record<string, string> {
  const auth = getStoredAuth();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (auth) {
    headers.Authorization = `Bearer ${auth.token}`;
    if (auth.mode === 'mock') {
      headers['X-Mock-User-Id'] = auth.userId;
    }
  }
  return headers;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...getAuthHeaders(),
      ...(init.headers || {}),
    },
  });

  const text = await res.text();
  const data = text ? JSON.parse(text) : {};

  if (!res.ok) {
    const errObj = data?.error;
    throw new ApiClientError(
      res.status,
      errObj?.code || 'API_ERROR',
      errObj?.message || `Request failed with status ${res.status}`,
    );
  }
  return data as T;
}

const USE_STANDALONE_MOCK = IS_MOCK_MODE && !import.meta.env.VITE_API_URL;

export const api = {
  chatWithAi: (message: string) =>
    USE_STANDALONE_MOCK
      ? Promise.reject(new Error('AI chat requires the local or deployed API'))
      : request<{ reply: string }>('/ai/chat', {
          method: 'POST',
          body: JSON.stringify({ message }),
        }),
  getProfile: () =>
    USE_STANDALONE_MOCK ? mockBackend.getProfile() : request<{ profile: UserProfile }>('/me'),
  updateProfile: (patch: Partial<UserProfile>) =>
    USE_STANDALONE_MOCK
      ? mockBackend.updateProfile(patch)
      : request<{ profile: UserProfile }>('/me', {
          method: 'PUT',
          body: JSON.stringify(patch),
        }),

  listContacts: () =>
    USE_STANDALONE_MOCK
      ? mockBackend.listContacts()
      : request<{ contacts: TrustedContact[] }>('/contacts'),
  createContact: (input: { name: string; phone: string; relation: string }) =>
    USE_STANDALONE_MOCK
      ? mockBackend.createContact(input)
      : request<{ contact: TrustedContact; contacts: TrustedContact[] }>('/contacts', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
  updateContact: (contactId: string, input: { name?: string; phone?: string; relation?: string }) =>
    USE_STANDALONE_MOCK
      ? mockBackend.updateContact(contactId, input)
      : request<{ contact: TrustedContact; contacts: TrustedContact[] }>(`/contacts/${contactId}`, {
          method: 'PUT',
          body: JSON.stringify(input),
        }),
  deleteContact: (contactId: string) =>
    USE_STANDALONE_MOCK
      ? mockBackend.deleteContact(contactId)
      : request<{ contacts: TrustedContact[] }>(`/contacts/${contactId}`, {
          method: 'DELETE',
        }),
  reorderContacts: (orderedIds: string[]) =>
    USE_STANDALONE_MOCK
      ? mockBackend.reorderContacts(orderedIds)
      : request<{ contacts: TrustedContact[] }>('/contacts/reorder', {
          method: 'PUT',
          body: JSON.stringify({ orderedIds }),
        }),

  triggerSos: (payload: {
    clientRequestId: string;
    location?: Omit<LocationPoint, 'timestamp'>;
    triggeredVia: 'button' | 'shake' | 'shortcut';
  }) =>
    USE_STANDALONE_MOCK
      ? mockBackend.triggerSos(payload)
      : request<SosResponse>('/sos/trigger', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  startSafeWalk: (payload: {
    durationMinutes: number;
    destinationNote?: string;
    location?: Omit<LocationPoint, 'timestamp'>;
  }) =>
    USE_STANDALONE_MOCK
      ? mockBackend.startSafeWalk(payload)
      : request<{ session: SafetySession; trackingUrl: string }>('/safewalk/start', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  extendSafeWalk: (sessionId: string, addMinutes: number) =>
    USE_STANDALONE_MOCK
      ? mockBackend.extendSafeWalk(sessionId, addMinutes)
      : request<{ session: SafetySession }>(`/safewalk/${sessionId}/extend`, {
          method: 'POST',
          body: JSON.stringify({ addMinutes }),
        }),

  getActiveSession: () =>
    USE_STANDALONE_MOCK
      ? mockBackend.getActiveSession()
      : request<{
          session: SafetySession | null;
          trackingUrl: string | null;
          smsDispatches: SmsDispatchRecord[];
        }>('/sessions/active'),

  postSessionLocation: (sessionId: string, point: Omit<LocationPoint, 'timestamp'>) =>
    USE_STANDALONE_MOCK
      ? mockBackend.postSessionLocation(sessionId, point)
      : request<{ session: SafetySession; point: LocationPoint }>(`/sessions/${sessionId}/location`, {
          method: 'POST',
          body: JSON.stringify(point),
        }),

  markSafe: (sessionId: string) =>
    USE_STANDALONE_MOCK
      ? mockBackend.markSafe(sessionId)
      : request<{ session: SafetySession }>(`/sessions/${sessionId}/safe`, {
          method: 'POST',
          body: JSON.stringify({}),
        }),

  getNearbyHelp: (lat: number, lng: number, type: 'all' | 'police' | 'hospital' = 'all') =>
    USE_STANDALONE_MOCK
      ? mockBackend.getNearbyHelp(lat, lng, type)
      : request<{ places: NearbyPlace[]; source: 'amazon_location' | 'mock' }>(
          `/nearby?lat=${lat}&lng=${lng}&type=${type}`,
        ),

  getCommunityReports: (lat: number, lng: number, radiusKm = 6) =>
    USE_STANDALONE_MOCK
      ? mockBackend.getCommunityReports(lat, lng, radiusKm)
      : request<{
          clusters: CommunityCluster[];
          pendingSingleCount: number;
          minimumThreshold: number;
          decayDays: number;
        }>(`/reports?lat=${lat}&lng=${lng}&radiusKm=${radiusKm}`),

  createCommunityReport: (payload: {
    lat: number;
    lng: number;
    category: ReportCategory;
    note?: string;
  }) =>
    USE_STANDALONE_MOCK
      ? mockBackend.createCommunityReport(payload)
      : request<{
          published: boolean;
          cellReportCount: number;
          minimumThreshold: number;
        }>('/reports', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  presignAudioEvidence: (
    sessionId: string,
    payload: { chunkIndex: number; mimeType: string; sizeBytes: number },
  ) =>
    USE_STANDALONE_MOCK
      ? mockBackend.presignAudioEvidence(sessionId, payload)
      : request<{
          evidence: { evidenceId: string; chunkIndex: number };
          uploadUrl: string;
          encryption: string;
        }>(`/sessions/${sessionId}/evidence/presign`, {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  // Public contact tracking endpoint (no auth header needed)
  getPublicTracking: async (token: string): Promise<{ tracking: PublicTrackingData }> => {
    if (USE_STANDALONE_MOCK) {
      return mockBackend.getPublicTracking(token);
    }
    const res = await fetch(`${API_BASE_URL}/track/${encodeURIComponent(token)}`);
    const data = await res.json();
    if (!res.ok) {
      throw new ApiClientError(
        res.status,
        data?.error?.code || 'NOT_FOUND',
        data?.error?.message || 'Tracking link unavailable',
      );
    }
    return data as { tracking: PublicTrackingData };
  },
};
