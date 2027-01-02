import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  IntakeEntry,
  IntakeItem,
  NotificationKind,
} from 'src/generated/prisma/client/client';
import { NotificationService } from 'src/notification/notification.service';
import {
  SaveIntakeDto,
  SaveIntakeItemDto,
  SaveIntakeLimitDto,
  SaveIntakeSettingsDto,
} from './dto/save-health-logs.dto';
import { intakeLimitAmount } from './helpers/intakeLimitAmount';
import {
  IntakeLimitLike,
  intakeLimitStatus,
} from './helpers/intakeLimitStatus';
import { dayOf } from './helpers/dayOf';
import { localDayDate } from './helpers/localDayDate';
import { roundTo } from './helpers/readings';
import { localToday } from './helpers/localToday';
import { addDays } from './helpers/addDays';
import { intakeDays } from './helpers/intakeDays';
import {
  INTAKE_PRESET_BY_ID,
  INTAKE_PRESETS,
  STANDARD_DRINK_G,
} from './helpers/intakePresets';

const DAY_MS = 24 * 60 * 60 * 1000;

/** O limite de cafeína habitual para adultos saudáveis (EFSA), por omissão. */
const DEFAULT_CAFFEINE_LIMIT_MG = 400;

/** O limite de bebidas padrão por semana usado por omissão. */
const DEFAULT_ALCOHOL_LIMIT_WEEK = 10;

type Dose = Pick<
  IntakeItem,
  'kind' | 'name' | 'volumeMl' | 'caffeineMg' | 'alcoholG'
>;

const toEntryView = (entry: IntakeEntry) => ({
  id: entry.id,
  at: entry.at,
  day: dayOf(entry.day),
  timeZone: entry.timeZone,
  kind: entry.kind,
  name: entry.name,
  presetId: entry.presetId,
  itemId: entry.itemId,
  quantity: entry.quantity,
  volumeMl: entry.volumeMl,
  caffeineMg: entry.caffeineMg,
  alcoholG: entry.alcoholG,
  drinks:
    entry.alcoholG != null
      ? roundTo(entry.alcoholG / STANDARD_DRINK_G, 1)
      : null,
  amount: entry.amount,
  unit: entry.unit,
  notes: entry.notes,
});

const toItemView = (item: IntakeItem) => ({
  id: item.id,
  kind: item.kind,
  name: item.name,
  volumeMl: item.volumeMl,
  caffeineMg: item.caffeineMg,
  alcoholG: item.alcoholG,
  amount: item.amount,
  unit: item.unit,
});

interface LimitRow extends IntakeLimitLike {
  id: string;
  label: string;
  base: boolean;
}

const LIMIT_UNIT: Record<string, string> = {
  CAFFEINE: 'mg',
  ALCOHOL: 'bebidas',
};
const LIMIT_PERIOD_WORD: Record<string, string> = {
  DAY: 'hoje',
  WEEK: 'esta semana',
  MONTH: 'este mês',
};

/** Os dias de registos que chegam para o mês atual e os 30 dias de histórico. */
const LIMIT_LOOKBACK_DAYS = 62;

const times = (value: number | null, quantity: number, digits = 1) =>
  value == null ? null : roundTo(value * quantity, digits);

/**
 * Café, álcool e suplementos: os registos (com editar e apagar), os
 * predefinidos do site, os itens próprios e os limites. Os períodos contam a
 * partir de hoje.
 */
@Injectable()
export class IntakesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
  ) {}

  async intakes(userId: string, days: number) {
    // O período são os últimos `days` dias de calendário (hoje incluído), pelo dia local.
    const today = localToday();
    const since =
      days > 0
        ? { day: { gte: new Date(`${addDays(today, 1 - days)}T00:00:00Z`) } }
        : {};
    const [entries, items, settings, first] = await Promise.all([
      this.prisma.intakeEntry.findMany({
        where: { userId, ...since },
        orderBy: { at: 'desc' },
      }),
      this.prisma.intakeItem.findMany({
        where: { userId },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.intakeSettings.findUnique({ where: { userId } }),
      this.prisma.intakeEntry.findFirst({
        where: { userId },
        orderBy: { day: 'asc' },
        select: { day: true },
      }),
    ]);
    const limitRows = await this.limitRows(userId, settings);
    const limitEntries = await this.limitEntries(userId, today);
    const perDay = intakeDays(entries);
    const average = (values: number[]) =>
      values.length
        ? roundTo(
            values.reduce((sum, value) => sum + value, 0) / values.length,
            1,
          )
        : null;
    // Os dias contam desde o primeiro registo de sempre: quem começou há 3 dias
    // não tem a média do mês dividida por 30.
    const tracked = first
      ? Math.max(
          1,
          Math.round(
            (Date.parse(`${today}T00:00:00Z`) - first.day.getTime()) / DAY_MS,
          ) + 1,
        )
      : 0;
    const counted = Math.max(days > 0 ? Math.min(days, tracked) : tracked, 1);
    const sum = (pick: (day: (typeof perDay)[number]) => number) =>
      perDay.reduce((total, day) => total + pick(day), 0);
    const alcoholDays = perDay.filter((day) => day.alcoholG > 0).length;

    return {
      entries: entries.map(toEntryView),
      days: perDay,
      averages: {
        caffeineMg: roundTo(sum((day) => day.caffeineMg) / counted, 0),
        coffees: roundTo(sum((day) => day.coffees) / counted, 1),
        drinksPerWeek: roundTo((sum((day) => day.drinks) / counted) * 7, 1),
        caffeineDays: average(
          perDay
            .filter((day) => day.caffeineMg > 0)
            .map((day) => day.caffeineMg),
        ),
        alcoholFreeDays:
          days > 0 && first ? Math.max(counted - alcoholDays, 0) : null,
        countedDays: first ? counted : 0,
      },
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      presets: INTAKE_PRESETS.map(({ aliases, ...preset }) => preset),
      items: items.map(toItemView),
      limits: limitRows.map((limit) => ({
        id: limit.id,
        base: limit.base,
        target: limit.target,
        ref: limit.ref,
        label: limit.label,
        max: limit.max,
        period: limit.period,
        ...intakeLimitStatus(limit, limitEntries, today),
      })),
      settings: {
        caffeineLimitMg: settings?.caffeineLimitMg ?? DEFAULT_CAFFEINE_LIMIT_MG,
        alcoholLimitWeek:
          settings?.alcoholLimitWeek ?? DEFAULT_ALCOHOL_LIMIT_WEEK,
        hiddenPresets: settings?.hiddenPresets ?? [],
      },
    };
  }

  async create(userId: string, dto: SaveIntakeDto) {
    const data = await this.entryData(userId, dto);
    const entry = await this.prisma.intakeEntry.create({
      data: { userId, ...data },
    });
    return { ...toEntryView(entry), warnings: await this.warn(userId, entry) };
  }

  async update(userId: string, id: string, dto: SaveIntakeDto) {
    await this.findEntry(userId, id);
    const entry = await this.prisma.intakeEntry.update({
      where: { id },
      data: await this.entryData(userId, dto),
    });
    return { ...toEntryView(entry), warnings: await this.warn(userId, entry) };
  }

  async remove(userId: string, id: string) {
    await this.findEntry(userId, id);
    await this.prisma.intakeEntry.delete({ where: { id } });
    return { deleted: true };
  }

  async createItem(userId: string, dto: SaveIntakeItemDto) {
    const last = await this.prisma.intakeItem.findFirst({
      where: { userId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    const item = await this.prisma.intakeItem.create({
      data: {
        userId,
        position: (last?.position ?? 0) + 1,
        ...this.itemData(dto),
      },
    });
    return toItemView(item);
  }

  async updateItem(userId: string, id: string, dto: SaveIntakeItemDto) {
    await this.findItem(userId, id);
    const item = await this.prisma.intakeItem.update({
      where: { id },
      data: this.itemData(dto),
    });
    return toItemView(item);
  }

  /** Apaga o item; os registos feitos com ele ficam, com os valores que tinham. */
  async removeItem(userId: string, id: string) {
    await this.findItem(userId, id);
    await this.prisma.intakeItem.delete({ where: { id } });
    return { deleted: true };
  }

  async saveLimit(userId: string, dto: SaveIntakeLimitDto, id?: string) {
    const needsRef = dto.target === 'PRESET' || dto.target === 'ITEM';
    if (needsRef && !dto.ref) {
      throw new BadRequestException({
        code: 'HEALTH_INTAKE_LIMIT_REF',
        message: 'Escolhe o consumo a que o limite se aplica.',
      });
    }
    if (dto.target === 'PRESET' && !INTAKE_PRESET_BY_ID.has(dto.ref ?? ''))
      throw new BadRequestException({
        code: 'HEALTH_INTAKE_PRESET',
        message: 'Esse consumo predefinido não existe.',
      });
    if (dto.target === 'ITEM') await this.findItem(userId, dto.ref ?? '');
    const data = {
      target: dto.target,
      ref: needsRef ? (dto.ref ?? null) : null,
      label: dto.label.trim(),
      max: dto.max,
      period: dto.period,
    };
    if (id) {
      await this.findLimit(userId, id);
      return this.prisma.intakeLimit.update({ where: { id }, data });
    }
    const last = await this.prisma.intakeLimit.findFirst({
      where: { userId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    return this.prisma.intakeLimit.create({
      data: { userId, position: (last?.position ?? 0) + 1, ...data },
    });
  }

  async removeLimit(userId: string, id: string) {
    await this.findLimit(userId, id);
    await this.prisma.intakeLimit.delete({ where: { id } });
    return { deleted: true };
  }

  /**
   * Os limites: os dois principais das definições (cafeína por dia e álcool
   * por semana, se forem maiores que zero) e os próprios.
   */
  private async limitRows(
    userId: string,
    settings?: {
      caffeineLimitMg: number | null;
      alcoholLimitWeek: number | null;
    } | null,
  ): Promise<LimitRow[]> {
    const saved =
      settings === undefined
        ? await this.prisma.intakeSettings.findUnique({ where: { userId } })
        : settings;
    const caffeine = saved?.caffeineLimitMg ?? DEFAULT_CAFFEINE_LIMIT_MG;
    const alcohol = saved?.alcoholLimitWeek ?? DEFAULT_ALCOHOL_LIMIT_WEEK;
    const own = await this.prisma.intakeLimit.findMany({
      where: { userId },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
    const base: LimitRow[] = [];
    if (caffeine > 0)
      base.push({
        id: 'base-caffeine',
        base: true,
        target: 'CAFFEINE',
        ref: null,
        label: 'Cafeína',
        max: caffeine,
        period: 'DAY',
      });
    if (alcohol > 0)
      base.push({
        id: 'base-alcohol',
        base: true,
        target: 'ALCOHOL',
        ref: null,
        label: 'Álcool',
        max: alcohol,
        period: 'WEEK',
      });
    return [...base, ...own.map((limit) => ({ ...limit, base: false }))];
  }

  private limitEntries(userId: string, day: string) {
    return this.prisma.intakeEntry.findMany({
      where: {
        userId,
        day: {
          gte: new Date(`${addDays(day, -LIMIT_LOOKBACK_DAYS)}T00:00:00Z`),
          lte: new Date(`${addDays(day, 31)}T00:00:00Z`),
        },
      },
      select: {
        day: true,
        presetId: true,
        itemId: true,
        quantity: true,
        caffeineMg: true,
        alcoholG: true,
      },
    });
  }

  /**
   * Os limites que este registo passou (no período dele). Cada um abre também
   * um aviso nas notificações (um por limite e período, para chegar à app).
   */
  private async warn(userId: string, entry: IntakeEntry) {
    const day = dayOf(entry.day) ?? localToday();
    const [limits, entries] = await Promise.all([
      this.limitRows(userId),
      this.limitEntries(userId, day),
    ]);
    const warnings = limits
      .filter((limit) => intakeLimitAmount(limit, entry) > 0)
      .map((limit) => ({
        limit,
        status: intakeLimitStatus(limit, entries, day),
      }))
      .filter(({ status }) => status.over)
      .map(({ limit, status }) => ({
        id: limit.id,
        label: limit.label,
        target: limit.target,
        period: limit.period,
        max: limit.max,
        value: status.value,
        start: status.start,
      }));
    for (const warning of warnings) {
      const unit = LIMIT_UNIT[warning.target] ?? '';
      await this.notifications.openUserSubject({
        userId,
        subject: `intake-limit:${warning.id}:${warning.start}`,
        kind: NotificationKind.AGENT_NOTICE,
        title: 'Limite passado',
        message: `⚠️ ${warning.label}: ${warning.value}${unit ? ` ${unit}` : ''} ${LIMIT_PERIOD_WORD[warning.period] ?? ''}, acima do limite de ${warning.max}${unit ? ` ${unit}` : ''}.`,
      });
    }
    return warnings;
  }

  private async findLimit(userId: string, id: string) {
    const limit = await this.prisma.intakeLimit.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!limit) throw new NotFoundException('Limite não encontrado');
  }

  async saveSettings(userId: string, dto: SaveIntakeSettingsDto) {
    const data = {
      ...(dto.caffeineLimitMg !== undefined
        ? { caffeineLimitMg: dto.caffeineLimitMg }
        : {}),
      ...(dto.alcoholLimitWeek !== undefined
        ? { alcoholLimitWeek: dto.alcoholLimitWeek }
        : {}),
      ...(dto.hiddenPresets !== undefined
        ? {
            hiddenPresets: dto.hiddenPresets.filter((id) =>
              INTAKE_PRESET_BY_ID.has(id),
            ),
          }
        : {}),
    };
    const settings = await this.prisma.intakeSettings.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
    return {
      caffeineLimitMg: settings.caffeineLimitMg ?? DEFAULT_CAFFEINE_LIMIT_MG,
      alcoholLimitWeek: settings.alcoholLimitWeek ?? DEFAULT_ALCOHOL_LIMIT_WEEK,
      hiddenPresets: settings.hiddenPresets,
    };
  }

  /**
   * Os campos de um registo. A dose vem do predefinido, do item próprio ou do
   * próprio formulário; os totais que vierem no formulário ganham aos
   * calculados.
   */
  private async entryData(userId: string, dto: SaveIntakeDto) {
    const quantity = dto.quantity ?? 1;
    let dose: Dose | null = null;
    let presetId: string | null = null;
    let itemId: string | null = null;

    if (dto.presetId) {
      const preset = INTAKE_PRESET_BY_ID.get(dto.presetId);
      if (!preset) {
        throw new BadRequestException({
          code: 'HEALTH_INTAKE_PRESET',
          message: 'Esse consumo predefinido não existe.',
        });
      }
      dose = preset;
      presetId = preset.id;
    } else if (dto.itemId) {
      dose = await this.findItem(userId, dto.itemId);
      itemId = dto.itemId;
    }

    const kind = dto.kind ?? dose?.kind;
    const name = dto.name?.trim() || dose?.name;
    if (!kind || !name) {
      throw new BadRequestException({
        code: 'HEALTH_INTAKE_EMPTY',
        message:
          'Indica o que tomaste (um predefinido, um item teu ou o nome e o tipo).',
      });
    }

    const pick = (field: 'volumeMl' | 'caffeineMg' | 'alcoholG') =>
      dto[field] !== undefined
        ? dto[field]
        : times(dose?.[field] ?? null, quantity, field === 'volumeMl' ? 0 : 1);
    const at = new Date(dto.at);
    return {
      at,
      day: localDayDate(at, dto.timeZone),
      timeZone: dto.timeZone,
      kind,
      name,
      presetId,
      itemId,
      quantity,
      volumeMl: pick('volumeMl'),
      caffeineMg: kind === 'CAFFEINE' ? pick('caffeineMg') : null,
      alcoholG: kind === 'ALCOHOL' ? pick('alcoholG') : null,
      notes: dto.notes?.trim() || null,
    };
  }

  private itemData(dto: SaveIntakeItemDto) {
    return {
      kind: dto.kind,
      name: dto.name.trim(),
      volumeMl: dto.volumeMl ?? null,
      caffeineMg: dto.kind === 'CAFFEINE' ? (dto.caffeineMg ?? null) : null,
      alcoholG: dto.kind === 'ALCOHOL' ? (dto.alcoholG ?? null) : null,
    };
  }

  private async findEntry(userId: string, id: string) {
    const entry = await this.prisma.intakeEntry.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!entry) throw new NotFoundException('Registo não encontrado');
  }

  private async findItem(userId: string, id: string) {
    const item = await this.prisma.intakeItem.findFirst({
      where: { id, userId },
    });
    if (!item) throw new NotFoundException('Item não encontrado');
    return item;
  }
}
