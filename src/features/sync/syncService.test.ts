import { afterEach, describe, expect, it } from 'vitest';
import { createAppServices, type AppServices } from '../../app/appServices';
import { blobToUint8Array } from '../receipts/imageCompressor';
import { MasterKeyLockedError } from '../receipts/receiptService';
import { createMemoryKeyVault, type KeyVault } from '../../infrastructure/crypto/keyVault';
import { createInMemorySqliteExecutor } from '../../infrastructure/db/sqliteMemory';
import type { SqlExecutor } from '../../infrastructure/db/types';
import {
  createMemoryReceiptBlobStore,
  type ReceiptBlobStore,
} from '../../infrastructure/storage/receiptBlobStore';
import {
  createMemoryStorageProvider,
  type StorageProvider,
} from '../../infrastructure/storage/storageProvider';
import { createSyncService, type SyncService } from './syncService';

const FAST_CRYPTO = { masterKeyIterations: 1000, pinIterations: 1000 };

interface DeviceFixture {
  db: SqlExecutor;
  keyVault: KeyVault;
  blobStore: ReceiptBlobStore;
  services: AppServices;
  syncService: SyncService;
}

describe('syncService (multi-dispositivo)', () => {
  const openDbs: SqlExecutor[] = [];

  afterEach(async () => {
    while (openDbs.length > 0) {
      const db = openDbs.pop();
      if (db) {
        await db.close();
      }
    }
  });

  async function createDevice(
    storageProvider: StorageProvider,
    options: { snapshotThreshold?: number } = {},
  ): Promise<DeviceFixture> {
    const db = await createInMemorySqliteExecutor();
    openDbs.push(db);
    const keyVault = createMemoryKeyVault();
    const blobStore = createMemoryReceiptBlobStore();
    const services = await createAppServices(db, {
      cryptoConfig: FAST_CRYPTO,
      keyVault,
      blobStore,
      storageProvider,
      compressor: {
        async compress(file) {
          return {
            bytes: await blobToUint8Array(file),
            mimeType: 'image/webp',
            width: 640,
            height: 480,
          };
        },
      },
    });
    const syncService = createSyncService({
      db,
      storageProvider,
      blobStore,
      keyVault,
      getMasterKey: () => services.householdService.getMasterKey(),
      snapshotThreshold: options.snapshotThreshold,
    });
    return { db, keyVault, blobStore, services, syncService };
  }

  it('hidrata un segundo dispositivo desde snapshot + deltas, consolida cambios offline de ambos y mantiene cifrado E2E', async () => {
    const cloud = createMemoryStorageProvider();
    const devA = await createDevice(cloud, { snapshotThreshold: 2 });
    const devB = await createDevice(cloud, { snapshotThreshold: 2 });

    // 1. Dispositivo A configura hogar con Ana y Luis, categorías, cuenta compartida y cuenta personal
    const { household, firstMember: ana } =
      await devA.services.householdService.setupHousehold({
        householdName: 'Casa Familia',
        currency: 'EUR',
        masterPassphrase: 'clave-hogar-secreta',
        masterPassphraseConfirm: 'clave-hogar-secreta',
        firstMemberName: 'Ana',
        firstMemberPin: '1234',
      });
    const luis = await devA.services.memberService.addMember({
      householdId: household.id,
      name: 'Luis',
      pin: '5678',
    });
    await devA.services.categoryService.ensureDefaultCategories(household.id);
    const sharedAcc = await devA.services.accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Cuenta Casa',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 100_000,
    });
    const anaPersonalAcc = await devA.services.accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Ahorro Secreto Ana',
      type: 'savings',
      visibility: 'personal',
      initialBalanceCents: 50_000,
    });

    // Sync 1 de A: publica delta inicial, snapshot inicial y manifest.json
    const firstSync = await devA.syncService.syncNow();
    expect(firstSync.pushedOps).toBeGreaterThan(0);
    expect(firstSync.snapshotWritten).toBe(true);
    expect(firstSync.openConflicts).toBe(0);

    // Verificar cifrado E2E en todo el almacenamiento remoto (cero datos en claro)
    const allPaths = await cloud.list('');
    expect(allPaths).toContain('manifest.json');
    expect(allPaths.some((p) => p.startsWith('changes/'))).toBe(true);
    expect(allPaths.some((p) => p.startsWith('snapshots/'))).toBe(true);

    const decoder = new TextDecoder();
    for (const path of allPaths) {
      const bytes = (await cloud.get(path))!;
      const rawText = decoder.decode(bytes);
      expect(rawText).not.toContain('Casa Familia');
      expect(rawText).not.toContain('Ahorro Secreto Ana');
      expect(rawText).not.toContain('Cuenta Casa');
      expect(rawText).not.toContain('Ana');
      expect(rawText).not.toContain('Luis');
    }

    // Idempotencia: re-sincronizar sin cambios no publica deltas nuevos
    const changesBefore = (await cloud.list('changes/')).length;
    const noopSync = await devA.syncService.syncNow();
    expect(noopSync.pushedOps).toBe(0);
    expect(noopSync.pulledDeltas).toBe(0);
    expect((await cloud.list('changes/')).length).toBe(changesBefore);

    // 2. Dispositivo B rechaza clave maestra incorrecta dejando su SQLite vacío
    await expect(
      devB.syncService.hydrateFromRemote('clave-equivocada'),
    ).rejects.toThrow(/clave maestra/i);
    expect(await devB.services.householdService.getHousehold()).toBeNull();

    // 3. Dispositivo B hidrata correctamente con la clave maestra válida y Luis entra por PIN
    await devB.syncService.hydrateFromRemote('clave-hogar-secreta');
    const authLuis = await devB.services.memberService.authenticateWithPin(
      luis.id,
      '5678',
    );
    expect(authLuis?.name).toBe('Luis');
    expect(await devB.services.householdService.hasUnlockedMasterKey()).toBe(true);

    // 4. Ambos dispositivos trabajan OFFLINE en entidades distintas
    const catsA = await devA.services.categoryService.listCategories(household.id);
    const casaCat = catsA.find((c) => c.name === 'Casa' && c.parentId === null)!;
    const luzCat = catsA.find((c) => c.name === 'Electricidad')!;

    // A crea un gasto, una planificación y un presupuesto
    await devA.services.transactionService.createTransaction({
      householdId: household.id,
      actorUserId: ana.id,
      type: 'expense',
      accountId: sharedAcc.id,
      amountCents: 6500,
      categoryId: luzCat.id,
      transactionDate: '2027-01-10',
      description: 'Factura luz enero',
    });
    await devA.services.scheduledService.createRule({
      householdId: household.id,
      actorUserId: ana.id,
      type: 'expense',
      accountId: sharedAcc.id,
      categoryId: luzCat.id,
      name: 'Alquiler mensual',
      expectedAmountCents: 80_000,
      recurrence: 'monthly',
      startDate: '2027-02-01',
    });
    await devA.services.budgetService.createBudget({
      householdId: household.id,
      actorUserId: ana.id,
      name: 'Presupuesto Casa',
      limitCents: 100_000,
      periodType: 'monthly',
      startDate: '2027-01-01',
      accountIds: [sharedAcc.id],
      categoryIds: [casaCat.id],
    });

    // B crea una categoría nueva, una cuenta nueva y un gasto en Cuenta Casa
    const mascotasCat = await devB.services.categoryService.createCategory({
      householdId: household.id,
      name: 'Mascotas',
      kind: 'expense',
      parentId: null,
    });
    const luisAcc = await devB.services.accountService.createAccount({
      householdId: household.id,
      creatorUserId: luis.id,
      name: 'Cartera Luis',
      type: 'cash',
      visibility: 'personal',
      initialBalanceCents: 10_000,
    });
    await devB.services.transactionService.createTransaction({
      householdId: household.id,
      actorUserId: luis.id,
      type: 'expense',
      accountId: sharedAcc.id,
      amountCents: 3500,
      categoryId: mascotasCat.id,
      transactionDate: '2027-01-12',
      description: 'Pienso perro',
    });

    // 5. Ambos sincronizan (A -> B -> A) y convergen exactamente
    await devA.syncService.syncNow();
    await devB.syncService.syncNow();
    await devA.syncService.syncNow();

    // Saldo Cuenta Casa en ambos: 100.000 - 6.500 - 3.500 = 90.000
    const balancesA = await devA.services.transactionService.getVisibleAccountBalances(
      household.id,
      ana.id,
    );
    const balancesB = await devB.services.transactionService.getVisibleAccountBalances(
      household.id,
      luis.id,
    );
    expect(balancesA[sharedAcc.id]).toBe(90_000);
    expect(balancesB[sharedAcc.id]).toBe(90_000);
    // Privacidad intacta tras sincronizar: Luis no ve cuenta de Ana y Ana no ve cuenta de Luis
    expect(balancesB[anaPersonalAcc.id]).toBeUndefined();
    expect(balancesA[luisAcc.id]).toBeUndefined();

    // Presupuesto y planificación creados por A son visibles para Luis en B
    const budgetsB = await devB.services.budgetService.listVisibleBudgets(
      household.id,
      luis.id,
      { referenceDate: '2027-01-15' },
    );
    expect(budgetsB).toHaveLength(1);
    expect(budgetsB[0].spentCents).toBe(6500);

    const rulesB = await devB.services.scheduledService.listVisibleRules(
      household.id,
      luis.id,
    );
    expect(rulesB.map((r) => r.name)).toEqual(['Alquiler mensual']);

    // Categoría creada por B es visible en A
    const catsAAfter = await devA.services.categoryService.listCategories(household.id);
    expect(catsAAfter.some((c) => c.name === 'Mascotas')).toBe(true);

    // Se generó un nuevo snapshot periódico al alcanzar snapshotThreshold=2
    const snapshots = await cloud.list('snapshots/');
    expect(snapshots.length).toBeGreaterThanOrEqual(2);
  });

  it('lanza MasterKeyLockedError si se intenta sincronizar con la clave maestra bloqueada y rechaza deltas manipulados', async () => {
    const cloud = createMemoryStorageProvider();
    const devA = await createDevice(cloud);
    const devB = await createDevice(cloud);

    const { household, firstMember: ana } =
      await devA.services.householdService.setupHousehold({
        householdName: 'Casa Seguridad',
        currency: 'EUR',
        masterPassphrase: 'clave-segura-99',
        masterPassphraseConfirm: 'clave-segura-99',
        firstMemberName: 'Ana',
        firstMemberPin: '1234',
      });
    await devA.syncService.syncNow();
    await devB.syncService.hydrateFromRemote('clave-segura-99');

    // Bloquear clave maestra en A
    await devA.keyVault.clearKey(household.id);
    await expect(devA.syncService.syncNow()).rejects.toBeInstanceOf(
      MasterKeyLockedError,
    );

    // Desbloquear clave, hacer un cambio y manipular el delta en la nube -> B rechaza sin corromper su BD
    await devA.services.householdService.unlockMasterKey('clave-segura-99');
    await devA.services.accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Cuenta Manipulada',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 1000,
    });
    await devA.syncService.syncNow();

    const deltas = await cloud.list('changes/');
    const lastDelta = deltas[deltas.length - 1];
    const bytes = (await cloud.get(lastDelta))!;
    bytes[bytes.length - 1] ^= 0xaa;
    await cloud.put(lastDelta, bytes);

    await expect(devB.syncService.syncNow()).rejects.toThrow();
    const accountsB = await devB.services.accountService.listVisibleAccounts(
      household.id,
      ana.id,
    );
    expect(accountsB).toHaveLength(0);
  });

  it('sincroniza tickets de forma diferida (local_only -> synced, pending_download en B, descarga bajo demanda y borrado local al recibir baja)', async () => {
    const cloud = createMemoryStorageProvider();
    const devA = await createDevice(cloud);
    const devB = await createDevice(cloud);

    const { household, firstMember: ana } =
      await devA.services.householdService.setupHousehold({
        householdName: 'Casa Tickets',
        currency: 'EUR',
        masterPassphrase: 'clave-tickets-2027',
        masterPassphraseConfirm: 'clave-tickets-2027',
        firstMemberName: 'Ana',
        firstMemberPin: '1234',
      });
    const luis = await devA.services.memberService.addMember({
      householdId: household.id,
      name: 'Luis',
      pin: '5678',
    });
    const sharedAcc = await devA.services.accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Cuenta Casa',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 50_000,
    });
    await devA.syncService.syncNow();
    await devB.syncService.hydrateFromRemote('clave-tickets-2027');

    // A registra gasto con ticket
    const tx = await devA.services.transactionService.createTransaction({
      householdId: household.id,
      actorUserId: ana.id,
      type: 'expense',
      accountId: sharedAcc.id,
      amountCents: 3450,
      transactionDate: '2027-01-15',
      description: 'Compra super',
    });
    const rawImg = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const receipt = await devA.services.receiptService.attachReceipt({
      transactionId: tx.id,
      actorUserId: ana.id,
      file: new Blob([rawImg], { type: 'image/jpeg' }),
    });
    expect(receipt.localStatus).toBe('local_only');

    // A sincroniza -> sube receipts/<id>.enc cifrado y pasa a synced
    const syncA = await devA.syncService.syncNow();
    expect(syncA.uploadedReceipts).toBe(1);
    const remoteReceiptBytes = await cloud.get(`receipts/${receipt.id}.enc`);
    expect(remoteReceiptBytes).not.toBeNull();
    expect(remoteReceiptBytes).not.toEqual(rawImg);

    const metaA = await devA.services.receiptService.getReceiptMetadata(
      receipt.id,
      ana.id,
    );
    expect(metaA.localStatus).toBe('synced');

    // B sincroniza -> recibe metadatos como pending_download SIN descargar el blob aún
    await devB.syncService.syncNow();
    expect(await devB.blobStore.has(receipt.id)).toBe(false);
    const metaB = await devB.services.receiptService.getReceiptMetadata(
      receipt.id,
      luis.id,
    );
    expect(metaB.localStatus).toBe('pending_download');

    // Luis abre el ticket en B -> descarga bajo demanda, descifra y queda synced en caché
    const decryptedB = await devB.services.receiptService.getReceiptImage(
      receipt.id,
      luis.id,
    );
    expect(decryptedB.bytes).toEqual(rawImg);
    expect(decryptedB.metadata.localStatus).toBe('synced');
    expect(await devB.blobStore.has(receipt.id)).toBe(true);

    // A elimina lógicamente el ticket y sincroniza -> B limpia su blob local al recibir la baja
    await devA.services.receiptService.deleteReceipt(receipt.id, ana.id);
    await devA.syncService.syncNow();
    await devB.syncService.syncNow();
    expect(await devB.blobStore.has(receipt.id)).toBe(false);
  });

  it('detecta colisión determinista UUIDv5 sin duplicar (confirmaciones divergentes y confirmed vs skipped), fusiona silenciosamente si coinciden y resuelve local/remote', async () => {
    const cloud = createMemoryStorageProvider();
    const devA = await createDevice(cloud);
    const devB = await createDevice(cloud);

    const { household, firstMember: ana } =
      await devA.services.householdService.setupHousehold({
        householdName: 'Casa Pendientes',
        currency: 'EUR',
        masterPassphrase: 'clave-pendientes-27',
        masterPassphraseConfirm: 'clave-pendientes-27',
        firstMemberName: 'Ana',
        firstMemberPin: '1234',
      });
    const luis = await devA.services.memberService.addMember({
      householdId: household.id,
      name: 'Luis',
      pin: '5678',
    });
    const sharedAcc = await devA.services.accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Cuenta Casa',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 100_000,
    });
    const rule = await devA.services.scheduledService.createRule({
      householdId: household.id,
      actorUserId: ana.id,
      type: 'expense',
      accountId: sharedAcc.id,
      name: 'Factura luz',
      expectedAmountCents: 7000,
      recurrence: 'monthly',
      startDate: '2027-01-05',
    });
    await devA.syncService.syncNow();
    await devB.syncService.hydrateFromRemote('clave-pendientes-27');

    // Caso 1: Colisión UUIDv5 con importes distintos (enero: Ana confirma 70,00 y Luis confirma 64,30 offline)
    const txA1 = await devA.services.scheduledService.confirmOccurrence({
      scheduledRuleId: rule.id,
      occurrenceKey: '2027-01-05',
      actorUserId: ana.id,
      amountCents: 7000,
      transactionDate: '2027-01-05',
      description: 'Luz enero',
    });
    const txB1 = await devB.services.scheduledService.confirmOccurrence({
      scheduledRuleId: rule.id,
      occurrenceKey: '2027-01-05',
      actorUserId: luis.id,
      amountCents: 6430,
      transactionDate: '2027-01-06',
      description: 'Luz enero real',
    });
    expect(txA1.id).toBe(txB1.id);

    await devA.syncService.syncNow();
    const syncB1 = await devB.syncService.syncNow();
    expect(syncB1.newConflicts).toBe(1);

    // En B NO hay duplicados en transactions: solo 1 movimiento (el local 64,30 hasta resolver)
    const txsB = await devB.services.transactionService.listVisibleTransactions(
      household.id,
      luis.id,
    );
    expect(txsB).toHaveLength(1);
    expect(txsB[0].amountCents).toBe(6430);

    // 1 único conflicto cohesivo sobre esa transacción UUIDv5
    const conflictsB = await devB.syncService.listVisibleConflicts(
      household.id,
      luis.id,
    );
    expect(conflictsB).toHaveLength(1);
    expect(conflictsB[0].reason).toBe('deterministic_occurrence_collision');
    expect(conflictsB[0].entityType).toBe('transaction');
    expect(conflictsB[0].localPayload).toMatchObject({ amountCents: 6430 });
    expect(conflictsB[0].remotePayload).toMatchObject({ amountCents: 7000 });

    // Luis resuelve eligiendo versión local (64,30) -> sincronizan B y A -> ambos convergen a 64,30 sin conflictos
    await devB.syncService.resolveConflict(conflictsB[0].id, 'local', luis.id);
    await devB.syncService.syncNow();
    await devA.syncService.syncNow();

    const txsAAfter = await devA.services.transactionService.listVisibleTransactions(
      household.id,
      ana.id,
    );
    expect(txsAAfter).toHaveLength(1);
    expect(txsAAfter[0].amountCents).toBe(6430);
    expect(await devA.syncService.listVisibleConflicts(household.id, ana.id)).toHaveLength(0);
    expect(await devB.syncService.listVisibleConflicts(household.id, luis.id)).toHaveLength(0);

    // Caso 2: Colisión confirmed vs skipped (febrero: A confirma 72,00 y B omite offline)
    await devA.services.scheduledService.confirmOccurrence({
      scheduledRuleId: rule.id,
      occurrenceKey: '2027-02-05',
      actorUserId: ana.id,
      amountCents: 7200,
      transactionDate: '2027-02-05',
      description: 'Luz febrero',
    });
    await devB.services.scheduledService.skipOccurrence({
      scheduledRuleId: rule.id,
      occurrenceKey: '2027-02-05',
      actorUserId: luis.id,
    });

    await devA.syncService.syncNow();
    await devB.syncService.syncNow();

    // Antes de resolver, el saldo en B NO se ha alterado con los 72,00 (sigue 100.000 - 6.430 = 93.570)
    const balBBefore = await devB.services.transactionService.getVisibleAccountBalances(
      household.id,
      luis.id,
    );
    expect(balBBefore[sharedAcc.id]).toBe(93_570);

    const febConflicts = await devB.syncService.listVisibleConflicts(
      household.id,
      luis.id,
    );
    expect(febConflicts).toHaveLength(1);
    expect(febConflicts[0].entityType).toBe('scheduled_occurrence');
    expect(febConflicts[0].reason).toBe('deterministic_occurrence_collision');

    // Luis elige versión remota (confirmada 72,00) -> aparece el movimiento y saldo baja a 86.370
    await devB.syncService.resolveConflict(febConflicts[0].id, 'remote', luis.id);
    const balBAfter = await devB.services.transactionService.getVisibleAccountBalances(
      household.id,
      luis.id,
    );
    expect(balBAfter[sharedAcc.id]).toBe(86_370);

    // Caso 3: Fusión silenciosa cuando ambos confirman exactamente lo mismo (marzo)
    await devA.services.scheduledService.confirmOccurrence({
      scheduledRuleId: rule.id,
      occurrenceKey: '2027-03-05',
      actorUserId: ana.id,
      amountCents: 7000,
      transactionDate: '2027-03-05',
      description: 'Luz marzo',
    });
    await devB.services.scheduledService.confirmOccurrence({
      scheduledRuleId: rule.id,
      occurrenceKey: '2027-03-05',
      actorUserId: ana.id,
      amountCents: 7000,
      transactionDate: '2027-03-05',
      description: 'Luz marzo',
    });
    await devA.syncService.syncNow();
    const syncB3 = await devB.syncService.syncNow();
    expect(syncB3.newConflicts).toBe(0);
    expect(await devB.syncService.listVisibleConflicts(household.id, luis.id)).toHaveLength(0);
  });

  it('detecta ediciones concurrentes en movimientos/cuentas y aísla estrictamente los conflictos de cuentas personales ajenas', async () => {
    const cloud = createMemoryStorageProvider();
    const devA = await createDevice(cloud);
    const devB = await createDevice(cloud);

    const { household, firstMember: ana } =
      await devA.services.householdService.setupHousehold({
        householdName: 'Casa Conflictos',
        currency: 'EUR',
        masterPassphrase: 'clave-conflictos-27',
        masterPassphraseConfirm: 'clave-conflictos-27',
        firstMemberName: 'Ana',
        firstMemberPin: '1234',
      });
    const luis = await devA.services.memberService.addMember({
      householdId: household.id,
      name: 'Luis',
      pin: '5678',
    });
    const sharedAcc = await devA.services.accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Cuenta Casa',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 50_000,
    });
    const personalAcc = await devA.services.accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Ahorro Privado Ana',
      type: 'savings',
      visibility: 'personal',
      initialBalanceCents: 20_000,
    });
    const sharedTx = await devA.services.transactionService.createTransaction({
      householdId: household.id,
      actorUserId: ana.id,
      type: 'expense',
      accountId: sharedAcc.id,
      amountCents: 5000,
      transactionDate: '2027-01-10',
      description: 'Super',
    });
    const personalTx = await devA.services.transactionService.createTransaction({
      householdId: household.id,
      actorUserId: ana.id,
      type: 'expense',
      accountId: personalAcc.id,
      amountCents: 1500,
      transactionDate: '2027-01-10',
      description: 'Regalo sorpresa',
    });

    await devA.syncService.syncNow();
    await devB.syncService.hydrateFromRemote('clave-conflictos-27');

    // Edición concurrente en movimiento compartido (A: 55,00 vs B: 60,00)
    await devA.services.transactionService.updateTransaction({
      transactionId: sharedTx.id,
      actorUserId: ana.id,
      accountId: sharedAcc.id,
      counterpartAccountId: null,
      amountCents: 5500,
      categoryId: null,
      transactionDate: '2027-01-10',
      description: 'Super Ana',
    });
    await devB.services.transactionService.updateTransaction({
      transactionId: sharedTx.id,
      actorUserId: luis.id,
      accountId: sharedAcc.id,
      counterpartAccountId: null,
      amountCents: 6000,
      categoryId: null,
      transactionDate: '2027-01-10',
      description: 'Super Luis',
    });

    // Edición concurrente en movimiento PERSONAL de Ana (A: 18,00 vs B: 22,00)
    await devA.services.transactionService.updateTransaction({
      transactionId: personalTx.id,
      actorUserId: ana.id,
      accountId: personalAcc.id,
      counterpartAccountId: null,
      amountCents: 1800,
      categoryId: null,
      transactionDate: '2027-01-10',
      description: 'Regalo A',
    });
    await devB.services.transactionService.updateTransaction({
      transactionId: personalTx.id,
      actorUserId: ana.id,
      accountId: personalAcc.id,
      counterpartAccountId: null,
      amountCents: 2200,
      categoryId: null,
      transactionDate: '2027-01-10',
      description: 'Regalo B',
    });

    await devA.syncService.syncNow();
    await devB.syncService.syncNow();

    // Ana ve los 2 conflictos (compartido + personal propio); Luis SOLO ve el compartido
    const anaConflicts = await devB.syncService.listVisibleConflicts(
      household.id,
      ana.id,
    );
    const luisConflicts = await devB.syncService.listVisibleConflicts(
      household.id,
      luis.id,
    );
    expect(anaConflicts).toHaveLength(2);
    expect(luisConflicts).toHaveLength(1);
    expect(luisConflicts[0].entityId).toBe(sharedTx.id);

    // Luis NO puede resolver el conflicto personal de Ana
    const personalConflict = anaConflicts.find((c) => c.entityId === personalTx.id)!;
    await expect(
      devB.syncService.resolveConflict(personalConflict.id, 'local', luis.id),
    ).rejects.toThrow(/no existe o no tienes acceso/i);

    // Ana sí puede resolver el conflicto personal eligiendo remoto (18,00)
    await devB.syncService.resolveConflict(personalConflict.id, 'remote', ana.id);
    const anaTxs = await devB.services.transactionService.listVisibleTransactions(
      household.id,
      ana.id,
    );
    expect(anaTxs.find((t) => t.id === personalTx.id)?.amountCents).toBe(1800);

    // Luis resuelve el compartido eligiendo remoto (55,00)
    await devB.syncService.resolveConflict(luisConflicts[0].id, 'remote', luis.id);
    const luisTxs = await devB.services.transactionService.listVisibleTransactions(
      household.id,
      luis.id,
    );
    expect(luisTxs.find((t) => t.id === sharedTx.id)?.amountCents).toBe(5500);
  });
});
