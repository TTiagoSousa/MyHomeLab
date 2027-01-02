export interface HeartZoneSeconds {
  easy: number;
  moderate: number;
  hard: number;
  peak: number;
}

/** Os limites (bpm) a partir dos quais começa cada zona, e a FC máxima de onde saem. */
export interface HeartZoneLimits {
  maxHeartRate: number;
  /** true = a FC máxima foi estimada pela idade (ou é a de omissão), não indicada. */
  estimated: boolean;
  moderate: number;
  hard: number;
  peak: number;
}

/** Sem idade nem FC máxima indicada, usa-se esta (dá zonas perto das antigas 120/140/160). */
const DEFAULT_MAX_HEART_RATE = 190;

/**
 * Percentagens da FC máxima onde começa cada zona: moderado a partir de 64 %,
 * intenso a partir de 77 % e máximo a partir de 90 % (os cortes do ACSM para
 * esforço moderado, vigoroso e quase máximo). Os "minutos intensos" somam as
 * duas últimas.
 */
const ZONE_SHARES = { moderate: 0.64, hard: 0.77, peak: 0.9 };

/** A FC máxima: a indicada no perfil ou a estimada pela idade (Tanaka: 208 − 0,7 × idade). */
export function heartZoneLimits(input: {
  maxHeartRate: number | null;
  age: number | null;
}): HeartZoneLimits {
  const estimated = !input.maxHeartRate;
  const maxHeartRate =
    input.maxHeartRate ||
    (input.age ? Math.round(208 - 0.7 * input.age) : DEFAULT_MAX_HEART_RATE);
  return {
    maxHeartRate,
    estimated,
    moderate: Math.round(maxHeartRate * ZONE_SHARES.moderate),
    hard: Math.round(maxHeartRate * ZONE_SHARES.hard),
    peak: Math.round(maxHeartRate * ZONE_SHARES.peak),
  };
}

export function zoneOf(
  bpm: number,
  limits: HeartZoneLimits,
): keyof HeartZoneSeconds {
  if (bpm >= limits.peak) return 'peak';
  if (bpm >= limits.hard) return 'hard';
  if (bpm >= limits.moderate) return 'moderate';
  return 'easy';
}

/**
 * Os segundos em cada zona de uma série [segundos desde o início, bpm]: cada
 * leitura vale até à seguinte (ou ao fim, se vier endSecond), no máximo
 * maxGapSeconds (pausas e buracos não somam tempo).
 */
export function heartZonesOf(
  points: [number, number][],
  limits: HeartZoneLimits,
  maxGapSeconds: number,
  endSecond?: number,
): HeartZoneSeconds | null {
  const last = endSecond == null ? points.length - 1 : points.length;
  if (last < 1) return null;
  const zones: HeartZoneSeconds = { easy: 0, moderate: 0, hard: 0, peak: 0 };
  for (let index = 0; index < last; index++) {
    const next = points[index + 1]?.[0] ?? endSecond ?? points[index][0];
    const gap = Math.min(next - points[index][0], maxGapSeconds);
    zones[zoneOf(points[index][1], limits)] += Math.max(gap, 0);
  }
  return zones;
}

/**
 * O intervalo típico entre pontos de uma série já reduzida (a mediana): ao
 * recalcular as zonas a partir da série guardada, o buraco máximo não pode ser
 * menor do que isto, senão perdia-se tempo.
 */
export function typicalStep(points: [number, number][]) {
  const steps = points
    .slice(1)
    .map((point, index) => point[0] - points[index][0])
    .sort((a, b) => a - b);
  return steps.length ? steps[Math.floor(steps.length / 2)] : 0;
}
