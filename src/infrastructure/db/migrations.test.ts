import { afterEach, describe, expect, it } from 'vitest';
import { MIGRATIONS, runMigrations } from './migrations';
import { createInMemorySqliteExecutor } from './sqliteMemory';
import type { SqlExecutor } from './types';

describe('SQLite local y migraciones versionadas', () => {
  let db: SqlExecutor | null = null;

  afterEach(async () => {
    if (db) {
      await db.close();
      db = null;
    }
  });

  it('activa PRAGMA foreign_keys y crea las tablas household, users, accounts y categories en orden secuencial', async () => {
    db = await createInMemorySqliteExecutor();

    await runMigrations(db);

    const fkRows = await db.query<{ foreign_keys: number }>('PRAGMA foreign_keys');
    expect(fkRows[0]?.foreign_keys).toBe(1);

    const tables = await db.query<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    );
    const tableNames = tables.map((row) => row.name);
    expect(tableNames).toContain('schema_migrations');
    expect(tableNames).toContain('household');
    expect(tableNames).toContain('users');
    expect(tableNames).toContain('accounts');
    expect(tableNames).toContain('categories');

    const applied = await db.query<{ version: number; name: string }>(
      'SELECT version, name FROM schema_migrations ORDER BY version',
    );
    expect(applied).toEqual([
      { version: 1, name: '001_household_and_users' },
      { version: 2, name: '002_accounts_and_categories' },
    ]);
  });

  it('es idempotente al volver a ejecutarse sobre una base de datos ya migrada', async () => {
    db = await createInMemorySqliteExecutor();

    await runMigrations(db);
    await db.exec(
      `INSERT INTO household (
        id, name, currency, kdf_salt, kdf_iterations,
        key_check_ciphertext, key_check_iv, revision, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['hh-1', 'Casa', 'EUR', 'salt', 1000, 'cipher', 'iv', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'],
    );

    await runMigrations(db);

    const households = await db.query<{ id: string; name: string }>(
      'SELECT id, name FROM household',
    );
    expect(households).toEqual([{ id: 'hh-1', name: 'Casa' }]);

    const applied = await db.query<{ version: number }>(
      'SELECT version FROM schema_migrations',
    );
    expect(applied).toHaveLength(2);
  });

  it('aplica solo la migración 002 sobre una BD que ya tenía aplicada la 001', async () => {
    db = await createInMemorySqliteExecutor();
    await runMigrations(db, [MIGRATIONS[0]]);

    await runMigrations(db);

    const applied = await db.query<{ version: number }>(
      'SELECT version FROM schema_migrations ORDER BY version',
    );
    expect(applied.map((r) => r.version)).toEqual([1, 2]);
  });

  it('hace cumplir el CHECK de visibilidad y owner_user_id en accounts', async () => {
    db = await createInMemorySqliteExecutor();
    await runMigrations(db);

    await db.exec(
      `INSERT INTO household (
        id, name, currency, kdf_salt, kdf_iterations,
        key_check_ciphertext, key_check_iv, revision, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['hh-1', 'Casa', 'EUR', 'salt', 1000, 'cipher', 'iv', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'],
    );
    await db.exec(
      `INSERT INTO users (
        id, household_id, name, pin_hash, pin_salt, pin_iterations,
        is_active, revision, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['u-1', 'hh-1', 'Ana', 'hash', 'salt', 1000, 1, 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'],
    );

    // Cuenta personal sin propietario -> debe fallar
    await expect(
      db.exec(
        `INSERT INTO accounts (
          id, household_id, name, type, visibility, owner_user_id,
          initial_balance_cents, is_archived, revision, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['acc-bad-1', 'hh-1', 'Privada', 'checking', 'personal', null, 0, 0, 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'],
      ),
    ).rejects.toThrow();

    // Cuenta compartida con propietario -> debe fallar
    await expect(
      db.exec(
        `INSERT INTO accounts (
          id, household_id, name, type, visibility, owner_user_id,
          initial_balance_cents, is_archived, revision, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['acc-bad-2', 'hh-1', 'Compartida', 'checking', 'shared', 'u-1', 0, 0, 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'],
      ),
    ).rejects.toThrow();
  });

  it('rechaza insertar un usuario cuya clave foránea household_id no existe', async () => {
    db = await createInMemorySqliteExecutor();
    await runMigrations(db);

    await expect(
      db.exec(
        `INSERT INTO users (
          id, household_id, name, pin_hash, pin_salt, pin_iterations,
          is_active, revision, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['u-1', 'missing-household', 'Ana', 'hash', 'salt', 1000, 1, 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'],
      ),
    ).rejects.toThrow();
  });

  it('hace rollback atómico cuando una transacción falla a mitad', async () => {
    db = await createInMemorySqliteExecutor();
    await runMigrations(db);

    await expect(
      db.transaction(async (tx) => {
        await tx.exec(
          `INSERT INTO household (
            id, name, currency, kdf_salt, kdf_iterations,
            key_check_ciphertext, key_check_iv, revision, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ['hh-rollback', 'Casa', 'EUR', 'salt', 1000, 'cipher', 'iv', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'],
        );
        throw new Error('fallo simulado');
      }),
    ).rejects.toThrow('fallo simulado');

    const rows = await db.query<{ id: string }>('SELECT id FROM household');
    expect(rows).toEqual([]);
  });
});
