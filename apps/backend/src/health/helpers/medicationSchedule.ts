import { addDays } from './addDays';
import { HEALTH_TIME_ZONE } from './localToday';

export interface ScheduleSource {
  id: string;
  times: string[];
  weekdays: number[];
  everyDays: number;
  asNeeded: boolean;
  startDate: Date | null;
  endDate: Date | null;
}

export interface ScheduledDose {
  medicationId: string;
  day: string;
  time: string;
  at: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const iso = (date: Date) => date.toISOString().slice(0, 10);

/** O desvio (minutos) de Lisboa em relação a UTC num instante (0 no inverno, 60 no verão). */
const lisbonOffset = (instant: Date) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: HEALTH_TIME_ZONE,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(instant)
      .map((part) => [part.type, part.value]),
  );
  const local = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
  );
  return Math.round((local - instant.getTime()) / 60_000);
};

/** O instante de uma hora de Lisboa ("2027-03-28", "08:00"), com a mudança de hora. */
export function lisbonInstant(day: string, time: string): Date {
  const guess = new Date(`${day}T${time}:00Z`);
  const first = new Date(guess.getTime() - lisbonOffset(guess) * 60_000);
  return new Date(guess.getTime() - lisbonOffset(first) * 60_000);
}

/**
 * Se o medicamento se toma num dia: dentro do início e do fim, num dos dias da
 * semana escolhidos (vazio = todos) e, com everyDays > 1, de N em N dias a
 * contar do início (ou de hoje, sem início).
 */
export function takenOnDay(source: ScheduleSource, day: string): boolean {
  if (source.asNeeded) return false;
  if (source.startDate && day < iso(source.startDate)) return false;
  if (source.endDate && day > iso(source.endDate)) return false;
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  if (source.weekdays.length && !source.weekdays.includes(weekday))
    return false;
  if (source.everyDays > 1) {
    const anchor = source.startDate ? iso(source.startDate) : day;
    const days = Math.round((Date.parse(day) - Date.parse(anchor)) / DAY_MS);
    if (days % source.everyDays !== 0) return false;
  }
  return true;
}

/** As tomas marcadas de [fromDay, toDay] (dias de Lisboa), por ordem. */
export function scheduledDoses(
  sources: ScheduleSource[],
  fromDay: string,
  toDay: string,
): ScheduledDose[] {
  const doses: ScheduledDose[] = [];
  for (let day = fromDay; day <= toDay; day = addDays(day, 1)) {
    for (const source of sources) {
      if (!source.times.length || !takenOnDay(source, day)) continue;
      for (const time of [...source.times].sort())
        doses.push({
          medicationId: source.id,
          day,
          time,
          at: lisbonInstant(day, time),
        });
    }
  }
  return doses.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Quantas tomas por dia, em média, pelo horário (para os dias de stock). */
export function dosesPerDay(
  source: ScheduleSource & { timesPerDay: number | null },
) {
  if (source.asNeeded) return 0;
  const perDay = source.times.length || source.timesPerDay || 0;
  const weekShare = source.weekdays.length ? source.weekdays.length / 7 : 1;
  return (perDay * weekShare) / Math.max(source.everyDays, 1);
}
