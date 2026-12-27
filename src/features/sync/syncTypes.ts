import type {
  AccountType,
  AccountVisibility,
} from '../accounts/accountRepository';
import type { BudgetPeriodType } from '../budgets/budgetPeriod';
import type { CategoryKind } from '../categories/categoryRepository';
import type {
  BusinessDayRule,
  CustomIntervalUnit,
  ScheduleRecurrence,
} from '../scheduled/scheduleCalculator';
import type { ScheduledTransactionType } from '../scheduled/scheduledRepository';
import type { TransactionType } from '../transactions/transactionRepository';

export type SyncOccurrenceStatus = 'confirmed' | 'skipped';

export const SYNC_ENTITY_ORDER = [
  'household',
  'user',
  'account',
  'category',
  'transaction',
  'receipt',
  'scheduled_rule',
  'scheduled_occurrence',
  'budget',
] as const;

export type SyncEntityType = (typeof SYNC_ENTITY_ORDER)[number];

export interface HouseholdSyncPayload {
  id: string;
  name: string;
  currency: string;
  kdfSalt: string;
  kdfIterations: number;
  keyCheckCiphertext: string;
  keyCheckIv: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserSyncPayload {
  id: string;
  householdId: string;
  name: string;
  pinHash: string;
  pinSalt: string;
  pinIterations: number;
  isActive: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface AccountSyncPayload {
  id: string;
  householdId: string;
  name: string;
  type: AccountType;
  visibility: AccountVisibility;
  ownerUserId: string | null;
  initialBalanceCents: number;
  isArchived: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface CategorySyncPayload {
  id: string;
  householdId: string;
  parentId: string | null;
  name: string;
  kind: CategoryKind;
  isArchived: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionSyncPayload {
  id: string;
  householdId: string;
  type: TransactionType;
  accountId: string;
  counterpartAccountId: string | null;
  amountCents: number;
  categoryId: string | null;
  transactionDate: string;
  description: string;
  createdByUserId: string;
  recordedAt: string;
  isDeleted: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptSyncPayload {
  id: string;
  householdId: string;
  transactionId: string;
  mimeType: string;
  byteSize: number;
  encryptedByteSize: number;
  width: number | null;
  height: number | null;
  sha256: string;
  isDeleted: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduledRuleSyncPayload {
  id: string;
  householdId: string;
  type: ScheduledTransactionType;
  accountId: string;
  categoryId: string | null;
  name: string;
  expectedAmountCents: number;
  recurrence: ScheduleRecurrence;
  customIntervalValue: number | null;
  customIntervalUnit: CustomIntervalUnit | null;
  startDate: string;
  endDate: string | null;
  dateWindowDays: number;
  businessDayRule: BusinessDayRule;
  description: string;
  isActive: boolean;
  isDeleted: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduledOccurrenceSyncPayload {
  id: string;
  householdId: string;
  scheduledRuleId: string;
  occurrenceKey: string;
  status: SyncOccurrenceStatus;
  transactionId: string | null;
  actedByUserId: string;
  actedAt: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetSyncPayload {
  id: string;
  householdId: string;
  name: string;
  limitCents: number;
  periodType: BudgetPeriodType;
  startDate: string;
  endDate: string | null;
  visibility: AccountVisibility;
  ownerUserId: string | null;
  isDeleted: boolean;
  accountIds: string[];
  categoryIds: string[];
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export type SyncEntityPayload =
  | HouseholdSyncPayload
  | UserSyncPayload
  | AccountSyncPayload
  | CategorySyncPayload
  | TransactionSyncPayload
  | ReceiptSyncPayload
  | ScheduledRuleSyncPayload
  | ScheduledOccurrenceSyncPayload
  | BudgetSyncPayload;

export type SyncConflictPayload = SyncEntityPayload & {
  linkedTransaction?: TransactionSyncPayload;
};

export interface SyncEntityRecord {
  entityType: SyncEntityType;
  entityId: string;
  revision: number;
  payload: SyncEntityPayload;
}

export interface SyncDeltaOp {
  entityType: SyncEntityType;
  entityId: string;
  baseRevision: number;
  revision: number;
  payload: SyncEntityPayload;
}

export interface SyncDeltaDocument {
  version: 1;
  householdId: string;
  deviceId: string;
  createdAt: string;
  ops: SyncDeltaOp[];
}

export interface SyncSnapshotDocument {
  version: 1;
  householdId: string;
  deviceId: string;
  createdAt: string;
  appliedDeltas: string[];
  entities: SyncEntityRecord[];
}

export interface SyncManifest {
  version: 1;
  householdId: string;
  kdfSalt: string;
  kdfIterations: number;
  keyCheckCiphertext: string;
  keyCheckIv: string;
  latestSnapshot: string | null;
  updatedAt: string;
}

export type SyncConflictReason =
  | 'concurrent_edit'
  | 'deterministic_occurrence_collision';

export type SyncConflictChoice = 'local' | 'remote';

export interface SyncConflict {
  id: string;
  householdId: string;
  entityType: SyncEntityType;
  entityId: string;
  reason: SyncConflictReason;
  localPayload: SyncConflictPayload;
  remotePayload: SyncConflictPayload;
  remoteRevision: number;
  visibility: AccountVisibility;
  ownerUserId: string | null;
  status: 'open' | 'resolved';
  resolvedChoice: SyncConflictChoice | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface SyncState {
  deviceId: string;
  localSeq: number;
  lastSyncedAt: string | null;
  lastSnapshotPath: string | null;
  deltasSinceSnapshot: number;
}

export interface SyncEntityWatermark {
  entityType: SyncEntityType;
  entityId: string;
  syncedRevision: number;
  syncedPayloadJson: string;
  updatedAt: string;
}

export interface SyncRunSummary {
  pulledDeltas: number;
  appliedOps: number;
  pushedOps: number;
  uploadedReceipts: number;
  snapshotWritten: boolean;
  newConflicts: number;
  openConflicts: number;
}
