import { healthLog } from './healthLogTools';

const services = () => ({
  weight: { create: jest.fn(() => Promise.resolve({ id: 'w-1' })) },
  body: { mergeMeasurement: jest.fn(() => Promise.resolve()) },
});

const run = (fake: ReturnType<typeof services>, input: object) =>
  healthLog(fake as never, 'user-1', input as never);

describe('health_log: pesagem e medidas', () => {
  it('uma pesagem leva o peso e a composição toda numa só chamada', async () => {
    const fake = services();
    const reply = await run(fake, {
      kind: 'weight',
      date: '2026-12-20',
      time: '08:15',
      weightKg: 82.456,
      bodyFatPct: 18.4,
      muscleKg: 63.2,
      visceralFat: 9,
      waterPct: 56.1,
      bmrKcal: 1820,
      waistCm: 90,
    });
    expect(fake.weight.create).toHaveBeenCalledTimes(1);
    const [userId, dto] = fake.weight.create.mock.calls[0] as unknown as [
      string,
      Record<string, unknown>,
    ];
    expect(userId).toBe('user-1');
    expect(dto).toMatchObject({
      weightKg: 82.46,
      bodyFatPct: 18.4,
      muscleKg: 63.2,
      visceralFat: 9,
      waterPct: 56.1,
      bmrKcal: 1820,
      measuredAt: '2026-12-20T08:15:00.000Z',
      timeZone: '+0000',
    });
    expect(dto).not.toHaveProperty('waistCm');
    expect(reply).toContain('Registada a pesagem de 2026-12-20');
    expect(reply).toContain('bodyFatPct 18.4');
  });

  it('só a composição, sem o peso, também é uma pesagem', async () => {
    const fake = services();
    await run(fake, { kind: 'weight', bodyFatPct: 20 });
    expect(fake.weight.create).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ bodyFatPct: 20 }),
    );
    const [, dto] = fake.weight.create.mock.calls[0] as unknown as [
      string,
      Record<string, unknown>,
    ];
    expect(dto.weightKg).toBeUndefined();
  });

  it('sem nenhum valor não regista e diz o que falta', async () => {
    const fake = services();
    const reply = await run(fake, { kind: 'weight' });
    expect(fake.weight.create).not.toHaveBeenCalled();
    expect(reply).toMatch(/^Não consegui registar: Falta o peso/);
  });

  it('as medidas de fita juntam-se ao dia, com os limites do site', async () => {
    const fake = services();
    const reply = await run(fake, {
      kind: 'body',
      date: '2026-12-20',
      waistCm: 88.44,
      neckCm: 38,
      weightKg: 80,
    });
    expect(fake.body.mergeMeasurement).toHaveBeenCalledWith(
      'user-1',
      new Date('2026-12-20T00:00:00Z'),
      { waistCm: 88.4, neckCm: 38 },
    );
    expect(reply).toContain('Registadas as medidas de 2026-12-20');

    const wrong = await run(fake, { kind: 'body', waistCm: 900 });
    expect(wrong).toMatch(/^Não consegui registar: O valor de waistCm/);
    const empty = await run(fake, { kind: 'body' });
    expect(empty).toMatch(/^Não consegui registar: Falta/);
    expect(fake.body.mergeMeasurement).toHaveBeenCalledTimes(1);
  });
});
