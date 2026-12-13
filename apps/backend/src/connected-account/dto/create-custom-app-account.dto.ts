import {
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  MinLength,
} from 'class-validator';
import { AppLocationDto } from './app-location.dto';

/**
 * Uma app personalizada: só o nome, o endereço e onde corre. Sem credenciais nem versão —
 * o MyHomeLab só vigia se responde (o monitor nasce do endereço e do servidor, que aqui é
 * obrigatório: o createCustomAppAccount recusa sem ele).
 */
export class CreateCustomAppAccountDto extends AppLocationDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  displayName: string;

  /** O endereço da app, ex.: https://app.exemplo.com */
  @IsUrl({
    require_tld: false,
    require_protocol: true,
    protocols: ['http', 'https'],
  })
  baseUrl: string;

  /**
   * "Dentro de uma app": o Coolify onde corre. Com ele, o servidor e o CT/VM vêm do Coolify
   * (os do pedido são ignorados) e fica marcado como "Instalada em".
   */
  @IsOptional()
  @IsString()
  hostAccountId?: string;

  /** O recurso do Coolify que é esta app (opcional). */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  hostResourceUuid?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  hostResourceName?: string;
}
