import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { createAudioDownloadPresignedUrl } from '../lib/awsClients.js';
import { AppError, handleError, ok } from '../lib/http.js';
import { getDataStore } from '../lib/store.js';

/**
 * Public tokenized tracking endpoint (no Cognito auth required).
 * Contacts open /track/:token in any browser to inspect live status, path, battery, and audio evidence.
 */
export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  try {
    const token = event.pathParameters?.token;
    if (!token || token.length < 8) {
      throw new AppError(400, 'BAD_REQUEST', 'Invalid tracking token');
    }

    const store = getDataStore();
    const session = await store.getSessionByToken(token);
    if (!session) {
      throw new AppError(404, 'NOT_FOUND', 'Tracking link has expired or does not exist');
    }

    const [points, evidenceItems] = await Promise.all([
      store.listLocationPoints(session.sessionId, 120),
      store.listEvidenceItems(session.sessionId),
    ]);

    const proto = event.headers?.['x-forwarded-proto'] || 'http';
    const host = event.headers?.host || 'localhost:4000';
    const baseApiUrl = `${proto}://${host}`;

    const audioClips = await Promise.all(
      evidenceItems.map(async (item) => ({
        evidenceId: item.evidenceId,
        chunkIndex: item.chunkIndex,
        mimeType: item.mimeType,
        createdAt: item.createdAt,
        downloadUrl: await createAudioDownloadPresignedUrl({
          s3Key: item.s3Key,
          baseApiUrl,
          expiresInSeconds: 900,
        }),
      })),
    );

    return ok({
      tracking: {
        sessionId: session.sessionId,
        userName: session.userName,
        type: session.type,
        status: session.status,
        destinationNote: session.destinationNote,
        scheduledEndAt: session.scheduledEndAt,
        lastLocation: session.lastLocation ?? null,
        markedSafeAt: session.markedSafeAt ?? null,
        updatedAt: session.updatedAt,
        expiresAt: new Date(session.expiresAt * 1000).toISOString(),
        trail: points,
        audioClips,
      },
    });
  } catch (error) {
    return handleError(error);
  }
}
