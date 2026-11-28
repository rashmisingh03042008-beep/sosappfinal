import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { AuthSession, clearStoredAuth, getStoredAuth } from '../lib/auth';
import {
  buildClientSideFallbackLinks,
  getLocationWithFallback,
  getSavedLastKnownLocation,
  readBatteryStatus,
  triggerHaptic,
} from '../lib/device';
import {
  enqueueOfflineSos,
  flushOfflineSosQueueFromClient,
  getQueuedSosCount,
} from '../lib/offlineQueue';
import { ringtonePlayer } from '../lib/ringtone';
import type {
  LocationPoint,
  SafetySession,
  SmsDispatchRecord,
  TrustedContact,
  UserProfile,
} from '../types';

export interface FakeCallRequest {
  callerName: string;
  delaySeconds: number;
  ringtone: 'classic' | 'gentle';
}

interface KavachContextValue {
  auth: AuthSession | null;
  setAuth: (auth: AuthSession | null) => void;
  signOut: () => void;

  profile: UserProfile | null;
  setProfile: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  contacts: TrustedContact[];
  setContacts: React.Dispatch<React.SetStateAction<TrustedContact[]>>;

  activeSession: SafetySession | null;
  trackingUrl: string | null;
  smsDispatches: SmsDispatchRecord[];
  fallbacks: { smsUri: string; whatsappUri: string; text: string } | null;

  loading: boolean;
  isOnline: boolean;
  queuedSosCount: number;
  statusBanner: { kind: 'info' | 'warn' | 'error' | 'safe'; message: string } | null;
  clearStatusBanner: () => void;

  disguiseLocked: boolean;
  lockDisguise: () => void;
  unlockDisguise: () => void;

  shakeCountdownActive: boolean;
  cancelShakeCountdown: () => void;

  pendingFakeCallSeconds: number | null;
  activeFakeCall: { callerName: string; ringtone: 'classic' | 'gentle' } | null;
  scheduleFakeCall: (req: FakeCallRequest) => void;
  cancelFakeCall: () => void;
  dismissActiveFakeCall: () => void;

  refreshAll: () => Promise<void>;
  triggerSos: (via?: 'button' | 'shake' | 'shortcut') => Promise<SafetySession | null>;
  startSafeWalk: (durationMinutes: number, destinationNote?: string) => Promise<SafetySession | null>;
  extendSafeWalk: (addMinutes: number) => Promise<void>;
  markSafe: () => Promise<void>;
  lastSyncTick: string | null;
  trackingIntervalSeconds: number;
}

const KavachContext = createContext<KavachContextValue | null>(null);

export function KavachProvider({ children }: { children: React.ReactNode }) {
  const [auth, setAuthState] = useState<AuthSession | null>(() => getStoredAuth());
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [contacts, setContacts] = useState<TrustedContact[]>([]);
  const [activeSession, setActiveSession] = useState<SafetySession | null>(null);
  const [trackingUrl, setTrackingUrl] = useState<string | null>(null);
  const [smsDispatches, setSmsDispatches] = useState<SmsDispatchRecord[]>([]);
  const [fallbacks, setFallbacks] = useState<{
    smsUri: string;
    whatsappUri: string;
    text: string;
  } | null>(null);

  const [loading, setLoading] = useState<boolean>(Boolean(getStoredAuth()));
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [queuedSosCount, setQueuedSosCount] = useState<number>(0);
  const [statusBanner, setStatusBanner] = useState<{
    kind: 'info' | 'warn' | 'error' | 'safe';
    message: string;
  } | null>(null);

  const [disguiseLocked, setDisguiseLocked] = useState<boolean>(false);
  const [shakeCountdownActive, setShakeCountdownActive] = useState<boolean>(false);

  const [pendingFakeCallSeconds, setPendingFakeCallSeconds] = useState<number | null>(null);
  const [activeFakeCall, setActiveFakeCall] = useState<{
    callerName: string;
    ringtone: 'classic' | 'gentle';
  } | null>(null);
  const fakeCallConfigRef = useRef<FakeCallRequest | null>(null);

  const [lastSyncTick, setLastSyncTick] = useState<string | null>(null);
  const [trackingIntervalSeconds, setTrackingIntervalSeconds] = useState<number>(5);
  const preWarningNotifiedSessionRef = useRef<string | null>(null);

  const setAuth = useCallback((next: AuthSession | null) => {
    setAuthState(next);
    if (!next) {
      setProfile(null);
      setContacts([]);
      setActiveSession(null);
      setTrackingUrl(null);
      setSmsDispatches([]);
    }
  }, []);

  const signOut = useCallback(() => {
    clearStoredAuth();
    setAuth(null);
    setDisguiseLocked(false);
  }, [setAuth]);

  const clearStatusBanner = useCallback(() => setStatusBanner(null), []);

  const refreshAll = useCallback(async () => {
    if (!auth) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [profRes, contactsRes, sessionRes] = await Promise.all([
        api.getProfile(),
        api.listContacts(),
        api.getActiveSession(),
      ]);
      setProfile(profRes.profile);
      setContacts(contactsRes.contacts);
      setActiveSession(sessionRes.session);
      setTrackingUrl(sessionRes.trackingUrl);
      setSmsDispatches(sessionRes.smsDispatches || []);

      if (profRes.profile.darkMode) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Kavach server';
      setStatusBanner({
        kind: 'warn',
        message: `${msg}. Offline SOS fallbacks (112, SMS, WhatsApp) remain ready.`,
      });
    } finally {
      setLoading(false);
      setQueuedSosCount(await getQueuedSosCount());
    }
  }, [auth]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // Dark mode sync whenever profile changes
  useEffect(() => {
    if (profile?.darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [profile?.darkMode]);

  // Network online/offline listeners + offline SOS queue flush
  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      const flushed = await flushOfflineSosQueueFromClient();
      setQueuedSosCount(await getQueuedSosCount());
      if (flushed > 0) {
        setStatusBanner({
          kind: 'info',
          message: `Connection restored. ${flushed} queued SOS alert(s) synced to server.`,
        });
        refreshAll();
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
      setStatusBanner({
        kind: 'warn',
        message: 'No network connection. SOS will queue automatically and open SMS/WhatsApp fallback.',
      });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const onSwMessage = (ev: MessageEvent) => {
      if (ev.data?.type === 'SOS_SYNCED') {
        refreshAll();
      }
    };
    navigator.serviceWorker?.addEventListener('message', onSwMessage);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
    };
  }, [refreshAll]);

  // Trigger SOS (with offline queue + SMS/WhatsApp fallback)
  const triggerSos = useCallback(
    async (via: 'button' | 'shake' | 'shortcut' = 'button'): Promise<SafetySession | null> => {
      triggerHaptic([160, 70, 160]);
      const clientRequestId =
        typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `sos-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const gps = await getLocationWithFallback(6000);
      if (gps.message) {
        setStatusBanner({
          kind: gps.status === 'ok' ? 'info' : 'warn',
          message: gps.message,
        });
      }

      const payload = {
        clientRequestId,
        location: gps.location,
        triggeredVia: via,
      };

      const fallbackBuilt = buildClientSideFallbackLinks({
        userName: profile?.name || 'Kavach User',
        phones: contacts.map((c) => c.phone),
        location: gps.location,
      });

      try {
        const res = await api.triggerSos(payload);
        setActiveSession(res.session);
        setTrackingUrl(res.trackingUrl);
        setSmsDispatches(res.smsDispatches);
        setFallbacks({
          smsUri: res.fallbacks.smsUri,
          whatsappUri: res.fallbacks.whatsappUri,
          text: res.messageBody,
        });
        const simulatedCount = res.smsDispatches.filter((dispatch) => dispatch.provider === 'mock').length;
        const submittedCount = res.smsDispatches.filter(
          (dispatch) => dispatch.provider === 'sns' && dispatch.status === 'sent',
        ).length;
        const failedCount = res.smsDispatches.filter((dispatch) => dispatch.status === 'failed').length;

        if (simulatedCount > 0) {
          setStatusBanner({
            kind: 'warn',
            message: `SOS active. SMS was simulated for ${simulatedCount} trusted contact(s) in local demo mode; no real messages were sent.`,
          });
        } else if (contacts.length === 0) {
          setStatusBanner({
            kind: 'warn',
            message: 'SOS active, but no trusted contacts are saved, so no emergency messages were sent.',
          });
        } else if (failedCount > 0) {
          setStatusBanner({
            kind: 'error',
            message: `SOS active. SMS submission failed for ${failedCount} contact(s); ${submittedCount} message(s) were accepted by AWS SNS. Use the SMS or WhatsApp fallback below.`,
          });
        } else {
          setStatusBanner({
            kind: 'info',
            message: `SOS active. ${submittedCount} message(s) submitted to AWS SNS; delivery is not confirmed by the API.`,
          });
        }
        return res.session;
      } catch (err) {
        // Queue for Background Sync & immediately expose SMS/WhatsApp fallbacks
        await enqueueOfflineSos(clientRequestId, payload);
        setQueuedSosCount(await getQueuedSosCount());
        setFallbacks(fallbackBuilt);

        const syntheticSession: SafetySession = {
          sessionId: clientRequestId,
          userId: auth?.userId || 'offline',
          userName: profile?.name || 'Kavach User',
          type: 'sos',
          status: 'active',
          token: 'offline-queued',
          extendedCount: 0,
          lastLocation: gps.location
            ? { ...(gps.location as LocationPoint), timestamp: new Date().toISOString() }
            : undefined,
          smsSentCount: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          expiresAt: Math.floor(Date.now() / 1000) + 12 * 3600,
        };
        setActiveSession(syntheticSession);
        setStatusBanner({
          kind: 'error',
          message:
            err instanceof Error
              ? `Network/API unreachable (${err.message}). SOS queued for auto-retry — use SMS or WhatsApp fallback below immediately.`
              : 'Network unreachable. SOS queued — use SMS or WhatsApp fallback below.',
        });
        return syntheticSession;
      }
    },
    [auth?.userId, contacts, profile?.name],
  );

  const startSafeWalk = useCallback(
    async (durationMinutes: number, destinationNote?: string): Promise<SafetySession | null> => {
      const gps = await getLocationWithFallback(6000);
      if (gps.message) {
        setStatusBanner({ kind: 'warn', message: gps.message });
      }
      const res = await api.startSafeWalk({
        durationMinutes,
        destinationNote: destinationNote?.trim() || undefined,
        location: gps.location,
      });
      preWarningNotifiedSessionRef.current = null;
      setActiveSession(res.session);
      setTrackingUrl(res.trackingUrl);
      setSmsDispatches([]);
      setFallbacks(null);
      triggerHaptic(80);
      return res.session;
    },
    [],
  );

  const extendSafeWalk = useCallback(
    async (addMinutes: number) => {
      if (!activeSession) return;
      const res = await api.extendSafeWalk(activeSession.sessionId, addMinutes);
      preWarningNotifiedSessionRef.current = null;
      setActiveSession(res.session);
      triggerHaptic(60);
      setStatusBanner({
        kind: 'info',
        message: `Safe Walk extended by ${addMinutes} minutes.`,
      });
    },
    [activeSession],
  );

  const markSafe = useCallback(async () => {
    if (!activeSession) return;
    triggerHaptic([50, 40, 50]);
    if (activeSession.token !== 'offline-queued') {
      await api.markSafe(activeSession.sessionId);
    }
    setActiveSession(null);
    setTrackingUrl(null);
    setSmsDispatches([]);
    setFallbacks(null);
    setStatusBanner({
      kind: 'safe',
      message: 'You are marked safe. Live tracking and any pending timers have stopped.',
    });
  }, [activeSession]);

  // Adaptive live location tracking loop (5s normal, 15s when battery < 20% & not charging)
  useEffect(() => {
    if (!activeSession || activeSession.token === 'offline-queued') return;
    if (activeSession.status === 'safe' || activeSession.status === 'cancelled') return;

    let cancelled = false;
    let timerId: number | undefined;

    const tick = async () => {
      if (cancelled) return;
      const battery = await readBatteryStatus();
      const lowBattery =
        battery.batteryPct !== undefined && battery.batteryPct < 20 && !battery.charging;
      const nextIntervalSec = lowBattery ? 15 : 5;
      setTrackingIntervalSeconds(nextIntervalSec);

      const gps = await getLocationWithFallback(4500);
      const loc = gps.location || getSavedLastKnownLocation();
      if (loc) {
        try {
          const updated = await api.postSessionLocation(activeSession.sessionId, {
            ...loc,
            ...battery,
          });
          if (!cancelled) {
            setActiveSession(updated.session);
            setLastSyncTick(new Date().toISOString());
          }
        } catch {
          // Keep trying on next tick
        }
      }

      if (!cancelled) {
        timerId = window.setTimeout(tick, nextIntervalSec * 1000);
      }
    };

    timerId = window.setTimeout(tick, 5000);

    return () => {
      cancelled = true;
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [activeSession?.sessionId, activeSession?.status, activeSession?.token]);

  // Safe Walk 60-second pre-expiry warning + expiry poll
  useEffect(() => {
    if (!activeSession || activeSession.type !== 'safewalk' || !activeSession.scheduledEndAt) {
      return;
    }
    if (activeSession.status !== 'active') return;

    const interval = window.setInterval(async () => {
      const endMs = new Date(activeSession.scheduledEndAt!).getTime();
      const remainingSec = Math.ceil((endMs - Date.now()) / 1000);

      if (
        remainingSec <= 60 &&
        remainingSec > 0 &&
        preWarningNotifiedSessionRef.current !== activeSession.sessionId
      ) {
        preWarningNotifiedSessionRef.current = activeSession.sessionId;
        triggerHaptic([120, 60, 120, 60, 120]);
        setStatusBanner({
          kind: 'warn',
          message: `Safe Walk expires in ${remainingSec}s. Tap "I am safe" or extend the timer.`,
        });
        try {
          if ('Notification' in window && Notification.permission === 'granted') {
            new Notification('Kavach Safe Walk Check-In', {
              body: `Timer expires in ${remainingSec} seconds. Confirm you are safe or extend.`,
              tag: 'kavach-safewalk-warning',
            });
          }
        } catch {
          // Android WebView does not support direct Notification constructor
        }
      }

      if (remainingSec <= 0) {
        // Refresh from backend to reflect expired_triggered state & SMS dispatches
        try {
          const fresh = await api.getActiveSession();
          if (fresh.session) {
            setActiveSession(fresh.session);
            setSmsDispatches(fresh.smsDispatches || []);
            if (fresh.session.status === 'expired_triggered') {
              setStatusBanner({
                kind: 'error',
                message: 'Safe Walk timer expired. Trusted contacts have been alerted automatically.',
              });
            }
          }
        } catch {
          // Ignore poll errors
        }
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [activeSession]);

  // Shake-to-trigger (DeviceMotion API, foreground only)
  useEffect(() => {
    if (!auth || !profile?.shakeToSos || activeSession?.status === 'active') return;

    let lastShakeAt = 0;
    let shakeHits = 0;

    const onMotion = (ev: DeviceMotionEvent) => {
      const acc = ev.accelerationIncludingGravity || ev.acceleration;
      if (!acc) return;
      const x = acc.x ?? 0;
      const y = acc.y ?? 0;
      const z = acc.z ?? 0;
      const magnitude = Math.sqrt(x * x + y * y + z * z);

      // Threshold ~26 m/s^2 detects deliberate vigorous shake
      if (magnitude > 26) {
        const now = Date.now();
        if (now - lastShakeAt < 900) {
          shakeHits += 1;
        } else {
          shakeHits = 1;
        }
        lastShakeAt = now;

        if (shakeHits >= 3) {
          shakeHits = 0;
          triggerHaptic([120, 50, 120]);
          setShakeCountdownActive(true);
        }
      }
    };

    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
  }, [auth, profile?.shakeToSos, activeSession?.status]);

  // Fake Call scheduler countdown
  useEffect(() => {
    if (pendingFakeCallSeconds === null) return;
    if (pendingFakeCallSeconds <= 0) {
      const cfg = fakeCallConfigRef.current;
      setPendingFakeCallSeconds(null);
      if (cfg) {
        setActiveFakeCall({ callerName: cfg.callerName, ringtone: cfg.ringtone });
        ringtonePlayer.start(cfg.ringtone);
        triggerHaptic([400, 200, 400, 200, 400]);
      }
      return;
    }

    const t = window.setTimeout(() => {
      setPendingFakeCallSeconds((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearTimeout(t);
  }, [pendingFakeCallSeconds]);

  const scheduleFakeCall = useCallback((req: FakeCallRequest) => {
    fakeCallConfigRef.current = req;
    if (req.delaySeconds <= 0) {
      setPendingFakeCallSeconds(0);
    } else {
      setPendingFakeCallSeconds(req.delaySeconds);
    }
  }, []);

  const cancelFakeCall = useCallback(() => {
    setPendingFakeCallSeconds(null);
    fakeCallConfigRef.current = null;
  }, []);

  const dismissActiveFakeCall = useCallback(() => {
    ringtonePlayer.stop();
    setActiveFakeCall(null);
  }, []);

  const lockDisguise = useCallback(() => {
    if (profile && profile.disguiseMode !== 'none') {
      setDisguiseLocked(true);
    }
  }, [profile]);

  const unlockDisguise = useCallback(() => {
    setDisguiseLocked(false);
  }, []);

  return (
    <KavachContext.Provider
      value={{
        auth,
        setAuth,
        signOut,
        profile,
        setProfile,
        contacts,
        setContacts,
        activeSession,
        trackingUrl,
        smsDispatches,
        fallbacks,
        loading,
        isOnline,
        queuedSosCount,
        statusBanner,
        clearStatusBanner,
        disguiseLocked,
        lockDisguise,
        unlockDisguise,
        shakeCountdownActive,
        cancelShakeCountdown: () => setShakeCountdownActive(false),
        pendingFakeCallSeconds,
        activeFakeCall,
        scheduleFakeCall,
        cancelFakeCall,
        dismissActiveFakeCall,
        refreshAll,
        triggerSos,
        startSafeWalk,
        extendSafeWalk,
        markSafe,
        lastSyncTick,
        trackingIntervalSeconds,
      }}
    >
      {children}
    </KavachContext.Provider>
  );
}

export function useKavach(): KavachContextValue {
  const ctx = useContext(KavachContext);
  if (!ctx) throw new Error('useKavach must be used inside KavachProvider');
  return ctx;
}
