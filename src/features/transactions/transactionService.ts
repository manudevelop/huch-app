import type { SqlExecutor } from '../../infrastructure/db/types';
import type { ReceiptBlobStore } from '../../infrastructure/storage/receiptBlobStore';
import { findVisibleAccountById } from '../accounts/accountRepository';
import {
  findCategoryById,
  listCategoryRecords,
} from '../categories/categoryRepository';
import { expandCategoryIds } from '../categories/categoryService';
import {
  findActiveReceiptByTransactionId,
  softDeleteReceiptRecord,
} from '../receipts/receiptRepository';
import {
  findTransactionById,
  findVisibleTransactionById,
  insertTransactionRecord,
  listVisibleTransactionRecords,
  queryVisibleAccountBalances,
  softDeleteTransactionRecord,
  updateTransactionRecord,
  type TransactionType,
  type VisibleTransaction,
} from './transactionRepository';

export interface CreateTransactionInput {
  householdId: string;
  actorUserId: string;
  type: TransactionType;
  accountId: string;
  counterpartAccountId?: string | null;
  amountCents: number;
  categoryId?: string | null;
  transactionDate: string;
  description?: string;
}

export interface UpdateTransactionInput {
  transactionId: string;
  actorUserId: string;
  accountId: string;
  counterpartAccountId?: string | null;
  amountCents: number;
  categoryId?: string | null;
  transactionDate: string;
  description?: string;
}

export interface TransactionFilters {
  accountId?: string;
  type?: TransactionType;
  categoryId?: string;
  fromDate?: string;
  toDate?: string;
}

export interface TransactionService {
  listVisibleTransactions(
    householdId: string,
    viewerUserId: string,
    filters?: TransactionFilters,
  ): Promise<VisibleTransaction[]>;
  createTransaction(input: CreateTransactionInput): Promise<VisibleTransaction>;
  updateTransaction(input: UpdateTransactionInput): Promise<VisibleTransaction>;
  deleteTransaction(transactionId: string, actorUserId: string): Promise<void>;
  getVisibleAccountBalances(
    householdId: string,
    viewerUserId: string,
  ): Promise<Record<string, number>>;
}

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const ACCESS_ERROR = 'El movimiento no existe o no tienes acceso.';

function validateDate(date: string): void {
  if (!ISO_DATE_REGEX.test(date)) {
    throw new Error('La fecha del movimiento debe tener formato AAAA-MM-DD.');
  }
}

function validateAmount(amountCents: number): void {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new Error('El importe del movimiento debe ser mayor que cero.');
  }
}

export function createTransactionService(
  db: SqlExecutor,
  receiptBlobStore?: ReceiptBlobStore,
): TransactionService {
  async function validateCategoryForType(
    householdId: string,
    type: TransactionType,
    categoryId: string | null,
  ): Promise<void> {
    if (type === 'transfer') {
      if (categoryId !== null) {
        throw new Error('Las transferencias entre cuentas no llevan categoría.');
      }
      return;
    }

    if (categoryId === null) {
      return;
    }

    const category = await findCategoryById(db, categoryId);
    if (!category || category.householdId !== householdId) {
      throw new Error('La categoría seleccionada no existe.');
    }
    if (category.kind !== type) {
      throw new Error(
        'La categoría seleccionada no coincide con el tipo de movimiento.',
      );
    }
  }

  return {
    async listVisibleTransactions(
      householdId: string,
      viewerUserId: string,
      filters: TransactionFilters = {},
    ): Promise<VisibleTransaction[]> {
      let categoryIds: string[] | undefined;
      if (filters.categoryId) {
        const allCategories = await listCategoryRecords(db, householdId, true);
        categoryIds = Array.from(
          expandCategoryIds(allCategories, [filters.categoryId]),
        );
      }

      return listVisibleTransactionRecords(db, householdId, viewerUserId, {
        accountId: filters.accountId,
        type: filters.type,
        categoryIds,
        fromDate: filters.fromDate,
        toDate: filters.toDate,
      });
    },

    async createTransaction(
      input: CreateTransactionInput,
    ): Promise<VisibleTransaction> {
      validateAmount(input.amountCents);
      validateDate(input.transactionDate);

      const account = await findVisibleAccountById(
        db,
        input.accountId,
        input.actorUserId,
      );
      if (!account || account.householdId !== input.householdId || account.isArchived) {
        throw new Error('La cuenta seleccionada no está disponible.');
      }

      let counterpartAccountId: string | null = null;
      if (input.type === 'transfer') {
        if (!input.counterpartAccountId) {
          throw new Error('Selecciona la cuenta destino de la transferencia.');
        }
        if (input.counterpartAccountId === input.accountId) {
          throw new Error('La cuenta origen y destino deben ser distintas.');
        }
        const counterpart = await findVisibleAccountById(
          db,
          input.counterpartAccountId,
          input.actorUserId,
        );
        if (
          !counterpart ||
          counterpart.householdId !== input.householdId ||
          counterpart.isArchived
        ) {
          throw new Error('La cuenta destino seleccionada no está disponible.');
        }
        counterpartAccountId = counterpart.id;
      }

      const categoryId = input.type === 'transfer' ? null : (input.categoryId ?? null);
      await validateCategoryForType(input.householdId, input.type, categoryId);

      const now = new Date().toISOString();
      const id = globalThis.crypto.randomUUID();
      await insertTransactionRecord(db, {
        id,
        householdId: input.householdId,
        type: input.type,
        accountId: account.id,
        counterpartAccountId,
        amountCents: input.amountCents,
        categoryId,
        transactionDate: input.transactionDate,
        description: (input.description ?? '').trim(),
        createdByUserId: input.actorUserId,
        recordedAt: now,
        isDeleted: false,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });

      const created = await findVisibleTransactionById(db, id, input.actorUserId);
      if (!created) {
        throw new Error('No se pudo recuperar el movimiento creado.');
      }
      return created;
    },

    async updateTransaction(
      input: UpdateTransactionInput,
    ): Promise<VisibleTransaction> {
      validateAmount(input.amountCents);
      validateDate(input.transactionDate);

      const existing = await findTransactionById(db, input.transactionId);
      if (!existing) {
        throw new Error(ACCESS_ERROR);
      }

      // El usuario debe tener acceso a todas las cuentas actuales del movimiento
      const currentAccount = await findVisibleAccountById(
        db,
        existing.accountId,
        input.actorUserId,
      );
      if (!currentAccount) {
        throw new Error(ACCESS_ERROR);
      }
      if (existing.counterpartAccountId) {
        const currentCounterpart = await findVisibleAccountById(
          db,
          existing.counterpartAccountId,
          input.actorUserId,
        );
        if (!currentCounterpart) {
          throw new Error(ACCESS_ERROR);
        }
      }

      const nextAccount = await findVisibleAccountById(
        db,
        input.accountId,
        input.actorUserId,
      );
      if (!nextAccount || nextAccount.householdId !== existing.householdId) {
        throw new Error('La cuenta seleccionada no está disponible.');
      }

      let nextCounterpartId: string | null = null;
      if (existing.type === 'transfer') {
        if (!input.counterpartAccountId) {
          throw new Error('Selecciona la cuenta destino de la transferencia.');
        }
        if (input.counterpartAccountId === input.accountId) {
          throw new Error('La cuenta origen y destino deben ser distintas.');
        }
        const nextCounterpart = await findVisibleAccountById(
          db,
          input.counterpartAccountId,
          input.actorUserId,
        );
        if (!nextCounterpart || nextCounterpart.householdId !== existing.householdId) {
          throw new Error('La cuenta destino seleccionada no está disponible.');
        }
        nextCounterpartId = nextCounterpart.id;
      }

      const nextCategoryId =
        existing.type === 'transfer' ? null : (input.categoryId ?? null);
      await validateCategoryForType(
        existing.householdId,
        existing.type,
        nextCategoryId,
      );

      await updateTransactionRecord(
        db,
        existing.id,
        nextAccount.id,
        nextCounterpartId,
        input.amountCents,
        nextCategoryId,
        input.transactionDate,
        (input.description ?? '').trim(),
        new Date().toISOString(),
      );

      const updated = await findVisibleTransactionById(
        db,
        existing.id,
        input.actorUserId,
      );
      if (!updated) {
        throw new Error(ACCESS_ERROR);
      }
      return updated;
    },

    async deleteTransaction(
      transactionId: string,
      actorUserId: string,
    ): Promise<void> {
      const existing = await findTransactionById(db, transactionId);
      if (!existing) {
        throw new Error(ACCESS_ERROR);
      }

      const currentAccount = await findVisibleAccountById(
        db,
        existing.accountId,
        actorUserId,
      );
      if (!currentAccount) {
        throw new Error(ACCESS_ERROR);
      }
      if (existing.counterpartAccountId) {
        const currentCounterpart = await findVisibleAccountById(
          db,
          existing.counterpartAccountId,
          actorUserId,
        );
        if (!currentCounterpart) {
          throw new Error(ACCESS_ERROR);
        }
      }

      const now = new Date().toISOString();
      let deletedReceiptId: string | null = null;
      await db.transaction(async (tx) => {
        const activeReceipt = await findActiveReceiptByTransactionId(tx, existing.id);
        if (activeReceipt) {
          deletedReceiptId = activeReceipt.id;
          await softDeleteReceiptRecord(tx, activeReceipt.id, now);
        }
        await softDeleteTransactionRecord(tx, existing.id, now);
      });

      if (deletedReceiptId && receiptBlobStore) {
        await receiptBlobStore.delete(deletedReceiptId);
      }
    },

    async getVisibleAccountBalances(
      householdId: string,
      viewerUserId: string,
    ): Promise<Record<string, number>> {
      return queryVisibleAccountBalances(db, householdId, viewerUserId);
    },
  };
}
