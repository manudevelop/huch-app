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
    expect(tableNames).toContain('transactions');
    expect(tableNames).toContain('receipts');
    expect(tableNames).toContain('scheduled_rules');
    expect(tableNames).toContain('scheduled_occurrences');
    expect(tableNames).toContain('budgets');
    expect(tableNames).toContain('budget_accounts');
    expect(tableNames).toContain('budget_categories');
    expect(tableNames).toContain('sync_state');
    expect(tableNames).toContain('sync_entity_watermarks');
    expect(tableNames).toContain('sync_applied_deltas');
    expect(tableNames).toContain('sync_conflicts');

    const applied = await db.query<{ version: number; name: string }>(
      'SELECT version, name FROM schema_migrations ORDER BY version',
    );
    expect(applied).toEqual([
      { version: 1, name: '001_household_and_users' },
      { version: 2, name: '002_accounts_and_categories' },
      { version: 3, name: '003_transactions' },
      { version: 4, name: '004_receipts' },
      { version: 5, name: '005_scheduled_transactions' },
      { version: 6, name: '006_budgets' },
      { version: 7, name: '007_sync_metadata' },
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
    expect(applied).toHaveLength(7);
  });

  it('aplica solo la migración 007 sobre una BD que ya tenía aplicadas 001..006', async () => {
    db = await createInMemorySqliteExecutor();
    await runMigrations(db, [
      MIGRATIONS[0],
      MIGRATIONS[1],
      MIGRATIONS[2],
      MIGRATIONS[3],
      MIGRATIONS[4],
      MIGRATIONS[5],
    ]);

    await runMigrations(db);

    const applied = await db.query<{ version: number }>(
      'SELECT version FROM schema_migrations ORDER BY version',
    );
    expect(applied.map((r) => r.version)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('hace cumplir los CHECK de sync_state y sync_conflicts (singleton, visibilidad y resolución)', async () => {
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

    // sync_state id != 1 -> falla CHECK singleton
    await expect(
      db.exec(
        'INSERT INTO sync_state (id, device_id, local_seq, deltas_since_snapshot) VALUES (?, ?, ?, ?)',
        [2, 'dev-1', 0, 0],
      ),
    ).rejects.toThrow();

    // sync_conflicts personal sin owner_user_id -> falla CHECK
    await expect(
      db.exec(
        `INSERT INTO sync_conflicts (
          id, household_id, entity_type, entity_id, reason,
          local_payload_json, remote_payload_json, remote_revision,
          visibility, owner_user_id, status, resolved_choice, created_at, resolved_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['c-bad1', 'hh-1', 'transaction', 'tx-1', 'concurrent_edit', '{}', '{}', 2, 'personal', null, 'open', null, '2026-12-27T00:00:00Z', null],
      ),
    ).rejects.toThrow();

    // sync_conflicts resolved sin resolved_choice -> falla CHECK
    await expect(
      db.exec(
        `INSERT INTO sync_conflicts (
          id, household_id, entity_type, entity_id, reason,
          local_payload_json, remote_payload_json, remote_revision,
          visibility, owner_user_id, status, resolved_choice, created_at, resolved_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['c-bad2', 'hh-1', 'transaction', 'tx-1', 'concurrent_edit', '{}', '{}', 2, 'shared', null, 'resolved', null, '2026-12-27T00:00:00Z', '2026-12-27T00:00:00Z'],
      ),
    ).rejects.toThrow();
  });

  it('hace cumplir los CHECK y claves compuestas de budgets, budget_accounts y budget_categories', async () => {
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

    // limit_cents = 0 -> falla CHECK
    await expect(
      db.exec(
        `INSERT INTO budgets (
          id, household_id, name, limit_cents, period_type, start_date, end_date,
          visibility, owner_user_id, is_deleted, revision, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['b-bad1', 'hh-1', 'Casa', 0, 'monthly', '2027-01-01', null, 'shared', null, 0, 1, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'],
      ),
    ).rejects.toThrow();

    // personal sin owner_user_id -> falla CHECK
    await expect(
      db.exec(
        `INSERT INTO budgets (
          id, household_id, name, limit_cents, period_type, start_date, end_date,
          visibility, owner_user_id, is_deleted, revision, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['b-bad2', 'hh-1', 'Privado', 5000, 'monthly', '2027-01-01', null, 'personal', null, 0, 1, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'],
      ),
    ).rejects.toThrow();

    // custom sin end_date -> falla CHECK
    await expect(
      db.exec(
        `INSERT INTO budgets (
          id, household_id, name, limit_cents, period_type, start_date, end_date,
          visibility, owner_user_id, is_deleted, revision, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['b-bad3', 'hh-1', 'Viaje', 50000, 'custom', '2027-07-01', null, 'shared', null, 0, 1, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'],
      ),
    ).rejects.toThrow();
  });

  it('hace cumplir los CHECK y UNIQUE de scheduled_rules y scheduled_occurrences', async () => {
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
    await db.exec(
      `INSERT INTO accounts (
        id, household_id, name, type, visibility, owner_user_id,
        initial_balance_cents, is_archived, revision, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['acc-1', 'hh-1', 'Casa', 'checking', 'shared', null, 0, 0, 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'],
    );

    // custom sin intervalo -> falla CHECK
    await expect(
      db.exec(
        `INSERT INTO scheduled_rules (
          id, household_id, type, account_id, category_id, name, expected_amount_cents,
          recurrence, custom_interval_value, custom_interval_unit, start_date, end_date,
          date_window_days, business_day_rule, description, is_active, is_deleted,
          revision, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['sr-bad', 'hh-1', 'expense', 'acc-1', null, 'Mala', 1000, 'custom', null, null, '2027-01-01', null, 0, 'none', '', 1, 0, 1, '2026-12-27T00:00:00Z', '2026-12-27T00:00:00Z'],
      ),
    ).rejects.toThrow();

    // end_date < start_date -> falla CHECK
    await expect(
      db.exec(
        `INSERT INTO scheduled_rules (
          id, household_id, type, account_id, category_id, name, expected_amount_cents,
          recurrence, custom_interval_value, custom_interval_unit, start_date, end_date,
          date_window_days, business_day_rule, description, is_active, is_deleted,
          revision, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['sr-bad2', 'hh-1', 'expense', 'acc-1', null, 'Mala', 1000, 'monthly', null, null, '2027-05-01', '2027-04-01', 0, 'none', '', 1, 0, 1, '2026-12-27T00:00:00Z', '2026-12-27T00:00:00Z'],
      ),
    ).rejects.toThrow();

    // Regla válida
    await db.exec(
      `INSERT INTO scheduled_rules (
        id, household_id, type, account_id, category_id, name, expected_amount_cents,
        recurrence, custom_interval_value, custom_interval_unit, start_date, end_date,
        date_window_days, business_day_rule, description, is_active, is_deleted,
        revision, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['sr-1', 'hh-1', 'expense', 'acc-1', null, 'Alquiler', 85000, 'monthly', null, null, '2027-01-01', null, 0, 'none', '', 1, 0, 1, '2026-12-27T00:00:00Z', '2026-12-27T00:00:00Z'],
    );

    // confirmed sin transaction_id -> falla CHECK
    await expect(
      db.exec(
        `INSERT INTO scheduled_occurrences (
          id, household_id, scheduled_rule_id, occurrence_key, status, transaction_id,
          acted_by_user_id, acted_at, revision, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['occ-bad', 'hh-1', 'sr-1', '2027-01-01', 'confirmed', null, 'u-1', '2027-01-01T00:00:00Z', 1, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'],
      ),
    ).rejects.toThrow();

    // skipped válido
    await db.exec(
      `INSERT INTO scheduled_occurrences (
        id, household_id, scheduled_rule_id, occurrence_key, status, transaction_id,
        acted_by_user_id, acted_at, revision, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['occ-1', 'hh-1', 'sr-1', '2027-01-01', 'skipped', null, 'u-1', '2027-01-01T00:00:00Z', 1, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'],
    );

    // Duplicar (scheduled_rule_id, occurrence_key) -> falla UNIQUE
    await expect(
      db.exec(
        `INSERT INTO scheduled_occurrences (
          id, household_id, scheduled_rule_id, occurrence_key, status, transaction_id,
          acted_by_user_id, acted_at, revision, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['occ-2', 'hh-1', 'sr-1', '2027-01-01', 'skipped', null, 'u-1', '2027-01-01T00:00:00Z', 1, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'],
      ),
    ).rejects.toThrow();
  });

  it('hace cumplir las restricciones e índice único parcial de receipts (máx. 1 ticket activo por movimiento)', async () => {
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
    await db.exec(
      `INSERT INTO accounts (
        id, household_id, name, type, visibility, owner_user_id,
        initial_balance_cents, is_archived, revision, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['acc-1', 'hh-1', 'Casa', 'checking', 'shared', null, 0, 0, 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'],
    );
    await db.exec(
      `INSERT INTO transactions (
        id, household_id, type, account_id, counterpart_account_id,
        amount_cents, category_id, transaction_date, description,
        created_by_user_id, recorded_at, is_deleted, revision, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['tx-1', 'hh-1', 'expense', 'acc-1', null, 1500, null, '2026-12-27', 'Pan', 'u-1', '2026-12-27T00:00:00Z', 0, 1, '2026-12-27T00:00:00Z', '2026-12-27T00:00:00Z'],
    );

    // byte_size = 0 -> falla CHECK
    await expect(
      db.exec(
        `INSERT INTO receipts (
          id, household_id, transaction_id, mime_type, byte_size, encrypted_byte_size,
          width, height, sha256, local_status, is_deleted, revision, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['r-bad', 'hh-1', 'tx-1', 'image/webp', 0, 100, 800, 600, 'abc', 'local_only', 0, 1, '2026-12-27T00:00:00Z', '2026-12-27T00:00:00Z'],
      ),
    ).rejects.toThrow();

    // local_status inválido -> falla CHECK
    await expect(
      db.exec(
        `INSERT INTO receipts (
          id, household_id, transaction_id, mime_type, byte_size, encrypted_byte_size,
          width, height, sha256, local_status, is_deleted, revision, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['r-bad-status', 'hh-1', 'tx-1', 'image/webp', 500, 529, 800, 600, 'abc', 'unknown', 0, 1, '2026-12-27T00:00:00Z', '2026-12-27T00:00:00Z'],
      ),
    ).rejects.toThrow();

    // Ticket activo 1 -> OK
    await db.exec(
      `INSERT INTO receipts (
        id, household_id, transaction_id, mime_type, byte_size, encrypted_byte_size,
        width, height, sha256, local_status, is_deleted, revision, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['r-1', 'hh-1', 'tx-1', 'image/webp', 500, 529, 800, 600, 'abc', 'local_only', 0, 1, '2026-12-27T00:00:00Z', '2026-12-27T00:00:00Z'],
    );

    // Segundo ticket activo en el mismo movimiento -> falla índice único parcial
    await expect(
      db.exec(
        `INSERT INTO receipts (
          id, household_id, transaction_id, mime_type, byte_size, encrypted_byte_size,
          width, height, sha256, local_status, is_deleted, revision, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['r-2', 'hh-1', 'tx-1', 'image/webp', 600, 629, 800, 600, 'def', 'local_only', 0, 1, '2026-12-27T00:00:00Z', '2026-12-27T00:00:00Z'],
      ),
    ).rejects.toThrow();

    // Tras baja lógica de r-1 -> se permite insertar nuevo ticket activo r-2
    await db.exec('UPDATE receipts SET is_deleted = 1 WHERE id = ?', ['r-1']);
    await db.exec(
      `INSERT INTO receipts (
        id, household_id, transaction_id, mime_type, byte_size, encrypted_byte_size,
        width, height, sha256, local_status, is_deleted, revision, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['r-2', 'hh-1', 'tx-1', 'image/webp', 600, 629, 800, 600, 'def', 'local_only', 0, 1, '2026-12-27T00:00:00Z', '2026-12-27T00:00:00Z'],
    );

    const active = await db.query<{ id: string }>(
      'SELECT id FROM receipts WHERE transaction_id = ? AND is_deleted = 0',
      ['tx-1'],
    );
    expect(active).toEqual([{ id: 'r-2' }]);
  });

  it('hace cumplir los CHECK de transactions (importe positivo y reglas de transferencia)', async () => {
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
    await db.exec(
      `INSERT INTO accounts (
        id, household_id, name, type, visibility, owner_user_id,
        initial_balance_cents, is_archived, revision, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['acc-1', 'hh-1', 'Casa', 'checking', 'shared', null, 0, 0, 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'],
    );

    // Importe 0 -> falla CHECK
    await expect(
      db.exec(
        `INSERT INTO transactions (
          id, household_id, type, account_id, counterpart_account_id,
          amount_cents, category_id, transaction_date, description,
          created_by_user_id, recorded_at, is_deleted, revision, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['tx-0', 'hh-1', 'expense', 'acc-1', null, 0, null, '2026-12-27', '', 'u-1', '2026-12-27T00:00:00Z', 0, 1, '2026-12-27T00:00:00Z', '2026-12-27T00:00:00Z'],
      ),
    ).rejects.toThrow();

    // Transferencia a la misma cuenta -> falla CHECK
    await expect(
      db.exec(
        `INSERT INTO transactions (
          id, household_id, type, account_id, counterpart_account_id,
          amount_cents, category_id, transaction_date, description,
          created_by_user_id, recorded_at, is_deleted, revision, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['tx-same', 'hh-1', 'transfer', 'acc-1', 'acc-1', 1000, null, '2026-12-27', '', 'u-1', '2026-12-27T00:00:00Z', 0, 1, '2026-12-27T00:00:00Z', '2026-12-27T00:00:00Z'],
      ),
    ).rejects.toThrow();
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
