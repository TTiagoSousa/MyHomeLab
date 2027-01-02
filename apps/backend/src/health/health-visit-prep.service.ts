import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { dayOf } from './helpers/dayOf';
import { localToday } from './helpers/localToday';

/** Sem consulta anterior da mesma especialidade, olha-se para os últimos 6 meses. */
const DEFAULT_LOOKBACK_DAYS = 180;
const COMPLAINT_KINDS = ['PAIN', 'SYMPTOM', 'ALLERGY'];
const MAX_TEXTS = 5;

/**
 * "Preparar a consulta": o que levar ao médico. Junta as queixas do diário
 * desde a última consulta da mesma especialidade (agrupadas por tipo e zona,
 * com quantas vezes, a intensidade máxima e as notas mais recentes), o que o
 * médico disse da última vez, a medicação atual, os exames, as análises com
 * valores fora e as doenças do período.
 */
@Injectable()
export class HealthVisitPrepService {
  constructor(private readonly prisma: PrismaService) {}

  async prep(userId: string, appointmentId: string) {
    const appointment = await this.prisma.medicalAppointment.findFirst({
      where: { id: appointmentId, userId },
      include: {
        condition: { select: { id: true, name: true, status: true } },
      },
    });
    if (!appointment) {
      throw new NotFoundException({
        code: 'HEALTH_APPOINTMENT_NOT_FOUND',
        message: 'Consulta não encontrada.',
      });
    }

    const previous = await this.prisma.medicalAppointment.findFirst({
      where: {
        userId,
        specialty: appointment.specialty,
        at: { lt: appointment.at },
        id: { not: appointment.id },
      },
      orderBy: { at: 'desc' },
    });
    const until = appointment.at;
    const since =
      previous?.at ??
      new Date(until.getTime() - DEFAULT_LOOKBACK_DAYS * 24 * 60 * 60 * 1000);
    const sinceDay = new Date(`${localToday(since)}T00:00:00Z`);
    const untilDay = new Date(`${localToday(until)}T00:00:00Z`);
    const today = new Date(`${localToday(new Date())}T00:00:00Z`);

    const [diary, medications, exams, labs, illnesses] = await Promise.all([
      this.prisma.healthDiaryEntry.findMany({
        where: {
          userId,
          kind: { in: COMPLAINT_KINDS },
          at: { gte: since, lte: until },
        },
        orderBy: { at: 'desc' },
        select: {
          at: true,
          kind: true,
          bodyArea: true,
          intensity: true,
          trigger: true,
          text: true,
          conditionId: true,
        },
      }),
      this.prisma.medication.findMany({
        where: {
          userId,
          OR: [{ endDate: null }, { endDate: { gte: today } }],
        },
        orderBy: { name: 'asc' },
        select: {
          name: true,
          kind: true,
          substance: true,
          doseAmount: true,
          doseUnit: true,
          times: true,
          asNeeded: true,
          startDate: true,
          condition: { select: { name: true } },
        },
      }),
      this.prisma.medicalExam.findMany({
        where: {
          userId,
          OR: [
            { date: { gte: sinceDay, lte: untilDay } },
            { scheduledAt: { gte: since, lte: until } },
            { status: 'REQUESTED' },
          ],
        },
        orderBy: [{ date: 'desc' }, { scheduledAt: 'desc' }],
        select: {
          title: true,
          status: true,
          date: true,
          scheduledAt: true,
          summary: true,
          findings: true,
        },
      }),
      this.prisma.labReport.findMany({
        where: { userId, collectedAt: { gte: sinceDay, lte: untilDay } },
        orderBy: { collectedAt: 'desc' },
        select: {
          collectedAt: true,
          lab: true,
          results: {
            where: { flag: { not: null } },
            orderBy: { position: 'asc' },
            select: {
              name: true,
              value: true,
              valueText: true,
              unit: true,
              flag: true,
              refText: true,
            },
          },
        },
      }),
      this.prisma.illnessEpisode.findMany({
        where: {
          userId,
          startDate: { lte: untilDay },
          OR: [{ endDate: null }, { endDate: { gte: sinceDay } }],
        },
        orderBy: { startDate: 'desc' },
        select: {
          name: true,
          startDate: true,
          endDate: true,
          symptoms: true,
          medication: true,
        },
      }),
    ]);

    const groups = new Map<
      string,
      {
        kind: string;
        bodyArea: string | null;
        count: number;
        maxIntensity: number | null;
        first: string;
        last: string;
        linked: boolean;
        triggers: string[];
        texts: string[];
      }
    >();
    for (const entry of diary) {
      const key = `${entry.kind}|${entry.bodyArea ?? ''}`;
      const day = localToday(entry.at);
      const group = groups.get(key) ?? {
        kind: entry.kind,
        bodyArea: entry.bodyArea,
        count: 0,
        maxIntensity: null,
        first: day,
        last: day,
        linked: false,
        triggers: [],
        texts: [],
      };
      group.count += 1;
      group.first = day;
      if (entry.intensity != null) {
        group.maxIntensity = Math.max(group.maxIntensity ?? 0, entry.intensity);
      }
      if (
        appointment.conditionId &&
        entry.conditionId === appointment.conditionId
      ) {
        group.linked = true;
      }
      if (entry.trigger && !group.triggers.includes(entry.trigger)) {
        group.triggers.push(entry.trigger);
      }
      if (entry.text?.trim() && group.texts.length < MAX_TEXTS) {
        group.texts.push(`${day}: ${entry.text.trim()}`);
      }
      groups.set(key, group);
    }

    return {
      appointment: {
        id: appointment.id,
        at: appointment.at,
        specialty: appointment.specialty,
        doctor: appointment.doctor,
        reason: appointment.reason,
        condition: appointment.condition,
      },
      since: localToday(since),
      sinceSource: previous ? 'PREVIOUS_VISIT' : 'DEFAULT',
      previous: previous
        ? {
            at: previous.at,
            doctor: previous.doctor,
            notes: previous.notes,
            followUpDate: dayOf(previous.followUpDate),
          }
        : null,
      complaints: [...groups.values()].sort(
        (a, b) =>
          Number(b.linked) - Number(a.linked) ||
          b.count - a.count ||
          (b.maxIntensity ?? 0) - (a.maxIntensity ?? 0),
      ),
      medications: medications.map((medication) => ({
        name: medication.name,
        kind: medication.kind,
        substance: medication.substance,
        dose:
          medication.doseAmount != null
            ? `${medication.doseAmount} ${medication.doseUnit ?? ''}`.trim()
            : null,
        times: medication.times,
        asNeeded: medication.asNeeded,
        since: dayOf(medication.startDate),
        forCondition: medication.condition?.name ?? null,
      })),
      exams: exams.map((exam) => ({
        title: exam.title,
        status: exam.status,
        date: dayOf(exam.date),
        scheduledAt: exam.scheduledAt,
        summary: exam.summary ?? exam.findings,
      })),
      labs: labs
        .filter((report) => report.results.length)
        .map((report) => ({
          day: dayOf(report.collectedAt),
          lab: report.lab,
          outOfRange: report.results,
        })),
      illnesses: illnesses.map((illness) => ({
        name: illness.name,
        start: dayOf(illness.startDate),
        end: dayOf(illness.endDate),
        symptoms: illness.symptoms,
        medication: illness.medication,
      })),
      lookbackDays: previous
        ? null
        : Math.round((until.getTime() - since.getTime()) / 86_400_000),
      until: localToday(until),
    };
  }
}
