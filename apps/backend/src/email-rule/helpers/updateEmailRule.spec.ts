import { updateEmailRule } from './updateEmailRule';
import { PrismaEmailRuleRepository } from '../repositories/prisma/prisma-email-rule-repository';

const rule = (name: string, path: string) => ({
  id: 'r1',
  accountId: 'a1',
  name,
  matchType: 'CONTAINS',
  fromContains: ['support@example.com'],
  subjectContains: [],
  mailKind: 'ANY',
  labelPaths: [{ path, labelMode: 'ALL_LEVELS' }],
});

const run = async (
  current: ReturnType<typeof rule>,
  dto: Record<string, unknown>,
) => {
  const update = jest.fn().mockResolvedValue(null);
  const repository = {
    findById: jest.fn().mockResolvedValue(current),
    update,
  } as unknown as PrismaEmailRuleRepository;
  await updateEmailRule('r1', 'a1', dto, repository);
  return (update.mock.calls[0] as [string, { name?: string }])[1].name;
};

describe('updateEmailRule', () => {
  it('o nome automático segue o caminho novo', async () => {
    const name = await run(rule('Prop FIrms/FTMO', 'Prop FIrms/FTMO'), {
      labelPaths: [{ path: 'Prop Firms/FTMO' }],
    });
    expect(name).toBe('Prop Firms/FTMO');
  });

  it('o nome automático antigo reenviado também segue o caminho', async () => {
    const name = await run(rule('A/B', 'A/B'), {
      name: 'A/B',
      labelPaths: [{ path: 'A/C' }],
    });
    expect(name).toBe('A/C');
  });

  it('um nome escrito por ele fica', async () => {
    const name = await run(rule('Alertas FTMO', 'A/B'), {
      labelPaths: [{ path: 'A/C' }],
    });
    expect(name).toBeUndefined();
  });

  it('um nome vazio volta a ser automático', async () => {
    const name = await run(rule('Alertas FTMO', 'A/B'), { name: '' });
    expect(name).toBe('A/B');
  });

  it('um nome novo escrito por ele substitui o automático', async () => {
    const name = await run(rule('A/B', 'A/B'), { name: 'Alertas' });
    expect(name).toBe('Alertas');
  });
});
