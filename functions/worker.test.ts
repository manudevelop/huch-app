import { describe, expect, it, vi } from 'vitest';
import { handleWorkerFetch, type WorkerEnv } from './worker';

function createEnv(overrides: Partial<WorkerEnv> = {}): WorkerEnv {
  return {
    ASSETS: {
      fetch: vi.fn(async () => new Response('asset-ok', { status: 200 })),
    },
    ...overrides,
  };
}

describe('Cloudflare Worker entrypoint', () => {
  it('enruta POST /api/auth/google/exchange al handler OAuth', async () => {
    const env = createEnv();
    const res = await handleWorkerFetch(
      new Request('https://huchapp.manudev.es/api/auth/google/exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
      env,
    );

    expect(res.status).toBe(500);
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
  });

  it('enruta POST /api/auth/google/refresh al handler OAuth', async () => {
    const env = createEnv();
    const res = await handleWorkerFetch(
      new Request('https://huchapp.manudev.es/api/auth/google/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
      env,
    );

    expect(res.status).toBe(500);
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
  });

  it('devuelve 405 si se llama con GET a los endpoints OAuth', async () => {
    const env = createEnv();
    const res = await handleWorkerFetch(
      new Request('https://huchapp.manudev.es/api/auth/google/exchange', {
        method: 'GET',
      }),
      env,
    );

    expect(res.status).toBe(405);
    expect(res.headers.get('Allow')).toBe('POST');
  });

  it('delega cualquier otra ruta a env.ASSETS.fetch', async () => {
    const env = createEnv();
    const res = await handleWorkerFetch(
      new Request('https://huchapp.manudev.es/presupuestos'),
      env,
    );

    expect(res.status).toBe(200);
    expect(await res.text()).toBe('asset-ok');
    expect(env.ASSETS.fetch).toHaveBeenCalledTimes(1);
  });
});
