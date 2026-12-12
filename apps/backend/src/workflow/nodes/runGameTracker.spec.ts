import { WORKFLOW_TEMPLATES } from '../workflow.templates';
import { isWriteNode } from '../workflow.types';
import { NodeContext } from './nodeContext';
import { runGameTracker } from './runGameTracker';

jest.mock('src/gametracker/gametracker.client', () => ({
  ...jest.requireActual<object>('src/gametracker/gametracker.client'),
  gameTrackerVersion: () => Promise.resolve('v1.4.0'),
  createGameTrackerClient: () => ({
    me: () => Promise.resolve({ id: 'a', username: 'admin', isAdmin: true }),
    library: () => Promise.resolve({ items: [], counts: {}, total: 42 }),
  }),
}));
const latestGithubRelease = jest.fn((repo: string) =>
  Promise.resolve({
    version: repo === 'TTiagoSousa/GamesTracker-Vault' ? 'v1.5.0' : '0.0.0',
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
    baseUrl: 'http://games.test',
    accessToken: 'x',
  },
];
const runUpdatesCronJob = jest.fn(() => Promise.resolve(1));
const openAvailable = jest.fn(() => Promise.resolve([]));

const context = (config: Record<string, unknown>) =>
  ({
    userId: 'u1',
    workflow: { name: 'Teste' },
    node: { id: 'gametracker', type: 'gametracker', config },
    outputs: {},
    deps: {
      accounts: { findAllByUser: () => Promise.resolve(accounts) },
      connected: { runUpdatesCronJob },
      updateFlow: { openAvailable },
    },
  }) as unknown as NodeContext;

describe('GamesTracker', () => {
  beforeEach(() => jest.clearAllMocks());

  it('o estado: a versão limpa, a conta e os jogos', async () => {
    const result = await runGameTracker(context({ operation: 'status.get' }));
    expect(result.output).toEqual({
      version: '1.4.0',
      user: 'admin',
      admin: true,
      games: 42,
    });
  });

  it('vê a versão nova na mesma fonte da app, sem gravar nada, e abre-a para estudo', async () => {
    const list = await runGameTracker(context({ operation: 'updates.list' }));
    expect(latestGithubRelease).toHaveBeenCalledWith(
      'TTiagoSousa/GamesTracker-Vault',
    );
    expect(list.output).toMatchObject({
      pending: 1,
      installed: '1.4.0',
      latest: '1.5.0',
      text: 'GamesTracker: 1.4.0 → 1.5.0',
    });
    expect(runUpdatesCronJob).not.toHaveBeenCalled();
    await runGameTracker(context({ operation: 'updates.open' }));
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

  it('sem GamesTracker ligado explica', async () => {
    const saved = accounts;
    accounts = [];
    await expect(
      runGameTracker(context({ operation: 'status.get' })),
    ).rejects.toThrow('Não há nenhum GamesTracker ligado');
    accounts = saved;
  });

  it('com dois ligados e nenhum escolhido pede para escolher', async () => {
    const saved = accounts;
    accounts = [...saved, { ...saved[0], id: 'd2' }];
    await expect(
      runGameTracker(context({ operation: 'status.get' })),
    ).rejects.toThrow('Há 2 GamesTracker ligados');
    accounts = saved;
  });

  it('uma operação que não existe explica', async () => {
    await expect(
      runGameTracker(context({ operation: 'library.delete' })),
    ).rejects.toThrow('Escolhe a operação do GamesTracker');
  });

  it('abrir atualizações escreve; ler não', () => {
    expect(
      isWriteNode({
        type: 'gametracker',
        config: { operation: 'updates.open' },
      }),
    ).toBe(true);
    for (const operation of ['status.get', 'updates.list'])
      expect(isWriteNode({ type: 'gametracker', config: { operation } })).toBe(
        false,
      );
  });

  it('os modelos: o ramo nas atualizações e o Atualizar o GamesTracker', () => {
    const updates = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'apps-updates',
    )!;
    expect(updates.edges).toContainEqual({
      from: 'quando',
      to: 'verGameTracker',
    });
    expect(
      updates.nodes.find((node) => node.id === 'abrirGameTracker'),
    ).toMatchObject({
      type: 'gametracker',
      y: 2640,
      config: { operation: 'updates.open', accountId: '' },
    });
    const install = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'gametracker-install',
    )!;
    expect(install.nodes.find((node) => node.id === 'ver')).toMatchObject({
      type: 'gametracker',
      config: { operation: 'updates.list', accountId: '' },
    });
    expect(
      install.nodes.find((node) => node.id === 'pegar')?.config,
    ).toMatchObject({ providers: ['GAMETRACKER'], parts: ['app'] });
    expect(
      install.nodes.find((node) => node.id === 'validacoes')?.config,
    ).toMatchObject({ window: '02:00-06:00' });
  });
});
