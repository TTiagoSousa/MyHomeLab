import {
  eventFromIcs,
  eventsFromFeed,
  eventToIcs,
} from './nextcloud/nextcloudEvents';
import {
  fromGoogle,
  instanceId,
  toGoogle,
} from './google/googleCalendar.client';
import { eventColorFromCss } from './helpers/cssColors';
import { triggerMinutes } from './helpers/ics';

const NEXTCLOUD_EVENT = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Nextcloud',
  'BEGIN:VEVENT',
  'UID:abc-123',
  'DTSTAMP:20261201T090000Z',
  'LAST-MODIFIED:20261201T090000Z',
  'SUMMARY:Dentista\\, revisão',
  'LOCATION:Rua A',
  'DTSTART;TZID=Europe/Lisbon:20260715T100000',
  'DTEND;TZID=Europe/Lisbon:20260715T110000',
  'RRULE:FREQ=WEEKLY;BYDAY=WE',
  'EXDATE;TZID=Europe/Lisbon:20260722T100000',
  'CATEGORIES:Saúde,Família',
  'COLOR:salmon',
  'STATUS:TENTATIVE',
  'TRANSP:TRANSPARENT',
  'CLASS:PRIVATE',
  'ORGANIZER:mailto:eu@example.com',
  'ATTENDEE;CN="Ana";PARTSTAT=ACCEPTED;ROLE=OPT-PARTICIPANT:mailto:Ana@example.com',
  'URL:https://example.com/consulta',
  'X-OUTRA:fica',
  'BEGIN:VALARM',
  'ACTION:DISPLAY',
  'TRIGGER:-PT15M',
  'END:VALARM',
  'BEGIN:VALARM',
  'ACTION:DISPLAY',
  'TRIGGER:-P1D',
  'END:VALARM',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:abc-123',
  'RECURRENCE-ID;TZID=Europe/Lisbon:20260729T100000',
  'DTSTART;TZID=Europe/Lisbon:20260729T120000',
  'DTEND;TZID=Europe/Lisbon:20260729T130000',
  'SUMMARY:Dentista (mudado)',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('formatos dos eventos', () => {
  it('lê um evento do Nextcloud com a série, o dia apagado e o lembrete', () => {
    const event = eventFromIcs(NEXTCLOUD_EVENT)!;
    expect(event).toMatchObject({
      id: 'abc-123',
      title: 'Dentista, revisão',
      location: 'Rua A',
      allDay: false,
      recurrence: 'FREQ=WEEKLY;BYDAY=WE',
      reminders: [15, 1440],
      categories: ['Saúde', 'Família'],
      color: 'flamingo',
      status: 'TENTATIVE',
      busy: false,
      visibility: 'PRIVATE',
      organizer: 'eu@example.com',
      links: ['https://example.com/consulta'],
      attendees: [
        {
          email: 'ana@example.com',
          name: 'Ana',
          status: 'ACCEPTED',
          optional: true,
        },
      ],
    });
    expect(event.overrides).toHaveLength(1);
    expect(event.overrides[0]).toMatchObject({ title: 'Dentista (mudado)' });
    expect(event.overrides[0].originalStart.toISOString()).toBe(
      '2026-07-29T09:00:00.000Z',
    );
    // Verão em Lisboa: 10:00 = 09:00 UTC.
    expect(event.start.toISOString()).toBe('2026-07-15T09:00:00.000Z');
    expect(event.exdates.map((date) => date.toISOString())).toEqual([
      '2026-07-22T09:00:00.000Z',
    ]);
  });

  const unfold = (ics: string) => ics.replace(/\r\n[ \t]/g, '');

  it('volta a escrever com tudo: categorias, convidados sem emails, a ocorrência mudada e o que não conhece', () => {
    const event = eventFromIcs(NEXTCLOUD_EVENT)!;
    const written = eventToIcs(
      'abc-123',
      { ...event, title: 'Dentista' },
      NEXTCLOUD_EVENT,
    ).ics;
    const ics = unfold(written);
    expect(ics).toContain('CATEGORIES:Saúde,Família');
    expect(ics).toContain('COLOR:salmon');
    expect(ics).toContain('X-OUTRA:fica');
    expect(ics).toContain('SCHEDULE-AGENT=CLIENT');
    expect(ics).toContain('RECURRENCE-ID;TZID=Europe/Lisbon:20260729T100000');
    expect(ics).toContain('SUMMARY:Dentista (mudado)');
    expect(ics).toContain('BEGIN:VTIMEZONE');
    expect(ics).toContain('DTSTART;TZID=Europe/Lisbon:20260715T100000');
    const again = eventFromIcs(ics)!;
    expect(again.title).toBe('Dentista');
    expect(again.exdates).toHaveLength(1);
    expect(again.reminders).toEqual([15, 1440]);
    expect(again.overrides).toHaveLength(1);
    expect(again.attendees[0].status).toBe('ACCEPTED');
    // A pedir para avisar: sem SCHEDULE-AGENT (o Nextcloud manda os emails) e a SEQUENCE sobe.
    const notify = unfold(
      eventToIcs('abc-123', { ...again, notifyGuests: true }, written).ics,
    );
    expect(notify).not.toContain('SCHEDULE-AGENT');
    expect(notify).toContain('SEQUENCE:1');
  });

  it('um calendário .ics inteiro (subscrição) agrupa as ocorrências pelo UID', () => {
    const feed = NEXTCLOUD_EVENT.replace(
      'END:VCALENDAR',
      [
        'BEGIN:VEVENT',
        'UID:feriado-1',
        'DTSTART;VALUE=DATE:20261225',
        'DTEND;VALUE=DATE:20261226',
        'SUMMARY:Natal',
        'END:VEVENT',
        'END:VCALENDAR',
      ].join('\r\n'),
    );
    const events = eventsFromFeed(feed);
    expect(events.map((event) => event.id)).toEqual(['abc-123', 'feriado-1']);
    expect(events[0].overrides).toHaveLength(1);
    expect(events[1]).toMatchObject({ allDay: true, title: 'Natal' });
  });

  it('um evento de dia inteiro novo fica com VALUE=DATE e sem lembrete', () => {
    const { ics } = eventToIcs(
      'x',
      {
        title: 'Férias',
        notes: null,
        location: null,
        start: new Date('2026-08-01T00:00:00Z'),
        end: new Date('2026-08-15T00:00:00Z'),
        allDay: true,
        recurrence: 'FREQ=YEARLY;UNTIL=20301231T235959Z',
        exdates: [],
        reminders: [],
        categories: [],
        color: null,
        status: 'CONFIRMED',
        busy: true,
        visibility: 'DEFAULT',
        attendees: [],
        links: [],
        overrides: [],
        meetRequested: false,
        notifyGuests: false,
      },
      null,
    );
    expect(ics).toContain('DTSTART;VALUE=DATE:20260801');
    expect(ics).toContain('RRULE:FREQ=YEARLY;UNTIL=20301231');
    expect(ics).not.toContain('VALARM');
    expect(eventFromIcs(ics)).toMatchObject({ allDay: true, title: 'Férias' });
  });

  it('o Google: série com dia apagado e lembrete, ida e volta', () => {
    const event = fromGoogle(
      {
        id: 'g1',
        summary: 'Ginásio',
        start: { dateTime: '2026-12-14T19:00:00Z', timeZone: 'Europe/Lisbon' },
        end: { dateTime: '2026-12-14T20:00:00Z', timeZone: 'Europe/Lisbon' },
        recurrence: [
          'RRULE:FREQ=WEEKLY;BYDAY=MO,WE',
          'EXDATE;TZID=Europe/Lisbon:20261216T190000',
        ],
        reminders: {
          useDefault: false,
          overrides: [{ minutes: 30 }, { method: 'email', minutes: 1440 }],
        },
        colorId: '11',
        transparency: 'transparent',
        status: 'tentative',
        hangoutLink: 'https://meet.google.com/abc-defg-hij',
        attendees: [
          { email: 'Rui@example.com', responseStatus: 'declined' },
          { email: 'sala@resource.example.com', resource: true },
        ],
        extendedProperties: {
          private: {
            myhomelabTags: '["Saúde"]',
            myhomelabLinks: '["/MyHomeLab/Health"]',
          },
        },
        updated: '2026-12-10T10:00:00Z',
      },
      [new Date('2026-12-21T19:00:00Z')],
      [
        {
          id: 'g1_20261228T190000Z',
          recurringEventId: 'g1',
          originalStartTime: { dateTime: '2026-12-28T19:00:00Z' },
          summary: 'Ginásio (mais cedo)',
          start: { dateTime: '2026-12-28T17:00:00Z' },
          end: { dateTime: '2026-12-28T18:00:00Z' },
          updated: '2026-12-12T10:00:00Z',
        },
      ],
    )!;
    expect(event).toMatchObject({
      reminders: [30, 1440],
      color: 'tomato',
      busy: false,
      status: 'TENTATIVE',
      categories: ['Saúde'],
      links: ['/MyHomeLab/Health'],
      conferenceUrl: 'https://meet.google.com/abc-defg-hij',
      attendees: [
        {
          email: 'rui@example.com',
          name: null,
          status: 'DECLINED',
          optional: false,
        },
      ],
    });
    expect(event.updated.toISOString()).toBe('2026-12-12T10:00:00.000Z');
    expect(event.overrides[0].title).toBe('Ginásio (mais cedo)');
    expect(instanceId('g1', event.overrides[0].originalStart, false)).toBe(
      'g1_20261228T190000Z',
    );
    expect(instanceId('g1', new Date('2026-12-25T00:00:00Z'), true)).toBe(
      'g1_20261225',
    );
    expect(event.recurrence).toBe('FREQ=WEEKLY;BYDAY=MO,WE');
    expect(event.exdates.map((date) => date.toISOString())).toEqual([
      '2026-12-16T19:00:00.000Z',
      '2026-12-21T19:00:00.000Z',
    ]);
    const body = toGoogle({ ...event, meetRequested: true });
    expect(body.colorId).toBe('11');
    expect(body.transparency).toBe('transparent');
    expect(body.extendedProperties.private.myhomelabTags).toBe('["Saúde"]');
    expect(body.conferenceData?.createRequest.conferenceSolutionKey.type).toBe(
      'hangoutsMeet',
    );
    expect(body.source).toBeNull();
    expect(body.start).toEqual({
      dateTime: '2026-12-14T19:00:00.000Z',
      date: null,
      timeZone: 'Europe/Lisbon',
    });
    expect(body.recurrence[0]).toBe('RRULE:FREQ=WEEKLY;BYDAY=MO,WE');
    expect(body.recurrence[1]).toBe(
      'EXDATE;TZID=Europe/Lisbon:20261216T190000,20261221T190000',
    );
  });

  it('cores CSS do Nextcloud para as cores de evento', () => {
    expect(eventColorFromCss('salmon')).toBe('flamingo');
    expect(eventColorFromCss('crimson')).toBe('tomato');
    expect(eventColorFromCss('#0b8043')).toBe('basil');
    expect(eventColorFromCss('não-é-cor')).toBeNull();
  });

  it('lembretes do iCalendar', () => {
    expect(triggerMinutes('-PT15M')).toBe(15);
    expect(triggerMinutes('-P1D')).toBe(1440);
    expect(triggerMinutes('PT0S')).toBe(0);
    expect(triggerMinutes('PT10M')).toBeNull();
  });
});
