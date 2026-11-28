import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { EmailRuleProposalService } from './email-rule-proposal.service';

/**
 * De 15 em 15 minutos: implementa as propostas que passaram o prazo. A análise
 * (propor regras novas) corre pelo cron job "Propostas de regras" de cada conta.
 */
@Injectable()
export class EmailRuleProposalScheduler {
  private readonly logger = new Logger(EmailRuleProposalScheduler.name);
  private running = false;

  constructor(private readonly proposals: EmailRuleProposalService) {}

  @Cron('0 7,22,37,52 * * * *', { name: 'Propostas de regras de email' })
  async handleScheduled(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.proposals.runDueImplementations();
    } catch (error) {
      this.logger.error(
        'Falha nas regras propostas',
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      this.running = false;
    }
  }
}
