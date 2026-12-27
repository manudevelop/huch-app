import { computeOccurrenceGuid } from '../../infrastructure/crypto/uuidv5';
import type { SqlExecutor } from '../../infrastructure/db/types';
import { findVisibleAccountById } from '../accounts/accountRepository';
import { findCategoryById } from '../categories/categoryRepository';
import type { ReceiptService } from '../receipts/receiptService';
import {
  findVisibleTransactionById,
  insertTransactionRecord,
  type VisibleTransaction,
} from '../transactions/transactionRepository';
import {
  addDaysIso,
  generateOccurrencesForRule,
  parseIsoDate,
  type BusinessDayRule,
  type CustomIntervalUnit,
  type ScheduleRecurrence,
} from './scheduleCalculator';
import {
  findOccurrenceByRuleAndKey,
  findVisibleScheduledRuleById,
  insertScheduledOccurrenceRecord,
  insertScheduledRuleRecord,
  listResolvedOccurrencesForRules,
  listVisibleScheduledRules,
  setScheduledRuleActiveRecord,
  softDeleteScheduledRuleRecord,
  updateScheduledRuleRecord,
  type ScheduledTransactionType,
  type VisibleScheduledRule,
} from './scheduledRepository';

export interface CreateScheduledRuleInput {
  householdId: string;
  actorUserId: string;
  type: ScheduledTransactionType;
  accountId: string;
  categoryId?: string | null;
  name: string;
  expectedAmountCents: number;
  recurrence: ScheduleRecurrence;
  customIntervalValue?: number | null;
  customIntervalUnit?: CustomIntervalUnit | null;
  startDate: string;
  endDate?: string | null;
  dateWindowDays?: number;
  businessDayRule?: BusinessDayRule;
  description?: string;
}

export interface UpdateScheduledRuleInput {
  ruleId: string;
  actorUserId: string;
  accountId: string;
  categoryId?: string | null;
  name: string;
  expectedAmountCents: number;
  recurrence: ScheduleRecurrence;
  customIntervalValue?: number | null;
  customIntervalUnit?: CustomIntervalUnit | null;
  startDate: string;
  endDate?: string | null;
  dateWindowDays?: number;
  businessDayRule?: BusinessDayRule;
  description?: string;
}

export interface PendingOccurrence {
  occurrenceId: string;
  scheduledRuleId: string;
  occurrenceKey: string;
  expectedDate: string;
  expectedEndDate: string | null;
  isOverdue: boolean;
  type: ScheduledTransactionType;
  accountId: string;
  accountName: string;
  accountVisibility: 'shared' | 'personal';
  categoryId: string | null;
  categoryName: string | null;
  parentCategoryName: string | null;
  name: string;
  expectedAmountCents: number;
  description: string;
}

export interface ListPendingOptions {
  referenceDate?: string;
  horizonDays?: number;
}

export interface ConfirmOccurrenceInput {
  scheduledRuleId: string;
  occurrenceKey: string;
  actorUserId: string;
  amountCents?: number;
  transactionDate?: string;
  description?: string;
  receiptFile?: Blob | null;
}

export interface SkipOccurrenceInput {
  scheduledRuleId: string;
  occurrenceKey: string;
  actorUserId: string;
}

export interface ScheduledService {
  listVisibleRules(
    householdId: string,
    viewerUserId: string,
  ): Promise<VisibleScheduledRule[]>;
  createRule(input: CreateScheduledRuleInput): Promise<VisibleScheduledRule>;
  updateRule(input: UpdateScheduledRuleInput): Promise<VisibleScheduledRule>;
  setRuleActive(
    ruleId: string,
    actorUserId: string,
    isActive: boolean,
  ): Promise<VisibleScheduledRule>;
  deleteRule(ruleId: string, actorUserId: string): Promise<void>;
  listPendingOccurrences(
    householdId: string,
    viewerUserId: string,
    options?: ListPendingOptions,
  ): Promise<PendingOccurrence[]>;
  confirmOccurrence(input: ConfirmOccurrenceInput): Promise<VisibleTransaction>;
  skipOccurrence(input: SkipOccurrenceInput): Promise<{ occurrenceId: string }>;
}

export interface ScheduledServiceDeps {
  db: SqlExecutor;
  receiptService?: ReceiptService;
}

const ACCESS_ERROR = 'La planificación no existe o no tienes acceso.';
const DEFAULT_HORIZON_DAYS = 30;

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function validateRuleFields(fields: {
  name: string;
  expectedAmountCents: number;
  recurrence: ScheduleRecurrence;
  customIntervalValue: number | null;
  customIntervalUnit: CustomIntervalUnit | null;
  startDate: string;
  endDate: string | null;
  dateWindowDays: number;
}): void {
  if (!fields.name.trim()) {
    throw new Error('El nombre de la planificación es obligatorio.');
  }
  if (!Number.isSafeInteger(fields.expectedAmountCents) || fields.expectedAmountCents <= 0) {
    throw new Error('El importe orientativo debe ser mayor que cero.');
  }
  parseIsoDate(fields.startDate);
  if (fields.endDate) {
    parseIsoDate(fields.endDate);
    if (fields.endDate < fields.startDate) {
      throw new Error('La fecha de fin no puede ser anterior a la fecha de inicio.');
    }
  }
  if (!Number.isSafeInteger(fields.dateWindowDays) || fields.dateWindowDays < 0) {
    throw new Error('La ventana de días debe ser un entero mayor o igual que cero.');
  }
  if (fields.recurrence === 'custom') {
    if (
      fields.customIntervalValue === null ||
      !Number.isSafeInteger(fields.customIntervalValue) ||
      fields.customIntervalValue < 1 ||
      !fields.customIntervalUnit
    ) {
      throw new Error(
        'El periodo personalizado requiere un intervalo entero positivo y una unidad válida.',
      );
    }
  }
}

export function createScheduledService({
  db,
  receiptService,
}: ScheduledServiceDeps): ScheduledService {
  async function validateCategory(
    householdId: string,
    type: ScheduledTransactionType,
    categoryId: string | null,
  ): Promise<void> {
    if (!categoryId) {
      return;
    }
    const category = await findCategoryById(db, categoryId);
    if (!category || category.householdId !== householdId) {
      throw new Error('La categoría seleccionada no existe.');
    }
    if (category.kind !== type) {
      throw new Error('La categoría seleccionada no coincide con el tipo de planificación.');
    }
  }

  return {
    async listVisibleRules(
      householdId: string,
      viewerUserId: string,
    ): Promise<VisibleScheduledRule[]> {
      return listVisibleScheduledRules(db, householdId, viewerUserId);
    },

    async createRule(input: CreateScheduledRuleInput): Promise<VisibleScheduledRule> {
      const customIntervalValue =
        input.recurrence === 'custom' ? (input.customIntervalValue ?? null) : null;
      const customIntervalUnit =
        input.recurrence === 'custom' ? (input.customIntervalUnit ?? null) : null;
      const dateWindowDays = input.dateWindowDays ?? 0;
      const businessDayRule = input.businessDayRule ?? 'none';
      const endDate = input.endDate?.trim() ? input.endDate.trim() : null;

      validateRuleFields({
        name: input.name,
        expectedAmountCents: input.expectedAmountCents,
        recurrence: input.recurrence,
        customIntervalValue,
        customIntervalUnit,
        startDate: input.startDate,
        endDate,
        dateWindowDays,
      });

      const account = await findVisibleAccountById(
        db,
        input.accountId,
        input.actorUserId,
      );
      if (!account || account.householdId !== input.householdId || account.isArchived) {
        throw new Error('La cuenta seleccionada no está disponible.');
      }

      const categoryId = input.categoryId ?? null;
      await validateCategory(input.householdId, input.type, categoryId);

      const now = new Date().toISOString();
      const id = globalThis.crypto.randomUUID();
      await insertScheduledRuleRecord(db, {
        id,
        householdId: input.householdId,
        type: input.type,
        accountId: account.id,
        categoryId,
        name: input.name.trim(),
        expectedAmountCents: input.expectedAmountCents,
        recurrence: input.recurrence,
        customIntervalValue,
        customIntervalUnit,
        startDate: input.startDate,
        endDate,
        dateWindowDays,
        businessDayRule,
        description: (input.description ?? '').trim(),
        isActive: true,
        isDeleted: false,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });

      const created = await findVisibleScheduledRuleById(db, id, input.actorUserId);
      if (!created) {
        throw new Error('No se pudo recuperar la planificación creada.');
      }
      return created;
    },

    async updateRule(input: UpdateScheduledRuleInput): Promise<VisibleScheduledRule> {
      const existing = await findVisibleScheduledRuleById(
        db,
        input.ruleId,
        input.actorUserId,
      );
      if (!existing) {
        throw new Error(ACCESS_ERROR);
      }

      const customIntervalValue =
        input.recurrence === 'custom' ? (input.customIntervalValue ?? null) : null;
      const customIntervalUnit =
        input.recurrence === 'custom' ? (input.customIntervalUnit ?? null) : null;
      const dateWindowDays = input.dateWindowDays ?? 0;
      const businessDayRule = input.businessDayRule ?? 'none';
      const endDate = input.endDate?.trim() ? input.endDate.trim() : null;

      validateRuleFields({
        name: input.name,
        expectedAmountCents: input.expectedAmountCents,
        recurrence: input.recurrence,
        customIntervalValue,
        customIntervalUnit,
        startDate: input.startDate,
        endDate,
        dateWindowDays,
      });

      const account = await findVisibleAccountById(
        db,
        input.accountId,
        input.actorUserId,
      );
      if (!account || account.householdId !== existing.householdId || account.isArchived) {
        throw new Error('La cuenta seleccionada no está disponible.');
      }

      const categoryId = input.categoryId ?? null;
      await validateCategory(existing.householdId, existing.type, categoryId);

      await updateScheduledRuleRecord(db, {
        id: existing.id,
        accountId: account.id,
        categoryId,
        name: input.name.trim(),
        expectedAmountCents: input.expectedAmountCents,
        recurrence: input.recurrence,
        customIntervalValue,
        customIntervalUnit,
        startDate: input.startDate,
        endDate,
        dateWindowDays,
        businessDayRule,
        description: (input.description ?? '').trim(),
        updatedAt: new Date().toISOString(),
      });

      const updated = await findVisibleScheduledRuleById(
        db,
        existing.id,
        input.actorUserId,
      );
      if (!updated) {
        throw new Error(ACCESS_ERROR);
      }
      return updated;
    },

    async setRuleActive(
      ruleId: string,
      actorUserId: string,
      isActive: boolean,
    ): Promise<VisibleScheduledRule> {
      const existing = await findVisibleScheduledRuleById(db, ruleId, actorUserId);
      if (!existing) {
        throw new Error(ACCESS_ERROR);
      }

      await setScheduledRuleActiveRecord(
        db,
        existing.id,
        isActive,
        new Date().toISOString(),
      );

      const updated = await findVisibleScheduledRuleById(db, existing.id, actorUserId);
      if (!updated) {
        throw new Error(ACCESS_ERROR);
      }
      return updated;
    },

    async deleteRule(ruleId: string, actorUserId: string): Promise<void> {
      const existing = await findVisibleScheduledRuleById(db, ruleId, actorUserId);
      if (!existing) {
        throw new Error(ACCESS_ERROR);
      }

      await softDeleteScheduledRuleRecord(db, existing.id, new Date().toISOString());
    },

    async listPendingOccurrences(
      householdId: string,
      viewerUserId: string,
      options: ListPendingOptions = {},
    ): Promise<PendingOccurrence[]> {
      const referenceDate = options.referenceDate ?? getTodayIso();
      const horizonDays = options.horizonDays ?? DEFAULT_HORIZON_DAYS;
      const horizonDate = addDaysIso(referenceDate, Math.max(0, horizonDays));

      const rules = (await listVisibleScheduledRules(db, householdId, viewerUserId)).filter(
        (r) => r.isActive && !r.accountIsArchived,
      );
      if (rules.length === 0) {
        return [];
      }

      const resolved = await listResolvedOccurrencesForRules(
        db,
        rules.map((r) => r.id),
      );
      const resolvedKeys = new Set(
        resolved.map((o) => `${o.scheduledRuleId}|${o.occurrenceKey}`),
      );

      const pending: PendingOccurrence[] = [];

      for (const rule of rules) {
        const occurrences = generateOccurrencesForRule(
          {
            recurrence: rule.recurrence,
            customIntervalValue: rule.customIntervalValue,
            customIntervalUnit: rule.customIntervalUnit,
            startDate: rule.startDate,
            endDate: rule.endDate,
            dateWindowDays: rule.dateWindowDays,
            businessDayRule: rule.businessDayRule,
          },
          referenceDate,
          horizonDate,
        );

        for (const occ of occurrences) {
          if (resolvedKeys.has(`${rule.id}|${occ.occurrenceKey}`)) {
            continue;
          }
          const occurrenceId = await computeOccurrenceGuid(
            rule.id,
            occ.occurrenceKey,
            rule.accountId,
          );
          pending.push({
            occurrenceId,
            scheduledRuleId: rule.id,
            occurrenceKey: occ.occurrenceKey,
            expectedDate: occ.expectedDate,
            expectedEndDate: occ.expectedEndDate,
            isOverdue: occ.isOverdue,
            type: rule.type,
            accountId: rule.accountId,
            accountName: rule.accountName,
            accountVisibility: rule.accountVisibility,
            categoryId: rule.categoryId,
            categoryName: rule.categoryName,
            parentCategoryName: rule.parentCategoryName,
            name: rule.name,
            expectedAmountCents: rule.expectedAmountCents,
            description: rule.description,
          });
        }
      }

      pending.sort((a, b) => {
        if (a.expectedDate !== b.expectedDate) {
          return a.expectedDate.localeCompare(b.expectedDate);
        }
        return a.name.localeCompare(b.name, 'es');
      });

      return pending;
    },

    async confirmOccurrence(
      input: ConfirmOccurrenceInput,
    ): Promise<VisibleTransaction> {
      const rule = await findVisibleScheduledRuleById(
        db,
        input.scheduledRuleId,
        input.actorUserId,
      );
      if (!rule) {
        throw new Error(ACCESS_ERROR);
      }
      if (rule.accountIsArchived) {
        throw new Error('La cuenta asociada a esta planificación está archivada.');
      }

      parseIsoDate(input.occurrenceKey);
      const amountCents = input.amountCents ?? rule.expectedAmountCents;
      if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
        throw new Error('El importe del movimiento debe ser mayor que cero.');
      }
      const transactionDate = input.transactionDate ?? input.occurrenceKey;
      parseIsoDate(transactionDate);

      const existing = await findOccurrenceByRuleAndKey(
        db,
        rule.id,
        input.occurrenceKey,
      );
      if (existing) {
        throw new Error('Esta ocurrencia ya fue confirmada u omitida anteriormente.');
      }

      const occurrenceId = await computeOccurrenceGuid(
        rule.id,
        input.occurrenceKey,
        rule.accountId,
      );
      const now = new Date().toISOString();
      const description =
        input.description !== undefined
          ? input.description.trim()
          : (rule.description || rule.name).trim();

      await db.transaction(async (tx) => {
        await insertTransactionRecord(tx, {
          id: occurrenceId,
          householdId: rule.householdId,
          type: rule.type,
          accountId: rule.accountId,
          counterpartAccountId: null,
          amountCents,
          categoryId: rule.categoryId,
          transactionDate,
          description,
          createdByUserId: input.actorUserId,
          recordedAt: now,
          isDeleted: false,
          revision: 1,
          createdAt: now,
          updatedAt: now,
        });

        await insertScheduledOccurrenceRecord(tx, {
          id: occurrenceId,
          householdId: rule.householdId,
          scheduledRuleId: rule.id,
          occurrenceKey: input.occurrenceKey,
          status: 'confirmed',
          transactionId: occurrenceId,
          actedByUserId: input.actorUserId,
          actedAt: now,
          revision: 1,
          createdAt: now,
          updatedAt: now,
        });
      });

      if (input.receiptFile && receiptService) {
        await receiptService.attachReceipt({
          transactionId: occurrenceId,
          actorUserId: input.actorUserId,
          file: input.receiptFile,
        });
      }

      const created = await findVisibleTransactionById(
        db,
        occurrenceId,
        input.actorUserId,
      );
      if (!created) {
        throw new Error('No se pudo recuperar el movimiento confirmado.');
      }
      return created;
    },

    async skipOccurrence(
      input: SkipOccurrenceInput,
    ): Promise<{ occurrenceId: string }> {
      const rule = await findVisibleScheduledRuleById(
        db,
        input.scheduledRuleId,
        input.actorUserId,
      );
      if (!rule) {
        throw new Error(ACCESS_ERROR);
      }

      parseIsoDate(input.occurrenceKey);
      const existing = await findOccurrenceByRuleAndKey(
        db,
        rule.id,
        input.occurrenceKey,
      );
      if (existing) {
        throw new Error('Esta ocurrencia ya fue confirmada u omitida anteriormente.');
      }

      const occurrenceId = await computeOccurrenceGuid(
        rule.id,
        input.occurrenceKey,
        rule.accountId,
      );
      const now = new Date().toISOString();

      await insertScheduledOccurrenceRecord(db, {
        id: occurrenceId,
        householdId: rule.householdId,
        scheduledRuleId: rule.id,
        occurrenceKey: input.occurrenceKey,
        status: 'skipped',
        transactionId: null,
        actedByUserId: input.actorUserId,
        actedAt: now,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });

      return { occurrenceId };
    },
  };
}
