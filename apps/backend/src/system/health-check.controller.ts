import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { StatusService } from './status.service';

/**
 * Verificação simples e pública para monitores externos (Uptime Kuma, o próprio vigia
 * de serviços): o backend responde e a base de dados também. Não diz mais nada; a
 * completa está em /system/health (só administradores).
 */
@Controller('healthz')
export class HealthCheckController {
  constructor(private readonly statusService: StatusService) {}

  @Get()
  async check() {
    const ok = await this.statusService.databaseUp();
    if (!ok) throw new ServiceUnavailableException('database');
    return { ok: true };
  }
}
