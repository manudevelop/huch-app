import type { SqlTransaction } from '../../infrastructure/db/types';

export type AccountType = 'checking' | 'savings' | 'cash' | 'card';
export type AccountVisibility = 'shared' | 'personal';

export interface Account {
  id: string;
  householdId: string;
  name: string;
  type: AccountType;
  visibility: AccountVisibility;
  ownerUserId: string | null;
  initialBalanceCents: number;
  isArchived: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

interface AccountRow extends Record<string, unknown> {
  id: string;
  household_id: string;
  name: string;
  type: AccountType;
  visibility: AccountVisibility;
  owner_user_id: string | null;
  initial_balance_cents: number;
  is_archived: number;
  revision: number;
  created_at: string;
  updated_at: string;
}

function mapAccountRow(row: AccountRow): Account {
  return {
    id: row.id,
    householdId: row.household_id,
    name: row.name,
    type: row.type,
    visibility: row.visibility,
    ownerUserId: row.owner_user_id,
    initialBalanceCents: row.initial_balance_cents,
    isArchived: row.is_archived === 1,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function insertAccountRecord(
  tx: SqlTransaction,
  account: Account,
): Promise<void> {
  await tx.exec(
    `INSERT INTO accounts (
      id, household_id, name, type, visibility, owner_user_id,
      initial_balance_cents, is_archived, revision, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      account.id,
      account.householdId,
      account.name,
      account.type,
      account.visibility,
      account.ownerUserId,
      account.initialBalanceCents,
      account.isArchived ? 1 : 0,
      account.revision,
      account.createdAt,
      account.updatedAt,
    ],
  );
}

export async function findVisibleAccountById(
  tx: SqlTransaction,
  accountId: string,
  viewerUserId: string,
): Promise<Account | null> {
  const rows = await tx.query<AccountRow>(
    `SELECT * FROM accounts
     WHERE id = ?
       AND (visibility = 'shared' OR owner_user_id = ?)`,
    [accountId, viewerUserId],
  );
  return rows[0] ? mapAccountRow(rows[0]) : null;
}

export async function listVisibleAccountRecords(
  tx: SqlTransaction,
  householdId: string,
  viewerUserId: string,
  includeArchived: boolean,
): Promise<Account[]> {
  const archivedClause = includeArchived ? '' : 'AND is_archived = 0';
  const rows = await tx.query<AccountRow>(
    `SELECT * FROM accounts
     WHERE household_id = ?
       AND (visibility = 'shared' OR owner_user_id = ?)
       ${archivedClause}
     ORDER BY
       CASE visibility WHEN 'shared' THEN 0 ELSE 1 END,
       created_at ASC,
       name ASC`,
    [householdId, viewerUserId],
  );
  return rows.map(mapAccountRow);
}

export async function updateAccountRecord(
  tx: SqlTransaction,
  accountId: string,
  name: string,
  type: AccountType,
  initialBalanceCents: number,
  updatedAt: string,
): Promise<void> {
  await tx.exec(
    `UPDATE accounts
     SET name = ?, type = ?, initial_balance_cents = ?,
         revision = revision + 1, updated_at = ?
     WHERE id = ?`,
    [name, type, initialBalanceCents, updatedAt, accountId],
  );
}

export async function setAccountArchivedRecord(
  tx: SqlTransaction,
  accountId: string,
  isArchived: boolean,
  updatedAt: string,
): Promise<void> {
  await tx.exec(
    `UPDATE accounts
     SET is_archived = ?, revision = revision + 1, updated_at = ?
     WHERE id = ?`,
    [isArchived ? 1 : 0, updatedAt, accountId],
  );
}
