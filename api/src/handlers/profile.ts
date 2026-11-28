import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { handleError, ok, parseJsonBody, requireUserId } from '../lib/http.js';
import { logger } from '../lib/logger.js';
import { getDataStore } from '../lib/store.js';
import { profileUpdateSchema } from '../lib/validation.js';

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  try {
    const userId = requireUserId(event);
    const store = getDataStore();
    const method = event.requestContext.http.method.toUpperCase();

    if (method === 'GET') {
      const profile = await store.getProfile(userId);
      return ok({ profile });
    }

    if (method === 'PUT') {
      const body = parseJsonBody(event);
      const parsed = profileUpdateSchema.parse(body);
      const existing = await store.getProfile(userId);
      const updated = {
        ...existing,
        ...parsed,
        updatedAt: new Date().toISOString(),
      };
      await store.saveProfile(updated);
      logger.info('Profile updated', {
        action: 'profile_update',
        userId,
        requestId: event.requestContext.requestId,
      });
      return ok({ profile: updated });
    }

    return ok({ message: 'Method not handled' });
  } catch (error) {
    return handleError(error);
  }
}
