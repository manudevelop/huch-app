import { describe, expect, it, vi } from 'vitest';
import {
  createDriveAuthClient,
  GOOGLE_DRIVE_SCOPE,
} from './driveAuthClient';
import {
  createBrowserPendingOAuthStore,
  createMemoryDriveSessionStore,
  createMemoryPendingOAuthStore,
} from './driveSessionStore';

describe('driveAuthClient (OAuth 2.0 + PKCE S256)', () => {
  it('genera URL de autorización con PKCE S256 y state, valida state en callback y guarda la sesión', async () => {
    const sessionStore = createMemoryDriveSessionStore();
    const pendingStore = createMemoryPendingOAuthStore();
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          accessToken: 'ya29.initial',
          refreshToken: '1//refresh-token',
          expiresIn: 3600,
          scope: GOOGLE_DRIVE_SCOPE,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const authClient = createDriveAuthClient({
      clientId: 'my-client-id.apps.googleusercontent.com',
      apiBaseUrl: '',
      sessionStore,
      pendingStore,
      fetchImpl: fetchMock,
      now: () => 1_700_000_000_000,
    });

    const authUrl = await authClient.buildAuthorizationUrl('https://huchapp.pages.dev/');
    const parsed = new URL(authUrl);
    expect(parsed.origin + parsed.pathname).toBe(
      'https://accounts.google.com/o/oauth2/v2/auth',
    );
    expect(parsed.searchParams.get('client_id')).toBe(
      'my-client-id.apps.googleusercontent.com',
    );
    expect(parsed.searchParams.get('response_type')).toBe('code');
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    expect(parsed.searchParams.get('code_challenge')).toBeTruthy();
    expect(GOOGLE_DRIVE_SCOPE).toBe('https://www.googleapis.com/auth/drive.file');
    expect(parsed.searchParams.get('scope')).toBe(
      'https://www.googleapis.com/auth/drive.file',
    );
    expect(parsed.searchParams.get('access_type')).toBe('offline');
    const state = parsed.searchParams.get('state')!;
    expect(state.length).toBeGreaterThanOrEqual(16);

    // State manipulado es rechazado sin llamar a exchange ni guardar sesión
    await expect(
      authClient.handleCallback(`?code=abc&state=estado-falso`),
    ).rejects.toThrow(/state|seguridad/i);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(sessionStore.load()).toBeNull();

    // Regenerar state y completar callback válido
    const authUrl2 = await authClient.buildAuthorizationUrl('https://huchapp.pages.dev/');
    const state2 = new URL(authUrl2).searchParams.get('state')!;
    const result = await authClient.handleCallback(`?code=good-code&state=${state2}`);
    expect(result.handled).toBe(true);

    const saved = sessionStore.load();
    expect(saved).toMatchObject({
      accessToken: 'ya29.initial',
      refreshToken: '1//refresh-token',
      expiresAt: 1_700_000_000_000 + 3600 * 1000,
      folderId: null,
      autoSyncOnOnline: true,
    });
  });

  it('renueva automáticamente el accessToken cuando está próximo a caducar o cuando se fuerza refresh', async () => {
    let currentTime = 1_700_000_000_000;
    const sessionStore = createMemoryDriveSessionStore({
      accessToken: 'ya29.old',
      refreshToken: '1//refresh-token',
      expiresAt: currentTime + 30_000, // < 60s margen -> debe refrescar
      folderId: 'folder-1',
      folderName: 'HuchApp',
      autoSyncOnOnline: true,
      lastSyncedAt: null,
    });

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            accessToken: 'ya29.renewed',
            expiresIn: 3600,
            scope: GOOGLE_DRIVE_SCOPE,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );

    const authClient = createDriveAuthClient({
      clientId: 'my-client-id',
      sessionStore,
      pendingStore: createMemoryPendingOAuthStore(),
      fetchImpl: fetchMock,
      now: () => currentTime,
    });

    const token = await authClient.getValidAccessToken();
    expect(token).toBe('ya29.renewed');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sessionStore.load()?.accessToken).toBe('ya29.renewed');

    // Con token vigente no vuelve a llamar a refresh salvo que forceRefresh=true
    const cachedToken = await authClient.getValidAccessToken();
    expect(cachedToken).toBe('ya29.renewed');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    currentTime += 10_000;
    await authClient.getValidAccessToken({ forceRefresh: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('persiste el estado pendiente OAuth en localStorage (compartido entre pestañas/PWA) en lugar de sessionStorage', () => {
    window.localStorage.clear();
    window.sessionStorage.clear();

    const store = createBrowserPendingOAuthStore();
    store.save({
      state: 'state-shared-123',
      codeVerifier: 'verifier-abc',
      redirectUri: 'https://huchapp.pages.dev/',
      createdAt: 1_700_000_000_000,
    });

    expect(window.localStorage.getItem('huchapp.drive.oauth.pending.v1')).toContain(
      'state-shared-123',
    );
    expect(window.sessionStorage.getItem('huchapp.drive.oauth.pending.v1')).toBeNull();

    // Una nueva instancia en otra pestaña recupera el estado y al limpiar se borra
    const otherTabStore = createBrowserPendingOAuthStore();
    expect(otherTabStore.load()).toMatchObject({
      state: 'state-shared-123',
      codeVerifier: 'verifier-abc',
    });
    otherTabStore.clear();
    expect(store.load()).toBeNull();
  });

  it('rechaza un callback OAuth cuando el estado pendiente superó los 15 minutos de vigencia y lo limpia', async () => {
    let currentTime = 1_700_000_000_000;
    const sessionStore = createMemoryDriveSessionStore();
    const pendingStore = createMemoryPendingOAuthStore();
    const fetchMock = vi.fn<typeof fetch>();

    const authClient = createDriveAuthClient({
      clientId: 'my-client-id',
      sessionStore,
      pendingStore,
      fetchImpl: fetchMock,
      now: () => currentTime,
    });

    const authUrl = await authClient.buildAuthorizationUrl('https://huchapp.pages.dev/');
    const state = new URL(authUrl).searchParams.get('state')!;

    // Avanzar más de 15 minutos (15m + 1s)
    currentTime += 15 * 60 * 1000 + 1_000;

    await expect(
      authClient.handleCallback(`?code=late-code&state=${state}`),
    ).rejects.toThrow(/caducad|expirad|seguridad/i);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(pendingStore.load()).toBeNull();
    expect(sessionStore.load()).toBeNull();
  });
});
