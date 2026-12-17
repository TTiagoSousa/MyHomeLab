import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from 'src/prisma/prisma.service';
import { NotificationService } from 'src/notification/notification.service';
import { syncBackupNotices } from './helpers/syncBackupNotices';
import { instanceActive } from 'src/instance/instanceMode';

/**
 * Vigia os dumps diários da base de dados (deploy/proxmox/backup.sh): um backup que
 * falha, que fica velho ou que não tem cópia fora do container avisa os
 * administradores. Corre também 3 minutos depois do arranque (o BackupService fecha
 * os avisos de backups que não conhece ao arrancar).
 */
@Injectable()
export class BackupWatchScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(BackupWatchScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
  ) {}

  onApplicationBootstrap() {
    setTimeout(() => void this.check(), 3 * 60_000).unref();
  }

  @Cron('0 5,35 * * * *', { name: 'Vigiar os backups da base de dados' })
  async check(): Promise<void> {
    if (!instanceActive()) return;
    try {
      await syncBackupNotices(this.prisma, this.notifications);
    } catch (error) {
      this.logger.warn(
        `Avisos dos backups da base de dados: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
