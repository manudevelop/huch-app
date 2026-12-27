import type { SqlParam, SqlTransaction } from '../../infrastructure/db/types';
import type { BudgetPeriodType } from './budgetPeriod';

export interface BudgetRecord {
  id: string;
  householdId: string;
  name: string;
  limitCents: number;
  periodType: BudgetPeriodType;
  startDate: string;
  endDate: string | null;
  visibility: 'shared' | 'personal';
  ownerUserId: string | null;
  isDeleted: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetWithRelations {
  id: string;
  householdId: string;
  name: string;
  limitCents: number;
  periodType: BudgetPeriodType;
  startDate: string;
  endDate: string | null;
  visibility: 'shared' | 'personal';
  ownerUserId: string | null;
  revision: number;
  accountIds: string[];
  accountNames: string[];
  categoryIds: string[];
  categoryNames: string[];
}

interface RawBudgetRow extends Record<string, unknown> {
  id: string;
  household_id: string;
  name: string;
  limit_cents: number;
  period_type: BudgetPeriodType;
  start_date: string;
  end_date: string | null;
  visibility: 'shared' | 'personal';
  owner_user_id: string | null;
  revision: number;
}

interface RawBudgetAccountRow extends Record<string, unknown> {
  budget_id: string;
  account_id: string;
  account_name: string;
}

interface RawBudgetCategoryRow extends Record<string, unknown> {
  budget_id: string;
  category_id: string;
  category_name: string;
  parent_name: string | null;
}

export async function insertBudgetRecord(
  tx: SqlTransaction,
  record: BudgetRecord,
  accountIds: readonly string[],
  categoryIds: readonly string[],
): Promise<void> {
  await tx.exec(
    `INSERT INTO budgets (
      id, household_id, name, limit_cents, period_type, start_date, end_date,
      visibility, owner_user_id, is_deleted, revision, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.householdId,
      record.name,
      record.limitCents,
      record.periodType,
      record.startDate,
      record.endDate,
      record.visibility,
      record.ownerUserId,
      record.isDeleted ? 1 : 0,
      record.revision,
      record.createdAt,
      record.updatedAt,
    ],
  );

  for (const accountId of accountIds) {
    await tx.exec(
      'INSERT INTO budget_accounts (budget_id, account_id) VALUES (?, ?)',
      [record.id, accountId],
    );
  }

  for (const categoryId of categoryIds) {
    await tx.exec(
      'INSERT INTO budget_categories (budget_id, category_id) VALUES (?, ?)',
      [record.id, categoryId],
    );
  }
}

export async function updateBudgetRecord(
  tx: SqlTransaction,
  params: {
    id: string;
    name: string;
    limitCents: number;
    periodType: BudgetPeriodType;
    startDate: string;
    endDate: string | null;
    visibility: 'shared' | 'personal';
    ownerUserId: string | null;
    accountIds: readonly string[];
    categoryIds: readonly string[];
    updatedAt: string;
  },
): Promise<void> {
  await tx.exec(
    `UPDATE budgets
     SET name = ?, limit_cents = ?, period_type = ?, start_date = ?, end_date = ?,
         visibility = ?, owner_user_id = ?, revision = revision + 1, updated_at = ?
     WHERE id = ? AND is_deleted = 0`,
    [
      params.name,
      params.limitCents,
      params.periodType,
      params.startDate,
      params.endDate,
      params.visibility,
      params.ownerUserId,
      params.updatedAt,
      params.id,
    ],
  );

  await tx.exec('DELETE FROM budget_accounts WHERE budget_id = ?', [params.id]);
  for (const accountId of params.accountIds) {
    await tx.exec(
      'INSERT INTO budget_accounts (budget_id, account_id) VALUES (?, ?)',
      [params.id, accountId],
    );
  }

  await tx.exec('DELETE FROM budget_categories WHERE budget_id = ?', [params.id]);
  for (const categoryId of params.categoryIds) {
    await tx.exec(
      'INSERT INTO budget_categories (budget_id, category_id) VALUES (?, ?)',
      [params.id, categoryId],
    );
  }
}

export async function softDeleteBudgetRecord(
  tx: SqlTransaction,
  budgetId: string,
  updatedAt: string,
): Promise<void> {
  await tx.exec(
    `UPDATE budgets
     SET is_deleted = 1, revision = revision + 1, updated_at = ?
     WHERE id = ? AND is_deleted = 0`,
    [updatedAt, budgetId],
  );
}

async function attachRelations(
  tx: SqlTransaction,
  rows: readonly RawBudgetRow[],
): Promise<BudgetWithRelations[]> {
  if (rows.length === 0) {
    return [];
  }

  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(', ');

  const [accountRows, categoryRows] = await Promise.all([
    tx.query<RawBudgetAccountRow>(
      `SELECT ba.budget_id, ba.account_id, a.name AS account_name
       FROM budget_accounts ba
       JOIN accounts a ON a.id = ba.account_id
       WHERE ba.budget_id IN (${placeholders})
       ORDER BY a.name COLLATE NOCASE ASC`,
      ids,
    ),
    tx.query<RawBudgetCategoryRow>(
      `SELECT bc.budget_id, bc.category_id, c.name AS category_name, pc.name AS parent_name
       FROM budget_categories bc
       JOIN categories c ON c.id = bc.category_id
       LEFT JOIN categories pc ON pc.id = c.parent_id
       WHERE bc.budget_id IN (${placeholders})
       ORDER BY COALESCE(pc.name, c.name) COLLATE NOCASE ASC, c.name COLLATE NOCASE ASC`,
      ids,
    ),
  ]);

  const accountsByBudget = new Map<string, { ids: string[]; names: string[] }>();
  for (const r of accountRows) {
    const entry = accountsByBudget.get(r.budget_id) ?? { ids: [], names: [] };
    entry.ids.push(r.account_id);
    entry.names.push(r.account_name);
    accountsByBudget.set(r.budget_id, entry);
  }

  const categoriesByBudget = new Map<string, { ids: string[]; names: string[] }>();
  for (const r of categoryRows) {
    const entry = categoriesByBudget.get(r.budget_id) ?? { ids: [], names: [] };
    entry.ids.push(r.category_id);
    entry.names.push(
      r.parent_name ? `${r.parent_name} · ${r.category_name}` : r.category_name,
    );
    categoriesByBudget.set(r.budget_id, entry);
  }

  return rows.map((row) => {
    const acc = accountsByBudget.get(row.id) ?? { ids: [], names: [] };
    const cat = categoriesByBudget.get(row.id) ?? { ids: [], names: [] };
    return {
      id: row.id,
      householdId: row.household_id,
      name: row.name,
      limitCents: row.limit_cents,
      periodType: row.period_type,
      startDate: row.start_date,
      endDate: row.end_date,
      visibility: row.visibility,
      ownerUserId: row.owner_user_id,
      revision: row.revision,
      accountIds: acc.ids,
      accountNames: acc.names,
      categoryIds: cat.ids,
      categoryNames: cat.names,
    };
  });
}

export async function listVisibleBudgetRecords(
  tx: SqlTransaction,
  householdId: string,
  viewerUserId: string,
): Promise<BudgetWithRelations[]> {
  const rows = await tx.query<RawBudgetRow>(
    `SELECT id, household_id, name, limit_cents, period_type, start_date, end_date,
            visibility, owner_user_id, revision
     FROM budgets
     WHERE household_id = ?
       AND is_deleted = 0
       AND (visibility = 'shared' OR owner_user_id = ?)
     ORDER BY visibility DESC, name COLLATE NOCASE ASC`,
    [householdId, viewerUserId],
  );
  return attachRelations(tx, rows);
}

export async function findVisibleBudgetById(
  tx: SqlTransaction,
  budgetId: string,
  viewerUserId: string,
): Promise<BudgetWithRelations | null> {
  const rows = await tx.query<RawBudgetRow>(
    `SELECT id, household_id, name, limit_cents, period_type, start_date, end_date,
            visibility, owner_user_id, revision
     FROM budgets
     WHERE id = ?
       AND is_deleted = 0
       AND (visibility = 'shared' OR owner_user_id = ?)`,
    [budgetId, viewerUserId],
  );
  const hydrated = await attachRelations(tx, rows);
  return hydrated[0] ?? null;
}

export async function queryBudgetSpentCents(
  tx: SqlTransaction,
  params: {
    householdId: string;
    accountIds: readonly string[];
    expandedCategoryIds: readonly string[];
    periodStart: string;
    periodEnd: string;
  },
): Promise<number> {
  if (params.accountIds.length === 0 || params.expandedCategoryIds.length === 0) {
    return 0;
  }

  const accPlaceholders = params.accountIds.map(() => '?').join(', ');
  const catPlaceholders = params.expandedCategoryIds.map(() => '?').join(', ');
  const sqlParams: SqlParam[] = [
    params.householdId,
    ...params.accountIds,
    ...params.expandedCategoryIds,
    params.periodStart,
    params.periodEnd,
  ];

  const rows = await tx.query<{ spent_cents: number }>(
    `SELECT COALESCE(SUM(amount_cents), 0) AS spent_cents
     FROM transactions
     WHERE household_id = ?
       AND is_deleted = 0
       AND type = 'expense'
       AND account_id IN (${accPlaceholders})
       AND category_id IN (${catPlaceholders})
       AND transaction_date >= ?
       AND transaction_date <= ?`,
    sqlParams,
  );
  return rows[0]?.spent_cents ?? 0;
}
