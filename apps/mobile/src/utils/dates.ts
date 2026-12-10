import { dateLocale } from '../i18n';

export type DayGroup = 'today' | 'yesterday' | 'week' | 'older';

export const DAY_GROUPS: DayGroup[] = ['today', 'yesterday', 'week', 'older'];

const DAY_MS = 24 * 60 * 60 * 1000;

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

export const dayGroupOf = (iso: string): DayGroup => {
  const diff = startOfDay(new Date()) - startOfDay(new Date(iso));
  if (diff <= 0) return 'today';
  if (diff <= DAY_MS) return 'yesterday';
  if (diff <= 7 * DAY_MS) return 'week';
  return 'older';
};

export const shortTime = (iso: string) =>
  new Date(iso).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });

export const shortDate = (iso: string) => {
  if (dayGroupOf(iso) === 'today') return shortTime(iso);
  return new Date(iso).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' });
};
