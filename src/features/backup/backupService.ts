import {
  deriveMasterKey,
  verifyMasterKey,
} from '../../infrastructure/crypto/masterKey';
import type { KeyVault } from '../../infrastructure/crypto/keyVault';
import type { SqlExecutor } from '../../infrastructure/db/types';
import type { ReceiptBlobStore } from '../../infrastructure/storage/receiptBlobStore';
import { findHouseholdRecord } from '../household/householdRepository';
import { MasterKeyLockedError } from '../receipts/receiptService';
import {
  applySyncEntityRecord,
  ensureSyncState,
  listAllSyncEntities,
  listAppliedDeltas,
  markDeltaApplied,
  upsertEntityWatermark,
} from '../sync/syncRepository';
import type { SyncSnapshotDocument } from '../sync/syncTypes';
import {
  BACKUP_FILE_EXTENSION,
  decodeBackupReceiptBlobs,
  decryptLocalBackupSnapshot,
  encodeLocalBackup,
  parseLocalBackupEnvelope,
} from './backupCodec';

export interface ExportBackupResult {
  bytes: Uint8Array<ArrayBuffer>;
  filename: string;
  exportedAt: string;
  receiptCount: number;
}

export interface RestoreBackupResult {
  householdId: string;
  exportedAt: string;
  restoredEntities: number;
  restoredReceipts: number;
}

export interface BackupService {
  exportBackup(): Promise<ExportBackupResult>;
  restoreBackup(
    backupBytes: Uint8Array,
    masterPassphrase: string,
  ): Promise<RestoreBackupResult>;
}

export interface BackupServiceDeps {
  db: SqlExecutor;
  blobStore: ReceiptBlobStore;
  keyVault: KeyVault;
  getMasterKey: () => Promise<CryptoKey | null>;
  onAfterRestore?: () => void;
}

function buildBackupFilename(isoTimestamp: string): string {
  const datePart = isoTimestamp.slice(0, 10);
  return `huchapp-backup-${datePart}${BACKUP_FILE_EXTENSION}`;
}

export function createBackupService({
  db,
  blobStore,
  keyVault,
  getMasterKey,
  onAfterRestore,
}: BackupServiceDeps): BackupService {
  return {
    async exportBackup(): Promise<ExportBackupResult> {
      const household = await findHouseholdRecord(db);
      if (!household) {
        throw new Error('No hay ningún hogar configurado para exportar.');
      }

      const masterKey = await getMasterKey();
      if (!masterKey) {
        throw new MasterKeyLockedError();
      }

      const [syncState, entities, appliedDeltas, activeReceipts] =
        await Promise.all([
          ensureSyncState(db),
          listAllSyncEntities(db, household.id),
          listAppliedDeltas(db),
          db.query<{ id: string }>(
            `SELECT id FROM receipts WHERE household_id = ? AND is_deleted = 0`,
            [household.id],
          ),
        ]);

      const encryptedReceipts = new Map<string, Uint8Array>();
      for (const row of activeReceipts) {
        const blob = await blobStore.get(row.id);
        if (blob) {
          encryptedReceipts.set(row.id, blob);
        }
      }

      const exportedAt = new Date().toISOString();
      const snapshot: SyncSnapshotDocument = {
        version: 1,
        householdId: household.id,
        deviceId: syncState.deviceId,
        createdAt: exportedAt,
        appliedDeltas,
        entities,
      };

      const bytes = await encodeLocalBackup({
        masterKey,
        exportedAt,
        household: {
          id: household.id,
          kdfSalt: household.kdfSalt,
          kdfIterations: household.kdfIterations,
          keyCheckCiphertext: household.keyCheckCiphertext,
          keyCheckIv: household.keyCheckIv,
        },
        snapshot,
        encryptedReceipts,
      });

      return {
        bytes,
        filename: buildBackupFilename(exportedAt),
        exportedAt,
        receiptCount: encryptedReceipts.size,
      };
    },

    async restoreBackup(
      backupBytes: Uint8Array,
      masterPassphrase: string,
    ): Promise<RestoreBackupResult> {
      if (!masterPassphrase) {
        throw new Error('Introduce la clave maestra de la copia de seguridad.');
      }

      // 1. Validar formato, verificar clave maestra y descifrar ANTES de tocar SQLite
      const envelope = parseLocalBackupEnvelope(backupBytes);
      const valid = await verifyMasterKey(masterPassphrase, {
        salt: envelope.kdfSalt,
        iterations: envelope.kdfIterations,
        ciphertext: envelope.keyCheckCiphertext,
        iv: envelope.keyCheckIv,
      });
      if (!valid) {
        throw new Error(
          'La clave maestra introducida no coincide con la de esta copia de seguridad.',
        );
      }

      const masterKey = await deriveMasterKey(
        masterPassphrase,
        envelope.kdfSalt,
        envelope.kdfIterations,
      );
      const snapshot = await decryptLocalBackupSnapshot(masterKey, envelope);
      const receiptBlobs = decodeBackupReceiptBlobs(envelope);

      // 2. Recoger metadatos del hogar anterior para limpieza posterior
      const [previousHousehold, previousReceiptRows] = await Promise.all([
        findHouseholdRecord(db),
        db.query<{ id: string }>('SELECT id FROM receipts'),
      ]);
      const previousReceiptIds = previousReceiptRows.map((r) => r.id);

      // 3. Reemplazo atómico en una sola transacción SQLite
      const now = new Date().toISOString();
      await db.transaction(async (tx) => {
        await tx.exec('DELETE FROM sync_conflicts');
        await tx.exec('DELETE FROM sync_applied_deltas');
        await tx.exec('DELETE FROM sync_entity_watermarks');
        await tx.exec('DELETE FROM sync_state');
        await tx.exec('DELETE FROM budget_categories');
        await tx.exec('DELETE FROM budget_accounts');
        await tx.exec('DELETE FROM budgets');
        await tx.exec('DELETE FROM scheduled_occurrences');
        await tx.exec('DELETE FROM scheduled_rules');
        await tx.exec('DELETE FROM receipts');
        await tx.exec('DELETE FROM transactions');
        await tx.exec('DELETE FROM categories WHERE parent_id IS NOT NULL');
        await tx.exec('DELETE FROM categories');
        await tx.exec('DELETE FROM accounts');
        await tx.exec('DELETE FROM users');
        await tx.exec('DELETE FROM household');

        for (const entity of snapshot.entities) {
          const hasBlob =
            entity.entityType === 'receipt'
              ? receiptBlobs.has(entity.entityId)
              : false;
          await applySyncEntityRecord(tx, entity.entityType, entity.payload, {
            receiptLocalStatus: hasBlob ? 'local_only' : 'pending_download',
          });
          await upsertEntityWatermark(
            tx,
            entity.entityType,
            entity.entityId,
            entity.revision,
            JSON.stringify(entity.payload),
            now,
          );
        }

        for (const deltaPath of snapshot.appliedDeltas) {
          await markDeltaApplied(tx, deltaPath, now);
        }

        await ensureSyncState(tx);
      });

      // 4. Restaurar blobs cifrados de tickets y limpiar huérfanos del hogar anterior
      for (const [receiptId, encryptedBytes] of receiptBlobs.entries()) {
        await blobStore.put(receiptId, encryptedBytes);
      }
      for (const oldReceiptId of previousReceiptIds) {
        if (!receiptBlobs.has(oldReceiptId)) {
          try {
            await blobStore.delete(oldReceiptId);
          } catch {
            // No invalida la restauración si falla la limpieza de un blob huérfano.
          }
        }
      }

      // 5. Actualizar KeyVault y desconectar sesión Drive previa
      await keyVault.saveKey(envelope.householdId, masterKey);
      if (previousHousehold && previousHousehold.id !== envelope.householdId) {
        try {
          await keyVault.clearKey(previousHousehold.id);
        } catch {
          // No bloquea si falla limpiar clave previa.
        }
      }

      onAfterRestore?.();

      return {
        householdId: envelope.householdId,
        exportedAt: envelope.exportedAt,
        restoredEntities: snapshot.entities.length,
        restoredReceipts: receiptBlobs.size,
      };
    },
  };
}
