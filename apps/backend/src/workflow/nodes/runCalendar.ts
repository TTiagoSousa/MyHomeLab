import { renderTemplate } from '../helpers/renderTemplate';
import {
  lisbonInstant,
  lisbonToday,
  parseLisbonDate,
  TIME_ZONE,
} from 'src/utils/lisbonTime';
import { NodeContext, NodeRunner, configText } from './nodeContext';
import {
  CALENDAR_EVENT_COLOR_KEYS,
  type CalendarEventColor,
} from '@myhomelab/shared';

/** O lembrete do passo (um só) como a lista do evento. */
const reminderOf = (minutes: number | null) =>
  minutes === null ? [] : [minutes];

const DAY_MS = 86_400_000;
const FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];

const render = (context: NodeContext, key: string) =>
  renderTemplate(configText(context, key), context.outputs).trim();

const numberOf = (context: NodeContext, key: string) => {
  const raw = context.node.config[key];
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const value = Number(renderTemplate(raw, context.outputs));
  return Number.isFinite(value) ? value : null;
};

const dayPlus = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);

/** O dia de um texto (AAAA-MM-DD, "AAAA-MM-DD HH:MM" ou ISO), em Portugal. */
const dayOf = (text: string) => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const date = parseLisbonDate(text);
  if (!date) throw new Error(`Data inválida: "${text}" (usa AAAA-MM-DD).`);
  return lisbonToday(date);
};

const whenText = (allDay: boolean, start: Date) =>
  allDay
    ? start.toISOString().slice(0, 10)
    : start.toLocaleString('pt-PT', {
        timeZone: TIME_ZONE,
        dateStyle: 'short',
        timeStyle: 'short',
      });

/**
 * "Calendário": criar (ou atualizar, com "Um evento por") um evento, ler os eventos de uns
 * dias, ou apagar o evento de uma chave. O calendário vai pelo nome (criado se não existir).
 */
export const runCalendar: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'event.create';
  const calendar = context.deps.calendar;
  const userId = context.userId;
  const key = render(context, 'dedupeKey').slice(0, 120);
  const subject = key
    ? `workflow:${context.workflow.id}:${context.node.id}:${key}`
    : '';

  if (operation === 'events.list') {
    const from = render(context, 'from')
      ? dayOf(render(context, 'from'))
      : lisbonToday();
    const days = Math.min(Math.max(numberOf(context, 'days') ?? 1, 1), 60);
    const wanted = render(context, 'calendarName').toLowerCase();
    const calendars = await calendar.calendars(userId);
    const names = new Map(calendars.map((entry) => [entry.id, entry.name]));
    const filter = wanted
      ? calendars.find((entry) => entry.name.toLowerCase() === wanted)
      : undefined;
    if (wanted && !filter)
      throw new Error(
        `Não há o calendário "${render(context, 'calendarName')}".`,
      );
    const occurrences = await calendar.events(userId, {
      from: lisbonInstant(from).toISOString(),
      to: lisbonInstant(dayPlus(from, days)).toISOString(),
      calendarId: filter?.id,
    });
    const items = occurrences.map((occ) => ({
      id: occ.id,
      title: occ.title,
      start: occ.occurrenceStart.toISOString(),
      end: occ.occurrenceEnd.toISOString(),
      allDay: occ.allDay,
      location: occ.location,
      calendar: names.get(occ.calendarId) ?? '',
      when: whenText(occ.allDay, occ.occurrenceStart),
    }));
    return {
      output: {
        count: items.length,
        items,
        text: items.length
          ? items
              .map(
                (item) =>
                  `${item.when} · ${item.title}${item.location ? ` (${item.location})` : ''}`,
              )
              .join('\n')
          : 'Nada no calendário.',
      },
      summary: `${items.length} evento${items.length === 1 ? '' : 's'}`,
    };
  }

  if (operation === 'event.delete') {
    if (!subject)
      throw new Error('Põe a chave do evento ("Um evento por") a apagar.');
    const deleted = await calendar.removeSubject(userId, subject);
    return {
      output: { deleted },
      summary: deleted ? 'evento apagado' : 'não havia evento',
    };
  }

  const calendarName = render(context, 'calendarName') || 'Pessoal';
  const title = (render(context, 'title') || context.workflow.name).slice(
    0,
    300,
  );
  const dateText = render(context, 'date');
  if (!dateText) throw new Error('Põe a data do evento.');
  const time = render(context, 'time');
  const allDay = !time && !/\d{1,2}:\d{2}/.test(dateText);
  const day = dayOf(dateText);
  const duration = numberOf(context, 'durationMinutes') ?? 60;
  const startAt = allDay
    ? new Date(`${day}T00:00:00.000Z`)
    : time
      ? lisbonInstant(day, time.slice(0, 5))
      : parseLisbonDate(dateText)!;
  const endAt = allDay
    ? new Date(
        startAt.getTime() +
          Math.max(1, Math.round(duration / 1440) || 1) * DAY_MS,
      )
    : new Date(startAt.getTime() + Math.max(0, duration) * 60_000);
  const repeat = configText(context, 'repeat');
  const input = {
    calendar: calendarName,
    title,
    notes: render(context, 'notes').slice(0, 20_000) || null,
    location: render(context, 'location').slice(0, 300) || null,
    startAt,
    endAt,
    allDay,
    recurrence: FREQUENCIES.includes(repeat) ? `FREQ=${repeat}` : null,
    reminders: reminderOf(numberOf(context, 'reminderMinutes')),
    categories: render(context, 'tags')
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean),
    color: CALENDAR_EVENT_COLOR_KEYS.includes(
      configText(context, 'color') as CalendarEventColor,
    )
      ? (configText(context, 'color') as CalendarEventColor)
      : null,
    agentName: `Workflow ${context.workflow.name}`.slice(0, 60),
  };
  const event = subject
    ? await calendar.upsertSubject(userId, subject, input)
    : await calendar.create(
        userId,
        {
          calendarId: (await calendar.ensureCalendar(userId, calendarName)).id,
          title: input.title,
          notes: input.notes,
          location: input.location,
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
          allDay,
          recurrence: input.recurrence,
          reminders: input.reminders,
          categories: input.categories,
          color: input.color,
        },
        input.agentName,
      );
  return {
    output: {
      eventId: event.id,
      title: event.title,
      startAt: event.startAt.toISOString(),
      endAt: event.endAt.toISOString(),
      allDay: event.allDay,
      calendarId: event.calendarId,
    },
    summary: `evento "${event.title.slice(0, 60)}" a ${whenText(event.allDay, event.startAt)}`,
  };
};
