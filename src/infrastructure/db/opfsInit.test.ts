import { describe, expect, it, vi } from 'vitest';
import {
  initializeSqliteWithOpfs,
  isOpfsLockedError,
  OPFS_LOCKED_ERROR_CODE,
  OpfsLockedError,
  type OpfsInitSqliteModule,
  type OpfsSAHPoolOptions,
} from './opfsInit';

function createFakeDb(name: string) {
  return {
    name,
    exec: vi.fn(),
    close: vi.fn(),
  };
}

describe('opfsInit (blindaje OPFS sin pérdida de datos)', () => {
  it('pasa preserveOnInitFailure=true y forceReinitIfPreviouslyFailed=true y abre la BD persistente', async () => {
    const fakeDb = createFakeDb('opfs-db');
    const capturedOpts: OpfsSAHPoolOptions[] = [];
    const pauseVfs = vi.fn();

    const sqlite3: OpfsInitSqliteModule<typeof fakeDb> = {
      installOpfsSAHPoolVfs: vi.fn(async (opts) => {
        capturedOpts.push(opts);
        return {
          OpfsSAHPoolDb: vi.fn(function () {
            return fakeDb;
          }) as unknown as new (filename: string) => typeof fakeDb,
          pauseVfs,
          isPaused: () => false,
        };
      }),
      createMemoryDb: vi.fn(() => createFakeDb('mem-db')),
    };

    const result = await initializeSqliteWithOpfs({
      sqlite3,
      opfsSupported: true,
      retryDelaysMs: [10, 20],
      sleep: async () => {},
    });

    expect(result.persistent).toBe(true);
    expect(result.db).toBe(fakeDb);
    expect(fakeDb.exec).toHaveBeenCalledWith('PRAGMA foreign_keys = ON;');
    expect(capturedOpts).toHaveLength(1);
    expect(capturedOpts[0]).toMatchObject({
      name: 'huch-opfs',
      clearOnInit: false,
      preserveOnInitFailure: true,
      forceReinitIfPreviouslyFailed: true,
    });
    expect(sqlite3.createMemoryDb).not.toHaveBeenCalled();

    result.release();
    expect(fakeDb.close).toHaveBeenCalledTimes(1);
    expect(pauseVfs).toHaveBeenCalledTimes(1);
  });

  it('reintenta brevemente ante un bloqueo transitorio de OPFS y recupera la BD persistente sin caer a memoria', async () => {
    const fakeDb = createFakeDb('opfs-db');
    const sleeps: number[] = [];
    let attempt = 0;

    const sqlite3: OpfsInitSqliteModule<typeof fakeDb> = {
      installOpfsSAHPoolVfs: vi.fn(async () => {
        attempt += 1;
        if (attempt < 3) {
          const err = new Error(
            'Access Handle cannot be created if there is another open Access Handle',
          );
          err.name = 'NoModificationAllowedError';
          throw err;
        }
        return {
          OpfsSAHPoolDb: vi.fn(function () {
            return fakeDb;
          }) as unknown as new (filename: string) => typeof fakeDb,
          pauseVfs: vi.fn(),
          isPaused: () => false,
        };
      }),
      createMemoryDb: vi.fn(() => createFakeDb('mem-db')),
    };

    const result = await initializeSqliteWithOpfs({
      sqlite3,
      opfsSupported: true,
      retryDelaysMs: [150, 300, 600],
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });

    expect(result.persistent).toBe(true);
    expect(result.db).toBe(fakeDb);
    expect(attempt).toBe(3);
    expect(sleeps).toEqual([150, 300]);
    expect(sqlite3.createMemoryDb).not.toHaveBeenCalled();
  });

  it('lanza OpfsLockedError (sin caer en silencio a :memory:) si OPFS permanece bloqueado tras agotar reintentos', async () => {
    const sleeps: number[] = [];
    const lockErr = new Error('NoModificationAllowedError: file locked by another tab');
    lockErr.name = 'NoModificationAllowedError';

    const sqlite3: OpfsInitSqliteModule<ReturnType<typeof createFakeDb>> = {
      installOpfsSAHPoolVfs: vi.fn(async () => {
        throw lockErr;
      }),
      createMemoryDb: vi.fn(() => createFakeDb('mem-db')),
    };

    let caught: unknown;
    try {
      await initializeSqliteWithOpfs({
        sqlite3,
        opfsSupported: true,
        retryDelaysMs: [150, 300, 600],
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(OpfsLockedError);
    expect(isOpfsLockedError(caught)).toBe(true);
    expect((caught as OpfsLockedError).code).toBe(OPFS_LOCKED_ERROR_CODE);
    expect(sleeps).toEqual([150, 300, 600]);
    expect(sqlite3.installOpfsSAHPoolVfs).toHaveBeenCalledTimes(4);
    expect(sqlite3.createMemoryDb).not.toHaveBeenCalled();
  });

  it('cae de forma controlada a :memory: únicamente cuando el navegador no soporta OPFS', async () => {
    const memDb = createFakeDb('mem-db');
    const sqlite3: OpfsInitSqliteModule<typeof memDb> = {
      installOpfsSAHPoolVfs: vi.fn(),
      createMemoryDb: vi.fn(() => memDb),
    };

    const result = await initializeSqliteWithOpfs({
      sqlite3,
      opfsSupported: false,
    });

    expect(result.persistent).toBe(false);
    expect(result.db).toBe(memDb);
    expect(memDb.exec).toHaveBeenCalledWith('PRAGMA foreign_keys = ON;');
    expect(sqlite3.installOpfsSAHPoolVfs).not.toHaveBeenCalled();
  });

  it('cae de forma controlada a :memory: si sqlite-wasm reporta Missing required OPFS APIs o SecurityError', async () => {
    const memDb = createFakeDb('mem-db');
    const sqlite3: OpfsInitSqliteModule<typeof memDb> = {
      installOpfsSAHPoolVfs: vi.fn(async () => {
        throw new Error('Missing required OPFS APIs.');
      }),
      createMemoryDb: vi.fn(() => memDb),
    };

    const result = await initializeSqliteWithOpfs({
      sqlite3,
      opfsSupported: true,
      retryDelaysMs: [10],
      sleep: async () => {},
    });

    expect(result.persistent).toBe(false);
    expect(result.db).toBe(memDb);
    expect(sqlite3.installOpfsSAHPoolVfs).toHaveBeenCalledTimes(1);
  });
});
