import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { searchNearbyEmergencyPlaces } from '../lib/awsClients.js';
import { handleError, ok, requireUserId } from '../lib/http.js';
import { nearbyQuerySchema } from '../lib/validation.js';

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  try {
    requireUserId(event);
    const parsed = nearbyQuerySchema.parse(event.queryStringParameters || {});
    const result = await searchNearbyEmergencyPlaces(parsed.lat, parsed.lng, parsed.type);
    return ok(result);
  } catch (error) {
    return handleError(error);
  }
}
