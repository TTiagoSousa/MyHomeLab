import { truncatedList } from './truncatedList';

describe('truncatedList', () => {
  it('marca a lista sem mudar os itens nem o JSON', () => {
    const list = truncatedList([1, 2], 'Teste', 'coisas');
    expect(list.truncated).toBe(true);
    expect([...list]).toEqual([1, 2]);
    expect(JSON.stringify(list)).toBe('[1,2]');
  });
});
