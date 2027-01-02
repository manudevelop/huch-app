import { randomBytes } from '../../infrastructure/crypto/encoding';
import {
  createBrowserDriveSessionStore,
  createBrowserPendingOAuthStore,
  type DriveSessionStore,
  type PendingOAuthStore,
} from './driveSessionStore';

export const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const PENDING_OAUTH_TTL_MS = 15 * 60 * 1000;
const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const REFRESH_MARGIN_MS = 60_000;

export interface DriveAuthClientOptions {
  clientId?: string;
  apiBaseUrl?: string;
  sessionStore?: DriveSessionStore;
  pendingStore?: PendingOAuthStore;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export interface HandleOAuthCallbackResult {
  handled: boolean;
}

export interface DriveAuthClient {
  isConfigured(): boolean;
  buildAuthorizationUrl(redirectUri: string): Promise<string>;
  handleCallback(search: string): Promise<HandleOAuthCallbackResult>;
  getValidAccessToken(options?: { forceRefresh?: boolean }): Promise<string>;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function computePkceChallenge(verifier: string): Promise<string> {
  const encoded = new TextEncoder().encode(verifier);
  const owned = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  owned.set(encoded);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', owned);
  return toBase64Url(new Uint8Array(digest));
}

function normalizeApiBase(apiBaseUrl: string): string {
  return apiBaseUrl.replace(/\/+$/g, '');
}

export function createDriveAuthClient(
  options: DriveAuthClientOptions = {},
): DriveAuthClient {
  const clientId = (options.clientId ?? '').trim();
  const apiBase = normalizeApiBase(options.apiBaseUrl ?? '');
  const sessionStore = options.sessionStore ?? createBrowserDriveSessionStore();
  const pendingStore = options.pendingStore ?? createBrowserPendingOAuthStore();
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? (() => Date.now());

  return {
    isConfigured(): boolean {
      return clientId.length > 0;
    },

    async buildAuthorizationUrl(redirectUri: string): Promise<string> {
      if (!clientId) {
        throw new Error(
          'Falta configurar VITE_GOOGLE_CLIENT_ID para iniciar la conexión con Google Drive.',
        );
      }

      const codeVerifier = toBase64Url(randomBytes(32));
      const codeChallenge = await computePkceChallenge(codeVerifier);
      const state = toBase64Url(randomBytes(24));

      pendingStore.save({
        state,
        codeVerifier,
        redirectUri,
        createdAt: now(),
      });

      const url = new URL(GOOGLE_AUTH_ENDPOINT);
      url.searchParams.set('client_id', clientId);
      url.searchParams.set('redirect_uri', redirectUri);
      url.searchParams.set('response_type', 'code');
      url.searchParams.set('scope', GOOGLE_DRIVE_SCOPE);
      url.searchParams.set('access_type', 'offline');
      url.searchParams.set('prompt', 'consent');
      url.searchParams.set('code_challenge', codeChallenge);
      url.searchParams.set('code_challenge_method', 'S256');
      url.searchParams.set('state', state);
      return url.toString();
    },

    async handleCallback(search: string): Promise<HandleOAuthCallbackResult> {
      const params = new URLSearchParams(search);
      const oauthError = params.get('error');
      const code = params.get('code');
      const returnedState = params.get('state');

      if (!oauthError && !code) {
        return { handled: false };
      }

      const pending = pendingStore.load();
      pendingStore.clear();

      if (oauthError) {
        throw new Error(`Autorización de Google Drive cancelada o rechazada (${oauthError}).`);
      }

      if (!pending || !returnedState || pending.state !== returnedState) {
        throw new Error(
          'Error de seguridad: el parámetro state de Google OAuth no coincide.',
        );
      }

      if (now() - pending.createdAt > PENDING_OAUTH_TTL_MS) {
        throw new Error(
          'Error de seguridad: la solicitud de autorización de Google Drive ha caducado. Vuelve a intentarlo.',
        );
      }

      const res = await fetchImpl(`${apiBase}/api/auth/google/exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          codeVerifier: pending.codeVerifier,
          redirectUri: pending.redirectUri,
        }),
      });

      const body = (await res.json().catch(() => ({}))) as {
        accessToken?: string;
        refreshToken?: string | null;
        expiresIn?: number;
        message?: string;
      };

      if (!res.ok || !body.accessToken) {
        throw new Error(
          body.message ?? 'No se pudo completar el intercambio OAuth con Google Drive.',
        );
      }

      const existing = sessionStore.load();
      const expiresInSec = typeof body.expiresIn === 'number' ? body.expiresIn : 3600;
      sessionStore.save({
        accessToken: body.accessToken,
        refreshToken: body.refreshToken ?? existing?.refreshToken ?? null,
        expiresAt: now() + expiresInSec * 1000,
        folderId: existing?.folderId ?? null,
        folderName: existing?.folderName ?? null,
        autoSyncOnOnline: existing?.autoSyncOnOnline ?? true,
        lastSyncedAt: existing?.lastSyncedAt ?? null,
      });

      return { handled: true };
    },

    async getValidAccessToken(
      tokenOptions: { forceRefresh?: boolean } = {},
    ): Promise<string> {
      const session = sessionStore.load();
      if (!session) {
        throw new Error('Google Drive no está conectado en este dispositivo.');
      }

      const isExpiringSoon = session.expiresAt - now() <= REFRESH_MARGIN_MS;
      if (!tokenOptions.forceRefresh && !isExpiringSoon) {
        return session.accessToken;
      }

      if (!session.refreshToken) {
        if (!tokenOptions.forceRefresh && session.expiresAt > now()) {
          return session.accessToken;
        }
        throw new Error(
          'Tu sesión de Google Drive ha caducado. Vuelve a conectar Google Drive.',
        );
      }

      const res = await fetchImpl(`${apiBase}/api/auth/google/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        accessToken?: string;
        expiresIn?: number;
        message?: string;
      };
      if (!res.ok || !body.accessToken) {
        throw new Error(
          body.message ??
            'No se pudo renovar el acceso a Google Drive. Vuelve a conectar tu cuenta.',
        );
      }

      const expiresInSec = typeof body.expiresIn === 'number' ? body.expiresIn : 3600;
      sessionStore.save({
        ...session,
        accessToken: body.accessToken,
        expiresAt: now() + expiresInSec * 1000,
      });
      return body.accessToken;
    },
  };
}
