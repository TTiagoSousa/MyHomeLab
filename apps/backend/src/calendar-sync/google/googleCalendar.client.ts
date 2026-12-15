import { randomUUID } from 'crypto';
import {
  CALENDAR_EVENT_COLORS,
  CALENDAR_VISIBILITIES,
  type CalendarAttendee,
  type CalendarVisibility,
} from '@myhomelab/shared';
import { GOOGLE_TIMEOUT_MS } from 'src/connected-account/google/google-oauth.client';
import { googleFetch } from 'src/connected-account/google/googleFetch';
import { cleanRecurrence } from 'src/calendar/helpers/recurrence';
import {
  exdateLines,
  lineText,
  parseExdates,
  parseLine,
  rruleFor,
} from '../helpers/ics';
import {
  CalendarNotFoundError,
  EventRemote,
  RemoteCalendar,
  RemoteEvent,
  RemoteEventDetails,
  RemoteEventInput,
  RemoteOverride,
} from '../remote/eventRemote';

const API = 'https://www.googleapis.com/calendar/v3';
const DAY_MS = 86_400_000;

interface GoogleEventTime {
  date?: string;
  dateTime?: string;
  timeZone?: string;
}

interface GoogleAttendee {
  email?: string;
  displayName?: string;
  responseStatus?: string;
  optional?: boolean;
  resource?: boolean;
  organizer?: boolean;
  self?: boolean;
}

interface GoogleEvent {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: GoogleEventTime;
  end?: GoogleEventTime;
  recurrence?: string[];
  recurringEventId?: string;
  originalStartTime?: GoogleEventTime;
  reminders?: {
    useDefault?: boolean;
    overrides?: { method?: string; minutes: number }[];
  };
  colorId?: string;
  transparency?: string;
  visibility?: string;
  attendees?: GoogleAttendee[];
  organizer?: { email?: string };
  hangoutLink?: string;
  conferenceData?: {
    entryPoints?: { entryPointType?: string; uri?: string }[];
  };
  source?: { url?: string; title?: string };
  extendedProperties?: { private?: Record<string, string> };
  updated?: string;
}

/** As etiquetas e os links guardam-se em propriedades privadas do evento (o Google não tem etiquetas). */
const TAGS_KEY = 'myhomelabTags';
const LINKS_KEY = 'myhomelabLinks';

const RESPONSES: Record<string, CalendarAttendee['status']> = {
  needsAction: 'NEEDS_ACTION',
  accepted: 'ACCEPTED',
  declined: 'DECLINED',
  tentative: 'TENTATIVE',
};
const GOOGLE_RESPONSES: Record<CalendarAttendee['status'], string> = {
  NEEDS_ACTION: 'needsAction',
  ACCEPTED: 'accepted',
  DECLINED: 'declined',
  TENTATIVE: 'tentative',
};

const parseList = (value: string | undefined): string[] => {
  if (!value) return [];
  try {
    const list: unknown = JSON.parse(value);
    return Array.isArray(list)
      ? list.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
};

/** Uma lista em JSON que caiba numa propriedade do Google (1024 caracteres). */
function fitList(values: string[]): string {
  const list = [...values];
  while (list.length && JSON.stringify(list).length > 1024) list.pop();
  return JSON.stringify(list);
}

const isWebLink = (value: string) => /^https?:\/\//i.test(value);

async function failure(response: Response, what: string): Promise<Error> {
  const body = await response.text().catch(() => '');
  if (body.includes('accessNotConfigured'))
    return new Error(
      `${what}: liga a Google Calendar API no projeto da Google Cloud`,
    );
  if (response.status === 403 && /insufficient/i.test(body))
    return new Error(
      `${what}: esta conta Google não deu acesso ao calendário — volta a ligá-la em Apps (Google Calendar)`,
    );
  return new Error(`${what}: ${response.status}`);
}

const timeOf = (time: GoogleEventTime | undefined) => {
  if (time?.date)
    return { date: new Date(`${time.date}T00:00:00.000Z`), allDay: true };
  if (time?.dateTime) return { date: new Date(time.dateTime), allDay: false };
  return null;
};

/** O que um evento ou uma ocorrência do Google tem (sem a série). */
function detailsFromGoogle(item: GoogleEvent): RemoteEventDetails | null {
  const start = timeOf(item.start);
  if (!start) return null;
  const end =
    timeOf(item.end)?.date ??
    new Date(start.date.getTime() + (start.allDay ? DAY_MS : 0));
  const reminders =
    item.reminders?.useDefault === false
      ? (item.reminders.overrides ?? []).map((override) => override.minutes)
      : [];
  const own = item.extendedProperties?.private ?? {};
  const links = parseList(own[LINKS_KEY]);
  const color = CALENDAR_EVENT_COLORS.find(
    (entry) => entry.googleId === item.colorId,
  );
  const visibility = (item.visibility ?? 'default').toUpperCase();
  return {
    title: item.summary ?? '',
    notes: item.description ?? null,
    location: item.location ?? null,
    start: start.date,
    end,
    allDay: start.allDay,
    reminders: [...new Set(reminders)].sort((x, y) => x - y),
    categories: parseList(own[TAGS_KEY]),
    color: color?.key ?? null,
    status: item.status === 'tentative' ? 'TENTATIVE' : 'CONFIRMED',
    busy: item.transparency !== 'transparent',
    visibility: CALENDAR_VISIBILITIES.includes(visibility as CalendarVisibility)
      ? (visibility as CalendarVisibility)
      : 'DEFAULT',
    attendees: (item.attendees ?? [])
      .filter((attendee) => attendee.email && !attendee.resource)
      .map((attendee) => ({
        email: attendee.email!.toLowerCase(),
        name: attendee.displayName ?? null,
        status: RESPONSES[attendee.responseStatus ?? ''] ?? 'NEEDS_ACTION',
        optional: attendee.optional === true,
      })),
    links: links.length ? links : item.source?.url ? [item.source.url] : [],
  };
}

const conferenceOf = (item: GoogleEvent) =>
  item.hangoutLink ??
  item.conferenceData?.entryPoints?.find(
    (entry) => entry.entryPointType === 'video',
  )?.uri ??
  null;

/** Um evento do Google como o MyHomeLab o guarda (a série com as ocorrências apagadas e as mudadas). */
export function fromGoogle(
  item: GoogleEvent,
  exdates: Date[] = [],
  exceptions: GoogleEvent[] = [],
): RemoteEvent | null {
  const details = detailsFromGoogle(item);
  if (!details) return null;
  const lines = (item.recurrence ?? []).map(parseLine);
  const rrule = lines.find((line) => line.name === 'RRULE')?.value ?? null;
  let recurrence: string | null = null;
  try {
    recurrence = cleanRecurrence(rrule);
  } catch {
    recurrence = null;
  }
  const overrides: RemoteOverride[] = recurrence
    ? exceptions.flatMap((exception) => {
        const originalStart = timeOf(exception.originalStartTime)?.date;
        const exceptionDetails = detailsFromGoogle(exception);
        return originalStart && exceptionDetails
          ? [{ ...exceptionDetails, originalStart }]
          : [];
      })
    : [];
  const updated = [item, ...exceptions]
    .map((entry) => (entry.updated ? new Date(entry.updated).getTime() : 0))
    .reduce((max, value) => Math.max(max, value), 0);
  return {
    ...details,
    id: item.id,
    recurrence,
    exdates: [...parseExdates(lines), ...exdates],
    overrides,
    meetRequested: false,
    notifyGuests: false,
    organizer: item.organizer?.email?.toLowerCase() ?? null,
    conferenceUrl: conferenceOf(item),
    updated: new Date(updated),
  };
}

/** O corpo de um evento ou de uma ocorrência para a API (dias ou horas de Lisboa). */
function detailsToGoogle(event: RemoteEventDetails) {
  const time = (date: Date) =>
    event.allDay
      ? {
          date: date.toISOString().slice(0, 10),
          dateTime: null,
          timeZone: null,
        }
      : { dateTime: date.toISOString(), date: null, timeZone: 'Europe/Lisbon' };
  const webLink = event.links.find(isWebLink);
  return {
    summary: event.title,
    description: event.notes ?? '',
    location: event.location ?? '',
    start: time(event.start),
    end: time(event.end),
    reminders: event.reminders.length
      ? {
          useDefault: false,
          overrides: event.reminders.map((minutes) => ({
            method: 'popup',
            minutes,
          })),
        }
      : { useDefault: true },
    colorId:
      CALENDAR_EVENT_COLORS.find((entry) => entry.key === event.color)
        ?.googleId ?? null,
    status: event.status === 'TENTATIVE' ? 'tentative' : 'confirmed',
    transparency: event.busy ? 'opaque' : 'transparent',
    visibility: event.visibility.toLowerCase(),
    attendees: event.attendees.map((attendee) => ({
      email: attendee.email,
      ...(attendee.name ? { displayName: attendee.name } : {}),
      optional: attendee.optional,
      responseStatus: GOOGLE_RESPONSES[attendee.status],
    })),
    source: webLink ? { url: webLink, title: event.title || webLink } : null,
    extendedProperties: {
      private: {
        [TAGS_KEY]: fitList(event.categories),
        [LINKS_KEY]: fitList(event.links),
      },
    },
  };
}

/** O corpo de um evento para a API (a série com os dias apagados; o Meet quando se pede). */
export function toGoogle(event: RemoteEventInput) {
  return {
    ...detailsToGoogle(event),
    recurrence: event.recurrence
      ? [
          `RRULE:${rruleFor(event.recurrence, event.allDay)}`,
          ...exdateLines(event.exdates, event.allDay).map(lineText),
        ]
      : [],
    ...(event.meetRequested
      ? {
          conferenceData: {
            createRequest: {
              requestId: randomUUID(),
              conferenceSolutionKey: { type: 'hangoutsMeet' },
            },
          },
        }
      : {}),
  };
}

/** O id de uma ocorrência de uma série no Google: "<série>_20261215T100000Z" (ou "_20261215" num dia inteiro). */
export const instanceId = (seriesId: string, start: Date, allDay: boolean) =>
  `${seriesId}_${
    allDay
      ? start.toISOString().slice(0, 10).replace(/-/g, '')
      : start
          .toISOString()
          .replace(/[-:]/g, '')
          .replace(/\.\d{3}/, '')
  }`;

/** Os eventos de um email do Google Calendar, com um token já válido. */
export function googleCalendarRemote(accessToken: string): EventRemote {
  const call = (path: string, init: RequestInit = {}) =>
    googleFetch(
      `${API}${path}`,
      {
        ...init,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        },
      },
      GOOGLE_TIMEOUT_MS,
    );
  const id = (calendarId: string) => encodeURIComponent(calendarId);
  /** As ocorrências mudadas de cada série, da última leitura (para as desfazer quando cá voltam ao normal). */
  const exceptionsOf = new Map<string, GoogleEvent[]>();

  const writeParams = (event: RemoteEventInput) =>
    new URLSearchParams({
      conferenceDataVersion: '1',
      sendUpdates: event.notifyGuests ? 'all' : 'none',
    }).toString();

  async function writeEvent(
    calendarId: string,
    eventId: string | null,
    event: RemoteEventInput,
  ): Promise<GoogleEvent> {
    const response = await call(
      eventId
        ? `/calendars/${id(calendarId)}/events/${id(eventId)}?${writeParams(event)}`
        : `/calendars/${id(calendarId)}/events?${writeParams(event)}`,
      {
        method: eventId ? 'PATCH' : 'POST',
        body: JSON.stringify(toGoogle(event)),
      },
    );
    if (response.status === 404 && !eventId)
      throw new CalendarNotFoundError(calendarId);
    if (!response.ok)
      throw await failure(
        response,
        eventId
          ? 'Falha ao mudar o evento no Google'
          : 'Falha ao criar o evento no Google',
      );
    return (await response.json()) as GoogleEvent;
  }

  /**
   * As ocorrências mudadas: cada uma de cá escreve-se na ocorrência de lá; as que lá estão
   * mudadas e cá já não, voltam a ser como a série.
   */
  async function writeOverrides(
    calendarId: string,
    series: GoogleEvent,
    event: RemoteEventInput,
  ): Promise<GoogleEvent[]> {
    if (!event.recurrence) return [];
    const written: GoogleEvent[] = [];
    const wanted = new Map(
      event.overrides.map((override) => [
        override.originalStart.getTime(),
        override,
      ]),
    );
    const duration = event.end.getTime() - event.start.getTime();
    const skipped = new Set(event.exdates.map((date) => date.getTime()));
    const revert = (exceptionsOf.get(series.id) ?? []).flatMap((exception) => {
      const at = timeOf(exception.originalStartTime)?.date;
      return at && !wanted.has(at.getTime()) && !skipped.has(at.getTime())
        ? [at]
        : [];
    });
    const targets: [Date, RemoteEventDetails][] = [
      ...event.overrides.map(
        (override) =>
          [override.originalStart, override] as [Date, RemoteEventDetails],
      ),
      ...revert.map(
        (at) =>
          [
            at,
            { ...event, start: at, end: new Date(at.getTime() + duration) },
          ] as [Date, RemoteEventDetails],
      ),
    ];
    for (const [at, details] of targets) {
      const response = await call(
        `/calendars/${id(calendarId)}/events/${id(instanceId(series.id, at, event.allDay))}?${writeParams(event)}`,
        { method: 'PATCH', body: JSON.stringify(detailsToGoogle(details)) },
      );
      if (response.status === 404 || response.status === 410) continue;
      if (!response.ok)
        throw await failure(
          response,
          'Falha ao mudar uma ocorrência do evento no Google',
        );
      const saved = (await response.json()) as GoogleEvent;
      if (wanted.has(at.getTime())) written.push(saved);
    }
    exceptionsOf.set(series.id, written);
    return written;
  }

  /** A cor do calendário na lista dele (#rrggbb). */
  async function setColor(calendarId: string, color: string) {
    const response = await call(
      `/users/me/calendarList/${id(calendarId)}?colorRgbFormat=true`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          backgroundColor: color,
          foregroundColor: '#ffffff',
        }),
      },
    );
    if (response.status === 404) throw new CalendarNotFoundError(calendarId);
    if (!response.ok)
      throw await failure(
        response,
        'Falha ao mudar a cor do calendário no Google',
      );
  }

  async function saveEvent(
    calendarId: string,
    eventId: string | null,
    event: RemoteEventInput,
  ): Promise<RemoteEvent> {
    const series = await writeEvent(calendarId, eventId, event);
    const exceptions = await writeOverrides(calendarId, series, event);
    return fromGoogle(series, [], exceptions)!;
  }

  return {
    async listCalendars(): Promise<RemoteCalendar[]> {
      const calendars: RemoteCalendar[] = [];
      let pageToken: string | undefined;
      do {
        const params = new URLSearchParams({
          maxResults: '250',
          minAccessRole: 'writer',
        });
        if (pageToken) params.set('pageToken', pageToken);
        const response = await call(
          `/users/me/calendarList?${params.toString()}`,
        );
        if (!response.ok)
          throw await failure(
            response,
            'Falha ao ler os calendários do Google',
          );
        const data = (await response.json()) as {
          items?: {
            id: string;
            summary?: string;
            summaryOverride?: string;
            backgroundColor?: string;
          }[];
          nextPageToken?: string;
        };
        for (const item of data.items ?? [])
          calendars.push({
            id: item.id,
            title: item.summaryOverride ?? item.summary ?? item.id,
            color: item.backgroundColor ?? null,
          });
        pageToken = data.nextPageToken;
      } while (pageToken);
      return calendars;
    },

    async createCalendar(title: string, color?: string | null) {
      const response = await call('/calendars', {
        method: 'POST',
        body: JSON.stringify({ summary: title, timeZone: 'Europe/Lisbon' }),
      });
      if (!response.ok)
        throw await failure(response, 'Falha ao criar o calendário no Google');
      const calendar = (await response.json()) as {
        id: string;
        summary: string;
      };
      if (color) await setColor(calendar.id, color);
      return { id: calendar.id, title: calendar.summary, color: color ?? null };
    },

    async renameCalendar(calendarId: string, title: string) {
      const response = await call(`/calendars/${id(calendarId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ summary: title }),
      });
      if (response.status === 404) throw new CalendarNotFoundError(calendarId);
      if (!response.ok)
        throw await failure(
          response,
          'Falha ao mudar o nome do calendário no Google',
        );
    },

    setCalendarColor: (calendarId: string, color: string) =>
      setColor(calendarId, color),

    async deleteCalendar(calendarId: string) {
      const response = await call(`/calendars/${id(calendarId)}`, {
        method: 'DELETE',
      });
      if (!response.ok && response.status !== 404 && response.status !== 410)
        throw await failure(response, 'Falha ao apagar o calendário no Google');
    },

    async listEvents(calendarId: string): Promise<RemoteEvent[]> {
      const items: GoogleEvent[] = [];
      let pageToken: string | undefined;
      do {
        const params = new URLSearchParams({
          maxResults: '2500',
          singleEvents: 'false',
        });
        if (pageToken) params.set('pageToken', pageToken);
        const response = await call(
          `/calendars/${id(calendarId)}/events?${params.toString()}`,
        );
        if (response.status === 404)
          throw new CalendarNotFoundError(calendarId);
        if (!response.ok)
          throw await failure(response, 'Falha ao ler os eventos do Google');
        const data = (await response.json()) as {
          items?: GoogleEvent[];
          nextPageToken?: string;
        };
        items.push(...(data.items ?? []));
        pageToken = data.nextPageToken;
      } while (pageToken);
      // As ocorrências de uma série vêm à parte: as canceladas passam a dias apagados, as mudadas ficam com a série.
      const cancelled = new Map<string, Date[]>();
      exceptionsOf.clear();
      for (const item of items) {
        if (!item.recurringEventId) continue;
        if (item.status === 'cancelled') {
          const at = timeOf(item.originalStartTime)?.date;
          if (at)
            cancelled.set(item.recurringEventId, [
              ...(cancelled.get(item.recurringEventId) ?? []),
              at,
            ]);
          continue;
        }
        exceptionsOf.set(item.recurringEventId, [
          ...(exceptionsOf.get(item.recurringEventId) ?? []),
          item,
        ]);
      }
      return items
        .filter((item) => item.status !== 'cancelled' && !item.recurringEventId)
        .flatMap((item) => {
          const event = fromGoogle(
            item,
            cancelled.get(item.id),
            exceptionsOf.get(item.id),
          );
          return event ? [event] : [];
        });
    },

    insertEvent: (calendarId, event) => saveEvent(calendarId, null, event),

    patchEvent: (calendarId, eventId, event) =>
      saveEvent(calendarId, eventId, event),

    async deleteEvent(calendarId, eventId) {
      const response = await call(
        `/calendars/${id(calendarId)}/events/${id(eventId)}?sendUpdates=none`,
        {
          method: 'DELETE',
        },
      );
      if (!response.ok && response.status !== 404 && response.status !== 410)
        throw await failure(response, 'Falha ao apagar o evento no Google');
    },
  };
}
