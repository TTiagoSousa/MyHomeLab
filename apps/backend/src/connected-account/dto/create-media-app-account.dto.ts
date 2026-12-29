import { IsIn, IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';
import { AppLocationDto } from './app-location.dto';
import {
  MEDIA_APP_KINDS,
  type MediaAppKind,
} from 'src/media-stack/media-stack.client';

export class CreateMediaAppAccountDto extends AppLocationDto {
  /** Qual das apps: RADARR, SONARR, PROWLARR, BAZARR ou QBITTORRENT. */
  @IsIn(MEDIA_APP_KINDS)
  kind: MediaAppKind;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  displayName?: string;

  /** O endereço da app, ex.: https://radarr.exemplo.com */
  @IsUrl({ require_tld: false })
  baseUrl: string;

  /** A chave de API (Settings → General), no Radarr, Sonarr, Prowlarr e Bazarr. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  apiKey?: string;

  /** O utilizador da WebUI do qBittorrent (vazio se a WebUI não pede login nesta rede). */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  username?: string;

  /** A palavra-passe da WebUI do qBittorrent. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  password?: string;
}
