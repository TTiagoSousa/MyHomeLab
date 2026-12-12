import { placeTask } from './placeTask';

const column = [
  { id: 'a', position: 1 },
  { id: 'hidden', position: 2 },
  { id: 'b', position: 3 },
];

describe('placeTask', () => {
  it('fica antes da tarefa pedida, contando com as escondidas', () => {
    expect(placeTask(column, 'x', { beforeId: 'b' })).toEqual({
      position: 2.5,
    });
  });

  it('fica a seguir à tarefa pedida', () => {
    expect(placeTask(column, 'x', { afterId: 'a' })).toEqual({ position: 1.5 });
  });

  it('vai para o início e para o fim', () => {
    expect(placeTask(column, 'x', { beforeId: 'a' })).toEqual({ position: 0 });
    expect(placeTask(column, 'x', {})).toEqual({ position: 4 });
    expect(placeTask([], 'x', {})).toEqual({ position: 1 });
  });

  it('ignora a própria tarefa na coluna', () => {
    expect(
      placeTask([...column, { id: 'x', position: 9 }], 'x', { afterId: 'b' }),
    ).toEqual({
      position: 4,
    });
  });

  it('renumera quando os vizinhos têm a mesma posição', () => {
    const tied = [
      { id: 'a', position: 1 },
      { id: 'b', position: 1 },
    ];
    expect(placeTask(tied, 'x', { beforeId: 'b' })).toEqual({
      order: ['a', 'x', 'b'],
    });
  });
});
