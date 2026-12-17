import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { BoardService } from './board.service';
import { instanceActive } from 'src/instance/instanceMode';

/** De minuto a minuto: as tarefas com o timer vencido passam para a coluna do timer. */
@Injectable()
export class BoardTimerScheduler {
  private readonly logger = new Logger(BoardTimerScheduler.name);
  private running = false;

  constructor(private readonly board: BoardService) {}

  @Cron('40 * * * * *', { name: 'Timers das tarefas' })
  async handleTimers() {
    if (!instanceActive()) return;
    if (this.running) return;
    this.running = true;
    try {
      const moved = await this.board.runTimers();
      if (moved)
        this.logger.log(`Timers: ${moved} tarefa(s) mudaram de coluna.`);
    } catch (error) {
      this.logger.warn(
        `Timers das tarefas: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.running = false;
    }
  }
}
