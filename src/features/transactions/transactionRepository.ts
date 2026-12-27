import type { SqlParam, SqlTransaction } from '../../infrastructure/db/types';

export type TransactionType = 'expense' | 'income' | 'transfer';

export interface TransactionRecord {
  id: string;
  householdId: string;
  type: TransactionType;
  accountId: string;
  counterpartAccountId: string | null;
  amountCents: number;
  categoryId: string | null;
  transactionDate: string;
  description: string;
  createdByUserId: string;
  recordedAt: string;
  isDeleted: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface VisibleTransaction {
  id: string;
  householdId: string;
  type: TransactionType;
  accountId: string | null;
  accountName: string;
  isAccountMasked: boolean;
  counterpartAccountId: string | null;
  counterpartAccountName: string | null;
  isCounterpartMasked: boolean;
  amountCents: number;
  categoryId: string | null;
  categoryName: string | null;
  parentCategoryName: string | null;
  transactionDate: string;
  description: string;
  createdByUserId: string;
  createdByUserName: string;
  recordedAt: string;
  revision: number;
  receiptId: string | null;
  canMutate: boolean;
}

export interface TransactionQueryFilter {
  accountId?: string;
  type?: TransactionType;
  categoryIds?: readonly string[];
  fromDate?: string;
  toDate?: string;
}

interface RawJoinedTransactionRow extends Record<string, unknown> {
  id: string;
  household_id: string;
  type: TransactionType;
  account_id: string;
  account_name: string;
  account_visibility: 'shared' | 'personal';
  account_owner_user_id: string | null;
  counterpart_account_id: string | null;
  counterpart_account_name: string | null;
  counterpart_visibility: 'shared' | 'personal' | null;
  counterpart_owner_user_id: string | null;
  amount_cents: number;
  category_id: string | null;
  category_name: string | null;
  parent_category_name: string | null;
  transaction_date: string;
  description: string;
  created_by_user_id: string;
  created_by_user_name: string;
  recorded_at: string;
  revision: number;
  receipt_id: string | null;
}

interface RawTransactionRow extends Record<string, unknown> {
  id: string;
  household_id: string;
  type: TransactionType;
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
}

const MASKED_ACCOUNT_LABEL = 'Cuenta personal (privada)';

function isAccountVisibleTo(
  visibility: 'shared' | 'personal' | null,
  ownerUserId: string | null,
  viewerUserId: string,
): boolean {
  return visibility === 'shared' || ownerUserId === viewerUserId;
}

function projectVisibleRow(
  row: RawJoinedTransactionRow,
  viewerUserId: string,
): VisibleTransaction {
  const canSeeAccount = isAccountVisibleTo(
    row.account_visibility,
    row.account_owner_user_id,
    viewerUserId,
  );
  const hasCounterpart = row.counterpart_account_id !== null;
  const canSeeCounterpart =
    !hasCounterpart ||
    isAccountVisibleTo(
      row.counterpart_visibility,
      row.counterpart_owner_user_id,
      viewerUserId,
    );

  return {
    id: row.id,
    householdId: row.household_id,
    type: row.type,
    accountId: canSeeAccount ? row.account_id : null,
    accountName: canSeeAccount ? row.account_name : MASKED_ACCOUNT_LABEL,
    isAccountMasked: !canSeeAccount,
    counterpartAccountId: hasCounterpart
      ? canSeeCounterpart
        ? row.counterpart_account_id
        : null
      : null,
    counterpartAccountName: hasCounterpart
      ? canSeeCounterpart
        ? row.counterpart_account_name
        : MASKED_ACCOUNT_LABEL
      : null,
    isCounterpartMasked: hasCounterpart && !canSeeCounterpart,
    amountCents: row.amount_cents,
    categoryId: row.category_id,
    categoryName: row.category_name,
    parentCategoryName: row.parent_category_name,
    transactionDate: row.transaction_date,
    description: row.description,
    createdByUserId: row.created_by_user_id,
    createdByUserName: row.created_by_user_name,
    recordedAt: row.recorded_at,
    revision: row.revision,
    receiptId: row.receipt_id,
    canMutate: canSeeAccount && canSeeCounterpart,
  };
}

const BASE_JOIN_SELECT = `
  SELECT
    t.id,
    t.household_id,
    t.type,
    t.account_id,
    a1.name AS account_name,
    a1.visibility AS account_visibility,
    a1.owner_user_id AS account_owner_user_id,
    t.counterpart_account_id,
    a2.name AS counterpart_account_name,
    a2.visibility AS counterpart_visibility,
    a2.owner_user_id AS counterpart_owner_user_id,
    t.amount_cents,
    t.category_id,
    c.name AS category_name,
    pc.name AS parent_category_name,
    t.transaction_date,
    t.description,
    t.created_by_user_id,
    u.name AS created_by_user_name,
    t.recorded_at,
    t.revision,
    r.id AS receipt_id
  FROM transactions t
  JOIN accounts a1 ON a1.id = t.account_id
  LEFT JOIN accounts a2 ON a2.id = t.counterpart_account_id
  LEFT JOIN categories c ON c.id = t.category_id
  LEFT JOIN categories pc ON pc.id = c.parent_id
  LEFT JOIN receipts r ON r.transaction_id = t.id AND r.is_deleted = 0
  JOIN users u ON u.id = t.created_by_user_id
`;

export async function insertTransactionRecord(
  tx: SqlTransaction,
  record: TransactionRecord,
): Promise<void> {
  await tx.exec(
    `INSERT INTO transactions (
      id, household_id, type, account_id, counterpart_account_id,
      amount_cents, category_id, transaction_date, description,
      created_by_user_id, recorded_at, is_deleted, revision, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.householdId,
      record.type,
      record.accountId,
      record.counterpartAccountId,
      record.amountCents,
      record.categoryId,
      record.transactionDate,
      record.description,
      record.createdByUserId,
      record.recordedAt,
      record.isDeleted ? 1 : 0,
      record.revision,
      record.createdAt,
      record.updatedAt,
    ],
  );
}

export async function findTransactionById(
  tx: SqlTransaction,
  transactionId: string,
): Promise<TransactionRecord | null> {
  const rows = await tx.query<RawTransactionRow>(
    'SELECT * FROM transactions WHERE id = ? AND is_deleted = 0',
    [transactionId],
  );
  const row = rows[0];
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    householdId: row.household_id,
    type: row.type,
    accountId: row.account_id,
    counterpartAccountId: row.counterpart_account_id,
    amountCents: row.amount_cents,
    categoryId: row.category_id,
    transactionDate: row.transaction_date,
    description: row.description,
    createdByUserId: row.created_by_user_id,
    recordedAt: row.recorded_at,
    isDeleted: row.is_deleted === 1,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function findVisibleTransactionById(
  tx: SqlTransaction,
  transactionId: string,
  viewerUserId: string,
): Promise<VisibleTransaction | null> {
  const rows = await tx.query<RawJoinedTransactionRow>(
    `${BASE_JOIN_SELECT}
     WHERE t.id = ?
       AND t.is_deleted = 0
       AND (
         a1.visibility = 'shared' OR a1.owner_user_id = ?
         OR a2.visibility = 'shared' OR a2.owner_user_id = ?
       )`,
    [transactionId, viewerUserId, viewerUserId],
  );
  return rows[0] ? projectVisibleRow(rows[0], viewerUserId) : null;
}

export async function listVisibleTransactionRecords(
  tx: SqlTransaction,
  householdId: string,
  viewerUserId: string,
  filter: TransactionQueryFilter,
): Promise<VisibleTransaction[]> {
  const clauses: string[] = [
    't.household_id = ?',
    't.is_deleted = 0',
    "(a1.visibility = 'shared' OR a1.owner_user_id = ? OR a2.visibility = 'shared' OR a2.owner_user_id = ?)",
  ];
  const params: SqlParam[] = [householdId, viewerUserId, viewerUserId];

  if (filter.accountId) {
    clauses.push(
      "((t.account_id = ? AND (a1.visibility = 'shared' OR a1.owner_user_id = ?)) OR (t.counterpart_account_id = ? AND (a2.visibility = 'shared' OR a2.owner_user_id = ?)))",
    );
    params.push(filter.accountId, viewerUserId, filter.accountId, viewerUserId);
  }

  if (filter.type) {
    clauses.push('t.type = ?');
    params.push(filter.type);
  }

  if (filter.categoryIds && filter.categoryIds.length > 0) {
    const placeholders = filter.categoryIds.map(() => '?').join(', ');
    clauses.push(`t.category_id IN (${placeholders})`);
    params.push(...filter.categoryIds);
  }

  if (filter.fromDate) {
    clauses.push('t.transaction_date >= ?');
    params.push(filter.fromDate);
  }

  if (filter.toDate) {
    clauses.push('t.transaction_date <= ?');
    params.push(filter.toDate);
  }

  const rows = await tx.query<RawJoinedTransactionRow>(
    `${BASE_JOIN_SELECT}
     WHERE ${clauses.join(' AND ')}
     ORDER BY t.transaction_date DESC, t.recorded_at DESC`,
    params,
  );

  return rows.map((row) => projectVisibleRow(row, viewerUserId));
}

export async function updateTransactionRecord(
  tx: SqlTransaction,
  transactionId: string,
  accountId: string,
  counterpartAccountId: string | null,
  amountCents: number,
  categoryId: string | null,
  transactionDate: string,
  description: string,
  updatedAt: string,
): Promise<void> {
  await tx.exec(
    `UPDATE transactions
     SET account_id = ?, counterpart_account_id = ?, amount_cents = ?,
         category_id = ?, transaction_date = ?, description = ?,
         revision = revision + 1, updated_at = ?
     WHERE id = ? AND is_deleted = 0`,
    [
      accountId,
      counterpartAccountId,
      amountCents,
      categoryId,
      transactionDate,
      description,
      updatedAt,
      transactionId,
    ],
  );
}

export async function softDeleteTransactionRecord(
  tx: SqlTransaction,
  transactionId: string,
  updatedAt: string,
): Promise<void> {
  await tx.exec(
    `UPDATE transactions
     SET is_deleted = 1, revision = revision + 1, updated_at = ?
     WHERE id = ? AND is_deleted = 0`,
    [updatedAt, transactionId],
  );
}

export async function queryVisibleAccountBalances(
  tx: SqlTransaction,
  householdId: string,
  viewerUserId: string,
): Promise<Record<string, number>> {
  const rows = await tx.query<{ account_id: string; current_balance_cents: number }>(
    `SELECT
       a.id AS account_id,
       a.initial_balance_cents + COALESCE(SUM(
         CASE
           WHEN t.id IS NULL THEN 0
           WHEN t.type = 'income' AND t.account_id = a.id THEN t.amount_cents
           WHEN t.type = 'expense' AND t.account_id = a.id THEN -t.amount_cents
           WHEN t.type = 'transfer' AND t.account_id = a.id THEN -t.amount_cents
           WHEN t.type = 'transfer' AND t.counterpart_account_id = a.id THEN t.amount_cents
           ELSE 0
         END
       ), 0) AS current_balance_cents
     FROM accounts a
     LEFT JOIN transactions t
       ON t.is_deleted = 0
      AND (t.account_id = a.id OR t.counterpart_account_id = a.id)
     WHERE a.household_id = ?
       AND (a.visibility = 'shared' OR a.owner_user_id = ?)
     GROUP BY a.id`,
    [householdId, viewerUserId],
  );

  const balances: Record<string, number> = {};
  for (const row of rows) {
    balances[row.account_id] = row.current_balance_cents;
  }
  return balances;
}
