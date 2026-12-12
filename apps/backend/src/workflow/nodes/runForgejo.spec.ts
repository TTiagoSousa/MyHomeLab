import { WORKFLOW_TEMPLATES } from '../workflow.templates';
import { isWriteNode } from '../workflow.types';
import { NodeContext } from './nodeContext';
import { runForgejo } from './runForgejo';

jest.mock('src/forgejo/forgejo.client', () => ({
  createForgejoClient: () => ({
    version: () => Promise.resolve('11.0.1+gitea-1.22.0'),
    me: () => Promise.resolve({ login: 'admin', is_admin: true }),
  }),
}));
const latestCodebergRelease = jest.fn((repo: string) =>
  Promise.resolve({
    version: repo === 'forgejo/forgejo' ? '11.0.2' : '0.0.0',
    url: 'https://example.com',
  }),
);
jest.mock('src/integrations/releases', () => ({
  ...jest.requireActual<object>('src/integrations/releases'),
  latestCodebergRelease: (repo: string) => latestCodebergRelease(repo),
}));

let accounts = [
  {
    id: 'f1',
    isActive: true,
    baseUrl: 'http://forgejo.test',
    accessToken: 'x',
  },
];
const runUpdatesCronJob = jest.fn(() => Promise.resolve(1));
const openAvailable = jest.fn(() => Promise.resolve([]));

const context = (config: Record<string, unknown>) =>
  ({
    userId: 'u1',
    workflow: { name: 'Teste' },
    node: { id: 'forgejo', type: 'forgejo', config },
    outputs: {},
    deps: {
      accounts: { findAllByUser: () => Promise.resolve(accounts) },
      connected: { runUpdatesCronJob },
      updateFlow: { openAvailable },
    },
  }) as unknown as NodeContext;

describe('Forgejo', () => {
  beforeEach(() => jest.clearAllMocks());

  it('o estado: a versão limpa e a conta', async () => {
    const result = await runForgejo(context({ operation: 'status.get' }));
    expect(result.output).toEqual({
      version: '11.0.1',
      user: 'admin',
      admin: true,
    });
  });

  it('vê a versão nova na mesma fonte da app, sem gravar nada, e abre-a para estudo', async () => {
    const list = await runForgejo(context({ operation: 'updates.list' }));
    expect(latestCodebergRelease).toHaveBeenCalledWith('forgejo/forgejo');
    expect(list.output).toMatchObject({
      pending: 1,
      installed: '11.0.1',
      latest: '11.0.2',
      text: 'Forgejo: 11.0.1 → 11.0.2',
    });
    expect(runUpdatesCronJob).not.toHaveBeenCalled();
    await runForgejo(context({ operation: 'updates.open' }));
    expect(runUpdatesCronJob).toHaveBeenCalledWith('f1', 'u1', 'app', {
      board: false,
      projectId: null,
    });
    expect(openAvailable).toHaveBeenCalledWith(
      'u1',
      { target: 'apps', serverIds: [], accountIds: ['f1'], parts: ['app'] },
      'pelo workflow «Teste»',
    );
  });

  it('sem Forgejo ligado explica', async () => {
    const saved = accounts;
    accounts = [];
    await expect(
      runForgejo(context({ operation: 'status.get' })),
    ).rejects.toThrow('Não há nenhum Forgejo ligado');
    accounts = saved;
  });

  it('uma operação que não existe explica', async () => {
    await expect(
      runForgejo(context({ operation: 'repos.delete' })),
    ).rejects.toThrow('Escolhe a operação do Forgejo');
  });

  it('abrir atualizações escreve; ler não', () => {
    expect(
      isWriteNode({ type: 'forgejo', config: { operation: 'updates.open' } }),
    ).toBe(true);
    for (const operation of ['status.get', 'updates.list'])
      expect(isWriteNode({ type: 'forgejo', config: { operation } })).toBe(
        false,
      );
  });

  it('os modelos: o ramo nas atualizações e o Atualizar o Forgejo', () => {
    const updates = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'apps-updates',
    )!;
    expect(updates.edges).toContainEqual({ from: 'quando', to: 'verForgejo' });
    expect(
      updates.nodes.find((node) => node.id === 'abrirForgejo'),
    ).toMatchObject({
      type: 'forgejo',
      config: { operation: 'updates.open', accountId: '' },
    });
    const install = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'forgejo-install',
    )!;
    expect(install.nodes.find((node) => node.id === 'ver')).toMatchObject({
      type: 'forgejo',
      config: { operation: 'updates.list', accountId: '' },
    });
    expect(
      install.nodes.find((node) => node.id === 'pegar')?.config,
    ).toMatchObject({ providers: ['FORGEJO'], parts: ['app'] });
    expect(
      install.nodes.find((node) => node.id === 'validacoes')?.config,
    ).toMatchObject({ window: '02:00-06:00' });
  });
});
