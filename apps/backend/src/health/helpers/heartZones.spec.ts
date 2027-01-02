import { heartZoneLimits, heartZonesOf, typicalStep } from './heartZones';
import { countedWorkouts } from '../exercise.service';
import { Workout } from 'src/generated/prisma/client/client';

describe('heartZoneLimits', () => {
  it('estima a FC máxima pela idade (Tanaka)', () => {
    const limits = heartZoneLimits({ maxHeartRate: null, age: 30 });
    expect(limits).toEqual({
      maxHeartRate: 187,
      estimated: true,
      moderate: 120,
      hard: 144,
      peak: 168,
    });
  });

  it('usa a FC máxima do perfil quando existe', () => {
    const limits = heartZoneLimits({ maxHeartRate: 200, age: 30 });
    expect(limits.estimated).toBe(false);
    expect(limits.hard).toBe(154);
  });

  it('sem idade usa 190', () => {
    expect(
      heartZoneLimits({ maxHeartRate: null, age: null }).maxHeartRate,
    ).toBe(190);
  });
});

describe('heartZonesOf', () => {
  const limits = heartZoneLimits({ maxHeartRate: 200, age: null });

  it('cada leitura vale até à seguinte, com buraco máximo', () => {
    const zones = heartZonesOf(
      [
        [0, 100],
        [30, 130],
        [60, 160],
        [400, 185],
      ],
      limits,
      60,
    );
    expect(zones).toEqual({ easy: 30, moderate: 30, hard: 60, peak: 0 });
  });

  it('com fim, a última leitura vale até ao fim', () => {
    const zones = heartZonesOf([[0, 185]], limits, 300, 120);
    expect(zones).toEqual({ easy: 0, moderate: 0, hard: 0, peak: 120 });
  });

  it('sem pontos suficientes devolve null', () => {
    expect(heartZonesOf([[0, 100]], limits, 60)).toBeNull();
  });

  it('typicalStep é a mediana dos intervalos', () => {
    expect(
      typicalStep([
        [0, 1],
        [10, 1],
        [20, 1],
        [100, 1],
      ]),
    ).toBe(10);
  });
});

describe('countedWorkouts', () => {
  const workout = (fields: Partial<Workout>) =>
    ({
      id: 'x',
      parentId: null,
      hidden: false,
      durationSec: 1800,
      ...fields,
    }) as Workout;

  it('tira os escondidos, as partes de sessões escondidas e os soltos curtos', () => {
    const counted = countedWorkouts([
      workout({ id: 'a' }),
      workout({ id: 'b', hidden: true }),
      workout({ id: 'c', parentId: 'b', durationSec: 60 }),
      workout({ id: 'd', durationSec: 25 }),
      workout({ id: 'e' }),
      workout({ id: 'f', parentId: 'e', durationSec: 60 }),
    ]);
    expect(counted.map((item) => item.id)).toEqual(['a', 'e', 'f']);
  });
});
