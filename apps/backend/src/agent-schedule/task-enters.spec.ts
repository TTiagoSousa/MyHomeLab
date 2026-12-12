import { PrismaService } from 'src/prisma/prisma.service';
import { AppUpdateService } from 'src/app-update/app-update.service';
import { NotificationService } from 'src/notification/notification.service';
import { BoardService } from 'src/board/board.service';
import { AgentScheduleService } from './agent-schedule.service';
import { describeWhen, nextRunAt } from './helpers/nextRunAt';

const trigger = {
  id: 's1',
  userId: 'u1',
  agentKey: 'infra',
  title: 'Pôr online o que caiu',
  instruction: 'Vê porque caiu e põe-no online.',
  notify: true,
  toChat: false,
  tags: ['falha'],
  createdBy: 'user',
  triggerState: {
    id: 'col',
    name: 'Serviços em baixo',
    project: { id: 'p1', name: 'Homelab' },
  },
};

const setup = (pending = 0, triggers = [trigger]) => {
  const prisma = {
    agentSchedule: {
      findMany: jest.fn().mockResolvedValue(triggers),
      count: jest.fn().mockResolvedValue(pending),
      create: jest.fn().mockResolvedValue({}),
    },
    boardTask: {
      findFirst: jest.fn().mockResolvedValue({
        id: 't1',
        number: 7,
        title: 'Serviço Forgejo falhou',
        project: { identifier: 'HOME' },
      }),
    },
  };
  const service = new AgentScheduleService(
    prisma as unknown as PrismaService,
    {} as AppUpdateService,
    {} as NotificationService,
    {} as BoardService,
  );
  return { service, prisma };
};

const entry = { userId: 'u1', taskId: 't1', projectId: 'p1', stateId: 'col' };

describe('AgentScheduleService.taskEntered', () => {
  it('uma tarefa que entra na coluna cria um disparo de uma vez, para agora, ligado à tarefa', async () => {
    const { service, prisma } = setup();
    await service.taskEntered(entry);
    expect(prisma.agentSchedule.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: 'u1',
          enabled: true,
          repeat: 'TASK_ENTERS',
          triggerStateId: 'col',
        },
      }),
    );
    const [{ data }] = prisma.agentSchedule.create.mock.calls[0] as [
      { data: Record<string, unknown> },
    ];
    expect(data).toMatchObject({
      agentKey: 'infra',
      repeat: 'ONCE',
      sourceId: 's1',
      linkType: 'TASK',
      targetId: 't1',
      targetLabel: 'HOME-7 Serviço Forgejo falhou',
      tags: ['falha'],
      createdBy: 'user',
    });
    expect(data.nextRunAt).toBeInstanceOf(Date);
    expect(data.instruction).toContain('Vê porque caiu');
    expect(data.instruction).toContain('HOME-7');
    expect(data.instruction).toContain('Serviços em baixo (Homelab)');
  });

  it('com um disparo dele para a mesma tarefa por correr ou a correr, não cria outro', async () => {
    const { service, prisma } = setup(1);
    await service.taskEntered(entry);
    expect(prisma.agentSchedule.create).not.toHaveBeenCalled();
  });

  it('sem disparos nessa coluna não faz nada', async () => {
    const { service, prisma } = setup(0, []);
    await service.taskEntered(entry);
    expect(prisma.boardTask.findFirst).not.toHaveBeenCalled();
    expect(prisma.agentSchedule.create).not.toHaveBeenCalled();
  });
});

describe('TASK_ENTERS', () => {
  const when = {
    repeat: 'TASK_ENTERS' as const,
    runAt: null,
    time: null,
    weekday: null,
    monthDay: null,
  };

  it('não tem próxima hora', () => {
    expect(nextRunAt(when, new Date())).toBeNull();
  });

  it('diz a coluna', () => {
    expect(describeWhen(when, 'Serviços em baixo (Homelab)')).toBe(
      'quando uma tarefa entra na coluna Serviços em baixo (Homelab)',
    );
  });
});
