import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  CALENDAR_EVENT_COLOR_KEYS,
  CALENDAR_EVENT_STATUSES,
  CALENDAR_MAX_REMINDERS,
  CALENDAR_MAX_TAGS,
  CALENDAR_VISIBILITIES,
  type CalendarEventColor,
  type CalendarEventStatus,
  type CalendarVisibility,
} from '@myhomelab/shared';

export class CreateCalendarDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  /** O calendário-mãe: cria um sub-calendário dele. */
  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  color?: string | null;
}

export class UpdateCalendarDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  color?: string | null;

  @IsOptional()
  @IsInt()
  position?: number;

  /** Numa subscrição: o novo endereço .ics/webcal. */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  sourceUrl?: string;

  @IsOptional()
  @IsUUID()
  parentId?: string | null;
}

export class ListEventsQueryDto {
  /** O início do intervalo (ISO). */
  @IsDateString()
  from!: string;

  /** O fim do intervalo (ISO, exclusivo). */
  @IsDateString()
  to!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  calendarId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  /** Só os eventos com esta etiqueta. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  tag?: string;
}

export class SubscribeCalendarDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  /** O endereço .ics (http, https ou webcal). */
  @IsString()
  @MinLength(8)
  @MaxLength(2000)
  url!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  color?: string | null;
}

export class AttendeeDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string | null;

  @IsOptional()
  @IsBoolean()
  optional?: boolean;
}

export class CreateEventDto {
  @IsString()
  @MaxLength(60)
  calendarId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(300)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  notes?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  location?: string | null;

  /** Com allDay, AAAA-MM-DD (ou ISO à meia-noite UTC). */
  @IsDateString()
  startAt!: string;

  /** Exclusivo: um evento de dia inteiro num só dia acaba no dia seguinte. */
  @IsDateString()
  endAt!: string;

  @IsOptional()
  @IsBoolean()
  allDay?: boolean;

  /** Uma RRULE (FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20271231) ou vazia. */
  @IsOptional()
  @IsString()
  @MaxLength(300)
  recurrence?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CALENDAR_MAX_REMINDERS)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(40320, { each: true })
  reminders?: number[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  links?: string[];

  /** As etiquetas. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CALENDAR_MAX_TAGS)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  categories?: string[];

  /** Uma das cores de evento; null = a do calendário. */
  @IsOptional()
  @IsIn(CALENDAR_EVENT_COLOR_KEYS)
  color?: CalendarEventColor | null;

  @IsOptional()
  @IsIn(CALENDAR_EVENT_STATUSES)
  status?: CalendarEventStatus;

  /** false = aparece como livre. */
  @IsOptional()
  @IsBoolean()
  busy?: boolean;

  @IsOptional()
  @IsIn(CALENDAR_VISIBILITIES)
  visibility?: CalendarVisibility;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => AttendeeDto)
  attendees?: AttendeeDto[];

  /** Pedir ao Google um Meet na próxima sincronização. */
  @IsOptional()
  @IsBoolean()
  meetRequested?: boolean;

  /** Mandar convites/atualizações aos convidados na próxima sincronização. */
  @IsOptional()
  @IsBoolean()
  notifyGuests?: boolean;
}

export class UpdateEventDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  calendarId?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  notes?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  location?: string | null;

  @IsOptional()
  @IsDateString()
  startAt?: string;

  @IsOptional()
  @IsDateString()
  endAt?: string;

  @IsOptional()
  @IsBoolean()
  allDay?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  recurrence?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CALENDAR_MAX_REMINDERS)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(40320, { each: true })
  reminders?: number[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  links?: string[];

  /** As etiquetas. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CALENDAR_MAX_TAGS)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  categories?: string[];

  /** Uma das cores de evento; null = a do calendário. */
  @IsOptional()
  @IsIn(CALENDAR_EVENT_COLOR_KEYS)
  color?: CalendarEventColor | null;

  @IsOptional()
  @IsIn(CALENDAR_EVENT_STATUSES)
  status?: CalendarEventStatus;

  /** false = aparece como livre. */
  @IsOptional()
  @IsBoolean()
  busy?: boolean;

  @IsOptional()
  @IsIn(CALENDAR_VISIBILITIES)
  visibility?: CalendarVisibility;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => AttendeeDto)
  attendees?: AttendeeDto[];

  /** Pedir ao Google um Meet na próxima sincronização. */
  @IsOptional()
  @IsBoolean()
  meetRequested?: boolean;

  /** Mandar convites/atualizações aos convidados na próxima sincronização. */
  @IsOptional()
  @IsBoolean()
  notifyGuests?: boolean;
}

export class UpdateEventQueryDto {
  /** Numa série, o início da ocorrência a mudar (só essa); sem ele muda a série toda. */
  @IsOptional()
  @IsDateString()
  occurrence?: string;
}

export class DeleteEventQueryDto {
  /** Numa série, o início da ocorrência a apagar (só essa); sem ele apaga a série toda. */
  @IsOptional()
  @IsDateString()
  occurrence?: string;
}
