import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CalendarService } from 'src/calendar/calendar.service';
import { SPECIALTY_NAMES } from './helpers/specialtyNames';
import { healthUpcoming } from './helpers/healthUpcoming';
import { addDays } from './helpers/addDays';
import { localToday } from './helpers/localToday';

/** Os eventos que a Saúde põe no calendário têm um assunto "health:<tipo>:<id>". */
const SUBJECT_PREFIX = 'health:';

/** Sem duração indicada, uma consulta ocupa meia hora. */
const DEFAULT_MINUTES = 30;

const HEALTH_LINK = '/MyHomeLab/Health/Medical';

const dayDate = (day: string) => new Date(`${day}T00:00:00Z`);

/**
 * Mantém as consultas, as voltas ao médico e as vacinas no calendário
 * escolhido nas definições da Saúde (só Saúde → calendário: o que se muda no
 * evento volta a ser reposto na sincronização seguinte). Sem calendário
 * escolhido, tira os eventos que lá pôs.
 */
@Injectable()
export class HealthCalendarService {
  private readonly logger = new Logger(HealthCalendarService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly calendar: CalendarService,
  ) {}

  /** Volta a pôr tudo no calendário. Um erro fica no log: não impede gravar a consulta. */
  async sync(userId: string) {
    try {
      return await this.syncNow(userId);
    } catch (error) {
      this.logger.warn(
        `Falha ao pôr a Saúde no calendário (${userId}): ${error instanceof Error ? error.message : error}`,
      );
      return null;
    }
  }

  private async syncNow(userId: string) {
    const settings = await this.prisma.healthSettings.findUnique({
      where: { userId },
    });
    const keep: string[] = [];
    if (settings?.calendarName) {
      const now = new Date();
      const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const [appointments, vaccines, lenses] = await Promise.all([
        this.prisma.medicalAppointment.findMany({ where: { userId } }),
        this.prisma.vaccine.findMany({ where: { userId } }),
        this.prisma.contactLensCycle.findMany({ where: { userId } }),
      ]);
      const exams = await this.prisma.medicalExam.findMany({
        where: { userId, status: 'SCHEDULED', scheduledAt: { gte: since } },
      });
      const base = {
        calendar: settings.calendarName,
        links: [HEALTH_LINK],
        categories: ['Saúde'],
      };

      for (const appointment of appointments) {
        if (appointment.at < since) continue;
        const subject = `${SUBJECT_PREFIX}appointment:${appointment.id}`;
        const name = SPECIALTY_NAMES[appointment.specialty] ?? 'Consulta';
        await this.calendar.upsertSubject(userId, subject, {
          ...base,
          title: appointment.doctor ? `${name} — ${appointment.doctor}` : name,
          location: appointment.place,
          notes: appointment.reason,
          startAt: appointment.at,
          endAt: new Date(
            appointment.at.getTime() +
              (appointment.durationMin ?? DEFAULT_MINUTES) * 60_000,
          ),
          reminders: settings.calendarReminders,
        });
        keep.push(subject);
      }

      const today = localToday(now);
      const upcoming = healthUpcoming(
        { appointments, vaccines, lenses },
        now,
        400,
        0,
      );
      for (const exam of exams) {
        const subject = `${SUBJECT_PREFIX}exam:${exam.id}`;
        await this.calendar.upsertSubject(userId, subject, {
          ...base,
          title: `Exame: ${exam.title}`,
          notes: exam.requestedBy ? `Pedido por ${exam.requestedBy}` : null,
          startAt: exam.scheduledAt!,
          endAt: new Date(
            exam.scheduledAt!.getTime() + DEFAULT_MINUTES * 60_000,
          ),
          reminders: settings.calendarReminders,
        });
        keep.push(subject);
      }
      for (const item of upcoming) {
        if (item.kind !== 'FOLLOW_UP' && item.kind !== 'VACCINE') continue;
        if (item.date < today) continue;
        const subject = `${SUBJECT_PREFIX}${item.kind === 'FOLLOW_UP' ? 'followup' : 'vaccine'}:${item.id}`;
        const title =
          item.kind === 'FOLLOW_UP'
            ? `Marcar ${(SPECIALTY_NAMES[item.title] ?? item.title).toLowerCase()}`
            : `Vacina: ${item.title}`;
        await this.calendar.upsertSubject(userId, subject, {
          ...base,
          title,
          startAt: dayDate(item.date),
          endAt: dayDate(addDays(item.date, 1)),
          allDay: true,
          reminders: [],
        });
        keep.push(subject);
      }
    }

    const removed = await this.prisma.calendarEvent.deleteMany({
      where: {
        userId,
        subject: { startsWith: SUBJECT_PREFIX },
        NOT: { subject: { in: keep } },
      },
    });
    return { events: keep.length, removed: removed.count };
  }
}
