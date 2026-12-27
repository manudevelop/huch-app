import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppServices } from '../../app/appServices';
import { blobToUint8Array } from '../receipts/imageCompressor';
import { createMemoryKeyVault } from '../../infrastructure/crypto/keyVault';
import { createInMemorySqliteExecutor } from '../../infrastructure/db/sqliteMemory';
import type { SqlExecutor } from '../../infrastructure/db/types';
import { createMemoryReceiptBlobStore } from '../../infrastructure/storage/receiptBlobStore';
import { createMemoryStorageProvider } from '../../infrastructure/storage/storageProvider';
import { createCloudSyncController } from './cloudSyncController';
import { createDriveAuthClient } from './driveAuthClient';
import {
  createMemoryDriveSessionStore,
  createMemoryPendingOAuthStore,
} from './driveSessionStore';

const FAST_CRYPTO = { masterKeyIterations: 1000, pinIterations: 1000 };

describe('CloudSyncController', () => {
  const openDbs: SqlExecutor[] = [];

  afterEach(async () => {
    while (openDbs.length > 0) {
      const db = openDbs.pop();
      if (db) await db.close();
    }
  });

  it('gestiona conexión, carpeta compartida, syncNow, tickets diferidos, hidratación de 2.º dispositivo, autoSyncOnOnline y desconexión sin pérdida local', async () => {
    const sharedCloud = createMemoryStorageProvider();

    // Dispositivo A
    const dbA = await createInMemorySqliteExecutor();
    openDbs.push(dbA);
    const keyVaultA = createMemoryKeyVault();
    const blobStoreA = createMemoryReceiptBlobStore();
    const sessionStoreA = createMemoryDriveSessionStore({
      accessToken: 'tok-a',
      refreshToken: 'ref-a',
      expiresAt: Date.now() + 3_600_000,
      folderId: null,
      folderName: null,
      autoSyncOnOnline: true,
      lastSyncedAt: null,
    });

    const svcA = await createAppServices(dbA, {
      cryptoConfig: FAST_CRYPTO,
      keyVault: keyVaultA,
      blobStore: blobStoreA,
      compressor: {
        async compress(file) {
          return {
            bytes: await blobToUint8Array(file),
            mimeType: 'image/webp',
            width: 300,
            height: 200,
          };
        },
      },
    });

    const controllerA = createCloudSyncController({
      db: dbA,
      blobStore: blobStoreA,
      keyVault: keyVaultA,
      getMasterKey: () => svcA.householdService.getMasterKey(),
      sessionStore: sessionStoreA,
      authClient: createDriveAuthClient({
        clientId: 'cid',
        sessionStore: sessionStoreA,
        pendingStore: createMemoryPendingOAuthStore(),
      }),
      storageProviderFactory: () => sharedCloud,
      createFolderImpl: vi.fn().mockResolvedValue({
        folderId: 'drive-folder-1',
        folderName: 'HuchApp Casa',
      }),
    });

    expect(controllerA.getState().status).toBe('oauth_connected_no_folder');

    const { household, firstMember: ana } =
      await svcA.householdService.setupHousehold({
        householdName: 'Casa Drive',
        currency: 'EUR',
        masterPassphrase: 'clave-drive-2027',
        masterPassphraseConfirm: 'clave-drive-2027',
        firstMemberName: 'Ana',
        firstMemberPin: '1234',
      });
    const acc = await svcA.accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Cuenta Casa',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 20_000,
    });
    const tx = await svcA.transactionService.createTransaction({
      householdId: household.id,
      actorUserId: ana.id,
      type: 'expense',
      accountId: acc.id,
      amountCents: 2500,
      transactionDate: '2027-01-20',
      description: 'Panadería',
    });
    const rawImg = new Uint8Array([7, 8, 9, 10]);
    const rec = await svcA.receiptService.attachReceipt({
      transactionId: tx.id,
      actorUserId: ana.id,
      file: new Blob([rawImg], { type: 'image/jpeg' }),
    });

    // Crear carpeta en Drive y sincronizar
    const connectedState = await controllerA.createHouseholdFolder('HuchApp Casa');
    expect(connectedState.status).toBe('connected');
    expect(connectedState.folderId).toBe('drive-folder-1');

    const summary = await controllerA.syncNow();
    expect(summary.pushedOps).toBeGreaterThan(0);
    expect(summary.uploadedReceipts).toBe(1);
    expect(controllerA.getState().lastSyncedAt).toBeTruthy();

    // Toggle autosync
    expect(controllerA.setAutoSyncOnOnline(false).autoSyncOnOnline).toBe(false);
    expect(controllerA.setAutoSyncOnOnline(true).autoSyncOnOnline).toBe(true);

    // Dispositivo B vincula carpeta pegando URL completa de Drive e hidrata
    const dbB = await createInMemorySqliteExecutor();
    openDbs.push(dbB);
    const keyVaultB = createMemoryKeyVault();
    const blobStoreB = createMemoryReceiptBlobStore();
    const sessionStoreB = createMemoryDriveSessionStore({
      accessToken: 'tok-b',
      refreshToken: 'ref-b',
      expiresAt: Date.now() + 3_600_000,
      folderId: null,
      folderName: null,
      autoSyncOnOnline: true,
      lastSyncedAt: null,
    });
    const svcB = await createAppServices(dbB, {
      cryptoConfig: FAST_CRYPTO,
      keyVault: keyVaultB,
      blobStore: blobStoreB,
      driveSessionStore: sessionStoreB,
      driveStorageProviderFactory: () => sharedCloud,
    });

    const linkedState = svcB.cloudSync.linkHouseholdFolder(
      'https://drive.google.com/drive/folders/drive-folder-1?usp=sharing',
    );
    expect(linkedState.status).toBe('connected');
    expect(linkedState.folderId).toBe('drive-folder-1');

    await expect(
      svcB.cloudSync.hydrateExistingHousehold('clave-incorrecta'),
    ).rejects.toThrow(/clave maestra/i);

    await svcB.cloudSync.hydrateExistingHousehold('clave-drive-2027');
    expect((await svcB.householdService.getHousehold())?.name).toBe('Casa Drive');

    // Descarga diferida de ticket a través de ReceiptService conectado dinámicamente a cloudSync
    const downloaded = await svcB.receiptService.getReceiptImage(rec.id, ana.id);
    expect(downloaded.bytes).toEqual(rawImg);

    // Desconectar Drive en A preserva intactos los datos locales en SQLite
    const disconnected = controllerA.disconnect();
    expect(disconnected.status).toBe('disconnected');
    expect(disconnected.folderId).toBeNull();
    expect((await svcA.householdService.getHousehold())?.name).toBe('Casa Drive');
  });
});
