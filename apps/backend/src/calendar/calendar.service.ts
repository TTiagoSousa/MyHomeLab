import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { CalendarEvent, Prisma } from 'src/generated/prisma/client/client';
import { zonedTimeToUtc } from 'src/utils/lisbonTime';
import {
  cleanAttendees,
  cleanCategories,
  cleanReminders,
} from 'src/calendar-sync/helpers/eventFields';
import { PrismaService } from 'src/prisma/prisma.service';
import { normalizeName } from 'src/todo/helpers/normalizeName';
import {
  CreateCalendarDto,
  CreateEventDto,
  ListEventsQueryDto,
  UpdateCalendarDto,
  UpdateEventDto,
} from './dto/calendar.dto';
import { cleanRecurrence, occurrencesBetween } from './helpers/recurrence';
import { eventTimes } from './helpers/eventTimes';
import { maskSourceUrl, sealSourceUrl } from './helpers/subscriptionSource';
import { CalendarSyncService } from 'src/calendar-sync/calendar-sync.service';
import type { CalendarEventColor } from '@myhomelab/shared';

/** O calendário que se cria quando ele ainda não tem nenhum. */
const FIRST_CALENDAR = 'Pessoal';

/** O intervalo maior que se pede de uma vez (um ano e pouco). */
const MAX_RANGE_DAYS = 400;

/** Um evento que o código cria e atualiza sozinho (ex.: um workflow). */
export interface SubjectEvent {
  /** O nome do calendário (criado se não existir). */
  calendar: string;
  title: string;
  notes?: string | null;
  location?: string | null;
  startAt: Date;
  endAt: Date;
  allDay?: boolean;
  recurrence?: string | null;
  reminders?: number[];
  categories?: string[];
  color?: CalendarEventColor | null;
  links?: string[];
  agentName?: string | null;
}

/** Uma ocorrência de um evento no intervalo pedido (a série repete o evento). */
export type EventOccurrence = CalendarEvent & {
  occurrenceStart: Date;
  occurrenceEnd: Date;
};

/** O Calendário do utilizador: calendários com cor, eventos, repetições e lembretes. */
@Injectable()
export class CalendarService {
  constructor(
    private readonly prisma: PrismaService,
    // A sincronização vem pelo ModuleRef (o módulo dela importa as contas ligadas).
    private readonly moduleRef: ModuleRef,
  ) {}

  // ── Calendários ─────────────────────────────────────────────────────────

  async calendars(userId: string) {
    const existing = await this.prisma.calendar.count({ where: { userId } });
    if (!existing) {
      await this.prisma.calendar.create({
        data: { userId, name: FIRST_CALENDAR },
      });
    }
    const calendars = await this.prisma.calendar.findMany({
      where: { userId },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      include: { _count: { select: { events: true, syncLinks: true } } },
    });
    return calendars.map(({ _count, ...calendar }) => ({
      ...calendar,
      eventCount: _count.events,
      synced: _count.syncLinks > 0,
      sourceUrl: maskSourceUrl(calendar.sourceUrl),
      readOnly: Boolean(calendar.sourceUrl),
    }));
  }

  async createCalendar(userId: string, input: CreateCalendarDto) {
    const name = cleanName(input.name);
    await this.assertFreeName(userId, name);
    const parentId = input.parentId
      ? (await this.parentFor(userId, input.parentId)).id
      : null;
    const position = await this.prisma.calendar.count({
      where: { userId, parentId },
    });
    return this.prisma.calendar.create({
      data: { userId, name, color: input.color ?? null, position, parentId },
    });
  }

  async updateCalendar(userId: string, id: string, input: UpdateCalendarDto) {
    const calendar = await this.ownCalendar(userId, id);
    const name = input.name === undefined ? undefined : cleanName(input.name);
    if (name) await this.assertFreeName(userId, name, id);
    let parentId: string | null | undefined;
    if (input.parentId !== undefined) {
      parentId = input.parentId
        ? (await this.parentFor(userId, input.parentId, id)).id
        : null;
    }
    const saved = await this.prisma.calendar.update({
      where: { id },
      data: {
        name,
        color: input.color,
        position: input.position,
        parentId,
        ...(input.sourceUrl !== undefined && calendar.sourceUrl
          ? {
              sourceUrl: sealSourceUrl(subscriptionUrl(input.sourceUrl)),
              fetchedAt: null,
            }
          : {}),
      },
    });
    return { ...saved, sourceUrl: maskSourceUrl(saved.sourceUrl) };
  }

  /** Apaga o calendário e os eventos; se está sincronizado, apaga-o também nas contas. */
  async deleteCalendar(userId: string, id: string) {
    await this.ownCalendar(userId, id);
    await this.moduleRef
      .get(CalendarSyncService, { strict: false })
      .forgetCalendar(userId, id);
    await this.prisma.calendar.delete({ where: { id } });
  }

  /** O calendário pelo nome (sem maiúsculas nem acentos), criado se não existir. */
  async ensureCalendar(userId: string, name: string) {
    const wanted = normalizeName(name);
    const calendars = await this.prisma.calendar.findMany({
      where: { userId },
    });
    const found = calendars.find(
      (calendar) => normalizeName(calendar.name) === wanted,
    );
    if (found) return found;
    return this.prisma.calendar.create({
      data: { userId, name: cleanName(name), position: calendars.length },
    });
  }

  // ── Eventos ─────────────────────────────────────────────────────────────

  /**
   * As ocorrências que tocam [from, to), por ordem de início. As séries repetem-se; uma
   * ocorrência mudada (outra hora, outro título) aparece no lugar da da série.
   */
  async events(
    userId: string,
    query: ListEventsQueryDto,
  ): Promise<EventOccurrence[]> {
    const from = new Date(query.from);
    const to = new Date(query.to);
    if (!(from < to))
      throw new BadRequestException('O fim tem de ser depois do início.');
    if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * 86_400_000)
      throw new BadRequestException(
        `Pede no máximo ${MAX_RANGE_DAYS} dias de uma vez.`,
      );
    const search = query.search?.trim();
    const tag = query.tag?.trim();
    const filters = {
      userId,
      ...(query.calendarId ? { calendarId: query.calendarId } : {}),
      ...(tag ? { categories: { has: tag } } : {}),
      ...(search
        ? {
            AND: [
              {
                OR: [
                  { title: { contains: search, mode: 'insensitive' as const } },
                  { notes: { contains: search, mode: 'insensitive' as const } },
                  {
                    location: {
                      contains: search,
                      mode: 'insensitive' as const,
                    },
                  },
                  { categories: { has: search } },
                ],
              },
            ],
          }
        : {}),
    };
    const [series, overrides] = await Promise.all([
      this.prisma.calendarEvent.findMany({
        where: {
          ...filters,
          seriesId: null,
          startAt: { lt: to },
          // As séries podem ter começado há muito; as outras têm de acabar depois do início.
          OR: [{ recurrence: { not: null } }, { endAt: { gt: from } }],
        },
      }),
      this.prisma.calendarEvent.findMany({
        where: {
          ...filters,
          seriesId: { not: null },
          startAt: { lt: to },
          endAt: { gt: from },
        },
      }),
    ]);
    const replaced = await this.overrideStarts(
      series.filter((event) => event.recurrence).map((event) => event.id),
    );
    return [
      ...series.flatMap((event) =>
        occurrencesBetween(
          {
            ...event,
            exdates: [...event.exdates, ...(replaced.get(event.id) ?? [])],
          },
          from,
          to,
        ).map((occ) => ({
          ...event,
          occurrenceStart: occ.start,
          occurrenceEnd: occ.end,
        })),
      ),
      ...overrides.map((event) => ({
        ...event,
        occurrenceStart: event.startAt,
        occurrenceEnd: event.endAt,
      })),
    ].sort(
      (a, b) =>
        a.occurrenceStart.getTime() - b.occurrenceStart.getTime() ||
        Number(b.allDay) - Number(a.allDay),
    );
  }

  /** O início original das ocorrências mudadas de cada série (saem da repetição normal). */
  async overrideStarts(seriesIds: string[]) {
    const byId = new Map<string, Date[]>();
    if (!seriesIds.length) return byId;
    const rows = await this.prisma.calendarEvent.findMany({
      where: { seriesId: { in: seriesIds } },
      select: { seriesId: true, originalStart: true },
    });
    for (const row of rows)
      if (row.seriesId && row.originalStart)
        byId.set(row.seriesId, [
          ...(byId.get(row.seriesId) ?? []),
          row.originalStart,
        ]);
    return byId;
  }

  /** As etiquetas usadas, com quantos eventos tem cada uma. */
  async tags(userId: string) {
    const rows = await this.prisma.$queryRaw<{ name: string; count: bigint }[]>`
      SELECT tag AS name, COUNT(*) AS count
      FROM "CalendarEvent", unnest("categories") AS tag
      WHERE "userId" = ${userId}
      GROUP BY tag
      ORDER BY lower(tag)`;
    return rows.map((row) => ({ name: row.name, count: Number(row.count) }));
  }

  /**
   * As horas livres entre `from` e `to` com pelo menos `minutes` seguidos, dentro do
   * horário [dayStart, dayEnd) de cada dia (horas de Portugal). Conta só os eventos que
   * ocupam (os "livres" e os de dia inteiro não contam).
   */
  async freeSlots(
    userId: string,
    from: Date,
    to: Date,
    minutes: number,
    dayStart = 9,
    dayEnd = 19,
  ) {
    const occurrences = await this.events(userId, {
      from: from.toISOString(),
      to: to.toISOString(),
    });
    const busy = occurrences
      .filter((occ) => occ.busy && !occ.allDay)
      .map((occ) => [
        occ.occurrenceStart.getTime(),
        occ.occurrenceEnd.getTime(),
      ])
      .sort((a, b) => a[0] - b[0]);
    const slots: { start: Date; end: Date }[] = [];
    const need = minutes * 60_000;
    for (const day of lisbonDays(from, to)) {
      let cursor = Math.max(
        zonedTimeToUtc(
          day.y,
          day.m,
          day.d,
          dayStart,
          0,
          'Europe/Lisbon',
        ).getTime(),
        from.getTime(),
      );
      const end = Math.min(
        zonedTimeToUtc(
          day.y,
          day.m,
          day.d,
          dayEnd,
          0,
          'Europe/Lisbon',
        ).getTime(),
        to.getTime(),
      );
      for (const [start, stop] of busy) {
        if (stop <= cursor || start >= end) continue;
        if (start - cursor >= need)
          slots.push({ start: new Date(cursor), end: new Date(start) });
        cursor = Math.max(cursor, stop);
      }
      if (end - cursor >= need)
        slots.push({ start: new Date(cursor), end: new Date(end) });
    }
    return slots;
  }

  async get(userId: string, id: string) {
    const event = await this.prisma.calendarEvent.findFirst({
      where: { id, userId },
    });
    if (!event) throw new NotFoundException('Evento não encontrado.');
    return event;
  }

  async create(userId: string, input: CreateEventDto, agentName?: string) {
    await this.writableCalendar(userId, input.calendarId);
    const allDay = Boolean(input.allDay);
    return this.prisma.calendarEvent.create({
      data: {
        userId,
        calendarId: input.calendarId,
        title: input.title.trim(),
        notes: input.notes?.trim() || null,
        location: input.location?.trim() || null,
        ...eventTimes(input.startAt, input.endAt, allDay),
        allDay,
        recurrence: recurrenceOf(input.recurrence),
        links: cleanLinks(input.links),
        ...detailsOf(input),
        agentName: agentName ?? null,
      },
    });
  }

  /**
   * Muda o evento. Numa série, com `occurrence` muda só essa ocorrência (fica uma
   * ocorrência mudada); sem ela, a série toda — e mudar as horas ou a repetição deita fora
   * as ocorrências mudadas e os dias apagados, que já não batem.
   */
  async update(
    userId: string,
    id: string,
    input: UpdateEventDto,
    occurrence?: string,
  ) {
    const event = await this.get(userId, id);
    await this.writableCalendar(userId, event.calendarId);
    if (event.seriesId) return this.updateOverride(event, input);
    if (occurrence && event.recurrence)
      return this.updateOccurrence(event, occurrence, input);
    if (input.calendarId && input.calendarId !== event.calendarId)
      await this.writableCalendar(userId, input.calendarId);
    const allDay = input.allDay ?? event.allDay;
    const timesChange =
      input.startAt !== undefined ||
      input.endAt !== undefined ||
      input.allDay !== undefined;
    const recurrence =
      input.recurrence === undefined
        ? undefined
        : recurrenceOf(input.recurrence);
    const reset = timesChange || recurrence !== undefined;
    if (reset)
      await this.prisma.calendarEvent.deleteMany({ where: { seriesId: id } });
    else if (input.calendarId && input.calendarId !== event.calendarId)
      await this.prisma.calendarEvent.updateMany({
        where: { seriesId: id },
        data: { calendarId: input.calendarId },
      });
    return this.prisma.calendarEvent.update({
      where: { id },
      data: {
        calendarId: input.calendarId,
        ...textOf(input),
        ...(timesChange
          ? {
              ...eventTimes(
                input.startAt ?? event.startAt,
                input.endAt ?? event.endAt,
                allDay,
              ),
              allDay,
            }
          : {}),
        recurrence,
        ...(reset ? { exdates: [] } : {}),
        ...(timesChange || input.reminders !== undefined
          ? { remindedAt: null }
          : {}),
        links: input.links === undefined ? undefined : cleanLinks(input.links),
        ...detailsOf(input),
      },
    });
  }

  /** Muda uma ocorrência de uma série: cria a ocorrência mudada (ou muda a que já há). */
  private async updateOccurrence(
    series: CalendarEvent,
    occurrence: string,
    input: UpdateEventDto,
  ) {
    const at = new Date(occurrence);
    if (Number.isNaN(at.getTime()))
      throw new BadRequestException('Ocorrência inválida.');
    const existing = await this.prisma.calendarEvent.findUnique({
      where: {
        seriesId_originalStart: { seriesId: series.id, originalStart: at },
      },
    });
    if (existing) return this.updateOverride(existing, input);
    const duration = series.endAt.getTime() - series.startAt.getTime();
    const allDay = input.allDay ?? series.allDay;
    const override = await this.prisma.calendarEvent.create({
      data: {
        userId: series.userId,
        calendarId: series.calendarId,
        seriesId: series.id,
        originalStart: at,
        title: input.title?.trim() || series.title,
        notes:
          input.notes === undefined
            ? series.notes
            : input.notes?.trim() || null,
        location:
          input.location === undefined
            ? series.location
            : input.location?.trim() || null,
        ...eventTimes(
          input.startAt ?? at,
          input.endAt ?? new Date(at.getTime() + duration),
          allDay,
        ),
        allDay,
        links:
          input.links === undefined ? series.links : cleanLinks(input.links),
        reminders: series.reminders,
        categories: series.categories,
        color: series.color,
        status: series.status,
        busy: series.busy,
        visibility: series.visibility,
        attendees: series.attendees ?? [],
        ...detailsOf(input),
        notifyGuests: false,
        meetRequested: false,
      },
    });
    await this.touchSeries(series.id, input.notifyGuests);
    return override;
  }

  /** Muda uma ocorrência já mudada (fica sempre na série: não muda de calendário nem repete). */
  private async updateOverride(override: CalendarEvent, input: UpdateEventDto) {
    const allDay = input.allDay ?? override.allDay;
    const timesChange =
      input.startAt !== undefined ||
      input.endAt !== undefined ||
      input.allDay !== undefined;
    const saved = await this.prisma.calendarEvent.update({
      where: { id: override.id },
      data: {
        ...textOf(input),
        ...(timesChange
          ? {
              ...eventTimes(
                input.startAt ?? override.startAt,
                input.endAt ?? override.endAt,
                allDay,
              ),
              allDay,
            }
          : {}),
        ...(timesChange || input.reminders !== undefined
          ? { remindedAt: null }
          : {}),
        links: input.links === undefined ? undefined : cleanLinks(input.links),
        ...detailsOf(input),
        notifyGuests: false,
        meetRequested: false,
      },
    });
    await this.touchSeries(override.seriesId!, input.notifyGuests);
    return saved;
  }

  /** A série conta como mudada (a sincronização leva as ocorrências mudadas com ela). */
  private async touchSeries(seriesId: string, notifyGuests?: boolean) {
    await this.prisma.calendarEvent.update({
      where: { id: seriesId },
      data: {
        updatedAt: new Date(),
        ...(notifyGuests !== undefined ? { notifyGuests } : {}),
      },
    });
  }

  /** Apaga o evento, ou só uma ocorrência de uma série (fica nos dias apagados). */
  async remove(userId: string, id: string, occurrence?: string) {
    const event = await this.get(userId, id);
    await this.writableCalendar(userId, event.calendarId);
    if (event.seriesId && event.originalStart) {
      const series = await this.get(userId, event.seriesId);
      await this.prisma.calendarEvent.delete({ where: { id } });
      return this.prisma.calendarEvent.update({
        where: { id: series.id },
        data: { exdates: [...series.exdates, event.originalStart] },
      });
    }
    if (occurrence && event.recurrence) {
      const at = new Date(occurrence);
      if (Number.isNaN(at.getTime()))
        throw new BadRequestException('Ocorrência inválida.');
      await this.prisma.calendarEvent.deleteMany({
        where: { seriesId: id, originalStart: at },
      });
      return this.prisma.calendarEvent.update({
        where: { id },
        data: { exdates: [...event.exdates, at] },
      });
    }
    await this.prisma.calendarEvent.delete({ where: { id } });
    return null;
  }

  // ── Os que o código gere sozinho ────────────────────────────────────────

  /** Cria ou atualiza o evento de um assunto (ex.: workflow:<id>:<chave>). */
  async upsertSubject(userId: string, subject: string, input: SubjectEvent) {
    const calendar = await this.ensureCalendar(userId, input.calendar);
    if (calendar.sourceUrl)
      throw new BadRequestException(
        `«${calendar.name}» é uma subscrição: só se lê.`,
      );
    const allDay = Boolean(input.allDay);
    const data = {
      calendarId: calendar.id,
      title: input.title.trim().slice(0, 300) || '(sem título)',
      notes: input.notes ?? null,
      location: input.location ?? null,
      ...eventTimes(input.startAt, input.endAt, allDay),
      allDay,
      recurrence: recurrenceOf(input.recurrence),
      exdates: [],
      reminders: cleanReminders(input.reminders ?? []),
      remindedAt: null,
      categories: cleanCategories(input.categories ?? []),
      color: input.color ?? null,
      links: cleanLinks(input.links),
      agentName: input.agentName ?? null,
    };
    const existing = await this.prisma.calendarEvent.findUnique({
      where: { userId_subject: { userId, subject } },
    });
    if (existing)
      await this.prisma.calendarEvent.deleteMany({
        where: { seriesId: existing.id },
      });
    return this.prisma.calendarEvent.upsert({
      where: { userId_subject: { userId, subject } },
      create: { userId, subject, ...data },
      update: data,
    });
  }

  /** Apaga o evento de um assunto (se houver). */
  async removeSubject(userId: string, subject: string) {
    const removed = await this.prisma.calendarEvent.deleteMany({
      where: { userId, subject },
    });
    return removed.count > 0;
  }

  /** Um calendário onde se pode escrever (as subscrições só se leem). */
  async writableCalendar(userId: string, id: string) {
    const calendar = await this.ownCalendar(userId, id);
    if (calendar.sourceUrl)
      throw new BadRequestException(
        `«${calendar.name}» é uma subscrição: os eventos só se leem.`,
      );
    return calendar;
  }

  // ── Apoio ───────────────────────────────────────────────────────────────

  private async parentFor(userId: string, parentId: string, childId?: string) {
    const parent = await this.ownCalendar(userId, parentId);
    if (parent.parentId)
      throw new BadRequestException(
        'Um sub-calendário não pode ter sub-calendários: escolhe um calendário principal.',
      );
    if (childId) {
      if (childId === parentId)
        throw new BadRequestException(
          'Um calendário não pode ser mãe dele próprio.',
        );
      const children = await this.prisma.calendar.count({
        where: { userId, parentId: childId },
      });
      if (children)
        throw new BadRequestException(
          'Este calendário tem sub-calendários: não pode passar a sub-calendário.',
        );
    }
    return parent;
  }

  async ownCalendar(userId: string, id: string) {
    const calendar = await this.prisma.calendar.findFirst({
      where: { id, userId },
    });
    if (!calendar) throw new NotFoundException('Calendário não encontrado.');
    return calendar;
  }

  private async assertFreeName(
    userId: string,
    name: string,
    exceptId?: string,
  ) {
    const wanted = normalizeName(name);
    const calendars = await this.prisma.calendar.findMany({
      where: { userId },
    });
    if (
      calendars.some(
        (calendar) =>
          calendar.id !== exceptId && normalizeName(calendar.name) === wanted,
      )
    )
      throw new ConflictException(`Já existe o calendário "${name}".`);
  }
}

const recurrenceOf = (rule: string | null | undefined) => {
  try {
    return cleanRecurrence(rule);
  } catch (error) {
    throw new BadRequestException(
      error instanceof Error ? error.message : String(error),
    );
  }
};

/** Um endereço de subscrição: webcal:// passa a https://; só http(s). */
export function subscriptionUrl(value: string) {
  const url = value.trim().replace(/^webcals?:\/\//i, 'https://');
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new BadRequestException('Endereço inválido.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
    throw new BadRequestException(
      'O endereço tem de ser http, https ou webcal.',
    );
  return parsed.toString();
}

const cleanLinks = (links: string[] = []) => [
  ...new Set(links.map((link) => link.trim()).filter(Boolean)),
];

/** Os campos de texto que vieram (os que faltam ficam como estão). */
const textOf = (input: UpdateEventDto) => ({
  title: input.title?.trim(),
  notes: input.notes === undefined ? undefined : input.notes?.trim() || null,
  location:
    input.location === undefined ? undefined : input.location?.trim() || null,
});

/** Só as chaves com valor (as que faltam ficam como estão, ou com o valor da série). */
const defined = <T extends object>(value: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as Partial<T>;

/** Os pormenores que vieram (etiquetas, cor, lembretes, convidados…). */
const detailsOf = (input: UpdateEventDto) =>
  defined({
    reminders:
      input.reminders === undefined
        ? undefined
        : cleanReminders(input.reminders),
    categories:
      input.categories === undefined
        ? undefined
        : cleanCategories(input.categories),
    color: input.color === undefined ? undefined : input.color,
    status: input.status,
    busy: input.busy,
    visibility: input.visibility,
    attendees:
      input.attendees === undefined
        ? undefined
        : (cleanAttendees(
            input.attendees.map((attendee) => ({
              ...attendee,
              status: 'NEEDS_ACTION',
            })),
          ) as unknown as Prisma.InputJsonValue),
    meetRequested: input.meetRequested,
    notifyGuests: input.notifyGuests,
  });

/** Os dias (de Portugal) entre dois instantes. */
function lisbonDays(from: Date, to: Date) {
  const days: { y: number; m: number; d: number }[] = [];
  const key = (date: Date) =>
    date.toLocaleDateString('en-CA', { timeZone: 'Europe/Lisbon' });
  let cursor = new Date(from.getTime());
  const last = key(new Date(to.getTime() - 1));
  for (let guard = 0; guard < 400; guard++) {
    const [y, m, d] = key(cursor).split('-').map(Number);
    days.push({ y, m, d });
    if (key(cursor) >= last) break;
    cursor = new Date(Date.UTC(y, m - 1, d + 1, 12));
  }
  return days;
}

const cleanName = (name: string) => {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) throw new BadRequestException('Falta o nome do calendário.');
  return clean;
};
