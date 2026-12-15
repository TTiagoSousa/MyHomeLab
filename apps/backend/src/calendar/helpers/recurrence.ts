import {
  TIME_ZONE,
  zonedTimeToUtc,
  zoneOffsetMinutes,
} from 'src/utils/lisbonTime';

export type RecurrenceFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

/** Uma RRULE já lida (só o que o Calendário usa: frequência, intervalo, dias, fim). */
export interface Recurrence {
  freq: RecurrenceFrequency;
  interval: number;
  /** Os dias da semana (0 = domingo); no mensal, com a ordem (2.ª terça, -1 = a última). */
  byDay: { day: number; nth: number | null }[];
  until: Date | null;
  count: number | null;
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const FREQUENCIES: RecurrenceFrequency[] = [
  'DAILY',
  'WEEKLY',
  'MONTHLY',
  'YEARLY',
];

/** Quantas ocorrências se geram no máximo (uma série sem fim não pendura o pedido). */
const MAX_OCCURRENCES = 2000;
const DAY_MS = 86_400_000;

/** "20271231", "20271231T235959Z" → instante (as sem Z contam como UTC). */
function parseUntil(value: string): Date | null {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?$/.exec(
    value.trim(),
  );
  if (!match) return null;
  const [, y, m, d, hh, mm, ss] = match;
  return hh === undefined
    ? new Date(Date.UTC(+y, +m - 1, +d, 23, 59, 59))
    : new Date(Date.UTC(+y, +m - 1, +d, +hh, +mm, +ss));
}

/** Lê uma RRULE ("FREQ=WEEKLY;BYDAY=MO,WE", com ou sem "RRULE:"). Inválida: null. */
export function parseRecurrence(
  rule: string | null | undefined,
): Recurrence | null {
  if (!rule?.trim()) return null;
  const parts = new Map(
    rule
      .trim()
      .replace(/^RRULE:/i, '')
      .split(';')
      .map((part) => part.split('=') as [string, string])
      .filter(([key, value]) => key && value !== undefined)
      .map(([key, value]) => [key.toUpperCase(), value.toUpperCase()]),
  );
  const freq = parts.get('FREQ') as RecurrenceFrequency | undefined;
  if (!freq || !FREQUENCIES.includes(freq)) return null;
  const interval = Math.max(1, Number(parts.get('INTERVAL') ?? 1) || 1);
  const byDay = (parts.get('BYDAY') ?? '')
    .split(',')
    .filter(Boolean)
    .flatMap((value) => {
      const match = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(value);
      return match
        ? [
            {
              day: DAYS.indexOf(match[2]),
              nth: match[1] ? Number(match[1]) : null,
            },
          ]
        : [];
    });
  const count = parts.get('COUNT') ? Number(parts.get('COUNT')) || null : null;
  const until = parts.get('UNTIL') ? parseUntil(parts.get('UNTIL')!) : null;
  return { freq, interval, byDay, until, count };
}

/** A RRULE de uma repetição (o contrário do parseRecurrence). */
export function formatRecurrence(rule: Recurrence): string {
  const parts = [`FREQ=${rule.freq}`];
  if (rule.interval > 1) parts.push(`INTERVAL=${rule.interval}`);
  if (rule.byDay.length)
    parts.push(
      `BYDAY=${rule.byDay.map((by) => `${by.nth ?? ''}${DAYS[by.day]}`).join(',')}`,
    );
  if (rule.count) parts.push(`COUNT=${rule.count}`);
  else if (rule.until)
    parts.push(
      `UNTIL=${rule.until
        .toISOString()
        .replace(/[-:]/g, '')
        .replace(/\.\d{3}/, '')}`,
    );
  return parts.join(';');
}

/** Normaliza o que vem da API: null se vazia, erro se não se percebe. */
export function cleanRecurrence(
  rule: string | null | undefined,
): string | null {
  if (!rule?.trim()) return null;
  const parsed = parseRecurrence(rule);
  if (!parsed)
    throw new Error(
      'Repetição inválida (RRULE com FREQ=DAILY, WEEKLY, MONTHLY ou YEARLY).',
    );
  return formatRecurrence(parsed);
}

interface Wall {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

/** O dia e a hora de relógio de um instante (em Lisboa, ou em UTC nos de dia inteiro). */
function wallOf(date: Date, allDay: boolean): Wall {
  const shifted = allDay
    ? date
    : new Date(date.getTime() + zoneOffsetMinutes(date, TIME_ZONE) * 60_000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

function instantOf(wall: Wall, allDay: boolean): Date {
  return allDay
    ? new Date(Date.UTC(wall.year, wall.month - 1, wall.day))
    : zonedTimeToUtc(
        wall.year,
        wall.month,
        wall.day,
        wall.hour,
        wall.minute,
        TIME_ZONE,
      );
}

const daysInMonth = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

const weekday = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month - 1, day)).getUTCDay();

/** Os dias do mês que batem com BYDAY com ordem (2TU, -1FR) ou sem (todas as terças). */
function monthDays(year: number, month: number, byDay: Recurrence['byDay']) {
  const total = daysInMonth(year, month);
  const days = new Set<number>();
  for (const by of byDay) {
    const matches: number[] = [];
    for (let day = 1; day <= total; day++)
      if (weekday(year, month, day) === by.day) matches.push(day);
    if (by.nth === null) matches.forEach((day) => days.add(day));
    else {
      const pick =
        by.nth > 0 ? matches[by.nth - 1] : matches[matches.length + by.nth];
      if (pick) days.add(pick);
    }
  }
  return [...days].sort((a, b) => a - b);
}

/** Os dias (de relógio) de cada período da série, por ordem, a partir do primeiro. */
function* candidateDays(start: Wall, rule: Recurrence): Generator<Wall> {
  const base = Date.UTC(start.year, start.month - 1, start.day);
  const fromMs = (ms: number): Wall => {
    const date = new Date(ms);
    return {
      ...start,
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      day: date.getUTCDate(),
    };
  };
  for (let period = 0; period < 100_000; period++) {
    const step = period * rule.interval;
    if (rule.freq === 'DAILY') {
      yield fromMs(base + step * DAY_MS);
    } else if (rule.freq === 'WEEKLY') {
      const days = rule.byDay.length
        ? [...new Set(rule.byDay.map((by) => by.day))]
        : [weekday(start.year, start.month, start.day)];
      // A semana começa à segunda, como no Google e no Nextcloud.
      const startWeekday =
        (weekday(start.year, start.month, start.day) + 6) % 7;
      const monday = base - startWeekday * DAY_MS + step * 7 * DAY_MS;
      for (const day of days.map((day) => (day + 6) % 7).sort((a, b) => a - b))
        yield fromMs(monday + day * DAY_MS);
    } else if (rule.freq === 'MONTHLY') {
      const index = start.month - 1 + step;
      const year = start.year + Math.floor(index / 12);
      const month = (index % 12) + 1;
      if (rule.byDay.length) {
        for (const day of monthDays(year, month, rule.byDay))
          yield { ...start, year, month, day };
      } else if (start.day <= daysInMonth(year, month)) {
        yield { ...start, year, month };
      }
    } else {
      const year = start.year + step;
      if (start.day <= daysInMonth(year, start.month)) yield { ...start, year };
    }
  }
}

export interface Occurrence {
  start: Date;
  end: Date;
}

/**
 * As ocorrências de um evento que tocam o intervalo [from, to). Sem repetição, o próprio
 * evento (se tocar). A hora de relógio mantém-se na mudança de hora (às 10:00 de Lisboa no
 * inverno e no verão); os de dia inteiro andam em dias UTC.
 */
export function occurrencesBetween(
  event: {
    startAt: Date;
    endAt: Date;
    allDay: boolean;
    recurrence: string | null;
    exdates?: Date[];
  },
  from: Date,
  to: Date,
): Occurrence[] {
  const duration = Math.max(0, event.endAt.getTime() - event.startAt.getTime());
  const touches = (start: Date) =>
    start < to && start.getTime() + Math.max(duration, 1) > from.getTime();
  const rule = parseRecurrence(event.recurrence);
  if (!rule)
    return touches(event.startAt)
      ? [{ start: event.startAt, end: event.endAt }]
      : [];
  const excluded = new Set((event.exdates ?? []).map((date) => date.getTime()));
  const startWall = wallOf(event.startAt, event.allDay);
  const result: Occurrence[] = [];
  let seen = 0;
  for (const wall of candidateDays(startWall, rule)) {
    const start = instantOf(wall, event.allDay);
    if (start < event.startAt) continue;
    if (rule.until && start > rule.until) break;
    if (start >= to) break;
    seen++;
    if (rule.count && seen > rule.count) break;
    if (seen > 100_000) break;
    if (excluded.has(start.getTime()) || !touches(start)) continue;
    result.push({ start, end: new Date(start.getTime() + duration) });
    if (result.length >= MAX_OCCURRENCES) break;
  }
  return result;
}

/** A primeira ocorrência que começa em ou depois de `after` (para os lembretes). */
export function nextOccurrence(
  event: Parameters<typeof occurrencesBetween>[0],
  after: Date,
  horizonDays = 400,
): Occurrence | null {
  const to = new Date(after.getTime() + horizonDays * DAY_MS);
  return (
    occurrencesBetween(event, after, to).find((occ) => occ.start >= after) ??
    null
  );
}
