import { afterEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../../infrastructure/db/migrations';
import { createInMemorySqliteExecutor } from '../../infrastructure/db/sqliteMemory';
import type { SqlExecutor } from '../../infrastructure/db/types';
import { createHouseholdService } from '../household/householdService';
import { createMemberService } from './memberService';

const FAST_CRYPTO = { masterKeyIterations: 1000, pinIterations: 1000 };

describe('memberService', () => {
  let db: SqlExecutor | null = null;

  afterEach(async () => {
    if (db) {
      await db.close();
      db = null;
    }
  });

  async function setupWithFirstMember() {
    db = await createInMemorySqliteExecutor();
    await runMigrations(db);
    const householdService = createHouseholdService(db, FAST_CRYPTO);
    const memberService = createMemberService(db, { pinIterations: 1000 });

    const { household, firstMember } = await householdService.setupHousehold({
      householdName: 'Casa',
      currency: 'EUR',
      masterPassphrase: 'clave-maestra-segura',
      masterPassphraseConfirm: 'clave-maestra-segura',
      firstMemberName: 'Ana',
      firstMemberPin: '1234',
    });

    return { db, household, firstMember, memberService };
  }

  it('autentica un miembro activo con PIN correcto y rechaza PIN incorrecto', async () => {
    const { firstMember, memberService } = await setupWithFirstMember();

    const logged = await memberService.authenticateWithPin(firstMember.id, '1234');
    expect(logged?.id).toBe(firstMember.id);
    expect(logged?.name).toBe('Ana');

    const failed = await memberService.authenticateWithPin(firstMember.id, '9999');
    expect(failed).toBeNull();
  });

  it('da de alta nuevos convivientes, permite renombrarlos y autenticarlos con su PIN', async () => {
    const { household, memberService } = await setupWithFirstMember();

    const luis = await memberService.addMember({
      householdId: household.id,
      name: '  Luis ',
      pin: '567890',
    });

    expect(luis.name).toBe('Luis');
    expect(luis.isActive).toBe(true);

    const active = await memberService.listActiveMembers();
    expect(active.map((m) => m.name)).toEqual(['Ana', 'Luis']);

    const renamed = await memberService.renameMember(luis.id, 'Luis G.');
    expect(renamed.name).toBe('Luis G.');
    expect(renamed.revision).toBe(2);

    const auth = await memberService.authenticateWithPin(luis.id, '567890');
    expect(auth?.name).toBe('Luis G.');
  });

  it('permite cambiar el propio PIN exigiendo el PIN actual correcto', async () => {
    const { firstMember, memberService } = await setupWithFirstMember();

    await expect(
      memberService.changeOwnPin(firstMember.id, '0000', '4321'),
    ).rejects.toThrow(/PIN actual/i);

    await memberService.changeOwnPin(firstMember.id, '1234', '4321');

    expect(await memberService.authenticateWithPin(firstMember.id, '1234')).toBeNull();
    expect((await memberService.authenticateWithPin(firstMember.id, '4321'))?.id).toBe(
      firstMember.id,
    );
  });

  it('permite restablecer el PIN olvidado de otro conviviente sin pedir su PIN anterior', async () => {
    const { household, memberService } = await setupWithFirstMember();

    const luis = await memberService.addMember({
      householdId: household.id,
      name: 'Luis',
      pin: '1111',
    });

    await memberService.resetMemberPin(luis.id, '2222');

    expect(await memberService.authenticateWithPin(luis.id, '1111')).toBeNull();
    expect((await memberService.authenticateWithPin(luis.id, '2222'))?.id).toBe(luis.id);
  });

  it('desactiva lógicamente a un miembro preservando su registro e impide desactivar al último activo', async () => {
    const { db: executor, household, firstMember, memberService } =
      await setupWithFirstMember();

    // No se puede desactivar al único miembro activo
    await expect(memberService.deactivateMember(firstMember.id)).rejects.toThrow(
      /al menos un miembro activo/i,
    );

    const luis = await memberService.addMember({
      householdId: household.id,
      name: 'Luis',
      pin: '5555',
    });

    await memberService.deactivateMember(luis.id);

    const active = await memberService.listActiveMembers();
    expect(active.map((m) => m.id)).toEqual([firstMember.id]);

    // El registro sigue existiendo en SQLite (baja lógica) y no puede iniciar sesión
    const allRows = await executor.query<{ id: string; is_active: number }>(
      'SELECT id, is_active FROM users WHERE id = ?',
      [luis.id],
    );
    expect(allRows).toEqual([{ id: luis.id, is_active: 0 }]);
    expect(await memberService.authenticateWithPin(luis.id, '5555')).toBeNull();
  });
});
