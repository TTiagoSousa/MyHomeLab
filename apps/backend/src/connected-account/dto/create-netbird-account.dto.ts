import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateNetbirdAccountDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  displayName?: string;

  /** O endereço da API de gestão: https://api.netbird.io na cloud (por omissão), ou o do NetBird próprio. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  baseUrl?: string;

  /** O token pessoal (PAT) de um utilizador de serviço: Team → Service Users → Create Token. */
  @IsString()
  @MinLength(20)
  @MaxLength(400)
  token: string;

  /** A casa onde fica (Definições → Casas): entra na Estrutura dela. */
  @IsOptional()
  @IsString()
  houseId?: string;

  /** A divisão dessa casa. */
  @IsOptional()
  @IsString()
  roomId?: string;
}
