import type { CalendarEvent, CalendarItem } from '../../api/planner';
import { eventDays } from '../../utils/days';

const EVENT_COLORS: Record<string, string> = {
  lavender: '#7986cb',
  sage: '#33b679',
  grape: '#8e24aa',
  flamingo: '#e67c73',
  banana: '#f6bf26',
  tangerine: '#f4511e',
  peacock: '#039be5',
  graphite: '#616161',
  blueberry: '#3f51b5',
  basil: '#0b8043',
  tomato: '#d50000',
};

const isHex = (value: string | null | undefined): value is string => Boolean(value && /^#[0-9a-f]{3,8}$/i.test(value));

export const eventColor = (event: CalendarEvent, calendars: CalendarItem[], fallback: string) => {
  const own = event.color ? EVENT_COLORS[event.color] : undefined;
  if (own) return own;
  const calendar = calendars.find((item) => item.id === event.calendarId)?.color;
  return isHex(calendar) ? calendar : fallback;
};

export const calendarDot = (calendar: CalendarItem) => (isHex(calendar.color) ? calendar.color : null);

export const eventsByDay = (events: CalendarEvent[]) => {
  const byDay = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    for (const day of eventDays(event)) byDay.set(day, [...(byDay.get(day) ?? []), event]);
  }
  for (const list of byDay.values()) {
    list.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.occurrenceStart.localeCompare(b.occurrenceStart));
  }
  return byDay;
};
