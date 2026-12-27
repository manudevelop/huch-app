import { afterEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../../infrastructure/db/migrations';
import { createInMemorySqliteExecutor } from '../../infrastructure/db/sqliteMemory';
import type { SqlExecutor } from '../../infrastructure/db/types';
import { createHouseholdService } from '../household/householdService';
import {
  buildCategoryTree,
  createCategoryService,
  expandCategoryIds,
} from './categoryService';

const FAST_CRYPTO = { masterKeyIterations: 1000, pinIterations: 1000 };

describe('categoryService', () => {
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
    const householdService = createHouseholdService(db, FAST_CRYPTO);
    const categoryService = createCategoryService(db);

    const { household } = await householdService.setupHousehold({
      householdName: 'Casa Ruiz',
      currency: 'EUR',
      masterPassphrase: 'clave-maestra-segura',
      masterPassphraseConfirm: 'clave-maestra-segura',
      firstMemberName: 'Ana',
      firstMemberPin: '1234',
    });

    return { db, household, categoryService };
  }

  it('precarga de forma idempotente el catálogo inicial de 2 niveles sin duplicarlo aunque se archiven categorías', async () => {
    const { household, categoryService } = await setup();

    await categoryService.ensureDefaultCategories(household.id);
    const firstList = await categoryService.listCategories(household.id, {
      includeArchived: true,
    });

    const tree = buildCategoryTree(firstList);
    const casa = tree.find((node) => node.name === 'Casa');
    expect(casa).toBeDefined();
    expect(casa?.kind).toBe('expense');
    expect(casa?.children.map((c) => c.name)).toEqual(
      expect.arrayContaining(['Alquiler / Hipoteca', 'Electricidad', 'Agua', 'Telecomunicaciones']),
    );
    expect(tree.some((node) => node.kind === 'income')).toBe(true);

    // Segunda ejecución: idempotente
    await categoryService.ensureDefaultCategories(household.id);
    const secondList = await categoryService.listCategories(household.id, {
      includeArchived: true,
    });
    expect(secondList).toHaveLength(firstList.length);

    // Incluso si archivamos todas las categorías padre, no regenera semillas
    for (const parent of tree) {
      await categoryService.archiveCategory(parent.id);
    }
    await categoryService.ensureDefaultCategories(household.id);
    const afterArchive = await categoryService.listCategories(household.id, {
      includeArchived: true,
    });
    expect(afterArchive).toHaveLength(firstList.length);
  });

  it('crea categorías padre y subcategorías compartidas, garantiza coherencia de kind y rechaza 3er nivel', async () => {
    const { household, categoryService } = await setup();

    const parent = await categoryService.createCategory({
      householdId: household.id,
      name: '  Mascotas ',
      kind: 'expense',
    });
    expect(parent.name).toBe('Mascotas');
    expect(parent.parentId).toBeNull();
    expect(parent.kind).toBe('expense');

    // Subcategoría hereda tipo del padre
    const child = await categoryService.createCategory({
      householdId: household.id,
      parentId: parent.id,
      name: 'Veterinario',
    });
    expect(child.parentId).toBe(parent.id);
    expect(child.kind).toBe('expense');

    // Tipo incompatible con el padre -> rechazo
    await expect(
      categoryService.createCategory({
        householdId: household.id,
        parentId: parent.id,
        name: 'Premio',
        kind: 'income',
      }),
    ).rejects.toThrow(/mismo tipo/i);

    // 3er nivel -> rechazo
    await expect(
      categoryService.createCategory({
        householdId: household.id,
        parentId: child.id,
        name: 'Vacunas',
      }),
    ).rejects.toThrow(/2 niveles/i);
  });

  it('renombra, archiva padre en cascada hacia subcategorías y restaura coherentemente el padre si se restaura una hija', async () => {
    const { household, categoryService } = await setup();

    const parent = await categoryService.createCategory({
      householdId: household.id,
      name: 'Casa',
      kind: 'expense',
    });
    const childA = await categoryService.createCategory({
      householdId: household.id,
      parentId: parent.id,
      name: 'Luz',
    });
    const childB = await categoryService.createCategory({
      householdId: household.id,
      parentId: parent.id,
      name: 'Internet',
    });

    const renamed = await categoryService.renameCategory(childA.id, 'Electricidad');
    expect(renamed.name).toBe('Electricidad');
    expect(renamed.revision).toBe(2);

    // Archivar padre archiva también a sus hijas
    await categoryService.archiveCategory(parent.id);
    const active = await categoryService.listCategories(household.id);
    expect(active).toEqual([]);

    const all = await categoryService.listCategories(household.id, {
      includeArchived: true,
    });
    expect(all.every((c) => c.isArchived)).toBe(true);

    // Restaurar hija restaura también al padre para evitar huérfanas activas bajo padre archivado
    await categoryService.restoreCategory(childB.id);
    const activeAfterRestore = await categoryService.listCategories(household.id);
    expect(activeAfterRestore.map((c) => c.id)).toEqual(
      expect.arrayContaining([parent.id, childB.id]),
    );
    expect(activeAfterRestore.map((c) => c.id)).not.toContain(childA.id);
  });

  it('expande categorías padre a todas sus subcategorías sin duplicados', async () => {
    const { household, categoryService } = await setup();

    const casa = await categoryService.createCategory({
      householdId: household.id,
      name: 'Casa',
      kind: 'expense',
    });
    const alquiler = await categoryService.createCategory({
      householdId: household.id,
      parentId: casa.id,
      name: 'Alquiler',
    });
    const luz = await categoryService.createCategory({
      householdId: household.id,
      parentId: casa.id,
      name: 'Electricidad',
    });
    const ocio = await categoryService.createCategory({
      householdId: household.id,
      name: 'Ocio',
      kind: 'expense',
    });

    const flat = await categoryService.listCategories(household.id);
    const expanded = expandCategoryIds(flat, [casa.id, luz.id]);

    expect(expanded.size).toBe(3);
    expect(expanded.has(casa.id)).toBe(true);
    expect(expanded.has(alquiler.id)).toBe(true);
    expect(expanded.has(luz.id)).toBe(true);
    expect(expanded.has(ocio.id)).toBe(false);
  });
});
