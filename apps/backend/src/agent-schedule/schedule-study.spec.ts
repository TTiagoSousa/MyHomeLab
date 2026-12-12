import { PrismaService } from 'src/prisma/prisma.service';
import { AppUpdateService } from 'src/app-update/app-update.service';
import { NotificationService } from 'src/notification/notification.service';
import { BoardService } from 'src/board/board.service';
import { AgentScheduleService } from './agent-schedule.service';

describe('AgentScheduleService.reconcileUpdates', () => {
  it('as atualizações já não têm disparos: tira os que estão por correr e não cria nenhum', async () => {
    const deleteMany = jest.fn(() => Promise.resolve({ count: 1 }));
    const create = jest.fn();
    const prisma = {
      agentSchedule: { deleteMany, create },
    } as unknown as PrismaService;
    const service = new AgentScheduleService(
      prisma,
      {} as AppUpdateService,
      {} as NotificationService,
      {} as BoardService,
    );
    await service.reconcileUpdates();
    expect(deleteMany).toHaveBeenCalledWith({
      where: {
        updateId: { not: null },
        enabled: true,
        runs: { none: { status: 'RUNNING' } },
      },
    });
    expect(create).not.toHaveBeenCalled();
  });
});
