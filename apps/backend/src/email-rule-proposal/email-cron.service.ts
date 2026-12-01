import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import { PrismaEmailRuleRepository } from 'src/email-rule/repositories/prisma/prisma-email-rule-repository';
import { AiCredentialService } from 'src/ai-credential/ai-credential.service';
import { AgentActivityService } from 'src/agent-activity/agent-activity.service';
import { NotificationService } from 'src/notification/notification.service';
import { NotificationKind } from 'src/generated/prisma/client/client';
import { summarizeEmailsToday } from 'src/assistant/tools/summarizeEmailsToday';
import { writeAccountRulesDoc } from 'src/email-rule/helpers/emailRulesDoc';
import { runEmailRules } from 'src/email-rule/helpers/runEmailRules';
import { lisbonToday } from 'src/utils/lisbonTime';
import { EmailRuleProposalService } from './email-rule-proposal.service';
import { RuleProposalsOptions } from './emailCronOptions';

/** O que os cron jobs do Gmail fazem, um por conta (Apps ligadas → Gmail → Cron jobs). */
@Injectable()
export class EmailCronService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: PrismaConnectedAccountRepository,
    private readonly emailRules: PrismaEmailRuleRepository,
    private readonly aiCredentials: AiCredentialService,
    private readonly activity: AgentActivityService,
    private readonly notifications: NotificationService,
    private readonly proposals: EmailRuleProposalService,
  ) {}

  /**
   * Corre as regras na caixa de entrada; devolve quantos emails mudaram. Conta como
   * trabalho de quem trata do email na equipa (a página Workflow mostra-o ao longo do dia).
   */
  async rulesRun(userId: string, accountId: string) {
    const account = await this.prisma.connectedAccount.findFirst({
      where: { id: accountId, userId },
      select: { emailAddress: true },
    });
    const result = await this.activity.trackOwner(
      userId,
      'list_email_rules',
      `a correr as regras de ${account?.emailAddress ?? 'uma conta'}`,
      () => runEmailRules(accountId, 'INBOX', this.emailRules, this.accounts),
    );
    return result.messagesModified;
  }

  /** Escreve as regras da conta no documento escolhido; devolve quantas são. */
  rulesToDoc(userId: string, accountId: string, docId: string) {
    return writeAccountRulesDoc(this.prisma, userId, accountId, docId);
  }

  /** O resumo dos emails de hoje da conta, nas Notificações (um aviso por dia, que se atualiza). */
  async summary(userId: string, accountId: string) {
    const account = await this.prisma.connectedAccount.findFirst({
      where: { id: accountId, userId },
      select: { emailAddress: true },
    });
    if (!account?.emailAddress) throw new Error('A conta não tem email.');
    const ai = await this.aiCredentials.getClient(userId);
    if (!ai)
      throw new Error(
        'Para resumir, o Jarvis precisa da tua chave de IA (Assistente → Definições → IA).',
      );
    const text = await summarizeEmailsToday(
      account.emailAddress,
      this.accounts,
      userId,
      ai,
    );
    await this.notifications.openUserSubject({
      userId,
      subject: `email-summary:${accountId}:${lisbonToday()}`,
      connectedAccountId: accountId,
      kind: NotificationKind.AGENT_NOTICE,
      title: `Resumo do email · ${account.emailAddress}`,
      message: text.slice(0, 4000),
    });
    return 1;
  }

  /**
   * Analisa os emails sem marcador e propõe regras; consoante as opções, implanta as novas
   * logo ou deixa-as à espera dele nas Notificações. Devolve quantas propostas novas.
   */
  async ruleProposals(
    userId: string,
    accountId: string,
    options: RuleProposalsOptions,
  ) {
    const result = await this.proposals.analyzeNow(userId, accountId, {
      autoImplement: options.mode === 'auto',
    });
    return result.created;
  }
}
