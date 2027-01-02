import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { AiCredentialService } from 'src/ai-credential/ai-credential.service';
import { HealthCalendarService } from './health-calendar.service';
import { aiFailure } from 'src/ai-credential/ai-providers';
import {
  ContactLensCycle,
  IllnessEpisode,
  MedicalAppointment,
  Vaccine,
  VisionPrescription,
} from 'src/generated/prisma/client/client';
import {
  SaveAppointmentDto,
  SaveContactLensDto,
  SaveExamDto,
  SaveIllnessDto,
  SaveVaccineDto,
  SaveVisionDto,
} from './dto/save-health-logs.dto';
import { extractExamReport } from './ai/extractExamReport';
import { dateOnly } from './helpers/dateOnly';
import { dayOf } from './helpers/dayOf';
import { healthUpcoming } from './helpers/healthUpcoming';
import { requireAnthropic } from './helpers/requireAnthropic';
import { ownedLinks } from './helpers/ownedLinks';
import { HealthFilesService, toHealthFileView } from './health-files.service';
import { HealthFile } from 'src/generated/prisma/client/client';

type MedicalModel =
  'appointment' | 'vaccine' | 'exam' | 'illness' | 'vision' | 'lens';

const NOT_FOUND: Record<MedicalModel, string> = {
  appointment: 'Consulta não encontrada',
  vaccine: 'Vacina não encontrada',
  exam: 'Exame não encontrado',
  illness: 'Episódio não encontrado',
  vision: 'Graduação não encontrada',
  lens: 'Lentes não encontradas',
};

const text = (value?: string | null) => value?.trim() || null;

const toAppointmentView = (appointment: MedicalAppointment) => ({
  id: appointment.id,
  at: appointment.at,
  timeZone: appointment.timeZone,
  specialty: appointment.specialty,
  doctor: appointment.doctor,
  place: appointment.place,
  reason: appointment.reason,
  notes: appointment.notes,
  followUpDate: dayOf(appointment.followUpDate),
  durationMin: appointment.durationMin,
  conditionId: appointment.conditionId,
});

const toVaccineView = (vaccine: Vaccine & { files?: HealthFile[] }) => ({
  id: vaccine.id,
  name: vaccine.name,
  status: vaccine.status,
  date: dayOf(vaccine.date),
  dueDate: dayOf(vaccine.dueDate),
  dueSource: vaccine.dueSource,
  dose: vaccine.dose,
  lot: vaccine.lot,
  place: vaccine.place,
  administeredBy: vaccine.administeredBy,
  site: vaccine.site,
  reaction: vaccine.reaction,
  notes: vaccine.notes,
  files: (vaccine.files ?? []).map(toHealthFileView),
});

const toIllnessView = (illness: IllnessEpisode & { files?: HealthFile[] }) => ({
  id: illness.id,
  name: illness.name,
  startDate: dayOf(illness.startDate),
  endDate: dayOf(illness.endDate),
  symptoms: illness.symptoms,
  medication: illness.medication,
  notes: illness.notes,
  conditionId: illness.conditionId,
  files: (illness.files ?? []).map(toHealthFileView),
});

const toVisionView = (vision: VisionPrescription) => ({
  id: vision.id,
  date: dayOf(vision.date),
  kind: vision.kind,
  rightSphere: vision.rightSphere,
  rightCylinder: vision.rightCylinder,
  rightAxis: vision.rightAxis,
  leftSphere: vision.leftSphere,
  leftCylinder: vision.leftCylinder,
  leftAxis: vision.leftAxis,
  addition: vision.addition,
  pupillaryMm: vision.pupillaryMm,
  notes: vision.notes,
});

const toLensView = (lens: ContactLensCycle) => ({
  id: lens.id,
  startDate: dayOf(lens.startDate),
  replaceDays: lens.replaceDays,
  replaceOn: dayOf(
    new Date(lens.startDate.getTime() + lens.replaceDays * 86_400_000),
  ),
  brand: lens.brand,
  notes: lens.notes,
});

/** Sem o PDF: só se lê quando se abre. */
const EXAM_SELECT = {
  id: true,
  status: true,
  date: true,
  scheduledAt: true,
  kind: true,
  title: true,
  bodyPart: true,
  bodyArea: true,
  requestedBy: true,
  appointmentId: true,
  conditionId: true,
  illnessId: true,
  findings: true,
  summary: true,
  fileName: true,
  files: { orderBy: { createdAt: 'asc' } },
} as const;

const toExamView = (exam: {
  id: string;
  status: string;
  date: Date | null;
  scheduledAt: Date | null;
  kind: string;
  title: string;
  bodyPart: string | null;
  bodyArea: string | null;
  requestedBy: string | null;
  appointmentId: string | null;
  conditionId: string | null;
  illnessId: string | null;
  findings: string | null;
  summary: string | null;
  fileName: string | null;
  files: HealthFile[];
}) => ({
  id: exam.id,
  status: exam.status,
  date: dayOf(exam.date),
  scheduledAt: exam.scheduledAt,
  kind: exam.kind,
  title: exam.title,
  bodyPart: exam.bodyPart,
  bodyArea: exam.bodyArea,
  requestedBy: exam.requestedBy,
  appointmentId: exam.appointmentId,
  conditionId: exam.conditionId,
  illnessId: exam.illnessId,
  findings: exam.findings,
  summary: exam.summary,
  hasPdf: Boolean(exam.fileName),
  fileName: exam.fileName,
  files: exam.files.map(toHealthFileView),
});

/** As doses tomadas primeiro pela data; as marcadas pela data recomendada. */
const vaccineSortDate = (vaccine: Vaccine) =>
  (vaccine.date ?? vaccine.dueDate ?? vaccine.createdAt).getTime();

/**
 * O histórico médico: consultas, vacinas, exames (o PDF pode ser lido pelo
 * Claude), episódios de doença, graduações (óculos e lentes) e as lentes de
 * contacto em uso. O que vem aí sai daqui para a página e para os lembretes.
 */
@Injectable()
export class MedicalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiCredentials: AiCredentialService,
    private readonly calendar: HealthCalendarService,
    private readonly files: HealthFilesService,
  ) {}

  async medical(userId: string) {
    const [appointments, vaccines, exams, illnesses, vision, lenses] =
      await Promise.all([
        this.prisma.medicalAppointment.findMany({
          where: { userId },
          orderBy: { at: 'desc' },
        }),
        this.prisma.vaccine.findMany({
          where: { userId },
          include: { files: { orderBy: { createdAt: 'asc' } } },
        }),
        this.prisma.medicalExam.findMany({
          where: { userId },
          orderBy: [{ date: 'desc' }, { scheduledAt: 'desc' }],
          select: EXAM_SELECT,
        }),
        this.prisma.illnessEpisode.findMany({
          where: { userId },
          orderBy: { startDate: 'desc' },
          include: { files: { orderBy: { createdAt: 'asc' } } },
        }),
        this.prisma.visionPrescription.findMany({
          where: { userId },
          orderBy: { date: 'desc' },
        }),
        this.prisma.contactLensCycle.findMany({
          where: { userId },
          orderBy: { startDate: 'desc' },
        }),
      ]);

    return {
      upcoming: healthUpcoming(
        { appointments, vaccines, lenses, exams },
        new Date(),
      ),
      appointments: appointments.map(toAppointmentView),
      vaccines: [...vaccines]
        .sort((a, b) => vaccineSortDate(b) - vaccineSortDate(a))
        .map(toVaccineView),
      exams: exams.map(toExamView),
      illnesses: illnesses.map(toIllnessView),
      vision: vision.map(toVisionView),
      lenses: lenses.map(toLensView),
    };
  }

  /** O que vem aí, para os lembretes (consultas, voltas, reforços e lentes). */
  async upcoming(userId: string, now: Date, aheadDays: number) {
    const [appointments, vaccines, lenses, exams] = await Promise.all([
      this.prisma.medicalAppointment.findMany({ where: { userId } }),
      this.prisma.vaccine.findMany({ where: { userId } }),
      this.prisma.contactLensCycle.findMany({ where: { userId } }),
      this.prisma.medicalExam.findMany({
        where: { userId, status: 'SCHEDULED' },
      }),
    ]);
    return healthUpcoming(
      { appointments, vaccines, lenses, exams },
      now,
      aheadDays,
      0,
    );
  }

  async createAppointment(userId: string, dto: SaveAppointmentDto) {
    const appointment = await this.prisma.medicalAppointment.create({
      data: {
        userId,
        ...this.appointmentData(dto),
        conditionId: (
          await ownedLinks(this.prisma, userId, {
            conditionId: dto.conditionId,
          })
        ).conditionId,
      },
    });
    await this.calendar.sync(userId);
    return toAppointmentView(appointment);
  }

  async updateAppointment(userId: string, id: string, dto: SaveAppointmentDto) {
    await this.findOwned('appointment', userId, id);
    const appointment = await this.prisma.medicalAppointment.update({
      where: { id },
      data: {
        ...this.appointmentData(dto),
        conditionId: (
          await ownedLinks(this.prisma, userId, {
            conditionId: dto.conditionId,
          })
        ).conditionId,
      },
    });
    await this.calendar.sync(userId);
    return toAppointmentView(appointment);
  }

  async createVaccine(userId: string, dto: SaveVaccineDto) {
    const vaccine = await this.prisma.vaccine.create({
      data: { userId, ...this.vaccineData(dto) },
    });
    await this.planNext(userId, vaccine, dto);
    await this.calendar.sync(userId);
    return toVaccineView(vaccine);
  }

  /**
   * Muda uma dose — também "tomei" numa marcada (status TAKEN com a data). Com
   * nextDueDate numa dose tomada, marca a seguinte.
   */
  async updateVaccine(userId: string, id: string, dto: SaveVaccineDto) {
    await this.findOwned('vaccine', userId, id);
    const vaccine = await this.prisma.vaccine.update({
      where: { id },
      data: this.vaccineData(dto),
    });
    await this.planNext(userId, vaccine, dto);
    await this.calendar.sync(userId);
    return toVaccineView(vaccine);
  }

  /** A próxima dose recomendada de uma tomada fica como marcada (uma só por vacina). */
  private async planNext(
    userId: string,
    vaccine: Vaccine,
    dto: SaveVaccineDto,
  ) {
    const dueDate = dateOnly(dto.nextDueDate);
    if (!dueDate || vaccine.status !== 'TAKEN') return;
    if (vaccine.date && dueDate <= vaccine.date) {
      throw new BadRequestException({
        code: 'HEALTH_VACCINE_DATES',
        message: 'A próxima dose tem de ser depois da data da vacina.',
      });
    }
    const planned = await this.prisma.vaccine.findFirst({
      where: {
        userId,
        name: { equals: vaccine.name, mode: 'insensitive' },
        status: 'PLANNED',
      },
    });
    const data = {
      dueDate,
      dueSource: dto.dueSource ?? planned?.dueSource ?? null,
    };
    if (planned)
      await this.prisma.vaccine.update({ where: { id: planned.id }, data });
    else
      await this.prisma.vaccine.create({
        data: { userId, name: vaccine.name, status: 'PLANNED', ...data },
      });
  }

  /** Lê o PDF de um exame e devolve um rascunho para rever. Não guarda nada. */
  async extractExam(
    userId: string,
    file?: { buffer: Buffer; mimetype: string },
  ) {
    this.checkPdf(file);
    const anthropic = await requireAnthropic(this.aiCredentials, userId);
    try {
      return await extractExamReport(anthropic, file!.buffer);
    } catch (error) {
      throw aiFailure(error) ?? error;
    }
  }

  async createExam(userId: string, dto: SaveExamDto) {
    const exam = await this.prisma.medicalExam.create({
      data: {
        userId,
        ...this.examData(dto),
        ...(await ownedLinks(this.prisma, userId, dto)),
      },
      select: EXAM_SELECT,
    });
    if (exam.status === 'SCHEDULED') await this.calendar.sync(userId);
    return toExamView(exam);
  }

  async updateExam(userId: string, id: string, dto: SaveExamDto) {
    await this.findOwned('exam', userId, id);
    const exam = await this.prisma.medicalExam.update({
      where: { id },
      data: {
        ...this.examData(dto),
        ...(await ownedLinks(this.prisma, userId, dto)),
      },
      select: EXAM_SELECT,
    });
    await this.calendar.sync(userId);
    return toExamView(exam);
  }

  async attachExamPdf(
    userId: string,
    id: string,
    file?: { buffer: Buffer; mimetype: string; originalname: string },
  ) {
    await this.findOwned('exam', userId, id);
    this.checkPdf(file);
    await this.prisma.medicalExam.update({
      where: { id },
      data: {
        pdf: new Uint8Array(file!.buffer),
        fileName: file!.originalname.slice(0, 200),
      },
    });
    return { attached: true };
  }

  async examPdf(userId: string, id: string) {
    const exam = await this.prisma.medicalExam.findFirst({
      where: { id, userId },
      select: { pdf: true, fileName: true },
    });
    if (!exam?.pdf) throw new NotFoundException('Este exame não tem PDF');
    return {
      buffer: Buffer.from(exam.pdf),
      fileName: exam.fileName ?? 'exame.pdf',
    };
  }

  async createIllness(userId: string, dto: SaveIllnessDto) {
    const illness = await this.prisma.illnessEpisode.create({
      data: {
        userId,
        ...this.illnessData(dto),
        conditionId: (
          await ownedLinks(this.prisma, userId, {
            conditionId: dto.conditionId,
          })
        ).conditionId,
      },
    });
    return toIllnessView(illness);
  }

  async updateIllness(userId: string, id: string, dto: SaveIllnessDto) {
    await this.findOwned('illness', userId, id);
    const illness = await this.prisma.illnessEpisode.update({
      where: { id },
      data: {
        ...this.illnessData(dto),
        conditionId: (
          await ownedLinks(this.prisma, userId, {
            conditionId: dto.conditionId,
          })
        ).conditionId,
      },
    });
    return toIllnessView(illness);
  }

  async createVision(userId: string, dto: SaveVisionDto) {
    const vision = await this.prisma.visionPrescription.create({
      data: { userId, ...this.visionData(dto) },
    });
    return toVisionView(vision);
  }

  async updateVision(userId: string, id: string, dto: SaveVisionDto) {
    await this.findOwned('vision', userId, id);
    const vision = await this.prisma.visionPrescription.update({
      where: { id },
      data: this.visionData(dto),
    });
    return toVisionView(vision);
  }

  async createLens(userId: string, dto: SaveContactLensDto) {
    const lens = await this.prisma.contactLensCycle.create({
      data: { userId, ...this.lensData(dto) },
    });
    return toLensView(lens);
  }

  async updateLens(userId: string, id: string, dto: SaveContactLensDto) {
    await this.findOwned('lens', userId, id);
    const lens = await this.prisma.contactLensCycle.update({
      where: { id },
      data: this.lensData(dto),
    });
    return toLensView(lens);
  }

  async remove(model: MedicalModel, userId: string, id: string) {
    await this.findOwned(model, userId, id);
    if (model === 'exam' || model === 'vaccine' || model === 'illness')
      await this.files.removeOwned(userId, model, id);
    const where = { id };
    if (model === 'appointment')
      await this.prisma.medicalAppointment.delete({ where });
    if (model === 'vaccine') await this.prisma.vaccine.delete({ where });
    if (model === 'exam') await this.prisma.medicalExam.delete({ where });
    if (model === 'illness') await this.prisma.illnessEpisode.delete({ where });
    if (model === 'vision')
      await this.prisma.visionPrescription.delete({ where });
    if (model === 'lens') await this.prisma.contactLensCycle.delete({ where });
    if (model === 'appointment' || model === 'vaccine' || model === 'exam')
      await this.calendar.sync(userId);
    return { deleted: true };
  }

  private appointmentData(dto: SaveAppointmentDto) {
    return {
      at: new Date(dto.at),
      timeZone: dto.timeZone,
      specialty: dto.specialty,
      doctor: text(dto.doctor),
      place: text(dto.place),
      reason: text(dto.reason),
      notes: text(dto.notes),
      followUpDate: dateOnly(dto.followUpDate),
      durationMin: dto.durationMin ?? null,
    };
  }

  private vaccineData(dto: SaveVaccineDto) {
    const status = dto.status ?? 'TAKEN';
    const date = dateOnly(dto.date);
    const dueDate = dateOnly(dto.dueDate);
    if (status === 'TAKEN' && !date) {
      throw new BadRequestException({
        code: 'HEALTH_VACCINE_DATE',
        message: 'Indica a data em que tomaste a vacina.',
      });
    }
    if (status === 'PLANNED' && !dueDate) {
      throw new BadRequestException({
        code: 'HEALTH_VACCINE_DUE',
        message: 'Indica a data recomendada para a dose.',
      });
    }
    return {
      name: dto.name.trim(),
      status,
      date: status === 'PLANNED' ? null : date,
      dueDate,
      dueSource: dto.dueSource ?? null,
      dose: text(dto.dose),
      lot: text(dto.lot),
      place: text(dto.place),
      administeredBy: text(dto.administeredBy),
      site: dto.site ?? null,
      reaction: text(dto.reaction),
      notes: text(dto.notes),
    };
  }

  private examData(dto: SaveExamDto) {
    const status = dto.status ?? 'DONE';
    const date = dateOnly(dto.date);
    if (status === 'DONE' && !date) {
      throw new BadRequestException({
        code: 'HEALTH_EXAM_DATE',
        message: 'Indica a data em que fizeste o exame.',
      });
    }
    if (status === 'SCHEDULED' && !dto.scheduledAt) {
      throw new BadRequestException({
        code: 'HEALTH_EXAM_SCHEDULED',
        message: 'Indica quando está marcado o exame.',
      });
    }
    return {
      status,
      date,
      scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : null,
      kind: dto.kind,
      title: dto.title.trim(),
      bodyPart: text(dto.bodyPart),
      bodyArea: text(dto.bodyArea),
      requestedBy: text(dto.requestedBy),
      findings: text(dto.findings),
      summary: text(dto.summary),
    };
  }

  private illnessData(dto: SaveIllnessDto) {
    const startDate = dateOnly(dto.startDate)!;
    const endDate = dateOnly(dto.endDate);
    if (endDate && endDate < startDate) {
      throw new BadRequestException({
        code: 'HEALTH_ILLNESS_DATES',
        message: 'O fim é anterior ao início.',
      });
    }
    return {
      name: dto.name.trim(),
      startDate,
      endDate,
      symptoms: text(dto.symptoms),
      medication: text(dto.medication),
      notes: text(dto.notes),
    };
  }

  private visionData(dto: SaveVisionDto) {
    return {
      date: dateOnly(dto.date)!,
      kind: dto.kind,
      rightSphere: dto.rightSphere ?? null,
      rightCylinder: dto.rightCylinder ?? null,
      rightAxis: dto.rightAxis ?? null,
      leftSphere: dto.leftSphere ?? null,
      leftCylinder: dto.leftCylinder ?? null,
      leftAxis: dto.leftAxis ?? null,
      addition: dto.addition ?? null,
      pupillaryMm: dto.pupillaryMm ?? null,
      notes: text(dto.notes),
    };
  }

  private lensData(dto: SaveContactLensDto) {
    return {
      startDate: dateOnly(dto.startDate)!,
      replaceDays: dto.replaceDays,
      brand: text(dto.brand),
      notes: text(dto.notes),
    };
  }

  private checkPdf(file?: { buffer: Buffer; mimetype: string }) {
    if (!file?.buffer?.length || !/pdf/i.test(file.mimetype)) {
      throw new BadRequestException({
        code: 'HEALTH_EXAM_NOT_PDF',
        message: 'Escolhe um ficheiro PDF com o relatório do exame.',
      });
    }
  }

  private async findOwned(model: MedicalModel, userId: string, id: string) {
    const where = { id, userId };
    const select = { id: true };
    const found =
      model === 'appointment'
        ? await this.prisma.medicalAppointment.findFirst({ where, select })
        : model === 'vaccine'
          ? await this.prisma.vaccine.findFirst({ where, select })
          : model === 'exam'
            ? await this.prisma.medicalExam.findFirst({ where, select })
            : model === 'illness'
              ? await this.prisma.illnessEpisode.findFirst({ where, select })
              : model === 'vision'
                ? await this.prisma.visionPrescription.findFirst({
                    where,
                    select,
                  })
                : await this.prisma.contactLensCycle.findFirst({
                    where,
                    select,
                  });
    if (!found) throw new NotFoundException(NOT_FOUND[model]);
  }
}
