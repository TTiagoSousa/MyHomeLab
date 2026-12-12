import { TIME_ZONE, zoneOffsetMinutes } from 'src/utils/lisbonTime';
import { DAILY_MINUTES, cronTime, nextRunAt } from './nextRunAt';

/**
 * A próxima vez de uma tarefa que chegou à hora, presa à grelha dela: a contar da vez
 * marcada (`previous`), não de quando começou, para não escorregar a cada volta; e
 * sempre no futuro (se o backend esteve parado, salta as voltas perdidas — corre uma
 * só vez). Todos os dias com hora: a próxima vez a essa hora de Lisboa.
 */
export function anchoredNextRun(
  intervalMinutes: number,
  previous: Date | null,
  now = new Date(),
  time: string | null = null,
): Date | null {
  if (intervalMinutes <= 0) return null;
  if (!previous || cronTime(intervalMinutes, time)) {
    return nextRunAt(intervalMinutes, now, time);
  }
  const step = intervalMinutes * 60_000;
  const behind = now.getTime() - previous.getTime();
  const steps = behind < 0 ? 1 : Math.floor(behind / step) + 1;
  const next = new Date(previous.getTime() + steps * step);
  // Em dias inteiros (ex.: semanal) fica à mesma hora de Lisboa: na mudança de hora
  // a conta em milissegundos escorregava uma hora.
  if (intervalMinutes % DAILY_MINUTES !== 0) return next;
  const shift =
    (zoneOffsetMinutes(previous, TIME_ZONE) -
      zoneOffsetMinutes(next, TIME_ZONE)) *
    60_000;
  const local = new Date(next.getTime() + shift);
  return local > now ? local : new Date(local.getTime() + step);
}
