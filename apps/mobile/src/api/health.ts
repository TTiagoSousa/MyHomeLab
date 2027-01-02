import { request } from './client';

export type HealthDayKind =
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

export interface HealthDayItem {
  kind: HealthDayKind;
  id: string;
  at: string | null;
  end: string | null;
  sub: string | null;
  title: string | null;
  text: string | null;
  value: number | null;
  value2: number | null;
  unit: string | null;
  state: string | null;
  ref: string | null;
}

export interface HealthDay {
  day: string;
  today: string;
  summary: {
    sleepMin: number | null;
    steps: number | null;
    waterMl: number;
    waterGoalMl: number;
    dosesTaken: number;
    dosesPlanned: number;
    workoutMin: number | null;
    kcalEaten: number | null;
  };
  note: { id: string; text: string } | null;
  items: HealthDayItem[];
}

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export const healthDay = (day: string) => request<HealthDay>('GET', `/health/day/${day}`);

export const addWater = (ml: number, drankAt: Date) =>
  request<{ id: string }>('POST', '/health/water', { ml, drankAt: drankAt.toISOString(), timeZone: zone() });

export const recordDose = (medicationId: string, status: 'TAKEN' | 'SKIPPED', scheduledAt: string) =>
  request<unknown>('POST', `/health/medications/${medicationId}/doses`, { status, scheduledAt });
