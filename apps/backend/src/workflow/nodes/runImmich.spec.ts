import { WORKFLOW_TEMPLATES } from '../workflow.templates';
import { isWriteNode } from '../workflow.types';
import { NodeContext } from './nodeContext';
import { runImmich } from './runImmich';

jest.mock('src/immich/immich.client', () => ({
  ...jest.requireActual<object>('src/immich/immich.client'),
  immichVersion: () => Promise.resolve('v1.4.0'),
  createImmichClient: () => ({
    me: () =>
      Promise.resolve({
        id: 'a',
        name: 'admin',
        email: 'a@x.test',
        isAdmin: true,
      }),
    myStatistics: () => Promise.resolve({ images: 40, videos: 2, total: 42 }),
  }),
}));
const latestGithubRelease = jest.fn((repo: string) =>
  Promise.resolve({
    version: repo === 'immich-app/immich' ? 'v1.5.0' : '0.0.0',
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
    baseUrl: 'http://photos.test',
    accessToken: 'x',
  },
];
const runUpdatesCronJob = jest.fn(() => Promise.resolve(1));
const openAvailable = jest.fn(() => Promise.resolve([]));

const context = (config: Record<string, unknown>) =>
  ({
    userId: 'u1',
    workflow: { name: 'Teste' },
    node: { id: 'immich', type: 'immich', config },
    outputs: {},
    deps: {
      accounts: { findAllByUser: () => Promise.resolve(accounts) },
      connected: { runUpdatesCronJob },
      updateFlow: { openAvailable },
    },
  }) as unknown as NodeContext;

describe('Immich', () => {
  beforeEach(() => jest.clearAllMocks());

  it('o estado: a versão limpa, a conta, as fotos e os vídeos', async () => {
    const result = await runImmich(context({ operation: 'status.get' }));
    expect(result.output).toEqual({
      version: '1.4.0',
      user: 'admin',
      admin: true,
      photos: 40,
      videos: 2,
    });
  });

  it('vê a versão nova na mesma fonte da app, sem gravar nada, e abre-a para estudo', async () => {
    const list = await runImmich(context({ operation: 'updates.list' }));
    expect(latestGithubRelease).toHaveBeenCalledWith('immich-app/immich');
    expect(list.output).toMatchObject({
      pending: 1,
      installed: '1.4.0',
      latest: '1.5.0',
      text: 'Immich: 1.4.0 → 1.5.0',
    });
    expect(runUpdatesCronJob).not.toHaveBeenCalled();
    await runImmich(context({ operation: 'updates.open' }));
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

  it('sem Immich ligado explica', async () => {
    const saved = accounts;
    accounts = [];
    await expect(
      runImmich(context({ operation: 'status.get' })),
    ).rejects.toThrow('Não há nenhum Immich ligado');
    accounts = saved;
  });

  it('com dois ligados e nenhum escolhido pede para escolher', async () => {
    const saved = accounts;
    accounts = [...saved, { ...saved[0], id: 'd2' }];
    await expect(
      runImmich(context({ operation: 'status.get' })),
    ).rejects.toThrow('Há 2 Immich ligados');
    accounts = saved;
  });

  it('uma operação que não existe explica', async () => {
    await expect(
      runImmich(context({ operation: 'assets.delete' })),
    ).rejects.toThrow('Escolhe a operação do Immich');
  });

  it('abrir atualizações escreve; ler não', () => {
    expect(
      isWriteNode({
        type: 'immich',
        config: { operation: 'updates.open' },
      }),
    ).toBe(true);
    for (const operation of ['status.get', 'updates.list'])
      expect(isWriteNode({ type: 'immich', config: { operation } })).toBe(
        false,
      );
  });

  it('os modelos: o ramo nas atualizações e o Atualizar o Immich', () => {
    const updates = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'apps-updates',
    )!;
    expect(updates.edges).toContainEqual({
      from: 'quando',
      to: 'verImmich',
    });
    expect(
      updates.nodes.find((node) => node.id === 'abrirImmich'),
    ).toMatchObject({
      type: 'immich',
      y: 2860,
      config: { operation: 'updates.open', accountId: '' },
    });
    const install = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'immich-install',
    )!;
    expect(install.nodes.find((node) => node.id === 'ver')).toMatchObject({
      type: 'immich',
      config: { operation: 'updates.list', accountId: '' },
    });
    expect(
      install.nodes.find((node) => node.id === 'pegar')?.config,
    ).toMatchObject({ providers: ['IMMICH'], parts: ['app'] });
    expect(
      install.nodes.find((node) => node.id === 'validacoes')?.config,
    ).toMatchObject({ window: '02:00-06:00' });
  });
});
