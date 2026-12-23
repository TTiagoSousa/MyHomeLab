import { Module } from '@nestjs/common';
import { SystemController } from './system.controller';
import { SystemService } from './system.service';
import { AppReleaseController } from './app-release.controller';
import { StatusService } from './status.service';
import { HealthCheckController } from './health-check.controller';

@Module({
  controllers: [SystemController, AppReleaseController, HealthCheckController],
  providers: [SystemService, StatusService],
})
export class SystemModule {}
