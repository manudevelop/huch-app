import { afterEach, describe, expect, it } from 'vitest';
import { createAppServices } from '../../app/appServices';
import { createMemoryKeyVault } from '../../infrastructure/crypto/keyVault';
import { createInMemorySqliteExecutor } from '../../infrastructure/db/sqliteMemory';
import type { SqlExecutor } from '../../infrastructure/db/types';
import { createMemoryReceiptBlobStore } from '../../infrastructure/storage/receiptBlobStore';
import { blobToUint8Array } from '../receipts/imageCompressor';
import { MasterKeyLockedError } from '../receipts/receiptService';
import { createMemoryDriveSessionStore } from '../sync/driveSessionStore';

const FAST_CRYPTO = { masterKeyIterations: 1000, pinIterations: 1000 };

describe('backupService (exportación y restauración local .huchbackup)', () => {
  const openDbs: SqlExecutor[] = [];

  afterEach(async () => {
    while (openDbs.length > 0) {
      const db = openDbs.pop();
      if (db) await db.close();
    }
  });

  async function buildTestEnv(driveConnected = false) {
    const db = await createInMemorySqliteExecutor();
    openDbs.push(db);
    const keyVault = createMemoryKeyVault();
    const blobStore = createMemoryReceiptBlobStore();
    const driveSessionStore = createMemoryDriveSessionStore(
      driveConnected
        ? {
            accessToken: 'tok',
            refreshToken: 'ref',
            expiresAt: Date.now() + 3_600_000,
            folderId: 'folder-old',
            folderName: 'Carpeta Vieja',
            autoSyncOnOnline: true,
            lastSyncedAt: '2027-01-01T08:00:00.000Z',
          }
        : null,
    );

    const services = await createAppServices(db, {
      cryptoConfig: FAST_CRYPTO,
      keyVault,
      blobStore,
      driveSessionStore,
      googleClientId: 'test-client-id',
      compressor: {
        async compress(file) {
          return {
            bytes: await blobToUint8Array(file),
            mimeType: 'image/webp',
            width: 400,
            height: 300,
          };
        },
      },
    });

    return { db, keyVault, blobStore, driveSessionStore, services };
  }

  it('exporta entidades + tickets cifrados y los restaura en una BD vacía preservando PIN, saldos e imagen del ticket', async () => {
    const src = await buildTestEnv();
    const { household, firstMember: ana } =
      await src.services.householdService.setupHousehold({
        householdName: 'Casa Origen',
        currency: 'EUR',
        masterPassphrase: 'clave-origen-2027',
        masterPassphraseConfirm: 'clave-origen-2027',
        firstMemberName: 'Ana',
        firstMemberPin: '1234',
      });
    const acc = await src.services.accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Cuenta Casa',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 100_000,
    });
    const tx = await src.services.transactionService.createTransaction({
      householdId: household.id,
      actorUserId: ana.id,
      type: 'expense',
      accountId: acc.id,
      amountCents: 2500,
      transactionDate: '2027-01-01',
      description: 'Compra semanal',
    });
    const receipt = await src.services.receiptService.attachReceipt({
      transactionId: tx.id,
      actorUserId: ana.id,
      file: new Blob([new Uint8Array([1, 2, 3, 4, 5])], { type: 'image/jpeg' }),
    });

    const exported = await src.services.backupService.exportBackup();
    expect(exported.filename).toMatch(/^huchapp-backup-\d{4}-\d{2}-\d{2}\.huchbackup$/);
    expect(exported.receiptCount).toBe(1);
    expect(exported.bytes.byteLength).toBeGreaterThan(100);

    // Restaurar en un dispositivo completamente vacío
    const dst = await buildTestEnv();
    const summary = await dst.services.backupService.restoreBackup(
      exported.bytes,
      'clave-origen-2027',
    );
    expect(summary.householdId).toBe(household.id);
    expect(summary.restoredReceipts).toBe(1);

    const restoredHousehold = await dst.services.householdService.getHousehold();
    expect(restoredHousehold?.name).toBe('Casa Origen');

    const authAna = await dst.services.memberService.authenticateWithPin(
      ana.id,
      '1234',
    );
    expect(authAna?.name).toBe('Ana');

    const balances = await dst.services.transactionService.getVisibleAccountBalances(
      household.id,
      ana.id,
    );
    expect(balances[acc.id]).toBe(97_500);

    // El ticket se descifra localmente sin necesidad de Drive y queda en local_only
    const decryptedReceipt = await dst.services.receiptService.getReceiptImage(
      receipt.id,
      ana.id,
    );
    expect(Array.from(decryptedReceipt.bytes)).toEqual([1, 2, 3, 4, 5]);
    expect(decryptedReceipt.metadata.localStatus).toBe('local_only');
  });

  it('lanza MasterKeyLockedError al exportar si la clave maestra está bloqueada en KeyVault', async () => {
    const env = await buildTestEnv();
    const { household } = await env.services.householdService.setupHousehold({
      householdName: 'Casa Bloqueada',
      currency: 'EUR',
      masterPassphrase: 'clave-bloqueada-2027',
      masterPassphraseConfirm: 'clave-bloqueada-2027',
      firstMemberName: 'Ana',
      firstMemberPin: '1234',
    });

    await env.keyVault.clearKey(household.id);

    await expect(env.services.backupService.exportBackup()).rejects.toThrow(
      MasterKeyLockedError,
    );
  });

  it('rechaza clave maestra incorrecta o archivo corrupto sin alterar un hogar existente ni su sesión Drive', async () => {
    const src = await buildTestEnv();
    await src.services.householdService.setupHousehold({
      householdName: 'Casa Copia',
      currency: 'EUR',
      masterPassphrase: 'clave-correcta-copia',
      masterPassphraseConfirm: 'clave-correcta-copia',
      firstMemberName: 'Ana',
      firstMemberPin: '1234',
    });
    const backup = await src.services.backupService.exportBackup();

    const target = await buildTestEnv(true);
    const { household: currentHousehold, firstMember: luis } =
      await target.services.householdService.setupHousehold({
        householdName: 'Casa Actual Intacta',
        currency: 'EUR',
        masterPassphrase: 'clave-actual-2027',
        masterPassphraseConfirm: 'clave-actual-2027',
        firstMemberName: 'Luis',
        firstMemberPin: '5678',
      });
    const currentAcc = await target.services.accountService.createAccount({
      householdId: currentHousehold.id,
      creatorUserId: luis.id,
      name: 'Cuenta Intacta',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 50_000,
    });

    // Clave maestra equivocada
    await expect(
      target.services.backupService.restoreBackup(backup.bytes, 'clave-erronea'),
    ).rejects.toThrow(/clave maestra/i);

    // Archivo corrupto
    await expect(
      target.services.backupService.restoreBackup(
        new TextEncoder().encode('no-valido'),
        'clave-correcta-copia',
      ),
    ).rejects.toThrow(/válid|formato|copia/i);

    // El hogar actual, su cuenta y su sesión Drive siguen intactos
    expect((await target.services.householdService.getHousehold())?.name).toBe(
      'Casa Actual Intacta',
    );
    const accounts = await target.services.accountService.listVisibleAccounts(
      currentHousehold.id,
      luis.id,
    );
    expect(accounts.map((a) => a.id)).toEqual([currentAcc.id]);
    expect(target.services.cloudSync.getState().status).toBe('connected');
  });

  it('reemplaza atómicamente un hogar existente al restaurar, limpia blobs/clave antiguos y desconecta Drive', async () => {
    // 1. Generar copia del hogar A
    const envA = await buildTestEnv();
    const { household: hhA, firstMember: ana } =
      await envA.services.householdService.setupHousehold({
        householdName: 'Hogar A Restaurable',
        currency: 'EUR',
        masterPassphrase: 'clave-hogar-a',
        masterPassphraseConfirm: 'clave-hogar-a',
        firstMemberName: 'Ana',
        firstMemberPin: '1234',
      });
    const accA = await envA.services.accountService.createAccount({
      householdId: hhA.id,
      creatorUserId: ana.id,
      name: 'Cuenta A',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 30_000,
    });
    const txA = await envA.services.transactionService.createTransaction({
      householdId: hhA.id,
      actorUserId: ana.id,
      type: 'expense',
      accountId: accA.id,
      amountCents: 1000,
      transactionDate: '2027-01-01',
      description: 'Gasto A',
    });
    const receiptA = await envA.services.receiptService.attachReceipt({
      transactionId: txA.id,
      actorUserId: ana.id,
      file: new Blob([new Uint8Array([9, 8, 7])], { type: 'image/jpeg' }),
    });
    const backupA = await envA.services.backupService.exportBackup();

    // 2. Hogar B activo con su propio ticket y Drive conectado
    const envB = await buildTestEnv(true);
    const { household: hhB, firstMember: luis } =
      await envB.services.householdService.setupHousehold({
        householdName: 'Hogar B Temporal',
        currency: 'USD',
        masterPassphrase: 'clave-hogar-b',
        masterPassphraseConfirm: 'clave-hogar-b',
        firstMemberName: 'Luis',
        firstMemberPin: '9999',
      });
    const accB = await envB.services.accountService.createAccount({
      householdId: hhB.id,
      creatorUserId: luis.id,
      name: 'Cuenta B',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 99_000,
    });
    const txB = await envB.services.transactionService.createTransaction({
      householdId: hhB.id,
      actorUserId: luis.id,
      type: 'expense',
      accountId: accB.id,
      amountCents: 500,
      transactionDate: '2027-01-01',
      description: 'Gasto B',
    });
    const receiptB = await envB.services.receiptService.attachReceipt({
      transactionId: txB.id,
      actorUserId: luis.id,
      file: new Blob([new Uint8Array([1, 1, 1])], { type: 'image/jpeg' }),
    });

    // 3. Restaurar Hogar A sobre Hogar B
    await envB.services.backupService.restoreBackup(backupA.bytes, 'clave-hogar-a');

    // Hogar B desaparece; Hogar A queda activo
    const restored = await envB.services.householdService.getHousehold();
    expect(restored?.id).toBe(hhA.id);
    expect(restored?.name).toBe('Hogar A Restaurable');
    expect(await envB.services.memberService.listActiveMembers()).toHaveLength(1);
    expect((await envB.services.memberService.listActiveMembers())[0].name).toBe('Ana');

    // Blobs antiguos limpiados, blob nuevo disponible, clave antigua eliminada y Drive desconectado
    expect(await envB.blobStore.has(receiptB.id)).toBe(false);
    expect(await envB.blobStore.has(receiptA.id)).toBe(true);
    expect(await envB.keyVault.loadKey(hhB.id)).toBeNull();
    expect(await envB.keyVault.loadKey(hhA.id)).not.toBeNull();
    expect(envB.services.cloudSync.getState().status).toBe('disconnected');
  });
});
