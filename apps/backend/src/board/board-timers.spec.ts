import { BoardService } from './board.service';

const setup = (
  byTask: Record<string, unknown>[],
  byDueDate: Record<string, unknown>[],
  recentTimerMoves: string[] = [],
) => {
  const prisma = {
    boardTask: {
      findMany: jest
        .fn()
        .mockResolvedValueOnce(byTask)
        .mockResolvedValueOnce(byDueDate),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    boardTaskActivity: {
      create: jest.fn().mockResolvedValue({}),
      findMany: jest
        .fn()
        .mockResolvedValue(recentTimerMoves.map((taskId) => ({ taskId }))),
    },
    boardState: { findMany: jest.fn() },
  };
  const board = new BoardService(prisma as never, {} as never, {} as never);
  const updateTask = jest
    .spyOn(board, 'updateTask')
    .mockResolvedValue({} as never);
  return { board, prisma, updateTask };
};

describe('Timers das tarefas', () => {
  it('move as tarefas com o timer vencido e as da data de fim da coluna', async () => {
    const { board, updateTask, prisma } = setup(
      [{ id: 't1', userId: 'u1', stateId: 's1', timerStateId: 's2' }],
      [
        {
          id: 't2',
          userId: 'u1',
          stateId: 'later',
          state: { timerStateId: 'study' },
        },
      ],
    );
    await expect(board.runTimers(new Date())).resolves.toBe(2);
    expect(updateTask).toHaveBeenCalledWith(
      'u1',
      't1',
      { stateId: 's2' },
      'MyHomeLab',
    );
    expect(updateTask).toHaveBeenCalledWith(
      'u1',
      't2',
      { stateId: 'study' },
      'MyHomeLab',
    );
    expect(prisma.boardTaskActivity.create).toHaveBeenCalledTimes(2);
  });

  it('um timer para a coluna onde já está só se apaga', async () => {
    const { board, updateTask, prisma } = setup(
      [{ id: 't1', userId: 'u1', stateId: 's2', timerStateId: 's2' }],
      [],
    );
    await expect(board.runTimers(new Date())).resolves.toBe(0);
    expect(updateTask).not.toHaveBeenCalled();
    expect(prisma.boardTask.update).toHaveBeenCalledWith({
      where: { id: 't1' },
      data: { timerAt: null, timerStateId: null, timerBy: null },
    });
  });

  it('uma tarefa movida por um timer há pouco não volta a ser movida', async () => {
    const { board, updateTask } = setup(
      [],
      [
        { id: 't1', userId: 'u1', stateId: 'b', state: { timerStateId: 'a' } },
        { id: 't2', userId: 'u1', stateId: 'b', state: { timerStateId: 'a' } },
      ],
      ['t1'],
    );
    await expect(board.runTimers(new Date())).resolves.toBe(1);
    expect(updateTask).toHaveBeenCalledTimes(1);
    expect(updateTask).toHaveBeenCalledWith(
      'u1',
      't2',
      { stateId: 'a' },
      'MyHomeLab',
    );
  });

  it('recusa um timer de coluna que feche um ciclo na data de fim', async () => {
    const { board, prisma } = setup([], []);
    prisma.boardState.findMany.mockResolvedValue([
      { id: 'a', name: 'A', timerStateId: null, timerDays: null },
      { id: 'b', name: 'B', timerStateId: 'a', timerDays: null },
    ]);
    const internal = board as unknown as {
      refuseTimerLoop: (
        stateId: string,
        projectId: string,
        next: { timerStateId?: string | null; timerDays?: number | null },
      ) => Promise<void>;
    };
    const refuse = (
      stateId: string,
      projectId: string,
      next: { timerStateId?: string | null; timerDays?: number | null },
    ) => internal.refuseTimerLoop(stateId, projectId, next);
    await expect(
      refuse('a', 'p1', { timerStateId: 'b', timerDays: null }),
    ).rejects.toThrow('A → B → A');
    await expect(
      refuse('a', 'p1', { timerStateId: 'b', timerDays: 3 }),
    ).resolves.toBeUndefined();
  });

  it('se a mudança falha, o timer cai e as outras seguem', async () => {
    const { board, updateTask, prisma } = setup(
      [
        { id: 't1', userId: 'u1', stateId: 's1', timerStateId: 'gone' },
        { id: 't2', userId: 'u1', stateId: 's1', timerStateId: 's2' },
      ],
      [],
    );
    updateTask.mockRejectedValueOnce(
      new Error('Essa coluna não é deste projeto.'),
    );
    await expect(board.runTimers(new Date())).resolves.toBe(1);
    expect(prisma.boardTask.updateMany).toHaveBeenCalledWith({
      where: { id: 't1' },
      data: { timerAt: null, timerStateId: null, timerBy: null },
    });
  });
});
