import {
  CALENDAR_EVENT_COLOR_KEYS,
  type CalendarEventColor,
} from '@myhomelab/shared';
import { CalendarEvent } from 'src/generated/prisma/client/client';
import { cleanAttendees } from 'src/calendar-sync/helpers/eventFields';
import { normalizeName } from 'src/todo/helpers/normalizeName';
import {
  formatRecurrence,
  parseRecurrence,
  RecurrenceFrequency,
} from 'src/calendar/helpers/recurrence';
import { AgentContext } from '../agents/agent-context';
import {
  failure,
  lisbonInstant,
  lisbonToday,
  TIME_ZONE,
} from 'src/utils/lisbonTime';

/** Quantas ocorrências se mostram de uma vez. */
const MAX_EVENTS = 80;
const DAY_MS = 86_400_000;

const FREQUENCIES: Record<string, RecurrenceFrequency> = {
  diario: 'DAILY',
  semanal: 'WEEKLY',
  mensal: 'MONTHLY',
  anual: 'YEARLY',
};

const authorOf = (context: AgentContext) =>
  context.team.find((agent) => agent.key === context.agentKey)?.name ??
  'Jarvis';

const dayPlus = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);

const formatWhen = (event: CalendarEvent, start: Date, end: Date) => {
  if (event.allDay) {
    const first = start.toISOString().slice(0, 10);
    const last = new Date(end.getTime() - DAY_MS).toISOString().slice(0, 10);
    return last > first
      ? `${first} a ${last} (dia inteiro)`
      : `${first} (dia inteiro)`;
  }
  const fmt = (date: Date) =>
    date.toLocaleString('pt-PT', {
      timeZone: TIME_ZONE,
      dateStyle: 'short',
      timeStyle: 'short',
    });
  const endTime = end.toLocaleTimeString('pt-PT', {
    timeZone: TIME_ZONE,
    timeStyle: 'short',
  });
  return lisbonToday(start) === lisbonToday(end)
    ? `${fmt(start)}–${endTime}`
    : `${fmt(start)} a ${fmt(end)}`;
};

const describe = (
  event: CalendarEvent,
  start: Date,
  end: Date,
  calendarName?: string,
) =>
  [
    event.title,
    formatWhen(event, start, end),
    calendarName ? `calendário ${calendarName}` : null,
    event.location ? `local ${event.location}` : null,
    event.recurrence ? `repete ${event.recurrence}` : null,
    event.seriesId ? 'ocorrência mudada da série' : null,
    event.reminders.length
      ? `lembretes ${event.reminders.join(', ')} min antes`
      : null,
    event.categories.length ? `etiquetas ${event.categories.join(', ')}` : null,
    event.color ? `cor ${event.color}` : null,
    event.status === 'TENTATIVE' ? 'provisório' : null,
    event.busy ? null : 'livre',
    event.visibility !== 'DEFAULT' ? event.visibility.toLowerCase() : null,
    attendeesText(event),
    event.organizer ? `organizador ${event.organizer}` : null,
    event.conferenceUrl ? `videochamada ${event.conferenceUrl}` : null,
    event.notes ? `notas: ${event.notes.slice(0, 160)}` : null,
    event.links.length ? `links ${event.links.join(' ')}` : null,
    `id ${event.id}`,
  ]
    .filter(Boolean)
    .join(' · ');

const RESPONSES: Record<string, string> = {
  NEEDS_ACTION: 'sem resposta',
  ACCEPTED: 'aceitou',
  DECLINED: 'recusou',
  TENTATIVE: 'talvez',
};

function attendeesText(event: CalendarEvent) {
  const attendees = cleanAttendees(event.attendees);
  if (!attendees.length) return null;
  return `convidados ${attendees
    .map(
      (attendee) =>
        `${attendee.name ? `${attendee.name} <${attendee.email}>` : attendee.email} (${RESPONSES[attendee.status]}${attendee.optional ? ', opcional' : ''})`,
    )
    .join(', ')}`;
}

async function findCalendar(context: AgentContext, wanted: string) {
  const calendars = await context.calendar.calendars(context.userId);
  const target = normalizeName(wanted);
  return (
    calendars.find((entry) => entry.id === wanted.trim()) ??
    calendars.find((entry) => normalizeName(entry.name) === target) ??
    calendars.find((entry) => normalizeName(entry.name).includes(target)) ??
    `Não encontrei o calendário "${wanted}". Os calendários são: ${calendars.map((entry) => entry.name).join(', ')}.`
  );
}

/** A repetição pedida: uma RRULE, ou diario/semanal/mensal/anual (com os dias e o fim). */
function recurrenceOf(input: {
  repeat?: string;
  repeat_days?: string[];
  repeat_until?: string;
  repeat_count?: number;
}): string | null | undefined {
  if (input.repeat === undefined) return undefined;
  const repeat = input.repeat.trim();
  if (!repeat || repeat === 'nao') return null;
  const freq = FREQUENCIES[normalizeName(repeat)];
  const rule = freq ? parseRecurrence(`FREQ=${freq}`) : parseRecurrence(repeat);
  if (!rule)
    throw new Error(
      `Repetição "${repeat}" não percebida: usa diario, semanal, mensal, anual ou uma RRULE.`,
    );
  if (input.repeat_days?.length)
    rule.byDay = input.repeat_days.flatMap((day) => {
      const index = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].indexOf(
        day.trim().toUpperCase().slice(0, 2),
      );
      return index < 0 ? [] : [{ day: index, nth: null }];
    });
  if (input.repeat_count) rule.count = input.repeat_count;
  if (input.repeat_until)
    rule.until = new Date(`${input.repeat_until}T23:59:59Z`);
  return formatRecurrence(rule);
}

interface WhenInput {
  date?: string;
  time?: string;
  end_date?: string;
  end_time?: string;
  all_day?: boolean;
}

/** O início e o fim pedidos (hora de Portugal); sem hora é dia inteiro, sem fim é 1 h ou 1 dia. */
function timesOf(input: WhenInput, current?: CalendarEvent) {
  if (
    !input.date &&
    !input.time &&
    !input.end_date &&
    !input.end_time &&
    input.all_day === undefined
  )
    return {};
  const date =
    input.date ??
    (current
      ? current.allDay
        ? current.startAt.toISOString().slice(0, 10)
        : lisbonToday(current.startAt)
      : null);
  if (!date) throw new Error('Falta a data (AAAA-MM-DD).');
  const allDay = input.all_day ?? !input.time;
  if (allDay) {
    const endDay = input.end_date ?? date;
    return { allDay: true, startAt: `${date}`, endAt: dayPlus(endDay, 1) };
  }
  const time = input.time ?? '09:00';
  const start = lisbonInstant(date, time);
  const end = input.end_time
    ? lisbonInstant(input.end_date ?? date, input.end_time)
    : new Date(start.getTime() + 3_600_000);
  return {
    allDay: false,
    startAt: start.toISOString(),
    endAt: end.toISOString(),
  };
}

/** O evento pelo id, ou pelo título entre os dos próximos 400 dias. */
async function findEvent(
  context: AgentContext,
  wanted: string,
): Promise<CalendarEvent | string> {
  try {
    return await context.calendar.get(context.userId, wanted.trim());
  } catch {
    const from = new Date(Date.now() - 30 * DAY_MS);
    const occurrences = await context.calendar.events(context.userId, {
      from: from.toISOString(),
      to: new Date(from.getTime() + 400 * DAY_MS).toISOString(),
    });
    const target = normalizeName(wanted);
    const unique = [
      ...new Map(occurrences.map((occ) => [occ.id, occ])).values(),
    ];
    const exact = unique.filter(
      (event) => normalizeName(event.title) === target,
    );
    const matches = exact.length
      ? exact
      : unique.filter((event) => normalizeName(event.title).includes(target));
    if (matches.length === 1) return matches[0];
    if (!matches.length) return `Não encontrei nenhum evento com "${wanted}".`;
    return `Há vários eventos com "${wanted}"; diz qual pelo id: ${matches
      .map((event) => `"${event.title}" (id ${event.id})`)
      .join('; ')}.`;
  }
}

export async function calendarCalendars(
  context: AgentContext,
): Promise<string> {
  try {
    const calendars = await context.calendar.calendars(context.userId);
    return `Calendários:\n${calendars
      .map(
        (calendar) =>
          `${calendar.name} (${calendar.eventCount} eventos${calendar.synced ? ', sincronizado' : ''}${calendar.readOnly ? ', subscrição só de leitura' : ''}) · id ${calendar.id}`,
      )
      .join('\n')}`;
  } catch (error) {
    return failure(error);
  }
}

export async function calendarEvents(
  context: AgentContext,
  input: {
    from?: string;
    days?: number;
    calendar?: string;
    search?: string;
    tag?: string;
  },
): Promise<string> {
  try {
    const from = input.from ?? lisbonToday();
    const days = Math.min(Math.max(input.days ?? 7, 1), 400);
    const calendars = await context.calendar.calendars(context.userId);
    const names = new Map(
      calendars.map((calendar) => [calendar.id, calendar.name]),
    );
    let calendarId: string | undefined;
    if (input.calendar?.trim()) {
      const calendar = await findCalendar(context, input.calendar);
      if (typeof calendar === 'string') return calendar;
      calendarId = calendar.id;
    }
    const occurrences = await context.calendar.events(context.userId, {
      from: lisbonInstant(from).toISOString(),
      to: lisbonInstant(dayPlus(from, days)).toISOString(),
      calendarId,
      search: input.search,
      tag: input.tag,
    });
    if (!occurrences.length)
      return `Nada no calendário de ${from} a ${dayPlus(from, days - 1)}.`;
    const shown = occurrences.slice(0, MAX_EVENTS);
    return (
      `${occurrences.length} no calendário de ${from} a ${dayPlus(from, days - 1)} (hoje é ${lisbonToday()}):\n` +
      shown
        .map((occ) =>
          describe(
            occ,
            occ.occurrenceStart,
            occ.occurrenceEnd,
            calendarId ? undefined : names.get(occ.calendarId),
          ),
        )
        .join('\n') +
      (occurrences.length > shown.length
        ? `\n… e mais ${occurrences.length - shown.length}.`
        : '')
    );
  } catch (error) {
    return failure(error);
  }
}

export interface CalendarEventInput extends WhenInput {
  calendar?: string;
  title?: string;
  location?: string;
  notes?: string;
  repeat?: string;
  repeat_days?: string[];
  repeat_until?: string;
  repeat_count?: number;
  reminders?: number[];
  links?: string[];
  tags?: string[];
  color?: string | null;
  tentative?: boolean;
  free?: boolean;
  visibility?: 'DEFAULT' | 'PUBLIC' | 'PRIVATE' | 'CONFIDENTIAL';
  attendees?: { email: string; name?: string; optional?: boolean }[];
  meet?: boolean;
  notify_guests?: boolean;
}

/** Os pormenores pedidos (só os que vieram). */
function detailsOf(input: CalendarEventInput) {
  if (
    input.color !== undefined &&
    input.color !== null &&
    !CALENDAR_EVENT_COLOR_KEYS.includes(input.color as CalendarEventColor)
  )
    throw new Error(
      `Cor "${input.color}" não existe: usa ${CALENDAR_EVENT_COLOR_KEYS.join(', ')} (ou null para a do calendário).`,
    );
  return {
    reminders: input.reminders,
    categories: input.tags,
    color: input.color as CalendarEventColor | null | undefined,
    status:
      input.tentative === undefined
        ? undefined
        : input.tentative
          ? ('TENTATIVE' as const)
          : ('CONFIRMED' as const),
    busy: input.free === undefined ? undefined : !input.free,
    visibility: input.visibility,
    attendees: input.attendees,
    meetRequested: input.meet,
    notifyGuests: input.notify_guests,
  };
}

/** O início de uma ocorrência de uma série (o dia pedido, à hora da série). */
function occurrenceStart(
  event: CalendarEvent,
  date: string,
  time?: string,
): Date {
  if (event.allDay) return new Date(`${date}T00:00:00Z`);
  return lisbonInstant(
    date,
    time ??
      event.startAt.toLocaleTimeString('pt-PT', {
        timeZone: TIME_ZONE,
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }),
  );
}

export async function calendarCreate(
  context: AgentContext,
  input: CalendarEventInput & { calendar: string; title: string; date: string },
): Promise<string> {
  try {
    const calendar =
      (await context.calendar.calendars(context.userId)).find(
        (entry) =>
          normalizeName(entry.name) === normalizeName(input.calendar) ||
          entry.id === input.calendar,
      ) ??
      (await context.calendar.ensureCalendar(context.userId, input.calendar));
    const times = timesOf(input) as {
      allDay: boolean;
      startAt: string;
      endAt: string;
    };
    const event = await context.calendar.create(
      context.userId,
      {
        calendarId: calendar.id,
        title: input.title,
        notes: input.notes,
        location: input.location,
        ...times,
        recurrence: recurrenceOf(input) ?? null,
        links: input.links,
        ...detailsOf(input),
      },
      authorOf(context),
    );
    return `Criado no calendário ${calendar.name}: ${describe(event, event.startAt, event.endAt)}`;
  } catch (error) {
    return failure(error);
  }
}

export async function calendarUpdate(
  context: AgentContext,
  input: CalendarEventInput & {
    event: string;
    occurrence_date?: string;
    occurrence_time?: string;
  },
): Promise<string> {
  try {
    const event = await findEvent(context, input.event);
    if (typeof event === 'string') return event;
    if (input.occurrence_date && event.recurrence) {
      const at = occurrenceStart(
        event,
        input.occurrence_date,
        input.occurrence_time,
      );
      const saved = await context.calendar.update(
        context.userId,
        event.id,
        {
          title: input.title,
          notes: input.notes,
          location: input.location,
          ...timesOf(
            { ...input, date: input.date ?? input.occurrence_date },
            event,
          ),
          links: input.links,
          ...detailsOf(input),
        },
        at.toISOString(),
      );
      return `Mudada só a ocorrência de ${input.occurrence_date} (a série fica igual): ${describe(saved, saved.startAt, saved.endAt)}`;
    }
    let calendarId: string | undefined;
    if (input.calendar?.trim()) {
      const calendar = await findCalendar(context, input.calendar);
      if (typeof calendar === 'string') return calendar;
      calendarId = calendar.id;
    }
    const saved = await context.calendar.update(context.userId, event.id, {
      calendarId,
      title: input.title,
      notes: input.notes,
      location: input.location,
      ...timesOf(input, event),
      recurrence: recurrenceOf(input),
      links: input.links,
      ...detailsOf(input),
    });
    return `Mudado: ${describe(saved, saved.startAt, saved.endAt)}`;
  } catch (error) {
    return failure(error);
  }
}

export async function calendarDelete(
  context: AgentContext,
  input: { event: string; occurrence_date?: string; occurrence_time?: string },
): Promise<string> {
  try {
    const event = await findEvent(context, input.event);
    if (typeof event === 'string') return event;
    if (input.occurrence_date && event.recurrence) {
      const at = occurrenceStart(
        event,
        input.occurrence_date,
        input.occurrence_time,
      );
      await context.calendar.remove(context.userId, event.id, at.toISOString());
      return `Apagada a ocorrência de ${input.occurrence_date} de "${event.title}" (a série continua).`;
    }
    await context.calendar.remove(context.userId, event.id);
    return `Apagado: "${event.title}"${event.recurrence ? ' (a série toda)' : ''}.`;
  } catch (error) {
    return failure(error);
  }
}

export async function calendarCreateCalendar(
  context: AgentContext,
  input: { name: string; parent?: string; color?: string },
): Promise<string> {
  try {
    let parentId: string | undefined;
    if (input.parent?.trim()) {
      const parent = await findCalendar(context, input.parent);
      if (typeof parent === 'string') return parent;
      parentId = parent.id;
    }
    const calendar = await context.calendar.createCalendar(context.userId, {
      name: input.name,
      parentId,
      color: input.color,
    });
    return `Calendário criado: ${calendar.name} · id ${calendar.id}`;
  } catch (error) {
    return failure(error);
  }
}

export async function calendarTags(context: AgentContext): Promise<string> {
  try {
    const tags = await context.calendar.tags(context.userId);
    return tags.length
      ? `Etiquetas: ${tags.map((tag) => `${tag.name} (${tag.count})`).join(', ')}`
      : 'Ainda não há etiquetas no Calendário.';
  } catch (error) {
    return failure(error);
  }
}

export async function calendarFree(
  context: AgentContext,
  input: {
    from?: string;
    days?: number;
    minutes?: number;
    day_start?: number;
    day_end?: number;
  },
): Promise<string> {
  try {
    const from = input.from ?? lisbonToday();
    const days = Math.min(Math.max(input.days ?? 5, 1), 31);
    const minutes = Math.min(Math.max(input.minutes ?? 60, 5), 24 * 60);
    const dayStart = Math.min(Math.max(input.day_start ?? 9, 0), 23);
    const dayEnd = Math.min(Math.max(input.day_end ?? 19, dayStart + 1), 24);
    const start = new Date(Math.max(lisbonInstant(from).getTime(), Date.now()));
    const slots = await context.calendar.freeSlots(
      context.userId,
      start,
      lisbonInstant(dayPlus(from, days)),
      minutes,
      dayStart,
      dayEnd,
    );
    if (!slots.length)
      return `Sem ${minutes} min livres seguidos entre as ${dayStart}h e as ${dayEnd}h de ${from} a ${dayPlus(from, days - 1)}.`;
    const fmt = (date: Date) =>
      date.toLocaleString('pt-PT', {
        timeZone: TIME_ZONE,
        weekday: 'short',
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    const time = (date: Date) =>
      date.toLocaleTimeString('pt-PT', {
        timeZone: TIME_ZONE,
        hour: '2-digit',
        minute: '2-digit',
      });
    return (
      `Livre (≥ ${minutes} min, ${dayStart}h–${dayEnd}h):\n` +
      slots
        .slice(0, 40)
        .map((slot) => `${fmt(slot.start)}–${time(slot.end)}`)
        .join('\n')
    );
  } catch (error) {
    return failure(error);
  }
}
