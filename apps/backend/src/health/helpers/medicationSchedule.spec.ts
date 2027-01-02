import {
  dosesPerDay,
  lisbonInstant,
  scheduledDoses,
  takenOnDay,
} from './medicationSchedule';

const base = {
  id: 'm',
  times: ['08:00', '20:00'],
  weekdays: [] as number[],
  everyDays: 1,
  asNeeded: false,
  startDate: null as Date | null,
  endDate: null as Date | null,
};

describe('lisbonInstant', () => {
  it('no inverno Lisboa é UTC', () => {
    expect(lisbonInstant('2027-01-15', '08:00').toISOString()).toBe(
      '2027-01-15T08:00:00.000Z',
    );
  });

  it('no verão Lisboa é UTC+1', () => {
    expect(lisbonInstant('2027-07-15', '08:00').toISOString()).toBe(
      '2027-07-15T07:00:00.000Z',
    );
  });

  it('no dia da mudança de hora (28/03/2027) as 08:00 já são de verão', () => {
    expect(lisbonInstant('2027-03-28', '08:00').toISOString()).toBe(
      '2027-03-28T07:00:00.000Z',
    );
  });
});

describe('takenOnDay', () => {
  it('respeita o início e o fim', () => {
    const source = {
      ...base,
      startDate: new Date('2027-01-10T00:00:00Z'),
      endDate: new Date('2027-01-12T00:00:00Z'),
    };
    expect(takenOnDay(source, '2027-01-09')).toBe(false);
    expect(takenOnDay(source, '2027-01-10')).toBe(true);
    expect(takenOnDay(source, '2027-01-13')).toBe(false);
  });

  it('dia sim dia não a contar do início', () => {
    const source = {
      ...base,
      everyDays: 2,
      startDate: new Date('2027-01-10T00:00:00Z'),
    };
    expect(takenOnDay(source, '2027-01-10')).toBe(true);
    expect(takenOnDay(source, '2027-01-11')).toBe(false);
    expect(takenOnDay(source, '2027-01-12')).toBe(true);
  });

  it('só nos dias da semana escolhidos (2027-01-11 é segunda)', () => {
    const source = { ...base, weekdays: [1] };
    expect(takenOnDay(source, '2027-01-11')).toBe(true);
    expect(takenOnDay(source, '2027-01-12')).toBe(false);
  });

  it('os SOS nunca têm tomas marcadas', () => {
    expect(takenOnDay({ ...base, asNeeded: true }, '2027-01-11')).toBe(false);
  });
});

describe('scheduledDoses', () => {
  it('lista as tomas por ordem, nos dias pedidos', () => {
    const doses = scheduledDoses([base], '2027-01-10', '2027-01-11');
    expect(doses.map((dose) => `${dose.day} ${dose.time}`)).toEqual([
      '2027-01-10 08:00',
      '2027-01-10 20:00',
      '2027-01-11 08:00',
      '2027-01-11 20:00',
    ]);
  });
});

describe('dosesPerDay', () => {
  it('conta as horas, os dias da semana e o intervalo', () => {
    expect(dosesPerDay({ ...base, timesPerDay: null })).toBe(2);
    expect(dosesPerDay({ ...base, everyDays: 2, timesPerDay: null })).toBe(1);
    expect(
      dosesPerDay({ ...base, times: [], weekdays: [1], timesPerDay: 1 }),
    ).toBeCloseTo(1 / 7);
  });
});
