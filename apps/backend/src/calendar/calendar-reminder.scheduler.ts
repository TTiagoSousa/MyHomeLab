import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { NotificationKind } from 'src/generated/prisma/client/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { NotificationService } from 'src/notification/notification.service';
import { lisbonStamp } from 'src/utils/lisbonTime';
import { occurrencesBetween } from './helpers/recurrence';
import { CalendarService } from './calendar.service';
import { instanceActive } from 'src/instance/instanceMode';

/** Até quanto tempo depois da hora do lembrete ainda se avisa (o backend esteve parado). */
const LATE_MS = 60 * 60_000;

/**
 * Todos os minutos vê os eventos com lembretes: chegada a hora de um (o início da
 * ocorrência menos os minutos dele), cria um aviso nas Notificações. Cada hora de aviso
 * só se avisa uma vez (o `remindedAt` guarda a última); se várias passaram enquanto o
 * backend esteve parado, sai um aviso só.
 */
@Injectable()
export class CalendarReminderScheduler {
  private readonly logger = new Logger(CalendarReminderScheduler.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
    private readonly calendar: CalendarService,
  ) {}

  @Interval(60_000)
  async remind(): Promise<void> {
    if (!instanceActive()) return;
    if (this.running) return;
    this.running = true;
    try {
      const now = Date.now();
      const events = await this.prisma.calendarEvent.findMany({
        where: {
          reminders: { isEmpty: false },
          OR: [
            { recurrence: { not: null } },
            { startAt: { gt: new Date(now - LATE_MS) } },
          ],
        },
      });
      const replaced = await this.calendar.overrideStarts(
        events.filter((event) => event.recurrence).map((event) => event.id),
      );
      for (const event of events) {
        const lead = Math.max(...event.reminders) * 60_000;
        const occurrences = occurrencesBetween(
          {
            ...event,
            exdates: [...event.exdates, ...(replaced.get(event.id) ?? [])],
          },
          new Date(now - LATE_MS),
          new Date(now + lead + 60_000),
        );
        let due: { at: number; start: Date } | null = null;
        for (const occurrence of occurrences)
          for (const minutes of event.reminders) {
            const at = occurrence.start.getTime() - minutes * 60_000;
            if (
              at <= now &&
              at > now - LATE_MS &&
              at > (event.remindedAt?.getTime() ?? 0) &&
              (!due || at > due.at)
            )
              due = { at, start: occurrence.start };
          }
        if (!due) continue;
        const when = event.allDay
          ? due.start.toISOString().slice(0, 10)
          : lisbonStamp(due.start);
        await this.notifications.openUserSubject({
          userId: event.userId,
          subject: `calendar:${event.id}`,
          kind: NotificationKind.AGENT_NOTICE,
          title: `📅 ${event.title}`,
          message: [when, event.location].filter(Boolean).join(' · '),
        });
        // Sem mexer no updatedAt: senão a sincronização via o aviso como uma mudança do evento.
        await this.prisma
          .$executeRaw`UPDATE "CalendarEvent" SET "remindedAt" = ${new Date(due.at)} WHERE id = ${event.id}`;
      }
    } catch (error) {
      this.logger.error(
        'Falha nos lembretes do Calendário',
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      this.running = false;
    }
  }
}
