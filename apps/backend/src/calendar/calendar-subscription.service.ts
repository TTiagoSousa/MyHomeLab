import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import {
  Calendar,
  CalendarEvent,
  Prisma,
  Role,
} from 'src/generated/prisma/client/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { eventsFromFeed } from 'src/calendar-sync/nextcloud/nextcloudEvents';
import { remoteToEvent } from 'src/calendar-sync/helpers/eventFields';
import { RemoteOverride } from 'src/calendar-sync/remote/eventRemote';
import { downloadIcs } from './helpers/downloadIcs';
import {
  DETAIL_FIELDS,
  EVENT_FIELDS,
  eventFingerprint,
} from './helpers/subscriptionDiff';
import {
  isPlainSourceUrl,
  maskSourceUrl,
  openSourceUrl,
  sealSourceUrl,
} from './helpers/subscriptionSource';
import { CalendarService, subscriptionUrl } from './calendar.service';
import { SubscribeCalendarDto } from './dto/calendar.dto';
import { instanceActive } from 'src/instance/instanceMode';

/** De quanto em quanto tempo se volta a buscar cada subscrição. */
const REFRESH_MS = 6 * 60 * 60_000;
const MAX_EVENTS = 5000;

/**
 * As subscrições: calendários .ics de fora (feriados, o link público de um calendário do
 * Google ou do Nextcloud), só de leitura. Vão-se buscar ao subscrever, de 6 em 6 horas e
 * quando se pede; os eventos ficam iguais aos do ficheiro (pelo UID).
 */
@Injectable()
export class CalendarSubscriptionService {
  private readonly logger = new Logger(CalendarSubscriptionService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly calendar: CalendarService,
  ) {}

  async subscribe(userId: string, input: SubscribeCalendarDto) {
    const url = subscriptionUrl(input.url);
    const created = await this.calendar.createCalendar(userId, {
      name: input.name,
      color: input.color ?? null,
    });
    const calendar = await this.prisma.calendar.update({
      where: { id: created.id },
      data: { sourceUrl: sealSourceUrl(url) },
    });
    return this.refreshCalendar(calendar);
  }

  async refresh(userId: string, id: string) {
    const calendar = await this.calendar.ownCalendar(userId, id);
    if (!calendar.sourceUrl)
      throw new BadRequestException('Este calendário não é uma subscrição.');
    return this.refreshCalendar(calendar);
  }

  @Interval(15 * 60_000)
  async refreshDue(): Promise<void> {
    if (!instanceActive()) return;
    if (this.running) return;
    this.running = true;
    try {
      await this.sealPlainUrls();
      const due = await this.prisma.calendar.findMany({
        where: {
          sourceUrl: { not: null },
          OR: [
            { fetchedAt: null },
            { fetchedAt: { lt: new Date(Date.now() - REFRESH_MS) } },
          ],
        },
      });
      for (const calendar of due) await this.refreshCalendar(calendar);
    } catch (error) {
      this.logger.error(
        'Falha nas subscrições do Calendário',
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      this.running = false;
    }
  }

  /** Os endereços de antes da cifra passam a cifrados (uma vez, na primeira volta). */
  private async sealPlainUrls() {
    const plain = await this.prisma.calendar.findMany({
      where: { sourceUrl: { startsWith: 'http' } },
      select: { id: true, sourceUrl: true },
    });
    for (const calendar of plain) {
      await this.prisma.calendar.update({
        where: { id: calendar.id },
        data: { sourceUrl: sealSourceUrl(calendar.sourceUrl!) },
      });
    }
  }

  /**
   * Vai buscar o ficheiro e põe os eventos iguais; o erro fica no calendário. Só o admin
   * (quem gere a máquina) pode subscrever endereços da rede de casa.
   */
  private async refreshCalendar(calendar: Calendar) {
    let fetchError: string | null = null;
    const stored = calendar.sourceUrl!;
    try {
      const owner = await this.prisma.user.findUnique({
        where: { id: calendar.userId },
        select: { role: true },
      });
      const ics = await downloadIcs(
        openSourceUrl(stored),
        owner?.role === Role.ADMIN,
      );
      await this.importEvents(calendar, ics);
    } catch (error) {
      fetchError = (
        error instanceof Error ? error.message : String(error)
      ).slice(0, 300);
    }
    const saved = await this.prisma.calendar.update({
      where: { id: calendar.id },
      data: {
        fetchedAt: new Date(),
        fetchError,
        ...(isPlainSourceUrl(stored)
          ? { sourceUrl: sealSourceUrl(openSourceUrl(stored)) }
          : {}),
      },
    });
    return {
      ...saved,
      sourceUrl: maskSourceUrl(saved.sourceUrl),
      readOnly: true,
    };
  }

  private async importEvents(calendar: Calendar, ics: string) {
    const events = eventsFromFeed(ics);
    if (!events.length && !/BEGIN:VCALENDAR/i.test(ics))
      throw new Error('O endereço não devolveu um calendário (.ics).');
    if (events.length > MAX_EVENTS)
      throw new Error(`O calendário tem mais de ${MAX_EVENTS} eventos.`);
    const stored = await this.prisma.calendarEvent.findMany({
      where: { calendarId: calendar.id },
    });
    const mains = stored.filter((event) => !event.seriesId);
    const overridesOf = new Map<string, CalendarEvent[]>();
    for (const event of stored) {
      if (!event.seriesId) continue;
      overridesOf.set(event.seriesId, [
        ...(overridesOf.get(event.seriesId) ?? []),
        event,
      ]);
    }
    const byUid = new Map(
      mains
        .filter((event) => event.sourceUid)
        .map((event) => [event.sourceUid!, event]),
    );
    const kept = new Set(events.map((event) => event.id));
    // Tudo ou nada: uma falha a meio deixa o calendário como estava.
    await this.prisma.$transaction(
      async (tx) => {
        for (const remote of events) {
          const { remindedAt: _reset, ...data } = remoteToEvent(remote);
          const current = byUid.get(remote.id);
          let seriesId: string;
          if (!current) {
            const created = await tx.calendarEvent.create({
              data: {
                ...data,
                userId: calendar.userId,
                calendarId: calendar.id,
                sourceUid: remote.id,
              },
            });
            seriesId = created.id;
          } else {
            seriesId = current.id;
            if (
              eventFingerprint(current, EVENT_FIELDS) !==
              eventFingerprint(data, EVENT_FIELDS)
            ) {
              await tx.calendarEvent.update({
                where: { id: current.id },
                data,
              });
            }
          }
          await syncOverrides(
            tx,
            { id: seriesId, userId: calendar.userId, calendarId: calendar.id },
            overridesOf.get(seriesId) ?? [],
            remote.overrides,
          );
        }
        const removed = mains
          .filter((event) => !event.sourceUid || !kept.has(event.sourceUid))
          .map((event) => event.id);
        if (removed.length)
          await tx.calendarEvent.deleteMany({
            where: { calendarId: calendar.id, id: { in: removed } },
          });
      },
      { maxWait: 10_000, timeout: 120_000 },
    );
  }
}

/** Os campos de uma ocorrência mudada como se guardam (os mesmos de um evento). */
const overrideData = (override: RemoteOverride) => {
  const fields = remoteToEvent({
    ...override,
    id: '',
    updated: override.start,
    recurrence: null,
    exdates: [],
    overrides: [],
    meetRequested: false,
    notifyGuests: false,
    organizer: null,
    conferenceUrl: null,
  });
  return Object.fromEntries(
    DETAIL_FIELDS.map((key) => [key, fields[key]]),
  ) as Pick<typeof fields, (typeof DETAIL_FIELDS)[number]>;
};

/**
 * As ocorrências mudadas de uma série ficam como as do ficheiro, só com as escritas que
 * mudam alguma coisa; o lembrete só recomeça na ocorrência que mudou.
 */
async function syncOverrides(
  tx: Prisma.TransactionClient,
  series: { id: string; userId: string; calendarId: string },
  existing: CalendarEvent[],
  overrides: RemoteOverride[],
) {
  const byStart = new Map(
    existing
      .filter((event) => event.originalStart)
      .map((event) => [event.originalStart!.toISOString(), event]),
  );
  const wanted = new Set(
    overrides.map((override) => override.originalStart.toISOString()),
  );
  const gone = existing
    .filter(
      (event) =>
        !event.originalStart || !wanted.has(event.originalStart.toISOString()),
    )
    .map((event) => event.id);
  if (gone.length)
    await tx.calendarEvent.deleteMany({ where: { id: { in: gone } } });
  for (const override of overrides) {
    const data = overrideData(override);
    const current = byStart.get(override.originalStart.toISOString());
    if (!current) {
      await tx.calendarEvent.create({
        data: {
          ...data,
          remindedAt: null,
          userId: series.userId,
          calendarId: series.calendarId,
          seriesId: series.id,
          originalStart: override.originalStart,
        },
      });
    } else if (
      eventFingerprint(current, DETAIL_FIELDS) !==
      eventFingerprint(data, DETAIL_FIELDS)
    ) {
      await tx.calendarEvent.update({
        where: { id: current.id },
        data: { ...data, remindedAt: null },
      });
    }
  }
}
