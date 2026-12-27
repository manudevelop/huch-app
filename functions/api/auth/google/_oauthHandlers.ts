export interface GoogleOAuthEnv {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

export interface PagesFunctionContext<Env = GoogleOAuthEnv> {
  request: Request;
  env: Env;
}

const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function requireOAuthEnv(
  env: GoogleOAuthEnv,
): { clientId: string; clientSecret: string } | null {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return null;
  }
  return { clientId, clientSecret };
}

async function parseJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const parsed = (await request.json()) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

interface GoogleTokenRawResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

export async function handleGoogleTokenExchange(
  request: Request,
  env: GoogleOAuthEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const credentials = requireOAuthEnv(env);
  if (!credentials) {
    return jsonResponse(
      {
        error: 'oauth_not_configured',
        message:
          'Faltan GOOGLE_CLIENT_ID o GOOGLE_CLIENT_SECRET en las variables de entorno del servidor.',
      },
      500,
    );
  }

  const body = await parseJsonBody(request);
  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  const codeVerifier =
    typeof body?.codeVerifier === 'string' ? body.codeVerifier.trim() : '';
  const redirectUri =
    typeof body?.redirectUri === 'string' ? body.redirectUri.trim() : '';

  if (!code || !codeVerifier || !redirectUri) {
    return jsonResponse(
      {
        error: 'invalid_request',
        message: 'Se requieren code, codeVerifier y redirectUri.',
      },
      400,
    );
  }

  const params = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    code_verifier: codeVerifier,
    redirect_uri: redirectUri,
    client_id: credentials.clientId,
    client_secret: credentials.clientSecret,
  });

  const googleRes = await fetchImpl(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });

  const raw = (await googleRes.json().catch(() => ({}))) as GoogleTokenRawResponse;
  if (!googleRes.ok || !raw.access_token) {
    return jsonResponse(
      {
        error: raw.error ?? 'token_exchange_failed',
        message:
          raw.error_description ??
          'Google rechazó el intercambio del código de autorización.',
      },
      googleRes.status >= 400 && googleRes.status < 500 ? googleRes.status : 502,
    );
  }

  return jsonResponse({
    accessToken: raw.access_token,
    refreshToken: raw.refresh_token ?? null,
    expiresIn: typeof raw.expires_in === 'number' ? raw.expires_in : 3600,
    scope: raw.scope ?? '',
  });
}

export async function handleGoogleTokenRefresh(
  request: Request,
  env: GoogleOAuthEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const credentials = requireOAuthEnv(env);
  if (!credentials) {
    return jsonResponse(
      {
        error: 'oauth_not_configured',
        message:
          'Faltan GOOGLE_CLIENT_ID o GOOGLE_CLIENT_SECRET en las variables de entorno del servidor.',
      },
      500,
    );
  }

  const body = await parseJsonBody(request);
  const refreshToken =
    typeof body?.refreshToken === 'string' ? body.refreshToken.trim() : '';

  if (!refreshToken) {
    return jsonResponse(
      {
        error: 'invalid_request',
        message: 'Se requiere refreshToken.',
      },
      400,
    );
  }

  const params = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: credentials.clientId,
    client_secret: credentials.clientSecret,
  });

  const googleRes = await fetchImpl(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });

  const raw = (await googleRes.json().catch(() => ({}))) as GoogleTokenRawResponse;
  if (!googleRes.ok || !raw.access_token) {
    return jsonResponse(
      {
        error: raw.error ?? 'token_refresh_failed',
        message:
          raw.error_description ??
          'No se pudo renovar el token de acceso con Google.',
      },
      googleRes.status >= 400 && googleRes.status < 500 ? googleRes.status : 502,
    );
  }

  return jsonResponse({
    accessToken: raw.access_token,
    expiresIn: typeof raw.expires_in === 'number' ? raw.expires_in : 3600,
    scope: raw.scope ?? '',
  });
}
