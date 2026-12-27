import {
  decryptBinary,
  encryptBinary,
  sha256Hex,
} from '../../infrastructure/crypto/binaryCrypto';
import type { SqlExecutor } from '../../infrastructure/db/types';
import type { ReceiptBlobStore } from '../../infrastructure/storage/receiptBlobStore';
import { findVisibleTransactionById } from '../transactions/transactionRepository';
import type { ImageCompressor } from './imageCompressor';
import {
  findActiveReceiptById,
  findActiveReceiptByTransactionId,
  insertReceiptRecord,
  softDeleteReceiptRecord,
  toReceiptMetadata,
  updateReceiptLocalStatus,
  type ReceiptMetadata,
  type ReceiptRecord,
} from './receiptRepository';

export class MasterKeyLockedError extends Error {
  constructor() {
    super(
      'La clave maestra del hogar no está desbloqueada en este dispositivo. Introdúcela para cifrar o ver tickets.',
    );
    this.name = 'MasterKeyLockedError';
  }
}

export interface AttachReceiptInput {
  transactionId: string;
  actorUserId: string;
  file: Blob;
}

export interface DecryptedReceipt {
  metadata: ReceiptMetadata;
  bytes: Uint8Array<ArrayBuffer>;
}

export interface ReceiptService {
  attachReceipt(input: AttachReceiptInput): Promise<ReceiptMetadata>;
  getReceiptMetadata(
    receiptId: string,
    viewerUserId: string,
  ): Promise<ReceiptMetadata>;
  getReceiptImage(
    receiptId: string,
    viewerUserId: string,
  ): Promise<DecryptedReceipt>;
  deleteReceipt(receiptId: string, actorUserId: string): Promise<void>;
}

export interface ReceiptServiceDeps {
  db: SqlExecutor;
  blobStore: ReceiptBlobStore;
  compressor: ImageCompressor;
  getMasterKey: () => Promise<CryptoKey | null>;
  downloadReceiptBlob?: (receiptId: string) => Promise<Uint8Array | null>;
}

const RECEIPT_ACCESS_ERROR = 'El ticket no existe o no tienes acceso.';

function receiptAad(receiptId: string): string {
  return `receipt:${receiptId}`;
}

export function createReceiptService({
  db,
  blobStore,
  compressor,
  getMasterKey,
  downloadReceiptBlob,
}: ReceiptServiceDeps): ReceiptService {
  async function requireMasterKey(): Promise<CryptoKey> {
    const key = await getMasterKey();
    if (!key) {
      throw new MasterKeyLockedError();
    }
    return key;
  }

  return {
    async attachReceipt(input: AttachReceiptInput): Promise<ReceiptMetadata> {
      const visibleTx = await findVisibleTransactionById(
        db,
        input.transactionId,
        input.actorUserId,
      );
      if (!visibleTx || !visibleTx.canMutate) {
        throw new Error(RECEIPT_ACCESS_ERROR);
      }

      const masterKey = await requireMasterKey();
      const compressed = await compressor.compress(input.file);
      const newReceiptId = globalThis.crypto.randomUUID();
      const [hash, encrypted] = await Promise.all([
        sha256Hex(compressed.bytes),
        encryptBinary(masterKey, compressed.bytes, receiptAad(newReceiptId)),
      ]);

      await blobStore.put(newReceiptId, encrypted);

      const now = new Date().toISOString();
      const newRecord: ReceiptRecord = {
        id: newReceiptId,
        householdId: visibleTx.householdId,
        transactionId: visibleTx.id,
        mimeType: compressed.mimeType,
        byteSize: compressed.bytes.byteLength,
        encryptedByteSize: encrypted.byteLength,
        width: compressed.width,
        height: compressed.height,
        sha256: hash,
        localStatus: 'local_only',
        isDeleted: false,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      };

      let previousReceiptId: string | null = null;
      try {
        await db.transaction(async (tx) => {
          const previous = await findActiveReceiptByTransactionId(
            tx,
            visibleTx.id,
          );
          if (previous) {
            previousReceiptId = previous.id;
            await softDeleteReceiptRecord(tx, previous.id, now);
          }
          await insertReceiptRecord(tx, newRecord);
        });
      } catch (err) {
        await blobStore.delete(newReceiptId);
        throw err;
      }

      if (previousReceiptId) {
        await blobStore.delete(previousReceiptId);
      }

      return toReceiptMetadata(newRecord);
    },

    async getReceiptMetadata(
      receiptId: string,
      viewerUserId: string,
    ): Promise<ReceiptMetadata> {
      const record = await findActiveReceiptById(db, receiptId);
      if (!record) {
        throw new Error(RECEIPT_ACCESS_ERROR);
      }

      const visibleTx = await findVisibleTransactionById(
        db,
        record.transactionId,
        viewerUserId,
      );
      if (!visibleTx) {
        throw new Error(RECEIPT_ACCESS_ERROR);
      }

      return toReceiptMetadata(record);
    },

    async getReceiptImage(
      receiptId: string,
      viewerUserId: string,
    ): Promise<DecryptedReceipt> {
      const record = await findActiveReceiptById(db, receiptId);
      if (!record) {
        throw new Error(RECEIPT_ACCESS_ERROR);
      }

      const visibleTx = await findVisibleTransactionById(
        db,
        record.transactionId,
        viewerUserId,
      );
      if (!visibleTx) {
        throw new Error(RECEIPT_ACCESS_ERROR);
      }

      const masterKey = await requireMasterKey();
      let encryptedBytes = await blobStore.get(record.id);
      let downloadedNow = false;

      if (!encryptedBytes && downloadReceiptBlob) {
        const remoteEncrypted = await downloadReceiptBlob(record.id);
        if (remoteEncrypted) {
          encryptedBytes = remoteEncrypted;
          downloadedNow = true;
        }
      }

      if (!encryptedBytes) {
        throw new Error(
          'La imagen cifrada de este ticket no está disponible localmente en este dispositivo.',
        );
      }

      const decrypted = await decryptBinary(
        masterKey,
        encryptedBytes,
        receiptAad(record.id),
      );

      if (downloadedNow) {
        const actualSha256 = await sha256Hex(decrypted);
        if (actualSha256 !== record.sha256) {
          throw new Error(
            'El ticket descargado no supera la verificación de integridad SHA-256.',
          );
        }
        await blobStore.put(record.id, encryptedBytes);
        await updateReceiptLocalStatus(db, record.id, 'synced');
      }

      const metadata = toReceiptMetadata(
        downloadedNow ? { ...record, localStatus: 'synced' } : record,
      );

      return {
        metadata,
        bytes: decrypted,
      };
    },

    async deleteReceipt(receiptId: string, actorUserId: string): Promise<void> {
      const record = await findActiveReceiptById(db, receiptId);
      if (!record) {
        throw new Error(RECEIPT_ACCESS_ERROR);
      }

      const visibleTx = await findVisibleTransactionById(
        db,
        record.transactionId,
        actorUserId,
      );
      if (!visibleTx || !visibleTx.canMutate) {
        throw new Error(RECEIPT_ACCESS_ERROR);
      }

      await softDeleteReceiptRecord(db, record.id, new Date().toISOString());
      await blobStore.delete(record.id);
    },
  };
}
