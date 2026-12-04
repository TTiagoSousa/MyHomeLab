import 'reflect-metadata';
import { parseEmailRuleInput } from './parseEmailRuleInput';

describe('parseEmailRuleInput', () => {
  it('deixa só os campos do DTO (nada de id, accountId, userId ou order)', async () => {
    const dto = await parseEmailRuleInput({
      name: 'Bancos',
      markAsRead: true,
      id: 'outro',
      accountId: 'conta-de-outro',
      userId: 'outro-utilizador',
      order: 0,
      labelPaths: [{ path: 'Bancos', accountId: 'x' }],
    });

    expect(Object.keys(dto).sort()).toEqual(
      ['labelPaths', 'markAsRead', 'name'].sort(),
    );
    expect(dto.labelPaths?.[0]).not.toHaveProperty('accountId');
  });

  it('recusa um nome acima de 80 caracteres', async () => {
    await expect(
      parseEmailRuleInput({ name: 'x'.repeat(81) }),
    ).rejects.toThrow();
  });

  it('recusa um caminho acima de 150 caracteres', async () => {
    await expect(
      parseEmailRuleInput({ labelPaths: [{ path: 'x'.repeat(151) }] }),
    ).rejects.toThrow();
  });

  it('recusa tipos errados', async () => {
    await expect(parseEmailRuleInput({ markAsRead: 'sim' })).rejects.toThrow();
  });
});
