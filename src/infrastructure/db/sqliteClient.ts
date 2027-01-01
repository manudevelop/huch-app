import { OPFS_LOCKED_ERROR_CODE, OpfsLockedError } from './opfsInit';
import type { SqlExecutor, SqlParam, SqlTransaction } from './types';

export type SqliteWorkerPayload =
  | { type: 'init' }
  | { type: 'exec'; sql: string; params?: readonly SqlParam[] }
  | { type: 'query'; sql: string; params?: readonly SqlParam[] }
  | { type: 'close' };

export type SqliteWorkerRequest = SqliteWorkerPayload & { id: number };

export type SqliteWorkerResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string; code?: string };

export interface WorkerLike {
  onmessage: ((event: MessageEvent<SqliteWorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage(message: SqliteWorkerRequest): void;
  terminate(): void;
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
}

function defaultWorkerFactory(): WorkerLike {
  return new Worker(new URL('./sqliteWorker.ts', import.meta.url), {
    type: 'module',
  }) as unknown as WorkerLike;
}

export async function createWorkerSqliteClient(
  workerFactory: () => WorkerLike = defaultWorkerFactory,
): Promise<SqlExecutor> {
  const worker = workerFactory();
  const pending = new Map<number, PendingRequest>();
  let nextId = 1;
  let txQueue: Promise<unknown> = Promise.resolve();
  let closePromise: Promise<void> | null = null;

  worker.onmessage = (event) => {
    const response = event.data;
    const entry = pending.get(response.id);
    if (!entry) {
      return;
    }
    pending.delete(response.id);
    if (response.ok) {
      entry.resolve(response.result);
    } else if (response.code === OPFS_LOCKED_ERROR_CODE) {
      entry.reject(new OpfsLockedError(response.error));
    } else {
      entry.reject(new Error(response.error));
    }
  };

  worker.onerror = (event) => {
    const err = new Error(event.message || 'Error inesperado en SQLite Web Worker.');
    for (const entry of pending.values()) {
      entry.reject(err);
    }
    pending.clear();
  };

  function send<T>(payload: SqliteWorkerPayload): Promise<T> {
    const id = nextId;
    nextId += 1;
    const message = { ...payload, id } as SqliteWorkerRequest;
    return new Promise<T>((resolve, reject) => {
      pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
      });
      worker.postMessage(message);
    });
  }

  let initResult: { persistent: boolean };
  try {
    initResult = await send<{ persistent: boolean }>({ type: 'init' });
  } catch (error) {
    worker.terminate();
    throw error;
  }

  const txHandle: SqlTransaction = {
    async exec(sql, params) {
      await send<void>({ type: 'exec', sql, params });
    },
    async query<T extends Record<string, unknown>>(sql: string, params?: readonly SqlParam[]) {
      return send<T[]>({ type: 'query', sql, params });
    },
  };

  return {
    isPersistent: initResult.persistent,
    exec: txHandle.exec,
    query: txHandle.query,
    async transaction<T>(fn: (tx: SqlTransaction) => Promise<T>): Promise<T> {
      const run = txQueue.then(async () => {
        await txHandle.exec('BEGIN IMMEDIATE');
        try {
          const result = await fn(txHandle);
          await txHandle.exec('COMMIT');
          return result;
        } catch (error) {
          try {
            await txHandle.exec('ROLLBACK');
          } catch {
            // Ignora rollback redundante si SQLite ya cerró la transacción.
          }
          throw error;
        }
      });
      txQueue = run.catch(() => undefined);
      return run;
    },
    async close() {
      if (closePromise) {
        return closePromise;
      }
      closePromise = (async () => {
        try {
          await send<void>({ type: 'close' });
        } finally {
          worker.terminate();
        }
      })();
      return closePromise;
    },
  };
}
