import { addDays } from './addDays';

/** O que se sabe de um dia (cada campo pode faltar). */
export interface DayFacts {
  day: string;
  /** O sono da noite que acaba neste dia (acordou neste dia). */
  sleepMin?: number;
  restingHr?: number;
  caffeineMg?: number;
  alcoholG?: number;
  workoutMin?: number;
  mood?: number;
  painMax?: number;
}

export type CorrelationKey =
  | 'CAFFEINE_SLEEP'
  | 'ALCOHOL_SLEEP'
  | 'ALCOHOL_RESTING_HR'
  | 'WORKOUT_MOOD'
  | 'SHORT_SLEEP_PAIN';

export interface Correlation {
  key: CorrelationKey;
  /** A média com o fator e sem ele. */
  withValue: number;
  withoutValue: number;
  withDays: number;
  withoutDays: number;
  difference: number;
}

const MIN_DAYS = 4;
const MUCH_CAFFEINE_MG = 200;
const SHORT_SLEEP_MIN = 390;

const average = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * Compara dois grupos de dias: a média do efeito nos dias com o fator e nos
 * sem. Só entra se cada grupo tiver pelo menos 4 dias — e, mesmo assim, é uma
 * comparação simples: pode ser coincidência.
 */
const compare = (
  key: CorrelationKey,
  pairs: { factor: boolean; effect: number }[],
  digits = 0,
): Correlation | null => {
  const withGroup = pairs
    .filter((pair) => pair.factor)
    .map((pair) => pair.effect);
  const withoutGroup = pairs
    .filter((pair) => !pair.factor)
    .map((pair) => pair.effect);
  if (withGroup.length < MIN_DAYS || withoutGroup.length < MIN_DAYS)
    return null;
  const round = (value: number) =>
    Math.round(value * 10 ** digits) / 10 ** digits;
  const withValue = round(average(withGroup));
  const withoutValue = round(average(withoutGroup));
  return {
    key,
    withValue,
    withoutValue,
    withDays: withGroup.length,
    withoutDays: withoutGroup.length,
    difference: round(withValue - withoutValue),
  };
};

/**
 * As correlações simples: cafeína (≥ 200 mg) e álcool → o sono da noite a
 * seguir; álcool → o repouso do dia seguinte; treino → o humor do mesmo dia;
 * noite curta (< 6 h 30) → a dor mais forte do dia. Os dias sem registo do
 * fator contam como "sem" só quando esse dia tem algum consumo registado
 * (para não tomar um dia esquecido por um dia sem café).
 */
export function healthCorrelations(facts: DayFacts[]): Correlation[] {
  const byDay = new Map(facts.map((fact) => [fact.day, fact]));
  const next = (day: string) => byDay.get(addDays(day, 1));
  const logged = (fact: DayFacts) =>
    fact.caffeineMg !== undefined || fact.alcoholG !== undefined;

  const pairs = (
    pick: (fact: DayFacts) => { factor: boolean; effect?: number } | null,
  ) =>
    facts.flatMap((fact) => {
      const pair = pick(fact);
      return pair && pair.effect !== undefined
        ? [{ factor: pair.factor, effect: pair.effect }]
        : [];
    });

  return [
    compare(
      'CAFFEINE_SLEEP',
      pairs((fact) =>
        logged(fact)
          ? {
              factor: (fact.caffeineMg ?? 0) >= MUCH_CAFFEINE_MG,
              effect: next(fact.day)?.sleepMin,
            }
          : null,
      ),
    ),
    compare(
      'ALCOHOL_SLEEP',
      pairs((fact) =>
        logged(fact)
          ? {
              factor: (fact.alcoholG ?? 0) > 0,
              effect: next(fact.day)?.sleepMin,
            }
          : null,
      ),
    ),
    compare(
      'ALCOHOL_RESTING_HR',
      pairs((fact) =>
        logged(fact)
          ? {
              factor: (fact.alcoholG ?? 0) > 0,
              effect: next(fact.day)?.restingHr,
            }
          : null,
      ),
      1,
    ),
    compare(
      'WORKOUT_MOOD',
      pairs((fact) =>
        fact.mood !== undefined
          ? { factor: (fact.workoutMin ?? 0) >= 20, effect: fact.mood }
          : null,
      ),
      1,
    ),
    compare(
      'SHORT_SLEEP_PAIN',
      pairs((fact) =>
        fact.sleepMin !== undefined
          ? {
              factor: fact.sleepMin < SHORT_SLEEP_MIN,
              effect: fact.painMax ?? 0,
            }
          : null,
      ),
      1,
    ),
  ].filter((entry): entry is Correlation => entry !== null);
}
