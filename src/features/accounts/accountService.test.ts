import { afterEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../../infrastructure/db/migrations';
import { createInMemorySqliteExecutor } from '../../infrastructure/db/sqliteMemory';
import type { SqlExecutor } from '../../infrastructure/db/types';
import { createMemberService } from '../auth/memberService';
import { createHouseholdService } from '../household/householdService';
import { createAccountService } from './accountService';

const FAST_CRYPTO = { masterKeyIterations: 1000, pinIterations: 1000 };

describe('accountService', () => {
  let db: SqlExecutor | null = null;

  afterEach(async () => {
    if (db) {
      await db.close();
      db = null;
    }
  });

  async function setupTwoMembers() {
    db = await createInMemorySqliteExecutor();
    await runMigrations(db);
    const householdService = createHouseholdService(db, FAST_CRYPTO);
    const memberService = createMemberService(db, { pinIterations: 1000 });
    const accountService = createAccountService(db);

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

    return { db, household, ana, luis, accountService };
  }

  it('crea cuentas compartidas y personales con saldo exacto en céntimos y rechaza nombres vacíos', async () => {
    const { household, ana, accountService } = await setupTwoMembers();

    const shared = await accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: '  Cuenta Casa  ',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 150_050,
    });
    expect(shared.name).toBe('Cuenta Casa');
    expect(shared.visibility).toBe('shared');
    expect(shared.ownerUserId).toBeNull();
    expect(shared.initialBalanceCents).toBe(150_050);

    const personal = await accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Mi Ahorro',
      type: 'savings',
      visibility: 'personal',
      initialBalanceCents: 30_000,
    });
    expect(personal.visibility).toBe('personal');
    expect(personal.ownerUserId).toBe(ana.id);
    expect(personal.initialBalanceCents).toBe(30_000);

    await expect(
      accountService.createAccount({
        householdId: household.id,
        creatorUserId: ana.id,
        name: '   ',
        type: 'cash',
        visibility: 'shared',
        initialBalanceCents: 0,
      }),
    ).rejects.toThrow(/nombre de la cuenta/i);
  });

  it('oculta completamente las cuentas personales de un usuario al resto de convivientes', async () => {
    const { household, ana, luis, accountService } = await setupTwoMembers();

    const shared = await accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Gastos Casa',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 100_000,
    });
    const anaPersonal = await accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Privada Ana',
      type: 'card',
      visibility: 'personal',
      initialBalanceCents: 25_000,
    });
    const luisPersonal = await accountService.createAccount({
      householdId: household.id,
      creatorUserId: luis.id,
      name: 'Privada Luis',
      type: 'cash',
      visibility: 'personal',
      initialBalanceCents: 5_000,
    });

    const visibleForAna = await accountService.listVisibleAccounts(household.id, ana.id);
    expect(visibleForAna.map((a) => a.name)).toEqual(['Gastos Casa', 'Privada Ana']);

    const visibleForLuis = await accountService.listVisibleAccounts(household.id, luis.id);
    expect(visibleForLuis.map((a) => a.name)).toEqual(['Gastos Casa', 'Privada Luis']);

    // Luis no puede consultar, editar ni archivar la cuenta personal de Ana
    await expect(
      accountService.getVisibleAccount(anaPersonal.id, luis.id),
    ).resolves.toBeNull();

    await expect(
      accountService.updateAccount({
        accountId: anaPersonal.id,
        viewerUserId: luis.id,
        name: 'Hack',
        type: 'checking',
        initialBalanceCents: 0,
      }),
    ).rejects.toThrow(/no existe o no tienes acceso/i);

    await expect(
      accountService.archiveAccount(anaPersonal.id, luis.id),
    ).rejects.toThrow(/no existe o no tienes acceso/i);

    // Ana sí puede consultar y editar la compartida y su propia personal
    expect((await accountService.getVisibleAccount(shared.id, ana.id))?.id).toBe(shared.id);
    expect((await accountService.getVisibleAccount(luisPersonal.id, ana.id))).toBeNull();
  });

  it('permite editar cuentas incrementando revisión y archivar/restaurar lógicamente', async () => {
    const { household, ana, accountService } = await setupTwoMembers();

    const account = await accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Cuenta Principal',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 50_000,
    });

    const updated = await accountService.updateAccount({
      accountId: account.id,
      viewerUserId: ana.id,
      name: 'Cuenta Común',
      type: 'savings',
      initialBalanceCents: 75_000,
    });
    expect(updated.name).toBe('Cuenta Común');
    expect(updated.type).toBe('savings');
    expect(updated.initialBalanceCents).toBe(75_000);
    expect(updated.revision).toBe(2);

    await accountService.archiveAccount(account.id, ana.id);

    const activeOnly = await accountService.listVisibleAccounts(household.id, ana.id);
    expect(activeOnly).toEqual([]);

    const withArchived = await accountService.listVisibleAccounts(household.id, ana.id, {
      includeArchived: true,
    });
    expect(withArchived).toHaveLength(1);
    expect(withArchived[0].isArchived).toBe(true);

    const restored = await accountService.restoreAccount(account.id, ana.id);
    expect(restored.isArchived).toBe(false);
    expect(restored.revision).toBe(4);
  });
});
