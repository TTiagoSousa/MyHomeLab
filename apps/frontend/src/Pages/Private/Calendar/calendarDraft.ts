import type { CalendarAttendee, CalendarEventColor, CalendarEventStatus, CalendarVisibility } from '@myhomelab/shared';
import type { CalendarEvent, CalendarEventPayload } from '../../../Hooks/Calendar/calendarTypes';
import { addDays, dayDate, localDayKey, timeInput } from './calendarDates';
import { buildRule, parseRule, type Repeat } from './calendarRecurrence';

export interface NewEventSeed {
  day: string;
  hour?: number;
}

export interface EventDraft {
  title: string;
  calendarId: string;
  allDay: boolean;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  repeat: Repeat;
  location: string;
  reminders: string[];
  notes: string;
  links: string[];
  categories: string[];
  color: CalendarEventColor | null;
  status: CalendarEventStatus;
  busy: boolean;
  visibility: CalendarVisibility;
  attendees: CalendarAttendee[];
  meetRequested: boolean;
}

export type SaveScope = 'one' | 'series';

const pad = (value: number) => String(value).padStart(2, '0');

const daysApart = (from: string, to: string) => Math.round((dayDate(to).getTime() - dayDate(from).getTime()) / 86400000);

const shiftIso = (iso: string, ms: number) => new Date(new Date(iso).getTime() + ms).toISOString();

export const isRepeating = (event: CalendarEvent | null) => Boolean(event?.recurrence || event?.seriesId);

export const draftOfEvent = (event: CalendarEvent): EventDraft => {
  const base = {
    title: event.title,
    calendarId: event.calendarId,
    allDay: event.allDay,
    repeat: parseRule(event.recurrence),
    location: event.location ?? '',
    reminders: event.reminders.map(String),
    notes: event.notes ?? '',
    links: event.links,
    categories: event.categories,
    color: event.color,
    status: event.status,
    busy: event.busy,
    visibility: event.visibility,
    attendees: event.attendees,
    meetRequested: event.meetRequested,
  };
  const startAt = event.recurrence ? event.occurrenceStart : event.startAt;
  const endAt = event.recurrence ? event.occurrenceEnd : event.endAt;
  if (event.allDay) {
    const startDate = startAt.slice(0, 10);
    const last = addDays(endAt.slice(0, 10), -1);
    return { ...base, startDate, startTime: '09:00', endDate: last < startDate ? startDate : last, endTime: '10:00' };
  }
  const start = new Date(startAt);
  const end = new Date(endAt);
  return { ...base, startDate: localDayKey(start), startTime: timeInput(start), endDate: localDayKey(end), endTime: timeInput(end) };
};

export const draftOfSeed = (seed: NewEventSeed, calendarId: string): EventDraft => {
  const hour = seed.hour ?? 9;
  return {
    title: '',
    calendarId,
    allDay: seed.hour === undefined,
    startDate: seed.day,
    startTime: `${pad(hour)}:00`,
    endDate: seed.day,
    endTime: hour >= 23 ? '23:59' : `${pad(hour + 1)}:00`,
    repeat: parseRule(null),
    location: '',
    reminders: [],
    notes: '',
    links: [],
    categories: [],
    color: null,
    status: 'CONFIRMED',
    busy: true,
    visibility: 'DEFAULT',
    attendees: [],
    meetRequested: false,
  };
};

export const draftTimes = (draft: EventDraft) => {
  if (draft.allDay) return { allDay: true, startAt: draft.startDate, endAt: addDays(draft.endDate, 1) };
  return {
    allDay: false,
    startAt: new Date(`${draft.startDate}T${draft.startTime}`).toISOString(),
    endAt: new Date(`${draft.endDate}T${draft.endTime}`).toISOString(),
  };
};

const seriesTimes = (draft: EventDraft, event: CalendarEvent) => {
  const times = draftTimes(draft);
  if (times.allDay) {
    const occurrenceDay = event.allDay ? event.occurrenceStart.slice(0, 10) : localDayKey(new Date(event.occurrenceStart));
    const seriesDay = event.allDay ? event.startAt.slice(0, 10) : localDayKey(new Date(event.startAt));
    const startAt = addDays(seriesDay, daysApart(occurrenceDay, draft.startDate));
    return { allDay: true, startAt, endAt: addDays(startAt, daysApart(draft.startDate, times.endAt)) };
  }
  const startAt = shiftIso(event.startAt, new Date(times.startAt).getTime() - new Date(event.occurrenceStart).getTime());
  return { allDay: false, startAt, endAt: shiftIso(startAt, new Date(times.endAt).getTime() - new Date(times.startAt).getTime()) };
};

export const draftIsValid = (draft: EventDraft) => {
  if (!draft.title.trim() || !draft.startDate || !draft.endDate) return false;
  if (draft.allDay) return draft.endDate >= draft.startDate;
  if (!draft.startTime || !draft.endTime) return false;
  return `${draft.endDate}T${draft.endTime}` > `${draft.startDate}T${draft.startTime}`;
};

export const shiftEndDate = (draft: EventDraft, startDate: string) => {
  if (!draft.startDate || !startDate || !draft.endDate) return draft.endDate || startDate;
  return addDays(draft.endDate, daysApart(draft.startDate, startDate));
};

export const repeatChanged = (draft: EventDraft, initial: EventDraft | null) => !initial || JSON.stringify(draft.repeat) !== JSON.stringify(initial.repeat);

const timesChanged = (draft: EventDraft, initial: EventDraft | null) =>
  !initial ||
  draft.allDay !== initial.allDay ||
  draft.startDate !== initial.startDate ||
  draft.endDate !== initial.endDate ||
  (!draft.allDay && (draft.startTime !== initial.startTime || draft.endTime !== initial.endTime));

const detailsPayload = (draft: EventDraft): CalendarEventPayload => ({
  title: draft.title.trim(),
  notes: draft.notes.trim() || null,
  location: draft.location.trim() || null,
  reminders: [...new Set(draft.reminders.map(Number))].sort((a, b) => a - b),
  links: draft.links,
  categories: draft.categories,
  color: draft.color,
  status: draft.status,
  busy: draft.busy,
  visibility: draft.visibility,
  attendees: draft.attendees.map(({ email, name, optional }) => ({ email, ...(name ? { name } : {}), optional })),
  meetRequested: draft.meetRequested,
});

export const draftPayload = (draft: EventDraft, initial: EventDraft | null): CalendarEventPayload => ({
  calendarId: draft.calendarId,
  ...detailsPayload(draft),
  ...(timesChanged(draft, initial) ? draftTimes(draft) : {}),
  ...(repeatChanged(draft, initial) && draft.repeat.freq !== 'CUSTOM' ? { recurrence: buildRule(draft.repeat) } : {}),
});

export const occurrencePayload = (draft: EventDraft, initial: EventDraft | null): CalendarEventPayload => ({
  ...detailsPayload(draft),
  ...(timesChanged(draft, initial) ? draftTimes(draft) : {}),
});

export const seriesPayload = (draft: EventDraft, initial: EventDraft | null, event: CalendarEvent): CalendarEventPayload => {
  if (event.seriesId) return { calendarId: draft.calendarId, ...detailsPayload(draft) };
  return {
    calendarId: draft.calendarId,
    ...detailsPayload(draft),
    ...(timesChanged(draft, initial) ? seriesTimes(draft, event) : {}),
    ...(repeatChanged(draft, initial) && draft.repeat.freq !== 'CUSTOM' ? { recurrence: buildRule(draft.repeat) } : {}),
  };
};
