import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { dayOf } from '../helpers/dayOf';

export type HistoryKind =
  | 'APPOINTMENT'
  | 'EXAM'
  | 'LAB'
  | 'ILLNESS'
  | 'VACCINE'
  | 'MEDICATION_START'
  | 'MEDICATION_END'
  | 'DOCUMENT'
  | 'CONDITION_START'
  | 'CONDITION_END';

export interface HistoryItem {
  id: string;
  kind: HistoryKind;
  date: string;
  title: string;
  // o tipo dentro do género (especialidade, tipo de exame ou de documento), para traduzir
  code: string | null;
  detail: string | null;
  endDate: string | null;
  outOfRange: number | null;
  conditionId: string | null;
  conditionName: string | null;
}

const CONDITION = { select: { id: true, name: true } } as const;

/**
 * O histórico de saúde: uma linha do tempo com consultas, exames, análises, doenças,
 * vacinas tomadas, medicação (início e fim), documentos e problemas, do mais recente
 * para o mais antigo. Os filtros (ano, tipo, problema) fazem-se no browser.
 */
@Injectable()
export class HealthHistoryService {
  constructor(private readonly prisma: PrismaService) {}

  async history(userId: string): Promise<HistoryItem[]> {
    const where = { userId };
    const [
      appointments,
      exams,
      labs,
      illnesses,
      vaccines,
      medications,
      documents,
      conditions,
    ] = await Promise.all([
      this.prisma.medicalAppointment.findMany({
        where,
        include: { condition: CONDITION },
      }),
      this.prisma.medicalExam.findMany({
        where,
        include: { condition: CONDITION },
      }),
      this.prisma.labReport.findMany({
        where,
        select: {
          id: true,
          collectedAt: true,
          lab: true,
          condition: CONDITION,
          results: { select: { flag: true } },
        },
      }),
      this.prisma.illnessEpisode.findMany({
        where,
        include: { condition: CONDITION },
      }),
      this.prisma.vaccine.findMany({
        where: { userId, status: 'TAKEN', date: { not: null } },
      }),
      this.prisma.medication.findMany({
        where,
        include: { condition: CONDITION },
      }),
      this.prisma.healthDocument.findMany({
        where,
        select: {
          id: true,
          date: true,
          title: true,
          kind: true,
          issuer: true,
          condition: CONDITION,
        },
      }),
      this.prisma.healthCondition.findMany({ where }),
    ]);

    const linked = (condition: { id: string; name: string } | null) => ({
      conditionId: condition?.id ?? null,
      conditionName: condition?.name ?? null,
    });
    const base = { code: null, detail: null, endDate: null, outOfRange: null };
    const items: HistoryItem[] = [
      ...appointments.map((a) => ({
        ...base,
        id: a.id,
        kind: 'APPOINTMENT' as const,
        date: a.at.toISOString().slice(0, 10),
        title: a.doctor ?? '',
        code: a.specialty,
        detail: a.reason,
        ...linked(a.condition),
      })),
      ...exams
        .filter((e) => e.date || e.scheduledAt)
        .map((e) => ({
          ...base,
          id: e.id,
          kind: 'EXAM' as const,
          date: dayOf(e.date) ?? e.scheduledAt!.toISOString().slice(0, 10),
          title: e.title,
          code: e.kind,
          detail: e.summary ?? e.findings,
          ...linked(e.condition),
        })),
      ...labs.map((l) => ({
        ...base,
        id: l.id,
        kind: 'LAB' as const,
        date: dayOf(l.collectedAt)!,
        title: l.lab ?? '',
        outOfRange: l.results.filter((r) => r.flag).length,
        ...linked(l.condition),
      })),
      ...illnesses.map((i) => ({
        ...base,
        id: i.id,
        kind: 'ILLNESS' as const,
        date: dayOf(i.startDate)!,
        endDate: dayOf(i.endDate),
        title: i.name,
        detail: i.medication,
        ...linked(i.condition),
      })),
      ...vaccines.map((v) => ({
        ...base,
        id: v.id,
        kind: 'VACCINE' as const,
        date: dayOf(v.date)!,
        title: v.name,
        detail: v.dose,
        conditionId: null,
        conditionName: null,
      })),
      ...medications.flatMap((m) => [
        ...(m.startDate
          ? [
              {
                ...base,
                id: m.id,
                kind: 'MEDICATION_START' as const,
                date: dayOf(m.startDate)!,
                title: m.name,
                ...linked(m.condition),
              },
            ]
          : []),
        ...(m.endDate
          ? [
              {
                ...base,
                id: m.id,
                kind: 'MEDICATION_END' as const,
                date: dayOf(m.endDate)!,
                title: m.name,
                ...linked(m.condition),
              },
            ]
          : []),
      ]),
      ...documents.map((d) => ({
        ...base,
        id: d.id,
        kind: 'DOCUMENT' as const,
        date: dayOf(d.date)!,
        title: d.title,
        code: d.kind,
        detail: d.issuer,
        ...linked(d.condition),
      })),
      ...conditions.flatMap((c) => [
        ...(c.since
          ? [
              {
                ...base,
                id: c.id,
                kind: 'CONDITION_START' as const,
                date: dayOf(c.since)!,
                title: c.name,
                code: c.kind,
                conditionId: c.id,
                conditionName: c.name,
              },
            ]
          : []),
        ...(c.resolvedAt
          ? [
              {
                ...base,
                id: c.id,
                kind: 'CONDITION_END' as const,
                date: dayOf(c.resolvedAt)!,
                title: c.name,
                code: c.kind,
                conditionId: c.id,
                conditionName: c.name,
              },
            ]
          : []),
      ]),
    ];
    return items.sort((a, b) => b.date.localeCompare(a.date));
  }
}
