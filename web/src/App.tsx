import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { DisguiseOverlay } from './components/DisguiseOverlay';
import { FakeCallOverlay } from './components/FakeCallOverlay';
import { KavachProvider, useKavach } from './context/KavachContext';
import { ActiveSessionPage } from './pages/ActiveSessionPage';
import { AuthPage } from './pages/AuthPage';
import { ContactsPage } from './pages/ContactsPage';
import { FakeCallPage } from './pages/FakeCallPage';
import { HomePage } from './pages/HomePage';
import { MapPage } from './pages/MapPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { PublicTrackPage } from './pages/PublicTrackPage';
import { SafeWalkPage } from './pages/SafeWalkPage';
import { SettingsPage } from './pages/SettingsPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { auth } = useKavach();
  if (!auth) return <Navigate to="/auth" replace />;
  return <>{children}</>;
}

function AppRoutes() {
  const { auth, profile, disguiseLocked, unlockDisguise, activeFakeCall, dismissActiveFakeCall } =
    useKavach();

  return (
    <>
      {activeFakeCall && (
        <FakeCallOverlay callerName={activeFakeCall.callerName} onEnd={dismissActiveFakeCall} />
      )}

      {disguiseLocked && profile && profile.disguiseMode !== 'none' && (
        <DisguiseOverlay
          mode={profile.disguiseMode}
          pin={profile.disguisePin || '2580'}
          onUnlock={unlockDisguise}
        />
      )}

      <Routes>
        {/* Public contact tracking page (no login required) */}
        <Route path="/track/:token" element={<PublicTrackPage />} />

        <Route path="/auth" element={auth ? <Navigate to="/" replace /> : <AuthPage />} />

        <Route
          path="/onboarding"
          element={
            <ProtectedRoute>
              <OnboardingPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/"
          element={
            <ProtectedRoute>
              <AppShell>
                <HomePage />
              </AppShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/contacts"
          element={
            <ProtectedRoute>
              <AppShell>
                <ContactsPage />
              </AppShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/safewalk"
          element={
            <ProtectedRoute>
              <AppShell>
                <SafeWalkPage />
              </AppShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/session"
          element={
            <ProtectedRoute>
              <AppShell>
                <ActiveSessionPage />
              </AppShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/map"
          element={
            <ProtectedRoute>
              <AppShell>
                <MapPage />
              </AppShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/fakecall"
          element={
            <ProtectedRoute>
              <AppShell>
                <FakeCallPage />
              </AppShell>
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings"
          element={
            <ProtectedRoute>
              <AppShell>
                <SettingsPage />
              </AppShell>
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <KavachProvider>
        <AppRoutes />
      </KavachProvider>
    </BrowserRouter>
  );
}
