import { randomUUID } from 'crypto';
import axios, { AxiosRequestConfig } from 'axios';
import { ConnectedAccount } from 'src/generated/prisma/client/client';
import {
  nextcloudForAccount,
  nextcloudRoot,
} from 'src/nextcloud/nextcloud.client';
import {
  davResponses as responses,
  tagText,
  xmlEscape,
} from 'src/nextcloud/davXml';
import { createLanAxios } from 'src/integrations/lanAxios';
import {
  CalendarNotFoundError,
  EventRemote,
  RemoteCalendar,
  RemoteEvent,
} from '../remote/eventRemote';
import { eventFromIcs, eventToIcs } from './nextcloudEvents';

const CALDAV = 'urn:ietf:params:xml:ns:caldav';
const APPLE = 'http://apple.com/ns/ical/';

/** A cor de um calendário no Nextcloud vem como #rrggbb ou #rrggbbaa: fica #rrggbb. */
const colorOf = (part: string) => {
  const match = /calendar-color[^>]*>\s*(#[0-9a-f]{6})/i.exec(part);
  return match ? match[1].toLowerCase() : null;
};

const colorProp = (color: string) =>
  `<x:calendar-color xmlns:x="${APPLE}">${xmlEscape(color)}</x:calendar-color>`;

const PROPFIND_CALENDARS = `<?xml version="1.0" encoding="UTF-8"?>
<d:propfind xmlns:d="DAV:" xmlns:c="${CALDAV}"><d:prop><d:resourcetype/><d:displayname/><c:supported-calendar-component-set/><x:calendar-color xmlns:x="${APPLE}"/></d:prop></d:propfind>`;

const REPORT_EVENTS = `<?xml version="1.0" encoding="UTF-8"?>
<c:calendar-query xmlns:d="DAV:" xmlns:c="${CALDAV}"><d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"/></c:comp-filter></c:filter></c:calendar-query>`;

const slugOf = (title: string) =>
  `${
    title
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'calendario'
  }-${randomUUID().slice(0, 6)}`;

/**
 * Os eventos de um Nextcloud por CalDAV (os calendários com eventos, como na app
 * Calendário), com a password de app. O id de cada evento é o UID; o endereço de cada
 * ficheiro guarda-se da última leitura do calendário.
 */
export function nextcloudCalendarRemote(
  account: ConnectedAccount,
): EventRemote {
  const root = nextcloudRoot(account.baseUrl ?? account.caldavUrl ?? '');
  const http = createLanAxios({
    baseURL: root,
    auth: {
      username: account.caldavUsername ?? '',
      password: account.caldavPassword ?? '',
    },
    timeout: 30_000,
    responseType: 'text',
    transformResponse: (data: unknown) => data,
  });
  const files = new Map<string, { href: string; ics: string }>();
  /** Os calendários que também têm tarefas: apagar daqui não leva as tarefas. */
  const withTasks = new Set<string>();
  let home: string | null = null;

  async function dav(config: AxiosRequestConfig, calendarId?: string) {
    try {
      return await http.request<string>(config);
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status : null;
      if (status === 404 && calendarId)
        throw new CalendarNotFoundError(calendarId);
      if (status === 401)
        throw new Error(
          'O Nextcloud recusou o utilizador ou a password de app.',
        );
      throw new Error(
        `O Nextcloud (CalDAV) ${status ? `respondeu ${status}` : `não respondeu: ${error instanceof Error ? error.message : String(error)}`}`,
      );
    }
  }

  async function calendarsHome() {
    if (!home) {
      const user = await nextcloudForAccount(account).me();
      home = `/remote.php/dav/calendars/${encodeURIComponent(user.id)}/`;
    }
    return home;
  }

  const hrefOf = (calendarId: string, eventId: string) =>
    files.get(eventId)?.href ??
    `${calendarId}${encodeURIComponent(eventId)}.ics`;

  const remote: EventRemote = {
    async listCalendars(): Promise<RemoteCalendar[]> {
      const response = await dav({
        method: 'PROPFIND',
        url: await calendarsHome(),
        headers: { Depth: '1', 'Content-Type': 'application/xml' },
        data: PROPFIND_CALENDARS,
      });
      return responses(response.data).flatMap((part) => {
        const href = tagText(part, 'href');
        const type = tagText(part, 'resourcetype') ?? '';
        const components =
          /<(?:[a-z0-9-]+:)?supported-calendar-component-set[\s\S]*?<\/(?:[a-z0-9-]+:)?supported-calendar-component-set>/i.exec(
            part,
          )?.[0] ?? '';
        if (
          !href ||
          !/calendar\s*\/>/i.test(type) ||
          !/name="VEVENT"/i.test(components) ||
          /contact_birthdays/.test(href)
        )
          return [];
        const id = href.endsWith('/') ? href : `${href}/`;
        if (/name="VTODO"/i.test(components)) withTasks.add(id);
        return [
          {
            id,
            title: tagText(part, 'displayname') || href,
            color: colorOf(part),
          },
        ];
      });
    },

    async createCalendar(
      title: string,
      color?: string | null,
    ): Promise<RemoteCalendar> {
      const id = `${await calendarsHome()}${slugOf(title)}/`;
      await dav({
        method: 'MKCOL',
        url: id,
        headers: { 'Content-Type': 'application/xml' },
        data: `<?xml version="1.0" encoding="UTF-8"?>
<d:mkcol xmlns:d="DAV:" xmlns:c="${CALDAV}"><d:set><d:prop><d:resourcetype><d:collection/><c:calendar/></d:resourcetype><d:displayname>${xmlEscape(title)}</d:displayname>${color ? colorProp(color) : ''}<c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set></d:prop></d:set></d:mkcol>`,
      });
      return { id, title, color: color ?? null };
    },

    async renameCalendar(calendarId: string, title: string) {
      await dav(
        {
          method: 'PROPPATCH',
          url: calendarId,
          headers: { 'Content-Type': 'application/xml' },
          data: `<?xml version="1.0" encoding="UTF-8"?>
<d:propertyupdate xmlns:d="DAV:"><d:set><d:prop><d:displayname>${xmlEscape(title)}</d:displayname></d:prop></d:set></d:propertyupdate>`,
        },
        calendarId,
      );
    },

    async setCalendarColor(calendarId: string, color: string) {
      await dav(
        {
          method: 'PROPPATCH',
          url: calendarId,
          headers: { 'Content-Type': 'application/xml' },
          data: `<?xml version="1.0" encoding="UTF-8"?>
<d:propertyupdate xmlns:d="DAV:"><d:set><d:prop>${colorProp(color)}</d:prop></d:set></d:propertyupdate>`,
        },
        calendarId,
      );
    },

    async deleteCalendar(calendarId: string) {
      if (!withTasks.size) await remote.listCalendars().catch(() => []);
      // Um calendário que também guarda tarefas (o "Pessoal" do Nextcloud) fica: saem só os eventos.
      if (withTasks.has(calendarId)) {
        const events = await remote.listEvents(calendarId).catch(() => []);
        for (const event of events)
          await remote.deleteEvent(calendarId, event.id);
        return;
      }
      try {
        await http.request({ method: 'DELETE', url: calendarId });
      } catch (error) {
        const status = axios.isAxiosError(error)
          ? error.response?.status
          : null;
        if (status !== 404)
          throw new Error(
            `Falha ao apagar o calendário no Nextcloud: ${status ?? String(error)}`,
          );
      }
    },

    async listEvents(calendarId: string): Promise<RemoteEvent[]> {
      const response = await dav(
        {
          method: 'REPORT',
          url: calendarId,
          headers: { Depth: '1', 'Content-Type': 'application/xml' },
          data: REPORT_EVENTS,
        },
        calendarId,
      );
      return responses(response.data).flatMap((part) => {
        const href = tagText(part, 'href');
        const ics = tagText(part, 'calendar-data');
        const event = ics ? eventFromIcs(ics) : null;
        if (!href || !ics || !event) return [];
        files.set(event.id, { href, ics });
        return [event];
      });
    },

    async insertEvent(calendarId, event) {
      const uid = randomUUID();
      const written = eventToIcs(uid, event, null);
      const href = `${calendarId}${uid}.ics`;
      await dav(
        {
          method: 'PUT',
          url: href,
          headers: {
            'Content-Type': 'text/calendar; charset=utf-8',
            'If-None-Match': '*',
          },
          data: written.ics,
        },
        calendarId,
      );
      files.set(uid, { href, ics: written.ics });
      return eventFromIcs(written.ics)!;
    },

    async patchEvent(calendarId, eventId, event) {
      const written = eventToIcs(
        eventId,
        event,
        files.get(eventId)?.ics ?? null,
      );
      const href = hrefOf(calendarId, eventId);
      await dav(
        {
          method: 'PUT',
          url: href,
          headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
          data: written.ics,
        },
        calendarId,
      );
      files.set(eventId, { href, ics: written.ics });
      return eventFromIcs(written.ics)!;
    },

    async deleteEvent(calendarId, eventId) {
      try {
        await http.request({
          method: 'DELETE',
          url: hrefOf(calendarId, eventId),
        });
      } catch (error) {
        const status = axios.isAxiosError(error)
          ? error.response?.status
          : null;
        if (status !== 404)
          throw new Error(
            `Falha ao apagar o evento no Nextcloud: ${status ?? String(error)}`,
          );
      }
      files.delete(eventId);
    },
  };
  return remote;
}
