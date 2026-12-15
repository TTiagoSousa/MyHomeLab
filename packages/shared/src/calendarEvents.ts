/**
 * As cores de um evento: as 11 do Google Calendar (o `colorId` 1 a 11, pela ordem) e, no
 * Nextcloud, o nome de cor CSS mais parecido (a propriedade `COLOR` do iCalendar).
 */
export const CALENDAR_EVENT_COLORS = [
  { key: 'lavender', googleId: '1', hex: '#7986cb', css: 'mediumslateblue' },
  { key: 'sage', googleId: '2', hex: '#33b679', css: 'mediumseagreen' },
  { key: 'grape', googleId: '3', hex: '#8e24aa', css: 'darkorchid' },
  { key: 'flamingo', googleId: '4', hex: '#e67c73', css: 'salmon' },
  { key: 'banana', googleId: '5', hex: '#f6bf26', css: 'gold' },
  { key: 'tangerine', googleId: '6', hex: '#f4511e', css: 'orangered' },
  { key: 'peacock', googleId: '7', hex: '#039be5', css: 'deepskyblue' },
  { key: 'graphite', googleId: '8', hex: '#616161', css: 'dimgray' },
  { key: 'blueberry', googleId: '9', hex: '#3f51b5', css: 'darkslateblue' },
  { key: 'basil', googleId: '10', hex: '#0b8043', css: 'seagreen' },
  { key: 'tomato', googleId: '11', hex: '#d50000', css: 'red' },
] as const;

export type CalendarEventColor = (typeof CALENDAR_EVENT_COLORS)[number]['key'];

export const CALENDAR_EVENT_COLOR_KEYS = CALENDAR_EVENT_COLORS.map(
  (color) => color.key,
) as CalendarEventColor[];

/** Até quantos lembretes um evento pode ter (o limite do Google). */
export const CALENDAR_MAX_REMINDERS = 5;

/** Até quantas etiquetas (categorias) um evento pode ter. */
export const CALENDAR_MAX_TAGS = 20;

export const CALENDAR_EVENT_STATUSES = ['CONFIRMED', 'TENTATIVE'] as const;
export type CalendarEventStatus = (typeof CALENDAR_EVENT_STATUSES)[number];

export const CALENDAR_VISIBILITIES = [
  'DEFAULT',
  'PUBLIC',
  'PRIVATE',
  'CONFIDENTIAL',
] as const;
export type CalendarVisibility = (typeof CALENDAR_VISIBILITIES)[number];

export const CALENDAR_ATTENDEE_STATUSES = [
  'NEEDS_ACTION',
  'ACCEPTED',
  'DECLINED',
  'TENTATIVE',
] as const;
export type CalendarAttendeeStatus = (typeof CALENDAR_ATTENDEE_STATUSES)[number];

export interface CalendarAttendee {
  email: string;
  name: string | null;
  status: CalendarAttendeeStatus;
  optional: boolean;
}

/** Calendários públicos para subscrever (só leitura) com um clique. */
export const CALENDAR_SUBSCRIPTION_PRESETS = [
  {
    key: 'holidaysPt',
    url: 'https://calendar.google.com/calendar/ical/pt.portuguese%23holiday%40group.v.calendar.google.com/public/basic.ics',
  },
] as const;
