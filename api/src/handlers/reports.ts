import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import crypto from 'node:crypto';
import {
  computeReportDecayWeight,
  distanceMeters,
  encodeGeohash,
  getGeohashNeighborhood,
} from '../lib/geohash.js';
import { AppError, created, handleError, ok, parseJsonBody, requireUserId } from '../lib/http.js';
import { logger } from '../lib/logger.js';
import { getDataStore } from '../lib/store.js';
import { computeReportTtlEpochSeconds } from '../lib/timer.js';
import { reportCreateSchema, reportQuerySchema } from '../lib/validation.js';
import type { CommunityCluster, CommunityReport, ReportCategory } from '../types.js';

const MINIMUM_REPORTS_FOR_PUBLIC_DISPLAY = 2;

export function clusterCommunityReports(
  reports: CommunityReport[],
  originLat: number,
  originLng: number,
  radiusKm: number,
  nowMs = Date.now(),
): { clusters: CommunityCluster[]; pendingSingleCount: number } {
  const byCell = new Map<string, CommunityReport[]>();
  const radiusMeters = radiusKm * 1000;

  for (const r of reports) {
    if (distanceMeters(originLat, originLng, r.lat, r.lng) <= radiusMeters) {
      const list = byCell.get(r.geohash5) || [];
      list.push(r);
      byCell.set(r.geohash5, list);
    }
  }

  const clusters: CommunityCluster[] = [];
  let pendingSingleCount = 0;

  for (const [geohash5, items] of byCell.entries()) {
    const activeItems = items.filter((r) => computeReportDecayWeight(r.createdAt, nowMs) > 0);
    if (activeItems.length < MINIMUM_REPORTS_FOR_PUBLIC_DISPLAY) {
      pendingSingleCount += activeItems.length;
      continue;
    }

    let weightedScore = 0;
    let latSum = 0;
    let lngSum = 0;
    const categoryWeights: Record<ReportCategory, number> = {
      poor_lighting: 0,
      harassment: 0,
      isolated: 0,
      other: 0,
    };

    for (const r of activeItems) {
      const w = computeReportDecayWeight(r.createdAt, nowMs);
      weightedScore += w;
      latSum += r.lat;
      lngSum += r.lng;
      categoryWeights[r.category] += w;
    }

    const dominantCategory = (Object.entries(categoryWeights).sort((a, b) => b[1] - a[1])[0]?.[0] ||
      'other') as ReportCategory;

    const sorted = [...activeItems].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    clusters.push({
      geohash5,
      centerLat: Number((latSum / activeItems.length).toFixed(6)),
      centerLng: Number((lngSum / activeItems.length).toFixed(6)),
      count: activeItems.length,
      weightedScore: Number(weightedScore.toFixed(2)),
      dominantCategory,
      latestReportAt: sorted[0].createdAt,
      notes: sorted
        .filter((r) => Boolean(r.note))
        .slice(0, 5)
        .map((r) => ({
          category: r.category,
          note: r.note!,
          createdAt: r.createdAt,
        })),
    });
  }

  return {
    clusters: clusters.sort((a, b) => b.weightedScore - a.weightedScore),
    pendingSingleCount,
  };
}

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  try {
    const userId = requireUserId(event);
    const store = getDataStore();
    const method = event.requestContext.http.method.toUpperCase();

    if (method === 'GET') {
      const parsed = reportQuerySchema.parse(event.queryStringParameters || {});
      const neighborhood = getGeohashNeighborhood(parsed.lat, parsed.lng, 5);
      const rawReports = await store.queryReportsByGeohashes(neighborhood);
      const { clusters, pendingSingleCount } = clusterCommunityReports(
        rawReports,
        parsed.lat,
        parsed.lng,
        parsed.radiusKm,
      );
      return ok({
        clusters,
        pendingSingleCount,
        minimumThreshold: MINIMUM_REPORTS_FOR_PUBLIC_DISPLAY,
        decayDays: 30,
      });
    }

    if (method === 'POST') {
      // Rate limit: max 5 community reports per hour per user
      const rate = await store.checkAndIncrementRateLimit(userId, 'community_report', 5, 3600);
      if (!rate.allowed) {
        throw new AppError(
          429,
          'RATE_LIMITED',
          `Report rate limit reached. Try again in ${Math.ceil(rate.retryAfterSeconds / 60)} minutes.`,
        );
      }

      const parsed = reportCreateSchema.parse(parseJsonBody(event));
      const now = new Date();
      const report: CommunityReport = {
        reportId: crypto.randomUUID(),
        userId,
        geohash5: encodeGeohash(parsed.lat, parsed.lng, 5),
        lat: parsed.lat,
        lng: parsed.lng,
        category: parsed.category,
        note: parsed.note,
        createdAt: now.toISOString(),
        expiresAt: computeReportTtlEpochSeconds(now.getTime()),
      };

      await store.saveReport(report);

      // Check how many reports now exist in this geohash cell
      const cellReports = await store.queryReportsByGeohashes([report.geohash5]);
      const published = cellReports.length >= MINIMUM_REPORTS_FOR_PUBLIC_DISPLAY;

      logger.info('Community safety report submitted', {
        action: 'report_create',
        userId,
        geohash5: report.geohash5,
        category: report.category,
        published,
      });

      return created({
        report,
        published,
        cellReportCount: cellReports.length,
        minimumThreshold: MINIMUM_REPORTS_FOR_PUBLIC_DISPLAY,
      });
    }

    throw new AppError(400, 'BAD_REQUEST', 'Unsupported reports method');
  } catch (error) {
    return handleError(error);
  }
}
