import {
  addDaysIso,
  parseIsoDate,
} from '../scheduled/scheduleCalculator';

export type BudgetPeriodType =
  | 'weekly'
  | 'biweekly'
  | 'monthly'
  | 'yearly'
  | 'custom';

export interface BudgetPeriodWindow {
  periodStart: string;
  periodEnd: string;
}

const MS_PER_DAY = 86_400_000;

function toUtcMs(iso: string): number {
  const { year, month, day } = parseIsoDate(iso);
  return Date.UTC(year, month - 1, day);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function resolveBudgetPeriod(
  periodType: BudgetPeriodType,
  startDate: string,
  endDate: string | null,
  referenceDate: string,
): BudgetPeriodWindow {
  parseIsoDate(startDate);
  const ref = parseIsoDate(referenceDate);

  switch (periodType) {
    case 'weekly': {
      const utcDay = new Date(
        Date.UTC(ref.year, ref.month - 1, ref.day),
      ).getUTCDay();
      // Lunes = 0, ..., Domingo = 6
      const offsetFromMonday = (utcDay + 6) % 7;
      const periodStart = addDaysIso(referenceDate, -offsetFromMonday);
      const periodEnd = addDaysIso(periodStart, 6);
      return { periodStart, periodEnd };
    }
    case 'biweekly': {
      const diffDays = Math.floor((toUtcMs(referenceDate) - toUtcMs(startDate)) / MS_PER_DAY);
      const cycleIndex = diffDays >= 0 ? Math.floor(diffDays / 14) : 0;
      const periodStart = addDaysIso(startDate, cycleIndex * 14);
      const periodEnd = addDaysIso(periodStart, 13);
      return { periodStart, periodEnd };
    }
    case 'monthly': {
      const lastDay = lastDayOfMonth(ref.year, ref.month);
      return {
        periodStart: `${String(ref.year).padStart(4, '0')}-${pad2(ref.month)}-01`,
        periodEnd: `${String(ref.year).padStart(4, '0')}-${pad2(ref.month)}-${pad2(lastDay)}`,
      };
    }
    case 'yearly': {
      const yyyy = String(ref.year).padStart(4, '0');
      return {
        periodStart: `${yyyy}-01-01`,
        periodEnd: `${yyyy}-12-31`,
      };
    }
    case 'custom': {
      if (!endDate) {
        throw new Error('Un presupuesto personalizado requiere una fecha de fin.');
      }
      parseIsoDate(endDate);
      if (endDate < startDate) {
        throw new Error('La fecha de fin no puede ser anterior a la fecha de inicio.');
      }
      return { periodStart: startDate, periodEnd: endDate };
    }
  }
}
