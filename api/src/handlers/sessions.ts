import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { cancelSafeWalkExpiry, sendEmergencySmsBatch } from '../lib/awsClients.js';
import { AppError, handleError, ok, parseJsonBody, requireUserId } from '../lib/http.js';
import { logger } from '../lib/logger.js';
import { buildMarkedSafeMessage, buildTrackingUrl } from '../lib/messages.js';
import { getDataStore } from '../lib/store.js';
import { computeSessionTtlEpochSeconds } from '../lib/timer.js';
import { locationUpdateSchema } from '../lib/validation.js';
import type { LocationPoint, SafetySession } from '../types.js';

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  try {
    const userId = requireUserId(event);
    const store = getDataStore();
    const method = event.requestContext.http.method.toUpperCase();
    const rawPath = event.rawPath || event.requestContext.http.path || '';
    const sessionId = event.pathParameters?.sessionId;
    const baseUrl = process.env.PUBLIC_TRACKING_BASE_URL || 'http://localhost:5173';

    if (method === 'GET' && rawPath.endsWith('/sessions/active')) {
      const session = await store.getActiveSessionForUser(userId);
      if (!session) {
        return ok({ session: null, trackingUrl: null, smsDispatches: [] });
      }
      const smsDispatches = await store.listSmsDispatches(session.sessionId);
      return ok({
        session,
        trackingUrl: buildTrackingUrl(baseUrl, session.token),
        smsDispatches,
      });
    }

    if (method === 'POST' && sessionId && rawPath.endsWith('/location')) {
      const session = await store.getSession(sessionId);
      if (!session || session.userId !== userId) {
        throw new AppError(404, 'NOT_FOUND', 'Session not found');
      }
      if (session.status === 'safe' || session.status === 'cancelled') {
        throw new AppError(409, 'CONFLICT', 'Session has already ended');
      }

      const parsed = locationUpdateSchema.parse(parseJsonBody(event));
      const nowIso = parsed.timestamp || new Date().toISOString();
      const point: LocationPoint = {
        lat: parsed.lat,
        lng: parsed.lng,
        accuracy: parsed.accuracy,
        batteryPct: parsed.batteryPct,
        charging: parsed.charging,
        source: parsed.source,
        timestamp: nowIso,
      };

      const ttl = session.expiresAt || computeSessionTtlEpochSeconds();
      await store.appendLocationPoint(session.sessionId, point, ttl);

      const updated: SafetySession = {
        ...session,
        lastLocation: point,
        updatedAt: nowIso,
      };
      await store.saveSession(updated);

      return ok({ session: updated, point });
    }

    if (method === 'POST' && sessionId && rawPath.endsWith('/safe')) {
      const session = await store.getSession(sessionId);
      if (!session || session.userId !== userId) {
        throw new AppError(404, 'NOT_FOUND', 'Session not found');
      }

      await cancelSafeWalkExpiry(session.scheduleName);

      const nowIso = new Date().toISOString();
      const wasAlertSent = session.smsSentCount > 0;
      const updated: SafetySession = {
        ...session,
        status: 'safe',
        markedSafeAt: nowIso,
        updatedAt: nowIso,
      };
      await store.saveSession(updated);

      // Only send a "Marked Safe" follow-up SMS if contacts had already received an alert
      if (wasAlertSent) {
        const [profile, contacts] = await Promise.all([
          store.getProfile(userId),
          store.listContacts(userId),
        ]);
        await sendEmergencySmsBatch(
          session.sessionId,
          contacts,
          buildMarkedSafeMessage(profile.name),
        );
      }

      logger.info('User marked safe', {
        action: 'session_marked_safe',
        userId,
        sessionId: session.sessionId,
        wasAlertSent,
      });

      return ok({ session: updated });
    }

    throw new AppError(400, 'BAD_REQUEST', 'Unsupported session route');
  } catch (error) {
    return handleError(error);
  }
}
