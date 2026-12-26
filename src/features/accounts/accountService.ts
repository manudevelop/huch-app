import type { SqlExecutor } from '../../infrastructure/db/types';
import {
  findVisibleAccountById,
  insertAccountRecord,
  listVisibleAccountRecords,
  setAccountArchivedRecord,
  updateAccountRecord,
  type Account,
  type AccountType,
  type AccountVisibility,
} from './accountRepository';

export interface CreateAccountInput {
  householdId: string;
  creatorUserId: string;
  name: string;
  type: AccountType;
  visibility: AccountVisibility;
  initialBalanceCents: number;
}

export interface UpdateAccountInput {
  accountId: string;
  viewerUserId: string;
  name: string;
  type: AccountType;
  initialBalanceCents: number;
}

export interface ListAccountsOptions {
  includeArchived?: boolean;
}

export interface AccountService {
  listVisibleAccounts(
    householdId: string,
    viewerUserId: string,
    options?: ListAccountsOptions,
  ): Promise<Account[]>;
  getVisibleAccount(accountId: string, viewerUserId: string): Promise<Account | null>;
  createAccount(input: CreateAccountInput): Promise<Account>;
  updateAccount(input: UpdateAccountInput): Promise<Account>;
  archiveAccount(accountId: string, viewerUserId: string): Promise<Account>;
  restoreAccount(accountId: string, viewerUserId: string): Promise<Account>;
}

const VALID_TYPES = new Set<AccountType>(['checking', 'savings', 'cash', 'card']);
const VALID_VISIBILITIES = new Set<AccountVisibility>(['shared', 'personal']);
const ACCESS_ERROR = 'La cuenta no existe o no tienes acceso.';

export function createAccountService(db: SqlExecutor): AccountService {
  return {
    async listVisibleAccounts(
      householdId: string,
      viewerUserId: string,
      options: ListAccountsOptions = {},
    ): Promise<Account[]> {
      return listVisibleAccountRecords(
        db,
        householdId,
        viewerUserId,
        options.includeArchived ?? false,
      );
    },

    async getVisibleAccount(
      accountId: string,
      viewerUserId: string,
    ): Promise<Account | null> {
      return findVisibleAccountById(db, accountId, viewerUserId);
    },

    async createAccount(input: CreateAccountInput): Promise<Account> {
      const name = input.name.trim();
      if (!name) {
        throw new Error('El nombre de la cuenta es obligatorio.');
      }
      if (!VALID_TYPES.has(input.type)) {
        throw new Error('El tipo de cuenta no es válido.');
      }
      if (!VALID_VISIBILITIES.has(input.visibility)) {
        throw new Error('La visibilidad de la cuenta no es válida.');
      }
      if (!Number.isSafeInteger(input.initialBalanceCents)) {
        throw new Error('El saldo inicial debe expresarse en céntimos enteros.');
      }

      const now = new Date().toISOString();
      const account: Account = {
        id: globalThis.crypto.randomUUID(),
        householdId: input.householdId,
        name,
        type: input.type,
        visibility: input.visibility,
        ownerUserId: input.visibility === 'personal' ? input.creatorUserId : null,
        initialBalanceCents: input.initialBalanceCents,
        isArchived: false,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      };

      await insertAccountRecord(db, account);
      return account;
    },

    async updateAccount(input: UpdateAccountInput): Promise<Account> {
      const name = input.name.trim();
      if (!name) {
        throw new Error('El nombre de la cuenta es obligatorio.');
      }
      if (!VALID_TYPES.has(input.type)) {
        throw new Error('El tipo de cuenta no es válido.');
      }
      if (!Number.isSafeInteger(input.initialBalanceCents)) {
        throw new Error('El saldo inicial debe expresarse en céntimos enteros.');
      }

      const existing = await findVisibleAccountById(
        db,
        input.accountId,
        input.viewerUserId,
      );
      if (!existing) {
        throw new Error(ACCESS_ERROR);
      }

      await updateAccountRecord(
        db,
        existing.id,
        name,
        input.type,
        input.initialBalanceCents,
        new Date().toISOString(),
      );

      const updated = await findVisibleAccountById(
        db,
        existing.id,
        input.viewerUserId,
      );
      if (!updated) {
        throw new Error(ACCESS_ERROR);
      }
      return updated;
    },

    async archiveAccount(accountId: string, viewerUserId: string): Promise<Account> {
      const existing = await findVisibleAccountById(db, accountId, viewerUserId);
      if (!existing) {
        throw new Error(ACCESS_ERROR);
      }

      await setAccountArchivedRecord(db, existing.id, true, new Date().toISOString());
      const updated = await findVisibleAccountById(db, existing.id, viewerUserId);
      if (!updated) {
        throw new Error(ACCESS_ERROR);
      }
      return updated;
    },

    async restoreAccount(accountId: string, viewerUserId: string): Promise<Account> {
      const existing = await findVisibleAccountById(db, accountId, viewerUserId);
      if (!existing) {
        throw new Error(ACCESS_ERROR);
      }

      await setAccountArchivedRecord(db, existing.id, false, new Date().toISOString());
      const updated = await findVisibleAccountById(db, existing.id, viewerUserId);
      if (!updated) {
        throw new Error(ACCESS_ERROR);
      }
      return updated;
    },
  };
}
