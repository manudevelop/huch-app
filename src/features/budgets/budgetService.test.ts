import { afterEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../../infrastructure/db/migrations';
import { createInMemorySqliteExecutor } from '../../infrastructure/db/sqliteMemory';
import type { SqlExecutor } from '../../infrastructure/db/types';
import { createAccountService } from '../accounts/accountService';
import { createMemberService } from '../auth/memberService';
import { createCategoryService } from '../categories/categoryService';
import { createHouseholdService } from '../household/householdService';
import { createTransactionService } from '../transactions/transactionService';
import { createBudgetService } from './budgetService';

const FAST_CRYPTO = { masterKeyIterations: 1000, pinIterations: 1000 };

describe('budgetService', () => {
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
    const householdService = createHouseholdService(db, FAST_CRYPTO);
    const memberService = createMemberService(db, { pinIterations: 1000 });
    const accountService = createAccountService(db);
    const categoryService = createCategoryService(db);
    const transactionService = createTransactionService(db);
    const budgetService = createBudgetService(db);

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

    const sharedChecking = await accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Cuenta Casa',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 200_000,
    });

    const sharedCard = await accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Tarjeta Casa',
      type: 'card',
      visibility: 'shared',
      initialBalanceCents: 0,
    });

    const anaPersonal = await accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Mi Ahorro',
      type: 'savings',
      visibility: 'personal',
      initialBalanceCents: 80_000,
    });

    await categoryService.ensureDefaultCategories(household.id);
    const cats = await categoryService.listCategories(household.id);
    const casa = cats.find((c) => c.name === 'Casa' && c.parentId === null)!;
    const alquiler = cats.find((c) => c.name === 'Alquiler / Hipoteca')!;
    const electricidad = cats.find((c) => c.name === 'Electricidad')!;
    const telecom = cats.find((c) => c.name === 'Telecomunicaciones')!;
    const supermercado = cats.find((c) => c.name === 'Supermercado')!;
    const nomina = cats.find((c) => c.name === 'Nómina')!;

    return {
      db,
      household,
      ana,
      luis,
      sharedChecking,
      sharedCard,
      anaPersonal,
      casa,
      alquiler,
      electricidad,
      telecom,
      supermercado,
      nomina,
      transactionService,
      budgetService,
    };
  }

  it('calcula gasto ejecutado heredando subcategorías de categoría padre sin doble cómputo y excluyendo ingresos, transferencias, bajas y fuera de periodo', async () => {
    const f = await setupFixture();

    // Presupuesto Casa (1000 EUR/mes) en Cuenta Casa + Tarjeta Casa, seleccionando padre Casa + hija Electricidad
    const budget = await f.budgetService.createBudget({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      name: 'Gastos Casa',
      limitCents: 100_000,
      periodType: 'monthly',
      startDate: '2027-02-01',
      accountIds: [f.sharedChecking.id, f.sharedCard.id],
      categoryIds: [f.casa.id, f.electricidad.id],
    });

    expect(budget.visibility).toBe('shared');
    expect(budget.ownerUserId).toBeNull();

    // Gastos en subcategorías de Casa dentro de febrero 2027
    await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'expense',
      accountId: f.sharedChecking.id,
      amountCents: 60_000,
      categoryId: f.alquiler.id,
      transactionDate: '2027-02-01',
    });
    await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.luis.id,
      type: 'expense',
      accountId: f.sharedCard.id,
      amountCents: 15_000,
      categoryId: f.electricidad.id,
      transactionDate: '2027-02-10',
    });
    await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'expense',
      accountId: f.sharedChecking.id,
      amountCents: 10_000,
      categoryId: f.telecom.id,
      transactionDate: '2027-02-15',
    });

    // Elementos que NO deben computar: ingreso, transferencia, otra categoría, borrado lógico, mes anterior
    await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'income',
      accountId: f.sharedChecking.id,
      amountCents: 200_000,
      categoryId: f.nomina.id,
      transactionDate: '2027-02-05',
    });
    await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'transfer',
      accountId: f.sharedChecking.id,
      counterpartAccountId: f.sharedCard.id,
      amountCents: 30_000,
      transactionDate: '2027-02-06',
    });
    await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'expense',
      accountId: f.sharedChecking.id,
      amountCents: 9_000,
      categoryId: f.supermercado.id,
      transactionDate: '2027-02-08',
    });
    const deletedTx = await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'expense',
      accountId: f.sharedChecking.id,
      amountCents: 5_000,
      categoryId: f.electricidad.id,
      transactionDate: '2027-02-12',
    });
    await f.transactionService.deleteTransaction(deletedTx.id, f.ana.id);

    await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'expense',
      accountId: f.sharedChecking.id,
      amountCents: 8_000,
      categoryId: f.electricidad.id,
      transactionDate: '2027-01-25',
    });

    // Luis consulta el presupuesto en febrero 2027 -> 600 + 150 + 100 = 850.00 (85% -> warning)
    const listFeb = await f.budgetService.listVisibleBudgets(
      f.household.id,
      f.luis.id,
      { referenceDate: '2027-02-17' },
    );
    expect(listFeb).toHaveLength(1);
    expect(listFeb[0].periodStart).toBe('2027-02-01');
    expect(listFeb[0].periodEnd).toBe('2027-02-28');
    expect(listFeb[0].spentCents).toBe(85_000);
    expect(listFeb[0].remainingCents).toBe(15_000);
    expect(listFeb[0].percentUsed).toBe(85);
    expect(listFeb[0].status).toBe('warning');

    // Añadir 200 EUR en Electricidad -> 1050.00 -> exceeded
    await f.transactionService.createTransaction({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      type: 'expense',
      accountId: f.sharedChecking.id,
      amountCents: 20_000,
      categoryId: f.electricidad.id,
      transactionDate: '2027-02-20',
    });
    const listExceeded = await f.budgetService.listVisibleBudgets(
      f.household.id,
      f.luis.id,
      { referenceDate: '2027-02-20' },
    );
    expect(listExceeded[0].spentCents).toBe(105_000);
    expect(listExceeded[0].remainingCents).toBe(-5_000);
    expect(listExceeded[0].percentUsed).toBe(105);
    expect(listExceeded[0].status).toBe('exceeded');
  });

  it('valida entradas inválidas y permite editar (incrementando revisión) y eliminar lógicamente', async () => {
    const f = await setupFixture();

    await expect(
      f.budgetService.createBudget({
        householdId: f.household.id,
        actorUserId: f.ana.id,
        name: 'Sin cuentas',
        limitCents: 5000,
        periodType: 'monthly',
        startDate: '2027-01-01',
        accountIds: [],
        categoryIds: [f.casa.id],
      }),
    ).rejects.toThrow(/al menos una cuenta/i);

    await expect(
      f.budgetService.createBudget({
        householdId: f.household.id,
        actorUserId: f.ana.id,
        name: 'Sin categorías',
        limitCents: 5000,
        periodType: 'monthly',
        startDate: '2027-01-01',
        accountIds: [f.sharedChecking.id],
        categoryIds: [],
      }),
    ).rejects.toThrow(/al menos una categoría/i);

    await expect(
      f.budgetService.createBudget({
        householdId: f.household.id,
        actorUserId: f.ana.id,
        name: 'Cat ingreso',
        limitCents: 5000,
        periodType: 'monthly',
        startDate: '2027-01-01',
        accountIds: [f.sharedChecking.id],
        categoryIds: [f.nomina.id],
      }),
    ).rejects.toThrow(/gasto/i);

    await expect(
      f.budgetService.createBudget({
        householdId: f.household.id,
        actorUserId: f.ana.id,
        name: 'Custom sin fin',
        limitCents: 5000,
        periodType: 'custom',
        startDate: '2027-07-01',
        endDate: null,
        accountIds: [f.sharedChecking.id],
        categoryIds: [f.casa.id],
      }),
    ).rejects.toThrow(/fecha de fin/i);

    const created = await f.budgetService.createBudget({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      name: 'Viaje verano',
      limitCents: 150_000,
      periodType: 'custom',
      startDate: '2027-07-01',
      endDate: '2027-08-31',
      accountIds: [f.sharedChecking.id],
      categoryIds: [f.supermercado.id],
    });

    const updated = await f.budgetService.updateBudget({
      budgetId: created.id,
      actorUserId: f.luis.id,
      name: 'Viaje verano ampliado',
      limitCents: 180_000,
      periodType: 'custom',
      startDate: '2027-07-01',
      endDate: '2027-09-15',
      accountIds: [f.sharedChecking.id, f.sharedCard.id],
      categoryIds: [f.supermercado.id, f.casa.id],
    });

    expect(updated.name).toBe('Viaje verano ampliado');
    expect(updated.limitCents).toBe(180_000);
    expect(updated.revision).toBe(2);
    expect(updated.accountIds).toHaveLength(2);
    expect(updated.categoryIds).toHaveLength(2);

    await f.budgetService.deleteBudget(created.id, f.luis.id);
    const remaining = await f.budgetService.listVisibleBudgets(
      f.household.id,
      f.ana.id,
    );
    expect(remaining).toHaveLength(0);
  });

  it('deriva visibilidad personal automáticamente si incluye alguna cuenta personal y oculta el presupuesto a otros convivientes', async () => {
    const f = await setupFixture();

    // Presupuesto mixto (Cuenta Casa + Mi Ahorro personal de Ana) -> automáticamente personal de Ana
    const privateBudget = await f.budgetService.createBudget({
      householdId: f.household.id,
      actorUserId: f.ana.id,
      name: 'Ocio Ana',
      limitCents: 30_000,
      periodType: 'monthly',
      startDate: '2027-02-01',
      accountIds: [f.sharedChecking.id, f.anaPersonal.id],
      categoryIds: [f.supermercado.id],
    });

    expect(privateBudget.visibility).toBe('personal');
    expect(privateBudget.ownerUserId).toBe(f.ana.id);

    // Ana lo ve; Luis NO lo ve
    expect(
      await f.budgetService.listVisibleBudgets(f.household.id, f.ana.id),
    ).toHaveLength(1);
    expect(
      await f.budgetService.listVisibleBudgets(f.household.id, f.luis.id),
    ).toHaveLength(0);

    // Luis NO puede editarlo ni eliminarlo
    await expect(
      f.budgetService.updateBudget({
        budgetId: privateBudget.id,
        actorUserId: f.luis.id,
        name: 'Intento',
        limitCents: 10_000,
        periodType: 'monthly',
        startDate: '2027-02-01',
        accountIds: [f.sharedChecking.id],
        categoryIds: [f.supermercado.id],
      }),
    ).rejects.toThrow(/no existe o no tienes acceso/i);

    await expect(
      f.budgetService.deleteBudget(privateBudget.id, f.luis.id),
    ).rejects.toThrow(/no existe o no tienes acceso/i);
  });
});
