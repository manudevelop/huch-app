import { describe, expect, it, vi } from 'vitest';
import {
  handleGoogleTokenExchange,
  handleGoogleTokenRefresh,
  type GoogleOAuthEnv,
} from './_oauthHandlers';

const VALID_ENV: GoogleOAuthEnv = {
  GOOGLE_CLIENT_ID: 'client-id-123.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'super-secret-never-leak',
};

describe('Cloudflare OAuth handlers (Google Drive)', () => {
  it('intercambia código OAuth + PKCE por tokens con estado 200 sin exponer el secreto', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: 'ya29.access',
          refresh_token: '1//refresh',
          expires_in: 3600,
          scope: 'https://www.googleapis.com/auth/drive.file',
          token_type: 'Bearer',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const request = new Request('https://huchapp.pages.dev/api/auth/google/exchange', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'auth-code-xyz',
        codeVerifier: 'verifier-abc',
        redirectUri: 'https://huchapp.pages.dev/',
      }),
    });

    const response = await handleGoogleTokenExchange(request, VALID_ENV, fetchMock);
    expect(response.status).toBe(200);

    const body = (await response.json()) as Record<string, unknown>;
    expect(body).toEqual({
      accessToken: 'ya29.access',
      refreshToken: '1//refresh',
      expiresIn: 3600,
      scope: 'https://www.googleapis.com/auth/drive.file',
    });
    expect(JSON.stringify(body)).not.toContain('super-secret-never-leak');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://oauth2.googleapis.com/token');
    expect(init?.method).toBe('POST');
    const sentParams = new URLSearchParams(String(init?.body));
    expect(sentParams.get('grant_type')).toBe('authorization_code');
    expect(sentParams.get('code')).toBe('auth-code-xyz');
    expect(sentParams.get('code_verifier')).toBe('verifier-abc');
    expect(sentParams.get('redirect_uri')).toBe('https://huchapp.pages.dev/');
    expect(sentParams.get('client_id')).toBe(VALID_ENV.GOOGLE_CLIENT_ID);
    expect(sentParams.get('client_secret')).toBe(VALID_ENV.GOOGLE_CLIENT_SECRET);
  });

  it('renueva el access_token usando refresh_token con estado 200', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: 'ya29.refreshed',
          expires_in: 3599,
          scope: 'https://www.googleapis.com/auth/drive.file',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const request = new Request('https://huchapp.pages.dev/api/auth/google/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: '1//refresh' }),
    });

    const response = await handleGoogleTokenRefresh(request, VALID_ENV, fetchMock);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      accessToken: 'ya29.refreshed',
      expiresIn: 3599,
      scope: 'https://www.googleapis.com/auth/drive.file',
    });

    const [, init] = fetchMock.mock.calls[0];
    const sentParams = new URLSearchParams(String(init?.body));
    expect(sentParams.get('grant_type')).toBe('refresh_token');
    expect(sentParams.get('refresh_token')).toBe('1//refresh');
  });

  it('devuelve 400 si faltan parámetros, 500 si faltan variables de entorno y propaga errores de Google sin filtrar secretos', async () => {
    const badReq = new Request('https://huchapp.pages.dev/api/auth/google/exchange', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'solo-code' }),
    });
    const res400 = await handleGoogleTokenExchange(badReq, VALID_ENV);
    expect(res400.status).toBe(400);

    const missingEnvReq = new Request(
      'https://huchapp.pages.dev/api/auth/google/refresh',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: '1//r' }),
      },
    );
    const res500 = await handleGoogleTokenRefresh(missingEnvReq, {});
    expect(res500.status).toBe(500);

    const failFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: 'invalid_grant',
          error_description: 'Token has been expired or revoked.',
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const resGoogleErr = await handleGoogleTokenRefresh(
      missingEnvReq,
      VALID_ENV,
      failFetch,
    );
    expect(resGoogleErr.status).toBe(400);
    const errText = await resGoogleErr.text();
    expect(errText).toContain('invalid_grant');
    expect(errText).not.toContain('super-secret-never-leak');
  });
});
