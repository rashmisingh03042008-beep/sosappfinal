import { describe, expect, it } from 'vitest';
import {
  computeExtendedEnd,
  computeScheduledEnd,
  formatEventBridgeAtExpression,
  getTimerState,
} from '../lib/timer.js';

describe('Safe Walk timer utilities', () => {
  it('computes scheduled end and pre-expiry warning window (60s)', () => {
    const base = Date.UTC(2026, 10, 27, 10, 0, 0);
    const end = computeScheduledEnd(base, 25);
    expect(end.toISOString()).toBe('2026-11-27T10:25:00.000Z');

    // 90 seconds before end -> no pre-warning yet
    const tMinus90 = getTimerState(end.toISOString(), end.getTime() - 90_000);
    expect(tMinus90.isPreExpiryWarning).toBe(false);
    expect(tMinus90.isExpired).toBe(false);
    expect(tMinus90.remainingSeconds).toBe(90);

    // 45 seconds before end -> pre-warning active
    const tMinus45 = getTimerState(end.toISOString(), end.getTime() - 45_000);
    expect(tMinus45.isPreExpiryWarning).toBe(true);
    expect(tMinus45.isExpired).toBe(false);

    // At expiry -> expired
    const tZero = getTimerState(end.toISOString(), end.getTime());
    expect(tZero.isExpired).toBe(true);
  });

  it('extends timer from current end without losing remaining time', () => {
    const currentEnd = '2026-11-27T10:25:00.000Z';
    const nowMs = Date.UTC(2026, 10, 27, 10, 20, 0);
    const extended = computeExtendedEnd(currentEnd, 10, nowMs);
    expect(extended.toISOString()).toBe('2026-11-27T10:35:00.000Z');
  });

  it('formats EventBridge Scheduler at() expression in UTC without milliseconds', () => {
    const expr = formatEventBridgeAtExpression(new Date('2026-11-27T10:25:00.123Z'));
    expect(expr).toBe('at(2026-11-27T10:25:00)');
  });
});
