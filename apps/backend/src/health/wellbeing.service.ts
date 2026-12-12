import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { Fast, MoodEntry } from 'src/generated/prisma/client/client';
import {
  SaveFastDto,
  SaveHabitDto,
  SaveMoodDto,
} from './dto/save-health-logs.dto';
import { dateOnly } from './helpers/dateOnly';
import { dayOf } from './helpers/dayOf';
import { habitStreaks } from './helpers/habitStreaks';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Quantos dias de hábitos cumpridos vão para o browser (a grelha); as sequências contam com todos. */
const HABIT_DAYS = 400;

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const toMoodView = (entry: MoodEntry) => ({
  day: dayOf(entry.day),
  mood: entry.mood,
  energy: entry.energy,
  motivation: entry.motivation,
  note: entry.note,
});

const toFastView = (fast: Fast) => ({
  id: fast.id,
  startAt: fast.startAt,
  endAt: fast.endAt,
  targetHours: fast.targetHours,
  notes: fast.notes,
  hours: fast.endAt
    ? Math.round(
        ((fast.endAt.getTime() - fast.startAt.getTime()) / 3_600_000) * 10,
      ) / 10
    : null,
});

/**
 * A mente e os hábitos: humor, energia e motivação por dia, hábitos diários
 * com sequências e jejuns.
 */
@Injectable()
export class WellbeingService {
  constructor(private readonly prisma: PrismaService) {}

  /** `today` é o dia local do browser, para as sequências dos hábitos. */
  async wellbeing(userId: string, days: number, today: string) {
    const day = this.checkDay(today);
    const [moods, habits, fasts] = await Promise.all([
      this.prisma.moodEntry.findMany({
        where: {
          userId,
          ...(days > 0
            ? { day: { gte: new Date(day.getTime() - (days - 1) * DAY_MS) } }
            : {}),
        },
        orderBy: { day: 'desc' },
      }),
      this.prisma.habit.findMany({
        where: { userId },
        orderBy: [
          { archived: 'asc' },
          { position: 'asc' },
          { createdAt: 'asc' },
        ],
        include: {
          checks: { select: { day: true } },
        },
      }),
      // Os jejuns do período pedido (com um dia de folga para o fuso do browser)
      // e o que estiver a decorrer, em vez de só os últimos 60.
      this.prisma.fast.findMany({
        where: {
          userId,
          ...(days > 0
            ? {
                OR: [
                  {
                    startAt: {
                      gte: new Date(day.getTime() - days * DAY_MS),
                    },
                  },
                  { endAt: null },
                ],
              }
            : {}),
        },
        orderBy: { startAt: 'desc' },
      }),
    ]);

    return {
      moods: moods.map(toMoodView),
      habits: habits.map((habit) => {
        const all = habit.checks.map((check) => dayOf(check.day)!).sort();
        const gridStart = dayOf(new Date(day.getTime() - HABIT_DAYS * DAY_MS))!;
        return {
          id: habit.id,
          name: habit.name,
          position: habit.position,
          archived: habit.archived,
          checks: all.filter((check) => check >= gridStart),
          ...habitStreaks(all, today),
        };
      }),
      fasts: fasts.map(toFastView),
    };
  }

  async saveMood(userId: string, day: string, dto: SaveMoodDto) {
    const date = this.checkDay(day);
    const data = {
      mood: dto.mood,
      energy: dto.energy,
      motivation: dto.motivation,
      note: dto.note?.trim() || null,
    };
    const entry = await this.prisma.moodEntry.upsert({
      where: { userId_day: { userId, day: date } },
      create: { userId, day: date, ...data },
      update: data,
    });
    return toMoodView(entry);
  }

  async removeMood(userId: string, day: string) {
    const { count } = await this.prisma.moodEntry.deleteMany({
      where: { userId, day: this.checkDay(day) },
    });
    if (!count) throw new NotFoundException('Esse dia não tem humor registado');
    return { deleted: true };
  }

  async createHabit(userId: string, dto: SaveHabitDto) {
    const count = await this.prisma.habit.count({ where: { userId } });
    const habit = await this.prisma.habit.create({
      data: { userId, name: dto.name.trim(), position: dto.position ?? count },
    });
    return { id: habit.id };
  }

  async updateHabit(userId: string, id: string, dto: SaveHabitDto) {
    await this.findHabit(userId, id);
    await this.prisma.habit.update({
      where: { id },
      data: {
        name: dto.name.trim(),
        ...(dto.archived !== undefined ? { archived: dto.archived } : {}),
        ...(dto.position !== undefined ? { position: dto.position } : {}),
      },
    });
    return { id };
  }

  async removeHabit(userId: string, id: string) {
    await this.findHabit(userId, id);
    await this.prisma.habit.delete({ where: { id } });
    return { deleted: true };
  }

  async checkHabit(userId: string, id: string, day: string, done: boolean) {
    await this.findHabit(userId, id);
    const date = this.checkDay(day);
    if (done) {
      await this.prisma.habitCheck.upsert({
        where: { habitId_day: { habitId: id, day: date } },
        create: { habitId: id, day: date },
        update: {},
      });
    } else {
      await this.prisma.habitCheck.deleteMany({
        where: { habitId: id, day: date },
      });
    }
    return { done };
  }

  /** Só pode haver um jejum a decorrer de cada vez, e os jejuns não se sobrepõem. */
  async createFast(userId: string, dto: SaveFastDto) {
    const data = this.fastData(dto);
    await this.checkFastOverlap(userId, data.startAt, data.endAt);
    const fast = await this.prisma.fast.create({ data: { userId, ...data } });
    return toFastView(fast);
  }

  async updateFast(userId: string, id: string, dto: SaveFastDto) {
    await this.findFast(userId, id);
    const data = this.fastData(dto);
    await this.checkFastOverlap(userId, data.startAt, data.endAt, id);
    const fast = await this.prisma.fast.update({ where: { id }, data });
    return toFastView(fast);
  }

  /** Recusa um jejum que se sobreponha a outro (um a decorrer não tem fim). */
  private async checkFastOverlap(
    userId: string,
    startAt: Date,
    endAt: Date | null,
    exceptId?: string,
  ) {
    const clash = await this.prisma.fast.findFirst({
      where: {
        userId,
        ...(exceptId ? { id: { not: exceptId } } : {}),
        ...(endAt ? { startAt: { lt: endAt } } : {}),
        OR: [{ endAt: null }, { endAt: { gt: startAt } }],
      },
      select: { endAt: true },
    });
    if (!clash) return;
    if (!endAt && !clash.endAt) {
      throw new BadRequestException({
        code: 'HEALTH_FAST_OPEN',
        message: 'Já tens um jejum a decorrer. Termina-o primeiro.',
      });
    }
    throw new BadRequestException({
      code: 'HEALTH_FAST_OVERLAP',
      message: 'Este jejum sobrepõe-se a outro já registado.',
    });
  }

  async removeFast(userId: string, id: string) {
    await this.findFast(userId, id);
    await this.prisma.fast.delete({ where: { id } });
    return { deleted: true };
  }

  private fastData(dto: SaveFastDto) {
    const startAt = new Date(dto.startAt);
    const endAt = dto.endAt ? new Date(dto.endAt) : null;
    if (endAt && endAt <= startAt) {
      throw new BadRequestException({
        code: 'HEALTH_FAST_DATES',
        message: 'O fim do jejum tem de ser depois do início.',
      });
    }
    return {
      startAt,
      endAt,
      targetHours: dto.targetHours,
      notes: dto.notes?.trim() || null,
    };
  }

  /** Um dia AAAA-MM-DD que exista mesmo (31 de fevereiro ou o mês 13 são recusados). */
  private checkDay(day: string) {
    const date = DAY_PATTERN.test(day) ? dateOnly(day)! : null;
    if (!date || Number.isNaN(date.getTime()) || dayOf(date) !== day) {
      throw new BadRequestException({
        code: 'HEALTH_DAY',
        message: 'O dia tem de vir como AAAA-MM-DD e existir no calendário.',
      });
    }
    return date;
  }

  private async findHabit(userId: string, id: string) {
    const habit = await this.prisma.habit.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!habit) throw new NotFoundException('Hábito não encontrado');
  }

  private async findFast(userId: string, id: string) {
    const fast = await this.prisma.fast.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!fast) throw new NotFoundException('Jejum não encontrado');
  }
}
