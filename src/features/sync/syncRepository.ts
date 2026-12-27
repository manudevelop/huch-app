import type { SqlTransaction } from '../../infrastructure/db/types';
import type {
  AccountSyncPayload,
  BudgetSyncPayload,
  CategorySyncPayload,
  HouseholdSyncPayload,
  ReceiptSyncPayload,
  ScheduledOccurrenceSyncPayload,
  ScheduledRuleSyncPayload,
  SyncConflict,
  SyncConflictChoice,
  SyncConflictPayload,
  SyncConflictReason,
  SyncEntityPayload,
  SyncEntityRecord,
  SyncEntityType,
  SyncEntityWatermark,
  SyncState,
  TransactionSyncPayload,
  UserSyncPayload,
} from './syncTypes';

interface SyncStateRow extends Record<string, unknown> {
  device_id: string;
  local_seq: number;
  last_synced_at: string | null;
  last_snapshot_path: string | null;
  deltas_since_snapshot: number;
}

interface WatermarkRow extends Record<string, unknown> {
  entity_type: SyncEntityType;
  entity_id: string;
  synced_revision: number;
  synced_payload_json: string;
  updated_at: string;
}

interface ConflictRow extends Record<string, unknown> {
  id: string;
  household_id: string;
  entity_type: SyncEntityType;
  entity_id: string;
  reason: SyncConflictReason;
  local_payload_json: string;
  remote_payload_json: string;
  remote_revision: number;
  visibility: 'shared' | 'personal';
  owner_user_id: string | null;
  status: 'open' | 'resolved';
  resolved_choice: SyncConflictChoice | null;
  created_at: string;
  resolved_at: string | null;
}

export function entityKey(entityType: SyncEntityType, entityId: string): string {
  return `${entityType}:${entityId}`;
}

export async function ensureSyncState(db: SqlTransaction): Promise<SyncState> {
  const rows = await db.query<SyncStateRow>(
    `SELECT device_id, local_seq, last_synced_at, last_snapshot_path, deltas_since_snapshot
     FROM sync_state WHERE id = 1`,
  );
  if (rows.length > 0) {
    const r = rows[0];
    return {
      deviceId: r.device_id,
      localSeq: r.local_seq,
      lastSyncedAt: r.last_synced_at,
      lastSnapshotPath: r.last_snapshot_path,
      deltasSinceSnapshot: r.deltas_since_snapshot,
    };
  }

  const deviceId = globalThis.crypto.randomUUID();
  await db.exec(
    `INSERT INTO sync_state (id, device_id, local_seq, last_synced_at, last_snapshot_path, deltas_since_snapshot)
     VALUES (1, ?, 0, NULL, NULL, 0)`,
    [deviceId],
  );
  return {
    deviceId,
    localSeq: 0,
    lastSyncedAt: null,
    lastSnapshotPath: null,
    deltasSinceSnapshot: 0,
  };
}

export async function updateSyncState(
  db: SqlTransaction,
  patch: Partial<Omit<SyncState, 'deviceId'>>,
): Promise<SyncState> {
  const current = await ensureSyncState(db);
  const next: SyncState = {
    deviceId: current.deviceId,
    localSeq: patch.localSeq ?? current.localSeq,
    lastSyncedAt:
      patch.lastSyncedAt !== undefined ? patch.lastSyncedAt : current.lastSyncedAt,
    lastSnapshotPath:
      patch.lastSnapshotPath !== undefined
        ? patch.lastSnapshotPath
        : current.lastSnapshotPath,
    deltasSinceSnapshot:
      patch.deltasSinceSnapshot ?? current.deltasSinceSnapshot,
  };
  await db.exec(
    `UPDATE sync_state
     SET local_seq = ?, last_synced_at = ?, last_snapshot_path = ?, deltas_since_snapshot = ?
     WHERE id = 1`,
    [
      next.localSeq,
      next.lastSyncedAt,
      next.lastSnapshotPath,
      next.deltasSinceSnapshot,
    ],
  );
  return next;
}

export async function listEntityWatermarks(
  db: SqlTransaction,
): Promise<Map<string, SyncEntityWatermark>> {
  const rows = await db.query<WatermarkRow>(
    `SELECT entity_type, entity_id, synced_revision, synced_payload_json, updated_at
     FROM sync_entity_watermarks`,
  );
  const map = new Map<string, SyncEntityWatermark>();
  for (const row of rows) {
    map.set(entityKey(row.entity_type, row.entity_id), {
      entityType: row.entity_type,
      entityId: row.entity_id,
      syncedRevision: row.synced_revision,
      syncedPayloadJson: row.synced_payload_json,
      updatedAt: row.updated_at,
    });
  }
  return map;
}

export async function upsertEntityWatermark(
  db: SqlTransaction,
  entityType: SyncEntityType,
  entityId: string,
  syncedRevision: number,
  syncedPayloadJson: string,
  updatedAt: string,
): Promise<void> {
  await db.exec(
    `INSERT INTO sync_entity_watermarks (
       entity_type, entity_id, synced_revision, synced_payload_json, updated_at
     ) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (entity_type, entity_id) DO UPDATE SET
       synced_revision = excluded.synced_revision,
       synced_payload_json = excluded.synced_payload_json,
       updated_at = excluded.updated_at`,
    [entityType, entityId, syncedRevision, syncedPayloadJson, updatedAt],
  );
}

export async function isDeltaApplied(
  db: SqlTransaction,
  deltaPath: string,
): Promise<boolean> {
  const rows = await db.query<{ delta_path: string }>(
    'SELECT delta_path FROM sync_applied_deltas WHERE delta_path = ?',
    [deltaPath],
  );
  return rows.length > 0;
}

export async function listAppliedDeltas(db: SqlTransaction): Promise<string[]> {
  const rows = await db.query<{ delta_path: string }>(
    'SELECT delta_path FROM sync_applied_deltas ORDER BY delta_path ASC',
  );
  return rows.map((r) => r.delta_path);
}

export async function markDeltaApplied(
  db: SqlTransaction,
  deltaPath: string,
  appliedAt: string,
): Promise<void> {
  await db.exec(
    `INSERT OR IGNORE INTO sync_applied_deltas (delta_path, applied_at)
     VALUES (?, ?)`,
    [deltaPath, appliedAt],
  );
}

export async function listAllSyncEntities(
  db: SqlTransaction,
  householdId: string,
): Promise<SyncEntityRecord[]> {
  const entities: SyncEntityRecord[] = [];

  // 1. household
  const households = await db.query<{
    id: string;
    name: string;
    currency: string;
    kdf_salt: string;
    kdf_iterations: number;
    key_check_ciphertext: string;
    key_check_iv: string;
    revision: number;
    created_at: string;
    updated_at: string;
  }>('SELECT * FROM household WHERE id = ?', [householdId]);
  for (const h of households) {
    const payload: HouseholdSyncPayload = {
      id: h.id,
      name: h.name,
      currency: h.currency,
      kdfSalt: h.kdf_salt,
      kdfIterations: h.kdf_iterations,
      keyCheckCiphertext: h.key_check_ciphertext,
      keyCheckIv: h.key_check_iv,
      revision: h.revision,
      createdAt: h.created_at,
      updatedAt: h.updated_at,
    };
    entities.push({ entityType: 'household', entityId: h.id, revision: h.revision, payload });
  }

  // 2. users
  const users = await db.query<{
    id: string;
    household_id: string;
    name: string;
    pin_hash: string;
    pin_salt: string;
    pin_iterations: number;
    is_active: number;
    revision: number;
    created_at: string;
    updated_at: string;
  }>('SELECT * FROM users WHERE household_id = ? ORDER BY created_at ASC, id ASC', [householdId]);
  for (const u of users) {
    const payload: UserSyncPayload = {
      id: u.id,
      householdId: u.household_id,
      name: u.name,
      pinHash: u.pin_hash,
      pinSalt: u.pin_salt,
      pinIterations: u.pin_iterations,
      isActive: u.is_active === 1,
      revision: u.revision,
      createdAt: u.created_at,
      updatedAt: u.updated_at,
    };
    entities.push({ entityType: 'user', entityId: u.id, revision: u.revision, payload });
  }

  // 3. accounts
  const accounts = await db.query<{
    id: string;
    household_id: string;
    name: string;
    type: AccountSyncPayload['type'];
    visibility: AccountSyncPayload['visibility'];
    owner_user_id: string | null;
    initial_balance_cents: number;
    is_archived: number;
    revision: number;
    created_at: string;
    updated_at: string;
  }>('SELECT * FROM accounts WHERE household_id = ? ORDER BY created_at ASC, id ASC', [householdId]);
  for (const a of accounts) {
    const payload: AccountSyncPayload = {
      id: a.id,
      householdId: a.household_id,
      name: a.name,
      type: a.type,
      visibility: a.visibility,
      ownerUserId: a.owner_user_id,
      initialBalanceCents: a.initial_balance_cents,
      isArchived: a.is_archived === 1,
      revision: a.revision,
      createdAt: a.created_at,
      updatedAt: a.updated_at,
    };
    entities.push({ entityType: 'account', entityId: a.id, revision: a.revision, payload });
  }

  // 4. categories (parents first!)
  const categories = await db.query<{
    id: string;
    household_id: string;
    parent_id: string | null;
    name: string;
    kind: CategorySyncPayload['kind'];
    is_archived: number;
    revision: number;
    created_at: string;
    updated_at: string;
  }>(
    `SELECT * FROM categories
     WHERE household_id = ?
     ORDER BY CASE WHEN parent_id IS NULL THEN 0 ELSE 1 END ASC, created_at ASC, id ASC`,
    [householdId],
  );
  for (const c of categories) {
    const payload: CategorySyncPayload = {
      id: c.id,
      householdId: c.household_id,
      parentId: c.parent_id,
      name: c.name,
      kind: c.kind,
      isArchived: c.is_archived === 1,
      revision: c.revision,
      createdAt: c.created_at,
      updatedAt: c.updated_at,
    };
    entities.push({ entityType: 'category', entityId: c.id, revision: c.revision, payload });
  }

  // 5. transactions
  const transactions = await db.query<{
    id: string;
    household_id: string;
    type: TransactionSyncPayload['type'];
    account_id: string;
    counterpart_account_id: string | null;
    amount_cents: number;
    category_id: string | null;
    transaction_date: string;
    description: string;
    created_by_user_id: string;
    recorded_at: string;
    is_deleted: number;
    revision: number;
    created_at: string;
    updated_at: string;
  }>('SELECT * FROM transactions WHERE household_id = ? ORDER BY created_at ASC, id ASC', [householdId]);
  for (const t of transactions) {
    const payload: TransactionSyncPayload = {
      id: t.id,
      householdId: t.household_id,
      type: t.type,
      accountId: t.account_id,
      counterpartAccountId: t.counterpart_account_id,
      amountCents: t.amount_cents,
      categoryId: t.category_id,
      transactionDate: t.transaction_date,
      description: t.description,
      createdByUserId: t.created_by_user_id,
      recordedAt: t.recorded_at,
      isDeleted: t.is_deleted === 1,
      revision: t.revision,
      createdAt: t.created_at,
      updatedAt: t.updated_at,
    };
    entities.push({ entityType: 'transaction', entityId: t.id, revision: t.revision, payload });
  }

  // 6. receipts (deleted first so active replacements don't hit unique index during replay!)
  const receipts = await db.query<{
    id: string;
    household_id: string;
    transaction_id: string;
    mime_type: string;
    byte_size: number;
    encrypted_byte_size: number;
    width: number | null;
    height: number | null;
    sha256: string;
    is_deleted: number;
    revision: number;
    created_at: string;
    updated_at: string;
  }>(
    `SELECT * FROM receipts
     WHERE household_id = ?
     ORDER BY is_deleted DESC, created_at ASC, id ASC`,
    [householdId],
  );
  for (const r of receipts) {
    const payload: ReceiptSyncPayload = {
      id: r.id,
      householdId: r.household_id,
      transactionId: r.transaction_id,
      mimeType: r.mime_type,
      byteSize: r.byte_size,
      encryptedByteSize: r.encrypted_byte_size,
      width: r.width,
      height: r.height,
      sha256: r.sha256,
      isDeleted: r.is_deleted === 1,
      revision: r.revision,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
    entities.push({ entityType: 'receipt', entityId: r.id, revision: r.revision, payload });
  }

  // 7. scheduled_rules
  const rules = await db.query<{
    id: string;
    household_id: string;
    type: ScheduledRuleSyncPayload['type'];
    account_id: string;
    category_id: string | null;
    name: string;
    expected_amount_cents: number;
    recurrence: ScheduledRuleSyncPayload['recurrence'];
    custom_interval_value: number | null;
    custom_interval_unit: ScheduledRuleSyncPayload['customIntervalUnit'];
    start_date: string;
    end_date: string | null;
    date_window_days: number;
    business_day_rule: ScheduledRuleSyncPayload['businessDayRule'];
    description: string;
    is_active: number;
    is_deleted: number;
    revision: number;
    created_at: string;
    updated_at: string;
  }>('SELECT * FROM scheduled_rules WHERE household_id = ? ORDER BY created_at ASC, id ASC', [householdId]);
  for (const sr of rules) {
    const payload: ScheduledRuleSyncPayload = {
      id: sr.id,
      householdId: sr.household_id,
      type: sr.type,
      accountId: sr.account_id,
      categoryId: sr.category_id,
      name: sr.name,
      expectedAmountCents: sr.expected_amount_cents,
      recurrence: sr.recurrence,
      customIntervalValue: sr.custom_interval_value,
      customIntervalUnit: sr.custom_interval_unit,
      startDate: sr.start_date,
      endDate: sr.end_date,
      dateWindowDays: sr.date_window_days,
      businessDayRule: sr.business_day_rule,
      description: sr.description,
      isActive: sr.is_active === 1,
      isDeleted: sr.is_deleted === 1,
      revision: sr.revision,
      createdAt: sr.created_at,
      updatedAt: sr.updated_at,
    };
    entities.push({
      entityType: 'scheduled_rule',
      entityId: sr.id,
      revision: sr.revision,
      payload,
    });
  }

  // 8. scheduled_occurrences
  const occurrences = await db.query<{
    id: string;
    household_id: string;
    scheduled_rule_id: string;
    occurrence_key: string;
    status: ScheduledOccurrenceSyncPayload['status'];
    transaction_id: string | null;
    acted_by_user_id: string;
    acted_at: string;
    revision: number;
    created_at: string;
    updated_at: string;
  }>('SELECT * FROM scheduled_occurrences WHERE household_id = ? ORDER BY created_at ASC, id ASC', [householdId]);
  for (const occ of occurrences) {
    const payload: ScheduledOccurrenceSyncPayload = {
      id: occ.id,
      householdId: occ.household_id,
      scheduledRuleId: occ.scheduled_rule_id,
      occurrenceKey: occ.occurrence_key,
      status: occ.status,
      transactionId: occ.transaction_id,
      actedByUserId: occ.acted_by_user_id,
      actedAt: occ.acted_at,
      revision: occ.revision,
      createdAt: occ.created_at,
      updatedAt: occ.updated_at,
    };
    entities.push({
      entityType: 'scheduled_occurrence',
      entityId: occ.id,
      revision: occ.revision,
      payload,
    });
  }

  // 9. budgets (with sorted accountIds and categoryIds)
  const budgets = await db.query<{
    id: string;
    household_id: string;
    name: string;
    limit_cents: number;
    period_type: BudgetSyncPayload['periodType'];
    start_date: string;
    end_date: string | null;
    visibility: BudgetSyncPayload['visibility'];
    owner_user_id: string | null;
    is_deleted: number;
    revision: number;
    created_at: string;
    updated_at: string;
  }>('SELECT * FROM budgets WHERE household_id = ? ORDER BY created_at ASC, id ASC', [householdId]);

  const budgetAccounts = await db.query<{ budget_id: string; account_id: string }>(
    `SELECT ba.budget_id, ba.account_id
     FROM budget_accounts ba
     INNER JOIN budgets b ON b.id = ba.budget_id
     WHERE b.household_id = ?
     ORDER BY ba.account_id ASC`,
    [householdId],
  );
  const budgetCategories = await db.query<{ budget_id: string; category_id: string }>(
    `SELECT bc.budget_id, bc.category_id
     FROM budget_categories bc
     INNER JOIN budgets b ON b.id = bc.budget_id
     WHERE b.household_id = ?
     ORDER BY bc.category_id ASC`,
    [householdId],
  );

  const accMap = new Map<string, string[]>();
  for (const row of budgetAccounts) {
    const list = accMap.get(row.budget_id) ?? [];
    list.push(row.account_id);
    accMap.set(row.budget_id, list);
  }
  const catMap = new Map<string, string[]>();
  for (const row of budgetCategories) {
    const list = catMap.get(row.budget_id) ?? [];
    list.push(row.category_id);
    catMap.set(row.budget_id, list);
  }

  for (const b of budgets) {
    const payload: BudgetSyncPayload = {
      id: b.id,
      householdId: b.household_id,
      name: b.name,
      limitCents: b.limit_cents,
      periodType: b.period_type,
      startDate: b.start_date,
      endDate: b.end_date,
      visibility: b.visibility,
      ownerUserId: b.owner_user_id,
      isDeleted: b.is_deleted === 1,
      accountIds: accMap.get(b.id) ?? [],
      categoryIds: catMap.get(b.id) ?? [],
      revision: b.revision,
      createdAt: b.created_at,
      updatedAt: b.updated_at,
    };
    entities.push({ entityType: 'budget', entityId: b.id, revision: b.revision, payload });
  }

  return entities;
}

export async function findSyncEntityById(
  db: SqlTransaction,
  householdId: string,
  entityType: SyncEntityType,
  entityId: string,
): Promise<SyncEntityRecord | null> {
  const all = await listAllSyncEntities(db, householdId);
  return all.find((e) => e.entityType === entityType && e.entityId === entityId) ?? null;
}

export interface ApplyEntityOptions {
  receiptLocalStatus?: 'local_only' | 'synced' | 'pending_download';
}

export async function applySyncEntityRecord(
  db: SqlTransaction,
  entityType: SyncEntityType,
  payload: SyncEntityPayload,
  options: ApplyEntityOptions = {},
): Promise<void> {
  switch (entityType) {
    case 'household': {
      const h = payload as HouseholdSyncPayload;
      await db.exec(
        `INSERT INTO household (
           id, name, currency, kdf_salt, kdf_iterations,
           key_check_ciphertext, key_check_iv, revision, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           name = excluded.name,
           currency = excluded.currency,
           kdf_salt = excluded.kdf_salt,
           kdf_iterations = excluded.kdf_iterations,
           key_check_ciphertext = excluded.key_check_ciphertext,
           key_check_iv = excluded.key_check_iv,
           revision = excluded.revision,
           updated_at = excluded.updated_at`,
        [
          h.id,
          h.name,
          h.currency,
          h.kdfSalt,
          h.kdfIterations,
          h.keyCheckCiphertext,
          h.keyCheckIv,
          h.revision,
          h.createdAt,
          h.updatedAt,
        ],
      );
      return;
    }

    case 'user': {
      const u = payload as UserSyncPayload;
      await db.exec(
        `INSERT INTO users (
           id, household_id, name, pin_hash, pin_salt, pin_iterations,
           is_active, revision, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           name = excluded.name,
           pin_hash = excluded.pin_hash,
           pin_salt = excluded.pin_salt,
           pin_iterations = excluded.pin_iterations,
           is_active = excluded.is_active,
           revision = excluded.revision,
           updated_at = excluded.updated_at`,
        [
          u.id,
          u.householdId,
          u.name,
          u.pinHash,
          u.pinSalt,
          u.pinIterations,
          u.isActive ? 1 : 0,
          u.revision,
          u.createdAt,
          u.updatedAt,
        ],
      );
      return;
    }

    case 'account': {
      const a = payload as AccountSyncPayload;
      await db.exec(
        `INSERT INTO accounts (
           id, household_id, name, type, visibility, owner_user_id,
           initial_balance_cents, is_archived, revision, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           name = excluded.name,
           type = excluded.type,
           visibility = excluded.visibility,
           owner_user_id = excluded.owner_user_id,
           initial_balance_cents = excluded.initial_balance_cents,
           is_archived = excluded.is_archived,
           revision = excluded.revision,
           updated_at = excluded.updated_at`,
        [
          a.id,
          a.householdId,
          a.name,
          a.type,
          a.visibility,
          a.ownerUserId,
          a.initialBalanceCents,
          a.isArchived ? 1 : 0,
          a.revision,
          a.createdAt,
          a.updatedAt,
        ],
      );
      return;
    }

    case 'category': {
      const c = payload as CategorySyncPayload;
      await db.exec(
        `INSERT INTO categories (
           id, household_id, parent_id, name, kind, is_archived,
           revision, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           parent_id = excluded.parent_id,
           name = excluded.name,
           kind = excluded.kind,
           is_archived = excluded.is_archived,
           revision = excluded.revision,
           updated_at = excluded.updated_at`,
        [
          c.id,
          c.householdId,
          c.parentId,
          c.name,
          c.kind,
          c.isArchived ? 1 : 0,
          c.revision,
          c.createdAt,
          c.updatedAt,
        ],
      );
      return;
    }

    case 'transaction': {
      const t = payload as TransactionSyncPayload;
      await db.exec(
        `INSERT INTO transactions (
           id, household_id, type, account_id, counterpart_account_id,
           amount_cents, category_id, transaction_date, description,
           created_by_user_id, recorded_at, is_deleted, revision, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           type = excluded.type,
           account_id = excluded.account_id,
           counterpart_account_id = excluded.counterpart_account_id,
           amount_cents = excluded.amount_cents,
           category_id = excluded.category_id,
           transaction_date = excluded.transaction_date,
           description = excluded.description,
           created_by_user_id = excluded.created_by_user_id,
           recorded_at = excluded.recorded_at,
           is_deleted = excluded.is_deleted,
           revision = excluded.revision,
           updated_at = excluded.updated_at`,
        [
          t.id,
          t.householdId,
          t.type,
          t.accountId,
          t.counterpartAccountId,
          t.amountCents,
          t.categoryId,
          t.transactionDate,
          t.description,
          t.createdByUserId,
          t.recordedAt,
          t.isDeleted ? 1 : 0,
          t.revision,
          t.createdAt,
          t.updatedAt,
        ],
      );
      return;
    }

    case 'receipt': {
      const r = payload as ReceiptSyncPayload;
      const defaultStatus = options.receiptLocalStatus ?? 'pending_download';
      // Si se inserta un ticket activo remoto sobre un movimiento que ya tenía otro activo,
      // evitar colisión con idx_receipts_active_transaction si el antiguo aún no llegó borrado
      if (!r.isDeleted) {
        await db.exec(
          `UPDATE receipts SET is_deleted = 1 WHERE transaction_id = ? AND id != ? AND is_deleted = 0`,
          [r.transactionId, r.id],
        );
      }
      await db.exec(
        `INSERT INTO receipts (
           id, household_id, transaction_id, mime_type, byte_size, encrypted_byte_size,
           width, height, sha256, local_status, is_deleted, revision, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           mime_type = excluded.mime_type,
           byte_size = excluded.byte_size,
           encrypted_byte_size = excluded.encrypted_byte_size,
           width = excluded.width,
           height = excluded.height,
           sha256 = excluded.sha256,
           is_deleted = excluded.is_deleted,
           revision = excluded.revision,
           updated_at = excluded.updated_at`,
        [
          r.id,
          r.householdId,
          r.transactionId,
          r.mimeType,
          r.byteSize,
          r.encryptedByteSize,
          r.width,
          r.height,
          r.sha256,
          defaultStatus,
          r.isDeleted ? 1 : 0,
          r.revision,
          r.createdAt,
          r.updatedAt,
        ],
      );
      return;
    }

    case 'scheduled_rule': {
      const sr = payload as ScheduledRuleSyncPayload;
      await db.exec(
        `INSERT INTO scheduled_rules (
           id, household_id, type, account_id, category_id, name,
           expected_amount_cents, recurrence, custom_interval_value, custom_interval_unit,
           start_date, end_date, date_window_days, business_day_rule, description,
           is_active, is_deleted, revision, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           type = excluded.type,
           account_id = excluded.account_id,
           category_id = excluded.category_id,
           name = excluded.name,
           expected_amount_cents = excluded.expected_amount_cents,
           recurrence = excluded.recurrence,
           custom_interval_value = excluded.custom_interval_value,
           custom_interval_unit = excluded.custom_interval_unit,
           start_date = excluded.start_date,
           end_date = excluded.end_date,
           date_window_days = excluded.date_window_days,
           business_day_rule = excluded.business_day_rule,
           description = excluded.description,
           is_active = excluded.is_active,
           is_deleted = excluded.is_deleted,
           revision = excluded.revision,
           updated_at = excluded.updated_at`,
        [
          sr.id,
          sr.householdId,
          sr.type,
          sr.accountId,
          sr.categoryId,
          sr.name,
          sr.expectedAmountCents,
          sr.recurrence,
          sr.customIntervalValue,
          sr.customIntervalUnit,
          sr.startDate,
          sr.endDate,
          sr.dateWindowDays,
          sr.businessDayRule,
          sr.description,
          sr.isActive ? 1 : 0,
          sr.isDeleted ? 1 : 0,
          sr.revision,
          sr.createdAt,
          sr.updatedAt,
        ],
      );
      return;
    }

    case 'scheduled_occurrence': {
      const occ = payload as ScheduledOccurrenceSyncPayload;
      await db.exec(
        `INSERT INTO scheduled_occurrences (
           id, household_id, scheduled_rule_id, occurrence_key, status,
           transaction_id, acted_by_user_id, acted_at, revision, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           status = excluded.status,
           transaction_id = excluded.transaction_id,
           acted_by_user_id = excluded.acted_by_user_id,
           acted_at = excluded.acted_at,
           revision = excluded.revision,
           updated_at = excluded.updated_at`,
        [
          occ.id,
          occ.householdId,
          occ.scheduledRuleId,
          occ.occurrenceKey,
          occ.status,
          occ.transactionId,
          occ.actedByUserId,
          occ.actedAt,
          occ.revision,
          occ.createdAt,
          occ.updatedAt,
        ],
      );
      return;
    }

    case 'budget': {
      const b = payload as BudgetSyncPayload;
      await db.exec(
        `INSERT INTO budgets (
           id, household_id, name, limit_cents, period_type, start_date, end_date,
           visibility, owner_user_id, is_deleted, revision, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           name = excluded.name,
           limit_cents = excluded.limit_cents,
           period_type = excluded.period_type,
           start_date = excluded.start_date,
           end_date = excluded.end_date,
           visibility = excluded.visibility,
           owner_user_id = excluded.owner_user_id,
           is_deleted = excluded.is_deleted,
           revision = excluded.revision,
           updated_at = excluded.updated_at`,
        [
          b.id,
          b.householdId,
          b.name,
          b.limitCents,
          b.periodType,
          b.startDate,
          b.endDate,
          b.visibility,
          b.ownerUserId,
          b.isDeleted ? 1 : 0,
          b.revision,
          b.createdAt,
          b.updatedAt,
        ],
      );
      await db.exec('DELETE FROM budget_accounts WHERE budget_id = ?', [b.id]);
      for (const accountId of [...b.accountIds].sort()) {
        await db.exec(
          'INSERT INTO budget_accounts (budget_id, account_id) VALUES (?, ?)',
          [b.id, accountId],
        );
      }
      await db.exec('DELETE FROM budget_categories WHERE budget_id = ?', [b.id]);
      for (const categoryId of [...b.categoryIds].sort()) {
        await db.exec(
          'INSERT INTO budget_categories (budget_id, category_id) VALUES (?, ?)',
          [b.id, categoryId],
        );
      }
      return;
    }
  }
}

const ENTITY_TABLE_MAP: Record<SyncEntityType, string> = {
  household: 'household',
  user: 'users',
  account: 'accounts',
  category: 'categories',
  transaction: 'transactions',
  receipt: 'receipts',
  scheduled_rule: 'scheduled_rules',
  scheduled_occurrence: 'scheduled_occurrences',
  budget: 'budgets',
};

export async function setEntityRevision(
  db: SqlTransaction,
  entityType: SyncEntityType,
  entityId: string,
  newRevision: number,
  updatedAt: string,
): Promise<void> {
  const table = ENTITY_TABLE_MAP[entityType];
  await db.exec(
    `UPDATE ${table} SET revision = ?, updated_at = ? WHERE id = ?`,
    [newRevision, updatedAt, entityId],
  );
}

export interface UpsertConflictInput {
  id: string;
  householdId: string;
  entityType: SyncEntityType;
  entityId: string;
  reason: SyncConflictReason;
  localPayload: SyncConflictPayload;
  remotePayload: SyncConflictPayload;
  remoteRevision: number;
  visibility: 'shared' | 'personal';
  ownerUserId: string | null;
  createdAt: string;
}

function mapConflictRow(row: ConflictRow): SyncConflict {
  return {
    id: row.id,
    householdId: row.household_id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    reason: row.reason,
    localPayload: JSON.parse(row.local_payload_json) as SyncConflictPayload,
    remotePayload: JSON.parse(row.remote_payload_json) as SyncConflictPayload,
    remoteRevision: row.remote_revision,
    visibility: row.visibility,
    ownerUserId: row.owner_user_id,
    status: row.status,
    resolvedChoice: row.resolved_choice,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
  };
}

export async function upsertSyncConflict(
  db: SqlTransaction,
  input: UpsertConflictInput,
): Promise<string> {
  const existing = await db.query<{ id: string }>(
    `SELECT id FROM sync_conflicts
     WHERE entity_type = ? AND entity_id = ? AND status = 'open'`,
    [input.entityType, input.entityId],
  );

  if (existing.length > 0) {
    await db.exec(
      `UPDATE sync_conflicts
       SET reason = ?, local_payload_json = ?, remote_payload_json = ?,
           remote_revision = ?, visibility = ?, owner_user_id = ?
       WHERE id = ?`,
      [
        input.reason,
        JSON.stringify(input.localPayload),
        JSON.stringify(input.remotePayload),
        input.remoteRevision,
        input.visibility,
        input.ownerUserId,
        existing[0].id,
      ],
    );
    return existing[0].id;
  }

  await db.exec(
    `INSERT INTO sync_conflicts (
       id, household_id, entity_type, entity_id, reason,
       local_payload_json, remote_payload_json, remote_revision,
       visibility, owner_user_id, status, resolved_choice, created_at, resolved_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', NULL, ?, NULL)`,
    [
      input.id,
      input.householdId,
      input.entityType,
      input.entityId,
      input.reason,
      JSON.stringify(input.localPayload),
      JSON.stringify(input.remotePayload),
      input.remoteRevision,
      input.visibility,
      input.ownerUserId,
      input.createdAt,
    ],
  );
  return input.id;
}

export async function listVisibleSyncConflicts(
  db: SqlTransaction,
  householdId: string,
  viewerUserId: string,
): Promise<SyncConflict[]> {
  const rows = await db.query<ConflictRow>(
    `SELECT * FROM sync_conflicts
     WHERE household_id = ?
       AND status = 'open'
       AND (visibility = 'shared' OR owner_user_id = ?)
     ORDER BY created_at ASC, id ASC`,
    [householdId, viewerUserId],
  );
  return rows.map(mapConflictRow);
}

export async function listAllOpenConflicts(
  db: SqlTransaction,
  householdId: string,
): Promise<SyncConflict[]> {
  const rows = await db.query<ConflictRow>(
    `SELECT * FROM sync_conflicts
     WHERE household_id = ? AND status = 'open'
     ORDER BY created_at ASC, id ASC`,
    [householdId],
  );
  return rows.map(mapConflictRow);
}

export async function findVisibleSyncConflictById(
  db: SqlTransaction,
  conflictId: string,
  viewerUserId: string,
): Promise<SyncConflict | null> {
  const rows = await db.query<ConflictRow>(
    `SELECT * FROM sync_conflicts
     WHERE id = ?
       AND status = 'open'
       AND (visibility = 'shared' OR owner_user_id = ?)`,
    [conflictId, viewerUserId],
  );
  return rows.length > 0 ? mapConflictRow(rows[0]) : null;
}

export async function markSyncConflictResolved(
  db: SqlTransaction,
  conflictId: string,
  choice: SyncConflictChoice,
  resolvedAt: string,
): Promise<void> {
  await db.exec(
    `UPDATE sync_conflicts
     SET status = 'resolved', resolved_choice = ?, resolved_at = ?
     WHERE id = ?`,
    [choice, resolvedAt, conflictId],
  );
}

export async function resolveEntityPrivacy(
  db: SqlTransaction,
  entityType: SyncEntityType,
  payload: SyncEntityPayload,
): Promise<{ visibility: 'shared' | 'personal'; ownerUserId: string | null }> {
  if (entityType === 'account') {
    const a = payload as AccountSyncPayload;
    return { visibility: a.visibility, ownerUserId: a.ownerUserId };
  }
  if (entityType === 'budget') {
    const b = payload as BudgetSyncPayload;
    return { visibility: b.visibility, ownerUserId: b.ownerUserId };
  }

  async function lookupAccountPrivacy(
    accountIds: (string | null | undefined)[],
  ): Promise<{ visibility: 'shared' | 'personal'; ownerUserId: string | null }> {
    const validIds = accountIds.filter((id): id is string => Boolean(id));
    if (validIds.length === 0) {
      return { visibility: 'shared', ownerUserId: null };
    }
    const placeholders = validIds.map(() => '?').join(', ');
    const rows = await db.query<{
      visibility: 'shared' | 'personal';
      owner_user_id: string | null;
    }>(
      `SELECT visibility, owner_user_id FROM accounts WHERE id IN (${placeholders})`,
      validIds,
    );
    const personal = rows.find((r) => r.visibility === 'personal' && r.owner_user_id);
    if (personal) {
      return { visibility: 'personal', ownerUserId: personal.owner_user_id };
    }
    return { visibility: 'shared', ownerUserId: null };
  }

  if (entityType === 'transaction') {
    const t = payload as TransactionSyncPayload;
    return lookupAccountPrivacy([t.accountId, t.counterpartAccountId]);
  }
  if (entityType === 'scheduled_rule') {
    const sr = payload as ScheduledRuleSyncPayload;
    return lookupAccountPrivacy([sr.accountId]);
  }
  if (entityType === 'scheduled_occurrence') {
    const occ = payload as ScheduledOccurrenceSyncPayload;
    const ruleRows = await db.query<{ account_id: string }>(
      'SELECT account_id FROM scheduled_rules WHERE id = ?',
      [occ.scheduledRuleId],
    );
    return lookupAccountPrivacy([ruleRows[0]?.account_id]);
  }
  if (entityType === 'receipt') {
    const r = payload as ReceiptSyncPayload;
    const txRows = await db.query<{
      account_id: string;
      counterpart_account_id: string | null;
    }>(
      'SELECT account_id, counterpart_account_id FROM transactions WHERE id = ?',
      [r.transactionId],
    );
    return lookupAccountPrivacy([
      txRows[0]?.account_id,
      txRows[0]?.counterpart_account_id,
    ]);
  }

  return { visibility: 'shared', ownerUserId: null };
}
