import { dateLocale } from '../../../i18n';
import type { CalendarEvent } from '../../../Hooks/Calendar/calendarTypes';
import { addDays, localDayKey, todayKey } from '../Todos/todoDates';

export { addDays, localDayKey, todayKey };

export const CALENDAR_VIEWS = ['month', 'week', 'day', 'list'] as const;

export type CalendarView = (typeof CALENDAR_VIEWS)[number];

export const LIST_DAYS = 60;

export const HOUR_HEIGHT = 44;

const pad = (value: number) => String(value).padStart(2, '0');

export const dayDate = (dayKey: string) => {
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(year, month - 1, day);
};

export const dayStartIso = (dayKey: string) => dayDate(dayKey).toISOString();

export const weekStart = (dayKey: string) => {
  const date = dayDate(dayKey);
  return addDays(dayKey, -((date.getDay() + 6) % 7));
};

export const monthStart = (dayKey: string) => `${dayKey.slice(0, 7)}-01`;

export const addMonths = (dayKey: string, months: number) => {
  const date = dayDate(monthStart(dayKey));
  return localDayKey(new Date(date.getFullYear(), date.getMonth() + months, 1));
};

export const daysBetween = (from: string, count: number) => Array.from({ length: count }, (_, index) => addDays(from, index));

export const viewRange = (view: CalendarView, anchor: string) => {
  if (view === 'month') {
    const from = weekStart(monthStart(anchor));
    return { from, days: 42 };
  }
  if (view === 'week') return { from: weekStart(anchor), days: 7 };
  if (view === 'day') return { from: anchor, days: 1 };
  return { from: anchor, days: LIST_DAYS };
};

export const shiftAnchor = (view: CalendarView, anchor: string, step: number) => {
  if (view === 'month') return addMonths(anchor, step);
  if (view === 'week') return addDays(anchor, step * 7);
  if (view === 'day') return addDays(anchor, step);
  return addDays(anchor, step * LIST_DAYS);
};

export const firstDayKey = (event: Pick<CalendarEvent, 'occurrenceStart' | 'allDay'>) =>
  event.allDay ? event.occurrenceStart.slice(0, 10) : localDayKey(new Date(event.occurrenceStart));

export const lastDayKey = (event: Pick<CalendarEvent, 'occurrenceStart' | 'occurrenceEnd' | 'allDay'>) => {
  const first = firstDayKey(event);
  const last = event.allDay
    ? addDays(event.occurrenceEnd.slice(0, 10), -1)
    : localDayKey(new Date(Math.max(new Date(event.occurrenceStart).getTime(), new Date(event.occurrenceEnd).getTime() - 1)));
  return last < first ? first : last;
};

export const occursOn = (event: CalendarEvent, dayKey: string) => firstDayKey(event) <= dayKey && dayKey <= lastDayKey(event);

export const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });

export const timeInput = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

export const hourLabel = (hour: number) => new Date(2024, 0, 1, hour).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });

export const weekdayNames = (style: 'short' | 'long' | 'narrow' = 'short') =>
  daysBetween('2024-01-01', 7).map((key) => dayDate(key).toLocaleDateString(dateLocale(), { weekday: style }));

export const formatDayLong = (dayKey: string) =>
  dayDate(dayKey).toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' });

export const formatAllDayRange = (event: CalendarEvent) => {
  const first = firstDayKey(event);
  const last = lastDayKey(event);
  const day = (key: string) => dayDate(key).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' });
  return first === last ? day(first) : `${day(first)} – ${day(last)}`;
};

export const periodTitle = (view: CalendarView, anchor: string) => {
  const locale = dateLocale();
  if (view === 'month') return dayDate(anchor).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  if (view === 'day') return dayDate(anchor).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const { from, days } = viewRange(view, anchor);
  const start = dayDate(from);
  const end = dayDate(addDays(from, days - 1));
  const sameYear = start.getFullYear() === end.getFullYear();
  const startText = start.toLocaleDateString(locale, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
  const endText = end.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
  return `${startText} – ${endText}`;
};

export const minutesIntoDay = (date: Date) => date.getHours() * 60 + date.getMinutes();

export const occurrenceKey = (event: Pick<CalendarEvent, 'id' | 'occurrenceStart'>) => `${event.id}|${event.occurrenceStart}`;
