import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export const GOOGLE_CLOUD_SCOPES = ['account', 'project'] as const;
export type GoogleCloudScope = (typeof GOOGLE_CLOUD_SCOPES)[number];

export class CreateGoogleCloudAccountDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  displayName?: string;

  /** O JSON da chave da conta de serviço (IAM → Contas de serviço → Chaves → Adicionar chave → JSON). */
  @IsString()
  @MinLength(100)
  @MaxLength(10_000)
  serviceAccount: string;

  /** A conta toda (todos os projetos a que a conta de serviço chega) ou só um projeto. */
  @IsOptional()
  @IsIn(GOOGLE_CLOUD_SCOPES)
  scope?: GoogleCloudScope;

  /** Os agentes podem apagar (só com ele a falar e depois de confirmar). */
  @IsOptional()
  @IsBoolean()
  allowDelete?: boolean;

  /** O projeto onde trabalha (na conta toda, o de omissão); sem ele, o da chave. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  projectId?: string;

  /** Os MCP da Google a ligar (cloudcli, run, logging…); sem o campo, os de omissão. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  servers?: string[];
}

/** Mudar os MCP ligados, o projeto, o alcance ou se pode apagar. */
export class UpdateGoogleCloudAccountDto {
  @IsOptional()
  @IsIn(GOOGLE_CLOUD_SCOPES)
  scope?: GoogleCloudScope;

  @IsOptional()
  @IsBoolean()
  allowDelete?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  servers?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(100)
  projectId?: string;
}
