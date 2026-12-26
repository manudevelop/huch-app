import { fromBase64, randomBytes, toBase64 } from './encoding';

export const DEFAULT_MASTER_KEY_ITERATIONS = 210_000;
const MASTER_KEY_SENTINEL = 'huch-household-key-v1';
const SALT_BYTES = 16;
const IV_BYTES = 12;

export interface MasterKeyCheck {
  salt: string;
  iterations: number;
  ciphertext: string;
  iv: string;
}

export interface MasterKeyOptions {
  iterations?: number;
}

export async function deriveMasterKey(
  passphrase: string,
  saltBase64: string,
  iterations: number = DEFAULT_MASTER_KEY_ITERATIONS,
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );

  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: fromBase64(saltBase64),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function createMasterKeyCheck(
  passphrase: string,
  options: MasterKeyOptions = {},
): Promise<MasterKeyCheck> {
  const iterations = options.iterations ?? DEFAULT_MASTER_KEY_ITERATIONS;
  const salt = toBase64(randomBytes(SALT_BYTES));
  const ivBytes = randomBytes(IV_BYTES);
  const key = await deriveMasterKey(passphrase, salt, iterations);

  const plaintext = new TextEncoder().encode(MASTER_KEY_SENTINEL);
  const encrypted = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: ivBytes },
    key,
    plaintext,
  );

  return {
    salt,
    iterations,
    ciphertext: toBase64(new Uint8Array(encrypted)),
    iv: toBase64(ivBytes),
  };
}

export async function verifyMasterKey(
  passphrase: string,
  check: MasterKeyCheck,
): Promise<boolean> {
  if (!passphrase) {
    return false;
  }

  try {
    const key = await deriveMasterKey(passphrase, check.salt, check.iterations);
    const decrypted = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(check.iv) },
      key,
      fromBase64(check.ciphertext),
    );
    const decoded = new TextDecoder().decode(decrypted);
    return decoded === MASTER_KEY_SENTINEL;
  } catch {
    return false;
  }
}
