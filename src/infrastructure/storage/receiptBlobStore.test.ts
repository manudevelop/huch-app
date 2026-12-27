import { describe, expect, it } from 'vitest';
import { createMemoryReceiptBlobStore } from './receiptBlobStore';

describe('receiptBlobStore', () => {
  it('guarda, consulta existencia, recupera copia aislada y elimina blobs cifrados por id', async () => {
    const store = createMemoryReceiptBlobStore();
    const original = new Uint8Array([1, 2, 3, 4, 5]);

    await expect(store.has('rec-1')).resolves.toBe(false);
    await expect(store.get('rec-1')).resolves.toBeNull();

    await store.put('rec-1', original);
    // Mutar el buffer de entrada no altera el almacenado
    original[0] = 99;

    await expect(store.has('rec-1')).resolves.toBe(true);
    const loaded = await store.get('rec-1');
    expect(loaded).toEqual(new Uint8Array([1, 2, 3, 4, 5]));

    await store.delete('rec-1');
    await expect(store.has('rec-1')).resolves.toBe(false);
    await expect(store.get('rec-1')).resolves.toBeNull();
  });
});
