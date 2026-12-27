import { afterEach, describe, expect, it } from 'vitest';
import { createMemoryKeyVault } from '../../infrastructure/crypto/keyVault';
import { runMigrations } from '../../infrastructure/db/migrations';
import { createInMemorySqliteExecutor } from '../../infrastructure/db/sqliteMemory';
import type { SqlExecutor } from '../../infrastructure/db/types';
import { createMemoryReceiptBlobStore } from '../../infrastructure/storage/receiptBlobStore';
import { createAccountService } from '../accounts/accountService';
import { createMemberService } from '../auth/memberService';
import { createCategoryService } from '../categories/categoryService';
import { createHouseholdService } from '../household/householdService';
import { blobToUint8Array } from '../receipts/imageCompressor';
import { createReceiptService } from '../receipts/receiptService';
import { createTransactionService } from './transactionService';

const FAST_CRYPTO = { masterKeyIterations: 1000, pinIterations: 1000 };

describe('transactionService', () => {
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
    const categoryService = createCategoryService(db);
    const transactionService = createTransactionService(db, blobStore);
    const receiptService = createReceiptService({
      db,
      blobStore,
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
      getMasterKey: () => householdService.getMasterKey(),
    });

    const { household, firstMember: ana } = await householdService.setupHousehold({
      householdName: 'Casa Ruiz',
      currency: 'EUR',
      masterPassphrase: 'clave-maestra-segura',
      masterPassphraseConfirm: 'clave-maestra-segura',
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
      initialBalanceCents: 100_000,
    });

    const anaPersonal = await accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Mi Ahorro',
      type: 'savings',
      visibility: 'personal',
      initialBalanceCents: 80_000,
    });

    const luisPersonal = await accountService.createAccount({
      householdId: household.id,
      creatorUserId: luis.id,
      name: 'Cartera Luis',
      type: 'cash',
      visibility: 'personal',
      initialBalanceCents: 20_000,
    });

    await categoryService.ensureDefaultCategories(household.id);
    const cats = await categoryService.listCategories(household.id);
    const casa = cats.find((c) => c.name === 'Casa' && c.parentId === null)!;
    const electricidad = cats.find((c) => c.name === 'Electricidad')!;
    const alquiler = cats.find((c) => c.name === 'Alquiler / Hipoteca')!;
    const supermercado = cats.find((c) => c.name === 'Supermercado')!;
    const nomina = cats.find((c) => c.name === 'Nómina')!;

    return {
      db,
      household,
      ana,
      luis,
      sharedAccount,
      anaPersonal,
      luisPersonal,
      casa,
      electricidad,
      alquiler,
      supermercado,
      nomina,
      blobStore,
      receiptService,
      transactionService,
    };
  }

  it('registra gastos e ingresos con doble fecha y autoría automática, y rechaza importes o categorías inválidas', async () => {
    const f = await setupFixture();

    const expense = await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'expense',
      accountId: f.sharedAccount.id,
      amountCents: 4590,
      categoryId: f.electricidad.id,
      transactionDate: '2026-12-20',
      description: '  Factura diciembre ',
    });

    expect(expense.type).toBe('expense');
    expect(expense.amountCents).toBe(4590);
    expect(expense.transactionDate).toBe('2026-12-20');
    expect(expense.description).toBe('Factura diciembre');
    expect(expense.createdByUserId).toBe(f.ana.id);
    expect(expense.createdByUserName).toBe('Ana');
    expect(expense.recordedAt).toBeTruthy();
    expect(expense.categoryName).toBe('Electricidad');
    expect(expense.parentCategoryName).toBe('Casa');

    // Importe <= 0 -> rechazo
    await expect(
      f.transactionService.createTransaction({
        householdId: f.household.id,
        actorUserId: f.ana.id,
        type: 'expense',
        accountId: f.sharedAccount.id,
        amountCents: 0,
        transactionDate: '2026-12-20',
      }),
    ).rejects.toThrow(/mayor que cero/i);

    // Categoría income en gasto -> rechazo
    await expect(
      f.transactionService.createTransaction({
        householdId: f.household.id,
        actorUserId: f.ana.id,
        type: 'expense',
        accountId: f.sharedAccount.id,
        amountCents: 1000,
        categoryId: f.nomina.id,
        transactionDate: '2026-12-20',
      }),
    ).rejects.toThrow(/tipo de movimiento/i);
  });

  it('registra transferencias, calcula saldos exactos y rechaza misma cuenta origen/destino', async () => {
    const f = await setupFixture();

    await expect(
      f.transactionService.createTransaction({
        householdId: f.household.id,
        actorUserId: f.ana.id,
        type: 'transfer',
        accountId: f.sharedAccount.id,
        counterpartAccountId: f.sharedAccount.id,
        amountCents: 5000,
        transactionDate: '2026-12-21',
      }),
    ).rejects.toThrow(/distintas/i);

    // Ingreso +500.00 en Cuenta Casa (inicial 1000.00)
    await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'income',
      accountId: f.sharedAccount.id,
      amountCents: 50_000,
      categoryId: f.nomina.id,
      transactionDate: '2026-12-21',
    });

    // Gasto -120.50 en Cuenta Casa
    await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'expense',
      accountId: f.sharedAccount.id,
      amountCents: 12_050,
      categoryId: f.supermercado.id,
      transactionDate: '2026-12-22',
    });

    // Transferencia +200.00 desde Mi Ahorro -> Cuenta Casa
    await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'transfer',
      accountId: f.anaPersonal.id,
      counterpartAccountId: f.sharedAccount.id,
      amountCents: 20_000,
      transactionDate: '2026-12-23',
    });

    // Transferencia -50.00 desde Cuenta Casa -> Mi Ahorro
    await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'transfer',
      accountId: f.sharedAccount.id,
      counterpartAccountId: f.anaPersonal.id,
      amountCents: 5_000,
      transactionDate: '2026-12-24',
    });

    const balancesAna = await f.transactionService.getVisibleAccountBalances(
      f.household.id,
      f.ana.id,
    );
    // 1000.00 + 500.00 - 120.50 + 200.00 - 50.00 = 1529.50
    expect(balancesAna[f.sharedAccount.id]).toBe(152_950);
    // 800.00 - 200.00 + 50.00 = 650.00
    expect(balancesAna[f.anaPersonal.id]).toBe(65_000);
    expect(balancesAna[f.luisPersonal.id]).toBeUndefined();
  });

  it('oculta gastos personales ajenos, enmascara cuenta personal ajena en transferencias y bloquea mutaciones ajenas', async () => {
    const f = await setupFixture();

    // Gasto personal de Ana
    await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'expense',
      accountId: f.anaPersonal.id,
      amountCents: 3500,
      categoryId: f.supermercado.id,
      transactionDate: '2026-12-25',
      description: 'Compra secreta',
    });

    // Transferencia de Mi Ahorro (personal Ana) -> Cuenta Casa (compartida)
    const transfer = await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'transfer',
      accountId: f.anaPersonal.id,
      counterpartAccountId: f.sharedAccount.id,
      amountCents: 50_000,
      transactionDate: '2026-12-26',
      description: 'Aporte mensual',
    });

    // Luis lista sus movimientos visibles
    const forLuis = await f.transactionService.listVisibleTransactions(
      f.household.id,
      f.luis.id,
    );
    expect(forLuis).toHaveLength(1);
    const seenTransfer = forLuis[0];
    expect(seenTransfer.id).toBe(transfer.id);
    expect(seenTransfer.accountId).toBeNull();
    expect(seenTransfer.accountName).toBe('Cuenta personal (privada)');
    expect(seenTransfer.isAccountMasked).toBe(true);
    expect(seenTransfer.counterpartAccountId).toBe(f.sharedAccount.id);
    expect(seenTransfer.counterpartAccountName).toBe('Cuenta Casa');
    expect(seenTransfer.canMutate).toBe(false);
    expect(JSON.stringify(seenTransfer)).not.toContain('Mi Ahorro');
    expect(JSON.stringify(seenTransfer)).not.toContain(f.anaPersonal.id);

    // Luis no puede editar ni borrar la transferencia que toca la cuenta personal de Ana
    await expect(
      f.transactionService.updateTransaction({
        transactionId: transfer.id,
        actorUserId: f.luis.id,
        accountId: f.sharedAccount.id,
        counterpartAccountId: f.luisPersonal.id,
        amountCents: 1000,
        transactionDate: '2026-12-26',
        description: 'Intento',
      }),
    ).rejects.toThrow(/no existe o no tienes acceso/i);

    await expect(
      f.transactionService.deleteTransaction(transfer.id, f.luis.id),
    ).rejects.toThrow(/no existe o no tienes acceso/i);
  });

  it('filtra por categoría padre incluyendo todas sus subcategorías y actualiza saldos al editar y eliminar lógicamente', async () => {
    const f = await setupFixture();

    const txAlquiler = await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'expense',
      accountId: f.sharedAccount.id,
      amountCents: 90_000,
      categoryId: f.alquiler.id,
      transactionDate: '2026-12-01',
      description: 'Alquiler',
    });
    const txLuz = await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.luis.id,
      type: 'expense',
      accountId: f.sharedAccount.id,
      amountCents: 7_500,
      categoryId: f.electricidad.id,
      transactionDate: '2026-12-15',
      description: 'Luz',
    });
    await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'expense',
      accountId: f.sharedAccount.id,
      amountCents: 12_000,
      categoryId: f.supermercado.id,
      transactionDate: '2026-12-16',
      description: 'Compra semanal',
    });

    // Filtrar por categoría padre "Casa" incluye Alquiler y Electricidad, excluye Supermercado
    const casaTxs = await f.transactionService.listVisibleTransactions(
      f.household.id,
      f.ana.id,
      { categoryId: f.casa.id },
    );
    expect(casaTxs.map((t) => t.id)).toEqual([txLuz.id, txAlquiler.id]);

    // Editar importe de Luz de 75.00 a 80.00
    const updated = await f.transactionService.updateTransaction({
      transactionId: txLuz.id,
      actorUserId: f.ana.id,
      accountId: f.sharedAccount.id,
      amountCents: 8_000,
      categoryId: f.electricidad.id,
      transactionDate: '2026-12-15',
      description: 'Luz ajustada',
    });
    expect(updated.revision).toBe(2);
    expect(updated.amountCents).toBe(8_000);

    // Eliminar lógicamente Alquiler
    await f.transactionService.deleteTransaction(txAlquiler.id, f.ana.id);

    const balances = await f.transactionService.getVisibleAccountBalances(
      f.household.id,
      f.ana.id,
    );
    // 1000.00 - 80.00 - 120.00 = 800.00
    expect(balances[f.sharedAccount.id]).toBe(80_000);

    // Confirmar baja lógica (registro permanece en SQLite con is_deleted = 1)
    const raw = await f.db.query<{ is_deleted: number }>(
      'SELECT is_deleted FROM transactions WHERE id = ?',
      [txAlquiler.id],
    );
    expect(raw).toEqual([{ is_deleted: 1 }]);
  });

  it('expone receiptId en VisibleTransaction y aplica baja lógica en cascada al ticket y su blob al borrar el movimiento', async () => {
    const f = await setupFixture();
    const tx = await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'expense',
      accountId: f.sharedAccount.id,
      amountCents: 3200,
      transactionDate: '2026-12-27',
      description: 'Compra con ticket',
    });

    expect(tx.receiptId).toBeNull();

    const receipt = await f.receiptService.attachReceipt({
      transactionId: tx.id,
      actorUserId: f.ana.id,
      file: new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/jpeg' }),
    });

    const visible = await f.transactionService.listVisibleTransactions(
      f.household.id,
      f.ana.id,
    );
    expect(visible[0]?.receiptId).toBe(receipt.id);
    await expect(f.blobStore.has(receipt.id)).resolves.toBe(true);

    // Eliminar lógicamente el movimiento debe eliminar lógicamente el ticket y limpiar el blob
    await f.transactionService.deleteTransaction(tx.id, f.ana.id);

    const rawReceipts = await f.db.query<{ is_deleted: number; revision: number }>(
      'SELECT is_deleted, revision FROM receipts WHERE id = ?',
      [receipt.id],
    );
    expect(rawReceipts).toEqual([{ is_deleted: 1, revision: 2 }]);
    await expect(f.blobStore.has(receipt.id)).resolves.toBe(false);
  });
});
