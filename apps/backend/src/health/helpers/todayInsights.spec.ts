import { dayStreak } from './dayStreak';
import { healthCorrelations, DayFacts } from './healthCorrelations';
import { readiness } from './readiness';
import { trainingForm } from './trainingForm';
import { addDays } from './addDays';

const today = '2027-01-20';
const series = (days: number, value: (index: number) => number) =>
  Array.from({ length: days }, (_, index) => ({
    day: addDays(today, -index),
    value: value(index),
  }));

describe('readiness', () => {
  it('sem base de 5 dias não diz nada', () => {
    expect(
      readiness(
        series(3, () => 420),
        [],
        [],
        today,
      ),
    ).toBeNull();
  });

  it('dois sinais baixos → descansar', () => {
    const sleep = series(15, (index) => (index === 0 ? 300 : 450));
    const hrv = series(15, (index) => (index === 0 ? 30 : 50));
    const resting = series(15, () => 55);
    const result = readiness(sleep, hrv, resting, today)!;
    expect(result.verdict).toBe('REST');
    expect(result.signals.map((signal) => signal.level)).toEqual([
      'LOW',
      'LOW',
      'GOOD',
    ]);
  });

  it('usa a noite de ontem se hoje ainda não há', () => {
    const sleep = series(15, () => 450).slice(1);
    expect(readiness(sleep, [], [], today)?.day).toBe(addDays(today, -1));
  });
});

describe('trainingForm', () => {
  it('muito de repente → descansar', () => {
    const workouts = [
      ...series(7, () => 60),
      { day: addDays(today, -20), value: 60 },
    ];
    expect(trainingForm(workouts, today)?.advice).toBe('REST');
  });

  it('sem base semanal de 1 h → nada', () => {
    expect(trainingForm([{ day: today, value: 30 }], today)).toBeNull();
  });
});

describe('healthCorrelations', () => {
  it('compara o sono depois de dias com e sem álcool', () => {
    const facts: DayFacts[] = Array.from({ length: 10 }, (_, index) => ({
      day: addDays(today, -index),
      alcoholG: index % 2 === 0 ? 20 : 0,
      caffeineMg: 0,
      sleepMin: 0,
    }));
    facts.forEach((fact) => {
      fact.sleepMin =
        (facts.find((other) => other.day === addDays(fact.day, -1))?.alcoholG ??
          0) > 0
          ? 360
          : 450;
    });
    const alcohol = healthCorrelations(facts).find(
      (entry) => entry.key === 'ALCOHOL_SLEEP',
    );
    expect(alcohol?.difference).toBe(-90);
  });

  it('precisa de 4 dias em cada grupo', () => {
    expect(
      healthCorrelations([{ day: today, alcoholG: 10, sleepMin: 400 }]),
    ).toEqual([]);
  });
});

describe('dayStreak', () => {
  it('conta até ontem se hoje ainda não cumpriu', () => {
    const done = new Set([addDays(today, -1), addDays(today, -2)]);
    expect(dayStreak(done, today)).toBe(2);
  });
});
