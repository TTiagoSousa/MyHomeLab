import { dateLocale } from '../i18n';

const pad = (value: number) => String(value).padStart(2, '0');

export const localDayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const dayDate = (dayKey: string) => {
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(year, month - 1, day);
};

export const addDays = (dayKey: string, days: number) => {
  const date = dayDate(dayKey);
  return localDayKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() + days));
};

export const todayKey = () => localDayKey(new Date());

export const timeZoneOffset = (date: Date) => {
  const minutes = -date.getTimezoneOffset();
  const absolute = Math.abs(minutes);
  return `${minutes < 0 ? '-' : '+'}${pad(Math.floor(absolute / 60))}${pad(absolute % 60)}`;
};

export const dayStartIso = (dayKey: string) => dayDate(dayKey).toISOString();

export const weekStart = (dayKey: string) => addDays(dayKey, -((dayDate(dayKey).getDay() + 6) % 7));

export const monthStart = (dayKey: string) => `${dayKey.slice(0, 7)}-01`;

export const addMonths = (dayKey: string, months: number) => {
  const date = dayDate(monthStart(dayKey));
  return localDayKey(new Date(date.getFullYear(), date.getMonth() + months, 1));
};

export const monthGrid = (dayKey: string) => {
  const first = weekStart(monthStart(dayKey));
  return Array.from({ length: 42 }, (_, index) => addDays(first, index));
};

export const timeLabel = (iso: string) =>
  new Date(iso).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });

export const dayTitle = (dayKey: string) =>
  dayDate(dayKey).toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' });

export const shortDay = (dayKey: string) =>
  dayDate(dayKey).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' });

export const monthTitle = (dayKey: string) =>
  dayDate(dayKey).toLocaleDateString(dateLocale(), { month: 'long', year: 'numeric' });

export const weekdayNames = () =>
  Array.from({ length: 7 }, (_, index) =>
    dayDate(addDays('2024-01-01', index)).toLocaleDateString(dateLocale(), { weekday: 'narrow' }),
  );

export const eventDays = (event: { allDay: boolean; occurrenceStart: string; occurrenceEnd: string }) => {
  const first = event.allDay ? event.occurrenceStart.slice(0, 10) : localDayKey(new Date(event.occurrenceStart));
  const lastRaw = event.allDay
    ? addDays(event.occurrenceEnd.slice(0, 10), -1)
    : localDayKey(new Date(Math.max(new Date(event.occurrenceStart).getTime(), new Date(event.occurrenceEnd).getTime() - 1)));
  const last = lastRaw < first ? first : lastRaw;
  const days: string[] = [];
  for (let day = first; day <= last && days.length < 62; day = addDays(day, 1)) days.push(day);
  return days;
};

export const parseTime = (text: string) => {
  const match = /^(\d{1,2})[:h.]?(\d{2})?$/.exec(text.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  if (hours > 23 || minutes > 59) return null;
  return { hours, minutes };
};
