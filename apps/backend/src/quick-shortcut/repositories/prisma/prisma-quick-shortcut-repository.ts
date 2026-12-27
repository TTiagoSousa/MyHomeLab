import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { IntakeItem, QuickShortcut } from 'src/generated/prisma/client/client';
import {
  QuickShortcutData,
  QuickShortcutRepository,
  QuickShortcutTotals,
} from '../quick-shortcut-repository';

@Injectable()
export class PrismaQuickShortcutRepository implements QuickShortcutRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAllByUser(userId: string): Promise<QuickShortcut[]> {
    return this.prisma.quickShortcut.findMany({
      where: { userId },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async wasSeeded(userId: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { quickShortcutsSeededAt: true },
    });
    return Boolean(user?.quickShortcutsSeededAt);
  }

  async markSeeded(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { quickShortcutsSeededAt: new Date() },
    });
  }

  async findById(id: string): Promise<QuickShortcut | null> {
    return this.prisma.quickShortcut.findUnique({ where: { id } });
  }

  async maxPosition(userId: string): Promise<number | null> {
    const last = await this.prisma.quickShortcut.findFirst({
      where: { userId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    return last?.position ?? null;
  }

  async create(
    data: QuickShortcutData & { userId: string; position: number },
  ): Promise<QuickShortcut> {
    return this.prisma.quickShortcut.create({ data });
  }

  async createMany(
    data: (QuickShortcutData & { userId: string; position: number })[],
  ): Promise<void> {
    await this.prisma.quickShortcut.createMany({ data });
  }

  async update(
    id: string,
    data: Partial<QuickShortcutData>,
  ): Promise<QuickShortcut> {
    return this.prisma.quickShortcut.update({ where: { id }, data });
  }

  async delete(id: string): Promise<void> {
    await this.prisma.quickShortcut.delete({ where: { id } });
  }

  // Numa transação: uma ordem a meio deixava dois atalhos na mesma posição.
  async setPositions(ids: string[]): Promise<void> {
    await this.prisma.$transaction(
      ids.map((id, position) =>
        this.prisma.quickShortcut.update({ where: { id }, data: { position } }),
      ),
    );
  }

  async findIntakeItem(userId: string, id: string): Promise<IntakeItem | null> {
    return this.prisma.intakeItem.findFirst({ where: { id, userId } });
  }

  // Os registos de hoje já guardam o dia local (a coluna `day`), por isso basta
  // compará-lo com o dia pedido.
  async totalsOf(userId: string, day: Date): Promise<QuickShortcutTotals> {
    const [intakes, water, weighing, lastWeighing, mood] = await Promise.all([
      this.prisma.intakeEntry.findMany({
        where: { userId, day },
        select: { presetId: true, itemId: true, quantity: true },
      }),
      this.prisma.waterEntry.aggregate({
        where: { userId, day },
        _sum: { ml: true },
      }),
      this.prisma.weightEntry.findFirst({
        where: { userId, day, weightKg: { not: null } },
        orderBy: { measuredAt: 'desc' },
        select: { weightKg: true },
      }),
      this.prisma.weightEntry.findFirst({
        where: { userId, weightKg: { not: null } },
        orderBy: { measuredAt: 'desc' },
        select: { weightKg: true },
      }),
      this.prisma.moodEntry.findUnique({
        where: { userId_day: { userId, day } },
        select: { mood: true, energy: true, motivation: true, note: true },
      }),
    ]);
    return {
      intakes,
      waterMl: water._sum.ml ?? 0,
      weightKg: weighing?.weightKg ?? null,
      lastWeightKg: lastWeighing?.weightKg ?? null,
      mood,
    };
  }
}
