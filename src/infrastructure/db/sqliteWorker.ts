/// <reference lib="webworker" />

import sqlite3InitModule, { type Database } from '@sqlite.org/sqlite-wasm';
import {
  initializeSqliteWithOpfs,
  isOpfsLockedError,
  OPFS_LOCKED_ERROR_CODE,
  type InitializedSqliteDb,
} from './opfsInit';
import type { SqliteWorkerRequest, SqliteWorkerResponse } from './sqliteClient';

let activeSession: InitializedSqliteDb<Database> | null = null;

async function initDatabase(): Promise<{ persistent: boolean }> {
  const sqlite3 = await sqlite3InitModule();
  activeSession = await initializeSqliteWithOpfs<Database>({
    sqlite3: {
      installOpfsSAHPoolVfs: (opts) => sqlite3.installOpfsSAHPoolVfs(opts),
      createMemoryDb: () => new sqlite3.oo1.DB(':memory:', 'c'),
    },
  });
  return { persistent: activeSession.persistent };
}

function getDb(): Database {
  if (!activeSession) {
    throw new Error('La base de datos SQLite aún no está inicializada.');
  }
  return activeSession.db;
}

self.onmessage = async (event: MessageEvent<SqliteWorkerRequest>) => {
  const req = event.data;
  try {
    let result: unknown;
    switch (req.type) {
      case 'init': {
        result = await initDatabase();
        break;
      }
      case 'exec': {
        const database = getDb();
        if (req.params && req.params.length > 0) {
          database.exec({ sql: req.sql, bind: [...req.params] });
        } else {
          database.exec(req.sql);
        }
        break;
      }
      case 'query': {
        const database = getDb();
        const rows: Record<string, unknown>[] = [];
        database.exec({
          sql: req.sql,
          bind: req.params && req.params.length > 0 ? [...req.params] : undefined,
          rowMode: 'object',
          callback: (row) => {
            rows.push({ ...(row as Record<string, unknown>) });
          },
        });
        result = rows;
        break;
      }
      case 'close': {
        if (activeSession) {
          activeSession.release();
          activeSession = null;
        }
        break;
      }
    }

    const response: SqliteWorkerResponse = { id: req.id, ok: true, result };
    self.postMessage(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const response: SqliteWorkerResponse = {
      id: req.id,
      ok: false,
      error: message,
      code: isOpfsLockedError(error) ? OPFS_LOCKED_ERROR_CODE : undefined,
    };
    self.postMessage(response);
  }
};
