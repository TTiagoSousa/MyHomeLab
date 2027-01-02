import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { MedicationDosesService } from './medication-doses.service';
import { WaterService } from './water.service';
import { addDays } from './helpers/addDays';
import { dayOf } from './helpers/dayOf';
import { lisbonInstant } from './helpers/medicationSchedule';
import { localToday } from './helpers/localToday';
import { DayItem, dayTimeline } from './helpers/dayTimeline';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;

/** Os tipos que marcam um dia no calendário do mês. */
export const MONTH_KINDS = [
  'SLEEP',
  'WATER',
  'MEAL',
  'INTAKE',
  'WORKOUT',
  'MOOD',
  'DIARY',
  'WEIGHT',
  'VITAL',
] as const;

/**
 * A página Dia: tudo o que aconteceu num dia (hora de Portugal) numa linha do
 * tempo — sono, pesagem, tomas, consumos, água, refeições, treinos, humor,
 * diário, jejum, sinais vitais, consultas e exames — com o resumo em números.
 * E o calendário do mês, com os tipos registados em cada dia.
 */
@Injectable()
export class HealthDayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly doses: MedicationDosesService,
    private readonly water: WaterService,
  ) {}

  async day(userId: string, day: string, now = new Date()) {
    if (!DAY.test(day)) throw new BadRequestException('Dia inválido');
    const date = new Date(`${day}T00:00:00Z`);
    const from = lisbonInstant(day, '00:00');
    const to = lisbonInstant(addDays(day, 1), '00:00');
    const byDay = { userId, day: date };

    const [
      sleep,
      weights,
      water,
      meals,
      intakes,
      workouts,
      mood,
      diary,
      fasts,
      vitals,
      activity,
      appointments,
      exams,
      vaccines,
      habits,
      doses,
      goal,
    ] = await Promise.all([
      this.prisma.sleepSession.findMany({
        where: { userId, night: date },
        orderBy: { asleepAt: 'asc' },
      }),
      this.prisma.weightEntry.findMany({
        where: byDay,
        orderBy: { measuredAt: 'asc' },
      }),
      this.prisma.waterEntry.findMany({
        where: byDay,
        orderBy: { drankAt: 'asc' },
      }),
      this.prisma.meal.findMany({
        where: byDay,
        orderBy: { at: 'asc' },
        omit: { photo: true },
      }),
      this.prisma.intakeEntry.findMany({
        where: byDay,
        orderBy: { at: 'asc' },
      }),
      this.prisma.workout.findMany({
        where: { ...byDay, parentId: null },
        orderBy: { startAt: 'asc' },
      }),
      this.prisma.moodEntry.findUnique({
        where: { userId_day: { userId, day: date } },
      }),
      this.prisma.healthDiaryEntry.findMany({
        where: byDay,
        orderBy: { at: 'asc' },
        include: { condition: { select: { id: true, name: true } } },
      }),
      this.prisma.fast.findMany({
        where: {
          userId,
          startAt: { lt: to },
          OR: [{ endAt: null }, { endAt: { gte: from } }],
        },
      }),
      this.prisma.vitalReading.findMany({
        where: byDay,
        orderBy: { at: 'asc' },
      }),
      this.prisma.activityDay.findFirst({ where: byDay }),
      this.prisma.medicalAppointment.findMany({
        where: { userId, at: { gte: from, lt: to } },
        orderBy: { at: 'asc' },
      }),
      this.prisma.medicalExam.findMany({
        where: {
          userId,
          OR: [
            { status: 'SCHEDULED', scheduledAt: { gte: from, lt: to } },
            { status: 'DONE', date },
          ],
        },
        select: {
          id: true,
          status: true,
          title: true,
          kind: true,
          scheduledAt: true,
        },
      }),
      this.prisma.vaccine.findMany({
        where: { userId, status: 'TAKEN', date },
        select: { id: true, name: true, dose: true },
      }),
      this.prisma.habit.findMany({
        where: { userId, archived: false },
        orderBy: { position: 'asc' },
        select: {
          id: true,
          name: true,
          checks: { where: { day: date }, select: { id: true } },
        },
      }),
      this.doses.today(userId, now, day),
      this.water.goal(userId),
    ]);

    const items: DayItem[] = dayTimeline({
      sleep,
      weights,
      meals,
      intakes,
      workouts,
      diary,
      fasts,
      vitals,
      appointments,
      exams,
      vaccines,
      doses: doses.doses,
      water,
      from,
      to,
    });

    const waterMl = water.reduce((sum, entry) => sum + entry.ml, 0);
    const mainSleep = sleep.filter((session) => !session.isNap);
    const dayNote = diary.find((entry) => entry.kind === 'DAY') ?? null;
    const dueDoses = doses.doses.filter((dose) => dose.state !== 'PENDING');

    // O metabolismo basal da última pesagem até esse dia (a balança não pesa todos os dias).
    const basal = await this.prisma.weightEntry.findFirst({
      where: { userId, bmrKcal: { not: null }, day: { lte: date } },
      orderBy: { measuredAt: 'desc' },
      select: { bmrKcal: true },
    });
    const bmrKcal = basal?.bmrKcal != null ? Math.round(basal.bmrKcal) : null;

    return {
      day,
      today: localToday(now),
      summary: {
        sleepMin: mainSleep.length
          ? mainSleep.reduce((sum, session) => sum + session.asleepMin, 0)
          : null,
        steps: activity?.steps ?? null,
        activeKcal: activity?.calories ?? null,
        bmrKcal,
        burnedKcal:
          bmrKcal != null ? bmrKcal + (activity?.calories ?? 0) : null,
        kcalEaten: meals.some((meal) => meal.kcal != null)
          ? meals.reduce((sum, meal) => sum + (meal.kcal ?? 0), 0)
          : null,
        waterMl,
        waterGoalMl: goal.ml,
        dosesTaken: doses.doses.filter((dose) => dose.state === 'TAKEN').length,
        dosesDue: dueDoses.length,
        dosesPlanned: doses.doses.length,
        workoutMin: workouts.length
          ? Math.round(
              workouts.reduce((sum, workout) => sum + workout.durationSec, 0) /
                60,
            )
          : null,
        workouts: workouts.length,
        caffeineMg: intakes.some((entry) => entry.caffeineMg != null)
          ? Math.round(
              intakes.reduce((sum, entry) => sum + (entry.caffeineMg ?? 0), 0),
            )
          : null,
        alcoholG: intakes.some((entry) => entry.alcoholG != null)
          ? Math.round(
              intakes.reduce((sum, entry) => sum + (entry.alcoholG ?? 0), 0),
            )
          : null,
      },
      mood: mood
        ? {
            mood: mood.mood,
            energy: mood.energy,
            motivation: mood.motivation,
            note: mood.note,
          }
        : null,
      note: dayNote ? { id: dayNote.id, text: dayNote.text ?? '' } : null,
      habits: habits.map((habit) => ({
        id: habit.id,
        name: habit.name,
        done: habit.checks.length > 0,
      })),
      asNeeded: doses.asNeeded,
      items,
    };
  }

  /** O mês: em cada dia, os tipos com registos (para os pontos do calendário). */
  async month(userId: string, month: string) {
    if (!MONTH.test(month)) throw new BadRequestException('Mês inválido');
    const start = new Date(`${month}-01T00:00:00Z`);
    const end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + 1);
    const range = { gte: start, lt: end };
    const where = { userId, day: range };
    const distinctDays = { day: true } as const;

    const [
      sleep,
      water,
      meals,
      intakes,
      workouts,
      mood,
      diary,
      weights,
      vitals,
    ] = await Promise.all([
      this.prisma.sleepSession.findMany({
        where: { userId, night: range },
        select: { night: true },
        distinct: ['night'],
      }),
      this.prisma.waterEntry.findMany({
        where,
        select: distinctDays,
        distinct: ['day'],
      }),
      this.prisma.meal.findMany({
        where,
        select: distinctDays,
        distinct: ['day'],
      }),
      this.prisma.intakeEntry.findMany({
        where,
        select: distinctDays,
        distinct: ['day'],
      }),
      this.prisma.workout.findMany({
        where,
        select: distinctDays,
        distinct: ['day'],
      }),
      this.prisma.moodEntry.findMany({ where, select: distinctDays }),
      this.prisma.healthDiaryEntry.findMany({
        where,
        select: distinctDays,
        distinct: ['day'],
      }),
      this.prisma.weightEntry.findMany({
        where,
        select: distinctDays,
        distinct: ['day'],
      }),
      this.prisma.vitalReading.findMany({
        where,
        select: distinctDays,
        distinct: ['day'],
      }),
    ]);

    const days: Record<string, string[]> = {};
    const mark = (kind: (typeof MONTH_KINDS)[number], list: (Date | null)[]) =>
      list.forEach((value) => {
        const key = dayOf(value);
        if (key) (days[key] ??= []).push(kind);
      });
    mark(
      'SLEEP',
      sleep.map((row) => row.night),
    );
    mark(
      'WATER',
      water.map((row) => row.day),
    );
    mark(
      'MEAL',
      meals.map((row) => row.day),
    );
    mark(
      'INTAKE',
      intakes.map((row) => row.day),
    );
    mark(
      'WORKOUT',
      workouts.map((row) => row.day),
    );
    mark(
      'MOOD',
      mood.map((row) => row.day),
    );
    mark(
      'DIARY',
      diary.map((row) => row.day),
    );
    mark(
      'WEIGHT',
      weights.map((row) => row.day),
    );
    mark(
      'VITAL',
      vitals.map((row) => row.day),
    );
    return { month, days };
  }
}
