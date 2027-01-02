import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { Medication, MedicationDose } from 'src/generated/prisma/client/client';
import { SaveMedicationDoseDto } from './dto/save-medication-dose.dto';
import { scheduledDoses } from './helpers/medicationSchedule';
import { stockDaysLeft, stockIsLow } from './helpers/medicationStock';
import { localToday } from './helpers/localToday';
import { addDays } from './helpers/addDays';

/** Uma toma marcada sem registo passa a falhada uma hora depois da hora. */
const MISSED_AFTER_MS = 60 * 60 * 1000;

export type DoseState = 'TAKEN' | 'SKIPPED' | 'MISSED' | 'DUE' | 'PENDING';

const isActive = (medication: Medication, day: string) => {
  const start = medication.startDate?.toISOString().slice(0, 10);
  const end = medication.endDate?.toISOString().slice(0, 10);
  return (!start || start <= day) && (!end || end >= day);
};

const stateOf = (
  at: Date,
  record: MedicationDose | undefined,
  now: Date,
): DoseState => {
  if (record) return record.status as DoseState;
  if (at.getTime() > now.getTime()) return 'PENDING';
  return now.getTime() - at.getTime() > MISSED_AFTER_MS ? 'MISSED' : 'DUE';
};

const doseView = (dose: MedicationDose) => ({
  id: dose.id,
  medicationId: dose.medicationId,
  scheduledAt: dose.scheduledAt,
  takenAt: dose.takenAt,
  status: dose.status,
  note: dose.note,
});

/**
 * As tomas dos medicamentos: o que há para tomar hoje, registar "tomei" ou
 * "saltei" (com o stock a descontar), o histórico com a adesão e repor o stock.
 */
@Injectable()
export class MedicationDosesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * O dia de hoje: as tomas marcadas (com o estado), os SOS (quantas hoje e o
   * máximo) e os medicamentos com o stock a acabar. Com `day`, o mesmo para
   * outro dia (a página Dia).
   */
  async today(userId: string, now = new Date(), day = localToday(now)) {
    const medications = (
      await this.prisma.medication.findMany({ where: { userId } })
    ).filter((medication) => isActive(medication, day));
    const planned = scheduledDoses(medications, day, day);
    const dayStart = new Date(`${addDays(day, -1)}T12:00:00Z`);
    const records = await this.prisma.medicationDose.findMany({
      where: {
        userId,
        OR: [
          { scheduledAt: { in: planned.map((dose) => dose.at) } },
          {
            scheduledAt: null,
            createdAt: {
              gte: dayStart,
              lt: new Date(`${addDays(day, 2)}T00:00:00Z`),
            },
          },
        ],
      },
    });
    const byKey = new Map(
      records
        .filter((record) => record.scheduledAt)
        .map((record) => [
          `${record.medicationId}|${record.scheduledAt!.toISOString()}`,
          record,
        ]),
    );
    const nameOf = new Map(medications.map((item) => [item.id, item]));
    const sosToday = (id: string) =>
      records.filter(
        (record) =>
          record.medicationId === id &&
          !record.scheduledAt &&
          record.takenAt &&
          localToday(record.takenAt) === day,
      );

    return {
      day,
      doses: planned.map((dose) => {
        const record = byKey.get(
          `${dose.medicationId}|${dose.at.toISOString()}`,
        );
        const medication = nameOf.get(dose.medicationId)!;
        return {
          medicationId: dose.medicationId,
          name: medication.name,
          doseAmount: medication.doseAmount,
          doseUnit: medication.doseUnit,
          time: dose.time,
          scheduledAt: dose.at,
          state: stateOf(dose.at, record, now),
          doseId: record?.id ?? null,
          takenAt: record?.takenAt ?? null,
        };
      }),
      asNeeded: medications
        .filter((medication) => medication.asNeeded)
        .map((medication) => {
          const taken = sosToday(medication.id);
          return {
            medicationId: medication.id,
            name: medication.name,
            doseAmount: medication.doseAmount,
            doseUnit: medication.doseUnit,
            maxPerDay: medication.maxPerDay,
            takenToday: taken.length,
            lastTakenAt:
              taken
                .map((record) => record.takenAt!)
                .sort((a, b) => b.getTime() - a.getTime())[0] ?? null,
            lastDoseId:
              [...taken].sort(
                (a, b) => b.takenAt!.getTime() - a.takenAt!.getTime(),
              )[0]?.id ?? null,
          };
        }),
      lowStock: medications
        .filter((medication) => stockIsLow(medication))
        .map((medication) => ({
          medicationId: medication.id,
          name: medication.name,
          stockUnits: medication.stockUnits,
          daysLeft: stockDaysLeft(medication),
        })),
      adherence: await this.weekAdherence(userId, medications, now),
    };
  }

  /**
   * A adesão dos últimos 7 dias de cada medicamento com horas marcadas (% das
   * tomas que passaram e se fizeram). Só conta a partir do primeiro registo:
   * antes disso não se registavam as tomas, não é que falhassem.
   */
  private async weekAdherence(
    userId: string,
    medications: Medication[],
    now: Date,
  ) {
    const today = localToday(now);
    const from = addDays(today, -6);
    const scheduled = medications.filter(
      (medication) => !medication.asNeeded && medication.times.length,
    );
    const result: Record<string, number | null> = {};
    if (!scheduled.length) return result;
    const [firsts, records] = await Promise.all([
      this.prisma.medicationDose.groupBy({
        by: ['medicationId'],
        where: {
          userId,
          medicationId: { in: scheduled.map((item) => item.id) },
        },
        _min: { createdAt: true },
      }),
      this.prisma.medicationDose.findMany({
        where: {
          userId,
          medicationId: { in: scheduled.map((item) => item.id) },
          scheduledAt: { gte: new Date(`${addDays(from, -1)}T00:00:00Z`) },
        },
      }),
    ]);
    const firstOf = new Map(
      firsts.map((item) => [item.medicationId, item._min.createdAt]),
    );
    const byKey = new Map(
      records.map((record) => [
        `${record.medicationId}|${record.scheduledAt!.toISOString()}`,
        record,
      ]),
    );
    for (const medication of scheduled) {
      const first = firstOf.get(medication.id);
      if (!first) {
        result[medication.id] = null;
        continue;
      }
      const since = localToday(first) > from ? localToday(first) : from;
      let taken = 0;
      let counted = 0;
      for (const dose of scheduledDoses([medication], since, today)) {
        const state = stateOf(
          dose.at,
          byKey.get(`${medication.id}|${dose.at.toISOString()}`),
          now,
        );
        if (state === 'DUE' || state === 'PENDING') continue;
        counted++;
        if (state === 'TAKEN') taken++;
      }
      result[medication.id] = counted
        ? Math.round((taken / counted) * 100)
        : null;
    }
    return result;
  }

  /**
   * Regista uma toma: com scheduledAt é a toma marcada dessa hora (se já havia
   * registo, muda-o); sem ele é um SOS. O stock desconta as tomas feitas (e
   * devolve se uma feita passar a saltada).
   */
  async record(
    userId: string,
    medicationId: string,
    dto: SaveMedicationDoseDto,
  ) {
    const medication = await this.findMedication(userId, medicationId);
    const scheduledAt = dto.scheduledAt ? new Date(dto.scheduledAt) : null;
    const takenAt =
      dto.status === 'TAKEN'
        ? dto.takenAt
          ? new Date(dto.takenAt)
          : new Date()
        : null;
    if (takenAt && takenAt.getTime() > Date.now() + 5 * 60_000) {
      throw new BadRequestException({
        code: 'HEALTH_DOSE_FUTURE',
        message: 'Não se regista uma toma no futuro.',
      });
    }
    const previous = scheduledAt
      ? await this.prisma.medicationDose.findUnique({
          where: { medicationId_scheduledAt: { medicationId, scheduledAt } },
        })
      : null;
    const data = {
      status: dto.status,
      takenAt,
      note: dto.note?.trim() || null,
    };
    const dose = previous
      ? await this.prisma.medicationDose.update({
          where: { id: previous.id },
          data,
        })
      : await this.prisma.medicationDose.create({
          data: { userId, medicationId, scheduledAt, ...data },
        });
    const was = previous?.status === 'TAKEN' ? 1 : 0;
    const is = dose.status === 'TAKEN' ? 1 : 0;
    await this.moveStock(medication, (was - is) * medication.unitsPerDose);

    const overLimit =
      !scheduledAt &&
      medication.maxPerDay != null &&
      dose.status === 'TAKEN' &&
      (await this.sosCountToday(userId, medicationId)) > medication.maxPerDay;
    return { dose: doseView(dose), overLimit };
  }

  /** Apaga o registo de uma toma (desfazer); devolve ao stock se tinha sido feita. */
  async undo(userId: string, doseId: string) {
    const dose = await this.prisma.medicationDose.findFirst({
      where: { id: doseId, userId },
      include: { medication: true },
    });
    if (!dose) throw new NotFoundException('Toma não encontrada');
    await this.prisma.medicationDose.delete({ where: { id: doseId } });
    if (dose.status === 'TAKEN')
      await this.moveStock(dose.medication, dose.medication.unitsPerDose);
    return { deleted: true };
  }

  /**
   * O histórico de um medicamento nos últimos `days` dias e a adesão: das
   * tomas marcadas que já passaram, quantas se fizeram, saltaram ou falharam.
   */
  async history(userId: string, medicationId: string, days: number) {
    const medication = await this.findMedication(userId, medicationId);
    const now = new Date();
    const today = localToday(now);
    const from = addDays(today, -(days - 1));
    // antes do primeiro registo não se registavam as tomas: não contam como falhadas
    const first = await this.prisma.medicationDose.findFirst({
      where: { medicationId },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    });
    const since =
      first && localToday(first.createdAt) > from
        ? localToday(first.createdAt)
        : from;
    const planned = first
      ? scheduledDoses([medication], since, today).filter(
          (dose) => dose.at.getTime() <= now.getTime(),
        )
      : [];
    const records = await this.prisma.medicationDose.findMany({
      where: {
        medicationId,
        OR: [
          { scheduledAt: { gte: new Date(`${from}T00:00:00Z`) } },
          {
            scheduledAt: null,
            takenAt: { gte: new Date(`${from}T00:00:00Z`) },
          },
        ],
      },
      orderBy: [{ scheduledAt: 'desc' }, { takenAt: 'desc' }],
    });
    const byAt = new Map(
      records
        .filter((record) => record.scheduledAt)
        .map((record) => [record.scheduledAt!.toISOString(), record]),
    );
    let taken = 0;
    let skipped = 0;
    let missed = 0;
    for (const dose of planned) {
      const state = stateOf(dose.at, byAt.get(dose.at.toISOString()), now);
      if (state === 'TAKEN') taken++;
      else if (state === 'SKIPPED') skipped++;
      else if (state === 'MISSED') missed++;
    }
    const counted = taken + skipped + missed;
    return {
      days,
      planned: counted,
      taken,
      skipped,
      missed,
      adherence: counted ? Math.round((taken / counted) * 100) : null,
      asNeededTaken: records.filter(
        (record) => !record.scheduledAt && record.status === 'TAKEN',
      ).length,
      doses: records.map(doseView),
    };
  }

  /** Comprei mais: soma unidades ao stock (começa a contar se ainda não contava). */
  async restock(userId: string, medicationId: string, units: number) {
    const medication = await this.findMedication(userId, medicationId);
    const updated = await this.prisma.medication.update({
      where: { id: medicationId },
      data: { stockUnits: (medication.stockUnits ?? 0) + units },
    });
    return {
      stockUnits: updated.stockUnits,
      stockDaysLeft: stockDaysLeft(updated),
    };
  }

  private async moveStock(medication: Medication, units: number) {
    if (medication.stockUnits == null || !units) return;
    await this.prisma.medication.update({
      where: { id: medication.id },
      data: { stockUnits: Math.max(0, medication.stockUnits + units) },
    });
  }

  private async sosCountToday(userId: string, medicationId: string) {
    const day = localToday();
    const records = await this.prisma.medicationDose.findMany({
      where: {
        userId,
        medicationId,
        scheduledAt: null,
        status: 'TAKEN',
        takenAt: { gte: new Date(`${addDays(day, -1)}T12:00:00Z`) },
      },
      select: { takenAt: true },
    });
    return records.filter((record) => localToday(record.takenAt!) === day)
      .length;
  }

  private async findMedication(userId: string, id: string) {
    const medication = await this.prisma.medication.findFirst({
      where: { id, userId },
    });
    if (!medication) throw new NotFoundException('Medicamento não encontrado');
    return medication;
  }
}
