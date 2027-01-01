import { describe, expect, it, vi } from 'vitest';
import {
  isOpfsLockedError,
  OPFS_LOCKED_ERROR_CODE,
  OpfsLockedError,
} from './opfsInit';
import {
  createWorkerSqliteClient,
  type SqliteWorkerRequest,
  type SqliteWorkerResponse,
  type WorkerLike,
} from './sqliteClient';

class FakeWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<SqliteWorkerResponse>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  terminated = false;
  readonly received: SqliteWorkerRequest[] = [];
  private readonly responder: (req: SqliteWorkerRequest) => SqliteWorkerResponse;

  constructor(responder: (req: SqliteWorkerRequest) => SqliteWorkerResponse) {
    this.responder = responder;
  }

  postMessage(message: SqliteWorkerRequest): void {
    this.received.push(message);
    const response = this.responder(message);
    queueMicrotask(() => {
      this.onmessage?.({ data: response } as MessageEvent<SqliteWorkerResponse>);
    });
  }

  terminate(): void {
    this.terminated = true;
  }
}

describe('sqliteClient (Worker RPC)', () => {
  it('inicializa el worker, informa persistencia OPFS y ejecuta consultas/exec', async () => {
    const fakeWorker = new FakeWorker((req) => {
      if (req.type === 'init') {
        return { id: req.id, ok: true, result: { persistent: true } };
      }
      if (req.type === 'query') {
        return { id: req.id, ok: true, result: [{ count: 2 }] };
      }
      return { id: req.id, ok: true, result: undefined };
    });

    const client = await createWorkerSqliteClient(() => fakeWorker);

    expect(client.isPersistent).toBe(true);
    await client.exec('INSERT INTO demo VALUES (?)', ['abc']);
    const rows = await client.query<{ count: number }>('SELECT COUNT(*) AS count FROM demo');
    expect(rows).toEqual([{ count: 2 }]);

    await client.close();
    expect(fakeWorker.terminated).toBe(true);
  });

  it('expone isPersistent=false cuando el worker cae en modo memoria sin OPFS', async () => {
    const fakeWorker = new FakeWorker((req) => {
      if (req.type === 'init') {
        return { id: req.id, ok: true, result: { persistent: false } };
      }
      return { id: req.id, ok: true, result: undefined };
    });

    const client = await createWorkerSqliteClient(() => fakeWorker);

    expect(client.isPersistent).toBe(false);
    await client.close();
  });

  it('propaga errores del worker y hace ROLLBACK en transacciones fallidas', async () => {
    const sqlLog: string[] = [];
    const fakeWorker = new FakeWorker((req) => {
      if (req.type === 'init') {
        return { id: req.id, ok: true, result: { persistent: true } };
      }
      if (req.type === 'exec') {
        sqlLog.push(req.sql);
        if (req.sql.includes('FAIL_ME')) {
          return { id: req.id, ok: false, error: 'SQLITE_CONSTRAINT' };
        }
      }
      return { id: req.id, ok: true, result: undefined };
    });

    const client = await createWorkerSqliteClient(() => fakeWorker);

    await expect(
      client.transaction(async (tx) => {
        await tx.exec('INSERT INTO ok VALUES (1)');
        await tx.exec('FAIL_ME');
      }),
    ).rejects.toThrow('SQLITE_CONSTRAINT');

    expect(sqlLog).toEqual(['BEGIN IMMEDIATE', 'INSERT INTO ok VALUES (1)', 'FAIL_ME', 'ROLLBACK']);

    const closeSpy = vi.spyOn(fakeWorker, 'terminate');
    await client.close();
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('propaga OpfsLockedError y termina el worker cuando init falla con OPFS_LOCKED', async () => {
    const fakeWorker = new FakeWorker((req) => {
      if (req.type === 'init') {
        return {
          id: req.id,
          ok: false,
          error: 'OPFS bloqueado por otra pestaña.',
          code: OPFS_LOCKED_ERROR_CODE,
        };
      }
      return { id: req.id, ok: true, result: undefined };
    });

    let caught: unknown;
    try {
      await createWorkerSqliteClient(() => fakeWorker);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(OpfsLockedError);
    expect(isOpfsLockedError(caught)).toBe(true);
    expect(fakeWorker.terminated).toBe(true);
  });

  it('envía close al worker de forma idempotente antes de terminarlo', async () => {
    const fakeWorker = new FakeWorker((req) => {
      if (req.type === 'init') {
        return { id: req.id, ok: true, result: { persistent: true } };
      }
      return { id: req.id, ok: true, result: undefined };
    });

    const client = await createWorkerSqliteClient(() => fakeWorker);
    const terminateSpy = vi.spyOn(fakeWorker, 'terminate');

    await client.close();
    await client.close();

    expect(fakeWorker.received.filter((r) => r.type === 'close')).toHaveLength(1);
    expect(terminateSpy).toHaveBeenCalledTimes(1);
  });
});
