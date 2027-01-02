import type { UpcomingItem } from "./medicalTypes";

export interface ReadinessSignal {
  key: 'SLEEP' | 'HRV' | 'RESTING_HR';
  value: number;
  baseline: number;
  level: 'GOOD' | 'OK' | 'LOW';
}

export interface GoalProgress {
  goal: number | null;
  value: number | null;
}

export type GoalKey = 'steps' | 'sleepMin' | 'waterMl' | 'exerciseMinWeek' | 'workoutsWeek' | 'intensityMinWeek' | 'weightKg' | 'kcal' | 'proteinG';

export type CorrelationKey = 'CAFFEINE_SLEEP' | 'ALCOHOL_SLEEP' | 'ALCOHOL_RESTING_HR' | 'WORKOUT_MOOD' | 'SHORT_SLEEP_PAIN';

export interface Correlation {
  key: CorrelationKey;
  withValue: number;
  withoutValue: number;
  withDays: number;
  withoutDays: number;
  difference: number;
}

export interface HealthToday {
  day: string;
  readiness: { day: string; verdict: 'GOOD' | 'EASY' | 'REST'; signals: ReadinessSignal[] } | null;
  form: { acuteMin: number; chronicMin: number; ratio: number; advice: 'BUILD' | 'KEEP' | 'REST' } | null;
  goals: Record<GoalKey, GoalProgress>;
  todo: {
    dosesDue: { medicationId: string; name: string; scheduledAt: string; state: string }[];
    waterLeftMl: number;
    moodLogged: boolean;
    lowStock: { medicationId: string; name: string; daysLeft: number | null }[];
  };
  upcoming: UpcomingItem[];
  lastWorkout: { id: string; title: string | null; typeId: string; day: string; minutes: number } | null;
  streaks: { water: number; mood: number };
  correlations: Correlation[];
}
