import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { NotInFuture } from './notInFuture';
import { HEALTH_FORM_FIELDS } from '../helpers/healthMetrics';

export class SaveHealthFormDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  name!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(HEALTH_FORM_FIELDS.length)
  @IsIn([...HEALTH_FORM_FIELDS], { each: true })
  fields!: string[];

  /** Em grelha ou em lista (na lista, pela ordem dos campos). */
  @IsOptional()
  @IsIn(['GRID', 'LIST'])
  layout?: 'GRID' | 'LIST';
}

/** O que se meteu num formulário: { campo: valor } só com os campos do formulário. */
export class SubmitHealthFormDto {
  @IsObject()
  values!: Record<string, number | null>;

  /** O aparelho das medidas da balança; sem o campo usa-se o predefinido. */
  @IsOptional()
  @IsUUID()
  deviceId?: string | null;

  @IsISO8601()
  @NotInFuture()
  measuredAt!: string;

  @Matches(/^[+-]\d{4}$/)
  timeZone!: string;
}
