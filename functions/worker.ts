import {
  handleGoogleTokenExchange,
  handleGoogleTokenRefresh,
  type GoogleOAuthEnv,
} from './api/auth/google/_oauthHandlers';

export interface WorkerEnv extends GoogleOAuthEnv {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
}

export async function handleWorkerFetch(
  request: Request,
  env: WorkerEnv,
): Promise<Response> {
  const url = new URL(request.url);

  if (url.pathname === '/api/auth/google/exchange') {
    if (request.method !== 'POST') {
      return new Response('Method Not Allowed', {
        status: 405,
        headers: { Allow: 'POST' },
      });
    }
    return handleGoogleTokenExchange(request, env);
  }

  if (url.pathname === '/api/auth/google/refresh') {
    if (request.method !== 'POST') {
      return new Response('Method Not Allowed', {
        status: 405,
        headers: { Allow: 'POST' },
      });
    }
    return handleGoogleTokenRefresh(request, env);
  }

  return env.ASSETS.fetch(request);
}

export default {
  fetch: handleWorkerFetch,
};
