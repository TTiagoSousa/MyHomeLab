import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { Calendar } from 'src/generated/prisma/client/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { eventsFromFeed } from 'src/calendar-sync/nextcloud/nextcloudEvents';
import {
  applyOverrides,
  remoteToEvent,
} from 'src/calendar-sync/helpers/eventFields';
import { CalendarService, subscriptionUrl } from './calendar.service';
import { SubscribeCalendarDto } from './dto/calendar.dto';

/** De quanto em quanto tempo se volta a buscar cada subscrição. */
const REFRESH_MS = 6 * 60 * 60_000;
const FETCH_TIMEOUT_MS = 30_000;
const MAX_BYTES = 5 * 1024 * 1024;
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
      data: { sourceUrl: url },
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
    if (this.running) return;
    this.running = true;
    try {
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

  /** Vai buscar o ficheiro e põe os eventos iguais; o erro fica no calendário. */
  private async refreshCalendar(calendar: Calendar) {
    let fetchError: string | null = null;
    try {
      const ics = await download(calendar.sourceUrl!);
      await this.importEvents(calendar, ics);
    } catch (error) {
      fetchError = (
        error instanceof Error ? error.message : String(error)
      ).slice(0, 300);
    }
    const saved = await this.prisma.calendar.update({
      where: { id: calendar.id },
      data: { fetchedAt: new Date(), fetchError },
    });
    return { ...saved, readOnly: true };
  }

  private async importEvents(calendar: Calendar, ics: string) {
    const events = eventsFromFeed(ics);
    if (!events.length && !/BEGIN:VCALENDAR/i.test(ics))
      throw new Error('O endereço não devolveu um calendário (.ics).');
    if (events.length > MAX_EVENTS)
      throw new Error(`O calendário tem mais de ${MAX_EVENTS} eventos.`);
    const existing = await this.prisma.calendarEvent.findMany({
      where: { calendarId: calendar.id, seriesId: null },
      select: { id: true, sourceUid: true },
    });
    const byUid = new Map(existing.map((event) => [event.sourceUid, event.id]));
    for (const remote of events) {
      const { remindedAt: _reset, ...data } = remoteToEvent(remote);
      const id = byUid.get(remote.id);
      const saved = id
        ? await this.prisma.calendarEvent.update({ where: { id }, data })
        : await this.prisma.calendarEvent.create({
            data: {
              ...data,
              userId: calendar.userId,
              calendarId: calendar.id,
              sourceUid: remote.id,
            },
          });
      await applyOverrides(this.prisma, saved, remote.overrides);
    }
    const kept = new Set(events.map((event) => event.id));
    await this.prisma.calendarEvent.deleteMany({
      where: {
        calendarId: calendar.id,
        seriesId: null,
        id: {
          in: existing
            .filter((event) => !event.sourceUid || !kept.has(event.sourceUid))
            .map((event) => event.id),
        },
      },
    });
  }
}

async function download(url: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { Accept: 'text/calendar, */*' },
    });
  } catch (error) {
    throw new Error(
      `Não foi possível ir buscar o calendário: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!response.ok) throw new Error(`O endereço respondeu ${response.status}.`);
  const length = Number(response.headers.get('content-length') ?? 0);
  if (length > MAX_BYTES)
    throw new Error('O calendário é grande demais (>5 MB).');
  const text = await response.text();
  if (text.length > MAX_BYTES)
    throw new Error('O calendário é grande demais (>5 MB).');
  return text;
}
