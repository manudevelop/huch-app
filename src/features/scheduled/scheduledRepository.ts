import type { SqlTransaction } from '../../infrastructure/db/types';
import type {
  BusinessDayRule,
  CustomIntervalUnit,
  ScheduleRecurrence,
} from './scheduleCalculator';

export type ScheduledTransactionType = 'expense' | 'income';
export type ScheduledOccurrenceStatus = 'confirmed' | 'skipped';

export interface ScheduledRuleRecord {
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

export interface VisibleScheduledRule {
  id: string;
  householdId: string;
  type: ScheduledTransactionType;
  accountId: string;
  accountName: string;
  accountVisibility: 'shared' | 'personal';
  accountIsArchived: boolean;
  categoryId: string | null;
  categoryName: string | null;
  parentCategoryName: string | null;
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
  revision: number;
}

export interface ScheduledOccurrenceRecord {
  id: string;
  householdId: string;
  scheduledRuleId: string;
  occurrenceKey: string;
  status: ScheduledOccurrenceStatus;
  transactionId: string | null;
  actedByUserId: string;
  actedAt: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

interface RawJoinedRuleRow extends Record<string, unknown> {
  id: string;
  household_id: string;
  type: ScheduledTransactionType;
  account_id: string;
  account_name: string;
  account_visibility: 'shared' | 'personal';
  account_is_archived: number;
  category_id: string | null;
  category_name: string | null;
  parent_category_name: string | null;
  name: string;
  expected_amount_cents: number;
  recurrence: ScheduleRecurrence;
  custom_interval_value: number | null;
  custom_interval_unit: CustomIntervalUnit | null;
  start_date: string;
  end_date: string | null;
  date_window_days: number;
  business_day_rule: BusinessDayRule;
  description: string;
  is_active: number;
  revision: number;
}

interface RawOccurrenceRow extends Record<string, unknown> {
  id: string;
  household_id: string;
  scheduled_rule_id: string;
  occurrence_key: string;
  status: ScheduledOccurrenceStatus;
  transaction_id: string | null;
  acted_by_user_id: string;
  acted_at: string;
  revision: number;
  created_at: string;
  updated_at: string;
}

function mapJoinedRule(row: RawJoinedRuleRow): VisibleScheduledRule {
  return {
    id: row.id,
    householdId: row.household_id,
    type: row.type,
    accountId: row.account_id,
    accountName: row.account_name,
    accountVisibility: row.account_visibility,
    accountIsArchived: row.account_is_archived === 1,
    categoryId: row.category_id,
    categoryName: row.category_name,
    parentCategoryName: row.parent_category_name,
    name: row.name,
    expectedAmountCents: row.expected_amount_cents,
    recurrence: row.recurrence,
    customIntervalValue: row.custom_interval_value,
    customIntervalUnit: row.custom_interval_unit,
    startDate: row.start_date,
    endDate: row.end_date,
    dateWindowDays: row.date_window_days,
    businessDayRule: row.business_day_rule,
    description: row.description,
    isActive: row.is_active === 1,
    revision: row.revision,
  };
}

function mapOccurrence(row: RawOccurrenceRow): ScheduledOccurrenceRecord {
  return {
    id: row.id,
    householdId: row.household_id,
    scheduledRuleId: row.scheduled_rule_id,
    occurrenceKey: row.occurrence_key,
    status: row.status,
    transactionId: row.transaction_id,
    actedByUserId: row.acted_by_user_id,
    actedAt: row.acted_at,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const BASE_RULE_SELECT = `
  SELECT
    sr.id,
    sr.household_id,
    sr.type,
    sr.account_id,
    a.name AS account_name,
    a.visibility AS account_visibility,
    a.is_archived AS account_is_archived,
    sr.category_id,
    c.name AS category_name,
    pc.name AS parent_category_name,
    sr.name,
    sr.expected_amount_cents,
    sr.recurrence,
    sr.custom_interval_value,
    sr.custom_interval_unit,
    sr.start_date,
    sr.end_date,
    sr.date_window_days,
    sr.business_day_rule,
    sr.description,
    sr.is_active,
    sr.revision
  FROM scheduled_rules sr
  JOIN accounts a ON a.id = sr.account_id
  LEFT JOIN categories c ON c.id = sr.category_id
  LEFT JOIN categories pc ON pc.id = c.parent_id
`;

export async function insertScheduledRuleRecord(
  tx: SqlTransaction,
  record: ScheduledRuleRecord,
): Promise<void> {
  await tx.exec(
    `INSERT INTO scheduled_rules (
      id, household_id, type, account_id, category_id, name, expected_amount_cents,
      recurrence, custom_interval_value, custom_interval_unit, start_date, end_date,
      date_window_days, business_day_rule, description, is_active, is_deleted,
      revision, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.householdId,
      record.type,
      record.accountId,
      record.categoryId,
      record.name,
      record.expectedAmountCents,
      record.recurrence,
      record.customIntervalValue,
      record.customIntervalUnit,
      record.startDate,
      record.endDate,
      record.dateWindowDays,
      record.businessDayRule,
      record.description,
      record.isActive ? 1 : 0,
      record.isDeleted ? 1 : 0,
      record.revision,
      record.createdAt,
      record.updatedAt,
    ],
  );
}

export async function listVisibleScheduledRules(
  tx: SqlTransaction,
  householdId: string,
  viewerUserId: string,
): Promise<VisibleScheduledRule[]> {
  const rows = await tx.query<RawJoinedRuleRow>(
    `${BASE_RULE_SELECT}
     WHERE sr.household_id = ?
       AND sr.is_deleted = 0
       AND (a.visibility = 'shared' OR a.owner_user_id = ?)
     ORDER BY sr.is_active DESC, sr.name COLLATE NOCASE ASC`,
    [householdId, viewerUserId],
  );
  return rows.map(mapJoinedRule);
}

export async function findVisibleScheduledRuleById(
  tx: SqlTransaction,
  ruleId: string,
  viewerUserId: string,
): Promise<VisibleScheduledRule | null> {
  const rows = await tx.query<RawJoinedRuleRow>(
    `${BASE_RULE_SELECT}
     WHERE sr.id = ?
       AND sr.is_deleted = 0
       AND (a.visibility = 'shared' OR a.owner_user_id = ?)`,
    [ruleId, viewerUserId],
  );
  return rows[0] ? mapJoinedRule(rows[0]) : null;
}

export async function updateScheduledRuleRecord(
  tx: SqlTransaction,
  params: {
    id: string;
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
    updatedAt: string;
  },
): Promise<void> {
  await tx.exec(
    `UPDATE scheduled_rules
     SET account_id = ?, category_id = ?, name = ?, expected_amount_cents = ?,
         recurrence = ?, custom_interval_value = ?, custom_interval_unit = ?,
         start_date = ?, end_date = ?, date_window_days = ?, business_day_rule = ?,
         description = ?, revision = revision + 1, updated_at = ?
     WHERE id = ? AND is_deleted = 0`,
    [
      params.accountId,
      params.categoryId,
      params.name,
      params.expectedAmountCents,
      params.recurrence,
      params.customIntervalValue,
      params.customIntervalUnit,
      params.startDate,
      params.endDate,
      params.dateWindowDays,
      params.businessDayRule,
      params.description,
      params.updatedAt,
      params.id,
    ],
  );
}

export async function setScheduledRuleActiveRecord(
  tx: SqlTransaction,
  ruleId: string,
  isActive: boolean,
  updatedAt: string,
): Promise<void> {
  await tx.exec(
    `UPDATE scheduled_rules
     SET is_active = ?, revision = revision + 1, updated_at = ?
     WHERE id = ? AND is_deleted = 0`,
    [isActive ? 1 : 0, updatedAt, ruleId],
  );
}

export async function softDeleteScheduledRuleRecord(
  tx: SqlTransaction,
  ruleId: string,
  updatedAt: string,
): Promise<void> {
  await tx.exec(
    `UPDATE scheduled_rules
     SET is_deleted = 1, revision = revision + 1, updated_at = ?
     WHERE id = ? AND is_deleted = 0`,
    [updatedAt, ruleId],
  );
}

export async function listResolvedOccurrencesForRules(
  tx: SqlTransaction,
  ruleIds: readonly string[],
): Promise<ScheduledOccurrenceRecord[]> {
  if (ruleIds.length === 0) {
    return [];
  }
  const placeholders = ruleIds.map(() => '?').join(', ');
  const rows = await tx.query<RawOccurrenceRow>(
    `SELECT * FROM scheduled_occurrences WHERE scheduled_rule_id IN (${placeholders})`,
    [...ruleIds],
  );
  return rows.map(mapOccurrence);
}

export async function findOccurrenceByRuleAndKey(
  tx: SqlTransaction,
  scheduledRuleId: string,
  occurrenceKey: string,
): Promise<ScheduledOccurrenceRecord | null> {
  const rows = await tx.query<RawOccurrenceRow>(
    'SELECT * FROM scheduled_occurrences WHERE scheduled_rule_id = ? AND occurrence_key = ?',
    [scheduledRuleId, occurrenceKey],
  );
  return rows[0] ? mapOccurrence(rows[0]) : null;
}

export async function insertScheduledOccurrenceRecord(
  tx: SqlTransaction,
  record: ScheduledOccurrenceRecord,
): Promise<void> {
  await tx.exec(
    `INSERT INTO scheduled_occurrences (
      id, household_id, scheduled_rule_id, occurrence_key, status, transaction_id,
      acted_by_user_id, acted_at, revision, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.householdId,
      record.scheduledRuleId,
      record.occurrenceKey,
      record.status,
      record.transactionId,
      record.actedByUserId,
      record.actedAt,
      record.revision,
      record.createdAt,
      record.updatedAt,
    ],
  );
}
