import { BoardService } from './board.service';

const setup = (
  byTask: Record<string, unknown>[],
  byDueDate: Record<string, unknown>[],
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
    boardTaskActivity: { create: jest.fn().mockResolvedValue({}) },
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
