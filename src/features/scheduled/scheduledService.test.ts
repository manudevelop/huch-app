import { afterEach, describe, expect, it } from 'vitest';
import { createMemoryKeyVault } from '../../infrastructure/crypto/keyVault';
import { computeOccurrenceGuid } from '../../infrastructure/crypto/uuidv5';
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
import { createTransactionService } from '../transactions/transactionService';
import { createScheduledService } from './scheduledService';

const FAST_CRYPTO = { masterKeyIterations: 1000, pinIterations: 1000 };

describe('scheduledService', () => {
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
            width: 500,
            height: 400,
          };
        },
      },
      getMasterKey: () => householdService.getMasterKey(),
    });
    const scheduledService = createScheduledService({
      db,
      receiptService,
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
      initialBalanceCents: 100_000,
    });

    const anaPersonal = await accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Ahorro Ana',
      type: 'savings',
      visibility: 'personal',
      initialBalanceCents: 50_000,
    });

    await categoryService.ensureDefaultCategories(household.id);
    const cats = await categoryService.listCategories(household.id);
    const electricidad = cats.find((c) => c.name === 'Electricidad')!;
    const nomina = cats.find((c) => c.name === 'Nómina')!;

    return {
      db,
      blobStore,
      household,
      ana,
      luis,
      sharedAccount,
      anaPersonal,
      electricidad,
      nomina,
      transactionService,
      receiptService,
      scheduledService,
    };
  }

  it('crea reglas planificadas sin autocontabilizar movimientos y rechaza entradas inválidas', async () => {
    const f = await setupFixture();

    const rule = await f.scheduledService.createRule({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'expense',
      accountId: f.sharedAccount.id,
      categoryId: f.electricidad.id,
      name: 'Electricidad',
      expectedAmountCents: 7000,
      recurrence: 'monthly',
      startDate: '2027-01-05',
      dateWindowDays: 4,
      businessDayRule: 'next',
      description: 'Factura mensual luz',
    });

    expect(rule.name).toBe('Electricidad');
    expect(rule.expectedAmountCents).toBe(7000);
    expect(rule.isActive).toBe(true);

    // Nunca crea movimientos automáticamente
    const txs = await f.transactionService.listVisibleTransactions(
      f.household.id,
      f.ana.id,
    );
    expect(txs).toHaveLength(0);

    // Validaciones: importe 0, categoría income en expense, custom sin intervalo, endDate < startDate
    await expect(
      f.scheduledService.createRule({
        householdId: f.household.id,
        actorUserId: f.ana.id,
        type: 'expense',
        accountId: f.sharedAccount.id,
        name: 'Inválida',
        expectedAmountCents: 0,
        recurrence: 'monthly',
        startDate: '2027-01-05',
      }),
    ).rejects.toThrow(/mayor que cero/i);

    await expect(
      f.scheduledService.createRule({
        householdId: f.household.id,
        actorUserId: f.ana.id,
        type: 'expense',
        accountId: f.sharedAccount.id,
        categoryId: f.nomina.id,
        name: 'Cat incompatible',
        expectedAmountCents: 1000,
        recurrence: 'once',
        startDate: '2027-01-05',
      }),
    ).rejects.toThrow(/tipo/i);

    await expect(
      f.scheduledService.createRule({
        householdId: f.household.id,
        actorUserId: f.ana.id,
        type: 'expense',
        accountId: f.sharedAccount.id,
        name: 'Custom mala',
        expectedAmountCents: 1000,
        recurrence: 'custom',
        startDate: '2027-01-05',
      }),
    ).rejects.toThrow(/intervalo/i);

    await expect(
      f.scheduledService.createRule({
        householdId: f.household.id,
        actorUserId: f.ana.id,
        type: 'expense',
        accountId: f.sharedAccount.id,
        name: 'Fechas malas',
        expectedAmountCents: 1000,
        recurrence: 'monthly',
        startDate: '2027-05-01',
        endDate: '2027-04-01',
      }),
    ).rejects.toThrow(/fecha de fin/i);
  });

  it('confirma un pendiente con UUIDv5 determinista compartido, ajuste de importe/fecha y ticket opcional, e impide doble confirmación', async () => {
    const f = await setupFixture();

    const rule = await f.scheduledService.createRule({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'expense',
      accountId: f.sharedAccount.id,
      categoryId: f.electricidad.id,
      name: 'Electricidad',
      expectedAmountCents: 7000,
      recurrence: 'monthly',
      startDate: '2027-01-05',
      dateWindowDays: 4,
      businessDayRule: 'none',
    });

    const pendingBefore = await f.scheduledService.listPendingOccurrences(
      f.household.id,
      f.luis.id,
      { referenceDate: '2027-01-06', horizonDays: 35 },
    );
    expect(pendingBefore.map((p) => p.occurrenceKey)).toEqual([
      '2027-01-05',
      '2027-02-05',
    ]);

    const expectedGuid = await computeOccurrenceGuid(
      rule.id,
      '2027-01-05',
      f.sharedAccount.id,
    );
    expect(pendingBefore[0].occurrenceId).toBe(expectedGuid);

    // Luis confirma enero con importe real 64.30, fecha real 2027-01-07 y ticket adjunto
    const ticketFile = new Blob([new Uint8Array([1, 2, 3, 4])], {
      type: 'image/jpeg',
    });
    const confirmedTx = await f.scheduledService.confirmOccurrence({
      scheduledRuleId: rule.id,
      occurrenceKey: '2027-01-05',
      actorUserId: f.luis.id,
      amountCents: 6430,
      transactionDate: '2027-01-07',
      description: 'Luz enero real',
      receiptFile: ticketFile,
    });

    expect(confirmedTx.id).toBe(expectedGuid);
    expect(confirmedTx.amountCents).toBe(6430);
    expect(confirmedTx.transactionDate).toBe('2027-01-07');
    expect(confirmedTx.createdByUserId).toBe(f.luis.id);
    expect(confirmedTx.receiptId).not.toBeNull();

    // Registro de ocurrencia comparte exactamente el mismo GUID
    const occRows = await f.db.query<{
      id: string;
      status: string;
      transaction_id: string | null;
    }>('SELECT id, status, transaction_id FROM scheduled_occurrences');
    expect(occRows).toEqual([
      { id: expectedGuid, status: 'confirmed', transaction_id: expectedGuid },
    ]);

    // Saldo actualizado: 1000.00 - 64.30 = 935.70
    const balances = await f.transactionService.getVisibleAccountBalances(
      f.household.id,
      f.luis.id,
    );
    expect(balances[f.sharedAccount.id]).toBe(93_570);

    // Ya no aparece en pendientes
    const pendingAfter = await f.scheduledService.listPendingOccurrences(
      f.household.id,
      f.luis.id,
      { referenceDate: '2027-01-06', horizonDays: 35 },
    );
    expect(pendingAfter.map((p) => p.occurrenceKey)).toEqual(['2027-02-05']);

    // Reconfirmar la misma ocurrencia falla sin duplicar
    await expect(
      f.scheduledService.confirmOccurrence({
        scheduledRuleId: rule.id,
        occurrenceKey: '2027-01-05',
        actorUserId: f.ana.id,
      }),
    ).rejects.toThrow(/ya fue/i);
  });

  it('permite omitir un pendiente sin crear movimiento, y pausar/reactivar/editar/borrar reglas', async () => {
    const f = await setupFixture();

    const rule = await f.scheduledService.createRule({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'income',
      accountId: f.sharedAccount.id,
      categoryId: f.nomina.id,
      name: 'Nómina',
      expectedAmountCents: 200_000,
      recurrence: 'monthly',
      startDate: '2027-01-28',
    });

    await f.scheduledService.skipOccurrence({
      scheduledRuleId: rule.id,
      occurrenceKey: '2027-01-28',
      actorUserId: f.ana.id,
    });

    // No se creó movimiento y el saldo sigue en 1000.00
    const txs = await f.transactionService.listVisibleTransactions(
      f.household.id,
      f.ana.id,
    );
    expect(txs).toHaveLength(0);

    // Pendiente de enero ya no aparece; febrero sí
    const pending = await f.scheduledService.listPendingOccurrences(
      f.household.id,
      f.ana.id,
      { referenceDate: '2027-02-01', horizonDays: 30 },
    );
    expect(pending.map((p) => p.occurrenceKey)).toEqual(['2027-02-28']);

    // Pausar regla -> no genera pendientes
    await f.scheduledService.setRuleActive(rule.id, f.ana.id, false);
    const pendingPaused = await f.scheduledService.listPendingOccurrences(
      f.household.id,
      f.ana.id,
      { referenceDate: '2027-02-01', horizonDays: 30 },
    );
    expect(pendingPaused).toHaveLength(0);

    // Editar y reactivar -> vuelve a aparecer actualizado
    await f.scheduledService.updateRule({
      ruleId: rule.id,
      actorUserId: f.ana.id,
      accountId: f.sharedAccount.id,
      categoryId: f.nomina.id,
      name: 'Nómina actualizada',
      expectedAmountCents: 210_000,
      recurrence: 'monthly',
      startDate: '2027-01-28',
    });
    await f.scheduledService.setRuleActive(rule.id, f.ana.id, true);
    const pendingResumed = await f.scheduledService.listPendingOccurrences(
      f.household.id,
      f.ana.id,
      { referenceDate: '2027-02-01', horizonDays: 30 },
    );
    expect(pendingResumed).toHaveLength(1);
    expect(pendingResumed[0].name).toBe('Nómina actualizada');
    expect(pendingResumed[0].expectedAmountCents).toBe(210_000);

    // Baja lógica
    await f.scheduledService.deleteRule(rule.id, f.ana.id);
    const rulesAfter = await f.scheduledService.listVisibleRules(
      f.household.id,
      f.ana.id,
    );
    expect(rulesAfter).toHaveLength(0);
  });

  it('oculta completamente reglas y pendientes de cuentas personales ajenas y bloquea toda acción de terceros', async () => {
    const f = await setupFixture();

    const personalRule = await f.scheduledService.createRule({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'expense',
      accountId: f.anaPersonal.id,
      name: 'Gimnasio secreto',
      expectedAmountCents: 4500,
      recurrence: 'monthly',
      startDate: '2027-01-01',
    });

    // Ana ve su regla y su pendiente
    expect(
      await f.scheduledService.listVisibleRules(f.household.id, f.ana.id),
    ).toHaveLength(1);
    expect(
      await f.scheduledService.listPendingOccurrences(f.household.id, f.ana.id, {
        referenceDate: '2027-01-01',
        horizonDays: 15,
      }),
    ).toHaveLength(1);

    // Luis NO ve ni la regla ni el pendiente
    expect(
      await f.scheduledService.listVisibleRules(f.household.id, f.luis.id),
    ).toHaveLength(0);
    expect(
      await f.scheduledService.listPendingOccurrences(f.household.id, f.luis.id, {
        referenceDate: '2027-01-01',
        horizonDays: 15,
      }),
    ).toHaveLength(0);

    // Luis NO puede confirmar, omitir, pausar, editar ni borrar la regla personal de Ana
    await expect(
      f.scheduledService.confirmOccurrence({
        scheduledRuleId: personalRule.id,
        occurrenceKey: '2027-01-01',
        actorUserId: f.luis.id,
      }),
    ).rejects.toThrow(/no existe o no tienes acceso/i);

    await expect(
      f.scheduledService.skipOccurrence({
        scheduledRuleId: personalRule.id,
        occurrenceKey: '2027-01-01',
        actorUserId: f.luis.id,
      }),
    ).rejects.toThrow(/no existe o no tienes acceso/i);

    await expect(
      f.scheduledService.setRuleActive(personalRule.id, f.luis.id, false),
    ).rejects.toThrow(/no existe o no tienes acceso/i);

    await expect(
      f.scheduledService.deleteRule(personalRule.id, f.luis.id),
    ).rejects.toThrow(/no existe o no tienes acceso/i);
  });
});
