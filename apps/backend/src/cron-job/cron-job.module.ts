import { Module } from '@nestjs/common';
import { ConnectedAccountModule } from 'src/connected-account/connected-account.module';
import { DiskAlertModule } from 'src/disk-alert/disk-alert.module';
import { EmailRuleProposalModule } from 'src/email-rule-proposal/email-rule-proposal.module';
import { NotificationModule } from 'src/notification/notification.module';
import {
  CronJobController,
  ServerCronJobController,
} from './cron-job.controller';
import { CronJobScheduler } from './cron-job.scheduler';
import { CronJobService } from './cron-job.service';

@Module({
  imports: [
    ConnectedAccountModule,
    DiskAlertModule,
    EmailRuleProposalModule,
    NotificationModule,
  ],
  controllers: [CronJobController, ServerCronJobController],
  providers: [CronJobService, CronJobScheduler],
  exports: [CronJobService],
})
export class CronJobModule {}
