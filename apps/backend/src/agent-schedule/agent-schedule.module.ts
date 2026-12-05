import { Module } from '@nestjs/common';
import { AppUpdateModule } from 'src/app-update/app-update.module';
import { NotificationModule } from 'src/notification/notification.module';
import { AgentScheduleService } from './agent-schedule.service';

/** Os agendamentos em si (guardar, calcular a próxima vez); os agentes usam-no nas ferramentas. */
@Module({
  imports: [AppUpdateModule, NotificationModule],
  providers: [AgentScheduleService],
  exports: [AgentScheduleService],
})
export class AgentScheduleModule {}
