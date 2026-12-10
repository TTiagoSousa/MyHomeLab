import {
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

  /** A casa onde está (routers); null tira-a. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  houseId?: string | null;

  /** A divisão dessa casa; null tira-a. Sem ela e com outra casa, a divisão antiga sai. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  roomId?: string | null;

  /** "Instalada em": o Coolify que a instalou; null volta a "Diretamente" e limpa o recurso. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  hostAccountId?: string | null;

  /** O recurso (aplicação, serviço ou base de dados) nesse Coolify. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(100)
  hostResourceUuid?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(200)
  hostResourceName?: string | null;
}
