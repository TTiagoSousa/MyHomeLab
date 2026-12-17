import { cleanAttendees } from 'src/calendar-sync/helpers/eventFields';

/** Os campos de uma ocorrência mudada (e de qualquer evento). */
export const DETAIL_FIELDS = [
  'title',
  'notes',
  'location',
  'startAt',
  'endAt',
  'allDay',
  'reminders',
  'categories',
  'color',
  'status',
  'busy',
  'visibility',
  'attendees',
  'links',
] as const;

/** Os campos de um evento da subscrição (os da série por cima dos de cada ocorrência). */
export const EVENT_FIELDS = [
  ...DETAIL_FIELDS,
  'recurrence',
  'exdates',
  'organizer',
  'conferenceUrl',
] as const;

const normalize = (key: string, value: unknown): unknown => {
  if (key === 'attendees') return cleanAttendees(value);
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value))
    return value.map((item: unknown) =>
      item instanceof Date ? item.toISOString() : item,
    );
  return value ?? null;
};

/**
 * Uma impressão dos campos que vêm do ficheiro, para só escrever o que mudou: a volta das
 * 6 horas deixava de reescrever milhares de eventos iguais.
 */
export function eventFingerprint(
  fields: object,
  keys: readonly string[],
): string {
  const record = fields as Record<string, unknown>;
  return JSON.stringify(keys.map((key) => normalize(key, record[key])));
}
