import {
  cleanRecurrence,
  nextOccurrence,
  occurrencesBetween,
  parseRecurrence,
} from './recurrence';

const at = (iso: string) => new Date(iso);

describe('repetições do Calendário', () => {
  it('lê e volta a escrever a RRULE', () => {
    expect(cleanRecurrence('RRULE:freq=weekly;byday=MO,WE;interval=2')).toBe(
      'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE',
    );
    expect(cleanRecurrence('')).toBeNull();
    expect(() => cleanRecurrence('FREQ=SECONDLY')).toThrow();
    expect(parseRecurrence('FREQ=MONTHLY;BYDAY=-1FR')?.byDay).toEqual([
      { day: 5, nth: -1 },
    ]);
  });

  it('sem repetição devolve o próprio evento se tocar o intervalo', () => {
    const event = {
      startAt: at('2026-12-15T10:00:00Z'),
      endAt: at('2026-12-15T11:00:00Z'),
      allDay: false,
      recurrence: null,
    };
    expect(
      occurrencesBetween(
        event,
        at('2026-12-15T00:00:00Z'),
        at('2026-12-16T00:00:00Z'),
      ),
    ).toHaveLength(1);
    expect(
      occurrencesBetween(
        event,
        at('2026-12-16T00:00:00Z'),
        at('2026-12-17T00:00:00Z'),
      ),
    ).toHaveLength(0);
  });

  it('semanal às segundas e quartas, menos um dia apagado', () => {
    const event = {
      startAt: at('2026-12-14T10:00:00Z'),
      endAt: at('2026-12-14T11:00:00Z'),
      allDay: false,
      recurrence: 'FREQ=WEEKLY;BYDAY=MO,WE',
      exdates: [at('2026-12-16T10:00:00Z')],
    };
    const list = occurrencesBetween(
      event,
      at('2026-12-14T00:00:00Z'),
      at('2026-12-28T00:00:00Z'),
    ).map((occ) => occ.start.toISOString().slice(0, 10));
    expect(list).toEqual(['2026-12-14', '2026-12-21', '2026-12-23']);
  });

  it('mantém a hora de Lisboa na mudança para o horário de verão', () => {
    const event = {
      startAt: at('2027-03-26T10:00:00Z'),
      endAt: at('2027-03-26T11:00:00Z'),
      allDay: false,
      recurrence: 'FREQ=DAILY;COUNT=4',
    };
    const list = occurrencesBetween(
      event,
      at('2027-03-01T00:00:00Z'),
      at('2027-04-30T00:00:00Z'),
    ).map((occ) => occ.start.toISOString());
    expect(list).toEqual([
      '2027-03-26T10:00:00.000Z',
      '2027-03-27T10:00:00.000Z',
      '2027-03-28T09:00:00.000Z',
      '2027-03-29T09:00:00.000Z',
    ]);
  });

  it('mensal na última sexta e anual, de dia inteiro', () => {
    const monthly = {
      startAt: at('2026-12-25T00:00:00Z'),
      endAt: at('2026-12-26T00:00:00Z'),
      allDay: true,
      recurrence: 'FREQ=MONTHLY;BYDAY=-1FR;UNTIL=20270301',
    };
    expect(
      occurrencesBetween(
        monthly,
        at('2026-12-01T00:00:00Z'),
        at('2027-06-01T00:00:00Z'),
      ).map((occ) => occ.start.toISOString().slice(0, 10)),
    ).toEqual(['2026-12-25', '2027-01-29', '2027-02-26']);
    const birthday = {
      startAt: at('2024-02-29T00:00:00Z'),
      endAt: at('2024-03-01T00:00:00Z'),
      allDay: true,
      recurrence: 'FREQ=YEARLY',
    };
    expect(
      nextOccurrence(
        birthday,
        at('2025-01-01T00:00:00Z'),
        2000,
      )?.start.toISOString(),
    ).toBe('2028-02-29T00:00:00.000Z');
  });
});
