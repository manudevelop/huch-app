import type { SqlTransaction } from '../../infrastructure/db/types';

export type ReceiptLocalStatus = 'local_only' | 'synced' | 'pending_download';

export interface ReceiptRecord {
  id: string;
  householdId: string;
  transactionId: string;
  mimeType: string;
  byteSize: number;
  encryptedByteSize: number;
  width: number | null;
  height: number | null;
  sha256: string;
  localStatus: ReceiptLocalStatus;
  isDeleted: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptMetadata {
  id: string;
  householdId: string;
  transactionId: string;
  mimeType: string;
  byteSize: number;
  encryptedByteSize: number;
  width: number | null;
  height: number | null;
  sha256: string;
  localStatus: ReceiptLocalStatus;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

interface RawReceiptRow extends Record<string, unknown> {
  id: string;
  household_id: string;
  transaction_id: string;
  mime_type: string;
  byte_size: number;
  encrypted_byte_size: number;
  width: number | null;
  height: number | null;
  sha256: string;
  local_status: ReceiptLocalStatus;
  is_deleted: number;
  revision: number;
  created_at: string;
  updated_at: string;
}

function mapReceiptRow(row: RawReceiptRow): ReceiptRecord {
  return {
    id: row.id,
    householdId: row.household_id,
    transactionId: row.transaction_id,
    mimeType: row.mime_type,
    byteSize: row.byte_size,
    encryptedByteSize: row.encrypted_byte_size,
    width: row.width,
    height: row.height,
    sha256: row.sha256,
    localStatus: row.local_status,
    isDeleted: row.is_deleted === 1,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toReceiptMetadata(record: ReceiptRecord): ReceiptMetadata {
  return {
    id: record.id,
    householdId: record.householdId,
    transactionId: record.transactionId,
    mimeType: record.mimeType,
    byteSize: record.byteSize,
    encryptedByteSize: record.encryptedByteSize,
    width: record.width,
    height: record.height,
    sha256: record.sha256,
    localStatus: record.localStatus,
    revision: record.revision,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function insertReceiptRecord(
  tx: SqlTransaction,
  record: ReceiptRecord,
): Promise<void> {
  await tx.exec(
    `INSERT INTO receipts (
      id, household_id, transaction_id, mime_type, byte_size, encrypted_byte_size,
      width, height, sha256, local_status, is_deleted, revision, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.householdId,
      record.transactionId,
      record.mimeType,
      record.byteSize,
      record.encryptedByteSize,
      record.width,
      record.height,
      record.sha256,
      record.localStatus,
      record.isDeleted ? 1 : 0,
      record.revision,
      record.createdAt,
      record.updatedAt,
    ],
  );
}

export async function findActiveReceiptById(
  tx: SqlTransaction,
  receiptId: string,
): Promise<ReceiptRecord | null> {
  const rows = await tx.query<RawReceiptRow>(
    'SELECT * FROM receipts WHERE id = ? AND is_deleted = 0',
    [receiptId],
  );
  return rows[0] ? mapReceiptRow(rows[0]) : null;
}

export async function findActiveReceiptByTransactionId(
  tx: SqlTransaction,
  transactionId: string,
): Promise<ReceiptRecord | null> {
  const rows = await tx.query<RawReceiptRow>(
    'SELECT * FROM receipts WHERE transaction_id = ? AND is_deleted = 0',
    [transactionId],
  );
  return rows[0] ? mapReceiptRow(rows[0]) : null;
}

export async function softDeleteReceiptRecord(
  tx: SqlTransaction,
  receiptId: string,
  updatedAt: string,
): Promise<void> {
  await tx.exec(
    `UPDATE receipts
     SET is_deleted = 1, revision = revision + 1, updated_at = ?
     WHERE id = ? AND is_deleted = 0`,
    [updatedAt, receiptId],
  );
}

export async function updateReceiptLocalStatus(
  tx: SqlTransaction,
  receiptId: string,
  localStatus: ReceiptLocalStatus,
): Promise<void> {
  await tx.exec('UPDATE receipts SET local_status = ? WHERE id = ?', [
    localStatus,
    receiptId,
  ]);
}
