import { BoardService } from './board.service';

// As mudanças no quadro avisam as páginas abertas desse utilizador (o SSE /board/stream).
describe('BoardService — mudanças ao vivo', () => {
  afterEach(() => jest.restoreAllMocks());

  it('avisa só o dono depois de a mudança acabar', async () => {
    let finished = false;
    jest
      .spyOn(BoardService.prototype, 'removeLink')
      .mockImplementation(async () => {
        await Promise.resolve();
        finished = true;
        return { id: 'link' } as never;
      });
    const service = new BoardService({} as never, {} as never, {} as never);
    const mine: boolean[] = [];
    const others: string[] = [];
    service.changesOf('u1').subscribe(() => mine.push(finished));
    service.changesOf('u2').subscribe((event) => others.push(event.at));

    await service.removeLink('u1', 'task', 'link');

    expect(mine).toEqual([true]);
    expect(others).toEqual([]);
  });

  it('não avisa quando a mudança falha', async () => {
    jest
      .spyOn(BoardService.prototype, 'removeLink')
      .mockRejectedValue(new Error('não existe'));
    const service = new BoardService({} as never, {} as never, {} as never);
    const seen: string[] = [];
    service.changesOf('u1').subscribe((event) => seen.push(event.at));

    await expect(service.removeLink('u1', 'task', 'link')).rejects.toThrow(
      'não existe',
    );
    expect(seen).toEqual([]);
  });
});
