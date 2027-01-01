import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

const MODES = ['claude-code', 'claude-api', 'mixed'] as const;

export class SaveAiRoutingDto {
  @IsOptional()
  @IsIn(MODES)
  mode?: (typeof MODES)[number];

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(6)
  maxClaudeCodeRuns?: number;
}
