import { offsetMinutes, localDay } from './timeZone';
import { minutePoints } from './readings';
import { addDays } from './addDays';
import { localToday } from './localToday';
import { healthUpcoming } from './healthUpcoming';
import { parseHuaweiActivity } from '../huawei/parseHuaweiActivity';

describe('offsetMinutes', () => {
  it('lê os formatos de fuso conhecidos', () => {
    expect(offsetMinutes('+0100')).toBe(60);
    expect(offsetMinutes('+01:00')).toBe(60);
    expect(offsetMinutes('-0330')).toBe(-210);
    expect(offsetMinutes('+1')).toBe(60);
    expect(offsetMinutes('UTC+0200')).toBe(120);
    expect(offsetMinutes('Z')).toBe(0);
    expect(offsetMinutes(null)).toBe(0);
  });

  it('usa o instante num nome IANA (hora de verão)', () => {
    expect(
      offsetMinutes('Europe/Lisbon', Date.parse('2026-07-01T12:00Z')),
    ).toBe(60);
    expect(
      offsetMinutes('Europe/Lisbon', Date.parse('2026-01-01T12:00Z')),
    ).toBe(0);
  });

  it('fica em UTC num formato desconhecido', () => {
    expect(offsetMinutes('qualquer coisa')).toBe(0);
  });
});

describe('localToday / addDays', () => {
  it('conta o dia na hora de Portugal', () => {
    // 23:30 UTC em julho já é o dia seguinte em Lisboa
    expect(localToday(new Date('2026-07-01T23:30:00Z'))).toBe('2026-07-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('minutePoints', () => {
  it('não perde a hora repetida no dia em que a hora recua', () => {
    // 25/10/2026: 01:30 local acontece às 00:30Z (+0100) e às 01:30Z (+0000)
    const first = Date.parse('2026-10-25T00:30:00Z');
    const second = Date.parse('2026-10-25T01:30:00Z');
    const points = minutePoints([
      [first, 60, '+0100'],
      [second, 80, '+0000'],
    ]);
    expect(points).toEqual([[90, 70]]);
    expect(localDay(first, '+0100')).toBe('2026-10-25');
  });

  it('o mesmo instante repetido fica uma vez', () => {
    const at = Date.parse('2026-05-01T10:00:00Z');
    expect(
      minutePoints([
        [at, 60, '+0100'],
        [at + 10_000, 62, '+0100'],
      ]),
    ).toEqual([[660, 62]]);
  });
});

describe('parseHuaweiActivity', () => {
  it('não soma a dobrar um minuto repetido', () => {
    const at = Date.parse('2026-05-01T10:00:00Z');
    const [day] = parseHuaweiActivity({
      activity: [
        [at, 100, 70, 5000, '+0100'],
        [at, 100, 70, 5000, '+0100'],
        [at + 60_000, 50, 35, 2000, '+0100'],
      ],
    });
    expect(day.steps).toBe(150);
    expect(day.activeMinutes).toBe(2);
  });
});

describe('healthUpcoming', () => {
  it('a troca das lentes de hoje (hora de Portugal) não está em atraso', () => {
    const items = healthUpcoming(
      {
        appointments: [],
        vaccines: [],
        lenses: [
          {
            id: 'l1',
            startDate: new Date('2026-07-01T00:00:00Z'),
            replaceDays: 1,
          },
        ],
      },
      new Date('2026-07-01T23:30:00Z'),
    );
    expect(items).toEqual([
      expect.objectContaining({
        kind: 'LENS',
        date: '2026-07-02',
        overdue: false,
      }),
    ]);
  });
});
