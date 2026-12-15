import { randomUUID } from 'crypto';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  CalendarEvent,
  CalendarSyncLink,
} from 'src/generated/prisma/client/client';
import { syncCalendarLink } from './helpers/syncCalendarLink';
import {
  EventRemote,
  RemoteEvent,
  RemoteEventInput,
} from './remote/eventRemote';

interface Item {
  id: string;
  linkId: string;
  eventId: string | null;
  remoteId: string;
  localUpdatedAt: Date;
  remoteUpdatedAt: Date;
}

let clock = Date.parse('2026-12-15T10:00:00Z');
const tick = () => new Date((clock += 1000));

function newEvent(data: Partial<CalendarEvent>) {
  const now = tick();
  return {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    links: [],
    exdates: [],
    reminders: [],
    categories: [],
    color: null,
    status: 'CONFIRMED',
    busy: true,
    visibility: 'DEFAULT',
    attendees: [],
    meetRequested: false,
    notifyGuests: false,
    conferenceUrl: null,
    organizer: null,
    seriesId: null,
    originalStart: null,
    recurrence: null,
    ...data,
  } as CalendarEvent;
}

function fakeDb() {
  const events: CalendarEvent[] = [];
  const items: Item[] = [];
  const withOverrides = (event: CalendarEvent) => ({
    ...event,
    overrides: events.filter((entry) => entry.seriesId === event.id),
  });
  const withEvent = (item: Item) => {
    const event = events.find((entry) => entry.id === item.eventId);
    return { ...item, event: event ? withOverrides(event) : null };
  };
  const prisma = {
    calendarSyncItem: {
      findMany: ({
        where,
        include,
      }: {
        where: { linkId: string };
        include?: unknown;
      }) =>
        Promise.resolve(
          items
            .filter((item) => item.linkId === where.linkId)
            .map((item) => (include ? withEvent(item) : { ...item })),
        ),
      create: ({ data }: { data: Omit<Item, 'id'> }) => {
        const item = { id: randomUUID(), ...data };
        items.push(item);
        return Promise.resolve(item);
      },
      update: ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<Item>;
      }) => {
        const item = items.find((entry) => entry.id === where.id)!;
        Object.assign(item, data);
        return Promise.resolve(item);
      },
      delete: ({ where }: { where: { id: string } }) => {
        items.splice(
          items.findIndex((entry) => entry.id === where.id),
          1,
        );
        return Promise.resolve();
      },
      deleteMany: ({ where }: { where: { id: string } }) => {
        const index = items.findIndex((entry) => entry.id === where.id);
        if (index >= 0) items.splice(index, 1);
        return Promise.resolve({ count: index >= 0 ? 1 : 0 });
      },
    },
    $executeRaw: () => Promise.resolve(1),
    calendarEvent: {
      findMany: ({
        where,
      }: {
        where: { calendarId: string; seriesId?: null };
      }) =>
        Promise.resolve(
          events
            .filter(
              (event) =>
                event.calendarId === where.calendarId &&
                (where.seriesId !== null || !event.seriesId),
            )
            .map(withOverrides),
        ),
      upsert: ({
        where,
        create,
        update,
      }: {
        where: {
          seriesId_originalStart: { seriesId: string; originalStart: Date };
        };
        create: Partial<CalendarEvent>;
        update: Partial<CalendarEvent>;
      }) => {
        const key = where.seriesId_originalStart;
        const found = events.find(
          (entry) =>
            entry.seriesId === key.seriesId &&
            entry.originalStart?.getTime() === key.originalStart.getTime(),
        );
        if (found) Object.assign(found, update, { updatedAt: tick() });
        else events.push(newEvent(create));
        return Promise.resolve(found);
      },
      create: ({ data }: { data: Partial<CalendarEvent> }) => {
        const event = newEvent(data);
        events.push(event);
        return Promise.resolve(event);
      },
      update: ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<CalendarEvent>;
      }) => {
        const event = events.find((entry) => entry.id === where.id)!;
        Object.assign(event, data, { updatedAt: tick() });
        return Promise.resolve(event);
      },
      deleteMany: ({
        where,
      }: {
        where: {
          id?: string;
          seriesId?: string;
          originalStart?: { notIn: Date[] };
        };
      }) => {
        if (where.seriesId) {
          const keep = new Set(
            (where.originalStart?.notIn ?? []).map((date) => date.getTime()),
          );
          const gone = events.filter(
            (entry) =>
              entry.seriesId === where.seriesId &&
              !keep.has(entry.originalStart!.getTime()),
          );
          gone.forEach((entry) => events.splice(events.indexOf(entry), 1));
          return Promise.resolve({ count: gone.length });
        }
        const index = events.findIndex((entry) => entry.id === where.id);
        if (index >= 0) events.splice(index, 1);
        items
          .filter((item) => item.eventId === where.id)
          .forEach((item) => (item.eventId = null));
        return Promise.resolve({ count: index >= 0 ? 1 : 0 });
      },
    },
  };
  return { prisma: prisma as unknown as PrismaService, events, items };
}

function fakeRemote() {
  const stored = new Map<string, RemoteEvent>();
  const save = (id: string, input: RemoteEventInput) => {
    const event = {
      ...input,
      id,
      updated: tick(),
      organizer: null,
      conferenceUrl: null,
    };
    stored.set(id, event);
    return Promise.resolve(event);
  };
  const remote: EventRemote = {
    listCalendars: () => Promise.resolve([]),
    createCalendar: (title) => Promise.resolve({ id: title, title }),
    renameCalendar: () => Promise.resolve(),
    setCalendarColor: () => Promise.resolve(),
    deleteCalendar: () => Promise.resolve(),
    listEvents: () =>
      Promise.resolve([...stored.values()].map((event) => ({ ...event }))),
    insertEvent: (_, input) => save(randomUUID(), input),
    patchEvent: (_, id, input) => save(id, input),
    deleteEvent: (_, id) => {
      stored.delete(id);
      return Promise.resolve();
    },
  };
  return { remote, stored, save };
}

const link = (lastSyncAt: Date | null = null) =>
  ({
    id: 'link',
    userId: 'u',
    calendarId: 'cal',
    remoteListId: 'r',
    lastSyncAt,
  }) as CalendarSyncLink;

const input = (
  title: string,
  start = '2026-12-20T10:00:00Z',
): RemoteEventInput => ({
  title,
  notes: null,
  location: null,
  start: new Date(start),
  end: new Date(new Date(start).getTime() + 3_600_000),
  allDay: false,
  recurrence: null,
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
});

describe('uma volta de sincronização de um calendário', () => {
  it('leva os novos daqui, traz os de lá e junta os iguais na primeira volta', async () => {
    const db = fakeDb();
    const { remote, stored, save } = fakeRemote();
    await db.prisma.calendarEvent.create({
      data: {
        userId: 'u',
        calendarId: 'cal',
        ...{
          title: 'Jantar',
          startAt: new Date('2026-12-20T19:00:00Z'),
          endAt: new Date('2026-12-20T21:00:00Z'),
          allDay: false,
          exdates: [],
        },
      },
    });
    await db.prisma.calendarEvent.create({
      data: {
        userId: 'u',
        calendarId: 'cal',
        title: 'Dentista',
        startAt: new Date('2026-12-20T10:00:00Z'),
        endAt: new Date('2026-12-20T11:00:00Z'),
        allDay: false,
        exdates: [],
      },
    });
    await save('g-dentista', input('dentista'));
    await save('g-ginasio', input('Ginásio', '2026-12-21T18:00:00Z'));

    const counts = await syncCalendarLink(db.prisma, link(), remote);

    expect(counts.created).toBe(2);
    expect(stored.size).toBe(3);
    expect(db.events.map((event) => event.title).sort()).toEqual([
      'Dentista',
      'Ginásio',
      'Jantar',
    ]);
    expect(db.items).toHaveLength(3);
  });

  it('a mudança mais recente ganha e apagar de um lado apaga do outro', async () => {
    const db = fakeDb();
    const { remote, stored, save } = fakeRemote();
    await save('g1', input('Reunião'));
    await save('g2', input('Café', '2026-12-22T09:00:00Z'));
    await syncCalendarLink(db.prisma, link(), remote);
    const reuniao = db.events.find((event) => event.title === 'Reunião')!;

    await db.prisma.calendarEvent.update({
      where: { id: reuniao.id },
      data: { location: 'Sala 2' },
    });
    stored.delete('g2');
    await syncCalendarLink(db.prisma, link(new Date()), remote);

    expect(stored.get('g1')?.location).toBe('Sala 2');
    expect(db.events.map((event) => event.title)).toEqual(['Reunião']);

    await save('g1', { ...input('Reunião adiada', '2026-12-23T10:00:00Z') });
    await syncCalendarLink(db.prisma, link(new Date()), remote);
    expect(db.events[0]).toMatchObject({ title: 'Reunião adiada' });
    expect(db.events[0].startAt.toISOString()).toBe('2026-12-23T10:00:00.000Z');

    await db.prisma.calendarEvent.deleteMany({
      where: { id: db.events[0].id },
    });
    await syncCalendarLink(db.prisma, link(new Date()), remote);
    expect(stored.size).toBe(0);
    expect(db.items).toHaveLength(0);
  });

  it('traz uma série com uma ocorrência mudada lá e leva a mudada daqui', async () => {
    const db = fakeDb();
    const { remote, stored, save } = fakeRemote();
    const series = {
      ...input('Aula', '2026-12-14T18:00:00Z'),
      recurrence: 'FREQ=WEEKLY;BYDAY=MO',
      categories: ['Escola'],
      color: 'basil' as const,
      reminders: [10, 60],
      overrides: [
        {
          ...input('Aula (sala 2)', '2026-12-21T19:00:00Z'),
          originalStart: new Date('2026-12-21T18:00:00Z'),
        },
      ],
    };
    await save('s1', series);
    await syncCalendarLink(db.prisma, link(), remote);
    const master = db.events.find((event) => !event.seriesId)!;
    expect(master).toMatchObject({
      title: 'Aula',
      categories: ['Escola'],
      color: 'basil',
      reminders: [10, 60],
    });
    const override = db.events.find((event) => event.seriesId === master.id)!;
    expect(override.title).toBe('Aula (sala 2)');
    expect(override.originalStart?.toISOString()).toBe(
      '2026-12-21T18:00:00.000Z',
    );

    // Cá muda a ocorrência: a série conta como mudada e leva-a.
    override.title = 'Aula (sala 3)';
    master.updatedAt = tick();
    const item = db.items[0];
    await syncCalendarLink(db.prisma, link(new Date()), remote);
    expect(stored.get('s1')!.overrides[0].title).toBe('Aula (sala 3)');
    expect(item.localUpdatedAt.getTime()).toBe(master.updatedAt.getTime());
  });
});
