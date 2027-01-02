import { HEALTH_TIME_ZONE } from 'src/health/helpers/localToday';
import { offsetMinutes } from 'src/health/helpers/timeZone';

export interface HealthDayRow {
  day: Date;
  timeZone: string | null;
  points: unknown;
}

/**
 * Os pontos [[minuto do dia, valor]] dos dias do relógio passados a instantes
 * ([ms, valor]) e cortados à janela [from, to]. O minuto é da hora local do
 * dia, por isso volta-se a UTC com o fuso guardado nesse dia.
 */
export function healthPoints(
  rows: HealthDayRow[],
  from: number,
  to: number,
): [number, number][] {
  const result: [number, number][] = [];
  for (const row of rows) {
    if (!Array.isArray(row.points)) continue;
    const midnight = row.day.getTime();
    const offset = offsetMinutes(
      row.timeZone ?? HEALTH_TIME_ZONE,
      midnight + 12 * 3_600_000,
    );
    for (const point of row.points as unknown[]) {
      if (!Array.isArray(point)) continue;
      const [minute, value] = point as [unknown, unknown];
      if (typeof minute !== 'number' || typeof value !== 'number') continue;
      const at = midnight + (minute - offset) * 60_000;
      if (at >= from && at <= to) result.push([at, value]);
    }
  }
  return result.sort((a, b) => a[0] - b[0]);
}
