import { afterEach, describe, expect, it } from 'vitest';
import { createMemoryKeyVault } from '../../infrastructure/crypto/keyVault';
import { runMigrations } from '../../infrastructure/db/migrations';
import { createInMemorySqliteExecutor } from '../../infrastructure/db/sqliteMemory';
import type { SqlExecutor } from '../../infrastructure/db/types';
import { createMemoryReceiptBlobStore } from '../../infrastructure/storage/receiptBlobStore';
import { createAccountService } from '../accounts/accountService';
import { createMemberService } from '../auth/memberService';
import { createHouseholdService } from '../household/householdService';
import { createTransactionService } from '../transactions/transactionService';
import {
  blobToUint8Array,
  type ImageCompressor,
} from './imageCompressor';
import {
  MasterKeyLockedError,
  createReceiptService,
} from './receiptService';

const FAST_CRYPTO = { masterKeyIterations: 1000, pinIterations: 1000 };

function createStubCompressor(bytesFactory?: (file: Blob) => Uint8Array): ImageCompressor {
  return {
    async compress(file: Blob) {
      if (!file.type.startsWith('image/')) {
        throw new Error('Solo se permiten archivos de imagen para el ticket.');
      }
      const bytes = bytesFactory
        ? bytesFactory(file)
        : await blobToUint8Array(file);
      return {
        bytes,
        mimeType: 'image/webp',
        width: 800,
        height: 600,
      };
    },
  };
}

describe('receiptService', () => {
  let db: SqlExecutor | null = null;

  afterEach(async () => {
    if (db) {
      await db.close();
      db = null;
    }
  });

  async function setupFixture() {
    db = await createInMemorySqliteExecutor();
    await runMigrations(db);
    const keyVault = createMemoryKeyVault();
    const blobStore = createMemoryReceiptBlobStore();
    const householdService = createHouseholdService(db, FAST_CRYPTO, keyVault);
    const memberService = createMemberService(db, { pinIterations: 1000 });
    const accountService = createAccountService(db);
    const transactionService = createTransactionService(db, blobStore);
    const receiptService = createReceiptService({
      db,
      blobStore,
      compressor: createStubCompressor(),
      getMasterKey: () => householdService.getMasterKey(),
    });

    const { household, firstMember: ana } = await householdService.setupHousehold({
      householdName: 'Casa Ruiz',
      currency: 'EUR',
      masterPassphrase: 'clave-hogar-super-segura',
      masterPassphraseConfirm: 'clave-hogar-super-segura',
      firstMemberName: 'Ana',
      firstMemberPin: '1234',
    });

    const luis = await memberService.addMember({
      householdId: household.id,
      name: 'Luis',
      pin: '5678',
    });

    const sharedAccount = await accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Cuenta Casa',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 0,
    });

    const anaPersonal = await accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Ahorro Ana',
      type: 'savings',
      visibility: 'personal',
      initialBalanceCents: 0,
    });

    const sharedTx = await transactionService.createTransaction({
      householdId: household.id,
      actorUserId: ana.id,
      type: 'expense',
      accountId: sharedAccount.id,
      amountCents: 2550,
      transactionDate: '2026-12-27',
      description: 'Farmacia',
    });

    const personalTx = await transactionService.createTransaction({
      householdId: household.id,
      actorUserId: ana.id,
      type: 'expense',
      accountId: anaPersonal.id,
      amountCents: 1800,
      transactionDate: '2026-12-27',
      description: 'Regalo secreto',
    });

    const mixedTransfer = await transactionService.createTransaction({
      householdId: household.id,
      actorUserId: ana.id,
      type: 'transfer',
      accountId: anaPersonal.id,
      counterpartAccountId: sharedAccount.id,
      amountCents: 10_000,
      transactionDate: '2026-12-27',
      description: 'Aporte casa',
    });

    return {
      db,
      keyVault,
      blobStore,
      household,
      ana,
      luis,
      sharedTx,
      personalTx,
      mixedTransfer,
      householdService,
      transactionService,
      receiptService,
    };
  }

  it('cifra localmente el ticket en ReceiptBlobStore, guarda solo metadatos en SQLite y descifra de forma íntegra', async () => {
    const f = await setupFixture();
    const rawImageBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 99, 88, 77, 66]);
    const file = new Blob([rawImageBytes], { type: 'image/jpeg' });

    const meta = await f.receiptService.attachReceipt({
      transactionId: f.sharedTx.id,
      actorUserId: f.ana.id,
      file,
    });

    expect(meta.transactionId).toBe(f.sharedTx.id);
    expect(meta.mimeType).toBe('image/webp');
    expect(meta.byteSize).toBe(rawImageBytes.byteLength);
    expect(meta.encryptedByteSize).toBeGreaterThan(rawImageBytes.byteLength);
    expect(meta.width).toBe(800);
    expect(meta.height).toBe(600);
    expect(meta.localStatus).toBe('local_only');
    expect(meta.revision).toBe(1);
    expect(meta.sha256).toHaveLength(64);

    // El blob almacenado es texto cifrado (distinto de los bytes de la imagen)
    const storedEncrypted = await f.blobStore.get(meta.id);
    expect(storedEncrypted).not.toBeNull();
    expect(storedEncrypted!.byteLength).toBe(meta.encryptedByteSize);
    expect(storedEncrypted).not.toEqual(rawImageBytes);

    // Otro miembro del hogar (Luis) puede ver el ticket de la cuenta compartida
    const decrypted = await f.receiptService.getReceiptImage(meta.id, f.luis.id);
    expect(decrypted.metadata.id).toBe(meta.id);
    expect(decrypted.bytes).toEqual(rawImageBytes);
  });

  it('reemplaza un ticket generando nuevo UUID, marcando el anterior como is_deleted=1 y limpiando su blob', async () => {
    const f = await setupFixture();
    const img1 = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/jpeg' });
    const img2 = new Blob([new Uint8Array([5, 6, 7, 8, 9])], { type: 'image/png' });

    const first = await f.receiptService.attachReceipt({
      transactionId: f.sharedTx.id,
      actorUserId: f.ana.id,
      file: img1,
    });
    const second = await f.receiptService.attachReceipt({
      transactionId: f.sharedTx.id,
      actorUserId: f.luis.id,
      file: img2,
    });

    expect(second.id).not.toBe(first.id);
    await expect(f.blobStore.has(first.id)).resolves.toBe(false);
    await expect(f.blobStore.has(second.id)).resolves.toBe(true);

    const rows = await f.db.query<{ id: string; is_deleted: number; revision: number }>(
      'SELECT id, is_deleted, revision FROM receipts WHERE transaction_id = ? ORDER BY created_at',
      [f.sharedTx.id],
    );
    const oldRow = rows.find((r) => r.id === first.id);
    const newRow = rows.find((r) => r.id === second.id);
    expect(oldRow).toEqual({ id: first.id, is_deleted: 1, revision: 2 });
    expect(newRow).toEqual({ id: second.id, is_deleted: 0, revision: 1 });

    const decrypted = await f.receiptService.getReceiptImage(second.id, f.ana.id);
    expect(decrypted.bytes).toEqual(new Uint8Array([5, 6, 7, 8, 9]));
  });

  it('elimina lógicamente un ticket limpiando su blob sin alterar el movimiento', async () => {
    const f = await setupFixture();
    const meta = await f.receiptService.attachReceipt({
      transactionId: f.sharedTx.id,
      actorUserId: f.ana.id,
      file: new Blob([new Uint8Array([11, 22, 33])], { type: 'image/jpeg' }),
    });

    await f.receiptService.deleteReceipt(meta.id, f.ana.id);

    await expect(f.blobStore.has(meta.id)).resolves.toBe(false);
    const rows = await f.db.query<{ is_deleted: number; revision: number }>(
      'SELECT is_deleted, revision FROM receipts WHERE id = ?',
      [meta.id],
    );
    expect(rows).toEqual([{ is_deleted: 1, revision: 2 }]);

    // El movimiento sigue activo sin ticket
    const txs = await f.transactionService.listVisibleTransactions(
      f.household.id,
      f.ana.id,
    );
    const tx = txs.find((t) => t.id === f.sharedTx.id);
    expect(tx?.receiptId).toBeNull();
  });

  it('lanza MasterKeyLockedError cuando la clave maestra no está en KeyVault y error claro si falta el blob local', async () => {
    const f = await setupFixture();
    const meta = await f.receiptService.attachReceipt({
      transactionId: f.sharedTx.id,
      actorUserId: f.ana.id,
      file: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }),
    });

    await f.keyVault.clearKey(f.household.id);

    await expect(
      f.receiptService.attachReceipt({
        transactionId: f.sharedTx.id,
        actorUserId: f.ana.id,
        file: new Blob([new Uint8Array([4, 5, 6])], { type: 'image/jpeg' }),
      }),
    ).rejects.toBeInstanceOf(MasterKeyLockedError);

    await expect(
      f.receiptService.getReceiptImage(meta.id, f.ana.id),
    ).rejects.toBeInstanceOf(MasterKeyLockedError);

    // Desbloquear clave de nuevo, pero borrar blob local
    await f.householdService.unlockMasterKey('clave-hogar-super-segura');
    await f.blobStore.delete(meta.id);

    await expect(
      f.receiptService.getReceiptImage(meta.id, f.ana.id),
    ).rejects.toThrow(/no está disponible localmente/i);
  });

  it('aplica privacidad estricta: oculta tickets de cuentas personales ajenas y solo permite lectura en transferencias mixtas', async () => {
    const f = await setupFixture();
    const personalReceipt = await f.receiptService.attachReceipt({
      transactionId: f.personalTx.id,
      actorUserId: f.ana.id,
      file: new Blob([new Uint8Array([1, 3, 5, 7])], { type: 'image/jpeg' }),
    });

    // Luis no puede ver, reemplazar ni borrar el ticket de la cuenta personal de Ana
    await expect(
      f.receiptService.getReceiptImage(personalReceipt.id, f.luis.id),
    ).rejects.toThrow(/no existe o no tienes acceso/i);
    await expect(
      f.receiptService.attachReceipt({
        transactionId: f.personalTx.id,
        actorUserId: f.luis.id,
        file: new Blob([new Uint8Array([2, 4, 6])], { type: 'image/jpeg' }),
      }),
    ).rejects.toThrow(/no existe o no tienes acceso/i);
    await expect(
      f.receiptService.deleteReceipt(personalReceipt.id, f.luis.id),
    ).rejects.toThrow(/no existe o no tienes acceso/i);

    // Transferencia mixta (Ahorro Ana -> Cuenta Casa): Ana adjunta ticket
    const mixedReceipt = await f.receiptService.attachReceipt({
      transactionId: f.mixedTransfer.id,
      actorUserId: f.ana.id,
      file: new Blob([new Uint8Array([9, 8, 7, 6])], { type: 'image/jpeg' }),
    });

    // Luis SÍ puede ver el ticket de la transferencia visible en Cuenta Casa
    const seenByLuis = await f.receiptService.getReceiptImage(mixedReceipt.id, f.luis.id);
    expect(seenByLuis.bytes).toEqual(new Uint8Array([9, 8, 7, 6]));

    // Pero Luis NO puede reemplazar ni eliminar el ticket de la transferencia mixta
    await expect(
      f.receiptService.attachReceipt({
        transactionId: f.mixedTransfer.id,
        actorUserId: f.luis.id,
        file: new Blob([new Uint8Array([4, 4, 4])], { type: 'image/jpeg' }),
      }),
    ).rejects.toThrow(/no existe o no tienes acceso/i);
    await expect(
      f.receiptService.deleteReceipt(mixedReceipt.id, f.luis.id),
    ).rejects.toThrow(/no existe o no tienes acceso/i);
  });

  it('descarga bajo demanda un ticket pending_download, verifica SHA-256/AAD, lo guarda en caché local y actualiza local_status a synced', async () => {
    const f = await setupFixture();
    const rawBytes = new Uint8Array([44, 55, 66, 77, 88]);
    const meta = await f.receiptService.attachReceipt({
      transactionId: f.sharedTx.id,
      actorUserId: f.ana.id,
      file: new Blob([rawBytes], { type: 'image/jpeg' }),
    });

    // Simular blob remoto cifrado y dispositivo sin caché local (pending_download)
    const remoteEncrypted = (await f.blobStore.get(meta.id))!;
    await f.blobStore.delete(meta.id);
    await f.db.exec(
      "UPDATE receipts SET local_status = 'pending_download' WHERE id = ?",
      [meta.id],
    );

    const lazyService = createReceiptService({
      db: f.db,
      blobStore: f.blobStore,
      compressor: createStubCompressor(),
      getMasterKey: () => f.householdService.getMasterKey(),
      downloadReceiptBlob: async (id) => (id === meta.id ? remoteEncrypted : null),
    });

    const decrypted = await lazyService.getReceiptImage(meta.id, f.luis.id);
    expect(decrypted.bytes).toEqual(rawBytes);
    expect(decrypted.metadata.localStatus).toBe('synced');
    expect(await f.blobStore.has(meta.id)).toBe(true);

    // local_status actualizado a synced sin incrementar revision
    const rows = await f.db.query<{ local_status: string; revision: number }>(
      'SELECT local_status, revision FROM receipts WHERE id = ?',
      [meta.id],
    );
    expect(rows).toEqual([{ local_status: 'synced', revision: 1 }]);
  });
});
