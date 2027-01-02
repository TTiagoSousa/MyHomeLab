import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export const HEALTH_FILE_OWNERS = [
  'exam',
  'vaccine',
  'illness',
  'condition',
] as const;

/** Os campos que acompanham o upload (multipart) ou que se mudam depois. */
export class SaveHealthFileDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  caption?: string | null;

  @IsOptional()
  @IsDateString()
  takenOn?: string | null;
}

export class HealthFileOwnerDto {
  @IsIn([...HEALTH_FILE_OWNERS])
  owner!: (typeof HEALTH_FILE_OWNERS)[number];
}
