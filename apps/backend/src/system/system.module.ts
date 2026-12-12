import { Module } from '@nestjs/common';
import { SystemController } from './system.controller';
import { SystemService } from './system.service';
import { AppReleaseController } from './app-release.controller';
import { StatusService } from './status.service';
import { HealthCheckController } from './health-check.controller';
import { BackupWatchScheduler } from './backup-watch.scheduler';
import { NotificationModule } from 'src/notification/notification.module';

@Module({
  imports: [NotificationModule],
  controllers: [SystemController, AppReleaseController, HealthCheckController],
  providers: [SystemService, StatusService, BackupWatchScheduler],
})
export class SystemModule {}
