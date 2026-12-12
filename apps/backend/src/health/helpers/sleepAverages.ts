import { SleepSession } from 'src/generated/prisma/client/client';
import { localMinute } from './timeZone';

export interface SleepAverages {
  nights: number;
  from: string | null;
  to: string | null;
  asleepMin: number | null;
  deepPct: number | null;
  lightPct: number | null;
  remPct: number | null;
  awakeMin: number | null;
  latencyMin: number | null;
  efficiency: number | null;
  bedtime: string | null;
  wakeTime: string | null;
  avgHeartRate: number | null;
  avgHrv: number | null;
  avgSpo2: number | null;
  avgBreathRate: number | null;
  naps: { count: number; avgMin: number | null };
}

const average = (values: (number | null)[], digits = 0) => {
  const present = values.filter((entry): entry is number => entry != null);
  if (!present.length) return null;
  const factor = 10 ** digits;
  return (
    Math.round((present.reduce((a, b) => a + b, 0) / present.length) * factor) /
    factor
  );
};

/**
 * A hora média de um relógio, como média circular: 23:30 e 00:30 dão 00:00 e
 * 11:50 e 12:10 dão 12:00 (a média simples de minutos falhava num dos casos).
 */
const averageClock = (dates: Date[], timeZones: (string | null)[]) => {
  if (!dates.length) return null;
  let x = 0;
  let y = 0;
  dates.forEach((date, index) => {
    const angle = (localMinute(date, timeZones[index]) / 1440) * 2 * Math.PI;
    x += Math.cos(angle);
    y += Math.sin(angle);
  });
  const angle = Math.atan2(y, x);
  const mean =
    Math.round(
      ((angle < 0 ? angle + 2 * Math.PI : angle) / (2 * Math.PI)) * 1440,
    ) % 1440;
  return `${String(Math.floor(mean / 60)).padStart(2, '0')}:${String(mean % 60).padStart(2, '0')}`;
};

/**
 * Junta as sessões da mesma noite (acordar a meio dá duas): os minutos somam-se,
 * deitar é o da primeira e acordar o da última, os sinais do corpo pesam pelos
 * minutos dormidos.
 */
const mergeNights = (sessions: SleepSession[]): SleepSession[] => {
  const byNight = new Map<string, SleepSession[]>();
  for (const session of sessions) {
    const key = session.night.toISOString().slice(0, 10);
    byNight.set(key, [...(byNight.get(key) ?? []), session]);
  }
  return [...byNight.values()].map((group) => {
    if (group.length === 1) return group[0];
    const sorted = [...group].sort(
      (a, b) => a.asleepAt.getTime() - b.asleepAt.getTime(),
    );
    const total = (pick: (session: SleepSession) => number) =>
      sorted.reduce((sum, session) => sum + pick(session), 0);
    const weighted = (pick: (session: SleepSession) => number | null) => {
      const present = sorted.filter((session) => pick(session) != null);
      const weight = present.reduce(
        (sum, session) => sum + Math.max(session.asleepMin, 1),
        0,
      );
      return weight
        ? present.reduce(
            (sum, session) =>
              sum + pick(session)! * Math.max(session.asleepMin, 1),
            0,
          ) / weight
        : null;
    };
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    return {
      ...first,
      wakeAt: last.wakeAt,
      asleepMin: total((session) => session.asleepMin),
      deepMin: total((session) => session.deepMin),
      lightMin: total((session) => session.lightMin),
      remMin: total((session) => session.remMin),
      awakeMin: total((session) => session.awakeMin),
      efficiency: weighted((session) => session.efficiency),
      avgHeartRate: weighted((session) => session.avgHeartRate),
      avgHrv: weighted((session) => session.avgHrv),
      avgSpo2: weighted((session) => session.avgSpo2),
      avgBreathRate: weighted((session) => session.avgBreathRate),
    };
  });
};

const percentOf = (part: number, total: number) =>
  total > 0 ? (part / total) * 100 : null;

/**
 * As médias de um conjunto de sessões: as noites (uma por dia, mesmo que o
 * relógio a tenha partido em várias sessões) contam para tudo, as sestas à parte.
 */
export function sleepAverages(sessions: SleepSession[]): SleepAverages {
  const nights = mergeNights(sessions.filter((session) => !session.isNap));
  const naps = sessions.filter((session) => session.isNap);
  const staged = nights.filter(
    (night) => night.deepMin + night.lightMin + night.remMin > 0,
  );
  const days = nights
    .map((night) => night.night.toISOString().slice(0, 10))
    .sort();

  return {
    nights: nights.length,
    from: days[0] ?? null,
    to: days[days.length - 1] ?? null,
    asleepMin: average(nights.map((night) => night.asleepMin)),
    deepPct: average(
      staged.map((night) => percentOf(night.deepMin, night.asleepMin)),
    ),
    lightPct: average(
      staged.map((night) => percentOf(night.lightMin, night.asleepMin)),
    ),
    remPct: average(
      staged.map((night) => percentOf(night.remMin, night.asleepMin)),
    ),
    awakeMin: average(staged.map((night) => night.awakeMin)),
    latencyMin: average(nights.map((night) => night.latencyMin)),
    efficiency: average(nights.map((night) => night.efficiency)),
    bedtime: averageClock(
      nights.map((night) => night.asleepAt),
      nights.map((night) => night.timeZone),
    ),
    wakeTime: averageClock(
      nights.map((night) => night.wakeAt),
      nights.map((night) => night.timeZone),
    ),
    avgHeartRate: average(nights.map((night) => night.avgHeartRate)),
    avgHrv: average(nights.map((night) => night.avgHrv)),
    avgSpo2: average(nights.map((night) => night.avgSpo2)),
    avgBreathRate: average(
      nights.map((night) => night.avgBreathRate),
      1,
    ),
    naps: {
      count: naps.length,
      avgMin: average(naps.map((nap) => nap.asleepMin)),
    },
  };
}
