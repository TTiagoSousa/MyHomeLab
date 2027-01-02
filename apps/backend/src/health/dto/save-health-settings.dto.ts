import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { AGENDA_KINDS } from '../health-agenda.service';

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/** As metas do dia a dia (todas opcionais; null apaga). */
export class HealthGoalsDto {
  @IsOptional() @IsInt() @Min(0) @Max(100000) steps?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(1440) sleepMin?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(5000) exerciseMinWeek?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(50) workoutsWeek?: number | null;
  @IsOptional() @Min(20) @Max(400) weightKg?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(10000) kcal?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(500) proteinG?: number | null;
}

export class SaveHealthSettingsDto {
  /** O nome do calendário das consultas e vacinas; null = não as pôr no calendário. */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  calendarName?: string | null;

  /** Minutos antes de cada consulta (até 5). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(40320, { each: true })
  calendarReminders?: number[];

  @IsOptional()
  @IsArray()
  @IsIn(AGENDA_KINDS, { each: true })
  disabledReminders?: string[];

  @IsOptional()
  @Matches(CLOCK)
  quietStart?: string | null;

  @IsOptional()
  @Matches(CLOCK)
  quietEnd?: string | null;

  @IsOptional()
  @IsInt()
  @Min(250)
  @Max(8000)
  waterGoalMl?: number | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => HealthGoalsDto)
  goals?: HealthGoalsDto;
}
