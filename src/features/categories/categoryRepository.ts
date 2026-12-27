import type { SqlTransaction } from '../../infrastructure/db/types';

export type CategoryKind = 'expense' | 'income';

export interface Category {
  id: string;
  householdId: string;
  parentId: string | null;
  name: string;
  kind: CategoryKind;
  isArchived: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

interface CategoryRow extends Record<string, unknown> {
  id: string;
  household_id: string;
  parent_id: string | null;
  name: string;
  kind: CategoryKind;
  is_archived: number;
  revision: number;
  created_at: string;
  updated_at: string;
}

function mapCategoryRow(row: CategoryRow): Category {
  return {
    id: row.id,
    householdId: row.household_id,
    parentId: row.parent_id,
    name: row.name,
    kind: row.kind,
    isArchived: row.is_archived === 1,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function countAllHouseholdCategories(
  tx: SqlTransaction,
  householdId: string,
): Promise<number> {
  const rows = await tx.query<{ count: number }>(
    'SELECT COUNT(*) AS count FROM categories WHERE household_id = ?',
    [householdId],
  );
  return rows[0]?.count ?? 0;
}

export async function insertCategoryRecord(
  tx: SqlTransaction,
  category: Category,
): Promise<void> {
  await tx.exec(
    `INSERT INTO categories (
      id, household_id, parent_id, name, kind, is_archived,
      revision, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      category.id,
      category.householdId,
      category.parentId,
      category.name,
      category.kind,
      category.isArchived ? 1 : 0,
      category.revision,
      category.createdAt,
      category.updatedAt,
    ],
  );
}

export async function findCategoryById(
  tx: SqlTransaction,
  categoryId: string,
): Promise<Category | null> {
  const rows = await tx.query<CategoryRow>(
    'SELECT * FROM categories WHERE id = ?',
    [categoryId],
  );
  return rows[0] ? mapCategoryRow(rows[0]) : null;
}

export async function listCategoryRecords(
  tx: SqlTransaction,
  householdId: string,
  includeArchived: boolean,
): Promise<Category[]> {
  const archivedClause = includeArchived ? '' : 'AND is_archived = 0';
  const rows = await tx.query<CategoryRow>(
    `SELECT * FROM categories
     WHERE household_id = ?
       ${archivedClause}
     ORDER BY
       CASE WHEN parent_id IS NULL THEN 0 ELSE 1 END,
       created_at ASC,
       name ASC`,
    [householdId],
  );
  return rows.map(mapCategoryRow);
}

export async function updateCategoryNameRecord(
  tx: SqlTransaction,
  categoryId: string,
  name: string,
  updatedAt: string,
): Promise<void> {
  await tx.exec(
    `UPDATE categories
     SET name = ?, revision = revision + 1, updated_at = ?
     WHERE id = ?`,
    [name, updatedAt, categoryId],
  );
}

export async function archiveCategoryWithChildrenRecord(
  tx: SqlTransaction,
  categoryId: string,
  updatedAt: string,
): Promise<void> {
  await tx.exec(
    `UPDATE categories
     SET is_archived = 1, revision = revision + 1, updated_at = ?
     WHERE id = ? OR parent_id = ?`,
    [updatedAt, categoryId, categoryId],
  );
}

export async function restoreCategoryRecord(
  tx: SqlTransaction,
  categoryId: string,
  updatedAt: string,
): Promise<void> {
  await tx.exec(
    `UPDATE categories
     SET is_archived = 0, revision = revision + 1, updated_at = ?
     WHERE id = ?`,
    [updatedAt, categoryId],
  );
}
