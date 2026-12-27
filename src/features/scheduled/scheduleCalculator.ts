export type ScheduleRecurrence =
  | 'once'
  | 'weekly'
  | 'biweekly'
  | 'monthly'
  | 'yearly'
  | 'custom';

export type CustomIntervalUnit = 'days' | 'weeks' | 'months';
export type BusinessDayRule = 'none' | 'next' | 'previous';

export interface ScheduleRuleShape {
  recurrence: ScheduleRecurrence;
  customIntervalValue: number | null;
  customIntervalUnit: CustomIntervalUnit | null;
  startDate: string;
  endDate: string | null;
  dateWindowDays: number;
  businessDayRule: BusinessDayRule;
}

export interface CalculatedOccurrence {
  occurrenceKey: string;
  expectedDate: string;
  expectedEndDate: string | null;
  isOverdue: boolean;
}

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
export const DEFAULT_MAX_OCCURRENCES_PER_RULE = 500;

interface CalendarParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

export function parseIsoDate(iso: string): CalendarParts {
  const match = ISO_DATE_REGEX.exec(iso);
  if (!match) {
    throw new Error(`Fecha ISO inválida: "${iso}".`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    throw new Error(`Fecha calendario inexistente: "${iso}".`);
  }
  return { year, month, day };
}

function formatCalendarParts(parts: CalendarParts): string {
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

export function addDaysIso(iso: string, days: number): string {
  const { year, month, day } = parseIsoDate(iso);
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  return formatCalendarParts({
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    day: utc.getUTCDate(),
  });
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addMonthsClampedIso(anchorIso: string, monthsToAdd: number): string {
  const { year, month, day } = parseIsoDate(anchorIso);
  const totalMonths = year * 12 + (month - 1) + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const clampedDay = Math.min(day, daysInMonth(targetYear, targetMonth));
  return formatCalendarParts({
    year: targetYear,
    month: targetMonth,
    day: clampedDay,
  });
}

export function adjustBusinessDay(
  iso: string,
  rule: BusinessDayRule,
): string {
  if (rule === 'none') {
    return iso;
  }
  const { year, month, day } = parseIsoDate(iso);
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  if (dow === 6) {
    // Sábado
    return addDaysIso(iso, rule === 'next' ? 2 : -1);
  }
  if (dow === 0) {
    // Domingo
    return addDaysIso(iso, rule === 'next' ? 1 : -2);
  }
  return iso;
}

function computeNominalDate(rule: ScheduleRuleShape, step: number): string | null {
  if (step === 0) {
    return rule.startDate;
  }
  switch (rule.recurrence) {
    case 'once':
      return null;
    case 'weekly':
      return addDaysIso(rule.startDate, step * 7);
    case 'biweekly':
      return addDaysIso(rule.startDate, step * 14);
    case 'monthly':
      return addMonthsClampedIso(rule.startDate, step);
    case 'yearly':
      return addMonthsClampedIso(rule.startDate, step * 12);
    case 'custom': {
      const value = rule.customIntervalValue ?? 0;
      if (value < 1 || !rule.customIntervalUnit) {
        return null;
      }
      if (rule.customIntervalUnit === 'days') {
        return addDaysIso(rule.startDate, step * value);
      }
      if (rule.customIntervalUnit === 'weeks') {
        return addDaysIso(rule.startDate, step * value * 7);
      }
      return addMonthsClampedIso(rule.startDate, step * value);
    }
  }
}

export function generateOccurrencesForRule(
  rule: ScheduleRuleShape,
  referenceDate: string,
  horizonDate: string,
  maxOccurrences: number = DEFAULT_MAX_OCCURRENCES_PER_RULE,
): CalculatedOccurrence[] {
  parseIsoDate(rule.startDate);
  parseIsoDate(referenceDate);
  parseIsoDate(horizonDate);
  if (rule.endDate) {
    parseIsoDate(rule.endDate);
  }

  const results: CalculatedOccurrence[] = [];

  for (let step = 0; step < maxOccurrences; step += 1) {
    const nominalDate = computeNominalDate(rule, step);
    if (!nominalDate) {
      break;
    }
    if (rule.endDate && nominalDate > rule.endDate) {
      break;
    }

    const expectedDate = adjustBusinessDay(nominalDate, rule.businessDayRule);
    if (expectedDate > horizonDate && nominalDate > horizonDate) {
      break;
    }
    if (expectedDate > horizonDate) {
      // Un desplazamiento 'next' puede cruzar ligeramente el horizonte
      continue;
    }

    const expectedEndDate =
      rule.dateWindowDays > 0
        ? addDaysIso(expectedDate, rule.dateWindowDays)
        : null;
    const dueCutoff = expectedEndDate ?? expectedDate;

    results.push({
      occurrenceKey: nominalDate,
      expectedDate,
      expectedEndDate,
      isOverdue: dueCutoff < referenceDate,
    });
  }

  return results;
}
