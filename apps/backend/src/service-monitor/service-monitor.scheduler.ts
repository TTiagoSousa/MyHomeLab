import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { ServiceMonitorService } from './service-monitor.service';
import { instanceActive } from 'src/instance/instanceMode';

/**
 * De 30 em 30 s acerta os serviços das apps ligadas (servidor/CT); de 5 em 5 min confirma
 * que as máquinas associadas ainda existem no Proxmox. Não testa os serviços: isso (e os
 * avisos das quedas) é dos workflows. Uma volta não arranca enquanto a anterior não acabar.
 */
@Injectable()
export class ServiceMonitorScheduler {
  private readonly logger = new Logger(ServiceMonitorScheduler.name);
  private syncingApps = false;
  private checkingMachines = false;

  constructor(private readonly monitors: ServiceMonitorService) {}

  @Interval(30_000)
  async syncApps(): Promise<void> {
    if (!instanceActive()) return;
    if (this.syncingApps) return;
    this.syncingApps = true;
    try {
      await this.monitors.syncApps();
    } catch (error) {
      this.logger.error(
        'Falha a acertar os serviços das apps',
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      this.syncingApps = false;
    }
  }

  @Interval(5 * 60_000)
  async checkMachines(): Promise<void> {
    if (!instanceActive()) return;
    if (this.checkingMachines) return;
    this.checkingMachines = true;
    try {
      await this.monitors.checkMachines();
    } catch (error) {
      this.logger.error(
        'Falha a verificar máquinas',
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      this.checkingMachines = false;
    }
  }
}
