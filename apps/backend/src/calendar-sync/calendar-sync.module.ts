import { Module } from '@nestjs/common';
import { ConnectedAccountModule } from 'src/connected-account/connected-account.module';
import { CalendarSyncController } from './calendar-sync.controller';
import { CalendarSyncScheduler } from './calendar-sync.scheduler';
import { CalendarSyncService } from './calendar-sync.service';

@Module({
  imports: [ConnectedAccountModule],
  controllers: [CalendarSyncController],
  providers: [CalendarSyncService, CalendarSyncScheduler],
  exports: [CalendarSyncService],
})
export class CalendarSyncModule {}
