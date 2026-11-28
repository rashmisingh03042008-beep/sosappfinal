import {
  AuthenticationDetails,
  CognitoUser,
  CognitoUserAttribute,
  CognitoUserPool,
} from 'amazon-cognito-identity-js';
import { seedMockUser } from './mockBackend';

export const IS_MOCK_MODE =
  import.meta.env.VITE_MOCK_MODE !== 'false' ||
  !import.meta.env.VITE_COGNITO_USER_POOL_ID ||
  !import.meta.env.VITE_COGNITO_CLIENT_ID;

const AUTH_STORAGE_KEY = 'kavach_auth_session_v1';

export interface AuthSession {
  userId: string;
  identifier: string;
  token: string;
  mode: 'mock' | 'cognito';
}

export function getStoredAuth(): AuthSession | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
}

export function saveStoredAuth(session: AuthSession): void {
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
}

export function clearStoredAuth(): void {
  localStorage.removeItem(AUTH_STORAGE_KEY);
}

function getUserPool(): CognitoUserPool {
  return new CognitoUserPool({
    UserPoolId: import.meta.env.VITE_COGNITO_USER_POOL_ID ?? '',
    ClientId: import.meta.env.VITE_COGNITO_CLIENT_ID ?? ''
  });
}

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/+$/, '');

export async function signInUser(identifier: string, password: string, name?: string): Promise<AuthSession> {
  if (IS_MOCK_MODE) {
    const normalized = identifier.trim().toLowerCase() || 'ananya@kavach.local';
    const isDemo = normalized === 'ananya@kavach.local';
    const userId = isDemo
      ? 'user_ananya_demo'
      : `user_${normalized.replace(/[^a-z0-9]/g, '_').slice(0, 24)}`;

    if (import.meta.env.VITE_API_URL) {
      try {
        const res = await fetch(`${API_URL}/auth/mock-login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier, name }),
        });
        if (res.ok) {
          const data = (await res.json()) as { userId: string; token: string };
          const session: AuthSession = {
            userId: data.userId,
            identifier,
            token: data.token,
            mode: 'mock',
          };
          saveStoredAuth(session);
          return session;
        }
      } catch {
        // Fall back to standalone local mock session when API server is unreachable
      }
    }

    seedMockUser(userId, identifier, name);
    const session: AuthSession = {
      userId,
      identifier,
      token: `mock-token-${userId}`,
      mode: 'mock',
    };
    saveStoredAuth(session);
    return session;
  }

  return new Promise((resolve, reject) => {
    const pool = getUserPool();
    const user = new CognitoUser({ Username: identifier, Pool: pool });
    const details = new AuthenticationDetails({ Username: identifier, Password: password });

    user.authenticateUser(details, {
      onSuccess: (result) => {
        const idToken = result.getIdToken().getJwtToken();
        const sub = String(result.getIdToken().payload.sub || identifier);
        const session: AuthSession = {
          userId: sub,
          identifier,
          token: idToken,
          mode: 'cognito',
        };
        saveStoredAuth(session);
        resolve(session);
      },
      onFailure: (err) => {
        reject(new Error(err.message || 'Cognito authentication failed'));
      },
    });
  });
}

export async function signUpUser(params: {
  identifier: string;
  password: string;
  name: string;
}): Promise<{ needsConfirmation: boolean; session?: AuthSession }> {
  if (IS_MOCK_MODE) {
    const session = await signInUser(params.identifier, params.password, params.name);
    return { needsConfirmation: false, session };
  }

  return new Promise((resolve, reject) => {
    const pool = getUserPool();
    const isEmail = params.identifier.includes('@');
    const attrs = [
      new CognitoUserAttribute({ Name: 'name', Value: params.name }),
      new CognitoUserAttribute({
        Name: isEmail ? 'email' : 'phone_number',
        Value: params.identifier,
      }),
    ];

    pool.signUp(params.identifier, params.password, attrs, [], (err) => {
      if (err) {
        reject(new Error(err.message || 'Sign-up failed'));
        return;
      }
      resolve({ needsConfirmation: true });
    });
  });
}

export async function confirmCognitoSignUp(identifier: string, code: string): Promise<void> {
  if (IS_MOCK_MODE) return;
  return new Promise((resolve, reject) => {
    const pool = getUserPool();
    const user = new CognitoUser({ Username: identifier, Pool: pool });
    user.confirmRegistration(code, true, (err) => {
      if (err) reject(new Error(err.message || 'Verification failed'));
      else resolve();
    });
  });
}
