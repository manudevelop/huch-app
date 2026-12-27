import sqlite3InitModule, { type Database, type Sqlite3Static } from '@sqlite.org/sqlite-wasm';
import type { SqlExecutor, SqlParam, SqlTransaction } from './types';

let sqlite3Promise: Promise<Sqlite3Static> | null = null;

async function getSqlite3(): Promise<Sqlite3Static> {
  if (!sqlite3Promise) {
    sqlite3Promise = sqlite3InitModule();
  }
  return sqlite3Promise;
}

function execOnDb(db: Database, sql: string, params?: readonly SqlParam[]): void {
  if (params && params.length > 0) {
    db.exec({ sql, bind: [...params] });
    return;
  }
  db.exec(sql);
}

function queryOnDb<T extends Record<string, unknown>>(
  db: Database,
  sql: string,
  params?: readonly SqlParam[],
): T[] {
  const rows: T[] = [];
  db.exec({
    sql,
    bind: params && params.length > 0 ? [...params] : undefined,
    rowMode: 'object',
    callback: (row) => {
      rows.push({ ...(row as Record<string, unknown>) } as T);
    },
  });
  return rows;
}

export async function createInMemorySqliteExecutor(): Promise<SqlExecutor> {
  const sqlite3 = await getSqlite3();
  const db = new sqlite3.oo1.DB(':memory:', 'c');
  db.exec('PRAGMA foreign_keys = ON;');

  let txQueue: Promise<unknown> = Promise.resolve();

  const txHandle: SqlTransaction = {
    async exec(sql, params) {
      execOnDb(db, sql, params);
    },
    async query<T extends Record<string, unknown>>(sql: string, params?: readonly SqlParam[]) {
      return queryOnDb<T>(db, sql, params);
    },
  };

  return {
    isPersistent: false,
    exec: txHandle.exec,
    query: txHandle.query,
    async transaction<T>(fn: (tx: SqlTransaction) => Promise<T>): Promise<T> {
      const run = txQueue.then(async () => {
        execOnDb(db, 'BEGIN IMMEDIATE');
        try {
          const result = await fn(txHandle);
          execOnDb(db, 'COMMIT');
          return result;
        } catch (error) {
          try {
            execOnDb(db, 'ROLLBACK');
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
      db.close();
    },
  };
}
