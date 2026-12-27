import { randomBytes } from './encoding';

export const BINARY_ENVELOPE_VERSION = 0x01;
const IV_BYTES = 12;
const GCM_TAG_BYTES = 16;
const HEADER_BYTES = 1 + IV_BYTES;

function toOwnedBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  copy.set(bytes);
  return copy;
}

function encodeAad(aad: string | Uint8Array | undefined): Uint8Array<ArrayBuffer> | undefined {
  if (aad === undefined) {
    return undefined;
  }
  if (typeof aad === 'string') {
    return toOwnedBytes(new TextEncoder().encode(aad));
  }
  return toOwnedBytes(aad);
}

export async function encryptBinary(
  key: CryptoKey,
  plaintext: Uint8Array,
  aad?: string | Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> {
  const iv = randomBytes(IV_BYTES);
  const additionalData = encodeAad(aad);

  const algorithm: AesGcmParams = additionalData
    ? { name: 'AES-GCM', iv, additionalData }
    : { name: 'AES-GCM', iv };

  const encryptedBuffer = await globalThis.crypto.subtle.encrypt(
    algorithm,
    key,
    toOwnedBytes(plaintext),
  );
  const ciphertext = new Uint8Array(encryptedBuffer);

  const envelope = new Uint8Array(new ArrayBuffer(HEADER_BYTES + ciphertext.byteLength));
  envelope[0] = BINARY_ENVELOPE_VERSION;
  envelope.set(iv, 1);
  envelope.set(ciphertext, HEADER_BYTES);
  return envelope;
}

export async function decryptBinary(
  key: CryptoKey,
  envelope: Uint8Array,
  aad?: string | Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> {
  if (envelope.byteLength < HEADER_BYTES + GCM_TAG_BYTES) {
    throw new Error('El sobre cifrado está incompleto o dañado.');
  }
  if (envelope[0] !== BINARY_ENVELOPE_VERSION) {
    throw new Error(`Versión de sobre cifrado no soportada: ${envelope[0]}.`);
  }

  const iv = toOwnedBytes(envelope.subarray(1, HEADER_BYTES));
  const ciphertext = toOwnedBytes(envelope.subarray(HEADER_BYTES));
  const additionalData = encodeAad(aad);

  const algorithm: AesGcmParams = additionalData
    ? { name: 'AES-GCM', iv, additionalData }
    : { name: 'AES-GCM', iv };

  const decryptedBuffer = await globalThis.crypto.subtle.decrypt(
    algorithm,
    key,
    ciphertext,
  );
  return new Uint8Array(decryptedBuffer);
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digestBuffer = await globalThis.crypto.subtle.digest(
    'SHA-256',
    toOwnedBytes(bytes),
  );
  const digest = new Uint8Array(digestBuffer);
  let hex = '';
  for (let i = 0; i < digest.length; i += 1) {
    hex += digest[i].toString(16).padStart(2, '0');
  }
  return hex;
}
