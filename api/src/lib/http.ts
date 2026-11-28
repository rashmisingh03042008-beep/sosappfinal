import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { ZodError } from 'zod';

export type ErrorCode =
  | 'UNAUTHORIZED'
  | 'BAD_REQUEST'
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'CONFLICT'
  | 'INTERNAL_ERROR';

export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
  };
}

const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';

const BASE_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': CORS_ORIGIN,
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key, X-Mock-User-Id',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
};

export function jsonResponse(statusCode: number, body: unknown): APIGatewayProxyResultV2 {
  return {
    statusCode,
    headers: BASE_HEADERS,
    body: JSON.stringify(body),
  };
}

export function ok<T>(data: T): APIGatewayProxyResultV2 {
  return jsonResponse(200, data);
}

export function created<T>(data: T): APIGatewayProxyResultV2 {
  return jsonResponse(201, data);
}

export function err(
  statusCode: number,
  code: ErrorCode,
  message: string,
  details?: unknown,
): APIGatewayProxyResultV2 {
  const payload: ApiErrorBody = {
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
  };
  return jsonResponse(statusCode, payload);
}

export function handleError(error: unknown): APIGatewayProxyResultV2 {
  if (error instanceof ZodError) {
    return err(400, 'VALIDATION_ERROR', 'Request validation failed', error.flatten());
  }
  if (error instanceof AppError) {
    return err(error.statusCode, error.code, error.message, error.details);
  }
  const message = error instanceof Error ? error.message : 'Unexpected server error';
  return err(500, 'INTERNAL_ERROR', message);
}

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function parseJsonBody<T = unknown>(event: APIGatewayProxyEventV2): T {
  if (!event.body) {
    throw new AppError(400, 'BAD_REQUEST', 'Request body is required');
  }
  try {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf8')
      : event.body;
    return JSON.parse(raw) as T;
  } catch {
    throw new AppError(400, 'BAD_REQUEST', 'Malformed JSON body');
  }
}

/**
 * Extracts authenticated userId from Cognito JWT claims in API Gateway v2,
 * or from X-Mock-User-Id / Authorization mock token when MOCK_MODE=true.
 */
export function requireUserId(event: APIGatewayProxyEventV2): string {
  const ctxWithAuth = event.requestContext as unknown as {
    authorizer?: { jwt?: { claims?: Record<string, unknown> } };
  };
  const sub = ctxWithAuth?.authorizer?.jwt?.claims?.sub;
  if (typeof sub === 'string' && sub.trim().length > 0) {
    return sub;
  }

  if (process.env.MOCK_MODE === 'true') {
    const headers = event.headers || {};
    const mockHeader = headers['x-mock-user-id'] || headers['X-Mock-User-Id'];
    if (typeof mockHeader === 'string' && mockHeader.trim().length > 0) {
      return mockHeader.trim();
    }
    const authHeader = headers['authorization'] || headers['Authorization'];
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer mock-')) {
      return authHeader.slice('Bearer mock-'.length).trim() || 'demo-user-ananya';
    }
    return 'demo-user-ananya';
  }

  throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
}
