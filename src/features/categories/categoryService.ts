import type { SqlExecutor } from '../../infrastructure/db/types';
import {
  archiveCategoryWithChildrenRecord,
  countAllHouseholdCategories,
  findCategoryById,
  insertCategoryRecord,
  listCategoryRecords,
  restoreCategoryRecord,
  updateCategoryNameRecord,
  type Category,
  type CategoryKind,
} from './categoryRepository';
import { DEFAULT_CATEGORY_SEEDS } from './defaultCategories';

export interface CategoryTreeNode extends Category {
  children: Category[];
}

export interface CreateCategoryInput {
  householdId: string;
  name: string;
  kind?: CategoryKind;
  parentId?: string | null;
}

export interface ListCategoriesOptions {
  includeArchived?: boolean;
}

export interface CategoryService {
  ensureDefaultCategories(householdId: string): Promise<void>;
  listCategories(
    householdId: string,
    options?: ListCategoriesOptions,
  ): Promise<Category[]>;
  createCategory(input: CreateCategoryInput): Promise<Category>;
  renameCategory(categoryId: string, newName: string): Promise<Category>;
  archiveCategory(categoryId: string): Promise<void>;
  restoreCategory(categoryId: string): Promise<Category>;
}

export function buildCategoryTree(flat: readonly Category[]): CategoryTreeNode[] {
  const parents = flat.filter((c) => c.parentId === null);
  const childrenByParent = new Map<string, Category[]>();

  for (const cat of flat) {
    if (cat.parentId !== null) {
      const list = childrenByParent.get(cat.parentId) ?? [];
      list.push(cat);
      childrenByParent.set(cat.parentId, list);
    }
  }

  return parents.map((parent) => ({
    ...parent,
    children: childrenByParent.get(parent.id) ?? [],
  }));
}

export function expandCategoryIds(
  flat: readonly Category[],
  selectedIds: readonly string[],
): Set<string> {
  const expanded = new Set<string>(selectedIds);

  for (const category of flat) {
    if (category.parentId !== null && expanded.has(category.parentId)) {
      expanded.add(category.id);
    }
  }

  return expanded;
}

export function createCategoryService(db: SqlExecutor): CategoryService {
  return {
    async ensureDefaultCategories(householdId: string): Promise<void> {
      const existingCount = await countAllHouseholdCategories(db, householdId);
      if (existingCount > 0) {
        return;
      }

      const now = new Date().toISOString();
      await db.transaction(async (tx) => {
        const recheck = await countAllHouseholdCategories(tx, householdId);
        if (recheck > 0) {
          return;
        }

        for (const seed of DEFAULT_CATEGORY_SEEDS) {
          const parentId = globalThis.crypto.randomUUID();
          await insertCategoryRecord(tx, {
            id: parentId,
            householdId,
            parentId: null,
            name: seed.name,
            kind: seed.kind,
            isArchived: false,
            revision: 1,
            createdAt: now,
            updatedAt: now,
          });

          for (const childName of seed.children) {
            await insertCategoryRecord(tx, {
              id: globalThis.crypto.randomUUID(),
              householdId,
              parentId,
              name: childName,
              kind: seed.kind,
              isArchived: false,
              revision: 1,
              createdAt: now,
              updatedAt: now,
            });
          }
        }
      });
    },

    async listCategories(
      householdId: string,
      options: ListCategoriesOptions = {},
    ): Promise<Category[]> {
      return listCategoryRecords(db, householdId, options.includeArchived ?? false);
    },

    async createCategory(input: CreateCategoryInput): Promise<Category> {
      const name = input.name.trim();
      if (!name) {
        throw new Error('El nombre de la categoría es obligatorio.');
      }

      const parentId = input.parentId ?? null;
      let resolvedKind: CategoryKind;

      if (parentId !== null) {
        const parent = await findCategoryById(db, parentId);
        if (!parent || parent.householdId !== input.householdId) {
          throw new Error('La categoría padre seleccionada no existe.');
        }
        if (parent.parentId !== null) {
          throw new Error(
            'El árbol de categorías admite como máximo 2 niveles (categoría y subcategoría).',
          );
        }
        if (parent.isArchived) {
          throw new Error('No se pueden añadir subcategorías bajo una categoría archivada.');
        }
        if (input.kind && input.kind !== parent.kind) {
          throw new Error(
            'La subcategoría debe tener el mismo tipo (gasto o ingreso) que su categoría padre.',
          );
        }
        resolvedKind = parent.kind;
      } else {
        if (input.kind !== 'expense' && input.kind !== 'income') {
          throw new Error('Indica si la categoría es de gasto o de ingreso.');
        }
        resolvedKind = input.kind;
      }

      const now = new Date().toISOString();
      const category: Category = {
        id: globalThis.crypto.randomUUID(),
        householdId: input.householdId,
        parentId,
        name,
        kind: resolvedKind,
        isArchived: false,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      };

      await insertCategoryRecord(db, category);
      return category;
    },

    async renameCategory(categoryId: string, newName: string): Promise<Category> {
      const name = newName.trim();
      if (!name) {
        throw new Error('El nombre de la categoría es obligatorio.');
      }

      const existing = await findCategoryById(db, categoryId);
      if (!existing) {
        throw new Error('La categoría no existe.');
      }

      await updateCategoryNameRecord(db, categoryId, name, new Date().toISOString());
      const updated = await findCategoryById(db, categoryId);
      if (!updated) {
        throw new Error('No se pudo recuperar la categoría actualizada.');
      }
      return updated;
    },

    async archiveCategory(categoryId: string): Promise<void> {
      const existing = await findCategoryById(db, categoryId);
      if (!existing) {
        throw new Error('La categoría no existe.');
      }

      const now = new Date().toISOString();
      await db.transaction(async (tx) => {
        await archiveCategoryWithChildrenRecord(tx, categoryId, now);
      });
    },

    async restoreCategory(categoryId: string): Promise<Category> {
      const existing = await findCategoryById(db, categoryId);
      if (!existing) {
        throw new Error('La categoría no existe.');
      }

      const now = new Date().toISOString();
      await db.transaction(async (tx) => {
        if (existing.parentId !== null) {
          const parent = await findCategoryById(tx, existing.parentId);
          if (parent && parent.isArchived) {
            await restoreCategoryRecord(tx, parent.id, now);
          }
        }
        await restoreCategoryRecord(tx, categoryId, now);
      });

      const updated = await findCategoryById(db, categoryId);
      if (!updated) {
        throw new Error('No se pudo recuperar la categoría restaurada.');
      }
      return updated;
    },
  };
}
