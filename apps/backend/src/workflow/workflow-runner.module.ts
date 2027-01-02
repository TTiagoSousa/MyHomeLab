import { Module } from '@nestjs/common';
import { AssistantModule } from 'src/assistant/assistant.module';
import { NotificationModule } from 'src/notification/notification.module';
import { EmailRuleProposalModule } from 'src/email-rule-proposal/email-rule-proposal.module';
import { TodoModule } from 'src/todo/todo.module';
import { CalendarModule } from 'src/calendar/calendar.module';
import { BoardModule } from 'src/board/board.module';
import { ConnectedAccountModule } from 'src/connected-account/connected-account.module';
import { ServerConnectionModule } from 'src/server-connection/server-connection.module';
import { AppUpdateModule } from 'src/app-update/app-update.module';
import { DiskHealthModule } from 'src/disk-health/disk-health.module';
import { WorkflowModule } from './workflow.module';
import { WorkflowEngine } from './engine/workflow.engine';
import { WorkflowRunner } from './engine/workflow.runner';
import { WorkflowTestController } from './workflow-test.controller';

/**
 * Quem corre os workflows: fica fora do WorkflowModule porque o passo "Agente" precisa
 * do assistente (que por sua vez usa os workflows nas ferramentas do Jarvis).
 */
@Module({
  imports: [
    WorkflowModule,
    AssistantModule,
    NotificationModule,
    EmailRuleProposalModule,
    TodoModule,
    CalendarModule,
    BoardModule,
    ConnectedAccountModule,
    ServerConnectionModule,
    AppUpdateModule,
    DiskHealthModule,
  ],
  controllers: [WorkflowTestController],
  providers: [WorkflowEngine, WorkflowRunner],
})
export class WorkflowRunnerModule {}
