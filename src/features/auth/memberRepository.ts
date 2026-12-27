import type { SqlTransaction } from '../../infrastructure/db/types';

export interface MemberRecord {
  id: string;
  householdId: string;
  name: string;
  pinHash: string;
  pinSalt: string;
  pinIterations: number;
  isActive: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface Member {
  id: string;
  householdId: string;
  name: string;
  isActive: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

interface MemberRow extends Record<string, unknown> {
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
}

function mapMemberRow(row: MemberRow): MemberRecord {
  return {
    id: row.id,
    householdId: row.household_id,
    name: row.name,
    pinHash: row.pin_hash,
    pinSalt: row.pin_salt,
    pinIterations: row.pin_iterations,
    isActive: row.is_active === 1,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toPublicMember(record: MemberRecord): Member {
  return {
    id: record.id,
    householdId: record.householdId,
    name: record.name,
    isActive: record.isActive,
    revision: record.revision,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function insertMemberRecord(
  tx: SqlTransaction,
  record: MemberRecord,
): Promise<void> {
  await tx.exec(
    `INSERT INTO users (
      id, household_id, name, pin_hash, pin_salt, pin_iterations,
      is_active, revision, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.householdId,
      record.name,
      record.pinHash,
      record.pinSalt,
      record.pinIterations,
      record.isActive ? 1 : 0,
      record.revision,
      record.createdAt,
      record.updatedAt,
    ],
  );
}

export async function findMemberById(
  tx: SqlTransaction,
  id: string,
): Promise<MemberRecord | null> {
  const rows = await tx.query<MemberRow>('SELECT * FROM users WHERE id = ?', [id]);
  return rows[0] ? mapMemberRow(rows[0]) : null;
}

export async function listActiveMemberRecords(
  tx: SqlTransaction,
): Promise<MemberRecord[]> {
  const rows = await tx.query<MemberRow>(
    'SELECT * FROM users WHERE is_active = 1 ORDER BY created_at ASC, name ASC',
  );
  return rows.map(mapMemberRow);
}

export async function countActiveMembers(tx: SqlTransaction): Promise<number> {
  const rows = await tx.query<{ count: number }>(
    'SELECT COUNT(*) AS count FROM users WHERE is_active = 1',
  );
  return rows[0]?.count ?? 0;
}

export async function updateMemberNameRecord(
  tx: SqlTransaction,
  id: string,
  name: string,
  updatedAt: string,
): Promise<void> {
  await tx.exec(
    `UPDATE users
     SET name = ?, revision = revision + 1, updated_at = ?
     WHERE id = ?`,
    [name, updatedAt, id],
  );
}

export async function updateMemberPinRecord(
  tx: SqlTransaction,
  id: string,
  pinHash: string,
  pinSalt: string,
  pinIterations: number,
  updatedAt: string,
): Promise<void> {
  await tx.exec(
    `UPDATE users
     SET pin_hash = ?, pin_salt = ?, pin_iterations = ?,
         revision = revision + 1, updated_at = ?
     WHERE id = ?`,
    [pinHash, pinSalt, pinIterations, updatedAt, id],
  );
}

export async function deactivateMemberRecord(
  tx: SqlTransaction,
  id: string,
  updatedAt: string,
): Promise<void> {
  await tx.exec(
    `UPDATE users
     SET is_active = 0, revision = revision + 1, updated_at = ?
     WHERE id = ?`,
    [updatedAt, id],
  );
}
