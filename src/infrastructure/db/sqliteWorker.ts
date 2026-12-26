/// <reference lib="webworker" />

import sqlite3InitModule, { type Database } from '@sqlite.org/sqlite-wasm';
import type { SqliteWorkerRequest, SqliteWorkerResponse } from './sqliteClient';

const DB_FILENAME = '/huch-app.sqlite3';
const SAH_POOL_NAME = 'huch-opfs';

let db: Database | null = null;

async function initDatabase(): Promise<{ persistent: boolean }> {
  const sqlite3 = await sqlite3InitModule();

  let persistent = false;
  try {
    const poolUtil = await sqlite3.installOpfsSAHPoolVfs({
      name: SAH_POOL_NAME,
      clearOnInit: false,
    });
    db = new poolUtil.OpfsSAHPoolDb(DB_FILENAME);
    persistent = true;
  } catch {
    db = new sqlite3.oo1.DB(':memory:', 'c');
    persistent = false;
  }

  db.exec('PRAGMA foreign_keys = ON;');
  return { persistent };
}

function getDb(): Database {
  if (!db) {
    throw new Error('La base de datos SQLite aún no está inicializada.');
  }
  return db;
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
        if (db) {
          db.close();
          db = null;
        }
        break;
      }
    }

    const response: SqliteWorkerResponse = { id: req.id, ok: true, result };
    self.postMessage(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const response: SqliteWorkerResponse = { id: req.id, ok: false, error: message };
    self.postMessage(response);
  }
};
