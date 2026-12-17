import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { UserMemoryService } from './user-memory.service';
import { instanceActive } from 'src/instance/instanceMode';

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

@Injectable()
export class UserMemoryScheduler {
  private readonly logger = new Logger(UserMemoryScheduler.name);
  private learning = false;

  constructor(private readonly memory: UserMemoryService) {}

  // De minuto a minuto: as conversas paradas há 10 minutos com mensagens por ler.
  @Cron('45 * * * * *', { name: 'Memória: estudar as conversas paradas' })
  async learnIdle() {
    if (!instanceActive()) return;
    if (this.learning) return;
    this.learning = true;
    try {
      await this.memory.learnIdle();
    } catch (error) {
      this.logger.warn(`Estudar as conversas: ${errorText(error)}`);
    } finally {
      this.learning = false;
    }
  }

  // Ao domingo de madrugada: junta as repetidas e tira as que ficaram velhas.
  @Cron('0 30 5 * * 0', {
    name: 'Memória: arrumação semanal',
    timeZone: 'Europe/Lisbon',
  })
  async tidy() {
    if (!instanceActive()) return;
    await this.memory
      .tidyAll()
      .catch((error: unknown) =>
        this.logger.warn(`Arrumar a memória: ${errorText(error)}`),
      );
  }
}
