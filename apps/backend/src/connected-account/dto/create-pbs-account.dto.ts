import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { AppLocationDto } from './app-location.dto';

export class CreatePbsAccountDto extends AppLocationDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  displayName?: string;

  /** O endereço do PBS, ex.: https://192.168.1.20:8007 */
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  baseUrl: string;

  /** O id do token, tal como o PBS o mostra: utilizador@realm!nome. */
  @IsString()
  @Matches(/^[^\s@!:]+@[^\s@!:]+![A-Za-z0-9][A-Za-z0-9._-]*$/, {
    message: 'O id do token é utilizador@realm!nome (ex.: root@pam!myhomelab)',
  })
  tokenId: string;

  /** O segredo do token (o PBS só o mostra uma vez, quando o cria). */
  @IsString()
  @MinLength(10)
  @MaxLength(200)
  tokenSecret: string;

  /** A impressão digital SHA-256 do certificado (Dashboard → Show Fingerprint), se for self-signed. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  fingerprint?: string;
}
