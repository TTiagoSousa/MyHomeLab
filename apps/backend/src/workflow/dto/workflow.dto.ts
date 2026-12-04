import {
  IsArray,
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** Criar ou guardar um workflow (o desenho vai inteiro: nodes e edges). */
export class SaveWorkflowDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8000)
  prompt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  agentKey?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  projectId?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  docIds?: string[];

  @IsOptional()
  @IsArray()
  nodes?: unknown[];

  @IsOptional()
  @IsArray()
  edges?: unknown[];

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  /** As regras: { maxSendsPerDay, quietFrom, quietTo, retentionDays }. */
  @IsOptional()
  @IsObject()
  settings?: Record<string, unknown>;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  maxParallel?: number;
}

export class ListWorkflowsQueryDto {
  /** O id do projeto, ou "none" para os soltos. */
  @IsOptional()
  @IsString()
  projectId?: string;
}

export class ListWorkflowRunsQueryDto {
  @IsOptional()
  @IsString()
  workflowId?: string;

  @IsOptional()
  @IsString()
  projectId?: string;

  /** Um ou mais estados separados por vírgula (ex.: "RUNNING,WAITING"). */
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;
}
