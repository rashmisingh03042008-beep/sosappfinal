import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  DeleteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AudioEvidenceItem,
  CommunityReport,
  LocationPoint,
  SafetySession,
  SmsDispatchRecord,
  TrustedContact,
  UserProfile,
} from '../types.js';
import { DEFAULT_SOS_TEMPLATE } from './messages.js';

export interface DataStore {
  getProfile(userId: string): Promise<UserProfile>;
  saveProfile(profile: UserProfile): Promise<void>;

  listContacts(userId: string): Promise<TrustedContact[]>;
  saveContact(contact: TrustedContact): Promise<void>;
  deleteContact(userId: string, contactId: string): Promise<void>;

  getSession(sessionId: string): Promise<SafetySession | null>;
  getSessionByToken(token: string): Promise<SafetySession | null>;
  getActiveSessionForUser(userId: string): Promise<SafetySession | null>;
  saveSession(session: SafetySession): Promise<void>;
  appendLocationPoint(sessionId: string, point: LocationPoint, ttlEpochSeconds: number): Promise<void>;
  listLocationPoints(sessionId: string, limit?: number): Promise<LocationPoint[]>;

  getIdempotentResponse<T>(userId: string, clientRequestId: string): Promise<T | null>;
  saveIdempotentResponse<T>(userId: string, clientRequestId: string, payload: T, ttlEpochSeconds: number): Promise<void>;

  checkAndIncrementRateLimit(userId: string, action: string, maxRequests: number, windowSeconds: number): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }>;

  saveReport(report: CommunityReport): Promise<void>;
  queryReportsByGeohashes(geohashes: string[]): Promise<CommunityReport[]>;

  saveEvidenceItem(item: AudioEvidenceItem): Promise<void>;
  listEvidenceItems(sessionId: string): Promise<AudioEvidenceItem[]>;

  logSmsDispatch(record: SmsDispatchRecord): Promise<void>;
  listSmsDispatches(sessionId?: string): Promise<SmsDispatchRecord[]>;
}

function defaultProfile(userId: string): UserProfile {
  const now = new Date().toISOString();
  return {
    userId,
    name: userId === 'demo-user-ananya' ? 'Ananya Sharma' : 'Kavach User',
    phone: userId === 'demo-user-ananya' ? '+919876543210' : undefined,
    email: userId === 'demo-user-ananya' ? 'ananya@kavach.local' : undefined,
    sosMessageTemplate: DEFAULT_SOS_TEMPLATE,
    disguiseMode: 'none',
    disguisePin: '2580',
    shakeToSos: false,
    darkMode: false,
    onboardingComplete: userId === 'demo-user-ananya',
    createdAt: now,
    updatedAt: now,
  };
}

// ============================================================================
// DynamoDB Single-Table Implementation
// ============================================================================
class DynamoDataStore implements DataStore {
  private readonly doc: DynamoDBDocumentClient;
  private readonly tableName: string;

  constructor(tableName: string) {
    const client = new DynamoDBClient({});
    this.doc = DynamoDBDocumentClient.from(client, {
      marshallOptions: { removeUndefinedValues: true },
    });
    this.tableName = tableName;
  }

  async getProfile(userId: string): Promise<UserProfile> {
    const res = await this.doc.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: `USER#${userId}`, SK: 'PROFILE' },
      }),
    );
    if (res.Item) return res.Item as UserProfile;
    const profile = defaultProfile(userId);
    await this.saveProfile(profile);
    return profile;
  }

  async saveProfile(profile: UserProfile): Promise<void> {
    await this.doc.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `USER#${profile.userId}`,
          SK: 'PROFILE',
          ...profile,
        },
      }),
    );
  }

  async listContacts(userId: string): Promise<TrustedContact[]> {
    const res = await this.doc.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
        ExpressionAttributeValues: {
          ':pk': `USER#${userId}`,
          ':sk': 'CONTACT#',
        },
      }),
    );
    const items = (res.Items || []) as TrustedContact[];
    return items.sort((a, b) => a.priority - b.priority || a.createdAt.localeCompare(b.createdAt));
  }

  async saveContact(contact: TrustedContact): Promise<void> {
    await this.doc.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `USER#${contact.userId}`,
          SK: `CONTACT#${contact.contactId}`,
          ...contact,
        },
      }),
    );
  }

  async deleteContact(userId: string, contactId: string): Promise<void> {
    await this.doc.send(
      new DeleteCommand({
        TableName: this.tableName,
        Key: {
          PK: `USER#${userId}`,
          SK: `CONTACT#${contactId}`,
        },
      }),
    );
  }

  async getSession(sessionId: string): Promise<SafetySession | null> {
    const res = await this.doc.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: `SESSION#${sessionId}`, SK: 'META' },
      }),
    );
    return (res.Item as SafetySession | undefined) ?? null;
  }

  async getSessionByToken(token: string): Promise<SafetySession | null> {
    const res = await this.doc.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'GSI1',
        KeyConditionExpression: 'GSI1PK = :pk AND GSI1SK = :sk',
        ExpressionAttributeValues: {
          ':pk': `TOKEN#${token}`,
          ':sk': 'SESSION',
        },
        Limit: 1,
      }),
    );
    return (res.Items?.[0] as SafetySession | undefined) ?? null;
  }

  async getActiveSessionForUser(userId: string): Promise<SafetySession | null> {
    const res = await this.doc.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'GSI2',
        KeyConditionExpression: 'GSI2PK = :pk AND begins_with(GSI2SK, :sk)',
        ExpressionAttributeValues: {
          ':pk': `USER#${userId}`,
          ':sk': 'SESSION#',
        },
        ScanIndexForward: false,
        Limit: 10,
      }),
    );
    const sessions = (res.Items || []) as SafetySession[];
    return (
      sessions.find((s) => s.status === 'active' || s.status === 'expired_triggered') ?? null
    );
  }

  async saveSession(session: SafetySession): Promise<void> {
    await this.doc.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `SESSION#${session.sessionId}`,
          SK: 'META',
          GSI1PK: `TOKEN#${session.token}`,
          GSI1SK: 'SESSION',
          GSI2PK: `USER#${session.userId}`,
          GSI2SK: `SESSION#${session.createdAt}`,
          ...session,
        },
      }),
    );
  }

  async appendLocationPoint(
    sessionId: string,
    point: LocationPoint,
    ttlEpochSeconds: number,
  ): Promise<void> {
    await this.doc.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `SESSION#${sessionId}`,
          SK: `LOC#${point.timestamp}`,
          expiresAt: ttlEpochSeconds,
          ...point,
        },
      }),
    );
  }

  async listLocationPoints(sessionId: string, limit = 120): Promise<LocationPoint[]> {
    const res = await this.doc.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
        ExpressionAttributeValues: {
          ':pk': `SESSION#${sessionId}`,
          ':sk': 'LOC#',
        },
        ScanIndexForward: false,
        Limit: limit,
      }),
    );
    const items = (res.Items || []) as LocationPoint[];
    return items.reverse();
  }

  async getIdempotentResponse<T>(userId: string, clientRequestId: string): Promise<T | null> {
    const res = await this.doc.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: `IDEMPOTENCY#${userId}#${clientRequestId}`,
          SK: 'META',
        },
      }),
    );
    return (res.Item?.payload as T | undefined) ?? null;
  }

  async saveIdempotentResponse<T>(
    userId: string,
    clientRequestId: string,
    payload: T,
    ttlEpochSeconds: number,
  ): Promise<void> {
    await this.doc.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `IDEMPOTENCY#${userId}#${clientRequestId}`,
          SK: 'META',
          payload,
          expiresAt: ttlEpochSeconds,
        },
      }),
    );
  }

  async checkAndIncrementRateLimit(
    userId: string,
    action: string,
    maxRequests: number,
    windowSeconds: number,
  ): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const windowBucket = Math.floor(nowSeconds / windowSeconds);
    const windowEnd = (windowBucket + 1) * windowSeconds;
    const retryAfterSeconds = Math.max(1, windowEnd - nowSeconds);

    const res = await this.doc.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: {
          PK: `RATELIMIT#${userId}#${action}`,
          SK: `WINDOW#${windowBucket}`,
        },
        UpdateExpression: 'ADD #cnt :inc SET expiresAt = if_not_exists(expiresAt, :exp)',
        ExpressionAttributeNames: { '#cnt': 'count' },
        ExpressionAttributeValues: { ':inc': 1, ':exp': windowEnd + 60 },
        ReturnValues: 'UPDATED_NEW',
      }),
    );

    const count = Number(res.Attributes?.count ?? 1);
    return {
      allowed: count <= maxRequests,
      remaining: Math.max(0, maxRequests - count),
      retryAfterSeconds,
    };
  }

  async saveReport(report: CommunityReport): Promise<void> {
    await this.doc.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `GEO#${report.geohash5}`,
          SK: `REPORT#${report.createdAt}#${report.reportId}`,
          GSI2PK: `USER#${report.userId}`,
          GSI2SK: `REPORT#${report.createdAt}`,
          ...report,
        },
      }),
    );
  }

  async queryReportsByGeohashes(geohashes: string[]): Promise<CommunityReport[]> {
    const nowEpoch = Math.floor(Date.now() / 1000);
    const results = await Promise.all(
      geohashes.map(async (gh) => {
        const res = await this.doc.send(
          new QueryCommand({
            TableName: this.tableName,
            KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
            ExpressionAttributeValues: {
              ':pk': `GEO#${gh}`,
              ':sk': 'REPORT#',
            },
          }),
        );
        return (res.Items || []) as CommunityReport[];
      }),
    );
    return results.flat().filter((r) => r.expiresAt > nowEpoch);
  }

  async saveEvidenceItem(item: AudioEvidenceItem): Promise<void> {
    await this.doc.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `SESSION#${item.sessionId}`,
          SK: `EVIDENCE#${String(item.chunkIndex).padStart(4, '0')}#${item.evidenceId}`,
          ...item,
        },
      }),
    );
  }

  async listEvidenceItems(sessionId: string): Promise<AudioEvidenceItem[]> {
    const res = await this.doc.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
        ExpressionAttributeValues: {
          ':pk': `SESSION#${sessionId}`,
          ':sk': 'EVIDENCE#',
        },
      }),
    );
    return (res.Items || []) as AudioEvidenceItem[];
  }

  async logSmsDispatch(record: SmsDispatchRecord): Promise<void> {
    await this.doc.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `SESSION#${record.sessionId}`,
          SK: `SMS#${record.sentAt}#${record.id}`,
          expiresAt: Math.floor(Date.now() / 1000) + 12 * 3600,
          ...record,
        },
      }),
    );
  }

  async listSmsDispatches(sessionId?: string): Promise<SmsDispatchRecord[]> {
    if (!sessionId) return [];
    const res = await this.doc.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
        ExpressionAttributeValues: {
          ':pk': `SESSION#${sessionId}`,
          ':sk': 'SMS#',
        },
      }),
    );
    return (res.Items || []) as SmsDispatchRecord[];
  }
}

// ============================================================================
// File-Backed Local Mock Store (for zero-AWS-credential demos & unit tests)
// ============================================================================
interface MockDbSnapshot {
  profiles: Record<string, UserProfile>;
  contacts: Record<string, TrustedContact[]>;
  sessions: Record<string, SafetySession>;
  locations: Record<string, LocationPoint[]>;
  idempotency: Record<string, { payload: unknown; expiresAt: number }>;
  rateLimits: Record<string, { count: number; windowEnd: number }>;
  reports: CommunityReport[];
  evidence: Record<string, AudioEvidenceItem[]>;
  smsOutbox: SmsDispatchRecord[];
}

export class MockFileDataStore implements DataStore {
  private readonly filePath: string;
  private state: MockDbSnapshot;

  constructor(filePath?: string) {
    this.filePath =
      filePath ||
      path.resolve(process.cwd(), process.env.MOCK_DB_FILE || '.kavach-mock-db.json');
    this.state = this.load();
  }

  private load(): MockDbSnapshot {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        return JSON.parse(raw) as MockDbSnapshot;
      }
    } catch {
      // Fall back to empty snapshot if corrupted
    }
    return {
      profiles: {},
      contacts: {},
      sessions: {},
      locations: {},
      idempotency: {},
      rateLimits: {},
      reports: [],
      evidence: {},
      smsOutbox: [],
    };
  }

  private persist(): void {
    try {
      fs.writeFileSync(this.filePath, JSON.stringify(this.state, null, 2), 'utf8');
    } catch {
      // Ignore write failures in read-only test contexts
    }
  }

  reload(): void {
    this.state = this.load();
  }

  async getProfile(userId: string): Promise<UserProfile> {
    if (!this.state.profiles[userId]) {
      this.state.profiles[userId] = defaultProfile(userId);
      this.persist();
    }
    return this.state.profiles[userId];
  }

  async saveProfile(profile: UserProfile): Promise<void> {
    this.state.profiles[profile.userId] = profile;
    this.persist();
  }

  async listContacts(userId: string): Promise<TrustedContact[]> {
    const list = this.state.contacts[userId] || [];
    return [...list].sort((a, b) => a.priority - b.priority || a.createdAt.localeCompare(b.createdAt));
  }

  async saveContact(contact: TrustedContact): Promise<void> {
    const list = this.state.contacts[contact.userId] || [];
    const idx = list.findIndex((c) => c.contactId === contact.contactId);
    if (idx >= 0) {
      list[idx] = contact;
    } else {
      list.push(contact);
    }
    this.state.contacts[contact.userId] = list;
    this.persist();
  }

  async deleteContact(userId: string, contactId: string): Promise<void> {
    const list = this.state.contacts[userId] || [];
    this.state.contacts[userId] = list.filter((c) => c.contactId !== contactId);
    this.persist();
  }

  async getSession(sessionId: string): Promise<SafetySession | null> {
    const s = this.state.sessions[sessionId];
    if (!s) return null;
    if (s.expiresAt <= Math.floor(Date.now() / 1000)) return null;
    return s;
  }

  async getSessionByToken(token: string): Promise<SafetySession | null> {
    const now = Math.floor(Date.now() / 1000);
    return (
      Object.values(this.state.sessions).find((s) => s.token === token && s.expiresAt > now) ?? null
    );
  }

  async getActiveSessionForUser(userId: string): Promise<SafetySession | null> {
    const now = Math.floor(Date.now() / 1000);
    const matches = Object.values(this.state.sessions)
      .filter(
        (s) =>
          s.userId === userId &&
          s.expiresAt > now &&
          (s.status === 'active' || s.status === 'expired_triggered'),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return matches[0] ?? null;
  }

  async saveSession(session: SafetySession): Promise<void> {
    this.state.sessions[session.sessionId] = session;
    this.persist();
  }

  async appendLocationPoint(sessionId: string, point: LocationPoint): Promise<void> {
    const arr = this.state.locations[sessionId] || [];
    arr.push(point);
    this.state.locations[sessionId] = arr.slice(-200);
    this.persist();
  }

  async listLocationPoints(sessionId: string, limit = 120): Promise<LocationPoint[]> {
    const arr = this.state.locations[sessionId] || [];
    return arr.slice(-limit);
  }

  async getIdempotentResponse<T>(userId: string, clientRequestId: string): Promise<T | null> {
    const key = `${userId}#${clientRequestId}`;
    const entry = this.state.idempotency[key];
    if (!entry) return null;
    if (entry.expiresAt <= Math.floor(Date.now() / 1000)) {
      delete this.state.idempotency[key];
      return null;
    }
    return entry.payload as T;
  }

  async saveIdempotentResponse<T>(
    userId: string,
    clientRequestId: string,
    payload: T,
    ttlEpochSeconds: number,
  ): Promise<void> {
    this.state.idempotency[`${userId}#${clientRequestId}`] = {
      payload,
      expiresAt: ttlEpochSeconds,
    };
    this.persist();
  }

  async checkAndIncrementRateLimit(
    userId: string,
    action: string,
    maxRequests: number,
    windowSeconds: number,
  ): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const bucket = Math.floor(nowSeconds / windowSeconds);
    const key = `${userId}#${action}#${bucket}`;
    const windowEnd = (bucket + 1) * windowSeconds;
    const retryAfterSeconds = Math.max(1, windowEnd - nowSeconds);

    const existing = this.state.rateLimits[key];
    const count = (existing ? existing.count : 0) + 1;
    this.state.rateLimits[key] = { count, windowEnd };
    this.persist();

    return {
      allowed: count <= maxRequests,
      remaining: Math.max(0, maxRequests - count),
      retryAfterSeconds,
    };
  }

  async saveReport(report: CommunityReport): Promise<void> {
    this.state.reports.push(report);
    this.persist();
  }

  async queryReportsByGeohashes(geohashes: string[]): Promise<CommunityReport[]> {
    const nowEpoch = Math.floor(Date.now() / 1000);
    const set = new Set(geohashes);
    return this.state.reports.filter((r) => set.has(r.geohash5) && r.expiresAt > nowEpoch);
  }

  async saveEvidenceItem(item: AudioEvidenceItem): Promise<void> {
    const list = this.state.evidence[item.sessionId] || [];
    list.push(item);
    this.state.evidence[item.sessionId] = list;
    this.persist();
  }

  async listEvidenceItems(sessionId: string): Promise<AudioEvidenceItem[]> {
    return (this.state.evidence[sessionId] || []).sort((a, b) => a.chunkIndex - b.chunkIndex);
  }

  async logSmsDispatch(record: SmsDispatchRecord): Promise<void> {
    this.state.smsOutbox.push(record);
    if (this.state.smsOutbox.length > 200) {
      this.state.smsOutbox = this.state.smsOutbox.slice(-200);
    }
    this.persist();
  }

  async listSmsDispatches(sessionId?: string): Promise<SmsDispatchRecord[]> {
    if (!sessionId) return [...this.state.smsOutbox].reverse();
    return this.state.smsOutbox.filter((r) => r.sessionId === sessionId).reverse();
  }
}

let singletonStore: DataStore | null = null;

export function getDataStore(): DataStore {
  if (singletonStore) return singletonStore;
  const isMock = process.env.MOCK_MODE === 'true' || !process.env.TABLE_NAME;
  singletonStore = isMock
    ? new MockFileDataStore()
    : new DynamoDataStore(process.env.TABLE_NAME!);
  return singletonStore;
}

export function setDataStoreForTests(store: DataStore | null): void {
  singletonStore = store;
}
