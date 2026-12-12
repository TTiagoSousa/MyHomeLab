import {
  IsISO8601,
  IsNumber,
  IsOptional,
  IsUUID,
  Matches,
} from 'class-validator';
import { NotInFuture } from './notInFuture';

/** Um valor de uma métrica, metido na página dela (os limites estão em FIELD_LIMITS). */
export class SaveMetricValueDto {
  @IsNumber()
  value!: number;

  /** O aparelho (só nas medidas da balança); sem o campo usa-se o predefinido. */
  @IsOptional()
  @IsUUID()
  deviceId?: string | null;

  /** Junta o valor a uma medição (pesagem) que já existe, em vez de criar outra. */
  @IsOptional()
  @IsUUID()
  entryId?: string;

  @IsISO8601()
  @NotInFuture()
  measuredAt!: string;

  @Matches(/^[+-]\d{4}$/)
  timeZone!: string;
}
