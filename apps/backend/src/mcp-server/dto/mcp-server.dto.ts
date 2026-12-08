import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
} from 'class-validator';

/** Um MCP novo (Apps ligadas → MCP do MyHomeLab → Adicionar). */
export class CreateMcpServerDto {
  @IsString()
  @MaxLength(60)
  name!: string;

  @IsUrl({ require_tld: false, protocols: ['http', 'https'] })
  @MaxLength(500)
  url!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  secret?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  instructions?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  agentKeys?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  allowedTools?: string[];
}

/** Mudar um MCP. A chave: vazia tira-a; sem o campo fica a que estava. */
export class UpdateMcpServerDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsUrl({ require_tld: false, protocols: ['http', 'https'] })
  @MaxLength(500)
  url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  secret?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  instructions?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  agentKeys?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  allowedTools?: string[];
}

/** Ver as ferramentas de um endereço antes de o guardar. */
export class ProbeMcpServerDto {
  @IsUrl({ require_tld: false, protocols: ['http', 'https'] })
  @MaxLength(500)
  url!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  secret?: string;
}
