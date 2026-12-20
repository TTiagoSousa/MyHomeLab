import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import { ensureFreshAccessToken } from 'src/connected-account/helpers/ensureFreshAccessToken';
import { instanceActive } from 'src/instance/instanceMode';
import { MailboxSyncService } from './mailbox-sync.service';

/**
 * De minuto a minuto, para cada conta Gmail ativa (de todos): continua a primeira cópia
 * do email para a base ou traz as mudanças desde a última volta.
 */
@Injectable()
export class MailboxSyncScheduler {
  private readonly logger = new Logger(MailboxSyncScheduler.name);
  private running = false;

  constructor(
    private readonly accounts: PrismaConnectedAccountRepository,
    private readonly sync: MailboxSyncService,
  ) {}

  @Cron('20 * * * * *', { name: 'Cópia do email' })
  async handleSync() {
    if (!instanceActive() || this.running) return;
    this.running = true;
    try {
      const accounts = (
        await this.accounts.findAllByProviders([ConnectionProvider.GMAIL])
      ).filter((account) => account.isActive && account.refreshToken);
      await Promise.all(
        accounts.map((account) =>
          this.sync.tick({
            id: account.id,
            email: account.emailAddress ?? '',
            token: () => ensureFreshAccessToken(account.id, this.accounts),
          }),
        ),
      );
    } catch (error) {
      this.logger.warn(
        `Cópia do email: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.running = false;
    }
  }
}
