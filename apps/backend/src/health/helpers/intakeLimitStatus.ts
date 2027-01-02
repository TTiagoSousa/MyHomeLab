import { GoalPeriod, periodOf } from 'src/activity/helpers/periodOf';
import { addDays } from './addDays';
import { dayOf } from './dayOf';
import { roundTo } from './readings';
import {
  IntakeAmountEntry,
  intakeLimitAmount,
  IntakeLimitRule,
} from './intakeLimitAmount';

export interface IntakeLimitLike extends IntakeLimitRule {
  max: number;
  period: string;
}

/** Os últimos dias em que se contam as vezes que se passou o limite. */
export const LIMIT_HISTORY_DAYS = 30;

/**
 * O estado de um limite no período que contém `day`: quanto já vai, quanto
 * falta e se passou; e em quantos períodos dos últimos 30 dias se passou.
 */
export function intakeLimitStatus(
  limit: IntakeLimitLike,
  entries: (IntakeAmountEntry & { day: Date })[],
  day: string,
) {
  const period = limit.period as GoalPeriod;
  const valueIn = (start: string, end: string) =>
    entries.reduce((sum, entry) => {
      const entryDay = dayOf(entry.day) ?? '';
      return entryDay >= start && entryDay <= end
        ? sum + intakeLimitAmount(limit, entry)
        : sum;
    }, 0);
  const current = periodOf(period, day);
  const value = roundTo(valueIn(current.start, current.end), 1);

  const since = addDays(day, 1 - LIMIT_HISTORY_DAYS);
  let overCount = 0;
  let cursor = current;
  while (cursor.end >= since) {
    if (valueIn(cursor.start, cursor.end) > limit.max) overCount += 1;
    cursor = periodOf(period, addDays(cursor.start, -1));
  }

  return {
    start: current.start,
    end: current.end,
    value,
    remaining: roundTo(Math.max(0, limit.max - value), 1),
    over: value > limit.max,
    overCount,
  };
}
