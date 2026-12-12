import { localDay, localMinute } from '../helpers/timeZone';

/**
 * Um minuto de atividade da pasta "Sport per minute merged data":
 * [instante em ms, passos, distância em m, calorias em cal, fuso "+0100"].
 * Só existem minutos com atividade — contá-los dá os minutos ativos do dia.
 */
export type ActivityMinute = [number, number, number, number, string | null];

export interface HuaweiActivityPayload {
  activity: ActivityMinute[];
}

export interface ParsedActivityDay {
  day: string;
  timeZone: string | null;
  steps: number;
  distanceM: number;
  calories: number;
  activeMinutes: number;
  hourly: number[];
}

const isMinute = (entry: unknown): entry is ActivityMinute =>
  Array.isArray(entry) &&
  typeof entry[0] === 'number' &&
  [entry[1], entry[2], entry[3]].every(
    (value) =>
      typeof value === 'number' && Number.isFinite(value) && value >= 0,
  );

/**
 * Soma os minutos por dia local: passos, distância, calorias (em kcal),
 * minutos ativos e os passos de cada hora (para o gráfico do dia).
 */
export function parseHuaweiActivity(
  payload: HuaweiActivityPayload,
): ParsedActivityDay[] {
  const days = new Map<string, ParsedActivityDay & { calorieTotal: number }>();

  // O mesmo minuto pode vir repetido (ficheiros sobrepostos ou dois aparelhos):
  // fica um por minuto, o com mais passos, para não somar a dobrar.
  const byMinute = new Map<number, ActivityMinute>();
  for (const minute of (payload?.activity ?? []).filter(isMinute)) {
    const key = Math.floor(minute[0] / 60_000);
    const kept = byMinute.get(key);
    if (!kept || minute[1] > kept[1]) byMinute.set(key, minute);
  }

  for (const minute of byMinute.values()) {
    const [time, steps, distance, calories, timeZone] = minute;
    const day = localDay(time, timeZone);
    let entry = days.get(day);
    if (!entry) {
      entry = {
        day,
        timeZone: timeZone ?? null,
        steps: 0,
        distanceM: 0,
        calories: 0,
        activeMinutes: 0,
        hourly: new Array<number>(24).fill(0),
        calorieTotal: 0,
      };
      days.set(day, entry);
    }
    entry.steps += steps;
    entry.activeMinutes += 1;
    entry.distanceM += distance;
    entry.calorieTotal += calories;
    entry.hourly[Math.floor(localMinute(time, timeZone) / 60)] += steps;
    entry.timeZone = timeZone ?? entry.timeZone;
  }

  return [...days.values()]
    .map(({ calorieTotal, ...entry }) => ({
      ...entry,
      distanceM: Math.round(entry.distanceM),
      calories: Math.round(calorieTotal / 1000),
    }))
    .sort((a, b) => a.day.localeCompare(b.day));
}
