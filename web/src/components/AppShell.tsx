import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Clock,
  EyeOff,
  Home,
  MapPin,
  PhoneIncoming,
  Settings,
  Shield,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useKavach } from '../context/KavachContext';

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    profile,
    activeSession,
    isOnline,
    queuedSosCount,
    statusBanner,
    clearStatusBanner,
    lockDisguise,
    pendingFakeCallSeconds,
    cancelFakeCall,
  } = useKavach();

  const navItems = [
    { to: '/', label: 'Home', icon: Home },
    { to: '/safewalk', label: 'Walk', icon: Clock },
    { to: '/map', label: 'Map', icon: MapPin },
    { to: '/contacts', label: 'Contacts', icon: Users },
    { to: '/settings', label: 'More', icon: Settings },
  ];

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-paper text-ink dark:bg-night dark:text-[#F4F1EC]">
      {/* Calm Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-paper-border bg-paper px-4 py-3 dark:border-night-border dark:bg-night">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-ink text-paper dark:bg-[#F4F1EC] dark:text-ink">
            <Shield className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <span className="font-display text-lg font-bold tracking-tight">Kavach</span>
            <div className="flex items-center gap-2 text-[11px] text-ink-muted dark:text-[#9AA1AE]">
              {!isOnline ? (
                <span className="inline-flex items-center gap-1 font-medium text-signal">
                  <WifiOff className="h-3 w-3" aria-hidden="true" />
                  Offline mode
                </span>
              ) : activeSession ? (
                <span className="font-semibold text-signal">
                  {activeSession.type === 'sos' ? 'SOS Active' : 'Safe Walk Active'}
                </span>
              ) : (
                <span>Ready</span>
              )}
              {queuedSosCount > 0 && <span>· {queuedSosCount} queued</span>}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <NavLink
            to="/fakecall"
            aria-label="Fake incoming call"
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-paper-border bg-white px-2.5 text-xs font-medium text-ink transition-colors hover:bg-paper-subtle dark:border-night-border dark:bg-night-surface dark:text-[#F4F1EC]"
          >
            <PhoneIncoming className="h-4 w-4" aria-hidden="true" />
            <span>Fake Call</span>
          </NavLink>

          {profile && profile.disguiseMode !== 'none' && (
            <button
              type="button"
              onClick={lockDisguise}
              aria-label="Hide Kavach behind disguise screen"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-paper-border bg-white text-ink transition-colors hover:bg-paper-subtle dark:border-night-border dark:bg-night-surface dark:text-[#F4F1EC]"
            >
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      {/* Pending Fake Call Bar */}
      {pendingFakeCallSeconds !== null && pendingFakeCallSeconds > 0 && (
        <div className="flex items-center justify-between border-b border-paper-border bg-paper-subtle px-4 py-2 text-xs dark:border-night-border dark:bg-night-surface">
          <span>
            Fake call ringing in <strong className="tabular-nums">{pendingFakeCallSeconds}s</strong>
          </span>
          <button
            type="button"
            onClick={cancelFakeCall}
            className="font-semibold text-signal underline"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Status / Error / Warning Banner */}
      {statusBanner && (
        <div
          role="status"
          aria-live="polite"
          className={`mx-4 mt-3 flex items-start justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
            statusBanner.kind === 'error'
              ? 'border-signal bg-signal-soft text-signal dark:bg-[#2A1215]'
              : statusBanner.kind === 'safe'
                ? 'border-safe bg-safe-soft text-safe dark:bg-[#10261B] dark:text-[#7ED4A6]'
                : statusBanner.kind === 'warn'
                  ? 'border-[#B45309]/40 bg-[#FEF3C7] text-[#92400E] dark:bg-[#2B200B] dark:text-[#FCD34D]'
                  : 'border-paper-border bg-white text-ink dark:border-night-border dark:bg-night-surface dark:text-[#F4F1EC]'
          }`}
        >
          <span>{statusBanner.message}</span>
          <button
            type="button"
            onClick={clearStatusBanner}
            aria-label="Dismiss notification"
            className="shrink-0 p-0.5 opacity-75 hover:opacity-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="flex flex-1 flex-col px-4 pb-24 pt-4">{children}</main>

      {/* Bottom Navigation */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 left-1/2 z-20 grid w-full max-w-md -translate-x-1/2 grid-cols-5 border-t border-paper-border bg-paper dark:border-night-border dark:bg-night"
      >
        {navItems.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                isActive
                  ? 'text-ink dark:text-[#F4F1EC] font-semibold'
                  : 'text-ink-muted hover:text-ink dark:text-[#9AA1AE] dark:hover:text-[#F4F1EC]'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  className={`h-5 w-5 ${isActive ? 'stroke-[2.25]' : 'stroke-[1.75]'}`}
                  aria-hidden="true"
                />
                <span>{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
