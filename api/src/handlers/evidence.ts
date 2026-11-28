import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import crypto from 'node:crypto';
import {
  createAudioDownloadPresignedUrl,
  createAudioUploadPresignedUrl,
} from '../lib/awsClients.js';
import { AppError, created, handleError, ok, parseJsonBody, requireUserId } from '../lib/http.js';
import { logger } from '../lib/logger.js';
import { getDataStore } from '../lib/store.js';
import { computeSessionTtlEpochSeconds } from '../lib/timer.js';
import { evidencePresignSchema } from '../lib/validation.js';
import type { AudioEvidenceItem } from '../types.js';

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  try {
    const userId = requireUserId(event);
    const store = getDataStore();
    const method = event.requestContext.http.method.toUpperCase();
    const sessionId = event.pathParameters?.sessionId;
    if (!sessionId) {
      throw new AppError(400, 'BAD_REQUEST', 'sessionId is required');
    }

    const session = await store.getSession(sessionId);
    if (!session || session.userId !== userId) {
      throw new AppError(404, 'NOT_FOUND', 'Session not found');
    }

    const proto = event.headers?.['x-forwarded-proto'] || 'http';
    const host = event.headers?.host || 'localhost:4000';
    const baseApiUrl = `${proto}://${host}`;

    if (method === 'POST') {
      const parsed = evidencePresignSchema.parse(parseJsonBody(event));
      const evidenceId = crypto.randomUUID();
      const ext = parsed.mimeType.includes('mp4')
        ? 'm4a'
        : parsed.mimeType.includes('ogg')
          ? 'ogg'
          : parsed.mimeType.includes('wav')
            ? 'wav'
            : 'webm';
      const s3Key = `evidence/${userId}/${sessionId}/chunk-${String(parsed.chunkIndex).padStart(4, '0')}-${evidenceId}.${ext}`;

      const presigned = await createAudioUploadPresignedUrl({
        s3Key,
        mimeType: parsed.mimeType,
        baseApiUrl,
      });

      const item: AudioEvidenceItem = {
        evidenceId,
        sessionId,
        userId,
        s3Key,
        chunkIndex: parsed.chunkIndex,
        mimeType: parsed.mimeType,
        sizeBytes: parsed.sizeBytes,
        createdAt: new Date().toISOString(),
        expiresAt: session.expiresAt || computeSessionTtlEpochSeconds(),
      };
      await store.saveEvidenceItem(item);

      logger.info('Audio evidence presigned upload issued', {
        action: 'evidence_presign',
        userId,
        sessionId,
        chunkIndex: parsed.chunkIndex,
      });

      return created({
        evidence: item,
        uploadUrl: presigned.uploadUrl,
        encryption: presigned.encryption,
      });
    }

    if (method === 'GET') {
      const items = await store.listEvidenceItems(sessionId);
      const clips = await Promise.all(
        items.map(async (item) => ({
          ...item,
          downloadUrl: await createAudioDownloadPresignedUrl({
            s3Key: item.s3Key,
            baseApiUrl,
            expiresInSeconds: 900,
          }),
        })),
      );
      return ok({ clips });
    }

    throw new AppError(400, 'BAD_REQUEST', 'Unsupported evidence method');
  } catch (error) {
    return handleError(error);
  }
}
