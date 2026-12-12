import {
  IsISO8601,
  IsNumberString,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

/** A página do registo dos agentes: o agente, antes de quando e quantas linhas. */
export class AgentLogsQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  agent?: string;

  @IsOptional()
  @IsISO8601()
  before?: string;

  @IsOptional()
  @IsNumberString()
  @MaxLength(4)
  limit?: string;
}
