import {
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  MinLength,
} from 'class-validator';
import { AppLocationDto } from './app-location.dto';

export class CreateFrigateAccountDto extends AppLocationDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  displayName?: string;

  /** O endereço do Frigate, ex.: https://192.168.1.30:8971 (ou http://…:5000, sem login). */
  @IsUrl({ require_tld: false })
  baseUrl: string;

  /** Um utilizador do Frigate (Definições → Utilizadores); vazio na porta 5000, que não pede login. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  username?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password?: string;
}
