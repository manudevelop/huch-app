import {
  createAccountService,
  type AccountService,
} from '../features/accounts/accountService';
import {
  createBackupService,
  type BackupService,
} from '../features/backup/backupService';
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
  createCloudSyncController,
  type CloudSyncController,
} from '../features/sync/cloudSyncController';
import {
  createDriveAuthClient,
  type DriveAuthClient,
} from '../features/sync/driveAuthClient';
import {
  createBrowserDriveSessionStore,
  createBrowserPendingOAuthStore,
  createMemoryDriveSessionStore,
  createMemoryPendingOAuthStore,
  type DriveSessionStore,
  type PendingOAuthStore,
} from '../features/sync/driveSessionStore';
import {
  createSyncService,
  type SyncService,
} from '../features/sync/syncService';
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
import type { AccessTokenGetter } from '../infrastructure/storage/googleDriveStorageProvider';
import {
  createBrowserReceiptBlobStore,
  createMemoryReceiptBlobStore,
  type ReceiptBlobStore,
} from '../infrastructure/storage/receiptBlobStore';
import type { StorageProvider } from '../infrastructure/storage/storageProvider';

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
  readonly backupService: BackupService;
  readonly syncService?: SyncService;
  readonly cloudSync: CloudSyncController;
}

export interface CreateAppServicesOptions {
  cryptoConfig?: HouseholdCryptoConfig;
  keyVault?: KeyVault;
  blobStore?: ReceiptBlobStore;
  compressor?: ImageCompressor;
  storageProvider?: StorageProvider;
  snapshotThreshold?: number;
  driveSessionStore?: DriveSessionStore;
  drivePendingStore?: PendingOAuthStore;
  driveAuthClient?: DriveAuthClient;
  driveStorageProviderFactory?: (
    folderId: string,
    getAccessToken: AccessTokenGetter,
  ) => StorageProvider;
  driveCreateFolderImpl?: (options: {
    name: string;
    getAccessToken: AccessTokenGetter;
  }) => Promise<{ folderId: string; folderName: string }>;
  googleClientId?: string;
  oauthApiBaseUrl?: string;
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
      'compressor' in cryptoOrOptions ||
      'storageProvider' in cryptoOrOptions ||
      'snapshotThreshold' in cryptoOrOptions ||
      'driveSessionStore' in cryptoOrOptions ||
      'driveAuthClient' in cryptoOrOptions ||
      'driveStorageProviderFactory' in cryptoOrOptions ||
      'driveCreateFolderImpl' in cryptoOrOptions ||
      'googleClientId' in cryptoOrOptions ||
      'oauthApiBaseUrl' in cryptoOrOptions);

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
  const driveSessionStore =
    options.driveSessionStore ?? createMemoryDriveSessionStore();
  const drivePendingStore =
    options.drivePendingStore ?? createMemoryPendingOAuthStore();
  const driveAuthClient =
    options.driveAuthClient ??
    createDriveAuthClient({
      clientId: options.googleClientId ?? '',
      apiBaseUrl: options.oauthApiBaseUrl ?? '',
      sessionStore: driveSessionStore,
      pendingStore: drivePendingStore,
    });

  const cloudSync = createCloudSyncController({
    db,
    blobStore,
    keyVault,
    getMasterKey: () => householdService.getMasterKey(),
    sessionStore: driveSessionStore,
    authClient: driveAuthClient,
    staticStorageProvider: options.storageProvider,
    storageProviderFactory: options.driveStorageProviderFactory,
    createFolderImpl: options.driveCreateFolderImpl,
    snapshotThreshold: options.snapshotThreshold,
  });

  const receiptService = createReceiptService({
    db,
    blobStore,
    compressor,
    getMasterKey: () => householdService.getMasterKey(),
    downloadReceiptBlob: (receiptId) => cloudSync.downloadReceiptBlob(receiptId),
  });
  const scheduledService = createScheduledService({
    db,
    receiptService,
  });
  const backupService = createBackupService({
    db,
    blobStore,
    keyVault,
    getMasterKey: () => householdService.getMasterKey(),
    onAfterRestore: () => {
      cloudSync.disconnect();
    },
  });
  const syncService = options.storageProvider
    ? createSyncService({
        db,
        storageProvider: options.storageProvider,
        blobStore,
        keyVault,
        getMasterKey: () => householdService.getMasterKey(),
        snapshotThreshold: options.snapshotThreshold,
      })
    : undefined;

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
    backupService,
    syncService,
    cloudSync,
  };
}

let browserServicesPromise: Promise<AppServices> | null = null;

export function resetBrowserAppServices(): void {
  browserServicesPromise = null;
}

export function createBrowserAppServices(): Promise<AppServices> {
  if (!browserServicesPromise) {
    const driveSessionStore = createBrowserDriveSessionStore();
    const drivePendingStore = createBrowserPendingOAuthStore();
    const googleClientId =
      (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '';
    const oauthApiBaseUrl =
      (import.meta.env.VITE_OAUTH_API_BASE as string | undefined) ?? '';

    browserServicesPromise = createWorkerSqliteClient()
      .then((db) =>
        createAppServices(db, {
          keyVault: createBrowserKeyVault(),
          blobStore: createBrowserReceiptBlobStore(),
          compressor: createBrowserImageCompressor(),
          driveSessionStore,
          drivePendingStore,
          googleClientId,
          oauthApiBaseUrl,
        }),
      )
      .catch((error) => {
        browserServicesPromise = null;
        throw error;
      });
  }
  return browserServicesPromise;
}
