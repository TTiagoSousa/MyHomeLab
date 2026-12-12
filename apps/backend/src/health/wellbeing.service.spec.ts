import { BadRequestException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { WellbeingService } from './wellbeing.service';

const fastRow = (startAt: string, endAt: string | null) => ({
  id: 'f1',
  startAt: new Date(startAt),
  endAt: endAt ? new Date(endAt) : null,
  targetHours: 16,
  notes: null,
});

const build = (clash: unknown = null) => {
  const prisma = {
    moodEntry: { upsert: jest.fn() },
    fast: {
      findFirst: jest.fn().mockResolvedValue(clash),
      create: jest.fn().mockImplementation(({ data }: { data: object }) => ({
        id: 'n',
        ...data,
      })),
    },
  };
  return {
    prisma,
    service: new WellbeingService(prisma as unknown as PrismaService),
  };
};

describe('WellbeingService', () => {
  it('recusa dias que não existem', async () => {
    const { service, prisma } = build();
    const mood = { mood: 3, energy: 3, motivation: 3 };
    await expect(service.saveMood('u', '2026-02-31', mood)).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.saveMood('u', '2026-13-01', mood)).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.moodEntry.upsert).not.toHaveBeenCalled();
  });

  it('recusa um jejum que se sobrepõe a outro', async () => {
    const { service, prisma } = build(
      fastRow('2026-05-01T20:00:00Z', '2026-05-02T12:00:00Z'),
    );
    await expect(
      service.createFast('u', {
        startAt: '2026-05-02T10:00:00Z',
        endAt: '2026-05-02T20:00:00Z',
        targetHours: 16,
      }),
    ).rejects.toMatchObject({
      response: { code: 'HEALTH_FAST_OVERLAP' },
    });
    expect(prisma.fast.create).not.toHaveBeenCalled();
  });

  it('só um jejum a decorrer de cada vez', async () => {
    const { service } = build(fastRow('2026-05-01T20:00:00Z', null));
    await expect(
      service.createFast('u', {
        startAt: '2026-05-02T20:00:00Z',
        targetHours: 16,
      }),
    ).rejects.toMatchObject({ response: { code: 'HEALTH_FAST_OPEN' } });
  });

  it('aceita um jejum sem conflitos', async () => {
    const { service } = build();
    await expect(
      service.createFast('u', {
        startAt: '2026-05-02T20:00:00Z',
        endAt: '2026-05-03T12:00:00Z',
        targetHours: 16,
      }),
    ).resolves.toMatchObject({ hours: 16 });
  });
});
