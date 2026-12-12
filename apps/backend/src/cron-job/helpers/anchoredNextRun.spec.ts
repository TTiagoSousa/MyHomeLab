import { anchoredNextRun } from './anchoredNextRun';
import {
  AUTO_PAUSE_AFTER,
  BACKOFF_AFTER,
  cronBackoffNextRun,
} from './cronBackoff';

const at = (iso: string) => new Date(iso);

describe('anchoredNextRun', () => {
  it('semanal fica à mesma hora de Lisboa depois da mudança de hora', () => {
    // 10:00 em Lisboa no inverno (UTC+0); a semana seguinte já é verão (UTC+1).
    const planned = at('2026-03-22T10:00:00Z');
    expect(
      anchoredNextRun(
        10080,
        planned,
        at('2026-03-22T10:00:30Z'),
      )?.toISOString(),
    ).toBe('2026-03-29T09:00:00.000Z');
  });

  it('conta a partir da vez marcada, não de quando começou', () => {
    const planned = at('2026-12-04T10:00:00Z');
    const now = at('2026-12-04T10:00:40Z');
    expect(anchoredNextRun(60, planned, now)?.toISOString()).toBe(
      '2026-12-04T11:00:00.000Z',
    );
  });

  it('salta as voltas perdidas e fica sempre no futuro', () => {
    const planned = at('2026-12-04T10:00:00Z');
    const now = at('2026-12-04T13:30:00Z');
    expect(anchoredNextRun(60, planned, now)?.toISOString()).toBe(
      '2026-12-04T14:00:00.000Z',
    );
    expect(
      anchoredNextRun(60, planned, at('2026-12-04T14:00:00Z'))?.toISOString(),
    ).toBe('2026-12-04T15:00:00.000Z');
  });

  it('sem vez marcada conta a partir de agora; desligada não tem próxima', () => {
    const now = at('2026-12-04T10:07:00Z');
    expect(anchoredNextRun(15, null, now)?.toISOString()).toBe(
      '2026-12-04T10:22:00.000Z',
    );
    expect(anchoredNextRun(0, now, now)).toBeNull();
  });

  it('todos os dias com hora: a próxima vez a essa hora de Lisboa', () => {
    const planned = at('2026-12-04T05:00:00Z');
    const now = at('2026-12-04T05:00:30Z');
    expect(anchoredNextRun(1440, planned, now, '05:00')?.toISOString()).toBe(
      '2026-12-05T05:00:00.000Z',
    );
  });
});

describe('cronBackoffNextRun', () => {
  const now = at('2026-12-04T10:00:00Z');
  const planned = at('2026-12-04T10:01:00Z');

  it('as primeiras falhas ficam na vez normal', () => {
    expect(cronBackoffNextRun(planned, 1, 1, now)).toBe(planned);
    expect(cronBackoffNextRun(planned, BACKOFF_AFTER - 1, 1, now)).toBe(
      planned,
    );
  });

  it('a partir da 3.ª falha seguida espera 2, 4, 8… intervalos', () => {
    const minutes = (failCount: number) =>
      (cronBackoffNextRun(planned, failCount, 1, now).getTime() -
        now.getTime()) /
      60_000;
    expect(minutes(3)).toBe(2);
    expect(minutes(4)).toBe(4);
    expect(minutes(5)).toBe(8);
  });

  it('nunca passa de um dia (ou de um intervalo, se for maior)', () => {
    const hourly = cronBackoffNextRun(planned, 9, 60, now);
    expect((hourly.getTime() - now.getTime()) / 60_000).toBe(1440);
    const weekly = cronBackoffNextRun(planned, 9, 10080, now);
    expect((weekly.getTime() - now.getTime()) / 60_000).toBe(10080);
  });

  it('pausa sozinha depois das falhas de backoff', () => {
    expect(AUTO_PAUSE_AFTER).toBeGreaterThan(BACKOFF_AFTER);
  });
});
