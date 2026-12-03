import { IsBoolean } from 'class-validator';

export class MemorySettingsDto {
  @IsBoolean()
  enabled: boolean;
}
