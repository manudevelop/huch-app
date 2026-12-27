import type { SqlExecutor } from './types';

export interface Migration {
  readonly version: number;
  readonly name: string;
  readonly sql: string;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: '001_household_and_users',
    sql: `
      CREATE TABLE household (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        currency TEXT NOT NULL,
        kdf_salt TEXT NOT NULL,
        kdf_iterations INTEGER NOT NULL,
        key_check_ciphertext TEXT NOT NULL,
        key_check_iv TEXT NOT NULL,
        revision INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        household_id TEXT NOT NULL REFERENCES household(id),
        name TEXT NOT NULL,
        pin_hash TEXT NOT NULL,
        pin_salt TEXT NOT NULL,
        pin_iterations INTEGER NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
        revision INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 2,
    name: '002_accounts_and_categories',
    sql: `
      CREATE TABLE accounts (
        id TEXT PRIMARY KEY,
        household_id TEXT NOT NULL REFERENCES household(id),
        name TEXT NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('checking', 'savings', 'cash', 'card')),
        visibility TEXT NOT NULL CHECK (visibility IN ('shared', 'personal')),
        owner_user_id TEXT REFERENCES users(id),
        initial_balance_cents INTEGER NOT NULL DEFAULT 0,
        is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
        revision INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (
          (visibility = 'shared' AND owner_user_id IS NULL) OR
          (visibility = 'personal' AND owner_user_id IS NOT NULL)
        )
      );

      CREATE INDEX idx_accounts_household_visibility
        ON accounts(household_id, visibility, owner_user_id);

      CREATE TABLE categories (
        id TEXT PRIMARY KEY,
        household_id TEXT NOT NULL REFERENCES household(id),
        parent_id TEXT REFERENCES categories(id),
        name TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
        is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
        revision INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX idx_categories_household_parent
        ON categories(household_id, parent_id);
    `,
  },
  {
    version: 3,
    name: '003_transactions',
    sql: `
      CREATE TABLE transactions (
        id TEXT PRIMARY KEY,
        household_id TEXT NOT NULL REFERENCES household(id),
        type TEXT NOT NULL CHECK (type IN ('expense', 'income', 'transfer')),
        account_id TEXT NOT NULL REFERENCES accounts(id),
        counterpart_account_id TEXT REFERENCES accounts(id),
        amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
        category_id TEXT REFERENCES categories(id),
        transaction_date TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        created_by_user_id TEXT NOT NULL REFERENCES users(id),
        recorded_at TEXT NOT NULL,
        is_deleted INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
        revision INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (
          (type IN ('expense', 'income') AND counterpart_account_id IS NULL) OR
          (type = 'transfer' AND counterpart_account_id IS NOT NULL AND counterpart_account_id != account_id AND category_id IS NULL)
        )
      );

      CREATE INDEX idx_transactions_household_date
        ON transactions(household_id, is_deleted, transaction_date DESC, recorded_at DESC);

      CREATE INDEX idx_transactions_account
        ON transactions(account_id, is_deleted);

      CREATE INDEX idx_transactions_counterpart_account
        ON transactions(counterpart_account_id, is_deleted);

      CREATE INDEX idx_transactions_category
        ON transactions(category_id, is_deleted);
    `,
  },
  {
    version: 4,
    name: '004_receipts',
    sql: `
      CREATE TABLE receipts (
        id TEXT PRIMARY KEY,
        household_id TEXT NOT NULL REFERENCES household(id),
        transaction_id TEXT NOT NULL REFERENCES transactions(id),
        mime_type TEXT NOT NULL,
        byte_size INTEGER NOT NULL CHECK (byte_size > 0),
        encrypted_byte_size INTEGER NOT NULL CHECK (encrypted_byte_size > 0),
        width INTEGER CHECK (width IS NULL OR width > 0),
        height INTEGER CHECK (height IS NULL OR height > 0),
        sha256 TEXT NOT NULL,
        local_status TEXT NOT NULL DEFAULT 'local_only'
          CHECK (local_status IN ('local_only', 'synced', 'pending_download')),
        is_deleted INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
        revision INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE UNIQUE INDEX idx_receipts_active_transaction
        ON receipts(transaction_id) WHERE is_deleted = 0;

      CREATE INDEX idx_receipts_household_deleted
        ON receipts(household_id, is_deleted);
    `,
  },
  {
    version: 5,
    name: '005_scheduled_transactions',
    sql: `
      CREATE TABLE scheduled_rules (
        id TEXT PRIMARY KEY,
        household_id TEXT NOT NULL REFERENCES household(id),
        type TEXT NOT NULL CHECK (type IN ('expense', 'income')),
        account_id TEXT NOT NULL REFERENCES accounts(id),
        category_id TEXT REFERENCES categories(id),
        name TEXT NOT NULL,
        expected_amount_cents INTEGER NOT NULL CHECK (expected_amount_cents > 0),
        recurrence TEXT NOT NULL CHECK (
          recurrence IN ('once', 'weekly', 'biweekly', 'monthly', 'yearly', 'custom')
        ),
        custom_interval_value INTEGER CHECK (
          (recurrence != 'custom' AND custom_interval_value IS NULL) OR
          (recurrence = 'custom' AND custom_interval_value IS NOT NULL AND custom_interval_value >= 1)
        ),
        custom_interval_unit TEXT CHECK (
          (recurrence != 'custom' AND custom_interval_unit IS NULL) OR
          (recurrence = 'custom' AND custom_interval_unit IS NOT NULL AND custom_interval_unit IN ('days', 'weeks', 'months'))
        ),
        start_date TEXT NOT NULL,
        end_date TEXT,
        date_window_days INTEGER NOT NULL DEFAULT 0 CHECK (date_window_days >= 0),
        business_day_rule TEXT NOT NULL DEFAULT 'none'
          CHECK (business_day_rule IN ('none', 'next', 'previous')),
        description TEXT NOT NULL DEFAULT '',
        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
        is_deleted INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
        revision INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (end_date IS NULL OR end_date >= start_date)
      );

      CREATE INDEX idx_scheduled_rules_household_active
        ON scheduled_rules(household_id, is_deleted, is_active);

      CREATE TABLE scheduled_occurrences (
        id TEXT PRIMARY KEY,
        household_id TEXT NOT NULL REFERENCES household(id),
        scheduled_rule_id TEXT NOT NULL REFERENCES scheduled_rules(id),
        occurrence_key TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('confirmed', 'skipped')),
        transaction_id TEXT REFERENCES transactions(id),
        acted_by_user_id TEXT NOT NULL REFERENCES users(id),
        acted_at TEXT NOT NULL,
        revision INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (scheduled_rule_id, occurrence_key),
        CHECK (
          (status = 'confirmed' AND transaction_id IS NOT NULL) OR
          (status = 'skipped' AND transaction_id IS NULL)
        )
      );

      CREATE INDEX idx_scheduled_occurrences_rule
        ON scheduled_occurrences(scheduled_rule_id, occurrence_key);
    `,
  },
  {
    version: 6,
    name: '006_budgets',
    sql: `
      CREATE TABLE budgets (
        id TEXT PRIMARY KEY,
        household_id TEXT NOT NULL REFERENCES household(id),
        name TEXT NOT NULL,
        limit_cents INTEGER NOT NULL CHECK (limit_cents > 0),
        period_type TEXT NOT NULL CHECK (
          period_type IN ('weekly', 'biweekly', 'monthly', 'yearly', 'custom')
        ),
        start_date TEXT NOT NULL,
        end_date TEXT,
        visibility TEXT NOT NULL CHECK (visibility IN ('shared', 'personal')),
        owner_user_id TEXT REFERENCES users(id),
        is_deleted INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
        revision INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (
          (visibility = 'shared' AND owner_user_id IS NULL) OR
          (visibility = 'personal' AND owner_user_id IS NOT NULL)
        ),
        CHECK (
          (period_type != 'custom') OR
          (end_date IS NOT NULL AND end_date >= start_date)
        )
      );

      CREATE INDEX idx_budgets_household_visibility
        ON budgets(household_id, is_deleted, visibility, owner_user_id);

      CREATE TABLE budget_accounts (
        budget_id TEXT NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
        account_id TEXT NOT NULL REFERENCES accounts(id),
        PRIMARY KEY (budget_id, account_id)
      );

      CREATE TABLE budget_categories (
        budget_id TEXT NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
        category_id TEXT NOT NULL REFERENCES categories(id),
        PRIMARY KEY (budget_id, category_id)
      );
    `,
  },
  {
    version: 7,
    name: '007_sync_metadata',
    sql: `
      CREATE TABLE sync_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        device_id TEXT NOT NULL,
        local_seq INTEGER NOT NULL DEFAULT 0 CHECK (local_seq >= 0),
        last_synced_at TEXT,
        last_snapshot_path TEXT,
        deltas_since_snapshot INTEGER NOT NULL DEFAULT 0 CHECK (deltas_since_snapshot >= 0)
      );

      CREATE TABLE sync_entity_watermarks (
        entity_type TEXT NOT NULL CHECK (
          entity_type IN (
            'household', 'user', 'account', 'category',
            'transaction', 'receipt', 'scheduled_rule',
            'scheduled_occurrence', 'budget'
          )
        ),
        entity_id TEXT NOT NULL,
        synced_revision INTEGER NOT NULL CHECK (synced_revision >= 1),
        synced_payload_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (entity_type, entity_id)
      );

      CREATE TABLE sync_applied_deltas (
        delta_path TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE sync_conflicts (
        id TEXT PRIMARY KEY,
        household_id TEXT NOT NULL REFERENCES household(id),
        entity_type TEXT NOT NULL CHECK (
          entity_type IN (
            'household', 'user', 'account', 'category',
            'transaction', 'receipt', 'scheduled_rule',
            'scheduled_occurrence', 'budget'
          )
        ),
        entity_id TEXT NOT NULL,
        reason TEXT NOT NULL CHECK (
          reason IN ('concurrent_edit', 'deterministic_occurrence_collision')
        ),
        local_payload_json TEXT NOT NULL,
        remote_payload_json TEXT NOT NULL,
        remote_revision INTEGER NOT NULL CHECK (remote_revision >= 1),
        visibility TEXT NOT NULL CHECK (visibility IN ('shared', 'personal')),
        owner_user_id TEXT REFERENCES users(id),
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
        resolved_choice TEXT CHECK (
          (status = 'open' AND resolved_choice IS NULL) OR
          (status = 'resolved' AND resolved_choice IS NOT NULL AND resolved_choice IN ('local', 'remote'))
        ),
        created_at TEXT NOT NULL,
        resolved_at TEXT,
        CHECK (
          (visibility = 'shared' AND owner_user_id IS NULL) OR
          (visibility = 'personal' AND owner_user_id IS NOT NULL)
        )
      );

      CREATE INDEX idx_sync_conflicts_visibility
        ON sync_conflicts(household_id, status, visibility, owner_user_id);
    `,
  },
];

export async function runMigrations(
  db: SqlExecutor,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<void> {
  await db.exec('PRAGMA foreign_keys = ON;');
  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = await db.query<{ version: number }>(
    'SELECT version FROM schema_migrations',
  );
  const appliedVersions = new Set(appliedRows.map((row) => row.version));

  const sorted = [...migrations].sort((a, b) => a.version - b.version);

  for (const migration of sorted) {
    if (appliedVersions.has(migration.version)) {
      continue;
    }

    await db.transaction(async (tx) => {
      await tx.exec(migration.sql);
      await tx.exec(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
        [migration.version, migration.name, new Date().toISOString()],
      );
    });
  }
}
