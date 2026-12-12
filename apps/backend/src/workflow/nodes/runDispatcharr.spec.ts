import { WORKFLOW_TEMPLATES } from '../workflow.templates';
import { isWriteNode } from '../workflow.types';
import { NodeContext } from './nodeContext';
import { runDispatcharr } from './runDispatcharr';

jest.mock('src/dispatcharr/dispatcharr.client', () => ({
  ...jest.requireActual<object>('src/dispatcharr/dispatcharr.client'),
  dispatcharrVersion: () => Promise.resolve('v0.34.0'),
  createDispatcharrClient: () => ({
    me: () => Promise.resolve({ id: 1, username: 'admin', user_level: 10 }),
    channels: () => Promise.resolve({ items: [], total: 42 }),
  }),
}));
const latestGithubRelease = jest.fn((repo: string) =>
  Promise.resolve({
    version: repo === 'Dispatcharr/Dispatcharr' ? 'v0.34.1' : '0.0.0',
    url: 'https://example.com',
  }),
);
jest.mock('src/integrations/releases', () => ({
  ...jest.requireActual<object>('src/integrations/releases'),
  latestGithubRelease: (repo: string) => latestGithubRelease(repo),
}));

let accounts = [
  {
    id: 'd1',
    isActive: true,
    baseUrl: 'http://dispatcharr.test',
    accessToken: 'x',
  },
];
const runUpdatesCronJob = jest.fn(() => Promise.resolve(1));
const openAvailable = jest.fn(() => Promise.resolve([]));

const context = (config: Record<string, unknown>) =>
  ({
    userId: 'u1',
    workflow: { name: 'Teste' },
    node: { id: 'dispatcharr', type: 'dispatcharr', config },
    outputs: {},
    deps: {
      accounts: { findAllByUser: () => Promise.resolve(accounts) },
      connected: { runUpdatesCronJob },
      updateFlow: { openAvailable },
    },
  }) as unknown as NodeContext;

describe('Dispatcharr', () => {
  beforeEach(() => jest.clearAllMocks());

  it('o estado: a versão limpa, a conta e os canais', async () => {
    const result = await runDispatcharr(context({ operation: 'status.get' }));
    expect(result.output).toEqual({
      version: '0.34.0',
      user: 'admin',
      admin: true,
      channels: 42,
    });
  });

  it('vê a versão nova na mesma fonte da app, sem gravar nada, e abre-a para estudo', async () => {
    const list = await runDispatcharr(context({ operation: 'updates.list' }));
    expect(latestGithubRelease).toHaveBeenCalledWith('Dispatcharr/Dispatcharr');
    expect(list.output).toMatchObject({
      pending: 1,
      installed: '0.34.0',
      latest: '0.34.1',
      text: 'Dispatcharr: 0.34.0 → 0.34.1',
    });
    expect(runUpdatesCronJob).not.toHaveBeenCalled();
    await runDispatcharr(context({ operation: 'updates.open' }));
    expect(runUpdatesCronJob).toHaveBeenCalledWith('d1', 'u1', 'app', {
      board: false,
      projectId: null,
    });
    expect(openAvailable).toHaveBeenCalledWith(
      'u1',
      { target: 'apps', serverIds: [], accountIds: ['d1'], parts: ['app'] },
      'pelo workflow «Teste»',
    );
  });

  it('sem Dispatcharr ligado explica', async () => {
    const saved = accounts;
    accounts = [];
    await expect(
      runDispatcharr(context({ operation: 'status.get' })),
    ).rejects.toThrow('Não há nenhum Dispatcharr ligado');
    accounts = saved;
  });

  it('com dois ligados e nenhum escolhido pede para escolher', async () => {
    const saved = accounts;
    accounts = [...saved, { ...saved[0], id: 'd2' }];
    await expect(
      runDispatcharr(context({ operation: 'status.get' })),
    ).rejects.toThrow('Há 2 Dispatcharr ligados');
    accounts = saved;
  });

  it('uma operação que não existe explica', async () => {
    await expect(
      runDispatcharr(context({ operation: 'channels.delete' })),
    ).rejects.toThrow('Escolhe a operação do Dispatcharr');
  });

  it('abrir atualizações escreve; ler não', () => {
    expect(
      isWriteNode({
        type: 'dispatcharr',
        config: { operation: 'updates.open' },
      }),
    ).toBe(true);
    for (const operation of ['status.get', 'updates.list'])
      expect(isWriteNode({ type: 'dispatcharr', config: { operation } })).toBe(
        false,
      );
  });

  it('os modelos: o ramo nas atualizações e o Atualizar o Dispatcharr', () => {
    const updates = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'apps-updates',
    )!;
    expect(updates.edges).toContainEqual({
      from: 'quando',
      to: 'verDispatcharr',
    });
    expect(
      updates.nodes.find((node) => node.id === 'abrirDispatcharr'),
    ).toMatchObject({
      type: 'dispatcharr',
      y: 2420,
      config: { operation: 'updates.open', accountId: '' },
    });
    const install = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'dispatcharr-install',
    )!;
    expect(install.nodes.find((node) => node.id === 'ver')).toMatchObject({
      type: 'dispatcharr',
      config: { operation: 'updates.list', accountId: '' },
    });
    expect(
      install.nodes.find((node) => node.id === 'pegar')?.config,
    ).toMatchObject({ providers: ['DISPATCHARR'], parts: ['app'] });
    expect(
      install.nodes.find((node) => node.id === 'validacoes')?.config,
    ).toMatchObject({ window: '02:00-06:00' });
  });
});
