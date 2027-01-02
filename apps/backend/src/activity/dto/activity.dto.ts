import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { NotInFuture } from 'src/health/dto/notInFuture';

export const ACTIVITY_MODES = ['RANGE', 'DURATION'] as const;
export const GOAL_PERIODS = ['DAY', 'WEEK', 'MONTH'] as const;
export const GOAL_UNITS = ['MINUTES', 'TIMES'] as const;

const TIME_ZONE = /^[+-]\d{4}$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;

export class SaveActivityCategoryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @IsOptional()
  @Matches(COLOR)
  color?: string | null;
}

export class SaveActivityDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @IsUUID()
  categoryId!: string;

  @IsIn([...ACTIVITY_MODES])
  mode!: string;

  @IsOptional()
  @IsBoolean()
  archived?: boolean;
}

export class SaveActivityGoalDto {
  @IsUUID()
  activityId!: string;

  @IsIn([...GOAL_PERIODS])
  period!: string;

  @IsIn([...GOAL_UNITS])
  unit!: string;

  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(1)
  @Max(50000)
  target!: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  weekdays?: number[];

  @IsOptional()
  @IsBoolean()
  remind?: boolean;
}

export class SaveActivitySessionDto {
  @IsUUID()
  activityId!: string;

  @IsISO8601()
  @NotInFuture()
  startAt!: string;

  /** Das X às Y. */
  @IsOptional()
  @IsISO8601()
  @NotInFuture()
  endAt?: string | null;

  /** Ou às X, durou Y minutos. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0.5)
  @Max(1440)
  durationMin?: number;

  @Matches(TIME_ZONE)
  timeZone!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class StartActivitySessionDto {
  @IsUUID()
  activityId!: string;

  @Matches(TIME_ZONE)
  timeZone!: string;
}
