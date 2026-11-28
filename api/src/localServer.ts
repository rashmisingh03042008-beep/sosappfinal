import http from 'node:http';
import crypto from 'node:crypto';
import 'dotenv/config';
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { handler as aiHandler } from './handlers/ai.js';
import { handler as contactsHandler } from './handlers/contacts.js';
import { handler as evidenceHandler } from './handlers/evidence.js';
import { handler as nearbyHandler } from './handlers/nearby.js';
import { handler as profileHandler } from './handlers/profile.js';
import { handler as reportsHandler } from './handlers/reports.js';
import { handler as safewalkHandler } from './handlers/safewalk.js';
import { processSafeWalkExpiry } from './handlers/safewalkExpiry.js';
import { handler as sessionsHandler } from './handlers/sessions.js';
import { handler as sosHandler } from './handlers/sos.js';
import { handler as trackHandler } from './handlers/track.js';
import {
  getMockAudioBlob,
  registerLocalSafeWalkExpiryHandler,
  saveMockAudioBlob,
} from './lib/awsClients.js';
import { logger } from './lib/logger.js';
import { getDataStore } from './lib/store.js';

process.env.MOCK_MODE = process.env.MOCK_MODE || 'true';
const PORT = Number(process.env.PORT || 4000);

registerLocalSafeWalkExpiryHandler(async (sessionId, userId) => {
  await processSafeWalkExpiry(sessionId, userId);
});

function readRawBody(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function toLambdaEvent(
  req: http.IncomingMessage,
  url: URL,
  bodyStr: string,
  pathParameters?: Record<string, string>,
): APIGatewayProxyEventV2 {
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (typeof v === 'string') headers[k.toLowerCase()] = v;
    else if (Array.isArray(v)) headers[k.toLowerCase()] = v.join(',');
  }
  const queryStringParameters: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    queryStringParameters[key] = value;
  });

  return {
    version: '2.0',
    routeKey: `${req.method} ${url.pathname}`,
    rawPath: url.pathname,
    rawQueryString: url.search.replace(/^\?/, ''),
    headers,
    queryStringParameters,
    pathParameters,
    body: bodyStr || undefined,
    isBase64Encoded: false,
    requestContext: {
      accountId: 'local-mock',
      apiId: 'local-mock-api',
      domainName: url.hostname,
      domainPrefix: 'local',
      http: {
        method: req.method || 'GET',
        path: url.pathname,
        protocol: 'HTTP/1.1',
        sourceIp: '127.0.0.1',
        userAgent: headers['user-agent'] || 'local-client',
      },
      requestId: crypto.randomUUID(),
      routeKey: `${req.method} ${url.pathname}`,
      stage: 'local',
      time: new Date().toISOString(),
      timeEpoch: Date.now(),
    },
  };
}

function sendCors(res: http.ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', process.env.CORS_ORIGIN || '*');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Authorization, Content-Type, Idempotency-Key, X-Mock-User-Id',
  );
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
}

function sendLambdaResult(res: http.ServerResponse, result: APIGatewayProxyStructuredResultV2 | string): void {
  sendCors(res);
  if (typeof result === 'string') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(result);
    return;
  }
  res.statusCode = result.statusCode || 200;
  if (result.headers) {
    for (const [k, v] of Object.entries(result.headers)) {
      if (v !== undefined) res.setHeader(k, String(v));
    }
  }
  res.end(result.body || '');
}

const server = http.createServer(async (req, res) => {
  const method = (req.method || 'GET').toUpperCase();
  const host = req.headers.host || `localhost:${PORT}`;
  const url = new URL(req.url || '/', `http://${host}`);
  const pathname = url.pathname;

  if (method === 'OPTIONS') {
    sendCors(res);
    res.statusCode = 204;
    res.end();
    return;
  }

  try {
    // Health check
    if (method === 'GET' && pathname === '/health') {
      sendCors(res);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, mode: 'mock', timestamp: new Date().toISOString() }));
      return;
    }

    // Mock Audio Evidence binary upload/download (simulates S3 presigned URLs)
    if (pathname.startsWith('/mock-evidence/')) {
      const s3Key = decodeURIComponent(pathname.slice('/mock-evidence/'.length));
      if (method === 'PUT') {
        const buf = await readRawBody(req);
        const mimeType = String(req.headers['content-type'] || 'audio/webm');
        saveMockAudioBlob(s3Key, buf, mimeType);
        sendCors(res);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ uploaded: true, s3Key, sizeBytes: buf.length }));
        return;
      }
      if (method === 'GET') {
        const blob = getMockAudioBlob(s3Key);
        if (!blob) {
          sendCors(res);
          res.statusCode = 404;
          res.end('Audio clip not found in local mock memory');
          return;
        }
        sendCors(res);
        res.statusCode = 200;
        res.setHeader('Content-Type', blob.mimeType);
        res.end(blob.buffer);
        return;
      }
    }

    const bodyBuf = await readRawBody(req);
    const bodyStr = bodyBuf.toString('utf8');

    // Mock Auth endpoints (simulating Cognito sign-in/sign-up in local demo mode)
    if (method === 'POST' && pathname === '/auth/mock-login') {
      const parsed = JSON.parse(bodyStr || '{}') as { identifier?: string; name?: string };
      const rawId = (parsed.identifier || 'ananya@kavach.local').trim().toLowerCase();
      const userId =
        rawId === 'ananya@kavach.local' || rawId === '+919876543210'
          ? 'demo-user-ananya'
          : `user-${crypto.createHash('sha1').update(rawId).digest('hex').slice(0, 12)}`;
      const store = getDataStore();
      const profile = await store.getProfile(userId);
      if (parsed.name && parsed.name.trim()) {
        profile.name = parsed.name.trim();
        await store.saveProfile(profile);
      }
      sendCors(res);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          userId,
          token: `mock-${userId}`,
          profile,
        }),
      );
      return;
    }

    // Mock SMS Outbox viewer for demo inspection
    if (method === 'GET' && pathname === '/mock-sms-outbox') {
      const store = getDataStore();
      const sessionId = url.searchParams.get('sessionId') || undefined;
      const messages = await store.listSmsDispatches(sessionId);
      sendCors(res);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ messages }));
      return;
    }

    // Route dispatch matching API Gateway HTTP API routes
    if (pathname === '/me') {
      const result = await profileHandler(toLambdaEvent(req, url, bodyStr));
      return sendLambdaResult(res, result as APIGatewayProxyStructuredResultV2);
    }

    if (pathname === '/contacts' || pathname === '/contacts/reorder') {
      const result = await contactsHandler(toLambdaEvent(req, url, bodyStr));
      return sendLambdaResult(res, result as APIGatewayProxyStructuredResultV2);
    }

    const contactMatch = pathname.match(/^\/contacts\/([^/]+)$/);
    if (contactMatch) {
      const result = await contactsHandler(
        toLambdaEvent(req, url, bodyStr, { contactId: contactMatch[1] }),
      );
      return sendLambdaResult(res, result as APIGatewayProxyStructuredResultV2);
    }

    if (pathname === '/sos/trigger') {
      const result = await sosHandler(toLambdaEvent(req, url, bodyStr));
      return sendLambdaResult(res, result as APIGatewayProxyStructuredResultV2);
    }

    if (pathname === '/safewalk/start') {
      const result = await safewalkHandler(toLambdaEvent(req, url, bodyStr));
      return sendLambdaResult(res, result as APIGatewayProxyStructuredResultV2);
    }

    const safeWalkExtendMatch = pathname.match(/^\/safewalk\/([^/]+)\/extend$/);
    if (safeWalkExtendMatch) {
      const result = await safewalkHandler(
        toLambdaEvent(req, url, bodyStr, { sessionId: safeWalkExtendMatch[1] }),
      );
      return sendLambdaResult(res, result as APIGatewayProxyStructuredResultV2);
    }

    if (pathname === '/sessions/active') {
      const result = await sessionsHandler(toLambdaEvent(req, url, bodyStr));
      return sendLambdaResult(res, result as APIGatewayProxyStructuredResultV2);
    }

    const sessionActionMatch = pathname.match(/^\/sessions\/([^/]+)\/(location|safe)$/);
    if (sessionActionMatch) {
      const result = await sessionsHandler(
        toLambdaEvent(req, url, bodyStr, { sessionId: sessionActionMatch[1] }),
      );
      return sendLambdaResult(res, result as APIGatewayProxyStructuredResultV2);
    }

    const evidenceMatch = pathname.match(/^\/sessions\/([^/]+)\/evidence(\/presign)?$/);
    if (evidenceMatch) {
      const result = await evidenceHandler(
        toLambdaEvent(req, url, bodyStr, { sessionId: evidenceMatch[1] }),
      );
      return sendLambdaResult(res, result as APIGatewayProxyStructuredResultV2);
    }

    const trackMatch = pathname.match(/^\/track\/([^/]+)$/);
    if (trackMatch) {
      const result = await trackHandler(
        toLambdaEvent(req, url, bodyStr, { token: trackMatch[1] }),
      );
      return sendLambdaResult(res, result as APIGatewayProxyStructuredResultV2);
    }

    if (pathname === '/nearby') {
      const result = await nearbyHandler(toLambdaEvent(req, url, bodyStr));
      return sendLambdaResult(res, result as APIGatewayProxyStructuredResultV2);
    }

    if (pathname === '/reports') {
      const result = await reportsHandler(toLambdaEvent(req, url, bodyStr));
      return sendLambdaResult(res, result as APIGatewayProxyStructuredResultV2);
    }

    if (pathname === '/ai/chat') {
      const result = await aiHandler(toLambdaEvent(req, url, bodyStr));
      return sendLambdaResult(res, result as APIGatewayProxyStructuredResultV2);
    }

    sendCors(res);
    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: { code: 'NOT_FOUND', message: `Route not found: ${pathname}` } }));
  } catch (error) {
    logger.error('Local server error', {
      action: 'local_server_error',
      error: error instanceof Error ? error.message : String(error),
    });
    sendCors(res);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: {
          code: 'INTERNAL_ERROR',
          message: error instanceof Error ? error.message : 'Internal server error',
        },
      }),
    );
  }
});

server.listen(PORT, () => {
  logger.info(`Kavach local mock API listening on http://localhost:${PORT}`, {
    action: 'server_start',
    port: PORT,
    mockMode: process.env.MOCK_MODE,
  });
});
