import { HeartRateDay } from 'src/generated/prisma/client/client';
import { offsetMinutes } from './timeZone';
import { HeartZoneLimits, HeartZoneSeconds, heartZonesOf } from './heartZones';

export interface WorkoutHeartRate {
  heartRate: [number, number][];
  avg: number;
  min: number;
  max: number;
  zones: HeartZoneSeconds;
}

/** Entre duas leituras do dia conta-se no máximo isto (o relógio não mede sempre ao minuto). */
const MAX_GAP_SECONDS = 300;

/**
 * O batimento importado (pontos por minuto do dia local) que cai dentro de um
 * treino manual, como [segundos desde o início, bpm], com a média, o mínimo, o
 * máximo e o tempo em cada zona. Sem leituras no intervalo devolve null.
 */
export function workoutHeartRate(
  workout: {
    startAt: Date;
    timeZone: string | null;
    durationSec: number;
  },
  days: Pick<HeartRateDay, 'day' | 'points'>[],
  limits: HeartZoneLimits,
): WorkoutHeartRate | null {
  const localStart =
    workout.startAt.getTime() + offsetMinutes(workout.timeZone) * 60_000;
  const heartRate: [number, number][] = [];
  for (const row of days) {
    const points = Array.isArray(row.points)
      ? (row.points as [number, number][])
      : [];
    for (const [minute, bpm] of points) {
      const second = Math.round(
        (row.day.getTime() + minute * 60_000 - localStart) / 1000,
      );
      if (second >= 0 && second <= workout.durationSec && bpm > 0)
        heartRate.push([second, bpm]);
    }
  }
  if (!heartRate.length) return null;
  heartRate.sort((a, b) => a[0] - b[0]);

  const values = heartRate.map((point) => point[1]);
  const zones = heartZonesOf(
    heartRate,
    limits,
    MAX_GAP_SECONDS,
    workout.durationSec,
  )!;
  return {
    heartRate,
    avg: Math.round(values.reduce((a, b) => a + b, 0) / values.length),
    min: Math.min(...values),
    max: Math.max(...values),
    zones,
  };
}
