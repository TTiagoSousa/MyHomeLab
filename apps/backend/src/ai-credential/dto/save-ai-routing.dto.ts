import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class SaveAiRoutingDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(6)
  maxClaudeCodeRuns?: number;
}
