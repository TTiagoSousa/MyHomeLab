import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { RenphoService } from './renpho.service';
import { instanceActive } from 'src/instance/instanceMode';

@Injectable()
export class RenphoScheduler {
  private readonly logger = new Logger(RenphoScheduler.name);

  /** Uma volta lenta não deixa a seguinte começar por cima dela. */
  private running = false;

  constructor(private readonly renpho: RenphoService) {}

  // De 15 em 15 minutos, e cada ligação só corre quando passou a frequência
  // escolhida. Um erro fica guardado na ligação.
  @Cron('0 7-59/15 * * * *', { name: 'Renpho' })
  async handleScheduledRuns() {
    if (!instanceActive()) return;
    if (this.running) return;
    this.running = true;
    try {
      for (const connection of await this.renpho.dueConnections()) {
        try {
          await this.renpho.sync(connection.userId);
        } catch (error) {
          this.logger.warn(
            `Falha ao sincronizar a RENPHO de ${connection.userId}: ${error instanceof Error ? error.message : error}`,
          );
        }
      }
    } finally {
      this.running = false;
    }
  }
}
