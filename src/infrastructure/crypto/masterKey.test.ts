import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MASTER_KEY_ITERATIONS,
  createMasterKeyCheck,
  deriveMasterKey,
  verifyMasterKey,
} from './masterKey';

const TEST_ITERATIONS = 1000;

describe('masterKey (Web Crypto PBKDF2 + AES-256-GCM)', () => {
  it('usa 210000 iteraciones PBKDF2 por defecto en producción', () => {
    expect(DEFAULT_MASTER_KEY_ITERATIONS).toBe(210_000);
  });

  it('genera un testigo cifrado con sal e IV únicos sin almacenar la clave en texto plano', async () => {
    const passphrase = 'mi-clave-maestra-segura';
    const checkA = await createMasterKeyCheck(passphrase, { iterations: TEST_ITERATIONS });
    const checkB = await createMasterKeyCheck(passphrase, { iterations: TEST_ITERATIONS });

    expect(checkA.iterations).toBe(TEST_ITERATIONS);
    expect(checkA.salt).toBeTruthy();
    expect(checkA.iv).toBeTruthy();
    expect(checkA.ciphertext).toBeTruthy();
    expect(checkA.salt).not.toBe(checkB.salt);
    expect(checkA.iv).not.toBe(checkB.iv);
    expect(checkA.ciphertext).not.toBe(checkB.ciphertext);
    expect(checkA.ciphertext).not.toContain(passphrase);
  });

  it('verifica correctamente una frase maestra coincidente y rechaza una distinta', async () => {
    const check = await createMasterKeyCheck('casa-ruiz-2026', {
      iterations: TEST_ITERATIONS,
    });

    await expect(verifyMasterKey('casa-ruiz-2026', check)).resolves.toBe(true);
    await expect(verifyMasterKey('otra-clave-distinta', check)).resolves.toBe(false);
    await expect(verifyMasterKey('', check)).resolves.toBe(false);
  });

  it('deriva una clave simétrica AES-GCM de 256 bits reutilizable para cifrado futuro', async () => {
    const check = await createMasterKeyCheck('clave-para-drive', {
      iterations: TEST_ITERATIONS,
    });
    const key = await deriveMasterKey('clave-para-drive', check.salt, check.iterations);

    expect(key.type).toBe('secret');
    expect(key.algorithm).toMatchObject({ name: 'AES-GCM', length: 256 });
  });
});
