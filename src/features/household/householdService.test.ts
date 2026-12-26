import { afterEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../../infrastructure/db/migrations';
import { createInMemorySqliteExecutor } from '../../infrastructure/db/sqliteMemory';
import type { SqlExecutor } from '../../infrastructure/db/types';
import { createHouseholdService } from './householdService';

const FAST_CRYPTO = { masterKeyIterations: 1000, pinIterations: 1000 };

describe('householdService', () => {
  let db: SqlExecutor | null = null;

  afterEach(async () => {
    if (db) {
      await db.close();
      db = null;
    }
  });

  async function setup() {
    db = await createInMemorySqliteExecutor();
    await runMigrations(db);
    return {
      db,
      service: createHouseholdService(db, FAST_CRYPTO),
    };
  }

  it('devuelve null cuando aún no hay hogar configurado', async () => {
    const { service } = await setup();

    await expect(service.getHousehold()).resolves.toBeNull();
  });

  it('crea de forma atómica el hogar con moneda y clave maestra cifrada + primer miembro', async () => {
    const { db: executor, service } = await setup();

    const result = await service.setupHousehold({
      householdName: '  Casa Ruiz  ',
      currency: 'EUR',
      masterPassphrase: 'clave-hogar-super-segura',
      masterPassphraseConfirm: 'clave-hogar-super-segura',
      firstMemberName: '  Manolo ',
      firstMemberPin: '1234',
    });

    expect(result.household.name).toBe('Casa Ruiz');
    expect(result.household.currency).toBe('EUR');
    expect(result.household.revision).toBe(1);
    expect(result.firstMember.name).toBe('Manolo');
    expect(result.firstMember.isActive).toBe(true);

    // Nunca se almacena la clave maestra ni el PIN en texto plano
    const rawHousehold = await executor.query<Record<string, unknown>>(
      'SELECT * FROM household',
    );
    expect(JSON.stringify(rawHousehold)).not.toContain('clave-hogar-super-segura');

    const rawUsers = await executor.query<Record<string, unknown>>('SELECT * FROM users');
    expect(rawUsers).toHaveLength(1);
    expect(JSON.stringify(rawUsers)).not.toContain('1234');

    // Verificación de clave maestra
    await expect(service.verifyPassphrase('clave-hogar-super-segura')).resolves.toBe(true);
    await expect(service.verifyPassphrase('clave-equivocada')).resolves.toBe(false);
  });

  it('rechaza configuraciones inválidas sin dejar registros parciales en SQLite', async () => {
    const { db: executor, service } = await setup();

    await expect(
      service.setupHousehold({
        householdName: '   ',
        currency: 'EUR',
        masterPassphrase: 'clave-valida-123',
        masterPassphraseConfirm: 'clave-valida-123',
        firstMemberName: 'Ana',
        firstMemberPin: '1234',
      }),
    ).rejects.toThrow(/nombre del hogar/i);

    await expect(
      service.setupHousehold({
        householdName: 'Casa',
        currency: 'EUR',
        masterPassphrase: 'corta',
        masterPassphraseConfirm: 'corta',
        firstMemberName: 'Ana',
        firstMemberPin: '1234',
      }),
    ).rejects.toThrow(/8 caracteres/i);

    await expect(
      service.setupHousehold({
        householdName: 'Casa',
        currency: 'EUR',
        masterPassphrase: 'clave-valida-123',
        masterPassphraseConfirm: 'otra-clave-123',
        firstMemberName: 'Ana',
        firstMemberPin: '1234',
      }),
    ).rejects.toThrow(/no coinciden/i);

    await expect(
      service.setupHousehold({
        householdName: 'Casa',
        currency: 'EUR',
        masterPassphrase: 'clave-valida-123',
        masterPassphraseConfirm: 'clave-valida-123',
        firstMemberName: 'Ana',
        firstMemberPin: '12',
      }),
    ).rejects.toThrow(/4 y 6/i);

    expect(await executor.query('SELECT * FROM household')).toEqual([]);
    expect(await executor.query('SELECT * FROM users')).toEqual([]);
  });

  it('actualiza el nombre del hogar incrementando revisión sin alterar moneda ni clave maestra', async () => {
    const { service } = await setup();

    const { household } = await service.setupHousehold({
      householdName: 'Casa Inicial',
      currency: 'EUR',
      masterPassphrase: 'clave-maestra-segura',
      masterPassphraseConfirm: 'clave-maestra-segura',
      firstMemberName: 'Ana',
      firstMemberPin: '4321',
    });

    const updated = await service.updateHouseholdName('  Hogar Principal ');

    expect(updated.id).toBe(household.id);
    expect(updated.name).toBe('Hogar Principal');
    expect(updated.currency).toBe('EUR');
    expect(updated.revision).toBe(2);
    await expect(service.verifyPassphrase('clave-maestra-segura')).resolves.toBe(true);

    await expect(service.updateHouseholdName('   ')).rejects.toThrow(/nombre del hogar/i);
  });
});
