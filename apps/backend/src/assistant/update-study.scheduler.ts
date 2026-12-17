import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AppUpdateService } from 'src/app-update/app-update.service';
import { AssistantService } from './assistant.service';
import { instanceActive } from 'src/instance/instanceMode';

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

@Injectable()
export class UpdateStudyScheduler {
  private readonly logger = new Logger(UpdateStudyScheduler.name);
  /** Os utilizadores com uma instalação pedida ao agente (uma de cada vez). */
  private readonly installing = new Set<string>();

  constructor(
    private readonly updates: AppUpdateService,
    private readonly assistant: AssistantService,
  ) {}

  // Os estudos e a instalação só acontecem quando um workflow os pede (os passos
  // "Esperar pelo estudo" e "Instalar e verificar"); aqui ficam a instalação soltada por
  // ele e as verificações de depois.
  // De minuto a minuto: as que o passo "Instalar e verificar" soltou, uma de cada vez
  // por utilizador.
  @Cron('15 * * * * *', { name: 'Instalar atualizações (Ready to update)' })
  async handleInstalls() {
    if (!instanceActive()) return;
    for (const update of await this.updates.pendingInstalls(this.installing)) {
      this.installing.add(update.userId);
      void this.assistant
        .installUpdate(update.userId, update.id)
        .catch((error: unknown) =>
          this.logger.warn(
            `Instalar a atualização ${update.id}: ${errorText(error)}`,
          ),
        )
        .finally(() => this.installing.delete(update.userId));
    }
  }

  @Cron('0 */10 * * * *', { name: 'Verificar atualizações instaladas' })
  async handleVerifications() {
    if (!instanceActive()) return;
    await this.updates
      .checkPreparedComponents()
      .catch((error: unknown) =>
        this.logger.warn(`Peças instaladas: ${errorText(error)}`),
      );
    for (const update of await this.updates.pendingVerifications()) {
      await this.assistant
        .verifyUpdate(update.userId, update.id)
        .catch(async (error: unknown) => {
          this.logger.warn(
            `Verificar a atualização ${update.id}: ${errorText(error)}`,
          );
          await this.updates.markVerify(update.id);
          await this.updates.verifyStalled(update.id, errorText(error));
        });
    }
  }
}
