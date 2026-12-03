import {
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { MemoryKind } from 'src/generated/prisma/client/client';

export class CreateMemoryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(240)
  text: string;

  @IsOptional()
  @IsEnum(MemoryKind)
  kind?: MemoryKind;
}
