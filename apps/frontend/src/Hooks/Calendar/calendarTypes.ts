import { CALENDAR_EVENT_COLORS, type CalendarAttendee, type CalendarEventColor, type CalendarEventStatus, type CalendarVisibility } from '@myhomelab/shared';

export interface CalendarItem {
  id: string;
  name: string;
  color: string | null;
  position: number;
  parentId: string | null;
  eventCount: number;
  synced: boolean;
  sourceUrl: string | null;
  readOnly: boolean;
  fetchedAt: string | null;
  fetchError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarItemPayload {
  name?: string;
  color?: string | null;
  position?: number;
  parentId?: string | null;
  sourceUrl?: string;
}

export interface CalendarSubscriptionPayload {
  name: string;
  url: string;
  color?: string;
}

export interface CalendarEvent {
  id: string;
  calendarId: string;
  title: string;
  notes: string | null;
  location: string | null;
  startAt: string;
  endAt: string;
  allDay: boolean;
  recurrence: string | null;
  exdates: string[];
  reminders: number[];
  links: string[];
  categories: string[];
  color: CalendarEventColor | null;
  status: CalendarEventStatus;
  busy: boolean;
  visibility: CalendarVisibility;
  attendees: CalendarAttendee[];
  organizer: string | null;
  conferenceUrl: string | null;
  meetRequested: boolean;
  seriesId: string | null;
  originalStart: string | null;
  agentName: string | null;
  subject: string | null;
  createdAt: string;
  updatedAt: string;
  occurrenceStart: string;
  occurrenceEnd: string;
}

export interface CalendarAttendeePayload {
  email: string;
  name?: string;
  optional?: boolean;
}

export interface CalendarEventPayload {
  calendarId?: string;
  title?: string;
  notes?: string | null;
  location?: string | null;
  startAt?: string;
  endAt?: string;
  allDay?: boolean;
  recurrence?: string | null;
  reminders?: number[];
  links?: string[];
  categories?: string[];
  color?: CalendarEventColor | null;
  status?: CalendarEventStatus;
  busy?: boolean;
  visibility?: CalendarVisibility;
  attendees?: CalendarAttendeePayload[];
  meetRequested?: boolean;
  notifyGuests?: boolean;
}

export interface CalendarEventTarget {
  id?: string;
  occurrence?: string;
}

export interface CalendarTag {
  name: string;
  count: number;
}

export const calendarsInOrder = <Item extends Pick<CalendarItem, 'id' | 'parentId'>>(calendars: Item[]): Item[] => {
  const ids = new Set(calendars.map((calendar) => calendar.id));
  const top = calendars.filter((calendar) => !calendar.parentId || !ids.has(calendar.parentId));
  return top.flatMap((calendar) => [calendar, ...calendars.filter((child) => child.parentId === calendar.id)]);
};

export const calendarLabel = (calendar: Pick<CalendarItem, 'name' | 'parentId'>, calendars: Pick<CalendarItem, 'id' | 'name'>[]) => {
  const parent = calendar.parentId ? calendars.find((item) => item.id === calendar.parentId) : undefined;
  return parent ? `${parent.name} / ${calendar.name}` : calendar.name;
};

export const calendarColor = (calendar: Pick<CalendarItem, 'color'> | undefined) => calendar?.color || 'var(--accent)';

export const eventColorHex = (color: CalendarEventColor | null | undefined) => CALENDAR_EVENT_COLORS.find((item) => item.key === color)?.hex;

export const eventColor = (event: Pick<CalendarEvent, 'color'>, calendar: Pick<CalendarItem, 'color'> | undefined) =>
  eventColorHex(event.color) ?? calendarColor(calendar);

export const eventLook = (event: Pick<CalendarEvent, 'status' | 'busy'>) =>
  `${event.status === 'TENTATIVE' ? ' tentative' : ''}${event.busy === false ? ' free' : ''}`;
