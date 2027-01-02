import type { AsNeededToday, DiaryPayload } from "./healthTypes";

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

export interface DayItem {
  kind: DayItemKind;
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

export interface DaySummary {
  sleepMin: number | null;
  steps: number | null;
  activeKcal: number | null;
  bmrKcal: number | null;
  burnedKcal: number | null;
  kcalEaten: number | null;
  waterMl: number;
  waterGoalMl: number;
  dosesTaken: number;
  dosesDue: number;
  dosesPlanned: number;
  workoutMin: number | null;
  workouts: number;
  caffeineMg: number | null;
  alcoholG: number | null;
}

export interface HealthDay {
  day: string;
  today: string;
  summary: DaySummary;
  mood: { mood: number; energy: number; motivation: number; note: string | null } | null;
  note: { id: string; text: string } | null;
  habits: { id: string; name: string; done: boolean }[];
  asNeeded: AsNeededToday[];
  items: DayItem[];
}

export type MonthKind = 'SLEEP' | 'WATER' | 'MEAL' | 'INTAKE' | 'WORKOUT' | 'MOOD' | 'DIARY' | 'WEIGHT' | 'VITAL';

export interface HealthMonth {
  month: string;
  days: Record<string, MonthKind[]>;
}

export type DayDiaryPayload = DiaryPayload;
