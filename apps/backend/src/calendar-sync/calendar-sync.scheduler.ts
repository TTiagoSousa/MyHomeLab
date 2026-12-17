import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { CalendarSyncService } from './calendar-sync.service';
import { instanceActive } from 'src/instance/instanceMode';

/** Todos os minutos vê quem tem a sincronização do Calendário ligada e já passou o intervalo. */
@Injectable()
export class CalendarSyncScheduler {
  private readonly logger = new Logger(CalendarSyncScheduler.name);
  private syncing = false;

  constructor(private readonly sync: CalendarSyncService) {}

  @Interval(60_000)
  async syncAll(): Promise<void> {
    if (!instanceActive()) return;
    if (this.syncing) return;
    this.syncing = true;
    try {
      await this.sync.runDue();
    } catch (error) {
      this.logger.error(
        'Falha a sincronizar o calendário',
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      this.syncing = false;
    }
  }
}
