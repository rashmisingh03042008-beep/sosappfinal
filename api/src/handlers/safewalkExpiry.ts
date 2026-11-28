import { sendEmergencySmsBatch } from '../lib/awsClients.js';
import { logger } from '../lib/logger.js';
import { buildSosMessage, buildTrackingUrl } from '../lib/messages.js';
import { getDataStore } from '../lib/store.js';

export interface SafeWalkExpiryEvent {
  sessionId: string;
  userId: string;
}

export async function processSafeWalkExpiry(sessionId: string, userId: string): Promise<{
  triggered: boolean;
  reason: string;
  contactsNotified: number;
}> {
  const store = getDataStore();
  const session = await store.getSession(sessionId);

  if (!session) {
    logger.warn('Safe Walk expiry skipped: session missing', {
      action: 'safewalk_expiry_skip',
      sessionId,
      userId,
    });
    return { triggered: false, reason: 'session_not_found', contactsNotified: 0 };
  }

  // Only fire if user has NOT marked safe or cancelled
  if (session.status !== 'active') {
    logger.info('Safe Walk expiry skipped: user already safe or resolved', {
      action: 'safewalk_expiry_noop',
      sessionId,
      status: session.status,
    });
    return { triggered: false, reason: `already_${session.status}`, contactsNotified: 0 };
  }

  const [profile, contacts] = await Promise.all([
    store.getProfile(userId),
    store.listContacts(userId),
  ]);

  const baseUrl = process.env.PUBLIC_TRACKING_BASE_URL || 'http://localhost:5173';
  const trackingUrl = buildTrackingUrl(baseUrl, session.token);

  const message = buildSosMessage({
    userName: profile.name,
    location: session.lastLocation,
    trackingUrl,
    reason: 'safewalk_expired',
    destinationNote: session.destinationNote,
  });

  const dispatches = await sendEmergencySmsBatch(session.sessionId, contacts, message);
  const sentCount = dispatches.filter((d) => d.status === 'sent').length;

  await store.saveSession({
    ...session,
    status: 'expired_triggered',
    smsSentCount: session.smsSentCount + sentCount,
    updatedAt: new Date().toISOString(),
  });

  logger.warn('Safe Walk expired without check-in: emergency alerts sent', {
    action: 'safewalk_expiry_triggered',
    sessionId,
    userId,
    contactsNotified: sentCount,
  });

  return { triggered: true, reason: 'expired', contactsNotified: sentCount };
}

export async function handler(event: SafeWalkExpiryEvent) {
  return processSafeWalkExpiry(event.sessionId, event.userId);
}
