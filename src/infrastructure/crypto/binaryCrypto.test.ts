import { describe, expect, it } from 'vitest';
import {
  BINARY_ENVELOPE_VERSION,
  decryptBinary,
  encryptBinary,
  sha256Hex,
} from './binaryCrypto';
import { deriveMasterKey } from './masterKey';
import { toBase64 } from './encoding';

async function makeKey(passphrase: string): Promise<CryptoKey> {
  const salt = toBase64(new Uint8Array(16).fill(7));
  return deriveMasterKey(passphrase, salt, 1000);
}

describe('binaryCrypto (AES-256-GCM v1 + AAD + SHA-256)', () => {
  it('cifra y descifra bytes de forma íntegra generando sobre v1 con IV aleatorio distinto en cada llamada', async () => {
    const key = await makeKey('clave-hogar-secreta');
    const plaintext = new Uint8Array([1, 2, 3, 4, 250, 251, 252, 253]);
    const aad = 'receipt:rec-123';

    const enc1 = await encryptBinary(key, plaintext, aad);
    const enc2 = await encryptBinary(key, plaintext, aad);

    expect(enc1[0]).toBe(BINARY_ENVELOPE_VERSION);
    expect(enc2[0]).toBe(BINARY_ENVELOPE_VERSION);
    // 1 byte versión + 12 bytes IV + plaintext + 16 bytes GCM tag
    expect(enc1.byteLength).toBe(1 + 12 + plaintext.byteLength + 16);
    // IV distinto => texto cifrado distinto
    expect(enc1).not.toEqual(enc2);
    // No contiene el plaintext en claro directamente
    expect(enc1.slice(13, 13 + plaintext.byteLength)).not.toEqual(plaintext);

    const dec1 = await decryptBinary(key, enc1, aad);
    const dec2 = await decryptBinary(key, enc2, aad);
    expect(dec1).toEqual(plaintext);
    expect(dec2).toEqual(plaintext);
  });

  it('falla al descifrar si la clave maestra es distinta', async () => {
    const keyA = await makeKey('clave-hogar-A');
    const keyB = await makeKey('clave-hogar-B');
    const encrypted = await encryptBinary(keyA, new Uint8Array([9, 8, 7]), 'receipt:r1');

    await expect(decryptBinary(keyB, encrypted, 'receipt:r1')).rejects.toThrow();
  });

  it('falla al descifrar si el AAD (identificador del ticket) no coincide', async () => {
    const key = await makeKey('clave-hogar-A');
    const encrypted = await encryptBinary(key, new Uint8Array([9, 8, 7]), 'receipt:r1');

    await expect(decryptBinary(key, encrypted, 'receipt:r2')).rejects.toThrow();
  });

  it('falla al descifrar si se manipula cualquier byte del sobre o versión inválida', async () => {
    const key = await makeKey('clave-hogar-A');
    const encrypted = await encryptBinary(key, new Uint8Array([10, 20, 30, 40]), 'receipt:r1');

    const tampered = new Uint8Array(encrypted);
    tampered[tampered.length - 1] ^= 0xff;
    await expect(decryptBinary(key, tampered, 'receipt:r1')).rejects.toThrow();

    const badVersion = new Uint8Array(encrypted);
    badVersion[0] = 0x99;
    await expect(decryptBinary(key, badVersion, 'receipt:r1')).rejects.toThrow(/versión/i);

    await expect(
      decryptBinary(key, new Uint8Array([1, 2, 3]), 'receipt:r1'),
    ).rejects.toThrow(/sobre cifrado/i);
  });

  it('calcula digest SHA-256 hexadecimal estándar', async () => {
    const hash = await sha256Hex(new TextEncoder().encode('abc'));
    expect(hash).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});
