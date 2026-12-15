import type {
  CalendarAttendee,
  CalendarEventColor,
  CalendarEventStatus,
  CalendarVisibility,
} from '@myhomelab/shared';

/** Um calendário noutro sítio (Google Calendar, Nextcloud). */
export interface RemoteCalendar {
  id: string;
  title: string;
  /** A cor do calendário lá (#rrggbb), quando se sabe. */
  color?: string | null;
}

/** O que um evento (ou uma ocorrência mudada) tem dos dois lados. */
export interface RemoteEventDetails {
  title: string;
  notes: string | null;
  location: string | null;
  /** Com allDay, dias à meia-noite UTC (fim exclusivo). */
  start: Date;
  end: Date;
  allDay: boolean;
  /** Minutos antes do início de cada lembrete. */
  reminders: number[];
  categories: string[];
  color: CalendarEventColor | null;
  status: CalendarEventStatus;
  busy: boolean;
  visibility: CalendarVisibility;
  attendees: CalendarAttendee[];
  links: string[];
}

/** Uma ocorrência de uma série mudada lá ou cá (outra hora, outro título…). */
export interface RemoteOverride extends RemoteEventDetails {
  /** O início que a ocorrência teria pela regra. */
  originalStart: Date;
}

/** O que se escreve num evento lá. */
export interface RemoteEventInput extends RemoteEventDetails {
  /** A RRULE sem "RRULE:" (ou null). */
  recurrence: string | null;
  /** O início das ocorrências apagadas. */
  exdates: Date[];
  overrides: RemoteOverride[];
  /** Pedir uma videochamada (só o Google cria; o Nextcloud ignora). */
  meetRequested: boolean;
  /** Mandar convites/atualizações aos convidados nesta escrita. */
  notifyGuests: boolean;
}

export interface RemoteEvent extends RemoteEventInput {
  id: string;
  /** Quando mudou lá pela última vez (a série ou uma ocorrência; decide quem ganha). */
  updated: Date;
  organizer: string | null;
  conferenceUrl: string | null;
}

/**
 * Os eventos de uma conta ligada, seja qual for o fornecedor. As escritas devolvem o evento
 * gravado: o `updated` de lá fica guardado, senão a volta seguinte via a nossa própria
 * escrita como uma mudança feita lá.
 */
export interface EventRemote {
  listCalendars(): Promise<RemoteCalendar[]>;
  createCalendar(title: string, color?: string | null): Promise<RemoteCalendar>;
  renameCalendar(calendarId: string, title: string): Promise<void>;
  /** Muda a cor do calendário lá (#rrggbb). */
  setCalendarColor(calendarId: string, color: string): Promise<void>;
  /** Apaga o calendário lá, com os eventos (um que já não existe conta como apagado). */
  deleteCalendar(calendarId: string): Promise<void>;
  /** Os eventos do calendário (as séries uma vez só, com as ocorrências mudadas); os apagados ficam de fora. */
  listEvents(calendarId: string): Promise<RemoteEvent[]>;
  insertEvent(
    calendarId: string,
    event: RemoteEventInput,
  ): Promise<RemoteEvent>;
  patchEvent(
    calendarId: string,
    eventId: string,
    event: RemoteEventInput,
  ): Promise<RemoteEvent>;
  deleteEvent(calendarId: string, eventId: string): Promise<void>;
}

/** O calendário deixou de existir lá (foi apagado). */
export class CalendarNotFoundError extends Error {
  constructor(calendarId: string) {
    super(`O calendário ${calendarId} já não existe lá`);
    this.name = 'CalendarNotFoundError';
  }
}
