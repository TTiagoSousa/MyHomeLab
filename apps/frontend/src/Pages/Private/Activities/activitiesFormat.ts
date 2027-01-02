import type { TFunction } from 'i18next';
import { dateLocale } from '../../../i18n';
import type { ActivitySession, GoalPeriod, GoalUnit, HealthSeriesKey } from '../../../Hooks/Activities/activityTypes';
import { formatDay } from '../Health/Shared/healthFormat';

export const GOAL_PERIODS: GoalPeriod[] = ['DAY', 'WEEK', 'MONTH'];
export const GOAL_UNITS: GoalUnit[] = ['MINUTES', 'TIMES'];
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];
export const CATEGORY_COLORS = ['#6b93ff', '#34d399', '#f59e0b', '#f87171', '#a78bfa', '#22d3ee', '#f472b6', '#94a3b8'];
export const SERIES_COLORS: Record<HealthSeriesKey, [string, string]> = {
  heart: ['--health-red', '#f87171'],
  stress: ['--health-amber', '#f59e0b'],
  hrv: ['--health-blue', '#60a5fa'],
  oxygen: ['--health-mint', '#34d399'],
};

export const formatMinutes = (minutes: number) => {
  const total = Math.round(minutes);
  if (total < 60) return `${total} min`;
  const rest = total % 60;
  return rest ? `${Math.floor(total / 60)}h ${String(rest).padStart(2, '0')}m` : `${Math.floor(total / 60)}h`;
};

export const goalAmount = (t: TFunction, unit: GoalUnit, value: number) =>
  unit === 'TIMES' ? t('activities:units.times', { count: value }) : formatMinutes(value);

export const clockOf = (iso: string) =>
  new Date(iso).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });

export const shiftDay = (day: string, days: number) => {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

export const dayLabel = (t: TFunction, day: string, today: string) => {
  if (day === today) return t('activities:when.today');
  if (day === shiftDay(today, -1)) return t('activities:when.yesterday');
  return formatDay(day, true);
};

export const sessionRange = (session: ActivitySession, mode: string) =>
  mode === 'DURATION' || !session.endAt ? clockOf(session.startAt) : `${clockOf(session.startAt)}–${clockOf(session.endAt)}`;

export const daysLeft = (end: string, today: string) =>
  Math.round((Date.parse(`${end}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000) + 1;

export const formatElapsed = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${hours ? `${hours}:` : ''}${pad(minutes)}:${pad(seconds % 60)}`;
};

export const cssColor = (name: string, fallback: string) =>
  getComputedStyle(document.body).getPropertyValue(name).trim() || fallback;
