import { describe, expect, it } from 'vitest';
import { toBase64 } from './encoding';
import { createMemoryKeyVault } from './keyVault';
import { deriveMasterKey } from './masterKey';

describe('keyVault', () => {
  it('almacena, recupera y elimina una CryptoKey no exportable por householdId', async () => {
    const vault = createMemoryKeyVault();
    const key = await deriveMasterKey('clave-secreta-123', toBase64(new Uint8Array(16).fill(3)), 1000);

    expect(key.extractable).toBe(false);
    await expect(vault.loadKey('hh-1')).resolves.toBeNull();

    await vault.saveKey('hh-1', key);
    const loaded = await vault.loadKey('hh-1');
    expect(loaded).toBe(key);
    expect(loaded?.extractable).toBe(false);

    await expect(vault.loadKey('hh-otro')).resolves.toBeNull();

    await vault.clearKey('hh-1');
    await expect(vault.loadKey('hh-1')).resolves.toBeNull();
  });
});
