import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { SaveWaterDto } from './dto/save-water.dto';
import { waterDays } from './helpers/waterDays';
import { waterAverages } from './helpers/waterAverages';
import { localDay } from './helpers/timeZone';
import { localToday } from './helpers/localToday';
import { waterGoal } from './helpers/waterGoal';

const RECENT = 5;

const DAY_MS = 24 * 60 * 60 * 1000;

const todayDate = () => new Date(`${localToday()}T00:00:00Z`);

/**
 * A água bebida, registada à mão (um registo por copo ou garrafa). O
 * dashboard soma-a por dia; os períodos contam a partir de hoje (é um registo
 * do dia a dia, não uma importação).
 */
@Injectable()
export class WaterService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: SaveWaterDto) {
    const drankAt = new Date(dto.drankAt);
    const entry = await this.prisma.waterEntry.create({
      data: {
        userId,
        drankAt,
        day: new Date(`${localDay(drankAt, dto.timeZone)}T00:00:00Z`),
        timeZone: dto.timeZone,
        ml: dto.ml,
      },
    });
    return { id: entry.id };
  }

  async remove(userId: string, id: string) {
    const { count } = await this.prisma.waterEntry.deleteMany({
      where: { id, userId },
    });
    if (!count) throw new NotFoundException('Registo de água não encontrado');
    return { deleted: true };
  }

  /** Para o cartão de médias da página Saúde: últimos 7, 30 e 90 dias. */
  async summary(userId: string) {
    const latest = await this.latestDay(userId);
    if (!latest) return null;

    const today = todayDate();
    const last90 = waterDays(await this.entriesSince(userId, today, 90));
    const { ml: goal } = await this.goal(userId);
    const within = (days: number) => {
      const since = new Date(today.getTime() - days * DAY_MS)
        .toISOString()
        .slice(0, 10);
      return last90.filter((day) => day.day > since);
    };
    return {
      latestDay: latest.toISOString().slice(0, 10),
      last7: waterAverages(within(7), goal),
      last30: waterAverages(within(30), goal),
      last90: waterAverages(last90, goal),
      // os últimos dias com registos, para o cartão não ficar vazio por baixo das médias
      recent: [...last90]
        .sort((a, b) => b.day.localeCompare(a.day))
        .slice(0, RECENT)
        .map((day) => ({ day: day.day, value: day.ml })),
    };
  }

  /** O dashboard: as médias do período e os dias, cada um com os seus registos. */
  async water(userId: string, days: number) {
    const latest = await this.latestDay(userId);
    if (!latest)
      return { averages: null, goal: await this.goal(userId), days: [] };

    const grouped = waterDays(
      days > 0
        ? await this.entriesSince(userId, todayDate(), days)
        : await this.prisma.waterEntry.findMany({ where: { userId } }),
    );
    const goal = await this.goal(userId);
    return {
      averages: waterAverages(grouped, goal.ml),
      goal,
      days: grouped,
    };
  }

  /** A meta de água (Definições da Saúde, ou pelo último peso). */
  async goal(userId: string) {
    const [settings, weight] = await Promise.all([
      this.prisma.healthSettings.findUnique({
        where: { userId },
        select: { waterGoalMl: true },
      }),
      this.prisma.weightEntry.findFirst({
        where: { userId, weightKg: { not: null } },
        orderBy: { measuredAt: 'desc' },
        select: { weightKg: true },
      }),
    ]);
    return waterGoal(settings?.waterGoalMl, weight?.weightKg);
  }

  private async latestDay(userId: string) {
    const latest = await this.prisma.waterEntry.findFirst({
      where: { userId },
      orderBy: { day: 'desc' },
      select: { day: true },
    });
    return latest?.day ?? null;
  }

  private entriesSince(userId: string, latest: Date, days: number) {
    return this.prisma.waterEntry.findMany({
      where: {
        userId,
        day: { gt: new Date(latest.getTime() - days * DAY_MS) },
      },
    });
  }
}
