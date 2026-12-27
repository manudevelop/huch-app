import { describe, expect, it } from 'vitest';
import {
  addDaysIso,
  adjustBusinessDay,
  generateOccurrencesForRule,
  type ScheduleRuleShape,
} from './scheduleCalculator';

function baseRule(overrides: Partial<ScheduleRuleShape> = {}): ScheduleRuleShape {
  return {
    recurrence: 'monthly',
    customIntervalValue: null,
    customIntervalUnit: null,
    startDate: '2027-01-01',
    endDate: null,
    dateWindowDays: 0,
    businessDayRule: 'none',
    ...overrides,
  };
}

describe('scheduleCalculator', () => {
  it('ajusta sábados y domingos según businessDayRule (none, next, previous)', () => {
    // 2027-05-01 = sábado, 2027-05-02 = domingo
    expect(adjustBusinessDay('2027-05-01', 'none')).toBe('2027-05-01');
    expect(adjustBusinessDay('2027-05-01', 'next')).toBe('2027-05-03');
    expect(adjustBusinessDay('2027-05-02', 'next')).toBe('2027-05-03');
    expect(adjustBusinessDay('2027-05-01', 'previous')).toBe('2027-04-30');
    expect(adjustBusinessDay('2027-05-02', 'previous')).toBe('2027-04-30');
    // Lunes se mantiene igual
    expect(adjustBusinessDay('2027-05-03', 'next')).toBe('2027-05-03');
    expect(adjustBusinessDay('2027-05-03', 'previous')).toBe('2027-05-03');
  });

  it('calcula recurrencias once, weekly, biweekly y custom (days, weeks, months)', () => {
    const once = generateOccurrencesForRule(
      baseRule({ recurrence: 'once', startDate: '2027-01-10' }),
      '2027-01-01',
      '2027-03-01',
    );
    expect(once.map((o) => o.occurrenceKey)).toEqual(['2027-01-10']);

    const weekly = generateOccurrencesForRule(
      baseRule({ recurrence: 'weekly', startDate: '2027-01-01' }),
      '2027-01-01',
      '2027-01-20',
    );
    expect(weekly.map((o) => o.occurrenceKey)).toEqual([
      '2027-01-01',
      '2027-01-08',
      '2027-01-15',
    ]);

    const biweekly = generateOccurrencesForRule(
      baseRule({ recurrence: 'biweekly', startDate: '2027-01-01' }),
      '2027-01-01',
      '2027-02-01',
    );
    expect(biweekly.map((o) => o.occurrenceKey)).toEqual([
      '2027-01-01',
      '2027-01-15',
      '2027-01-29',
    ]);

    const customDays = generateOccurrencesForRule(
      baseRule({
        recurrence: 'custom',
        customIntervalValue: 10,
        customIntervalUnit: 'days',
        startDate: '2027-01-01',
      }),
      '2027-01-01',
      '2027-01-25',
    );
    expect(customDays.map((o) => o.occurrenceKey)).toEqual([
      '2027-01-01',
      '2027-01-11',
      '2027-01-21',
    ]);

    const customWeeks = generateOccurrencesForRule(
      baseRule({
        recurrence: 'custom',
        customIntervalValue: 3,
        customIntervalUnit: 'weeks',
        startDate: '2027-01-01',
      }),
      '2027-01-01',
      '2027-02-20',
    );
    expect(customWeeks.map((o) => o.occurrenceKey)).toEqual([
      '2027-01-01',
      '2027-01-22',
      '2027-02-12',
    ]);

    const customMonths = generateOccurrencesForRule(
      baseRule({
        recurrence: 'custom',
        customIntervalValue: 6,
        customIntervalUnit: 'months',
        startDate: '2027-01-15',
      }),
      '2027-01-01',
      '2028-02-01',
    );
    expect(customMonths.map((o) => o.occurrenceKey)).toEqual([
      '2027-01-15',
      '2027-07-15',
      '2028-01-15',
    ]);
  });

  it('ajusta fin de mes en monthly (31 -> 28 feb -> 31 mar) y año bisiesto en yearly (29 feb -> 28 feb -> 29 feb)', () => {
    const monthly31 = generateOccurrencesForRule(
      baseRule({ recurrence: 'monthly', startDate: '2027-01-31' }),
      '2027-01-01',
      '2027-04-30',
    );
    expect(monthly31.map((o) => o.occurrenceKey)).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);

    const yearlyLeap = generateOccurrencesForRule(
      baseRule({ recurrence: 'yearly', startDate: '2028-02-29' }),
      '2028-01-01',
      '2032-03-10',
    );
    expect(yearlyLeap.map((o) => o.occurrenceKey)).toEqual([
      '2028-02-29',
      '2029-02-28',
      '2030-02-28',
      '2031-02-28',
      '2032-02-29',
    ]);
  });

  it('combina businessDayRule + dateWindowDays, respeta endDate y marca isOverdue correctamente', () => {
    const list = generateOccurrencesForRule(
      baseRule({
        recurrence: 'monthly',
        startDate: '2027-04-01',
        endDate: '2027-05-15',
        dateWindowDays: 4,
        businessDayRule: 'next',
      }),
      '2027-04-10',
      '2027-06-30',
    );

    expect(list).toEqual([
      {
        occurrenceKey: '2027-04-01',
        expectedDate: '2027-04-01',
        expectedEndDate: '2027-04-05',
        isOverdue: true, // 2027-04-05 < 2027-04-10
      },
      {
        occurrenceKey: '2027-05-01', // sábado -> lunes 2027-05-03, ventana +4 -> 2027-05-07
        expectedDate: '2027-05-03',
        expectedEndDate: '2027-05-07',
        isOverdue: false,
      },
    ]);
  });

  it('respeta la cota máxima de ocurrencias para evitar bucles excesivos y suma días correctamente', () => {
    expect(addDaysIso('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDaysIso('2028-02-28', 1)).toBe('2028-02-29');

    const capped = generateOccurrencesForRule(
      baseRule({
        recurrence: 'custom',
        customIntervalValue: 1,
        customIntervalUnit: 'days',
        startDate: '2020-01-01',
      }),
      '2027-01-01',
      '2027-01-31',
      50,
    );
    expect(capped).toHaveLength(50);
  });
});
