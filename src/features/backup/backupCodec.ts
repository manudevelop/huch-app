import {
  decryptBinary,
  encryptBinary,
} from '../../infrastructure/crypto/binaryCrypto';
import { fromBase64, toBase64 } from '../../infrastructure/crypto/encoding';
import type { SyncSnapshotDocument } from '../sync/syncTypes';

export const BACKUP_FORMAT_ID = 'huchapp-backup' as const;
export const BACKUP_FORMAT_VERSION = 1 as const;
export const BACKUP_FILE_EXTENSION = '.huchbackup';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export interface LocalBackupHouseholdCryptoMeta {
  id: string;
  kdfSalt: string;
  kdfIterations: number;
  keyCheckCiphertext: string;
  keyCheckIv: string;
}

export interface LocalBackupFileEnvelope {
  format: typeof BACKUP_FORMAT_ID;
  version: typeof BACKUP_FORMAT_VERSION;
  exportedAt: string;
  householdId: string;
  kdfSalt: string;
  kdfIterations: number;
  keyCheckCiphertext: string;
  keyCheckIv: string;
  snapshotCiphertext: string;
  encryptedReceipts: Record<string, string>;
}

export interface EncodeLocalBackupInput {
  masterKey: CryptoKey;
  exportedAt: string;
  household: LocalBackupHouseholdCryptoMeta;
  snapshot: SyncSnapshotDocument;
  encryptedReceipts: ReadonlyMap<string, Uint8Array>;
}

export function backupAad(householdId: string): string {
  return `backup:v1:${householdId}`;
}

export async function encodeLocalBackup({
  masterKey,
  exportedAt,
  household,
  snapshot,
  encryptedReceipts,
}: EncodeLocalBackupInput): Promise<Uint8Array<ArrayBuffer>> {
  const plaintext = encoder.encode(JSON.stringify(snapshot));
  const encryptedSnapshot = await encryptBinary(
    masterKey,
    plaintext,
    backupAad(household.id),
  );

  const receiptsRecord: Record<string, string> = {};
  for (const [receiptId, blobBytes] of encryptedReceipts.entries()) {
    receiptsRecord[receiptId] = toBase64(blobBytes);
  }

  const envelope: LocalBackupFileEnvelope = {
    format: BACKUP_FORMAT_ID,
    version: BACKUP_FORMAT_VERSION,
    exportedAt,
    householdId: household.id,
    kdfSalt: household.kdfSalt,
    kdfIterations: household.kdfIterations,
    keyCheckCiphertext: household.keyCheckCiphertext,
    keyCheckIv: household.keyCheckIv,
    snapshotCiphertext: toBase64(encryptedSnapshot),
    encryptedReceipts: receiptsRecord,
  };

  const encoded = encoder.encode(JSON.stringify(envelope));
  const owned = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  owned.set(encoded);
  return owned;
}

export function parseLocalBackupEnvelope(
  bytes: Uint8Array,
): LocalBackupFileEnvelope {
  let parsed: unknown;
  try {
    parsed = JSON.parse(decoder.decode(bytes));
  } catch {
    throw new Error(
      'El archivo seleccionado no es una copia de seguridad válida de HuchApp (.huchbackup).',
    );
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(
      'El archivo de copia de seguridad no tiene un formato válido.',
    );
  }

  const obj = parsed as Partial<LocalBackupFileEnvelope>;
  if (
    obj.format !== BACKUP_FORMAT_ID ||
    obj.version !== BACKUP_FORMAT_VERSION ||
    typeof obj.exportedAt !== 'string' ||
    typeof obj.householdId !== 'string' ||
    !obj.householdId.trim() ||
    typeof obj.kdfSalt !== 'string' ||
    typeof obj.kdfIterations !== 'number' ||
    obj.kdfIterations <= 0 ||
    typeof obj.keyCheckCiphertext !== 'string' ||
    typeof obj.keyCheckIv !== 'string' ||
    typeof obj.snapshotCiphertext !== 'string' ||
    !obj.encryptedReceipts ||
    typeof obj.encryptedReceipts !== 'object' ||
    Array.isArray(obj.encryptedReceipts)
  ) {
    throw new Error(
      'El archivo de copia de seguridad está incompleto o no corresponde al formato compatible.',
    );
  }

  for (const [key, value] of Object.entries(obj.encryptedReceipts)) {
    if (typeof key !== 'string' || typeof value !== 'string') {
      throw new Error(
        'El apartado de tickets de la copia de seguridad no es válido.',
      );
    }
  }

  return {
    format: obj.format,
    version: obj.version,
    exportedAt: obj.exportedAt,
    householdId: obj.householdId,
    kdfSalt: obj.kdfSalt,
    kdfIterations: obj.kdfIterations,
    keyCheckCiphertext: obj.keyCheckCiphertext,
    keyCheckIv: obj.keyCheckIv,
    snapshotCiphertext: obj.snapshotCiphertext,
    encryptedReceipts: obj.encryptedReceipts as Record<string, string>,
  };
}

export async function decryptLocalBackupSnapshot(
  masterKey: CryptoKey,
  envelope: LocalBackupFileEnvelope,
): Promise<SyncSnapshotDocument> {
  let ciphertextBytes: Uint8Array<ArrayBuffer>;
  try {
    ciphertextBytes = fromBase64(envelope.snapshotCiphertext);
  } catch {
    throw new Error('El contenido cifrado de la copia de seguridad está dañado.');
  }

  let plaintext: Uint8Array<ArrayBuffer>;
  try {
    plaintext = await decryptBinary(
      masterKey,
      ciphertextBytes,
      backupAad(envelope.householdId),
    );
  } catch {
    throw new Error(
      'No se pudo descifrar la copia de seguridad. El archivo puede estar dañado o manipulado.',
    );
  }

  let parsed: Partial<SyncSnapshotDocument>;
  try {
    parsed = JSON.parse(decoder.decode(plaintext)) as Partial<SyncSnapshotDocument>;
  } catch {
    throw new Error(
      'El snapshot descifrado de la copia de seguridad está corrupto.',
    );
  }

  if (
    parsed.version !== 1 ||
    typeof parsed.householdId !== 'string' ||
    parsed.householdId !== envelope.householdId ||
    typeof parsed.deviceId !== 'string' ||
    !Array.isArray(parsed.entities) ||
    !Array.isArray(parsed.appliedDeltas)
  ) {
    throw new Error(
      'El contenido de la copia de seguridad no es coherente con la cabecera del hogar.',
    );
  }

  return parsed as SyncSnapshotDocument;
}

export function decodeBackupReceiptBlobs(
  envelope: LocalBackupFileEnvelope,
): Map<string, Uint8Array<ArrayBuffer>> {
  const map = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const [receiptId, b64] of Object.entries(envelope.encryptedReceipts)) {
    try {
      map.set(receiptId, fromBase64(b64));
    } catch {
      throw new Error(
        `El blob cifrado del ticket "${receiptId}" en la copia de seguridad está dañado.`,
      );
    }
  }
  return map;
}
