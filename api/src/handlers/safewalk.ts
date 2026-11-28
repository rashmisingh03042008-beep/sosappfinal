import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import crypto from 'node:crypto';
import { cancelSafeWalkExpiry, scheduleSafeWalkExpiry } from '../lib/awsClients.js';
import { AppError, created, handleError, ok, parseJsonBody, requireUserId } from '../lib/http.js';
import { logger } from '../lib/logger.js';
import { buildTrackingUrl } from '../lib/messages.js';
import { getDataStore } from '../lib/store.js';
import {
  computeExtendedEnd,
  computeScheduledEnd,
  computeSessionTtlEpochSeconds,
} from '../lib/timer.js';
import { safeWalkExtendSchema, safeWalkStartSchema } from '../lib/validation.js';
import type { LocationPoint, SafetySession } from '../types.js';

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  try {
    const userId = requireUserId(event);
    const store = getDataStore();
    const rawPath = event.rawPath || event.requestContext.http.path || '';
    const sessionId = event.pathParameters?.sessionId;

    if (rawPath.endsWith('/safewalk/start')) {
      const parsed = safeWalkStartSchema.parse(parseJsonBody(event));
      const existing = await store.getActiveSessionForUser(userId);
      if (existing) {
        await cancelSafeWalkExpiry(existing.scheduleName);
        await store.saveSession({
          ...existing,
          status: 'cancelled',
          updatedAt: new Date().toISOString(),
        });
      }

      const profile = await store.getProfile(userId);
      const now = new Date();
      const nowIso = now.toISOString();
      const scheduledEnd = computeScheduledEnd(now.getTime(), parsed.durationMinutes);
      const expiresAt = computeSessionTtlEpochSeconds(now.getTime());
      const newSessionId = crypto.randomUUID();
      const scheduleName = `kavach-safewalk-${newSessionId.slice(0, 12)}`;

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
        : undefined;

      const session: SafetySession = {
        sessionId: newSessionId,
        userId,
        userName: profile.name,
        type: 'safewalk',
        status: 'active',
        token: crypto.randomBytes(16).toString('hex'),
        destinationNote: parsed.destinationNote,
        scheduledEndAt: scheduledEnd.toISOString(),
        extendedCount: 0,
        scheduleName,
        lastLocation: locationPoint,
        smsSentCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
        expiresAt,
      };

      await store.saveSession(session);
      if (locationPoint) {
        await store.appendLocationPoint(session.sessionId, locationPoint, expiresAt);
      }

      await scheduleSafeWalkExpiry({
        scheduleName,
        sessionId: session.sessionId,
        userId,
        fireAt: scheduledEnd,
      });

      const baseUrl = process.env.PUBLIC_TRACKING_BASE_URL || 'http://localhost:5173';
      const trackingUrl = buildTrackingUrl(baseUrl, session.token);

      logger.info('Safe Walk started', {
        action: 'safewalk_start',
        userId,
        sessionId: session.sessionId,
        durationMinutes: parsed.durationMinutes,
        scheduledEndAt: session.scheduledEndAt,
      });

      return created({ session, trackingUrl });
    }

    if (sessionId && rawPath.endsWith('/extend')) {
      const parsed = safeWalkExtendSchema.parse(parseJsonBody(event));
      const session = await store.getSession(sessionId);
      if (!session || session.userId !== userId) {
        throw new AppError(404, 'NOT_FOUND', 'Safe Walk session not found');
      }
      if (session.status !== 'active') {
        throw new AppError(409, 'CONFLICT', 'Session is no longer active');
      }

      const nowMs = Date.now();
      const newEnd = computeExtendedEnd(session.scheduledEndAt || new Date().toISOString(), parsed.addMinutes, nowMs);
      const scheduleName = session.scheduleName || `kavach-safewalk-${session.sessionId.slice(0, 12)}`;

      await scheduleSafeWalkExpiry({
        scheduleName,
        sessionId: session.sessionId,
        userId,
        fireAt: newEnd,
      });

      const updated: SafetySession = {
        ...session,
        scheduledEndAt: newEnd.toISOString(),
        extendedCount: session.extendedCount + 1,
        scheduleName,
        updatedAt: new Date(nowMs).toISOString(),
      };
      await store.saveSession(updated);

      logger.info('Safe Walk extended', {
        action: 'safewalk_extend',
        userId,
        sessionId: session.sessionId,
        addMinutes: parsed.addMinutes,
        newEndAt: updated.scheduledEndAt,
      });

      return ok({ session: updated });
    }

    throw new AppError(400, 'BAD_REQUEST', 'Unsupported Safe Walk route');
  } catch (error) {
    return handleError(error);
  }
}
