import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UserModule } from './user/user.module';
import { CategoryModule } from './category/category.module';
import { HouseModule } from './house/house.module';
import { StructureModule } from './structure/structure.module';
import { ServiceModule } from './service/service.module';
import { ConnectedAccountModule } from './connected-account/connected-account.module';
import { EmailRuleModule } from './email-rule/email-rule.module';
import { AgentActivityModule } from './agent-activity/agent-activity.module';
import { ApiTokenModule } from './api-token/api-token.module';
import { AgentModule } from './agent/agent.module';
import { AssistantModule } from './assistant/assistant.module';
import { SystemModule } from './system/system.module';
import { InstanceModule } from './instance/instance.module';
import { AiCredentialModule } from './ai-credential/ai-credential.module';
import { ClaudeCodeModule } from './claude-code/claude-code.module';
import { ServerConnectionModule } from './server-connection/server-connection.module';
import { NotificationModule } from './notification/notification.module';
import { TodayModule } from './today/today.module';
import { QuickShortcutModule } from './quick-shortcut/quick-shortcut.module';
import { ServiceMonitorModule } from './service-monitor/service-monitor.module';
import { DiskHealthModule } from './disk-health/disk-health.module';
import { EmailRuleProposalModule } from './email-rule-proposal/email-rule-proposal.module';
import { HealthModule } from './health/health.module';
import { CronJobModule } from './cron-job/cron-job.module';
import { DocsModule } from './docs/docs.module';
import { TodoModule } from './todo/todo.module';
import { TodoSyncModule } from './todo-sync/todo-sync.module';
import { CalendarModule } from './calendar/calendar.module';
import { MailModule } from './mail/mail.module';
import { CalendarSyncModule } from './calendar-sync/calendar-sync.module';
import { BoardModule } from './board/board.module';
import { GoogleDriveModule } from './google-drive/google-drive.module';
import { AppUpdateModule } from './app-update/app-update.module';
import { AgentScheduleRunnerModule } from './agent-schedule/agent-schedule-runner.module';
import { WorkflowRunnerModule } from './workflow/workflow-runner.module';
import { McpServerModule } from './mcp-server/mcp-server.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [`.env.${process.env.NODE_ENV}`, '.env'],
    }),
    ScheduleModule.forRoot(),
    PrismaModule,
    AuthModule,
    UserModule,
    CategoryModule,
    HouseModule,
    StructureModule,
    ServiceModule,
    ConnectedAccountModule,
    EmailRuleModule,
    AssistantModule,
    SystemModule,
    InstanceModule,
    AgentActivityModule,
    ApiTokenModule,
    AgentModule,
    AiCredentialModule,
    ClaudeCodeModule,
    ServerConnectionModule,
    NotificationModule,
    TodayModule,
    QuickShortcutModule,
    ServiceMonitorModule,
    DiskHealthModule,
    EmailRuleProposalModule,
    HealthModule,
    CronJobModule,
    DocsModule,
    TodoModule,
    TodoSyncModule,
    CalendarModule,
    MailModule,
    CalendarSyncModule,
    BoardModule,
    GoogleDriveModule,
    AppUpdateModule,
    AgentScheduleRunnerModule,
    WorkflowRunnerModule,
    McpServerModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
