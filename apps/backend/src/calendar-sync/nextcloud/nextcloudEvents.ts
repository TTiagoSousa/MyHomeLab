import { randomUUID } from 'crypto';
import type { CalendarAttendee } from '@myhomelab/shared';
import { cleanRecurrence } from 'src/calendar/helpers/recurrence';
import {
  exdateLines,
  getProp,
  icsDay,
  icsLisbon,
  IcsComponent,
  icsText,
  icsUntext,
  icsUtc,
  IcsLine,
  LISBON_VTIMEZONE,
  paramOf,
  parseExdates,
  parseIcs,
  parseIcsDate,
  rruleFor,
  triggerMinutes,
  triggerOf,
  writeIcs,
} from '../helpers/ics';
import { cssOfEventColor, eventColorFromCss } from '../helpers/cssColors';
import {
  RemoteEvent,
  RemoteEventDetails,
  RemoteEventInput,
  RemoteOverride,
} from '../remote/eventRemote';

const DAY_MS = 86_400_000;

/** "PT1H30M", "P1D" → milissegundos (para um evento com DURATION em vez de DTEND). */
function durationMs(value: string): number | null {
  const match =
    /^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
      value.trim(),
    );
  if (!match) return null;
  const [, w, d, h, m, s] = match;
  return (
    ((+(w ?? 0) * 7 + +(d ?? 0)) * 24 * 3600 +
      +(h ?? 0) * 3600 +
      +(m ?? 0) * 60 +
      +(s ?? 0)) *
    1000
  );
}

const isException = (child: IcsComponent) =>
  child.name === 'VEVENT' && Boolean(getProp(child, 'RECURRENCE-ID'));

/** O evento principal do ficheiro (sem RECURRENCE-ID). */
const masterOf = (calendar: IcsComponent) =>
  calendar.children.find(
    (child) => child.name === 'VEVENT' && !getProp(child, 'RECURRENCE-ID'),
  );

const isCancelled = (event: IcsComponent) =>
  getProp(event, 'STATUS')?.value.toUpperCase() === 'CANCELLED';

/** Os valores de uma linha com vírgulas (as escapadas fazem parte do valor). */
const splitValues = (value: string) =>
  value
    .split(/(?<!\\),/)
    .map((part) => icsUntext(part).trim())
    .filter(Boolean);

const PARTSTATS: Record<string, CalendarAttendee['status']> = {
  'NEEDS-ACTION': 'NEEDS_ACTION',
  ACCEPTED: 'ACCEPTED',
  DECLINED: 'DECLINED',
  TENTATIVE: 'TENTATIVE',
};
const ICS_PARTSTATS: Record<CalendarAttendee['status'], string> = {
  NEEDS_ACTION: 'NEEDS-ACTION',
  ACCEPTED: 'ACCEPTED',
  DECLINED: 'DECLINED',
  TENTATIVE: 'TENTATIVE',
};

const mailOf = (value: string) =>
  value
    .replace(/^mailto:/i, '')
    .trim()
    .toLowerCase();

/** Uma sala do Nextcloud Talk escrita no local ("…/call/abc123"). */
const TALK_LINK = /https?:\/\/\S+\/call\/[a-z0-9]+/i;

/** O que um VEVENT tem (o principal ou uma ocorrência mudada), sem a série. */
function detailsFromVevent(event: IcsComponent): RemoteEventDetails | null {
  const startLine = getProp(event, 'DTSTART');
  const start = startLine
    ? parseIcsDate(startLine.value, startLine.params)
    : null;
  if (!start) return null;
  const endLine = getProp(event, 'DTEND');
  const durationLine = getProp(event, 'DURATION');
  const parsedEnd = endLine
    ? parseIcsDate(endLine.value, endLine.params)
    : null;
  const duration = durationLine ? durationMs(durationLine.value) : null;
  const end =
    parsedEnd?.date ??
    new Date(
      start.date.getTime() + (duration ?? (start.allDay ? DAY_MS : 3_600_000)),
    );
  const reminders = event.children
    .filter((child) => child.name === 'VALARM')
    .flatMap((alarm) => {
      const trigger = getProp(alarm, 'TRIGGER');
      if (!trigger || /RELATED=END/i.test(trigger.params)) return [];
      const minutes = triggerMinutes(trigger.value);
      return minutes === null ? [] : [minutes];
    });
  const text = (name: string) => {
    const line = getProp(event, name);
    return line ? icsUntext(line.value) : null;
  };
  const colorLine = getProp(event, 'COLOR');
  const linksLine = getProp(event, 'X-MYHOMELAB-LINKS');
  const urlLine = getProp(event, 'URL');
  const visibility = getProp(event, 'CLASS')?.value.toUpperCase();
  return {
    title: text('SUMMARY') ?? '',
    notes: text('DESCRIPTION'),
    location: text('LOCATION'),
    start: start.date,
    end:
      end > start.date
        ? end
        : new Date(start.date.getTime() + (start.allDay ? DAY_MS : 0)),
    allDay: start.allDay,
    reminders: [...new Set(reminders)].sort((x, y) => x - y),
    categories: event.props
      .filter((prop) => prop.name === 'CATEGORIES')
      .flatMap((prop) => splitValues(prop.value)),
    color: colorLine ? eventColorFromCss(colorLine.value) : null,
    status:
      getProp(event, 'STATUS')?.value.toUpperCase() === 'TENTATIVE'
        ? 'TENTATIVE'
        : 'CONFIRMED',
    busy: getProp(event, 'TRANSP')?.value.toUpperCase() !== 'TRANSPARENT',
    visibility:
      visibility === 'PUBLIC' ||
      visibility === 'PRIVATE' ||
      visibility === 'CONFIDENTIAL'
        ? visibility
        : 'DEFAULT',
    attendees: event.props
      .filter((prop) => prop.name === 'ATTENDEE')
      .filter(
        (prop) =>
          !/^(ROOM|RESOURCE)$/i.test(paramOf(prop.params, 'CUTYPE') ?? ''),
      )
      .map((prop) => ({
        email: mailOf(prop.value),
        name: paramOf(prop.params, 'CN'),
        status:
          PARTSTATS[(paramOf(prop.params, 'PARTSTAT') ?? '').toUpperCase()] ??
          'NEEDS_ACTION',
        optional: /^OPT-PARTICIPANT$/i.test(paramOf(prop.params, 'ROLE') ?? ''),
      }))
      .filter((attendee) => attendee.email.includes('@')),
    links: linksLine
      ? splitValues(linksLine.value)
      : urlLine
        ? [urlLine.value.trim()]
        : [],
  };
}

const conferenceOf = (event: IcsComponent) =>
  getProp(event, 'CONFERENCE')?.value.trim() ??
  getProp(event, 'LOCATION')?.value.match(TALK_LINK)?.[0] ??
  getProp(event, 'DESCRIPTION')?.value.match(TALK_LINK)?.[0] ??
  null;

/** Um evento a partir dos VEVENT com o mesmo UID (a série e as ocorrências mudadas ou canceladas). */
function eventFromVevents(
  master: IcsComponent,
  exceptions: IcsComponent[],
): RemoteEvent | null {
  const uid = getProp(master, 'UID')?.value;
  if (!uid || isCancelled(master)) return null;
  const details = detailsFromVevent(master);
  if (!details) return null;
  const rrule = getProp(master, 'RRULE')?.value ?? null;
  let recurrence: string | null = null;
  try {
    recurrence = cleanRecurrence(rrule);
  } catch {
    recurrence = null;
  }
  const exdates = parseExdates(master.props);
  const overrides: RemoteOverride[] = [];
  if (recurrence)
    for (const exception of exceptions) {
      const idLine = getProp(exception, 'RECURRENCE-ID')!;
      const originalStart = parseIcsDate(idLine.value, idLine.params)?.date;
      if (!originalStart) continue;
      if (isCancelled(exception)) {
        exdates.push(originalStart);
        continue;
      }
      const exceptionDetails = detailsFromVevent(exception);
      if (exceptionDetails)
        overrides.push({ ...exceptionDetails, originalStart });
    }
  const updated = [master, ...exceptions]
    .map((event) => {
      const modified =
        getProp(event, 'LAST-MODIFIED') ?? getProp(event, 'DTSTAMP');
      return modified
        ? (parseIcsDate(modified.value, modified.params)?.date.getTime() ?? 0)
        : 0;
    })
    .reduce((max, value) => Math.max(max, value), 0);
  const organizer = getProp(master, 'ORGANIZER');
  return {
    ...details,
    id: uid,
    recurrence,
    exdates,
    overrides,
    meetRequested: false,
    notifyGuests: false,
    organizer: organizer ? mailOf(organizer.value) : null,
    conferenceUrl: conferenceOf(master),
    updated: new Date(updated),
  };
}

/** Um evento do iCalendar (o ficheiro .ics de um evento, com as ocorrências mudadas). */
export function eventFromIcs(ics: string): RemoteEvent | null {
  const calendar = parseIcs(ics);
  const master = calendar ? masterOf(calendar) : undefined;
  if (!calendar || !master) return null;
  return eventFromVevents(master, calendar.children.filter(isException));
}

/** Todos os eventos de um calendário .ics inteiro (uma subscrição), agrupados pelo UID. */
export function eventsFromFeed(ics: string): RemoteEvent[] {
  const calendar = parseIcs(ics);
  if (!calendar) return [];
  const byUid = new Map<string, IcsComponent[]>();
  for (const child of calendar.children) {
    if (child.name !== 'VEVENT') continue;
    const uid = getProp(child, 'UID')?.value;
    if (uid) byUid.set(uid, [...(byUid.get(uid) ?? []), child]);
  }
  return [...byUid.values()].flatMap((vevents) => {
    const master = vevents.find((event) => !isException(event));
    const event = master
      ? eventFromVevents(master, vevents.filter(isException))
      : null;
    return event ? [event] : [];
  });
}

/** As linhas que o MyHomeLab escreve (as outras do evento ficam como estavam). */
const REPLACED = new Set([
  'UID',
  'DTSTAMP',
  'LAST-MODIFIED',
  'SUMMARY',
  'DESCRIPTION',
  'LOCATION',
  'DTSTART',
  'DTEND',
  'DURATION',
  'RRULE',
  'EXDATE',
  'RECURRENCE-ID',
  'CATEGORIES',
  'COLOR',
  'STATUS',
  'TRANSP',
  'CLASS',
  'ATTENDEE',
  'URL',
  'X-MYHOMELAB-LINKS',
  'SEQUENCE',
]);

const quoted = (value: string) => `"${value.replace(/"/g, "'")}"`;

/** As linhas de um VEVENT com o que vem daqui. */
function veventProps(
  uid: string,
  details: RemoteEventDetails,
  allDay: boolean,
  now: Date,
  notifyGuests: boolean,
  sequence: number,
): IcsLine[] {
  const date = (name: string, value: Date) =>
    allDay
      ? { name, params: ';VALUE=DATE', value: icsDay(value) }
      : { name, params: ';TZID=Europe/Lisbon', value: icsLisbon(value) };
  const webLink = details.links.find((link) => /^https?:\/\//i.test(link));
  return [
    { name: 'UID', params: '', value: uid },
    { name: 'DTSTAMP', params: '', value: icsUtc(now) },
    { name: 'LAST-MODIFIED', params: '', value: icsUtc(now) },
    { name: 'SEQUENCE', params: '', value: String(sequence) },
    { name: 'SUMMARY', params: '', value: icsText(details.title) },
    ...(details.notes
      ? [{ name: 'DESCRIPTION', params: '', value: icsText(details.notes) }]
      : []),
    ...(details.location
      ? [{ name: 'LOCATION', params: '', value: icsText(details.location) }]
      : []),
    date('DTSTART', details.start),
    date('DTEND', details.end),
    ...(details.categories.length
      ? [
          {
            name: 'CATEGORIES',
            params: '',
            value: details.categories.map(icsText).join(','),
          },
        ]
      : []),
    ...(details.color
      ? [{ name: 'COLOR', params: '', value: cssOfEventColor(details.color) }]
      : []),
    {
      name: 'STATUS',
      params: '',
      value: details.status === 'TENTATIVE' ? 'TENTATIVE' : 'CONFIRMED',
    },
    {
      name: 'TRANSP',
      params: '',
      value: details.busy ? 'OPAQUE' : 'TRANSPARENT',
    },
    ...(details.visibility !== 'DEFAULT'
      ? [{ name: 'CLASS', params: '', value: details.visibility }]
      : []),
    ...details.attendees.map((attendee) => ({
      name: 'ATTENDEE',
      params: [
        attendee.name ? `;CN=${quoted(attendee.name)}` : '',
        `;PARTSTAT=${ICS_PARTSTATS[attendee.status]}`,
        `;ROLE=${attendee.optional ? 'OPT-PARTICIPANT' : 'REQ-PARTICIPANT'}`,
        ';RSVP=TRUE',
        // Sem pedir para avisar, o Nextcloud não manda emails a ninguém.
        notifyGuests ? '' : ';SCHEDULE-AGENT=CLIENT',
      ].join(''),
      value: `mailto:${attendee.email}`,
    })),
    ...(webLink ? [{ name: 'URL', params: ';VALUE=URI', value: webLink }] : []),
    ...(details.links.length
      ? [
          {
            name: 'X-MYHOMELAB-LINKS',
            params: '',
            value: details.links.map(icsText).join(','),
          },
        ]
      : []),
  ];
}

const alarmsOf = (details: RemoteEventDetails): IcsComponent[] =>
  details.reminders.map((minutes) => ({
    name: 'VALARM',
    props: [
      { name: 'ACTION', params: '', value: 'DISPLAY' },
      { name: 'DESCRIPTION', params: '', value: icsText(details.title) },
      { name: 'TRIGGER', params: '', value: triggerOf(minutes) },
    ],
    children: [],
  }));

/** Um VEVENT novo a partir do antigo: as linhas que o MyHomeLab não conhece ficam. */
function buildVevent(
  old: IcsComponent | undefined,
  props: IcsLine[],
  details: RemoteEventDetails,
): IcsComponent {
  return {
    name: 'VEVENT',
    props: [
      ...props,
      ...(old?.props.filter((prop) => !REPLACED.has(prop.name)) ?? []),
    ],
    children: [
      ...(old?.children.filter((child) => child.name !== 'VALARM') ?? []),
      ...alarmsOf(details),
    ],
  };
}

/**
 * O ficheiro .ics com o evento: o que lá estava e o MyHomeLab não conhece fica; as
 * ocorrências mudadas passam a ser as daqui. Sem pedir para avisar os convidados, o
 * Nextcloud não lhes manda emails (SCHEDULE-AGENT=CLIENT).
 */
export function eventToIcs(
  uid: string,
  event: RemoteEventInput,
  existing: string | null,
) {
  const now = new Date();
  now.setMilliseconds(0);
  const old = existing ? parseIcs(existing) : null;
  const oldMaster = old ? masterOf(old) : undefined;
  const oldSequence = Number(
    (oldMaster && getProp(oldMaster, 'SEQUENCE')?.value) ?? 0,
  );
  const sequence =
    (Number.isFinite(oldSequence) ? oldSequence : 0) +
    (event.notifyGuests ? 1 : 0);
  const masterProps = [
    ...veventProps(uid, event, event.allDay, now, event.notifyGuests, sequence),
    ...(event.recurrence
      ? [
          {
            name: 'RRULE',
            params: '',
            value: rruleFor(event.recurrence, event.allDay),
          },
          ...exdateLines(event.exdates, event.allDay),
        ]
      : []),
  ];
  const oldExceptions = old?.children.filter(isException) ?? [];
  const exceptionFor = (originalStart: Date) =>
    oldExceptions.find((exception) => {
      const idLine = getProp(exception, 'RECURRENCE-ID')!;
      return (
        parseIcsDate(idLine.value, idLine.params)?.date.getTime() ===
        originalStart.getTime()
      );
    });
  const exceptions = event.recurrence
    ? event.overrides.map((override) =>
        buildVevent(
          exceptionFor(override.originalStart),
          [
            event.allDay
              ? {
                  name: 'RECURRENCE-ID',
                  params: ';VALUE=DATE',
                  value: icsDay(override.originalStart),
                }
              : {
                  name: 'RECURRENCE-ID',
                  params: ';TZID=Europe/Lisbon',
                  value: icsLisbon(override.originalStart),
                },
            ...veventProps(
              uid,
              override,
              override.allDay,
              now,
              event.notifyGuests,
              sequence,
            ),
          ],
          override,
        ),
      )
    : [];
  const timezones =
    old?.children.filter(
      (child) =>
        child.name === 'VTIMEZONE' &&
        getProp(child, 'TZID')?.value !== 'Europe/Lisbon',
    ) ?? [];
  const calendar: IcsComponent = {
    name: 'VCALENDAR',
    props: old?.props.length
      ? old.props
      : [
          { name: 'VERSION', params: '', value: '2.0' },
          { name: 'PRODID', params: '', value: '-//MyHomeLab//Calendario//PT' },
        ],
    children: [
      LISBON_VTIMEZONE,
      ...timezones,
      buildVevent(oldMaster, masterProps, event),
      ...exceptions,
    ],
  };
  return { ics: writeIcs(calendar), updated: now };
}

export const newUid = () => randomUUID();
