import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { OpenGymService } from './opengym.service';
import { instanceActive } from 'src/instance/instanceMode';

@Injectable()
export class OpenGymScheduler {
  private readonly logger = new Logger(OpenGymScheduler.name);

  /** Uma volta lenta não deixa a seguinte começar por cima dela. */
  private running = false;

  constructor(private readonly openGym: OpenGymService) {}

  // De 15 em 15 minutos, e cada ligação só corre quando passou a frequência
  // escolhida. Um erro fica guardado na ligação.
  @Cron('0 */15 * * * *', { name: 'OpenGym' })
  async handleScheduledRuns() {
    if (!instanceActive()) return;
    if (this.running) return;
    this.running = true;
    try {
      for (const connection of await this.openGym.dueConnections()) {
        try {
          await this.openGym.sync(connection.userId);
        } catch (error) {
          this.logger.warn(
            `Falha ao sincronizar o openGym de ${connection.userId}: ${error instanceof Error ? error.message : error}`,
          );
        }
      }
    } finally {
      this.running = false;
    }
  }
}
