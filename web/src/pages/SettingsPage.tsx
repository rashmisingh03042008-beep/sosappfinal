import React, { useState } from 'react';
import { EyeOff, LogOut, Moon, Shield, Smartphone, Sun } from 'lucide-react';
import { useKavach } from '../context/KavachContext';
import { api } from '../lib/api';
import type { DisguiseMode } from '../types';

export function SettingsPage() {
  const { profile, setProfile, signOut, lockDisguise } = useKavach();

  const [name, setName] = useState(profile?.name || '');
  const [disguiseMode, setDisguiseMode] = useState<DisguiseMode>(profile?.disguiseMode || 'none');
  const [disguisePin, setDisguisePin] = useState(profile?.disguisePin || '2580');
  const [shakeToSos, setShakeToSos] = useState(profile?.shakeToSos || false);
  const [darkMode, setDarkMode] = useState(profile?.darkMode || false);
  const [template, setTemplate] = useState(profile?.sosMessageTemplate || '');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    setError(null);
    if (!/^\d{4,6}$/.test(disguisePin)) {
      setError('Secret PIN must be 4 to 6 digits.');
      return;
    }

    setBusy(true);
    try {
      const res = await api.updateProfile({
        name: name.trim() || 'Kavach User',
        disguiseMode,
        disguisePin,
        shakeToSos,
        darkMode,
        sosMessageTemplate: template.trim(),
      });
      setProfile(res.profile);
      setSavedMsg('Settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings');
    } finally {
      setBusy(false);
    }
  };

  const toggleShake = async () => {
    const next = !shakeToSos;
    if (next) {
      const DME = window.DeviceMotionEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (DME && typeof DME.requestPermission === 'function') {
        try {
          const perm = await DME.requestPermission();
          if (perm !== 'granted') {
            setError('Motion sensor permission was denied by the browser.');
            return;
          }
        } catch {
          // Proceed on non-iOS browsers
        }
      }
    }
    setShakeToSos(next);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold">Settings & Discretion</h1>
        <p className="mt-0.5 text-sm text-ink-muted dark:text-[#9AA1AE]">
          Configure disguise mode, message templates, and privacy controls.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        {/* Identity & Appearance */}
        <section className="space-y-3 rounded-2xl border border-paper-border bg-white p-4 dark:border-night-border dark:bg-night-surface">
          <h2 className="font-sans text-sm font-bold uppercase tracking-wider text-ink-muted dark:text-[#9AA1AE]">
            Profile & Display
          </h2>
          <div>
            <label className="mb-1 block text-xs font-medium">Your Name (shown in alerts)</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-paper-border bg-paper px-3 text-sm dark:border-night-border dark:bg-night"
            />
          </div>

          <div className="flex items-center justify-between pt-1">
            <div>
              <div className="text-sm font-semibold">Night Dark Mode</div>
              <div className="text-xs text-ink-muted dark:text-[#9AA1AE]">
                Low-glare interface for night travel
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-pressed={darkMode}
              className="flex min-h-[48px] items-center gap-2 rounded-xl border border-paper-border px-3.5 text-xs font-semibold dark:border-night-border"
            >
              {darkMode ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              {darkMode ? 'Dark' : 'Light'}
            </button>
          </div>
        </section>

        {/* Disguise Mode */}
        <section className="space-y-3 rounded-2xl border border-paper-border bg-white p-4 dark:border-night-border dark:bg-night-surface">
          <h2 className="font-sans text-sm font-bold uppercase tracking-wider text-ink-muted dark:text-[#9AA1AE]">
            Discreet App Disguise
          </h2>
          <div className="grid grid-cols-3 gap-2">
            {(['none', 'calculator', 'notes'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setDisguiseMode(m)}
                className={`min-h-[48px] rounded-xl border text-xs font-semibold capitalize ${
                  disguiseMode === m
                    ? 'border-ink bg-ink text-paper dark:border-[#F4F1EC] dark:bg-[#F4F1EC] dark:text-ink'
                    : 'border-paper-border bg-paper dark:border-night-border dark:bg-night'
                }`}
              >
                {m === 'none' ? 'Off' : m}
              </button>
            ))}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">
              Secret Unlock PIN (4–6 digits)
            </label>
            <input
              type="text"
              inputMode="numeric"
              pattern="\d{4,6}"
              value={disguisePin}
              onChange={(e) => setDisguisePin(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-paper-border bg-paper px-3 text-sm tabular-nums dark:border-night-border dark:bg-night"
            />
            <p className="mt-1 text-xs text-ink-muted dark:text-[#9AA1AE]">
              In Calculator mode, type your PIN and press <strong>=</strong> to reveal Kavach. In
              Notes mode, type your PIN into the search bar.
            </p>
          </div>

          {profile?.disguiseMode !== 'none' && (
            <button
              type="button"
              onClick={lockDisguise}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-ink text-sm font-semibold dark:border-[#F4F1EC]"
            >
              <EyeOff className="h-4 w-4" aria-hidden="true" />
              Test Disguise Screen Now
            </button>
          )}
        </section>

        {/* Shake & Shortcut */}
        <section className="space-y-3 rounded-2xl border border-paper-border bg-white p-4 dark:border-night-border dark:bg-night-surface">
          <h2 className="font-sans text-sm font-bold uppercase tracking-wider text-ink-muted dark:text-[#9AA1AE]">
            Triggers & Quick Access
          </h2>

          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-sm font-semibold">Shake-to-Trigger SOS</div>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-muted dark:text-[#9AA1AE]">
                Works only while Kavach is open in the foreground (browser restriction). Triggers
                the 5-second cancel window before sending alerts.
              </p>
            </div>
            <button
              type="button"
              onClick={toggleShake}
              aria-pressed={shakeToSos}
              className={`min-h-[44px] shrink-0 rounded-xl px-3.5 text-xs font-semibold ${
                shakeToSos
                  ? 'bg-ink text-paper dark:bg-[#F4F1EC] dark:text-ink'
                  : 'border border-paper-border dark:border-night-border'
              }`}
            >
              {shakeToSos ? 'Enabled' : 'Disabled'}
            </button>
          </div>

          <div className="rounded-xl bg-paper-subtle p-3 text-xs leading-relaxed text-ink-muted dark:bg-night-elevated dark:text-[#9AA1AE]">
            <div className="flex items-center gap-1.5 font-semibold text-ink dark:text-[#F4F1EC]">
              <Smartphone className="h-4 w-4" aria-hidden="true" />
              Power-button-free Home-Screen Shortcut
            </div>
            <p className="mt-1">
              Install Kavach via browser menu (&ldquo;Add to Home Screen&rdquo;). Long-press the
              Kavach app icon for the <strong>Trigger SOS</strong> shortcut (`/?action=sos`) to
              jump straight into SOS without unlocking menus.
            </p>
          </div>
        </section>

        {/* SOS Message Template */}
        <section className="space-y-2 rounded-2xl border border-paper-border bg-white p-4 dark:border-night-border dark:bg-night-surface">
          <h2 className="font-sans text-sm font-bold uppercase tracking-wider text-ink-muted dark:text-[#9AA1AE]">
            SOS Message Template
          </h2>
          <textarea
            rows={3}
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
            className="w-full rounded-xl border border-paper-border bg-paper p-3 text-xs leading-relaxed dark:border-night-border dark:bg-night"
          />
          <p className="text-[11px] text-ink-muted dark:text-[#9AA1AE]">
            Available tokens: {'{{name}}'}, {'{{trackUrl}}'}, {'{{mapsUrl}}'}, {'{{time}}'}
          </p>
        </section>

        {error && (
          <p role="alert" className="rounded-xl bg-signal-soft p-3 text-xs text-signal">
            {error}
          </p>
        )}
        {savedMsg && (
          <p className="rounded-xl bg-safe-soft p-3 text-xs font-medium text-safe">{savedMsg}</p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="min-h-[56px] w-full rounded-xl bg-ink text-base font-semibold text-paper dark:bg-[#F4F1EC] dark:text-ink"
        >
          {busy ? 'Saving...' : 'Save Settings'}
        </button>
      </form>

      {/* Privacy Policy & Retention */}
      <section className="space-y-2 rounded-2xl border border-paper-border bg-white p-4 text-xs leading-relaxed text-ink-muted dark:border-night-border dark:bg-night-surface dark:text-[#9AA1AE]">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink dark:text-[#F4F1EC]">
          <Shield className="h-4 w-4" aria-hidden="true" />
          Privacy & Minimum Data Policy
        </div>
        <p>
          Kavach does not track your background location. Coordinates are stored only while an SOS
          or Safe Walk session is active and are automatically purged via DynamoDB TTL after 12
          hours. Optional audio clips are encrypted with AWS KMS (SSE-KMS) and expire after 30
          days. Community reports are anonymized and auto-expire after 30 days.
        </p>
      </section>

      <button
        type="button"
        onClick={signOut}
        className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border border-paper-border bg-white text-sm font-semibold text-signal dark:border-night-border dark:bg-night-surface"
      >
        <LogOut className="h-4 w-4" aria-hidden="true" />
        Sign Out
      </button>
    </div>
  );
}
