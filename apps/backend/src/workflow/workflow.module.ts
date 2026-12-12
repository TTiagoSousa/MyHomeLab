import { Module } from '@nestjs/common';
import { NotificationModule } from 'src/notification/notification.module';
import { CronJobModule } from 'src/cron-job/cron-job.module';
import { WorkflowService } from './workflow.service';
import { WorkflowTagService } from './workflow-tag.service';
import { WorkflowController } from './workflow.controller';

/** Os workflows em si (o desenho, as execuções, a Agenda); os agentes usam-no nas ferramentas. */
@Module({
  imports: [NotificationModule, CronJobModule],
  controllers: [WorkflowController],
  providers: [WorkflowService, WorkflowTagService],
  exports: [WorkflowService],
})
export class WorkflowModule {}
