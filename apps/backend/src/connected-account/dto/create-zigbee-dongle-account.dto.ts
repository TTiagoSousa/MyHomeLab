import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateZigbeeDongleAccountDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  displayName?: string;

  /** O endereço do painel do dongle, ex.: http://192.0.2.10. */
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  baseUrl: string;

  /** A password do painel (o utilizador é sempre "admin"); sem ela só se vê se responde. */
  @IsOptional()
  @IsString()
  @MaxLength(125)
  password?: string;

  /** A casa onde está o dongle (Definições → Casas). */
  @IsOptional()
  @IsString()
  houseId?: string;

  /** A divisão dessa casa. */
  @IsOptional()
  @IsString()
  roomId?: string;
}
