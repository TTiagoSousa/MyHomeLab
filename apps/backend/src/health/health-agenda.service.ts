import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { HealthSettings } from 'src/generated/prisma/client/client';
import { healthUpcoming } from './helpers/healthUpcoming';
import { SPECIALTY_NAMES } from './helpers/specialtyNames';
import { lisbonInstant, scheduledDoses } from './helpers/medicationSchedule';
import { stockDaysLeft, stockIsLow } from './helpers/medicationStock';
import { addDays } from './helpers/addDays';
import { HEALTH_TIME_ZONE, localToday } from './helpers/localToday';
import { localDay } from './helpers/timeZone';

export type AgendaKind =
  'DOSE' | 'APPOINTMENT' | 'FOLLOW_UP' | 'VACCINE' | 'LENS' | 'STOCK';

export const AGENDA_KINDS: AgendaKind[] = [
  'DOSE',
  'APPOINTMENT',
  'FOLLOW_UP',
  'VACCINE',
  'LENS',
  'STOCK',
];

/**
 * Um aviso da agenda de saúde: quando avisar (notifyAt) e do quê. A app monta
 * o texto na língua dela a partir destes campos.
 */
export interface AgendaItem {
  key: string;
  kind: AgendaKind;
  notifyAt: string;
  /** A hora do que se avisa (a toma, a consulta) ou o dia, nos de dia inteiro. */
  at: string | null;
  day: string;
  /** DUE_SOON = avisar antes (véspera, 2 h antes, 14 dias antes); NOW = na hora. */
  moment: 'NOW' | 'DAY_BEFORE' | 'SOON' | 'TWO_WEEKS';
  title: string;
  medicationId?: string;
  scheduledAt?: string;
  doseAmount?: number | null;
  doseUnit?: string | null;
  place?: string | null;
  daysLeft?: number | null;
  path: string;
}

const MORNING = '09:00';
const EVENING = '20:00';
const MEDICATION_PATH = '/MyHomeLab/Health/Medication';
const MEDICAL_PATH = '/MyHomeLab/Health/Medical';

/** A hora de Lisboa de um instante, "HH:MM". */
const clockOf = (instant: Date) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: HEALTH_TIME_ZONE,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  }).format(instant);

/**
 * A agenda de saúde dos próximos dias: as tomas marcadas ainda por registar,
 * as consultas (na véspera e 2 h antes), as voltas ao médico, os reforços de
 * vacinas (14 dias antes e no dia), a troca das lentes e o stock a acabar. É o
 * que a app agenda no telemóvel para tocar à hora certa.
 */
@Injectable()
export class HealthAgendaService {
  constructor(private readonly prisma: PrismaService) {}

  async agenda(userId: string, days: number, now = new Date()) {
    const settings = await this.prisma.healthSettings.findUnique({
      where: { userId },
    });
    const disabled = new Set(settings?.disabledReminders ?? []);
    const today = localToday(now);
    const until = addDays(today, days);
    const items: AgendaItem[] = [];
    const push = (item: AgendaItem) => {
      if (disabled.has(item.kind)) return;
      const notifyAt = new Date(item.notifyAt);
      if (notifyAt.getTime() <= now.getTime()) return;
      if (localToday(notifyAt) > until) return;
      items.push({ ...item, notifyAt: quiet(notifyAt, settings, item.kind) });
    };

    const medications = await this.prisma.medication.findMany({
      where: { userId },
    });
    const withReminders = medications.filter(
      (medication) => medication.reminders && !medication.asNeeded,
    );
    const planned = scheduledDoses(withReminders, today, until);
    const recorded = await this.prisma.medicationDose.findMany({
      where: {
        userId,
        scheduledAt: { in: planned.map((dose) => dose.at) },
      },
      select: { medicationId: true, scheduledAt: true },
    });
    const done = new Set(
      recorded.map(
        (dose) => `${dose.medicationId}|${dose.scheduledAt!.toISOString()}`,
      ),
    );
    const byId = new Map(medications.map((item) => [item.id, item]));
    for (const dose of planned) {
      if (done.has(`${dose.medicationId}|${dose.at.toISOString()}`)) continue;
      const medication = byId.get(dose.medicationId)!;
      push({
        key: `dose:${dose.medicationId}:${dose.at.toISOString()}`,
        kind: 'DOSE',
        notifyAt: dose.at.toISOString(),
        at: dose.at.toISOString(),
        day: dose.day,
        moment: 'NOW',
        title: medication.name,
        medicationId: medication.id,
        scheduledAt: dose.at.toISOString(),
        doseAmount: medication.doseAmount,
        doseUnit: medication.doseUnit,
        path: MEDICATION_PATH,
      });
    }

    for (const medication of medications) {
      if (!stockIsLow(medication)) continue;
      // às 9 h de hoje ou, se já passou, de amanhã
      const morning = lisbonInstant(today, MORNING);
      const day = morning.getTime() > now.getTime() ? today : addDays(today, 1);
      push({
        key: `stock:${medication.id}:${day}`,
        kind: 'STOCK',
        notifyAt: lisbonInstant(day, MORNING).toISOString(),
        at: null,
        day,
        moment: 'NOW',
        title: medication.name,
        medicationId: medication.id,
        daysLeft: stockDaysLeft(medication),
        path: MEDICATION_PATH,
      });
    }

    const [appointments, vaccines, lenses] = await Promise.all([
      this.prisma.medicalAppointment.findMany({
        where: { userId, at: { gte: now } },
      }),
      this.prisma.vaccine.findMany({ where: { userId } }),
      this.prisma.contactLensCycle.findMany({ where: { userId } }),
    ]);
    const exams = await this.prisma.medicalExam.findMany({
      where: { userId, status: 'SCHEDULED', scheduledAt: { gte: now } },
    });
    const timed = [
      ...appointments.map((appointment) => ({
        key: `appointment:${appointment.id}`,
        at: appointment.at,
        timeZone: appointment.timeZone,
        title: SPECIALTY_NAMES[appointment.specialty] ?? 'Consulta',
        place: appointment.place,
      })),
      ...exams.map((exam) => ({
        key: `exam:${exam.id}`,
        at: exam.scheduledAt!,
        timeZone: null,
        title: `Exame: ${exam.title}`,
        place: null,
      })),
    ];
    for (const appointment of timed) {
      const day = localDay(appointment.at, appointment.timeZone);
      if (day > until) continue;
      const base = {
        kind: 'APPOINTMENT' as const,
        at: appointment.at.toISOString(),
        day,
        title: appointment.title,
        place: appointment.place,
        path: MEDICAL_PATH,
      };
      push({
        ...base,
        key: `${appointment.key}:eve`,
        notifyAt: lisbonInstant(addDays(day, -1), EVENING).toISOString(),
        moment: 'DAY_BEFORE',
      });
      push({
        ...base,
        key: `${appointment.key}:soon`,
        notifyAt: new Date(
          appointment.at.getTime() - 2 * 60 * 60 * 1000,
        ).toISOString(),
        moment: 'SOON',
      });
    }

    const upcoming = healthUpcoming(
      { appointments: [], vaccines, lenses },
      now,
      days + 14,
      0,
    );
    const followUps = healthUpcoming(
      {
        appointments: await this.prisma.medicalAppointment.findMany({
          where: { userId },
        }),
        vaccines: [],
        lenses: [],
      },
      now,
      days,
      0,
    ).filter((item) => item.kind === 'FOLLOW_UP');
    for (const item of [...upcoming, ...followUps]) {
      const path = MEDICAL_PATH;
      if (item.kind === 'VACCINE') {
        push({
          key: `vaccine:${item.id}:${item.date}:early`,
          kind: 'VACCINE',
          notifyAt: lisbonInstant(
            addDays(item.date, -14),
            MORNING,
          ).toISOString(),
          at: null,
          day: item.date,
          moment: 'TWO_WEEKS',
          title: item.title,
          path,
        });
        push({
          key: `vaccine:${item.id}:${item.date}`,
          kind: 'VACCINE',
          notifyAt: lisbonInstant(item.date, MORNING).toISOString(),
          at: null,
          day: item.date,
          moment: 'NOW',
          title: item.title,
          path,
        });
      }
      if (item.kind === 'LENS') {
        push({
          key: `lens:${item.id}:${item.date}:eve`,
          kind: 'LENS',
          notifyAt: lisbonInstant(
            addDays(item.date, -1),
            EVENING,
          ).toISOString(),
          at: null,
          day: item.date,
          moment: 'DAY_BEFORE',
          title: '',
          path,
        });
        push({
          key: `lens:${item.id}:${item.date}`,
          kind: 'LENS',
          notifyAt: lisbonInstant(item.date, MORNING).toISOString(),
          at: null,
          day: item.date,
          moment: 'NOW',
          title: '',
          path,
        });
      }
      if (item.kind === 'FOLLOW_UP') {
        push({
          key: `followup:${item.id}:${item.date}`,
          kind: 'FOLLOW_UP',
          notifyAt: lisbonInstant(item.date, MORNING).toISOString(),
          at: null,
          day: item.date,
          moment: 'NOW',
          title: SPECIALTY_NAMES[item.title] ?? item.title,
          path,
        });
      }
    }

    items.sort((a, b) => a.notifyAt.localeCompare(b.notifyAt));
    return { generatedAt: now.toISOString(), items };
  }
}

/**
 * Nas horas de silêncio, os avisos (menos as tomas) passam para o fim delas.
 * O silêncio pode passar a meia-noite (23:00 → 08:00).
 */
function quiet(
  notifyAt: Date,
  settings: HealthSettings | null,
  kind: AgendaKind,
): string {
  const start = settings?.quietStart;
  const end = settings?.quietEnd;
  if (!start || !end || kind === 'DOSE') return notifyAt.toISOString();
  const clock = clockOf(notifyAt);
  const overnight = start > end;
  const inside = overnight
    ? clock >= start || clock < end
    : clock >= start && clock < end;
  if (!inside) return notifyAt.toISOString();
  const day = localToday(notifyAt);
  const endDay = overnight && clock >= start ? addDays(day, 1) : day;
  return lisbonInstant(endDay, end).toISOString();
}
