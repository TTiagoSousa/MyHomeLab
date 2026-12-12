import { SleepSession } from 'src/generated/prisma/client/client';
import { sleepAverages } from './sleepAverages';

const session = (
  night: string,
  asleepAt: string,
  wakeAt: string,
  asleepMin: number,
  isNap = false,
) =>
  ({
    night: new Date(`${night}T00:00:00Z`),
    asleepAt: new Date(asleepAt),
    wakeAt: new Date(wakeAt),
    timeZone: '+0000',
    isNap,
    asleepMin,
    deepMin: 0,
    lightMin: 0,
    remMin: 0,
    awakeMin: 0,
    latencyMin: null,
    efficiency: null,
    avgHeartRate: null,
    avgHrv: null,
    avgSpo2: null,
    avgBreathRate: null,
  }) as unknown as SleepSession;

describe('sleepAverages', () => {
  it('acordar perto do meio-dia dá a hora certa', () => {
    const averages = sleepAverages([
      session(
        '2026-05-01',
        '2026-05-01T03:00:00Z',
        '2026-05-01T11:50:00Z',
        500,
      ),
      session(
        '2026-05-02',
        '2026-05-02T03:00:00Z',
        '2026-05-02T12:10:00Z',
        500,
      ),
    ]);
    expect(averages.wakeTime).toBe('12:00');
  });

  it('deitar à volta da meia-noite continua a dar 00:00', () => {
    const averages = sleepAverages([
      session(
        '2026-05-01',
        '2026-04-30T23:30:00Z',
        '2026-05-01T07:00:00Z',
        400,
      ),
      session(
        '2026-05-02',
        '2026-05-02T00:30:00Z',
        '2026-05-02T07:00:00Z',
        400,
      ),
    ]);
    expect(averages.bedtime).toBe('00:00');
  });

  it('duas sessões na mesma noite contam como uma', () => {
    const averages = sleepAverages([
      session(
        '2026-05-01',
        '2026-04-30T23:00:00Z',
        '2026-05-01T03:00:00Z',
        230,
      ),
      session(
        '2026-05-01',
        '2026-05-01T03:30:00Z',
        '2026-05-01T07:00:00Z',
        200,
      ),
    ]);
    expect(averages.nights).toBe(1);
    expect(averages.asleepMin).toBe(430);
    expect(averages.wakeTime).toBe('07:00');
  });
});
