import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { dayOf } from './helpers/dayOf';
import { localToday } from './helpers/localToday';
import { toHealthFileView } from './health-files.service';

/**
 * A página de um problema (alergia, doença ou lesão do perfil): tudo o que lhe
 * está ligado — entradas do Diário (com a intensidade ao longo do tempo),
 * exames e as imagens, consultas, episódios, medicação e ficheiros soltos.
 */
@Injectable()
export class HealthProblemsService {
  constructor(private readonly prisma: PrismaService) {}

  async problem(userId: string, id: string) {
    const condition = await this.prisma.healthCondition.findFirst({
      where: { id, userId },
      include: {
        medications: { orderBy: { startDate: 'desc' } },
        diaryEntries: { orderBy: { at: 'desc' }, take: 200 },
        appointments: { orderBy: { at: 'desc' } },
        illnesses: { orderBy: { startDate: 'desc' } },
        files: { orderBy: { createdAt: 'desc' } },
        labReports: {
          orderBy: { collectedAt: 'desc' },
          select: {
            id: true,
            collectedAt: true,
            lab: true,
            results: { select: { flag: true } },
          },
        },
        documents: {
          orderBy: { date: 'desc' },
          select: {
            id: true,
            date: true,
            kind: true,
            title: true,
            issuer: true,
            summary: true,
            fileName: true,
          },
        },
        exams: {
          orderBy: [{ date: 'desc' }, { scheduledAt: 'desc' }],
          include: { files: { orderBy: { createdAt: 'asc' } } },
        },
      },
    });
    if (!condition) throw new NotFoundException('Problema não encontrado');
    const today = localToday();

    return {
      id: condition.id,
      kind: condition.kind,
      name: condition.name,
      status: condition.status,
      severity: condition.severity,
      since: dayOf(condition.since),
      resolvedAt: dayOf(condition.resolvedAt),
      reaction: condition.reaction,
      treatment: condition.treatment,
      notes: condition.notes,
      diary: condition.diaryEntries.map((entry) => ({
        id: entry.id,
        at: entry.at,
        day: dayOf(entry.day),
        kind: entry.kind,
        bodyArea: entry.bodyArea,
        intensity: entry.intensity,
        text: entry.text,
      })),
      intensity: [...condition.diaryEntries]
        .filter((entry) => entry.intensity !== null)
        .sort((a, b) => a.at.getTime() - b.at.getTime())
        .map((entry) => ({ day: dayOf(entry.day), value: entry.intensity })),
      exams: condition.exams.map((exam) => ({
        id: exam.id,
        status: exam.status,
        date: dayOf(exam.date),
        scheduledAt: exam.scheduledAt,
        kind: exam.kind,
        title: exam.title,
        bodyPart: exam.bodyPart,
        findings: exam.findings,
        summary: exam.summary,
        hasPdf: Boolean(exam.fileName),
        files: exam.files.map(toHealthFileView),
      })),
      appointments: condition.appointments.map((appointment) => ({
        id: appointment.id,
        at: appointment.at,
        specialty: appointment.specialty,
        doctor: appointment.doctor,
        reason: appointment.reason,
        notes: appointment.notes,
      })),
      illnesses: condition.illnesses.map((illness) => ({
        id: illness.id,
        name: illness.name,
        startDate: dayOf(illness.startDate),
        endDate: dayOf(illness.endDate),
      })),
      medications: condition.medications.map((medication) => ({
        id: medication.id,
        name: medication.name,
        startDate: dayOf(medication.startDate),
        endDate: dayOf(medication.endDate),
        active:
          (!medication.startDate || dayOf(medication.startDate)! <= today) &&
          (!medication.endDate || dayOf(medication.endDate)! >= today),
      })),
      files: condition.files.map(toHealthFileView),
      labs: condition.labReports.map((report) => ({
        id: report.id,
        collectedAt: dayOf(report.collectedAt),
        lab: report.lab,
        results: report.results.length,
        outOfRange: report.results.filter((result) => result.flag).length,
      })),
      documents: condition.documents.map((document) => ({
        id: document.id,
        date: dayOf(document.date),
        kind: document.kind,
        title: document.title,
        issuer: document.issuer,
        summary: document.summary,
        hasFile: document.fileName != null,
      })),
    };
  }
}
