export const SAFE_WALK_PRE_WARNING_SECONDS = 60;
export const SESSION_TTL_HOURS = 12;

export function computeScheduledEnd(nowMs: number, durationMinutes: number): Date {
  return new Date(nowMs + Math.round(durationMinutes * 60 * 1000));
}

export function computeExtendedEnd(currentEndIso: string, addMinutes: number, nowMs = Date.now()): Date {
  const currentEndMs = new Date(currentEndIso).getTime();
  const baseMs = Number.isNaN(currentEndMs) ? nowMs : Math.max(nowMs, currentEndMs);
  return new Date(baseMs + Math.round(addMinutes * 60 * 1000));
}

export function computeSessionTtlEpochSeconds(nowMs = Date.now()): number {
  return Math.floor(nowMs / 1000) + SESSION_TTL_HOURS * 3600;
}

export function computeReportTtlEpochSeconds(nowMs = Date.now()): number {
  return Math.floor(nowMs / 1000) + 30 * 24 * 3600;
}

export function getTimerState(
  scheduledEndIso: string,
  nowMs = Date.now(),
): {
  remainingSeconds: number;
  isExpired: boolean;
  isPreExpiryWarning: boolean;
} {
  const endMs = new Date(scheduledEndIso).getTime();
  if (Number.isNaN(endMs)) {
    return { remainingSeconds: 0, isExpired: true, isPreExpiryWarning: false };
  }
  const remainingSeconds = Math.max(0, Math.ceil((endMs - nowMs) / 1000));
  const isExpired = endMs <= nowMs;
  const isPreExpiryWarning = !isExpired && remainingSeconds <= SAFE_WALK_PRE_WARNING_SECONDS;
  return { remainingSeconds, isExpired, isPreExpiryWarning };
}

/**
 * Formats an ISO Date into AWS EventBridge Scheduler one-time expression: at(yyyy-mm-ddThh:mm:ss)
 */
export function formatEventBridgeAtExpression(date: Date): string {
  const isoWithoutMs = date.toISOString().slice(0, 19);
  return `at(${isoWithoutMs})`;
}
