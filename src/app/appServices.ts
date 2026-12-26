import {
  createAccountService,
  type AccountService,
} from '../features/accounts/accountService';
import {
  createMemberService,
  type MemberService,
} from '../features/auth/memberService';
import {
  createCategoryService,
  type CategoryService,
} from '../features/categories/categoryService';
import {
  createHouseholdService,
  type HouseholdCryptoConfig,
  type HouseholdService,
} from '../features/household/householdService';
import {
  createTransactionService,
  type TransactionService,
} from '../features/transactions/transactionService';
import { runMigrations } from '../infrastructure/db/migrations';
import { createWorkerSqliteClient } from '../infrastructure/db/sqliteClient';
import type { SqlExecutor } from '../infrastructure/db/types';

export interface AppServices {
  readonly db: SqlExecutor;
  readonly isPersistent: boolean;
  readonly householdService: HouseholdService;
  readonly memberService: MemberService;
  readonly accountService: AccountService;
  readonly categoryService: CategoryService;
  readonly transactionService: TransactionService;
}

export async function createAppServices(
  db: SqlExecutor,
  cryptoConfig?: HouseholdCryptoConfig,
): Promise<AppServices> {
  await runMigrations(db);
  return {
    db,
    isPersistent: db.isPersistent,
    householdService: createHouseholdService(db, cryptoConfig),
    memberService: createMemberService(db, {
      pinIterations: cryptoConfig?.pinIterations,
    }),
    accountService: createAccountService(db),
    categoryService: createCategoryService(db),
    transactionService: createTransactionService(db),
  };
}

let browserServicesPromise: Promise<AppServices> | null = null;

export function createBrowserAppServices(): Promise<AppServices> {
  if (!browserServicesPromise) {
    browserServicesPromise = createWorkerSqliteClient().then((db) =>
      createAppServices(db),
    );
  }
  return browserServicesPromise;
}
