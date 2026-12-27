import { afterEach, describe, expect, it } from 'vitest';
import { createAppServices } from '../../app/appServices';
import { createInMemorySqliteExecutor } from '../../infrastructure/db/sqliteMemory';
import type { SqlExecutor } from '../../infrastructure/db/types';
import {
  ensureSyncState,
  listAllSyncEntities,
  listVisibleSyncConflicts,
  markDeltaApplied,
  isDeltaApplied,
  upsertEntityWatermark,
  listEntityWatermarks,
  upsertSyncConflict,
} from './syncRepository';

const FAST_CRYPTO = { masterKeyIterations: 1000, pinIterations: 1000 };

describe('syncRepository', () => {
  let db: SqlExecutor | null = null;

  afterEach(async () => {
    if (db) {
      await db.close();
      db = null;
    }
  });

  it('inicializa sync_state singleton, gestiona watermarks y deltas aplicados, y extrae las 9 entidades en orden topológico', async () => {
    db = await createInMemorySqliteExecutor();
    const services = await createAppServices(db, { cryptoConfig: FAST_CRYPTO });

    const state1 = await ensureSyncState(db);
    const state2 = await ensureSyncState(db);
    expect(state1.deviceId).toBe(state2.deviceId);
    expect(state1.localSeq).toBe(0);

    const { household, firstMember: ana } =
      await services.householdService.setupHousehold({
        householdName: 'Casa Sync',
        currency: 'EUR',
        masterPassphrase: 'clave-maestra-sync',
        masterPassphraseConfirm: 'clave-maestra-sync',
        firstMemberName: 'Ana',
        firstMemberPin: '1234',
      });
    await services.categoryService.ensureDefaultCategories(household.id);
    const acc = await services.accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Cuenta Casa',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 100_000,
    });
    const cats = await services.categoryService.listCategories(household.id);
    const parentCat = cats.find((c) => c.parentId === null && c.kind === 'expense')!;
    const childCat = cats.find((c) => c.parentId === parentCat.id)!;

    await services.transactionService.createTransaction({
      householdId: household.id,
      actorUserId: ana.id,
      type: 'expense',
      accountId: acc.id,
      amountCents: 2500,
      categoryId: childCat.id,
      transactionDate: '2026-12-27',
      description: 'Compra',
    });
    const rule = await services.scheduledService.createRule({
      householdId: household.id,
      actorUserId: ana.id,
      type: 'expense',
      accountId: acc.id,
      categoryId: childCat.id,
      name: 'Luz',
      expectedAmountCents: 6000,
      recurrence: 'monthly',
      startDate: '2027-01-05',
    });
    await services.scheduledService.skipOccurrence({
      scheduledRuleId: rule.id,
      occurrenceKey: '2027-01-05',
      actorUserId: ana.id,
    });
    await services.budgetService.createBudget({
      householdId: household.id,
      actorUserId: ana.id,
      name: 'Tope Casa',
      limitCents: 50_000,
      periodType: 'monthly',
      startDate: '2027-01-01',
      accountIds: [acc.id],
      categoryIds: [parentCat.id],
    });

    const entities = await listAllSyncEntities(db, household.id);
    const typesOrder = entities.map((e) => e.entityType);
    expect(typesOrder.indexOf('household')).toBeLessThan(typesOrder.indexOf('user'));
    expect(typesOrder.indexOf('user')).toBeLessThan(typesOrder.indexOf('account'));
    expect(typesOrder.indexOf('account')).toBeLessThan(typesOrder.indexOf('category'));
    expect(typesOrder.indexOf('category')).toBeLessThan(typesOrder.indexOf('transaction'));
    expect(typesOrder.indexOf('transaction')).toBeLessThan(typesOrder.indexOf('scheduled_rule'));
    expect(typesOrder.indexOf('scheduled_rule')).toBeLessThan(
      typesOrder.indexOf('scheduled_occurrence'),
    );
    expect(typesOrder.indexOf('scheduled_occurrence')).toBeLessThan(
      typesOrder.indexOf('budget'),
    );

    // Todas las categorías padre aparecen antes que sus hijas
    const categoryEntities = entities.filter((e) => e.entityType === 'category');
    const seenCatIds = new Set<string>();
    for (const cat of categoryEntities) {
      const p = cat.payload as { id: string; parentId: string | null };
      if (p.parentId !== null) {
        expect(seenCatIds.has(p.parentId)).toBe(true);
      }
      seenCatIds.add(p.id);
    }

    // Budget incluye sus accountIds y categoryIds ordenados
    const budgetEntity = entities.find((e) => e.entityType === 'budget')!;
    expect(budgetEntity.payload).toMatchObject({
      name: 'Tope Casa',
      accountIds: [acc.id],
      categoryIds: [parentCat.id],
    });

    // Watermarks y deltas aplicados
    await upsertEntityWatermark(
      db,
      'account',
      acc.id,
      1,
      JSON.stringify(entities.find((e) => e.entityId === acc.id)!.payload),
      '2026-12-27T12:00:00Z',
    );
    const watermarks = await listEntityWatermarks(db);
    expect(watermarks.get(`account:${acc.id}`)?.syncedRevision).toBe(1);

    expect(await isDeltaApplied(db, 'changes/100_devA_0001.enc')).toBe(false);
    await markDeltaApplied(db, 'changes/100_devA_0001.enc', '2026-12-27T12:00:00Z');
    expect(await isDeltaApplied(db, 'changes/100_devA_0001.enc')).toBe(true);
  });

  it('filtra conflictos abiertos respetando estrictamente la visibilidad personal vs compartida', async () => {
    db = await createInMemorySqliteExecutor();
    const services = await createAppServices(db, { cryptoConfig: FAST_CRYPTO });

    const { household, firstMember: ana } =
      await services.householdService.setupHousehold({
        householdName: 'Casa Priv',
        currency: 'EUR',
        masterPassphrase: 'clave-maestra-priv',
        masterPassphraseConfirm: 'clave-maestra-priv',
        firstMemberName: 'Ana',
        firstMemberPin: '1234',
      });
    const luis = await services.memberService.addMember({
      householdId: household.id,
      name: 'Luis',
      pin: '5678',
    });

    const dummyPayload = {
      id: 'tx-1',
      householdId: household.id,
      type: 'expense' as const,
      accountId: 'acc-1',
      counterpartAccountId: null,
      amountCents: 1000,
      categoryId: null,
      transactionDate: '2026-12-27',
      description: 'X',
      createdByUserId: ana.id,
      recordedAt: '2026-12-27T12:00:00Z',
      isDeleted: false,
      revision: 2,
      createdAt: '2026-12-27T12:00:00Z',
      updatedAt: '2026-12-27T12:00:00Z',
    };

    await upsertSyncConflict(db, {
      id: 'conf-shared',
      householdId: household.id,
      entityType: 'transaction',
      entityId: 'tx-shared',
      reason: 'concurrent_edit',
      localPayload: dummyPayload,
      remotePayload: { ...dummyPayload, amountCents: 2000 },
      remoteRevision: 2,
      visibility: 'shared',
      ownerUserId: null,
      createdAt: '2026-12-27T12:00:00Z',
    });

    await upsertSyncConflict(db, {
      id: 'conf-personal-ana',
      householdId: household.id,
      entityType: 'transaction',
      entityId: 'tx-personal',
      reason: 'concurrent_edit',
      localPayload: dummyPayload,
      remotePayload: { ...dummyPayload, amountCents: 3000 },
      remoteRevision: 2,
      visibility: 'personal',
      ownerUserId: ana.id,
      createdAt: '2026-12-27T12:01:00Z',
    });

    const anaConflicts = await listVisibleSyncConflicts(db, household.id, ana.id);
    expect(anaConflicts.map((c) => c.id)).toEqual([
      'conf-shared',
      'conf-personal-ana',
    ]);

    const luisConflicts = await listVisibleSyncConflicts(db, household.id, luis.id);
    expect(luisConflicts.map((c) => c.id)).toEqual(['conf-shared']);
  });
});
