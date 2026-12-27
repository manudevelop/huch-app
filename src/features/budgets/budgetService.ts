import type { SqlExecutor } from '../../infrastructure/db/types';
import { findVisibleAccountById } from '../accounts/accountRepository';
import {
  findCategoryById,
  listCategoryRecords,
  type Category,
} from '../categories/categoryRepository';
import { expandCategoryIds } from '../categories/categoryService';
import { parseIsoDate } from '../scheduled/scheduleCalculator';
import { resolveBudgetPeriod, type BudgetPeriodType } from './budgetPeriod';
import {
  findVisibleBudgetById,
  insertBudgetRecord,
  listVisibleBudgetRecords,
  queryBudgetSpentCents,
  softDeleteBudgetRecord,
  updateBudgetRecord,
  type BudgetWithRelations,
} from './budgetRepository';

export type BudgetStatus = 'ok' | 'warning' | 'exceeded';

export interface BudgetProgress {
  id: string;
  householdId: string;
  name: string;
  limitCents: number;
  periodType: BudgetPeriodType;
  startDate: string;
  endDate: string | null;
  periodStart: string;
  periodEnd: string;
  visibility: 'shared' | 'personal';
  ownerUserId: string | null;
  accountIds: string[];
  accountNames: string[];
  categoryIds: string[];
  categoryNames: string[];
  spentCents: number;
  remainingCents: number;
  percentUsed: number;
  status: BudgetStatus;
  revision: number;
}

export interface CreateBudgetInput {
  householdId: string;
  actorUserId: string;
  name: string;
  limitCents: number;
  periodType: BudgetPeriodType;
  startDate: string;
  endDate?: string | null;
  accountIds: readonly string[];
  categoryIds: readonly string[];
}

export interface UpdateBudgetInput {
  budgetId: string;
  actorUserId: string;
  name: string;
  limitCents: number;
  periodType: BudgetPeriodType;
  startDate: string;
  endDate?: string | null;
  accountIds: readonly string[];
  categoryIds: readonly string[];
}

export interface ListBudgetsOptions {
  referenceDate?: string;
}

export interface BudgetService {
  listVisibleBudgets(
    householdId: string,
    viewerUserId: string,
    options?: ListBudgetsOptions,
  ): Promise<BudgetProgress[]>;
  createBudget(input: CreateBudgetInput): Promise<BudgetProgress>;
  updateBudget(input: UpdateBudgetInput): Promise<BudgetProgress>;
  deleteBudget(budgetId: string, actorUserId: string): Promise<void>;
}

const ACCESS_ERROR = 'El presupuesto no existe o no tienes acceso.';

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function deriveStatus(spentCents: number, limitCents: number): BudgetStatus {
  if (spentCents > limitCents) {
    return 'exceeded';
  }
  if (spentCents * 100 >= limitCents * 80) {
    return 'warning';
  }
  return 'ok';
}

export function createBudgetService(db: SqlExecutor): BudgetService {
  async function validateAccountsAndDeriveVisibility(
    householdId: string,
    actorUserId: string,
    rawAccountIds: readonly string[],
    rejectArchived: boolean,
  ): Promise<{
    accountIds: string[];
    visibility: 'shared' | 'personal';
    ownerUserId: string | null;
  }> {
    const accountIds = Array.from(new Set(rawAccountIds));
    if (accountIds.length === 0) {
      throw new Error('Selecciona al menos una cuenta para el presupuesto.');
    }

    let hasPersonal = false;
    for (const accId of accountIds) {
      const account = await findVisibleAccountById(db, accId, actorUserId);
      if (
        !account ||
        account.householdId !== householdId ||
        (rejectArchived && account.isArchived)
      ) {
        throw new Error('Una de las cuentas seleccionadas no está disponible.');
      }
      if (account.visibility === 'personal') {
        hasPersonal = true;
      }
    }

    return {
      accountIds,
      visibility: hasPersonal ? 'personal' : 'shared',
      ownerUserId: hasPersonal ? actorUserId : null,
    };
  }

  async function validateExpenseCategories(
    householdId: string,
    rawCategoryIds: readonly string[],
  ): Promise<string[]> {
    const categoryIds = Array.from(new Set(rawCategoryIds));
    if (categoryIds.length === 0) {
      throw new Error('Selecciona al menos una categoría de gasto para el presupuesto.');
    }

    for (const catId of categoryIds) {
      const cat = await findCategoryById(db, catId);
      if (!cat || cat.householdId !== householdId) {
        throw new Error('Una de las categorías seleccionadas no existe.');
      }
      if (cat.kind !== 'expense') {
        throw new Error('Los presupuestos solo admiten categorías de tipo gasto.');
      }
    }

    return categoryIds;
  }

  function validateCommonFields(fields: {
    name: string;
    limitCents: number;
    periodType: BudgetPeriodType;
    startDate: string;
    endDate: string | null;
  }): void {
    if (!fields.name.trim()) {
      throw new Error('El nombre del presupuesto es obligatorio.');
    }
    if (!Number.isSafeInteger(fields.limitCents) || fields.limitCents <= 0) {
      throw new Error('El límite del presupuesto debe ser mayor que cero.');
    }
    parseIsoDate(fields.startDate);
    if (fields.periodType === 'custom') {
      if (!fields.endDate) {
        throw new Error('Un presupuesto personalizado requiere una fecha de fin.');
      }
      parseIsoDate(fields.endDate);
      if (fields.endDate < fields.startDate) {
        throw new Error('La fecha de fin no puede ser anterior a la fecha de inicio.');
      }
    } else if (fields.endDate) {
      parseIsoDate(fields.endDate);
    }
  }

  async function computeProgress(
    budget: BudgetWithRelations,
    allCategories: readonly Category[],
    referenceDate: string,
  ): Promise<BudgetProgress> {
    const { periodStart, periodEnd } = resolveBudgetPeriod(
      budget.periodType,
      budget.startDate,
      budget.endDate,
      referenceDate,
    );
    const expandedCategoryIds = Array.from(
      expandCategoryIds(allCategories, budget.categoryIds),
    );
    const spentCents = await queryBudgetSpentCents(db, {
      householdId: budget.householdId,
      accountIds: budget.accountIds,
      expandedCategoryIds,
      periodStart,
      periodEnd,
    });
    const remainingCents = budget.limitCents - spentCents;
    const percentUsed = Math.round((spentCents / budget.limitCents) * 100);

    return {
      ...budget,
      periodStart,
      periodEnd,
      spentCents,
      remainingCents,
      percentUsed,
      status: deriveStatus(spentCents, budget.limitCents),
    };
  }

  return {
    async listVisibleBudgets(
      householdId: string,
      viewerUserId: string,
      options: ListBudgetsOptions = {},
    ): Promise<BudgetProgress[]> {
      const referenceDate = options.referenceDate ?? getTodayIso();
      parseIsoDate(referenceDate);

      const [budgets, allCategories] = await Promise.all([
        listVisibleBudgetRecords(db, householdId, viewerUserId),
        listCategoryRecords(db, householdId, true),
      ]);

      return Promise.all(
        budgets.map((budget) =>
          computeProgress(budget, allCategories, referenceDate),
        ),
      );
    },

    async createBudget(input: CreateBudgetInput): Promise<BudgetProgress> {
      const endDate =
        input.periodType === 'custom'
          ? (input.endDate?.trim() || null)
          : null;

      validateCommonFields({
        name: input.name,
        limitCents: input.limitCents,
        periodType: input.periodType,
        startDate: input.startDate,
        endDate,
      });

      const [{ accountIds, visibility, ownerUserId }, categoryIds] =
        await Promise.all([
          validateAccountsAndDeriveVisibility(
            input.householdId,
            input.actorUserId,
            input.accountIds,
            true,
          ),
          validateExpenseCategories(input.householdId, input.categoryIds),
        ]);

      const now = new Date().toISOString();
      const id = globalThis.crypto.randomUUID();
      await db.transaction(async (tx) => {
        await insertBudgetRecord(
          tx,
          {
            id,
            householdId: input.householdId,
            name: input.name.trim(),
            limitCents: input.limitCents,
            periodType: input.periodType,
            startDate: input.startDate,
            endDate,
            visibility,
            ownerUserId,
            isDeleted: false,
            revision: 1,
            createdAt: now,
            updatedAt: now,
          },
          accountIds,
          categoryIds,
        );
      });

      const created = await findVisibleBudgetById(db, id, input.actorUserId);
      if (!created) {
        throw new Error('No se pudo recuperar el presupuesto creado.');
      }
      const allCategories = await listCategoryRecords(db, input.householdId, true);
      return computeProgress(created, allCategories, getTodayIso());
    },

    async updateBudget(input: UpdateBudgetInput): Promise<BudgetProgress> {
      const existing = await findVisibleBudgetById(
        db,
        input.budgetId,
        input.actorUserId,
      );
      if (!existing) {
        throw new Error(ACCESS_ERROR);
      }

      const endDate =
        input.periodType === 'custom'
          ? (input.endDate?.trim() || null)
          : null;

      validateCommonFields({
        name: input.name,
        limitCents: input.limitCents,
        periodType: input.periodType,
        startDate: input.startDate,
        endDate,
      });

      const [{ accountIds, visibility, ownerUserId }, categoryIds] =
        await Promise.all([
          validateAccountsAndDeriveVisibility(
            existing.householdId,
            input.actorUserId,
            input.accountIds,
            false,
          ),
          validateExpenseCategories(existing.householdId, input.categoryIds),
        ]);

      await db.transaction(async (tx) => {
        await updateBudgetRecord(tx, {
          id: existing.id,
          name: input.name.trim(),
          limitCents: input.limitCents,
          periodType: input.periodType,
          startDate: input.startDate,
          endDate,
          visibility,
          ownerUserId,
          accountIds,
          categoryIds,
          updatedAt: new Date().toISOString(),
        });
      });

      const updated = await findVisibleBudgetById(
        db,
        existing.id,
        input.actorUserId,
      );
      if (!updated) {
        throw new Error(ACCESS_ERROR);
      }
      const allCategories = await listCategoryRecords(
        db,
        existing.householdId,
        true,
      );
      return computeProgress(updated, allCategories, getTodayIso());
    },

    async deleteBudget(budgetId: string, actorUserId: string): Promise<void> {
      const existing = await findVisibleBudgetById(db, budgetId, actorUserId);
      if (!existing) {
        throw new Error(ACCESS_ERROR);
      }
      await softDeleteBudgetRecord(db, existing.id, new Date().toISOString());
    },
  };
}
