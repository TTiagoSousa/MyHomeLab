import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  Activity,
  ActivityCategory,
  ActivityGoal,
  ActivitySession,
} from 'src/generated/prisma/client/client';
import { addDays } from 'src/health/helpers/addDays';
import { localToday } from 'src/health/helpers/localToday';
import {
  SaveActivityCategoryDto,
  SaveActivityDto,
  SaveActivityGoalDto,
  SaveActivitySessionDto,
  StartActivitySessionDto,
} from './dto/activity.dto';
import { ActivityHealthService } from './activity-health.service';
import { GOAL_HISTORY, goalProgress } from './helpers/goalProgress';
import { periodOf } from './helpers/periodOf';
import { sessionDay } from './helpers/sessionDay';
import { sessionMinutes } from './helpers/sessionMinutes';

const RECENT = 12;

const toSessionView = (session: ActivitySession, now: Date) => ({
  id: session.id,
  activityId: session.activityId,
  startAt: session.startAt,
  endAt: session.endAt,
  timeZone: session.timeZone,
  day: sessionDay(session),
  minutes: Math.round(sessionMinutes(session, now)),
  running: session.endAt == null,
  notes: session.notes,
});

const toGoalView = (goal: ActivityGoal) => ({
  id: goal.id,
  activityId: goal.activityId,
  period: goal.period,
  unit: goal.unit,
  target: goal.target,
  weekdays: goal.weekdays,
  remind: goal.remind,
});

/**
 * As atividades pessoais: categorias, atividades, sessões (registadas ou com
 * cronómetro) e as obrigações por dia, semana ou mês. Os dias são os de
 * Portugal; uma sessão conta no dia em que começou.
 */
@Injectable()
export class ActivityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly health: ActivityHealthService,
  ) {}

  async overview(userId: string, now: Date = new Date()) {
    const today = localToday(now);
    // Chega para o histórico mais comprido (6 meses) com folga.
    const since = new Date(
      `${addDays(periodOf('MONTH', today).start, -31 * GOAL_HISTORY.MONTH)}T00:00:00Z`,
    );
    const [categories, activities, goals, sessions, recent] = await Promise.all(
      [
        this.prisma.activityCategory.findMany({
          where: { userId },
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        }),
        this.prisma.activity.findMany({
          where: { userId },
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        }),
        this.prisma.activityGoal.findMany({
          where: { userId },
          orderBy: { createdAt: 'asc' },
        }),
        this.prisma.activitySession.findMany({
          where: { userId, startAt: { gte: since } },
          orderBy: { startAt: 'desc' },
        }),
        this.prisma.activitySession.findMany({
          where: { userId },
          orderBy: { startAt: 'desc' },
          take: RECENT,
        }),
      ],
    );

    const week = periodOf('WEEK', today);
    const inWeek = sessions.filter((session) => {
      const day = sessionDay(session);
      return day >= week.start && day <= week.end;
    });
    const [running, lasts] = await Promise.all([
      this.prisma.activitySession.findMany({
        where: { userId, endAt: null },
        orderBy: { startAt: 'asc' },
      }),
      // A última sessão de cada atividade, numa consulta só.
      this.prisma.activitySession.findMany({
        where: { userId },
        orderBy: { startAt: 'desc' },
        distinct: ['activityId'],
      }),
    ]);
    const lastOf = new Map<string, ActivitySession>(
      lasts.map((session) => [session.activityId, session]),
    );

    const activityView = (activity: Activity) => {
      const own = inWeek.filter(
        (session) => session.activityId === activity.id,
      );
      const last = lastOf.get(activity.id);
      return {
        id: activity.id,
        categoryId: activity.categoryId,
        name: activity.name,
        mode: activity.mode,
        archived: activity.archived,
        last: last ? toSessionView(last, now) : null,
        week: {
          sessions: own.length,
          minutes: Math.round(
            own.reduce((sum, session) => sum + sessionMinutes(session, now), 0),
          ),
        },
      };
    };
    const names = new Map(activities.map((item) => [item.id, item.name]));
    const hearts = await this.health.heartSummaries(userId, recent, now);

    return {
      today,
      week: {
        ...week,
        sessions: inWeek.length,
        minutes: Math.round(
          inWeek.reduce(
            (sum, session) => sum + sessionMinutes(session, now),
            0,
          ),
        ),
      },
      categories: categories.map((category: ActivityCategory) => ({
        id: category.id,
        name: category.name,
        color: category.color,
        activities: activities
          .filter((activity) => activity.categoryId === category.id)
          .map(activityView),
      })),
      goals: goals.map((goal) => ({
        ...toGoalView(goal),
        activityName: names.get(goal.activityId) ?? '',
        ...goalProgress(goal, sessions, today, now),
      })),
      running: running.map((session) => toSessionView(session, now)),
      recent: recent.map((session) => ({
        ...toSessionView(session, now),
        heart: hearts.get(session.id) ?? null,
      })),
    };
  }

  async saveCategory(
    userId: string,
    dto: SaveActivityCategoryDto,
    id?: string,
  ) {
    const data = { name: dto.name.trim(), color: dto.color ?? null };
    if (id) {
      await this.findCategory(userId, id);
      return this.prisma.activityCategory.update({ where: { id }, data });
    }
    const last = await this.prisma.activityCategory.findFirst({
      where: { userId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    return this.prisma.activityCategory.create({
      data: { userId, position: (last?.position ?? 0) + 1, ...data },
    });
  }

  /** Apaga a categoria com as atividades, as sessões e as metas dela. */
  async removeCategory(userId: string, id: string) {
    await this.findCategory(userId, id);
    await this.prisma.activityCategory.delete({ where: { id } });
    return { deleted: true };
  }

  async saveActivity(userId: string, dto: SaveActivityDto, id?: string) {
    await this.findCategory(userId, dto.categoryId);
    const data = {
      name: dto.name.trim(),
      categoryId: dto.categoryId,
      mode: dto.mode,
      ...(dto.archived !== undefined ? { archived: dto.archived } : {}),
    };
    if (id) {
      await this.findActivity(userId, id);
      return this.prisma.activity.update({ where: { id }, data });
    }
    const last = await this.prisma.activity.findFirst({
      where: { userId, categoryId: dto.categoryId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    return this.prisma.activity.create({
      data: { userId, position: (last?.position ?? 0) + 1, ...data },
    });
  }

  /** Apaga a atividade com as sessões e as metas dela. */
  async removeActivity(userId: string, id: string) {
    await this.findActivity(userId, id);
    await this.prisma.activity.delete({ where: { id } });
    return { deleted: true };
  }

  async saveGoal(userId: string, dto: SaveActivityGoalDto, id?: string) {
    await this.findActivity(userId, dto.activityId);
    const data = {
      activityId: dto.activityId,
      period: dto.period,
      unit: dto.unit,
      target: dto.target,
      weekdays:
        dto.period === 'DAY'
          ? [...new Set(dto.weekdays ?? [])].sort((a, b) => a - b)
          : [],
      ...(dto.remind !== undefined ? { remind: dto.remind } : {}),
    };
    if (id) {
      await this.findGoal(userId, id);
      return toGoalView(
        await this.prisma.activityGoal.update({ where: { id }, data }),
      );
    }
    return toGoalView(
      await this.prisma.activityGoal.create({ data: { userId, ...data } }),
    );
  }

  async removeGoal(userId: string, id: string) {
    await this.findGoal(userId, id);
    await this.prisma.activityGoal.delete({ where: { id } });
    return { deleted: true };
  }

  async saveSession(userId: string, dto: SaveActivitySessionDto, id?: string) {
    await this.findActivity(userId, dto.activityId);
    const startAt = new Date(dto.startAt);
    const endAt = dto.endAt
      ? new Date(dto.endAt)
      : dto.durationMin
        ? new Date(startAt.getTime() + dto.durationMin * 60_000)
        : null;
    if (!endAt || endAt.getTime() <= startAt.getTime()) {
      throw new BadRequestException({
        code: 'ACTIVITY_SESSION_RANGE',
        message: 'A sessão tem de acabar depois de começar.',
      });
    }
    const data = {
      activityId: dto.activityId,
      startAt,
      endAt,
      timeZone: dto.timeZone,
      notes: dto.notes?.trim() || null,
    };
    const now = new Date();
    if (id) {
      await this.findSession(userId, id);
      return toSessionView(
        await this.prisma.activitySession.update({ where: { id }, data }),
        now,
      );
    }
    return toSessionView(
      await this.prisma.activitySession.create({ data: { userId, ...data } }),
      now,
    );
  }

  /** Começa o cronómetro de uma atividade (se já estiver a correr, devolve essa sessão). */
  async start(userId: string, dto: StartActivitySessionDto) {
    await this.findActivity(userId, dto.activityId);
    const now = new Date();
    const open = await this.prisma.activitySession.findFirst({
      where: { userId, activityId: dto.activityId, endAt: null },
    });
    if (open) return toSessionView(open, now);
    return toSessionView(
      await this.prisma.activitySession.create({
        data: {
          userId,
          activityId: dto.activityId,
          startAt: now,
          timeZone: dto.timeZone,
        },
      }),
      now,
    );
  }

  /** Para o cronómetro; uma sessão de menos de 30 segundos é apagada. */
  async stop(userId: string, id: string) {
    const session = await this.findSession(userId, id);
    const now = new Date();
    if (session.endAt) return toSessionView(session, now);
    if (now.getTime() - session.startAt.getTime() < 30_000) {
      await this.prisma.activitySession.delete({ where: { id } });
      return { deleted: true };
    }
    return toSessionView(
      await this.prisma.activitySession.update({
        where: { id },
        data: { endAt: now },
      }),
      now,
    );
  }

  /** Uma sessão com os dados do relógio à volta dela. */
  async sessionDetail(userId: string, id: string) {
    const session = await this.findSession(userId, id);
    const activity = await this.findActivity(userId, session.activityId);
    const now = new Date();
    return {
      session: toSessionView(session, now),
      activity: { id: activity.id, name: activity.name, mode: activity.mode },
      health: await this.health.session(userId, session, now),
    };
  }

  async removeSession(userId: string, id: string) {
    await this.findSession(userId, id);
    await this.prisma.activitySession.delete({ where: { id } });
    return { deleted: true };
  }

  async findSession(userId: string, id: string) {
    const session = await this.prisma.activitySession.findFirst({
      where: { id, userId },
    });
    if (!session) throw new NotFoundException('Sessão não encontrada');
    return session;
  }

  async findActivity(userId: string, id: string) {
    const activity = await this.prisma.activity.findFirst({
      where: { id, userId },
    });
    if (!activity) throw new NotFoundException('Atividade não encontrada');
    return activity;
  }

  private async findCategory(userId: string, id: string) {
    const category = await this.prisma.activityCategory.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!category) throw new NotFoundException('Categoria não encontrada');
  }

  private async findGoal(userId: string, id: string) {
    const goal = await this.prisma.activityGoal.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!goal) throw new NotFoundException('Meta não encontrada');
  }
}
