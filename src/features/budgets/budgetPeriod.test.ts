import { describe, expect, it } from 'vitest';
import { resolveBudgetPeriod } from './budgetPeriod';

describe('budgetPeriod', () => {
  it('resuelve semana lunes-domingo en bordes (lunes, miércoles y domingo)', () => {
    // 2027-02-15 = lunes, 2027-02-17 = miércoles, 2027-02-21 = domingo
    expect(resolveBudgetPeriod('weekly', '2027-01-01', null, '2027-02-15')).toEqual({
      periodStart: '2027-02-15',
      periodEnd: '2027-02-21',
    });
    expect(resolveBudgetPeriod('weekly', '2027-01-01', null, '2027-02-17')).toEqual({
      periodStart: '2027-02-15',
      periodEnd: '2027-02-21',
    });
    expect(resolveBudgetPeriod('weekly', '2027-01-01', null, '2027-02-21')).toEqual({
      periodStart: '2027-02-15',
      periodEnd: '2027-02-21',
    });
  });

  it('resuelve ciclos quincenales de 14 días anclados en startDate', () => {
    // Ciclo 0: 2027-02-01 .. 2027-02-14, Ciclo 1: 2027-02-15 .. 2027-02-28
    expect(resolveBudgetPeriod('biweekly', '2027-02-01', null, '2027-02-10')).toEqual({
      periodStart: '2027-02-01',
      periodEnd: '2027-02-14',
    });
    expect(resolveBudgetPeriod('biweekly', '2027-02-01', null, '2027-02-17')).toEqual({
      periodStart: '2027-02-15',
      periodEnd: '2027-02-28',
    });
    // Fecha anterior a startDate -> primer ciclo
    expect(resolveBudgetPeriod('biweekly', '2027-02-01', null, '2027-01-15')).toEqual({
      periodStart: '2027-02-01',
      periodEnd: '2027-02-14',
    });
  });

  it('resuelve mes calendario (28, 29 bisiesto, 30 y 31 días) y año calendario', () => {
    expect(resolveBudgetPeriod('monthly', '2027-01-01', null, '2027-02-17')).toEqual({
      periodStart: '2027-02-01',
      periodEnd: '2027-02-28',
    });
    expect(resolveBudgetPeriod('monthly', '2028-01-01', null, '2028-02-10')).toEqual({
      periodStart: '2028-02-01',
      periodEnd: '2028-02-29',
    });
    expect(resolveBudgetPeriod('monthly', '2027-01-01', null, '2027-04-15')).toEqual({
      periodStart: '2027-04-01',
      periodEnd: '2027-04-30',
    });
    expect(resolveBudgetPeriod('monthly', '2027-01-01', null, '2027-07-04')).toEqual({
      periodStart: '2027-07-01',
      periodEnd: '2027-07-31',
    });
    expect(resolveBudgetPeriod('yearly', '2027-01-01', null, '2027-02-17')).toEqual({
      periodStart: '2027-01-01',
      periodEnd: '2027-12-31',
    });
  });

  it('resuelve rango fijo para custom y valida que tenga endDate >= startDate', () => {
    expect(
      resolveBudgetPeriod('custom', '2027-07-01', '2027-08-31', '2027-02-17'),
    ).toEqual({
      periodStart: '2027-07-01',
      periodEnd: '2027-08-31',
    });

    expect(() =>
      resolveBudgetPeriod('custom', '2027-07-01', null, '2027-07-10'),
    ).toThrow(/fecha de fin/i);
  });
});
