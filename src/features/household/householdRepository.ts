import type { SqlTransaction } from '../../infrastructure/db/types';

export interface HouseholdRecord {
  id: string;
  name: string;
  currency: string;
  kdfSalt: string;
  kdfIterations: number;
  keyCheckCiphertext: string;
  keyCheckIv: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface Household {
  id: string;
  name: string;
  currency: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

interface HouseholdRow extends Record<string, unknown> {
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
}

function mapHouseholdRow(row: HouseholdRow): HouseholdRecord {
  return {
    id: row.id,
    name: row.name,
    currency: row.currency,
    kdfSalt: row.kdf_salt,
    kdfIterations: row.kdf_iterations,
    keyCheckCiphertext: row.key_check_ciphertext,
    keyCheckIv: row.key_check_iv,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toPublicHousehold(record: HouseholdRecord): Household {
  return {
    id: record.id,
    name: record.name,
    currency: record.currency,
    revision: record.revision,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function findHouseholdRecord(
  tx: SqlTransaction,
): Promise<HouseholdRecord | null> {
  const rows = await tx.query<HouseholdRow>(
    'SELECT * FROM household LIMIT 1',
  );
  return rows[0] ? mapHouseholdRow(rows[0]) : null;
}

export async function insertHouseholdRecord(
  tx: SqlTransaction,
  record: HouseholdRecord,
): Promise<void> {
  await tx.exec(
    `INSERT INTO household (
      id, name, currency, kdf_salt, kdf_iterations,
      key_check_ciphertext, key_check_iv, revision, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.name,
      record.currency,
      record.kdfSalt,
      record.kdfIterations,
      record.keyCheckCiphertext,
      record.keyCheckIv,
      record.revision,
      record.createdAt,
      record.updatedAt,
    ],
  );
}

export async function updateHouseholdNameRecord(
  tx: SqlTransaction,
  id: string,
  name: string,
  updatedAt: string,
): Promise<void> {
  await tx.exec(
    `UPDATE household
     SET name = ?, revision = revision + 1, updated_at = ?
     WHERE id = ?`,
    [name, updatedAt, id],
  );
}
