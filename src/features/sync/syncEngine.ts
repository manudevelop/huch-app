import {
  deriveMasterKey,
  verifyMasterKey,
} from '../../infrastructure/crypto/masterKey';
import type { KeyVault } from '../../infrastructure/crypto/keyVault';
import type { SqlExecutor } from '../../infrastructure/db/types';
import type { ReceiptBlobStore } from '../../infrastructure/storage/receiptBlobStore';
import type { StorageProvider } from '../../infrastructure/storage/storageProvider';
import { findHouseholdRecord } from '../household/householdRepository';
import { MasterKeyLockedError } from '../receipts/receiptService';
import {
  decodeManifest,
  decryptDeltaDocument,
  decryptSnapshotDocument,
  encodeManifest,
  encryptDeltaDocument,
  encryptSnapshotDocument,
} from './syncCodec';
import {
  applySyncEntityRecord,
  ensureSyncState,
  entityKey,
  findVisibleSyncConflictById,
  listAllOpenConflicts,
  listAllSyncEntities,
  listAppliedDeltas,
  listEntityWatermarks,
  listVisibleSyncConflicts,
  markDeltaApplied,
  markSyncConflictResolved,
  resolveEntityPrivacy,
  setEntityRevision,
  updateSyncState,
  upsertEntityWatermark,
  upsertSyncConflict,
} from './syncRepository';
import type {
  BudgetSyncPayload,
  HouseholdSyncPayload,
  ReceiptSyncPayload,
  ScheduledOccurrenceSyncPayload,
  SyncConflict,
  SyncConflictChoice,
  SyncConflictPayload,
  SyncDeltaDocument,
  SyncDeltaOp,
  SyncEntityPayload,
  SyncEntityType,
  SyncManifest,
  SyncRunSummary,
  SyncSnapshotDocument,
  TransactionSyncPayload,
} from './syncTypes';

export const DEFAULT_SNAPSHOT_THRESHOLD = 20;
const CONFLICT_ACCESS_ERROR = 'El conflicto no existe o no tienes acceso.';

export interface SyncEngineDeps {
  db: SqlExecutor;
  storageProvider: StorageProvider;
  blobStore: ReceiptBlobStore;
  keyVault: KeyVault;
  getMasterKey: () => Promise<CryptoKey | null>;
  snapshotThreshold?: number;
}

function canonicalPayloadForComparison(
  entityType: SyncEntityType,
  payload: SyncEntityPayload,
): Record<string, unknown> {
  const clone: Record<string, unknown> = { ...(payload as unknown as Record<string, unknown>) };
  delete clone.revision;
  delete clone.createdAt;
  delete clone.updatedAt;
  if (entityType === 'transaction') {
    delete clone.recordedAt;
  }
  if (entityType === 'scheduled_occurrence') {
    delete clone.actedAt;
  }
  if (entityType === 'budget') {
    const b = payload as BudgetSyncPayload;
    clone.accountIds = [...b.accountIds].sort();
    clone.categoryIds = [...b.categoryIds].sort();
  }
  return clone;
}

export function arePayloadsBusinessEqual(
  entityType: SyncEntityType,
  a: SyncEntityPayload,
  b: SyncEntityPayload,
): boolean {
  if (entityType === 'scheduled_occurrence') {
    const occA = a as ScheduledOccurrenceSyncPayload;
    const occB = b as ScheduledOccurrenceSyncPayload;
    // Si ambos dispositivos coinciden en el mismo estado (p. ej. ambos confirmaron la misma
    // ocurrencia UUIDv5 con igual transactionId, o ambos la omitieron), el registro de
    // ocurrencia ya converge y cualquier diferencia de importe/fecha/autoría se resuelve
    // en un único conflicto sobre la transacción asociada.
    if (
      occA.scheduledRuleId === occB.scheduledRuleId &&
      occA.occurrenceKey === occB.occurrenceKey &&
      occA.status === occB.status &&
      occA.transactionId === occB.transactionId
    ) {
      return true;
    }
    return false;
  }

  const ca = canonicalPayloadForComparison(entityType, a);
  const cb = canonicalPayloadForComparison(entityType, b);
  const keysA = Object.keys(ca).sort();
  const keysB = Object.keys(cb).sort();
  if (keysA.length !== keysB.length) {
    return false;
  }
  for (let i = 0; i < keysA.length; i += 1) {
    if (keysA[i] !== keysB[i]) {
      return false;
    }
    const key = keysA[i];
    if (JSON.stringify(ca[key]) !== JSON.stringify(cb[key])) {
      return false;
    }
  }
  return true;
}

function stripLinkedTransaction(payload: SyncConflictPayload): SyncEntityPayload {
  const copy = { ...payload };
  delete copy.linkedTransaction;
  return copy as SyncEntityPayload;
}

export function createSyncEngine({
  db,
  storageProvider,
  blobStore,
  keyVault,
  getMasterKey,
  snapshotThreshold = DEFAULT_SNAPSHOT_THRESHOLD,
}: SyncEngineDeps) {
  async function requireMasterKey(): Promise<CryptoKey> {
    const key = await getMasterKey();
    if (!key) {
      throw new MasterKeyLockedError();
    }
    return key;
  }

  async function uploadPendingReceiptBlobs(householdId: string): Promise<number> {
    const localOnlyRows = await db.query<{ id: string }>(
      `SELECT id FROM receipts
       WHERE household_id = ? AND is_deleted = 0 AND local_status = 'local_only'`,
      [householdId],
    );
    let uploaded = 0;
    for (const row of localOnlyRows) {
      const encryptedBytes = await blobStore.get(row.id);
      if (!encryptedBytes) {
        continue;
      }
      await storageProvider.put(
        `receipts/${row.id}.enc`,
        encryptedBytes,
        'application/octet-stream',
      );
      await db.exec(
        `UPDATE receipts SET local_status = 'synced' WHERE id = ?`,
        [row.id],
      );
      uploaded += 1;
    }
    return uploaded;
  }

  async function pullRemoteDeltas(
    householdId: string,
    masterKey: CryptoKey,
  ): Promise<{ pulledDeltas: number; appliedOps: number; newConflicts: number }> {
    const remoteDeltaPaths = await storageProvider.list('changes/');
    const appliedSet = new Set(await listAppliedDeltas(db));
    const pendingPaths = remoteDeltaPaths.filter((p) => !appliedSet.has(p));

    let pulledDeltas = 0;
    let appliedOps = 0;
    let newConflicts = 0;

    for (const deltaPath of pendingPaths) {
      const encrypted = await storageProvider.get(deltaPath);
      if (!encrypted) {
        continue;
      }
      const doc = await decryptDeltaDocument(masterKey, deltaPath, encrypted);
      if (doc.householdId !== householdId) {
        throw new Error(
          'El archivo delta remoto pertenece a un hogar distinto al local.',
        );
      }

      const receiptsToDeleteFromBlobStore: string[] = [];
      const receiptBlobAvailability = new Map<string, boolean>();
      for (const op of doc.ops) {
        if (op.entityType === 'receipt') {
          receiptBlobAvailability.set(
            op.entityId,
            await blobStore.has(op.entityId),
          );
        }
      }

      const now = new Date().toISOString();
      await db.transaction(async (tx) => {
        const localEntities = await listAllSyncEntities(tx, householdId);
        const localMap = new Map(
          localEntities.map((e) => [entityKey(e.entityType, e.entityId), e]),
        );
        const watermarks = await listEntityWatermarks(tx);

        // Pre-index transactions in this delta so paired scheduled_occurrence conflicts can carry them
        const incomingTxMap = new Map<string, TransactionSyncPayload>();
        for (const op of doc.ops) {
          if (op.entityType === 'transaction') {
            incomingTxMap.set(op.entityId, op.payload as TransactionSyncPayload);
          }
        }

        // If a remote delta brings a confirmed scheduled_occurrence + its transaction,
        // and locally that occurrence is already 'skipped', defer inserting the transaction
        // so balances are not mutated before conflict resolution.
        const deferredTxIds = new Set<string>();
        for (const op of doc.ops) {
          if (op.entityType === 'scheduled_occurrence') {
            const remoteOcc = op.payload as ScheduledOccurrenceSyncPayload;
            const localOccRec = localMap.get(
              entityKey('scheduled_occurrence', op.entityId),
            );
            if (localOccRec) {
              const localOcc = localOccRec.payload as ScheduledOccurrenceSyncPayload;
              if (
                localOcc.status === 'skipped' &&
                remoteOcc.status === 'confirmed' &&
                remoteOcc.transactionId &&
                incomingTxMap.has(remoteOcc.transactionId)
              ) {
                deferredTxIds.add(remoteOcc.transactionId);
              }
            }
          }
        }

        for (const op of doc.ops) {
          if (op.entityType === 'transaction' && deferredTxIds.has(op.entityId)) {
            continue;
          }

          const key = entityKey(op.entityType, op.entityId);
          const local = localMap.get(key);
          const watermark = watermarks.get(key);

          // Case 1: New entity locally
          if (!local) {
            const hasBlob =
              op.entityType === 'receipt'
                ? (receiptBlobAvailability.get(op.entityId) ?? false)
                : false;
            await applySyncEntityRecord(tx, op.entityType, op.payload, {
              receiptLocalStatus: hasBlob ? 'synced' : 'pending_download',
            });
            await upsertEntityWatermark(
              tx,
              op.entityType,
              op.entityId,
              op.revision,
              JSON.stringify(op.payload),
              now,
            );
            localMap.set(key, {
              entityType: op.entityType,
              entityId: op.entityId,
              revision: op.revision,
              payload: op.payload,
            });
            if (op.entityType === 'receipt' && (op.payload as ReceiptSyncPayload).isDeleted) {
              receiptsToDeleteFromBlobStore.push(op.entityId);
            }
            appliedOps += 1;
            continue;
          }

          const hasLocalUncommittedChange =
            !watermark || local.revision > watermark.syncedRevision;

          // Case 2: No uncommitted local edit -> clean fast-forward apply
          if (!hasLocalUncommittedChange) {
            if (op.revision > local.revision || op.baseRevision >= local.revision) {
              const hasBlob =
                op.entityType === 'receipt'
                  ? (receiptBlobAvailability.get(op.entityId) ?? false)
                  : false;
              await applySyncEntityRecord(tx, op.entityType, op.payload, {
                receiptLocalStatus: hasBlob ? 'synced' : 'pending_download',
              });
              await upsertEntityWatermark(
                tx,
                op.entityType,
                op.entityId,
                op.revision,
                JSON.stringify(op.payload),
                now,
              );
              localMap.set(key, {
                entityType: op.entityType,
                entityId: op.entityId,
                revision: op.revision,
                payload: op.payload,
              });
              if (
                op.entityType === 'receipt' &&
                (op.payload as ReceiptSyncPayload).isDeleted
              ) {
                receiptsToDeleteFromBlobStore.push(op.entityId);
              }
              appliedOps += 1;
            }
            continue;
          }

          // Case 3: Concurrent local & remote change -> check canonical equality
          if (arePayloadsBusinessEqual(op.entityType, local.payload, op.payload)) {
            const mergedRevision = Math.max(local.revision, op.revision);
            if (mergedRevision > local.revision) {
              await setEntityRevision(
                tx,
                op.entityType,
                op.entityId,
                mergedRevision,
                now,
              );
              local.revision = mergedRevision;
            }
            await upsertEntityWatermark(
              tx,
              op.entityType,
              op.entityId,
              mergedRevision,
              JSON.stringify(local.payload),
              now,
            );
            appliedOps += 1;
            continue;
          }

          // Divergent conflict! Record without overwriting local or duplicating rows.
          const isDeterministicCollision =
            op.entityType === 'scheduled_occurrence' ||
            (op.entityType === 'transaction' && op.baseRevision === 0 && !watermark);

          const localPrivacy = await resolveEntityPrivacy(
            tx,
            op.entityType,
            local.payload,
          );
          const remotePrivacy = await resolveEntityPrivacy(
            tx,
            op.entityType,
            op.payload,
          );
          const privacy =
            localPrivacy.visibility === 'personal'
              ? localPrivacy
              : remotePrivacy;

          const localConflictPayload: SyncConflictPayload = { ...local.payload };
          const remoteConflictPayload: SyncConflictPayload = { ...op.payload };

          if (op.entityType === 'scheduled_occurrence') {
            const localOcc = local.payload as ScheduledOccurrenceSyncPayload;
            const remoteOcc = op.payload as ScheduledOccurrenceSyncPayload;
            if (localOcc.status === 'confirmed' && localOcc.transactionId) {
              const localTxRec = localMap.get(
                entityKey('transaction', localOcc.transactionId),
              );
              if (localTxRec) {
                localConflictPayload.linkedTransaction =
                  localTxRec.payload as TransactionSyncPayload;
              }
            }
            if (remoteOcc.status === 'confirmed' && remoteOcc.transactionId) {
              const incomingTx = incomingTxMap.get(remoteOcc.transactionId);
              if (incomingTx) {
                remoteConflictPayload.linkedTransaction = incomingTx;
              }
            }
          }

          await upsertSyncConflict(tx, {
            id: globalThis.crypto.randomUUID(),
            householdId,
            entityType: op.entityType,
            entityId: op.entityId,
            reason: isDeterministicCollision
              ? 'deterministic_occurrence_collision'
              : 'concurrent_edit',
            localPayload: localConflictPayload,
            remotePayload: remoteConflictPayload,
            remoteRevision: op.revision,
            visibility: privacy.visibility,
            ownerUserId: privacy.ownerUserId,
            createdAt: now,
          });
          newConflicts += 1;
        }

        await markDeltaApplied(tx, deltaPath, now);
      });

      for (const receiptId of receiptsToDeleteFromBlobStore) {
        await blobStore.delete(receiptId);
      }

      pulledDeltas += 1;
    }

    return { pulledDeltas, appliedOps, newConflicts };
  }

  async function writeSnapshotAndManifest(
    householdId: string,
    masterKey: CryptoKey,
    deviceId: string,
  ): Promise<string> {
    const [householdRecord, entities, appliedDeltas] = await Promise.all([
      findHouseholdRecord(db),
      listAllSyncEntities(db, householdId),
      listAppliedDeltas(db),
    ]);
    if (!householdRecord) {
      throw new Error('No hay ningún hogar configurado.');
    }

    const now = new Date().toISOString();
    const ts = String(Date.now()).padStart(13, '0');
    const snapPath = `snapshots/${ts}_${deviceId}.enc`;
    const snapshot: SyncSnapshotDocument = {
      version: 1,
      householdId,
      deviceId,
      createdAt: now,
      appliedDeltas,
      entities,
    };

    const encryptedSnap = await encryptSnapshotDocument(
      masterKey,
      snapPath,
      snapshot,
    );
    await storageProvider.put(
      snapPath,
      encryptedSnap,
      'application/octet-stream',
    );

    const manifest: SyncManifest = {
      version: 1,
      householdId: householdRecord.id,
      kdfSalt: householdRecord.kdfSalt,
      kdfIterations: householdRecord.kdfIterations,
      keyCheckCiphertext: householdRecord.keyCheckCiphertext,
      keyCheckIv: householdRecord.keyCheckIv,
      latestSnapshot: snapPath,
      updatedAt: now,
    };
    await storageProvider.put(
      'manifest.json',
      encodeManifest(manifest),
      'application/json',
    );

    await updateSyncState(db, {
      lastSnapshotPath: snapPath,
      deltasSinceSnapshot: 0,
      lastSyncedAt: now,
    });

    return snapPath;
  }

  async function syncNow(): Promise<SyncRunSummary> {
    const household = await findHouseholdRecord(db);
    if (!household) {
      throw new Error('No hay ningún hogar configurado para sincronizar.');
    }

    const masterKey = await requireMasterKey();
    let state = await ensureSyncState(db);

    // 1. Pull remote deltas first
    const pullResult = await pullRemoteDeltas(household.id, masterKey);

    // 2. Upload local_only encrypted receipt blobs
    const uploadedReceipts = await uploadPendingReceiptBlobs(household.id);

    // 3. Collect dirty local entities (excluding entities with open conflicts)
    const [entities, watermarks, openConflicts] = await Promise.all([
      listAllSyncEntities(db, household.id),
      listEntityWatermarks(db),
      listAllOpenConflicts(db, household.id),
    ]);
    const openConflictKeys = new Set(
      openConflicts.map((c) => entityKey(c.entityType, c.entityId)),
    );

    const ops: SyncDeltaOp[] = [];
    for (const entity of entities) {
      const key = entityKey(entity.entityType, entity.entityId);
      if (openConflictKeys.has(key)) {
        continue;
      }
      const wm = watermarks.get(key);
      if (!wm) {
        ops.push({
          entityType: entity.entityType,
          entityId: entity.entityId,
          baseRevision: 0,
          revision: entity.revision,
          payload: entity.payload,
        });
      } else if (entity.revision > wm.syncedRevision) {
        ops.push({
          entityType: entity.entityType,
          entityId: entity.entityId,
          baseRevision: wm.syncedRevision,
          revision: entity.revision,
          payload: entity.payload,
        });
      }
    }

    const now = new Date().toISOString();
    let deltasSinceSnapshot = state.deltasSinceSnapshot + pullResult.pulledDeltas;

    if (ops.length > 0) {
      const nextSeq = state.localSeq + 1;
      const ts = String(Date.now()).padStart(13, '0');
      const deltaPath = `changes/${ts}_${state.deviceId}_${String(nextSeq).padStart(4, '0')}.enc`;
      const deltaDoc: SyncDeltaDocument = {
        version: 1,
        householdId: household.id,
        deviceId: state.deviceId,
        createdAt: now,
        ops,
      };
      const encryptedDelta = await encryptDeltaDocument(
        masterKey,
        deltaPath,
        deltaDoc,
      );
      await storageProvider.put(
        deltaPath,
        encryptedDelta,
        'application/octet-stream',
      );

      deltasSinceSnapshot += 1;
      await db.transaction(async (tx) => {
        for (const op of ops) {
          await upsertEntityWatermark(
            tx,
            op.entityType,
            op.entityId,
            op.revision,
            JSON.stringify(op.payload),
            now,
          );
        }
        await markDeltaApplied(tx, deltaPath, now);
      });

      state = await updateSyncState(db, {
        localSeq: nextSeq,
        lastSyncedAt: now,
        deltasSinceSnapshot,
      });
    } else if (pullResult.pulledDeltas > 0 || uploadedReceipts > 0) {
      state = await updateSyncState(db, {
        lastSyncedAt: now,
        deltasSinceSnapshot,
      });
    }

    // 4. Write snapshot + manifest if missing or threshold reached
    let snapshotWritten = false;
    const manifestExists = (await storageProvider.get('manifest.json')) !== null;
    const shouldWriteSnapshot =
      openConflicts.length === 0 &&
      (!manifestExists ||
        state.lastSnapshotPath === null ||
        state.deltasSinceSnapshot >= snapshotThreshold);

    if (shouldWriteSnapshot) {
      await writeSnapshotAndManifest(household.id, masterKey, state.deviceId);
      snapshotWritten = true;
    }

    return {
      pulledDeltas: pullResult.pulledDeltas,
      appliedOps: pullResult.appliedOps,
      pushedOps: ops.length,
      uploadedReceipts,
      snapshotWritten,
      newConflicts: pullResult.newConflicts,
      openConflicts: openConflicts.length,
    };
  }

  async function hydrateFromRemote(masterPassphrase: string): Promise<void> {
    const existing = await findHouseholdRecord(db);
    if (existing) {
      throw new Error(
        'Este dispositivo ya tiene un hogar configurado localmente.',
      );
    }

    const manifestBytes = await storageProvider.get('manifest.json');
    if (!manifestBytes) {
      throw new Error(
        'No se encontró ningún hogar sincronizado en el almacenamiento remoto.',
      );
    }
    const manifest = decodeManifest(manifestBytes);

    const valid = await verifyMasterKey(masterPassphrase, {
      salt: manifest.kdfSalt,
      iterations: manifest.kdfIterations,
      ciphertext: manifest.keyCheckCiphertext,
      iv: manifest.keyCheckIv,
    });
    if (!valid) {
      throw new Error('La clave maestra introducida no coincide con la del hogar.');
    }

    const masterKey = await deriveMasterKey(
      masterPassphrase,
      manifest.kdfSalt,
      manifest.kdfIterations,
    );

    const state = await ensureSyncState(db);
    const now = new Date().toISOString();

    if (manifest.latestSnapshot) {
      const snapBytes = await storageProvider.get(manifest.latestSnapshot);
      if (!snapBytes) {
        throw new Error('El snapshot referenciado por el manifiesto no existe.');
      }
      const snapshot = await decryptSnapshotDocument(
        masterKey,
        manifest.latestSnapshot,
        snapBytes,
      );
      if (snapshot.householdId !== manifest.householdId) {
        throw new Error('El snapshot remoto no corresponde al hogar del manifiesto.');
      }

      await db.transaction(async (tx) => {
        for (const entity of snapshot.entities) {
          await applySyncEntityRecord(tx, entity.entityType, entity.payload, {
            receiptLocalStatus: 'pending_download',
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
      });

      await updateSyncState(db, {
        lastSnapshotPath: manifest.latestSnapshot,
        deltasSinceSnapshot: 0,
        lastSyncedAt: now,
      });
    } else {
      // Fallback: if no snapshot exists yet, pull all changes from scratch
      const householdStub: HouseholdSyncPayload | null = null;
      void householdStub;
    }

    await keyVault.saveKey(manifest.householdId, masterKey);

    // Apply any remote deltas written after the snapshot
    const pullResult = await pullRemoteDeltas(manifest.householdId, masterKey);
    if (pullResult.pulledDeltas > 0) {
      await updateSyncState(db, {
        lastSyncedAt: new Date().toISOString(),
        deltasSinceSnapshot: pullResult.pulledDeltas,
      });
    }
    void state;
  }

  async function listVisibleConflicts(
    householdId: string,
    viewerUserId: string,
  ): Promise<SyncConflict[]> {
    return listVisibleSyncConflicts(db, householdId, viewerUserId);
  }

  async function resolveConflict(
    conflictId: string,
    choice: SyncConflictChoice,
    viewerUserId: string,
  ): Promise<void> {
    const conflict = await findVisibleSyncConflictById(
      db,
      conflictId,
      viewerUserId,
    );
    if (!conflict) {
      throw new Error(CONFLICT_ACCESS_ERROR);
    }

    const now = new Date().toISOString();
    let receiptToDelete: string | null = null;

    await db.transaction(async (tx) => {
      if (choice === 'local') {
        const localPayload = stripLinkedTransaction(conflict.localPayload);
        const winningRevision =
          Math.max(localPayload.revision, conflict.remoteRevision) + 1;

        await setEntityRevision(
          tx,
          conflict.entityType,
          conflict.entityId,
          winningRevision,
          now,
        );
        // Set watermark to remoteRevision so next push cleanly supersedes remote!
        await upsertEntityWatermark(
          tx,
          conflict.entityType,
          conflict.entityId,
          conflict.remoteRevision,
          JSON.stringify(stripLinkedTransaction(conflict.remotePayload)),
          now,
        );

        // If resolving scheduled_occurrence to local 'confirmed' while remote was 'skipped',
        // make sure the local transaction also has a revision bump if needed so remote gets it.
        if (
          conflict.entityType === 'scheduled_occurrence' &&
          conflict.localPayload.linkedTransaction
        ) {
          const localTx = conflict.localPayload.linkedTransaction;
          await setEntityRevision(
            tx,
            'transaction',
            localTx.id,
            localTx.revision + 1,
            now,
          );
        }
      } else {
        // choice === 'remote'
        const remotePayload = stripLinkedTransaction(conflict.remotePayload);

        // Special handling for scheduled_occurrence confirmed <-> skipped transitions
        if (conflict.entityType === 'scheduled_occurrence') {
          const remoteOcc = remotePayload as ScheduledOccurrenceSyncPayload;
          const localOcc = stripLinkedTransaction(
            conflict.localPayload,
          ) as ScheduledOccurrenceSyncPayload;

          if (
            remoteOcc.status === 'confirmed' &&
            conflict.remotePayload.linkedTransaction
          ) {
            const linkedTx = conflict.remotePayload.linkedTransaction;
            await applySyncEntityRecord(tx, 'transaction', linkedTx);
            await upsertEntityWatermark(
              tx,
              'transaction',
              linkedTx.id,
              linkedTx.revision,
              JSON.stringify(linkedTx),
              now,
            );
          }

          await applySyncEntityRecord(tx, 'scheduled_occurrence', remoteOcc);
          await upsertEntityWatermark(
            tx,
            'scheduled_occurrence',
            remoteOcc.id,
            remoteOcc.revision,
            JSON.stringify(remoteOcc),
            now,
          );

          // If local had confirmed (creating a transaction) and remote is skipped,
          // soft-delete the local transaction so balances match the skipped decision!
          if (
            localOcc.status === 'confirmed' &&
            remoteOcc.status === 'skipped' &&
            localOcc.transactionId
          ) {
            await tx.exec(
              `UPDATE transactions
               SET is_deleted = 1, revision = revision + 1, updated_at = ?
               WHERE id = ?`,
              [now, localOcc.transactionId],
            );
          }
        } else {
          await applySyncEntityRecord(tx, conflict.entityType, remotePayload, {
            receiptLocalStatus: 'pending_download',
          });
          await upsertEntityWatermark(
            tx,
            conflict.entityType,
            conflict.entityId,
            conflict.remoteRevision,
            JSON.stringify(remotePayload),
            now,
          );

          if (
            conflict.entityType === 'receipt' &&
            (remotePayload as ReceiptSyncPayload).isDeleted
          ) {
            receiptToDelete = conflict.entityId;
          }
        }
      }

      await markSyncConflictResolved(tx, conflict.id, choice, now);
    });

    if (receiptToDelete) {
      await blobStore.delete(receiptToDelete);
    }
  }

  return {
    syncNow,
    hydrateFromRemote,
    listVisibleConflicts,
    resolveConflict,
  };
}
