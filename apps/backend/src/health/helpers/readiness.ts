import { addDays } from './addDays';

export type SignalLevel = 'GOOD' | 'OK' | 'LOW';

export interface ReadinessSignal {
  key: 'SLEEP' | 'HRV' | 'RESTING_HR';
  value: number;
  baseline: number;
  level: SignalLevel;
}

export interface Readiness {
  day: string;
  verdict: 'GOOD' | 'EASY' | 'REST';
  signals: ReadinessSignal[];
}

export interface DayValue {
  day: string;
  value: number;
}

const BASELINE_DAYS = 14;
const MIN_BASELINE = 5;

const average = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/** O valor de hoje (ou de ontem) e a média dos 14 dias antes; sem base suficiente, nada. */
const compare = (series: DayValue[], today: string) => {
  const latest =
    series.find((entry) => entry.day === today) ??
    series.find((entry) => entry.day === addDays(today, -1));
  if (!latest) return null;
  const from = addDays(latest.day, -BASELINE_DAYS);
  const before = series
    .filter((entry) => entry.day >= from && entry.day < latest.day)
    .map((entry) => entry.value);
  if (before.length < MIN_BASELINE) return null;
  return { day: latest.day, value: latest.value, baseline: average(before) };
};

/** Mais é melhor (sono, VFC): ≥ 95% da média é bom, ≥ 85% é normal. */
const higherIsBetter = (value: number, baseline: number): SignalLevel =>
  value >= baseline * 0.95 ? 'GOOD' : value >= baseline * 0.85 ? 'OK' : 'LOW';

/** Menos é melhor (batimento em repouso): até +2 bpm é bom, até +5 é normal. */
const lowerIsBetter = (value: number, baseline: number): SignalLevel =>
  value <= baseline + 2 ? 'GOOD' : value <= baseline + 5 ? 'OK' : 'LOW';

/**
 * A prontidão do dia, simples e explicável: o sono da última noite, a VFC e o
 * batimento em repouso, cada um contra a média pessoal dos 14 dias antes. Dois
 * sinais baixos → descansar; um → ir com calma; senão, dia bom para treinar.
 * Sem o sono de hoje (ou de ontem) com base suficiente, não há prontidão.
 */
export function readiness(
  sleep: DayValue[],
  hrv: DayValue[],
  restingHr: DayValue[],
  today: string,
): Readiness | null {
  const sleepNow = compare(sleep, today);
  if (!sleepNow) return null;
  const signals: ReadinessSignal[] = [
    {
      key: 'SLEEP',
      value: Math.round(sleepNow.value),
      baseline: Math.round(sleepNow.baseline),
      level: higherIsBetter(sleepNow.value, sleepNow.baseline),
    },
  ];
  const hrvNow = compare(hrv, today);
  if (hrvNow)
    signals.push({
      key: 'HRV',
      value: Math.round(hrvNow.value),
      baseline: Math.round(hrvNow.baseline),
      level: higherIsBetter(hrvNow.value, hrvNow.baseline),
    });
  const restingNow = compare(restingHr, today);
  if (restingNow)
    signals.push({
      key: 'RESTING_HR',
      value: Math.round(restingNow.value),
      baseline: Math.round(restingNow.baseline),
      level: lowerIsBetter(restingNow.value, restingNow.baseline),
    });
  const low = signals.filter((signal) => signal.level === 'LOW').length;
  return {
    day: sleepNow.day,
    verdict: low >= 2 ? 'REST' : low === 1 ? 'EASY' : 'GOOD',
    signals,
  };
}
