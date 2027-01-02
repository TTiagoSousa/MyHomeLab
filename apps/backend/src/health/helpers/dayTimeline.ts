import type {
  Fast,
  HealthDiaryEntry,
  IntakeEntry,
  Meal,
  MedicalAppointment,
  SleepSession,
  VitalReading,
  WaterEntry,
  WeightEntry,
  Workout,
} from 'src/generated/prisma/client/client';

export type DayItemKind =
  | 'SLEEP'
  | 'WEIGHT'
  | 'DOSE'
  | 'INTAKE'
  | 'WATER'
  | 'MEAL'
  | 'WORKOUT'
  | 'DIARY'
  | 'FAST_START'
  | 'FAST_END'
  | 'VITAL'
  | 'APPOINTMENT'
  | 'EXAM'
  | 'VACCINE';

/** Uma linha da linha do tempo do dia; o site escreve o texto pelo `kind`. */
export interface DayItem {
  kind: DayItemKind;
  id: string;
  at: Date | null;
  end: Date | null;
  /** O subtipo: tipo de refeição, de consumo, de treino, de entrada do diário… */
  sub: string | null;
  title: string | null;
  text: string | null;
  value: number | null;
  value2: number | null;
  unit: string | null;
  state: string | null;
  /** Para onde a linha leva (id do treino, do medicamento, do problema…). */
  ref: string | null;
}

interface DayDose {
  medicationId: string;
  name: string;
  doseAmount: number | null;
  doseUnit: string | null;
  scheduledAt: Date;
  state: string;
  takenAt: Date | null;
}

export interface DaySources {
  sleep: SleepSession[];
  weights: WeightEntry[];
  water: WaterEntry[];
  meals: Omit<Meal, 'photo'>[];
  intakes: IntakeEntry[];
  workouts: Workout[];
  diary: (HealthDiaryEntry & {
    condition: { id: string; name: string } | null;
  })[];
  fasts: Fast[];
  vitals: VitalReading[];
  appointments: MedicalAppointment[];
  exams: {
    id: string;
    status: string;
    title: string;
    kind: string;
    scheduledAt: Date | null;
  }[];
  vaccines: { id: string; name: string; dose: string | null }[];
  doses: DayDose[];
  from: Date;
  to: Date;
}

const item = (
  kind: DayItemKind,
  id: string,
  fields: Partial<Omit<DayItem, 'kind' | 'id'>>,
): DayItem => ({
  kind,
  id,
  at: null,
  end: null,
  sub: null,
  title: null,
  text: null,
  value: null,
  value2: null,
  unit: null,
  state: null,
  ref: null,
  ...fields,
});

const within = (at: Date | null, from: Date, to: Date) =>
  Boolean(at && at >= from && at < to);

/**
 * Junta os registos de um dia numa só linha do tempo, por hora; o que não tem
 * hora (vacina tomada, exame feito) fica no fim. A água entra copo a copo (o
 * site agrupa-a) e o diário do tipo DAY fica de fora (é a nota do dia).
 */
export function dayTimeline(sources: DaySources): DayItem[] {
  const { from, to } = sources;
  const items: DayItem[] = [
    ...sources.sleep.map((session) =>
      item('SLEEP', session.id, {
        at: session.asleepAt,
        end: session.wakeAt,
        sub: session.isNap ? 'NAP' : 'NIGHT',
        value: session.asleepMin,
        value2: session.efficiency,
      }),
    ),
    ...sources.weights.map((entry) =>
      item('WEIGHT', entry.id, {
        at: entry.measuredAt,
        value: entry.weightKg,
        value2: entry.bodyFatPct,
      }),
    ),
    ...sources.doses.map((dose) =>
      item('DOSE', `${dose.medicationId}|${dose.scheduledAt.toISOString()}`, {
        at: dose.scheduledAt,
        end: dose.takenAt,
        title: dose.name,
        value: dose.doseAmount,
        unit: dose.doseUnit,
        state: dose.state,
        ref: dose.medicationId,
      }),
    ),
    ...sources.intakes.map((entry) =>
      item('INTAKE', entry.id, {
        at: entry.at,
        sub: entry.kind,
        title: entry.name,
        value: entry.quantity,
        value2: entry.volumeMl,
        unit: entry.unit,
      }),
    ),
    ...sources.water.map((entry) =>
      item('WATER', entry.id, { at: entry.drankAt, value: entry.ml }),
    ),
    ...sources.meals.map((meal) =>
      item('MEAL', meal.id, {
        at: meal.at,
        sub: meal.mealType,
        title: meal.text,
        value: meal.kcal,
      }),
    ),
    ...sources.workouts.map((workout) =>
      item('WORKOUT', workout.id, {
        at: workout.startAt,
        end: workout.endAt,
        sub: workout.typeId,
        title: workout.title,
        value: Math.round(workout.durationSec / 60),
        value2: workout.calories,
        ref: workout.id,
      }),
    ),
    ...sources.diary
      .filter((entry) => entry.kind !== 'DAY')
      .map((entry) =>
        item('DIARY', entry.id, {
          at: entry.at,
          sub: entry.kind,
          title: entry.bodyArea,
          text: entry.text,
          value: entry.intensity,
          unit: entry.condition?.name ?? null,
          ref: entry.condition?.id ?? null,
        }),
      ),
    ...sources.fasts.flatMap((fast) => [
      ...(within(fast.startAt, from, to)
        ? [
            item('FAST_START', fast.id, {
              at: fast.startAt,
              value: fast.targetHours,
            }),
          ]
        : []),
      ...(within(fast.endAt, from, to)
        ? [
            item('FAST_END', fast.id, {
              at: fast.endAt,
              value: Math.round(
                (fast.endAt!.getTime() - fast.startAt.getTime()) / 3_600_000,
              ),
              value2: fast.targetHours,
            }),
          ]
        : []),
    ]),
    ...sources.vitals.map((reading) =>
      item('VITAL', reading.id, {
        at: reading.at,
        sub: reading.kind,
        value: reading.value,
        value2: reading.value2,
        text: reading.context,
      }),
    ),
    ...sources.appointments.map((appointment) =>
      item('APPOINTMENT', appointment.id, {
        at: appointment.at,
        sub: appointment.specialty,
        title: appointment.doctor,
        text: appointment.place,
      }),
    ),
    ...sources.exams.map((exam) =>
      item('EXAM', exam.id, {
        at: exam.status === 'SCHEDULED' ? exam.scheduledAt : null,
        sub: exam.kind,
        title: exam.title,
        state: exam.status,
      }),
    ),
    ...sources.vaccines.map((vaccine) =>
      item('VACCINE', vaccine.id, { title: vaccine.name, text: vaccine.dose }),
    ),
  ];

  return items.sort((a, b) => {
    if (!a.at || !b.at) return a.at ? -1 : b.at ? 1 : 0;
    return a.at.getTime() - b.at.getTime();
  });
}
