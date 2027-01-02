import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { addDays } from 'src/health/helpers/addDays';
import { HEALTH_TIME_ZONE } from 'src/health/helpers/localToday';
import { localDay } from 'src/health/helpers/timeZone';
import { healthPoints } from './helpers/healthPoints';
import { pointStats } from './helpers/pointStats';

/** Os minutos antes e depois da sessão que o gráfico mostra (para se ver a diferença). */
export const HEALTH_MARGIN_MIN = 15;

interface SessionWindow {
  id: string;
  startAt: Date;
  endAt: Date | null;
}

/**
 * Os dados do relógio (batimento, stress, HRV e oxigénio) à volta de uma
 * sessão. Lê os dias da Huawei que tocam na janela; se ainda não
 * sincronizaram, as séries vêm vazias e aparecem quando chegarem.
 */
@Injectable()
export class ActivityHealthService {
  constructor(private readonly prisma: PrismaService) {}

  async session(userId: string, session: SessionWindow, now = new Date()) {
    const start = session.startAt.getTime();
    const end = (session.endAt ?? now).getTime();
    const from = start - HEALTH_MARGIN_MIN * 60_000;
    const to = end + HEALTH_MARGIN_MIN * 60_000;
    const days = this.daysBetween(from, to);
    const where = { userId, day: { in: days } };
    const [heart, stress, oxygen] = await Promise.all([
      this.prisma.heartRateDay.findMany({
        where,
        select: { day: true, timeZone: true, points: true, hrvPoints: true },
      }),
      this.prisma.stressDay.findMany({
        where,
        select: { day: true, timeZone: true, points: true },
      }),
      this.prisma.bloodOxygenDay.findMany({
        where,
        select: { day: true, timeZone: true, points: true },
      }),
    ]);
    const series = {
      heart: healthPoints(heart, from, to),
      hrv: healthPoints(
        heart.map((row) => ({ ...row, points: row.hrvPoints })),
        from,
        to,
      ),
      stress: healthPoints(stress, from, to),
      oxygen: healthPoints(oxygen, from, to),
    };
    const during = (points: [number, number][]) =>
      pointStats(points, start, end);
    return {
      from: new Date(from),
      to: new Date(to),
      marginMin: HEALTH_MARGIN_MIN,
      series,
      stats: {
        heart: during(series.heart),
        heartBefore: pointStats(series.heart, from, start),
        hrv: during(series.hrv),
        stress: during(series.stress),
        oxygen: during(series.oxygen),
      },
    };
  }

  /** O batimento médio e o máximo de cada sessão (para a lista), numa consulta só. */
  async heartSummaries(
    userId: string,
    sessions: SessionWindow[],
    now = new Date(),
  ) {
    if (!sessions.length)
      return new Map<string, { avg: number; max: number }>();
    const days = [
      ...new Set(
        sessions.flatMap((session) =>
          this.daysBetween(
            session.startAt.getTime(),
            (session.endAt ?? now).getTime(),
          ),
        ),
      ),
    ];
    const rows = await this.prisma.heartRateDay.findMany({
      where: { userId, day: { in: days } },
      select: { day: true, timeZone: true, points: true },
    });
    const result = new Map<string, { avg: number; max: number }>();
    for (const session of sessions) {
      const start = session.startAt.getTime();
      const end = (session.endAt ?? now).getTime();
      const stats = pointStats(healthPoints(rows, start, end), start, end);
      if (stats) result.set(session.id, { avg: stats.avg, max: stats.max });
    }
    return result;
  }

  /** Os dias (como Date à meia-noite UTC) que uma janela toca, com um de folga de cada lado por causa do fuso. */
  private daysBetween(from: number, to: number) {
    const first = addDays(localDay(from, HEALTH_TIME_ZONE), -1);
    const last = addDays(localDay(to, HEALTH_TIME_ZONE), 1);
    const days: Date[] = [];
    for (let day = first; day <= last; day = addDays(day, 1)) {
      days.push(new Date(`${day}T00:00:00Z`));
      if (days.length > 40) break;
    }
    return days;
  }
}
