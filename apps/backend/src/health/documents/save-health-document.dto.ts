import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { DOCUMENT_KINDS } from '../ai/readHealthDocument';

export class SaveHealthDocumentDto {
  @IsIn([...DOCUMENT_KINDS])
  kind!: string;

  /** A data do documento, AAAA-MM-DD. */
  @IsDateString()
  date!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  issuer?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  summary?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string | null;

  @IsOptional()
  @IsUUID()
  conditionId?: string | null;
}
