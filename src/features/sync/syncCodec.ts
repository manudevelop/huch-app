import {
  decryptBinary,
  encryptBinary,
} from '../../infrastructure/crypto/binaryCrypto';
import type {
  SyncDeltaDocument,
  SyncManifest,
  SyncSnapshotDocument,
} from './syncTypes';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function deltaAad(path: string): string {
  return `delta:${path}`;
}

export function snapshotAad(path: string): string {
  return `snapshot:${path}`;
}

export async function encryptDeltaDocument(
  masterKey: CryptoKey,
  path: string,
  doc: SyncDeltaDocument,
): Promise<Uint8Array<ArrayBuffer>> {
  const plaintext = encoder.encode(JSON.stringify(doc));
  return encryptBinary(masterKey, plaintext, deltaAad(path));
}

export async function decryptDeltaDocument(
  masterKey: CryptoKey,
  path: string,
  encrypted: Uint8Array,
): Promise<SyncDeltaDocument> {
  const plaintext = await decryptBinary(masterKey, encrypted, deltaAad(path));
  const parsed = JSON.parse(decoder.decode(plaintext)) as Partial<SyncDeltaDocument>;
  if (
    parsed.version !== 1 ||
    typeof parsed.householdId !== 'string' ||
    typeof parsed.deviceId !== 'string' ||
    !Array.isArray(parsed.ops)
  ) {
    throw new Error('El archivo delta descifrado no tiene un formato válido.');
  }
  return parsed as SyncDeltaDocument;
}

export async function encryptSnapshotDocument(
  masterKey: CryptoKey,
  path: string,
  doc: SyncSnapshotDocument,
): Promise<Uint8Array<ArrayBuffer>> {
  const plaintext = encoder.encode(JSON.stringify(doc));
  return encryptBinary(masterKey, plaintext, snapshotAad(path));
}

export async function decryptSnapshotDocument(
  masterKey: CryptoKey,
  path: string,
  encrypted: Uint8Array,
): Promise<SyncSnapshotDocument> {
  const plaintext = await decryptBinary(masterKey, encrypted, snapshotAad(path));
  const parsed = JSON.parse(decoder.decode(plaintext)) as Partial<SyncSnapshotDocument>;
  if (
    parsed.version !== 1 ||
    typeof parsed.householdId !== 'string' ||
    typeof parsed.deviceId !== 'string' ||
    !Array.isArray(parsed.entities) ||
    !Array.isArray(parsed.appliedDeltas)
  ) {
    throw new Error('El archivo snapshot descifrado no tiene un formato válido.');
  }
  return parsed as SyncSnapshotDocument;
}

export function encodeManifest(manifest: SyncManifest): Uint8Array<ArrayBuffer> {
  const safeManifest: SyncManifest = {
    version: 1,
    householdId: manifest.householdId,
    kdfSalt: manifest.kdfSalt,
    kdfIterations: manifest.kdfIterations,
    keyCheckCiphertext: manifest.keyCheckCiphertext,
    keyCheckIv: manifest.keyCheckIv,
    latestSnapshot: manifest.latestSnapshot,
    updatedAt: manifest.updatedAt,
  };
  const encoded = encoder.encode(JSON.stringify(safeManifest));
  const owned = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  owned.set(encoded);
  return owned;
}

export function decodeManifest(bytes: Uint8Array): SyncManifest {
  const parsed = JSON.parse(decoder.decode(bytes)) as Partial<SyncManifest>;
  if (
    parsed.version !== 1 ||
    typeof parsed.householdId !== 'string' ||
    typeof parsed.kdfSalt !== 'string' ||
    typeof parsed.kdfIterations !== 'number' ||
    typeof parsed.keyCheckCiphertext !== 'string' ||
    typeof parsed.keyCheckIv !== 'string' ||
    (parsed.latestSnapshot !== null && typeof parsed.latestSnapshot !== 'string') ||
    typeof parsed.updatedAt !== 'string'
  ) {
    throw new Error('El manifiesto remoto del hogar no es válido.');
  }
  return parsed as SyncManifest;
}
