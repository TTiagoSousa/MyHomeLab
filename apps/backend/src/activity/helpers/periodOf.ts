import { addDays } from 'src/health/helpers/addDays';
import { weekdayOf } from './weekdayOf';

export type GoalPeriod = 'DAY' | 'WEEK' | 'MONTH';

/** Um período de dias locais, com os dois extremos incluídos. */
export interface PeriodRange {
  start: string;
  end: string;
}

/** O dia, a semana (de segunda a domingo) ou o mês a que pertence um dia. */
export function periodOf(period: GoalPeriod, day: string): PeriodRange {
  if (period === 'DAY') return { start: day, end: day };
  if (period === 'WEEK') {
    const start = addDays(day, -weekdayOf(day));
    return { start, end: addDays(start, 6) };
  }
  const start = `${day.slice(0, 7)}-01`;
  const next = new Date(`${start}T00:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return { start, end: addDays(next.toISOString().slice(0, 10), -1) };
}
