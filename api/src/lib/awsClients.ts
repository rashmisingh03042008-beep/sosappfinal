import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import {
  CreateScheduleCommand,
  DeleteScheduleCommand,
  SchedulerClient,
  UpdateScheduleCommand,
} from '@aws-sdk/client-scheduler';
import {
  LocationClient,
  SearchPlaceIndexForPositionCommand,
} from '@aws-sdk/client-location';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import crypto from 'node:crypto';
import type { NearbyPlace, SmsDispatchRecord, TrustedContact } from '../types.js';
import { distanceMeters } from './geohash.js';
import { logger } from './logger.js';
import { getDataStore } from './store.js';
import { formatEventBridgeAtExpression } from './timer.js';

const isMockMode = () => process.env.MOCK_MODE === 'true' || !process.env.TABLE_NAME;

// ============================================================================
// SNS SMS Dispatch
// ============================================================================
const snsClient = new SNSClient({});

export async function sendEmergencySmsBatch(
  sessionId: string,
  contacts: TrustedContact[],
  message: string,
): Promise<SmsDispatchRecord[]> {
  const store = getDataStore();
  const records: SmsDispatchRecord[] = [];

  for (const contact of contacts) {
    const id = crypto.randomUUID();
    const sentAt = new Date().toISOString();

    if (isMockMode()) {
      const record: SmsDispatchRecord = {
        id,
        sessionId,
        to: contact.phone,
        contactName: contact.name,
        body: message,
        provider: 'mock',
        status: 'sent',
        sentAt,
      };
      await store.logSmsDispatch(record);
      logger.info('Mock SNS SMS dispatched', {
        action: 'sns_mock_publish',
        sessionId,
        to: contact.phone,
        contactName: contact.name,
      });
      records.push(record);
      continue;
    }

    try {
      await snsClient.send(
        new PublishCommand({
          PhoneNumber: contact.phone,
          Message: message,
          MessageAttributes: {
            'AWS.SNS.SMS.SMSType': {
              DataType: 'String',
              StringValue: 'Transactional',
            },
            'AWS.SNS.SMS.SenderID': {
              DataType: 'String',
              StringValue: 'KAVACH',
            },
          },
        }),
      );
      const record: SmsDispatchRecord = {
        id,
        sessionId,
        to: contact.phone,
        contactName: contact.name,
        body: message,
        provider: 'sns',
        status: 'sent',
        sentAt,
      };
      await store.logSmsDispatch(record);
      records.push(record);
    } catch (error) {
      logger.error('SNS Publish failed', {
        action: 'sns_publish_error',
        sessionId,
        to: contact.phone,
        error: error instanceof Error ? error.message : String(error),
      });
      const record: SmsDispatchRecord = {
        id,
        sessionId,
        to: contact.phone,
        contactName: contact.name,
        body: message,
        provider: 'sns',
        status: 'failed',
        sentAt,
      };
      await store.logSmsDispatch(record);
      records.push(record);
    }
  }

  return records;
}

// ============================================================================
// EventBridge Scheduler (with local in-process timer fallback in MOCK_MODE)
// ============================================================================
const schedulerClient = new SchedulerClient({});
const localTimers = new Map<string, NodeJS.Timeout>();
let localExpiryCallback: ((sessionId: string, userId: string) => Promise<void>) | null = null;

export function registerLocalSafeWalkExpiryHandler(
  handler: (sessionId: string, userId: string) => Promise<void>,
): void {
  localExpiryCallback = handler;
}

export async function scheduleSafeWalkExpiry(params: {
  scheduleName: string;
  sessionId: string;
  userId: string;
  fireAt: Date;
}): Promise<void> {
  if (isMockMode()) {
    const existing = localTimers.get(params.scheduleName);
    if (existing) clearTimeout(existing);

    const delayMs = Math.max(1000, params.fireAt.getTime() - Date.now());
    const timer = setTimeout(() => {
      localTimers.delete(params.scheduleName);
      if (localExpiryCallback) {
        localExpiryCallback(params.sessionId, params.userId).catch((err) => {
          logger.error('Local Safe Walk expiry callback failed', {
            action: 'safewalk_local_expiry_error',
            sessionId: params.sessionId,
            error: err instanceof Error ? err.message : String(err),
          });
        });
      }
    }, delayMs);
    localTimers.set(params.scheduleName, timer);
    logger.info('Scheduled local Safe Walk timer', {
      action: 'scheduler_local_create',
      scheduleName: params.scheduleName,
      sessionId: params.sessionId,
      delayMs,
    });
    return;
  }

  const targetArn = process.env.SAFE_WALK_EXPIRY_LAMBDA_ARN!;
  const roleArn = process.env.SCHEDULER_ROLE_ARN!;
  const scheduleExpression = formatEventBridgeAtExpression(params.fireAt);

  try {
    await schedulerClient.send(
      new CreateScheduleCommand({
        Name: params.scheduleName,
        ScheduleExpression: scheduleExpression,
        ScheduleExpressionTimezone: 'UTC',
        FlexibleTimeWindow: { Mode: 'OFF' },
        ActionAfterCompletion: 'DELETE',
        Target: {
          Arn: targetArn,
          RoleArn: roleArn,
          Input: JSON.stringify({
            sessionId: params.sessionId,
            userId: params.userId,
          }),
        },
      }),
    );
  } catch (error) {
    // If schedule already exists (extend case), update it
    await schedulerClient.send(
      new UpdateScheduleCommand({
        Name: params.scheduleName,
        ScheduleExpression: scheduleExpression,
        ScheduleExpressionTimezone: 'UTC',
        FlexibleTimeWindow: { Mode: 'OFF' },
        ActionAfterCompletion: 'DELETE',
        Target: {
          Arn: targetArn,
          RoleArn: roleArn,
          Input: JSON.stringify({
            sessionId: params.sessionId,
            userId: params.userId,
          }),
        },
      }),
    );
    logger.info('Updated EventBridge Safe Walk schedule', {
      action: 'scheduler_update',
      scheduleName: params.scheduleName,
      prevError: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function cancelSafeWalkExpiry(scheduleName?: string): Promise<void> {
  if (!scheduleName) return;

  if (isMockMode()) {
    const existing = localTimers.get(scheduleName);
    if (existing) {
      clearTimeout(existing);
      localTimers.delete(scheduleName);
    }
    return;
  }

  try {
    await schedulerClient.send(new DeleteScheduleCommand({ Name: scheduleName }));
  } catch (error) {
    logger.warn('Failed to delete EventBridge schedule (may already have fired)', {
      action: 'scheduler_delete_warn',
      scheduleName,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

// ============================================================================
// Amazon Location Service (Nearby Police Stations & Hospitals)
// ============================================================================
const locationClient = new LocationClient({});

function generateDeterministicNearbyPlaces(
  lat: number,
  lng: number,
  filterType: 'all' | 'police' | 'hospital',
): NearbyPlace[] {
  // Deterministic offsets around any user coordinate so demo works smoothly anywhere,
  // while using realistic Indian emergency facility names & helpline numbers.
  const templates: Array<{
    id: string;
    name: string;
    category: 'police' | 'hospital';
    dLat: number;
    dLng: number;
    address: string;
    phone: string;
  }> = [
    {
      id: 'plc-1',
      name: 'Indiranagar Police Station (Women Help Desk)',
      category: 'police',
      dLat: 0.0042,
      dLng: 0.0038,
      address: '100 Feet Road, Near Metro Pillar 48',
      phone: '112',
    },
    {
      id: 'plc-2',
      name: 'Central Women Police Outpost',
      category: 'police',
      dLat: -0.0061,
      dLng: 0.0052,
      address: 'MG Road Junction, Sector 2',
      phone: '1091',
    },
    {
      id: 'plc-3',
      name: 'Pink Hoysala Patrol Beat Point',
      category: 'police',
      dLat: 0.0088,
      dLng: -0.0041,
      address: 'Main Bus Terminal Circle',
      phone: '112',
    },
    {
      id: 'hos-1',
      name: 'St. Martha Emergency & Trauma Care',
      category: 'hospital',
      dLat: -0.0034,
      dLng: -0.0046,
      address: '14th Cross, 24x7 Casualty Wing',
      phone: '108',
    },
    {
      id: 'hos-2',
      name: 'City Government General Hospital',
      category: 'hospital',
      dLat: 0.0074,
      dLng: -0.0069,
      address: 'Hospital Avenue, Emergency Gate 1',
      phone: '108',
    },
    {
      id: 'hos-3',
      name: 'Apex Lifecare 24h Medical Centre',
      category: 'hospital',
      dLat: -0.0092,
      dLng: -0.0021,
      address: 'Ring Road Service Lane',
      phone: '108',
    },
  ];

  return templates
    .filter((t) => filterType === 'all' || t.category === filterType)
    .map((t) => {
      const pLat = Number((lat + t.dLat).toFixed(6));
      const pLng = Number((lng + t.dLng).toFixed(6));
      return {
        id: t.id,
        name: t.name,
        category: t.category,
        address: t.address,
        lat: pLat,
        lng: pLng,
        distanceMeters: distanceMeters(lat, lng, pLat, pLng),
        phone: t.phone,
      };
    })
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
}

export async function searchNearbyEmergencyPlaces(
  lat: number,
  lng: number,
  filterType: 'all' | 'police' | 'hospital',
): Promise<{ places: NearbyPlace[]; source: 'amazon_location' | 'mock' }> {
  if (isMockMode() || !process.env.PLACE_INDEX_NAME) {
    return {
      places: generateDeterministicNearbyPlaces(lat, lng, filterType),
      source: 'mock',
    };
  }

  const indexName = process.env.PLACE_INDEX_NAME;
  const categories: string[] = [];
  if (filterType === 'all' || filterType === 'police') categories.push('Police Station');
  if (filterType === 'all' || filterType === 'hospital') categories.push('Hospital');

  try {
    const res = await locationClient.send(
      new SearchPlaceIndexForPositionCommand({
        IndexName: indexName,
        Position: [lng, lat],
        MaxResults: 15,
      }),
    );

    const rawResults = res.Results || [];
    const mapped = rawResults.map((item, idx): NearbyPlace | null => {
      const place = item.Place;
      const point = place?.Geometry?.Point;
      if (!place || !point || point.length < 2) return null;
      const pLng = point[0];
      const pLat = point[1];
      const label = place.Label || 'Emergency Facility';
      const cats = (place.Categories || []).join(' ').toLowerCase();
      const isPolice = cats.includes('police') || label.toLowerCase().includes('police');
      const isHospital =
        cats.includes('hospital') ||
        cats.includes('clinic') ||
        label.toLowerCase().includes('hospital');

      if (!isPolice && !isHospital) return null;
      const category: 'police' | 'hospital' = isPolice ? 'police' : 'hospital';
      if (filterType !== 'all' && category !== filterType) return null;

      return {
        id: `als-${idx}-${pLat.toFixed(4)}`,
        name: label.split(',')[0] || label,
        category,
        address: label,
        lat: pLat,
        lng: pLng,
        distanceMeters: Math.round(item.Distance ?? distanceMeters(lat, lng, pLat, pLng)),
        phone: category === 'police' ? '112' : '108',
      };
    });
    const places: NearbyPlace[] = mapped
      .filter((x): x is NearbyPlace => x !== null)
      .sort((a, b) => a.distanceMeters - b.distanceMeters);

    if (places.length === 0) {
      return {
        places: generateDeterministicNearbyPlaces(lat, lng, filterType),
        source: 'mock',
      };
    }

    return { places, source: 'amazon_location' };
  } catch (error) {
    logger.warn('Amazon Location search failed, using fallback dataset', {
      action: 'location_search_fallback',
      error: error instanceof Error ? error.message : String(error),
    });
    return {
      places: generateDeterministicNearbyPlaces(lat, lng, filterType),
      source: 'mock',
    };
  }
}

// ============================================================================
// S3 Encrypted Audio Evidence Presigning (with local server endpoint in Mock Mode)
// ============================================================================
const s3Client = new S3Client({});
const mockAudioBlobs = new Map<string, { buffer: Buffer; mimeType: string }>();

export function saveMockAudioBlob(s3Key: string, buffer: Buffer, mimeType: string): void {
  mockAudioBlobs.set(s3Key, { buffer, mimeType });
}

export function getMockAudioBlob(s3Key: string): { buffer: Buffer; mimeType: string } | undefined {
  return mockAudioBlobs.get(s3Key);
}

export async function createAudioUploadPresignedUrl(params: {
  s3Key: string;
  mimeType: string;
  baseApiUrl?: string;
}): Promise<{ uploadUrl: string; encryption: 'AES256-KMS' | 'LOCAL_MOCK' }> {
  if (isMockMode() || !process.env.EVIDENCE_BUCKET) {
    const base = (params.baseApiUrl || 'http://localhost:4000').replace(/\/+$/, '');
    return {
      uploadUrl: `${base}/mock-evidence/${encodeURIComponent(params.s3Key)}`,
      encryption: 'LOCAL_MOCK',
    };
  }

  const command = new PutObjectCommand({
    Bucket: process.env.EVIDENCE_BUCKET,
    Key: params.s3Key,
    ContentType: params.mimeType,
    ServerSideEncryption: 'aws:kms',
    SSEKMSKeyId: process.env.EVIDENCE_KMS_KEY_ID,
  });

  const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 300 });
  return { uploadUrl, encryption: 'AES256-KMS' };
}

export async function createAudioDownloadPresignedUrl(params: {
  s3Key: string;
  baseApiUrl?: string;
  expiresInSeconds?: number;
}): Promise<string> {
  if (isMockMode() || !process.env.EVIDENCE_BUCKET) {
    const base = (params.baseApiUrl || 'http://localhost:4000').replace(/\/+$/, '');
    return `${base}/mock-evidence/${encodeURIComponent(params.s3Key)}`;
  }

  const command = new GetObjectCommand({
    Bucket: process.env.EVIDENCE_BUCKET,
    Key: params.s3Key,
  });
  return getSignedUrl(s3Client, command, {
    expiresIn: params.expiresInSeconds ?? 900, // 15-minute expiring link
  });
}
