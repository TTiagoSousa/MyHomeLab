import { PrismaService } from 'src/prisma/prisma.service';
import { AppUpdateService } from 'src/app-update/app-update.service';
import { NotificationService } from 'src/notification/notification.service';
import { AgentScheduleService } from './agent-schedule.service';

const update = {
  id: 'upd-1',
  userId: 'user-1',
  link: { type: 'APP' as const, targetId: 'acc-1' },
  label: 'Nextcloud 31.0.1',
};

const setup = (input: {
  existing?: Record<string, unknown> | null;
  busy?: number;
  credential?: Record<string, unknown> | null;
}) => {
  const create = jest.fn(() => Promise.resolve({}));
  const updateSchedule = jest.fn(() => Promise.resolve({}));
  const prisma = {
    agentSchedule: {
      findUnique: () => Promise.resolve(input.existing ?? null),
      count: jest.fn(() => Promise.resolve(input.busy ?? 0)),
      create,
      update: updateSchedule,
    },
    agent: { findFirst: () => Promise.resolve({ key: 'infra' }) },
    aiCredential: {
      findFirst: () => Promise.resolve(input.credential ?? null),
      update: jest.fn(),
    },
    aiUsage: {
      findMany: () =>
        Promise.resolve([
          {
            model: 'outro',
            tokensIn: 0,
            tokensOut: 1_000_000,
            cacheRead: 0,
            cacheWrite: 0,
          },
        ]),
    },
  } as unknown as PrismaService;
  const notifications = {
    openUserSubject: jest.fn(() => Promise.resolve()),
  } as unknown as NotificationService;
  const service = new AgentScheduleService(
    prisma,
    {} as AppUpdateService,
    notifications,
  );
  return { service, create, updateSchedule };
};

describe('AgentScheduleService.scheduleStudy', () => {
  it('a correr não volta a marcar, mesmo desligado (o claim desliga os de uma vez)', async () => {
    const { service, create, updateSchedule } = setup({
      existing: {
        id: 's-1',
        enabled: false,
        title: 'Estudar Nextcloud',
        nextRunAt: null,
        runs: [{ id: 'run-1', status: 'RUNNING' }],
      },
    });
    await service.scheduleStudy(update);
    expect(create).not.toHaveBeenCalled();
    expect(updateSchedule).not.toHaveBeenCalled();
  });

  it('já à espera de correr não volta a marcar', async () => {
    const { service, create, updateSchedule } = setup({
      existing: {
        id: 's-1',
        enabled: true,
        title: 'Estudar Nextcloud',
        nextRunAt: new Date(Date.now() - 1000),
        runs: [],
      },
    });
    await service.scheduleStudy(update);
    expect(create).not.toHaveBeenCalled();
    expect(updateSchedule).not.toHaveBeenCalled();
  });

  it('um de cada vez por utilizador: outro estudo à espera ou a correr, este espera', async () => {
    const { service, create } = setup({ busy: 1 });
    await service.scheduleStudy(update);
    expect(create).not.toHaveBeenCalled();
  });

  it('com o limite da IA atingido não marca', async () => {
    const { service, create } = setup({
      credential: {
        id: 'c',
        monthlyBudget: 5,
        budgetHardStop: true,
        budgetWarnedAt: null,
      },
    });
    await service.scheduleStudy(update);
    expect(create).not.toHaveBeenCalled();
  });

  it('livre: marca o "Estudar …" para já', async () => {
    const { service, create } = setup({});
    await service.scheduleStudy(update);
    expect(create).toHaveBeenCalledTimes(1);
  });
});
