import {
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const DOSE_STATUSES = ['TAKEN', 'SKIPPED'] as const;

/** Uma toma: a marcada (scheduledAt) ou um SOS (sem ele). */
export class SaveMedicationDoseDto {
  @IsOptional()
  @IsDateString()
  scheduledAt?: string | null;

  @IsIn(DOSE_STATUSES)
  status!: (typeof DOSE_STATUSES)[number];

  /** Quando se tomou; sem ele, agora. */
  @IsOptional()
  @IsDateString()
  takenAt?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string | null;
}

/** Comprei mais: quantas unidades entram no stock. */
export class RestockMedicationDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(100000)
  units!: number;
}
