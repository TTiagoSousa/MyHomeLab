import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export const MCP_TRANSPORTS = ['http', 'stdio'] as const;
export type McpTransportId = (typeof MCP_TRANSPORTS)[number];

const isStdio = (dto: { transport?: McpTransportId }) =>
  dto.transport === 'stdio';

/** Um MCP local: o programa que corre no servidor do MyHomeLab (só ADMIN). */
class McpProgramFields {
  @IsOptional()
  @IsIn(MCP_TRANSPORTS)
  transport?: McpTransportId;

  @ValidateIf(isStdio)
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  command?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(1000, { each: true })
  args?: string[];

  /** { NOME: valor }; vazio tira-as; sem o campo ficam as que estavam. */
  @IsOptional()
  @IsObject()
  env?: Record<string, string>;
}

/** Um MCP novo (Apps ligadas → MCP do MyHomeLab → Adicionar). */
export class CreateMcpServerDto extends McpProgramFields {
  @IsString()
  @MaxLength(60)
  name!: string;

  @ValidateIf((dto: CreateMcpServerDto) => !isStdio(dto))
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
  @IsNotEmpty()
  @MaxLength(300)
  command?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(1000, { each: true })
  args?: string[];

  @IsOptional()
  @IsObject()
  env?: Record<string, string>;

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
export class ProbeMcpServerDto extends McpProgramFields {
  @ValidateIf((dto: ProbeMcpServerDto) => !isStdio(dto))
  @IsUrl({ require_tld: false, protocols: ['http', 'https'] })
  @MaxLength(500)
  url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  secret?: string;
}
