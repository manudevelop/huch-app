import {
  createAccountService,
  type AccountService,
} from '../features/accounts/accountService';
import {
  createBudgetService,
  type BudgetService,
} from '../features/budgets/budgetService';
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
  createBrowserImageCompressor,
  type ImageCompressor,
} from '../features/receipts/imageCompressor';
import {
  createReceiptService,
  type ReceiptService,
} from '../features/receipts/receiptService';
import {
  createScheduledService,
  type ScheduledService,
} from '../features/scheduled/scheduledService';
import {
  createTransactionService,
  type TransactionService,
} from '../features/transactions/transactionService';
import {
  createBrowserKeyVault,
  createMemoryKeyVault,
  type KeyVault,
} from '../infrastructure/crypto/keyVault';
import { runMigrations } from '../infrastructure/db/migrations';
import { createWorkerSqliteClient } from '../infrastructure/db/sqliteClient';
import type { SqlExecutor } from '../infrastructure/db/types';
import {
  createBrowserReceiptBlobStore,
  createMemoryReceiptBlobStore,
  type ReceiptBlobStore,
} from '../infrastructure/storage/receiptBlobStore';

export interface AppServices {
  readonly db: SqlExecutor;
  readonly isPersistent: boolean;
  readonly householdService: HouseholdService;
  readonly memberService: MemberService;
  readonly accountService: AccountService;
  readonly categoryService: CategoryService;
  readonly transactionService: TransactionService;
  readonly receiptService: ReceiptService;
  readonly scheduledService: ScheduledService;
  readonly budgetService: BudgetService;
}

export interface CreateAppServicesOptions {
  cryptoConfig?: HouseholdCryptoConfig;
  keyVault?: KeyVault;
  blobStore?: ReceiptBlobStore;
  compressor?: ImageCompressor;
}

export async function createAppServices(
  db: SqlExecutor,
  cryptoOrOptions?: HouseholdCryptoConfig | CreateAppServicesOptions,
): Promise<AppServices> {
  await runMigrations(db);

  const isOptionsObj =
    cryptoOrOptions !== undefined &&
    ('cryptoConfig' in cryptoOrOptions ||
      'keyVault' in cryptoOrOptions ||
      'blobStore' in cryptoOrOptions ||
      'compressor' in cryptoOrOptions);

  const options: CreateAppServicesOptions = isOptionsObj
    ? (cryptoOrOptions as CreateAppServicesOptions)
    : { cryptoConfig: cryptoOrOptions as HouseholdCryptoConfig | undefined };

  const keyVault = options.keyVault ?? createMemoryKeyVault();
  const blobStore = options.blobStore ?? createMemoryReceiptBlobStore();
  const compressor = options.compressor ?? createBrowserImageCompressor();

  const householdService = createHouseholdService(
    db,
    options.cryptoConfig,
    keyVault,
  );
  const transactionService = createTransactionService(db, blobStore);
  const receiptService = createReceiptService({
    db,
    blobStore,
    compressor,
    getMasterKey: () => householdService.getMasterKey(),
  });
  const scheduledService = createScheduledService({
    db,
    receiptService,
  });

  return {
    db,
    isPersistent: db.isPersistent,
    householdService,
    memberService: createMemberService(db, {
      pinIterations: options.cryptoConfig?.pinIterations,
    }),
    accountService: createAccountService(db),
    categoryService: createCategoryService(db),
    transactionService,
    receiptService,
    scheduledService,
    budgetService: createBudgetService(db),
  };
}

let browserServicesPromise: Promise<AppServices> | null = null;

export function createBrowserAppServices(): Promise<AppServices> {
  if (!browserServicesPromise) {
    browserServicesPromise = createWorkerSqliteClient().then((db) =>
      createAppServices(db, {
        keyVault: createBrowserKeyVault(),
        blobStore: createBrowserReceiptBlobStore(),
        compressor: createBrowserImageCompressor(),
      }),
    );
  }
  return browserServicesPromise;
}
