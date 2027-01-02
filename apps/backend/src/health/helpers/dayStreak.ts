import { addDays } from './addDays';

/**
 * Quantos dias seguidos cumpriram, a acabar hoje (ou ontem, se hoje ainda não
 * cumpriu — o dia ainda não acabou).
 */
export function dayStreak(done: Set<string>, today: string): number {
  let day = done.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (done.has(day)) {
    count += 1;
    day = addDays(day, -1);
  }
  return count;
}
