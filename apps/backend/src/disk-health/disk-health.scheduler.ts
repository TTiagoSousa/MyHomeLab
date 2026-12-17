import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { DiskHealthService } from './disk-health.service';
import { instanceActive } from 'src/instance/instanceMode';

/**
 * De hora a hora lê os discos de todos os servidores. A leitura do dia vai
 * sendo substituída, por isso fica sempre a mais recente de cada dia.
 */
@Injectable()
export class DiskHealthScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(DiskHealthScheduler.name);
  private checking = false;

  constructor(private readonly diskHealth: DiskHealthService) {}

  /** Depois de um reinício não espera uma hora: lê os discos dois minutos depois de arrancar. */
  onApplicationBootstrap() {
    setTimeout(() => void this.checkDisks(), 2 * 60_000).unref();
  }

  @Interval(60 * 60_000)
  async checkDisks(): Promise<void> {
    if (!instanceActive()) return;
    if (this.checking) return;
    this.checking = true;
    try {
      await this.diskHealth.checkAll();
    } catch (error) {
      this.logger.error(
        'Falha a verificar os discos',
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      this.checking = false;
    }
  }
}
