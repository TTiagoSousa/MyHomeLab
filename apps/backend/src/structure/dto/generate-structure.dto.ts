import { IsOptional, IsString, MaxLength } from 'class-validator';

export class GenerateStructureDto {
  /** O que ele quer diferente desta vez (ex.: "põe os dispositivos da rede Wi-Fi"). */
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  request?: string;
}
