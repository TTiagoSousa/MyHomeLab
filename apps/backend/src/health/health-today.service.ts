import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { MedicationDosesService } from './medication-doses.service';
import { WaterService } from './water.service';
import { addDays } from './helpers/addDays';
import { dayOf } from './helpers/dayOf';
import { dayStreak } from './helpers/dayStreak';
import { DayFacts, healthCorrelations } from './helpers/healthCorrelations';
import { healthUpcoming } from './helpers/healthUpcoming';
import { localToday } from './helpers/localToday';
import { DayValue, readiness } from './helpers/readiness';
import { trainingForm } from './helpers/trainingForm';
import type { HeartZoneSeconds } from './helpers/heartZones';
import {
  WHO_INTENSITY_MINUTES,
  intensityMinutes,
} from './helpers/intensityMinutes';

const HISTORY_DAYS = 100;

const sumBy = <T>(
  rows: T[],
  key: (row: T) => string,
  value: (row: T) => number,
) => {
  const totals = new Map<string, number>();
  for (const row of rows)
    totals.set(key(row), (totals.get(key(row)) ?? 0) + value(row));
  return totals;
};

const toSeries = (totals: Map<string, number>): DayValue[] =>
  [...totals].map(([day, value]) => ({ day, value }));

/**
 * A página inicial da Saúde (Hoje): a prontidão, a forma, as metas do dia e da
 * semana, o que falta fazer hoje, o que vem aí, o último treino, as sequências
 * e as correlações simples dos últimos 100 dias.
 */
@Injectable()
export class HealthTodayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly doses: MedicationDosesService,
    private readonly water: WaterService,
  ) {}

  async today(userId: string, now = new Date()) {
    const today = localToday(now);
    const since = new Date(`${addDays(today, -HISTORY_DAYS)}T00:00:00Z`);
    const todayDate = new Date(`${today}T00:00:00Z`);
    const weekStart = addDays(today, -6);
    const inHistory = { userId, day: { gte: since } };

    const [
      settings,
      sleep,
      heart,
      intakes,
      workouts,
      moods,
      pains,
      water,
      activity,
      meals,
      weight,
      lastWorkout,
      appointments,
      vaccines,
      lenses,
      exams,
      doses,
      goal,
    ] = await Promise.all([
      this.prisma.healthSettings.findUnique({ where: { userId } }),
      this.prisma.sleepSession.findMany({
        where: { userId, isNap: false, night: { gte: since } },
        select: { night: true, asleepMin: true, avgHrv: true },
      }),
      this.prisma.heartRateDay.findMany({
        where: { ...inHistory, restingBpm: { not: null } },
        select: { day: true, restingBpm: true },
      }),
      this.prisma.intakeEntry.findMany({
        where: inHistory,
        select: { day: true, caffeineMg: true, alcoholG: true },
      }),
      this.prisma.workout.findMany({
        where: { ...inHistory, parentId: null, hidden: false },
        select: { day: true, durationSec: true, heartZones: true },
      }),
      this.prisma.moodEntry.findMany({
        where: inHistory,
        select: { day: true, mood: true },
      }),
      this.prisma.healthDiaryEntry.findMany({
        where: {
          ...inHistory,
          kind: { in: ['PAIN', 'SYMPTOM'] },
          intensity: { not: null },
        },
        select: { day: true, intensity: true },
      }),
      this.prisma.waterEntry.findMany({
        where: inHistory,
        select: { day: true, ml: true },
      }),
      this.prisma.activityDay.findFirst({
        where: { userId, day: todayDate },
        select: { steps: true },
      }),
      this.prisma.meal.findMany({
        where: { userId, day: todayDate },
        select: { kcal: true, proteinG: true },
      }),
      this.prisma.weightEntry.findFirst({
        where: { userId, weightKg: { not: null } },
        orderBy: { measuredAt: 'desc' },
        select: { weightKg: true, day: true },
      }),
      this.prisma.workout.findFirst({
        where: { userId, parentId: null, hidden: false },
        orderBy: { startAt: 'desc' },
        select: {
          id: true,
          title: true,
          typeId: true,
          day: true,
          durationSec: true,
        },
      }),
      this.prisma.medicalAppointment.findMany({
        where: { userId, at: { gte: since } },
        select: {
          id: true,
          at: true,
          specialty: true,
          doctor: true,
          followUpDate: true,
        },
      }),
      this.prisma.vaccine.findMany({
        where: { userId, status: 'PLANNED' },
        select: { id: true, name: true, status: true, dueDate: true },
      }),
      this.prisma.contactLensCycle.findMany({
        where: { userId },
        orderBy: { startDate: 'desc' },
        take: 1,
        select: { id: true, startDate: true, replaceDays: true },
      }),
      this.prisma.medicalExam.findMany({
        where: { userId, status: 'SCHEDULED' },
        select: { id: true, title: true, status: true, scheduledAt: true },
      }),
      this.doses.today(userId, now),
      this.water.goal(userId),
    ]);

    const day = (date: Date) => dayOf(date)!;
    const sleepByNight = sumBy(
      sleep,
      (row) => day(row.night),
      (row) => row.asleepMin,
    );
    const hrvByNight = new Map(
      sleep
        .filter((row) => row.avgHrv != null)
        .map((row) => [day(row.night), row.avgHrv!]),
    );
    const restingByDay = new Map(
      heart.map((row) => [day(row.day), row.restingBpm!]),
    );
    const workoutByDay = sumBy(
      workouts,
      (row) => day(row.day),
      (row) => row.durationSec / 60,
    );
    const waterByDay = sumBy(
      water,
      (row) => day(row.day),
      (row) => row.ml,
    );
    const caffeineByDay = sumBy(
      intakes,
      (row) => day(row.day),
      (row) => row.caffeineMg ?? 0,
    );
    const alcoholByDay = sumBy(
      intakes,
      (row) => day(row.day),
      (row) => row.alcoholG ?? 0,
    );
    const moodByDay = new Map(moods.map((row) => [day(row.day), row.mood]));
    const painByDay = new Map<string, number>();
    for (const row of pains) {
      const key = day(row.day);
      painByDay.set(key, Math.max(painByDay.get(key) ?? 0, row.intensity!));
    }

    const allDays = new Set([
      ...sleepByNight.keys(),
      ...restingByDay.keys(),
      ...workoutByDay.keys(),
      ...caffeineByDay.keys(),
      ...moodByDay.keys(),
      ...painByDay.keys(),
    ]);
    const facts: DayFacts[] = [...allDays].map((key) => ({
      day: key,
      sleepMin: sleepByNight.get(key),
      restingHr: restingByDay.get(key),
      caffeineMg: caffeineByDay.get(key),
      alcoholG: alcoholByDay.get(key),
      workoutMin:
        workoutByDay.get(key) ?? (sleepByNight.has(key) ? 0 : undefined),
      mood: moodByDay.get(key),
      painMax: painByDay.get(key),
    }));

    const goals =
      (settings?.goals as Record<string, number | null> | null) ?? {};
    const weekMinutes = [...workoutByDay]
      .filter(([key]) => key >= weekStart && key <= today)
      .reduce((sum, [, value]) => sum + value, 0);
    const weekWorkoutRows = workouts.filter((row) => day(row.day) >= weekStart);
    const weekWorkouts = weekWorkoutRows.length;
    const weekIntensity = intensityMinutes(
      weekWorkoutRows.map((row) => row.heartZones as HeartZoneSeconds | null),
    );
    const sum = (values: (number | null)[]) =>
      values.some((value) => value != null)
        ? Math.round(
            values.reduce<number>((total, value) => total + (value ?? 0), 0),
          )
        : null;
    const waterToday = waterByDay.get(today) ?? 0;
    const dueDoses = doses.doses.filter(
      (dose) => dose.state === 'DUE' || dose.state === 'MISSED',
    );
    const upcoming = healthUpcoming(
      {
        appointments: appointments.filter(
          (row) => row.at >= now || row.followUpDate,
        ),
        vaccines,
        lenses,
        exams,
      },
      now,
      60,
      14,
    );

    return {
      day: today,
      readiness: readiness(
        toSeries(sleepByNight),
        toSeries(hrvByNight),
        toSeries(restingByDay),
        today,
      ),
      form: trainingForm(toSeries(workoutByDay), today),
      goals: {
        steps: { goal: goals.steps ?? null, value: activity?.steps ?? null },
        sleepMin: {
          goal: goals.sleepMin ?? null,
          value: sleepByNight.get(today) ?? null,
        },
        waterMl: { goal: goal.ml, value: waterToday },
        exerciseMinWeek: {
          goal: goals.exerciseMinWeek ?? null,
          value: Math.round(weekMinutes),
        },
        workoutsWeek: { goal: goals.workoutsWeek ?? null, value: weekWorkouts },
        intensityMinWeek: { goal: WHO_INTENSITY_MINUTES, value: weekIntensity },
        weightKg: {
          goal: goals.weightKg ?? null,
          value: weight?.weightKg ?? null,
        },
        kcal: {
          goal: goals.kcal ?? null,
          value: sum(meals.map((meal) => meal.kcal)),
        },
        proteinG: {
          goal: goals.proteinG ?? null,
          value: sum(meals.map((meal) => meal.proteinG)),
        },
      },
      todo: {
        dosesDue: dueDoses.map((dose) => ({
          medicationId: dose.medicationId,
          name: dose.name,
          scheduledAt: dose.scheduledAt,
          state: dose.state,
        })),
        waterLeftMl: Math.max(0, goal.ml - waterToday),
        moodLogged: moodByDay.has(today),
        lowStock: doses.lowStock,
      },
      upcoming: upcoming.slice(0, 3),
      lastWorkout: lastWorkout
        ? {
            id: lastWorkout.id,
            title: lastWorkout.title,
            typeId: lastWorkout.typeId,
            day: day(lastWorkout.day),
            minutes: Math.round(lastWorkout.durationSec / 60),
          }
        : null,
      streaks: {
        water: dayStreak(
          new Set(
            [...waterByDay]
              .filter(([, ml]) => ml >= goal.ml)
              .map(([key]) => key),
          ),
          today,
        ),
        mood: dayStreak(new Set(moodByDay.keys()), today),
      },
      correlations: healthCorrelations(facts),
    };
  }
}
