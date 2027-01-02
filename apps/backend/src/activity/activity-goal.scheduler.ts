import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from 'src/prisma/prisma.service';
import { NotificationService } from 'src/notification/notification.service';
import { NotificationKind } from 'src/generated/prisma/client/client';
import { instanceActive } from 'src/instance/instanceMode';
import { HEALTH_TIME_ZONE } from 'src/health/helpers/localToday';
import { ActivityService } from './activity.service';
import { goalReminderText } from './helpers/goalReminderText';

/**
 * Às 19h, no último dia de cada período (hoje nas diárias, domingo nas
 * semanais, o fim do mês nas mensais), avisa das obrigações que ainda faltam.
 * Cada aviso vai uma vez só por período (fica em HealthReminderSent).
 */
@Injectable()
export class ActivityGoalScheduler {
  private readonly logger = new Logger(ActivityGoalScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly activities: ActivityService,
    private readonly notifications: NotificationService,
  ) {}

  @Cron('0 0 19 * * *', {
    timeZone: HEALTH_TIME_ZONE,
    name: 'Obrigações das atividades',
  })
  evening(): Promise<void> {
    if (!instanceActive()) return Promise.resolve();
    return this.send();
  }

  async send(now = new Date()): Promise<void> {
    const users = await this.prisma.activityGoal.findMany({
      where: { remind: true },
      distinct: ['userId'],
      select: { userId: true },
    });
    for (const { userId } of users) {
      try {
        const { today, goals } = await this.activities.overview(userId, now);
        const due = goals.filter(
          (goal) =>
            goal.remind &&
            goal.current.required &&
            !goal.current.met &&
            goal.current.end === today,
        );
        if (!due.length) continue;
        const keys = due.map(
          (goal) => `activity-goal:${goal.id}:${goal.current.start}`,
        );
        const sent = await this.prisma.healthReminderSent.findMany({
          where: { userId, key: { in: keys } },
          select: { key: true },
        });
        const already = new Set(sent.map((item) => item.key));
        const fresh = due.filter((_, index) => !already.has(keys[index]));
        if (!fresh.length) continue;
        await this.notifications.openUserSubject({
          userId,
          subject: 'activity-goals',
          kind: NotificationKind.AGENT_NOTICE,
          title: 'Obrigações por cumprir',
          message: fresh.map(goalReminderText).join('\n'),
        });
        await this.prisma.healthReminderSent.createMany({
          data: fresh.map((goal) => ({
            userId,
            key: `activity-goal:${goal.id}:${goal.current.start}`,
          })),
          skipDuplicates: true,
        });
      } catch (error) {
        this.logger.error(
          `Falha a avisar das obrigações (${userId})`,
          error instanceof Error ? error.stack : undefined,
        );
      }
    }
  }
}
