import { localDay, localMinute } from './timeZone';

/** Uma leitura já extraída do export pelo browser: [instante em ms, valor, fuso "+0100"]. */
export type Reading = [number, number, string | null];

export const isReading = (entry: unknown): entry is Reading =>
  Array.isArray(entry) &&
  typeof entry[0] === 'number' &&
  typeof entry[1] === 'number' &&
  Number.isFinite(entry[1]) &&
  entry[1] > 0;

/** Agrupa as leituras por dia local, uma lista por dia. */
export function byDay(readings: Reading[]): Map<string, Reading[]> {
  const days = new Map<string, Reading[]>();
  for (const reading of readings) {
    const day = localDay(reading[0], reading[2]);
    const list = days.get(day);
    if (list) list.push(reading);
    else days.set(day, [reading]);
  }
  return days;
}

/** Arredonda a N casas decimais. */
export const roundTo = (value: number, digits = 0) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/**
 * Um ponto por minuto do dia, por ordem. A Huawei às vezes repete o mesmo
 * minuto (fica a última leitura); no dia em que a hora recua, a hora repetida
 * traz duas leituras para o mesmo minuto local e fica a média das duas, em vez
 * de uma apagar a outra.
 */
export function minutePoints(
  readings: Reading[],
  digits = 0,
): [number, number][] {
  const byInstant = new Map<number, Reading>();
  for (const reading of readings) {
    byInstant.set(Math.floor(reading[0] / 60_000), reading);
  }
  const byMinute = new Map<number, number[]>();
  for (const [time, value, timeZone] of byInstant.values()) {
    const minute = localMinute(time, timeZone);
    const list = byMinute.get(minute);
    if (list) list.push(value);
    else byMinute.set(minute, [value]);
  }
  return [...byMinute.entries()]
    .map(
      ([minute, values]) =>
        [
          minute,
          roundTo(values.reduce((a, b) => a + b, 0) / values.length, digits),
        ] as [number, number],
    )
    .sort((a, b) => a[0] - b[0]);
}
