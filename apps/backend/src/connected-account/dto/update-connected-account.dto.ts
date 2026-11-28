import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  MinLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { RunFrequency } from 'src/generated/prisma/client/client';

export class UpdateConnectedAccountDto {
  /** Só numa app personalizada: o nome que ele lhe dá. */
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  displayName?: string;

  /** Só numa app personalizada: o endereço que se vigia (http ou https). */
  @IsOptional()
  @IsString()
  @Matches(/^https?:\/\/\S+$/i, {
    message: 'O endereço tem de começar por http:// ou https://.',
  })
  baseUrl?: string;

  @IsOptional()
  @IsEnum(RunFrequency)
  runFrequency?: RunFrequency;

  /** Implementar sozinha uma proposta em que não se mexeu ao fim de N dias; null = nunca. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(60)
  autoImplementProposalsAfterDays?: number | null;

  /** O servidor onde a app corre; null tira-o. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  serverConnectionId?: string | null;

  /** O CT/VM dentro desse servidor; null tira-o. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(100)
  @Max(999999999)
  guestVmid?: number | null;
}
