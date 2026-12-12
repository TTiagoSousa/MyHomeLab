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
  @IsString({ each: true })
  tagIds?: string[];

  @IsOptional()
  @IsArray()
  nodes?: unknown[];

  @IsOptional()
  @IsArray()
  edges?: unknown[];

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  /** As regras: { maxSendsPerDay, maxTokensPerDay, quietFrom, quietTo, retentionDays }. */
  @IsOptional()
  @IsObject()
  settings?: Record<string, unknown>;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  maxParallel?: number;
}

/** Criar ou mudar uma etiqueta: o nome e o ícone (um nome de ícone Lucide). */
export class SaveWorkflowTagDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  icon?: string;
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

/** "Correr agora" (ou "Correr com dados"): os dados que o "Quando" dá em `data`. */
export class RunWorkflowDto {
  @IsOptional()
  @IsObject()
  data?: Record<string, unknown>;
}

/** Um workflow exportado (o JSON do "Exportar"). */
export class ImportWorkflowDto {
  @IsObject()
  workflow!: Record<string, unknown>;
}

/** Começar de um modelo: o nome (traduzido no ecrã) e o projeto. */
export class TemplateWorkflowDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  projectId?: string | null;
}
