import { dayTimeline, DaySources } from './dayTimeline';

const from = new Date('2027-01-01T00:00:00Z');
const to = new Date('2027-01-02T00:00:00Z');

const empty = (): DaySources => ({
  sleep: [],
  weights: [],
  water: [],
  meals: [],
  intakes: [],
  workouts: [],
  diary: [],
  fasts: [],
  vitals: [],
  appointments: [],
  exams: [],
  vaccines: [],
  doses: [],
  from,
  to,
});

describe('dayTimeline', () => {
  it('ordena por hora e deixa o que não tem hora no fim', () => {
    const sources = empty();
    sources.vaccines = [{ id: 'v', name: 'Gripe', dose: null }];
    sources.water = [
      {
        id: 'w2',
        drankAt: new Date('2027-01-01T15:00:00Z'),
        ml: 250,
      },
      {
        id: 'w1',
        drankAt: new Date('2027-01-01T09:00:00Z'),
        ml: 500,
      },
    ] as DaySources['water'];
    expect(dayTimeline(sources).map((entry) => entry.id)).toEqual([
      'w1',
      'w2',
      'v',
    ]);
  });

  it('parte o jejum no início e no fim, só se forem neste dia', () => {
    const sources = empty();
    sources.fasts = [
      {
        id: 'f',
        userId: 'u',
        startAt: new Date('2026-12-31T20:00:00Z'),
        endAt: new Date('2027-01-01T12:00:00Z'),
        targetHours: 16,
        notes: null,
      },
    ];
    const items = dayTimeline(sources);
    expect(items.map((entry) => entry.kind)).toEqual(['FAST_END']);
    expect(items[0].value).toBe(16);
  });

  it('deixa a nota do dia (DAY) de fora', () => {
    const sources = empty();
    sources.diary = [
      {
        id: 'd',
        kind: 'DAY',
        at: new Date('2027-01-01T21:00:00Z'),
        condition: null,
      },
    ] as DaySources['diary'];
    expect(dayTimeline(sources)).toEqual([]);
  });
});
