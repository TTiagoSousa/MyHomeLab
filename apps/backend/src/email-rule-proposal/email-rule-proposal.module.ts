import { Module } from '@nestjs/common';
import { ConnectedAccountModule } from 'src/connected-account/connected-account.module';
import { EmailRuleModule } from 'src/email-rule/email-rule.module';
import { AiCredentialModule } from 'src/ai-credential/ai-credential.module';
import { NotificationModule } from 'src/notification/notification.module';
import { EmailCronService } from './email-cron.service';
import { EmailRuleProposalController } from './email-rule-proposal.controller';
import { EmailRuleProposalService } from './email-rule-proposal.service';

@Module({
  imports: [
    ConnectedAccountModule,
    EmailRuleModule,
    AiCredentialModule,
    NotificationModule,
  ],
  controllers: [EmailRuleProposalController],
  providers: [EmailRuleProposalService, EmailCronService],
  exports: [EmailRuleProposalService, EmailCronService],
})
export class EmailRuleProposalModule {}
