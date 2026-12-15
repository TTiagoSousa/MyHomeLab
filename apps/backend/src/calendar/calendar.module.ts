import { Module } from '@nestjs/common';
import { NotificationModule } from 'src/notification/notification.module';
import { CalendarController } from './calendar.controller';
import { CalendarReminderScheduler } from './calendar-reminder.scheduler';
import { CalendarService } from './calendar.service';
import { CalendarSubscriptionService } from './calendar-subscription.service';

@Module({
  imports: [NotificationModule],
  controllers: [CalendarController],
  providers: [
    CalendarService,
    CalendarReminderScheduler,
    CalendarSubscriptionService,
  ],
  exports: [CalendarService],
})
export class CalendarModule {}
