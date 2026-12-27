import { describe, expect, it } from 'vitest';
import { createMemoryStorageProvider } from './storageProvider';

describe('MemoryStorageProvider', () => {
  it('almacena, lista ordenado por prefijo, aísla buffers y elimina rutas', async () => {
    const provider = createMemoryStorageProvider();

    expect(await provider.list('changes/')).toEqual([]);
    expect(await provider.get('manifest.json')).toBeNull();

    const bufB = new Uint8Array([10, 20, 30]);
    const bufA = new Uint8Array([1, 2, 3]);
    await provider.put('changes/200_devB_0001.enc', bufB);
    await provider.put('changes/100_devA_0001.enc', bufA);
    await provider.put('snapshots/150_devA.enc', new Uint8Array([9]));
    await provider.put('manifest.json', new Uint8Array([123, 125]), 'application/json');

    // Mutar el buffer de entrada no altera el contenido almacenado
    bufA[0] = 99;
    const fetchedA = await provider.get('changes/100_devA_0001.enc');
    expect(fetchedA).toEqual(new Uint8Array([1, 2, 3]));

    // Mutar el buffer devuelto tampoco corrompe el almacén
    fetchedA![0] = 77;
    expect(await provider.get('changes/100_devA_0001.enc')).toEqual(
      new Uint8Array([1, 2, 3]),
    );

    // Listado ordenado lexicográficamente por prefijo
    expect(await provider.list('changes/')).toEqual([
      'changes/100_devA_0001.enc',
      'changes/200_devB_0001.enc',
    ]);
    expect(await provider.list('snapshots/')).toEqual(['snapshots/150_devA.enc']);
    expect(await provider.list('')).toEqual([
      'changes/100_devA_0001.enc',
      'changes/200_devB_0001.enc',
      'manifest.json',
      'snapshots/150_devA.enc',
    ]);

    await provider.delete('changes/100_devA_0001.enc');
    expect(await provider.get('changes/100_devA_0001.enc')).toBeNull();
    expect(await provider.list('changes/')).toEqual(['changes/200_devB_0001.enc']);
  });
});
