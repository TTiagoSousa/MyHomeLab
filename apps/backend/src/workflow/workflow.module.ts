import { Module } from '@nestjs/common';
import { NotificationModule } from 'src/notification/notification.module';
import { WorkflowService } from './workflow.service';
import { WorkflowController } from './workflow.controller';

/** Os workflows em si (o desenho, as execuções, a Agenda); os agentes usam-no nas ferramentas. */
@Module({
  imports: [NotificationModule],
  controllers: [WorkflowController],
  providers: [WorkflowService],
  exports: [WorkflowService],
})
export class WorkflowModule {}
