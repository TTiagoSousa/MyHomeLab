import {
  CALENDAR_ATTENDEE_STATUSES,
  CALENDAR_EVENT_COLOR_KEYS,
  CALENDAR_MAX_REMINDERS,
  CALENDAR_MAX_TAGS,
  type CalendarAttendee,
  type CalendarEventColor,
} from '@myhomelab/shared';
import { CalendarEvent, Prisma } from 'src/generated/prisma/client/client';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  RemoteEvent,
  RemoteEventDetails,
  RemoteEventInput,
  RemoteOverride,
} from '../remote/eventRemote';

const MAX_REMINDER_MINUTES = 40_320;

/** Os lembretes válidos: sem repetidos, por ordem, até 5. */
export const cleanReminders = (values: readonly number[]) =>
  [
    ...new Set(
      values.filter(
        (value) =>
          Number.isInteger(value) &&
          value >= 0 &&
          value <= MAX_REMINDER_MINUTES,
      ),
    ),
  ]
    .sort((a, b) => a - b)
    .slice(0, CALENDAR_MAX_REMINDERS);

/** As etiquetas: sem espaços a mais nem repetidas (sem olhar a maiúsculas), até 20. */
export const cleanCategories = (values: readonly string[]) => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const value = raw.replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!value || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    out.push(value);
  }
  return out.slice(0, CALENDAR_MAX_TAGS);
};

export const cleanColor = (value: unknown): CalendarEventColor | null =>
  CALENDAR_EVENT_COLOR_KEYS.includes(value as CalendarEventColor)
    ? (value as CalendarEventColor)
    : null;

/** Os convidados como se guardam (o JSON da base pode vir de qualquer lado). */
export function cleanAttendees(value: unknown): CalendarAttendee[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: CalendarAttendee[] = [];
  for (const raw of value as Record<string, unknown>[]) {
    const email =
      typeof raw?.email === 'string' ? raw.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+$/.test(email) || seen.has(email)) continue;
    seen.add(email);
    const name =
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, 120)
        : null;
    const status = CALENDAR_ATTENDEE_STATUSES.includes(
      raw.status as CalendarAttendee['status'],
    )
      ? (raw.status as CalendarAttendee['status'])
      : 'NEEDS_ACTION';
    out.push({ email, name, status, optional: raw.optional === true });
    if (out.length >= 100) break;
  }
  return out;
}

type EventWithOverrides = CalendarEvent & { overrides?: CalendarEvent[] };

const detailsOf = (event: CalendarEvent): RemoteEventDetails => ({
  title: event.title,
  notes: event.notes,
  location: event.location,
  start: event.startAt,
  end: event.endAt,
  allDay: event.allDay,
  reminders: event.reminders,
  categories: event.categories,
  color: cleanColor(event.color),
  status: event.status,
  busy: event.busy,
  visibility: event.visibility,
  attendees: cleanAttendees(event.attendees),
  links: event.links,
});

/** Um evento daqui (com as ocorrências mudadas) como fica lá. */
export function eventToRemote(event: EventWithOverrides): RemoteEventInput {
  const exdates = event.recurrence ? event.exdates : [];
  const skipped = new Set(exdates.map((date) => date.getTime()));
  return {
    ...detailsOf(event),
    recurrence: event.recurrence,
    exdates,
    overrides: event.recurrence
      ? (event.overrides ?? [])
          .filter(
            (override) =>
              override.originalStart &&
              !skipped.has(override.originalStart.getTime()),
          )
          .map((override) => ({
            ...detailsOf(override),
            originalStart: override.originalStart!,
          }))
      : [],
    meetRequested: event.meetRequested && !event.conferenceUrl,
    notifyGuests: event.notifyGuests,
  };
}

type EventData = Pick<
  Prisma.CalendarEventUncheckedCreateInput,
  | 'title'
  | 'notes'
  | 'location'
  | 'startAt'
  | 'endAt'
  | 'allDay'
  | 'reminders'
  | 'categories'
  | 'color'
  | 'status'
  | 'busy'
  | 'visibility'
  | 'attendees'
  | 'links'
>;

const dataOf = (remote: RemoteEventDetails): EventData => ({
  title: remote.title.trim().slice(0, 300) || '(sem título)',
  notes: remote.notes?.trim() ? remote.notes : null,
  location: remote.location?.trim() ? remote.location.slice(0, 300) : null,
  startAt: remote.start,
  endAt: remote.end < remote.start ? remote.start : remote.end,
  allDay: remote.allDay,
  reminders: cleanReminders(remote.reminders),
  categories: cleanCategories(remote.categories),
  color: cleanColor(remote.color),
  status: remote.status,
  busy: remote.busy,
  visibility: remote.visibility,
  attendees: cleanAttendees(
    remote.attendees,
  ) as unknown as Prisma.InputJsonValue,
  links: remote.links.slice(0, 20),
});

/** O que muda num evento daqui com o de lá (quem o criou fica; os lembretes avisados recomeçam). */
export function remoteToEvent(remote: RemoteEvent) {
  return {
    ...dataOf(remote),
    recurrence: remote.recurrence,
    exdates: remote.recurrence ? remote.exdates : [],
    organizer: remote.organizer,
    conferenceUrl: remote.conferenceUrl,
    remindedAt: null,
  };
}

/** As ocorrências mudadas de uma série ficam como as de lá (as que já não existem saem). */
export async function applyOverrides(
  prisma: PrismaService,
  series: Pick<CalendarEvent, 'id' | 'userId' | 'calendarId'>,
  overrides: RemoteOverride[],
) {
  const keep = overrides.map((override) => override.originalStart);
  await prisma.calendarEvent.deleteMany({
    where: { seriesId: series.id, originalStart: { notIn: keep } },
  });
  for (const override of overrides) {
    const data = { ...dataOf(override), remindedAt: null };
    await prisma.calendarEvent.upsert({
      where: {
        seriesId_originalStart: {
          seriesId: series.id,
          originalStart: override.originalStart,
        },
      },
      create: {
        ...data,
        userId: series.userId,
        calendarId: series.calendarId,
        seriesId: series.id,
        originalStart: override.originalStart,
      },
      update: data,
    });
  }
}

/** O mesmo evento dos dois lados na primeira volta: o título e o início. */
export const sameEvent = (event: CalendarEvent, remote: RemoteEvent) =>
  event.title.trim().toLowerCase() === remote.title.trim().toLowerCase() &&
  event.startAt.getTime() === remote.start.getTime();
