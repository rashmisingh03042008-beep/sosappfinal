import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import crypto from 'node:crypto';
import { cancelSafeWalkExpiry, sendEmergencySmsBatch } from '../lib/awsClients.js';
import { AppError, created, handleError, ok, parseJsonBody, requireUserId } from '../lib/http.js';
import { logger } from '../lib/logger.js';
import {
  buildSmsFallbackUri,
  buildSosMessage,
  buildTrackingUrl,
  buildWhatsAppFallbackUri,
} from '../lib/messages.js';
import { getDataStore } from '../lib/store.js';
import { computeSessionTtlEpochSeconds } from '../lib/timer.js';
import { sosTriggerSchema } from '../lib/validation.js';
import type { LocationPoint, SafetySession } from '../types.js';

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  try {
    const userId = requireUserId(event);
    const store = getDataStore();
    const parsed = sosTriggerSchema.parse(parseJsonBody(event));

    // 1. Idempotency check (client-generated ID prevents duplicate alerts on retries)
    const cached = await store.getIdempotentResponse<Record<string, unknown>>(
      userId,
      parsed.clientRequestId,
    );
    if (cached) {
      logger.info('Idempotent SOS replay returned', {
        action: 'sos_idempotent_hit',
        userId,
        clientRequestId: parsed.clientRequestId,
      });
      return ok({ ...cached, deduplicated: true });
    }

    // 2. Rate limiting (max 5 distinct SOS triggers per 5 minutes)
    const rate = await store.checkAndIncrementRateLimit(userId, 'sos_trigger', 5, 300);
    if (!rate.allowed) {
      throw new AppError(
        429,
        'RATE_LIMITED',
        `Too many SOS triggers. Please wait ${rate.retryAfterSeconds}s or use active session tracking.`,
        { retryAfterSeconds: rate.retryAfterSeconds },
      );
    }

    const [profile, contacts, activeSession] = await Promise.all([
      store.getProfile(userId),
      store.listContacts(userId),
      store.getActiveSessionForUser(userId),
    ]);

    const now = new Date();
    const nowIso = now.toISOString();
    const expiresAt = computeSessionTtlEpochSeconds(now.getTime());

    const locationPoint: LocationPoint | undefined = parsed.location
      ? {
          lat: parsed.location.lat,
          lng: parsed.location.lng,
          accuracy: parsed.location.accuracy,
          batteryPct: parsed.location.batteryPct,
          charging: parsed.location.charging,
          source: parsed.location.source,
          timestamp: nowIso,
        }
      : activeSession?.lastLocation;

    // If user had an active Safe Walk, escalate it to SOS and cancel pending expiry timer
    let session: SafetySession;
    if (activeSession) {
      await cancelSafeWalkExpiry(activeSession.scheduleName);
      session = {
        ...activeSession,
        type: 'sos',
        status: 'active',
        clientRequestId: parsed.clientRequestId,
        lastLocation: locationPoint ?? activeSession.lastLocation,
        updatedAt: nowIso,
        expiresAt,
      };
    } else {
      session = {
        sessionId: crypto.randomUUID(),
        userId,
        userName: profile.name,
        type: 'sos',
        status: 'active',
        token: crypto.randomBytes(16).toString('hex'),
        clientRequestId: parsed.clientRequestId,
        extendedCount: 0,
        lastLocation: locationPoint,
        smsSentCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
        expiresAt,
      };
    }

    if (locationPoint) {
      await store.appendLocationPoint(session.sessionId, locationPoint, expiresAt);
    }

    const baseUrl = process.env.PUBLIC_TRACKING_BASE_URL || 'http://localhost:5173';
    const trackingUrl = buildTrackingUrl(baseUrl, session.token);
    const messageBody = buildSosMessage({
      userName: profile.name,
      template: profile.sosMessageTemplate,
      location: locationPoint,
      trackingUrl,
      reason: 'sos',
    });

    const smsDispatches = await sendEmergencySmsBatch(session.sessionId, contacts, messageBody);
    const sentCount = smsDispatches.filter((d) => d.status === 'sent').length;
    session.smsSentCount += sentCount;
    await store.saveSession(session);

    const responsePayload = {
      session,
      trackingUrl,
      messageBody,
      smsDispatches,
      fallbacks: {
        smsUri: buildSmsFallbackUri(
          contacts.map((c) => c.phone),
          messageBody,
        ),
        whatsappUri: buildWhatsAppFallbackUri(contacts[0]?.phone, messageBody),
      },
      deduplicated: false,
    };

    await store.saveIdempotentResponse(userId, parsed.clientRequestId, responsePayload, expiresAt);

    logger.info('SOS triggered and alerts dispatched', {
      action: 'sos_triggered',
      userId,
      sessionId: session.sessionId,
      triggeredVia: parsed.triggeredVia,
      contactsNotified: sentCount,
    });

    return created(responsePayload);
  } catch (error) {
    return handleError(error);
  }
}
