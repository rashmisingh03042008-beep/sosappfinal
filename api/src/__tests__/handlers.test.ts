import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { handler as contactsHandler } from '../handlers/contacts.js';
import { handler as reportsHandler } from '../handlers/reports.js';
import { handler as safewalkHandler } from '../handlers/safewalk.js';
import { processSafeWalkExpiry } from '../handlers/safewalkExpiry.js';
import { handler as sessionsHandler } from '../handlers/sessions.js';
import { handler as sosHandler } from '../handlers/sos.js';
import { handler as trackHandler } from '../handlers/track.js';
import { MockFileDataStore, setDataStoreForTests } from '../lib/store.js';

function makeEvent(
  method: string,
  rawPath: string,
  body?: unknown,
  pathParameters?: Record<string, string>,
  queryStringParameters?: Record<string, string>,
  userId = 'test-user-1',
): APIGatewayProxyEventV2 {
  return {
    version: '2.0',
    routeKey: `${method} ${rawPath}`,
    rawPath,
    rawQueryString: '',
    headers: { 'x-mock-user-id': userId },
    queryStringParameters,
    pathParameters,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    isBase64Encoded: false,
    requestContext: {
      accountId: 'test',
      apiId: 'test',
      domainName: 'localhost',
      domainPrefix: 'local',
      http: {
        method,
        path: rawPath,
        protocol: 'HTTP/1.1',
        sourceIp: '127.0.0.1',
        userAgent: 'vitest',
      },
      requestId: 'req-1',
      routeKey: `${method} ${rawPath}`,
      stage: 'test',
      time: new Date().toISOString(),
      timeEpoch: Date.now(),
    },
  };
}

describe('Handler integration (idempotency, Safe Walk expiry, tracking, community moderation)', () => {
  let tmpFile: string;

  beforeEach(() => {
    process.env.MOCK_MODE = 'true';
    tmpFile = path.join(os.tmpdir(), `kavach-test-${Date.now()}-${Math.random()}.json`);
    setDataStoreForTests(new MockFileDataStore(tmpFile));
  });

  afterEach(() => {
    setDataStoreForTests(null);
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  });

  it('deduplicates repeated SOS trigger calls with same clientRequestId', async () => {
    await contactsHandler(
      makeEvent('POST', '/contacts', {
        name: 'Mother',
        phone: '9876543210',
        relation: 'Mother',
      }),
    );

    const reqBody = {
      clientRequestId: 'client-sos-001',
      location: { lat: 12.9716, lng: 77.5946, batteryPct: 65, source: 'gps' },
    };

    const first = (await sosHandler(
      makeEvent('POST', '/sos/trigger', reqBody),
    )) as APIGatewayProxyStructuredResultV2;
    expect(first.statusCode).toBe(201);
    const firstJson = JSON.parse(first.body!);
    expect(firstJson.deduplicated).toBe(false);
    expect(firstJson.smsDispatches).toHaveLength(1);
    expect(firstJson.smsDispatches[0].provider).toBe('mock');
    expect(firstJson.smsDispatches[0].status).toBe('sent');
    const savedContacts = (await contactsHandler(
      makeEvent('GET', '/contacts'),
    )) as APIGatewayProxyStructuredResultV2;
    expect(savedContacts.statusCode).toBe(200);
    expect(JSON.parse(savedContacts.body!).contacts).toHaveLength(1);

    const second = (await sosHandler(
      makeEvent('POST', '/sos/trigger', reqBody),
    )) as APIGatewayProxyStructuredResultV2;
    expect(second.statusCode).toBe(200);
    const secondJson = JSON.parse(second.body!);
    expect(secondJson.deduplicated).toBe(true);
    expect(secondJson.session.sessionId).toBe(firstJson.session.sessionId);
  });

  it('auto-triggers Safe Walk alerts on expiry if not marked safe, and reflects marked safe on public track', async () => {
    await contactsHandler(
      makeEvent('POST', '/contacts', {
        name: 'Sister',
        phone: '+919811122233',
        relation: 'Sister',
      }),
    );

    const startRes = (await safewalkHandler(
      makeEvent('POST', '/safewalk/start', {
        durationMinutes: 15,
        destinationNote: 'Metro to Hostel',
        location: { lat: 12.9716, lng: 77.5946, batteryPct: 50, source: 'gps' },
      }),
    )) as APIGatewayProxyStructuredResultV2;
    expect(startRes.statusCode).toBe(201);
    const { session } = JSON.parse(startRes.body!);

    const expiryResult = await processSafeWalkExpiry(session.sessionId, 'test-user-1');
    expect(expiryResult.triggered).toBe(true);
    expect(expiryResult.contactsNotified).toBe(1);

    // Public tracking page shows expired_triggered
    const track1 = (await trackHandler(
      makeEvent('GET', `/track/${session.token}`, undefined, { token: session.token }),
    )) as APIGatewayProxyStructuredResultV2;
    expect(track1.statusCode).toBe(200);
    expect(JSON.parse(track1.body!).tracking.status).toBe('expired_triggered');

    // User marks safe -> public tracking updates to safe
    await sessionsHandler(
      makeEvent('POST', `/sessions/${session.sessionId}/safe`, {}, { sessionId: session.sessionId }),
    );
    const track2 = (await trackHandler(
      makeEvent('GET', `/track/${session.token}`, undefined, { token: session.token }),
    )) as APIGatewayProxyStructuredResultV2;
    expect(JSON.parse(track2.body!).tracking.status).toBe('safe');
  });

  it('requires at least 2 community reports in a geohash before displaying on map', async () => {
    const r1 = (await reportsHandler(
      makeEvent('POST', '/reports', {
        lat: 12.9718,
        lng: 77.6412,
        category: 'poor_lighting',
        note: 'Dark alley',
      }),
    )) as APIGatewayProxyStructuredResultV2;
    expect(r1.statusCode).toBe(201);
    expect(JSON.parse(r1.body!).published).toBe(false);

    const list1 = (await reportsHandler(
      makeEvent('GET', '/reports', undefined, undefined, { lat: '12.9718', lng: '77.6412' }),
    )) as APIGatewayProxyStructuredResultV2;
    expect(JSON.parse(list1.body!).clusters).toHaveLength(0);
    expect(JSON.parse(list1.body!).pendingSingleCount).toBe(1);

    const r2 = (await reportsHandler(
      makeEvent(
        'POST',
        '/reports',
        {
          lat: 12.972,
          lng: 77.6415,
          category: 'poor_lighting',
          note: 'No streetlights',
        },
        undefined,
        undefined,
        'test-user-2',
      ),
    )) as APIGatewayProxyStructuredResultV2;
    expect(JSON.parse(r2.body!).published).toBe(true);

    const list2 = (await reportsHandler(
      makeEvent('GET', '/reports', undefined, undefined, { lat: '12.9718', lng: '77.6412' }),
    )) as APIGatewayProxyStructuredResultV2;
    const clusters = JSON.parse(list2.body!).clusters;
    expect(clusters).toHaveLength(1);
    expect(clusters[0].count).toBe(2);
  });
});
