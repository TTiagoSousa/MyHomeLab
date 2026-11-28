import { BoardService } from './board.service';

const build = () => {
  const removed = new Set<string>();
  const prisma = {
    project: {
      findFirst: jest.fn().mockResolvedValue({ id: 'p1', userId: 'user' }),
    },
    boardTask: {
      findMany: jest.fn().mockResolvedValue([
        { id: 't1', updateId: 'u1' },
        { id: 't2', updateId: null },
      ]),
      findUnique: jest.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(removed.has(where.id) ? null : { id: where.id }),
      ),
    },
  };
  const service = new BoardService(prisma as never, {} as never, {} as never);
  const purge = jest.fn((_userId: string, ids: string[]) => {
    if (ids.includes('u1')) removed.add('t1');
    return Promise.resolve();
  });
  service.onPurgeUpdates(purge);
  const removeTask = jest
    .spyOn(service, 'removeTask')
    .mockResolvedValue(undefined);
  return { service, prisma, purge, removeTask };
};

describe('clearClosed', () => {
  it('apaga as atualizações acabadas pelas atualizações e o resto pelo quadro', async () => {
    const { service, prisma, purge, removeTask } = build();
    const result = await service.clearClosed('user', 'p1');
    const [query] = prisma.boardTask.findMany.mock.calls[0] as [
      { where: { projectId: string; state: unknown } },
    ];
    expect(query.where.projectId).toBe('p1');
    expect(query.where.state).toEqual({
      group: { in: ['COMPLETED', 'CANCELLED'] },
    });
    expect(purge).toHaveBeenCalledWith('user', ['u1']);
    expect(removeTask).toHaveBeenCalledTimes(1);
    expect(removeTask).toHaveBeenCalledWith('user', 't2');
    expect(result).toEqual({ removed: 2, kept: 0 });
  });

  it('conta como guardada a que não se conseguiu apagar', async () => {
    const { service, removeTask } = build();
    removeTask.mockRejectedValueOnce(new Error('não'));
    removeTask.mockRejectedValueOnce(new Error('não'));
    const result = await service.clearClosed('user', 'p1');
    expect(result.kept).toBe(1);
  });
});
