import { latestApprovalIntent } from './latestApprovalIntent';

const cards = [{ id: 'c1', text: 'apagar o snapshot antigo do CT 105' }];

describe('latestApprovalIntent', () => {
  it('accepts a "yes" written while the team was working', () => {
    const intent = latestApprovalIntent(
      ['vê o espaço do disco e limpa o que der', 'aprovo'],
      cards,
    );
    expect(intent).toEqual(
      expect.objectContaining({ decision: 'approve', ids: ['c1'] }),
    );
  });

  it('a later "no" wins over an earlier "yes"', () => {
    const intent = latestApprovalIntent(['sim', 'não'], cards);
    expect(intent).toEqual(expect.objectContaining({ decision: 'reject' }));
  });

  it('without an explicit answer, refuses with the newest reason', () => {
    expect(
      typeof latestApprovalIntent(['vê o disco', 'e a memória?'], cards),
    ).toBe('string');
    expect(typeof latestApprovalIntent([undefined], cards)).toBe('string');
  });
});
