import { Module } from '@nestjs/common';
import { NotificationModule } from 'src/notification/notification.module';
import { ActivityController } from './activity.controller';
import { ActivityService } from './activity.service';
import { ActivityHealthService } from './activity-health.service';
import { ActivityGoalScheduler } from './activity-goal.scheduler';

@Module({
  imports: [NotificationModule],
  controllers: [ActivityController],
  providers: [ActivityService, ActivityHealthService, ActivityGoalScheduler],
  exports: [ActivityService],
})
export class ActivityModule {}
