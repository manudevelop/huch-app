import { constantTimeEqual, fromBase64, randomBytes, toBase64 } from './encoding';

export const DEFAULT_PIN_ITERATIONS = 100_000;
const PIN_REGEX = /^\d{4,6}$/;
const SALT_BYTES = 16;
const DERIVED_BITS = 256;

export interface PinHashRecord {
  hash: string;
  salt: string;
  iterations: number;
}

export interface PinHashOptions {
  iterations?: number;
}

export function isValidPinFormat(pin: string): boolean {
  return PIN_REGEX.test(pin);
}

async function derivePinBytes(
  pin: string,
  saltBase64: string,
  iterations: number,
): Promise<Uint8Array> {
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits'],
  );

  const derived = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: fromBase64(saltBase64),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    DERIVED_BITS,
  );

  return new Uint8Array(derived);
}

export async function hashPin(
  pin: string,
  options: PinHashOptions = {},
): Promise<PinHashRecord> {
  if (!isValidPinFormat(pin)) {
    throw new Error('El PIN debe tener entre 4 y 6 dígitos numéricos.');
  }

  const iterations = options.iterations ?? DEFAULT_PIN_ITERATIONS;
  const salt = toBase64(randomBytes(SALT_BYTES));
  const derivedBytes = await derivePinBytes(pin, salt, iterations);

  return {
    hash: toBase64(derivedBytes),
    salt,
    iterations,
  };
}

export async function verifyPin(
  pin: string,
  stored: PinHashRecord,
): Promise<boolean> {
  if (!isValidPinFormat(pin)) {
    return false;
  }

  try {
    const derivedBytes = await derivePinBytes(pin, stored.salt, stored.iterations);
    const expectedBytes = fromBase64(stored.hash);
    return constantTimeEqual(derivedBytes, expectedBytes);
  } catch {
    return false;
  }
}
