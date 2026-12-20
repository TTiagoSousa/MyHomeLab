import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { PrismaMailboxRepository } from '../repositories/prisma/prisma-mailbox-repository';
import { MailAccount } from '../helpers/gmailAccountsFor';
import { copyMailbox } from './helpers/copyMailbox';
import { applyMailHistory } from './helpers/applyMailHistory';
import { MailHistoryExpiredError } from '../gmail/mailbox-sync.client';
import { withGmailPriority } from 'src/email-rule/google/gmailQuota';

/**
 * A cópia do Gmail na base. Cada conta tem uma fila só (nunca correm duas voltas da mesma
 * conta ao mesmo tempo): a primeira cópia, que pode levar muito tempo e retoma onde ficou,
 * e depois as mudanças desde o último historyId (de minuto a minuto, e logo a seguir a
 * cada ação feita daqui). A primeira cópia corre com a prioridade mais baixa da quota do
 * Gmail (gmailQuota): só gasta o que sobra do que ele está a fazer e das regras.
 */
@Injectable()
export class MailboxSyncService implements OnModuleDestroy {
  private readonly logger = new Logger(MailboxSyncService.name);
  private readonly queues = new Map<string, Promise<void>>();
  private readonly copying = new Set<string>();
  private stopping = false;

  constructor(private readonly mailbox: PrismaMailboxRepository) {}

  onModuleDestroy() {
    this.stopping = true;
  }

  /** As contas com a cópia pronta (o Email lê-as da base). */
  async readyAccounts(accountIds: string[]): Promise<Set<string>> {
    const syncs = await this.mailbox.findSyncs(accountIds);
    return new Set(
      syncs.filter((sync) => sync.ready).map((sync) => sync.accountId),
    );
  }

  private enqueue(accountId: string, work: () => Promise<void>) {
    const previous = this.queues.get(accountId) ?? Promise.resolve();
    const next = previous.then(work, work);
    const tracked = next.finally(() => {
      if (this.queues.get(accountId) === tracked) this.queues.delete(accountId);
    });
    this.queues.set(accountId, tracked);
    return next;
  }

  private async fail(accountId: string, error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    this.logger.warn(`Cópia do email (${accountId}): ${message}`);
    await this.mailbox.saveSync(accountId, { error: message.slice(0, 500) });
  }

  /**
   * Uma volta da conta: continua a primeira cópia (em segundo plano, sem esperar por ela)
   * ou traz as mudanças. Uma conta que já está a copiar fica como está.
   */
  async tick(account: MailAccount): Promise<void> {
    if (this.stopping || this.copying.has(account.id)) return;
    const sync = await this.mailbox.findSync(account.id);
    if (sync?.ready) {
      await this.refresh(account);
      return;
    }
    this.copying.add(account.id);
    void this.enqueue(account.id, async () => {
      try {
        const done = await withGmailPriority('background', () =>
          copyMailbox(account, this.mailbox, () => this.stopping),
        );
        if (done) {
          this.logger.log(`Cópia do email (${account.email}) pronta.`);
          await this.history(account);
        }
      } catch (error) {
        await this.fail(account.id, error);
      } finally {
        this.copying.delete(account.id);
      }
    });
  }

  /** Traz já as mudanças da conta (depois de uma ação feita daqui); só se a cópia estiver pronta. */
  async refresh(account: MailAccount): Promise<void> {
    await this.enqueue(account.id, async () => {
      const sync = await this.mailbox.findSync(account.id);
      if (!sync?.ready || this.stopping) return;
      try {
        await this.history(account);
      } catch (error) {
        await this.fail(account.id, error);
      }
    });
  }

  private async history(account: MailAccount) {
    try {
      await applyMailHistory(account, this.mailbox);
    } catch (error) {
      if (!(error instanceof MailHistoryExpiredError)) throw error;
      this.logger.warn(
        `Cópia do email (${account.email}): o histórico do Gmail expirou, a copiar tudo de novo.`,
      );
      await this.mailbox.resetAccount(account.id);
    }
  }
}
