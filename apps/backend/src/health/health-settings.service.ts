import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { SaveHealthSettingsDto } from './dto/save-health-settings.dto';
import { HealthCalendarService } from './health-calendar.service';

/** As definições da Saúde (calendário, avisos, metas): uma linha por utilizador, criada ao gravar. */
@Injectable()
export class HealthSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calendar: HealthCalendarService,
  ) {}

  async get(userId: string) {
    const settings = await this.prisma.healthSettings.findUnique({
      where: { userId },
    });
    return {
      calendarName: settings?.calendarName ?? null,
      calendarReminders: settings?.calendarReminders ?? [1440, 120],
      disabledReminders: settings?.disabledReminders ?? [],
      quietStart: settings?.quietStart ?? null,
      quietEnd: settings?.quietEnd ?? null,
      waterGoalMl: settings?.waterGoalMl ?? null,
      goals: (settings?.goals as Record<string, number> | null) ?? {},
    };
  }

  /** Só muda o que vem; mudar o calendário volta a pôr (ou a tirar) as consultas lá. */
  async save(userId: string, dto: SaveHealthSettingsDto) {
    const before = await this.get(userId);
    const data = {
      ...(dto.calendarName !== undefined && {
        calendarName: dto.calendarName?.trim() || null,
      }),
      ...(dto.calendarReminders !== undefined && {
        calendarReminders: [...new Set(dto.calendarReminders)].sort(
          (a, b) => b - a,
        ),
      }),
      ...(dto.disabledReminders !== undefined && {
        disabledReminders: [...new Set(dto.disabledReminders)],
      }),
      ...(dto.quietStart !== undefined && { quietStart: dto.quietStart }),
      ...(dto.quietEnd !== undefined && { quietEnd: dto.quietEnd }),
      ...(dto.waterGoalMl !== undefined && { waterGoalMl: dto.waterGoalMl }),
      ...(dto.goals !== undefined && { goals: { ...dto.goals } }),
    };
    await this.prisma.healthSettings.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
    const after = await this.get(userId);
    if (
      before.calendarName !== after.calendarName ||
      before.calendarReminders.join() !== after.calendarReminders.join()
    ) {
      await this.calendar.sync(userId);
    }
    return after;
  }
}
