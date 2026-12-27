import { request } from './client';

export type TodoStatus = 'OPEN' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';

export interface TodoList {
  id: string;
  name: string;
  color: string | null;
  position: number;
  parentId: string | null;
  openCount: number;
}

export interface Todo {
  id: string;
  listId: string;
  parentId: string | null;
  title: string;
  notes: string | null;
  dueAt: string | null;
  dueAllDay: boolean;
  status: TodoStatus;
  completedAt: string | null;
}

export interface NewTodo {
  listId: string;
  title: string;
  dueAt?: string | null;
  dueAllDay?: boolean;
}

export interface CalendarItem {
  id: string;
  name: string;
  color: string | null;
  position: number;
  parentId: string | null;
  readOnly: boolean;
}

export interface CalendarEvent {
  id: string;
  calendarId: string;
  title: string;
  notes: string | null;
  location: string | null;
  allDay: boolean;
  color: string | null;
  occurrenceStart: string;
  occurrenceEnd: string;
  recurrence?: string | null;
}

export interface NewCalendarEvent {
  calendarId: string;
  title: string;
  location?: string | null;
  startAt: string;
  endAt: string;
  allDay: boolean;
}

export interface WeatherReply {
  location: { name: string; country: string | null } | null;
  forecast: {
    current: { temperature: number; weatherCode: number; isDay: boolean };
    daily: { date: string; max: number; min: number; rainChance: number | null; weatherCode: number }[];
  } | null;
}

export const todoLists = () => request<TodoList[]>('GET', '/todos/lists');

export const todos = (status: 'open' | 'all') => request<Todo[]>('GET', `/todos?status=${status}`);

export const createTodo = (todo: NewTodo) => request<Todo>('POST', '/todos', todo);

export const setTodoStatus = (id: string, status: TodoStatus) => request<Todo>('PATCH', `/todos/${id}`, { status });

export const calendars = () => request<CalendarItem[]>('GET', '/calendar/calendars');

export const calendarEvents = (from: string, to: string) =>
  request<CalendarEvent[]>('GET', `/calendar/events?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);

export const createCalendarEvent = (event: NewCalendarEvent) => request<CalendarEvent>('POST', '/calendar/events', event);

export const updateCalendarEvent = (id: string, event: NewCalendarEvent, occurrence?: string) =>
  request<CalendarEvent>(
    'PATCH',
    `/calendar/events/${id}${occurrence ? `?occurrence=${encodeURIComponent(occurrence)}` : ''}`,
    event,
  );

export const weather = () => request<WeatherReply>('GET', '/today/weather');
