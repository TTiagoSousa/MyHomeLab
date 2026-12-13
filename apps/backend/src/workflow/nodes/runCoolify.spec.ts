import { WORKFLOW_TEMPLATES } from '../workflow.templates';
import { isWriteNode } from '../workflow.types';
import { NodeContext } from './nodeContext';
import { runCoolify } from './runCoolify';

jest.mock('src/coolify/coolify.client', () => ({
  ...jest.requireActual<object>('src/coolify/coolify.client'),
  coolifyVersion: () => Promise.resolve('4.0.0-beta.400'),
  createCoolifyClient: () => ({
    servers: () => Promise.resolve([{ uuid: 's1', name: 'localhost' }]),
    resources: () =>
      Promise.resolve([
        {
          uuid: 'r2',
          name: 'chartdb',
          type: 'application',
          status: 'running:healthy',
          fqdn: 'https://chartdb.example.com',
        },
        {
          uuid: 'r1',
          name: 'api',
          type: 'application',
          status: 'exited:unhealthy',
        },
        { uuid: 'r3', name: 'redis', type: 'redis', status: 'running:unknown' },
      ]),
  }),
}));
const latestGithubRelease = jest.fn(() =>
  Promise.resolve({ version: 'v4.0.0-beta.410', url: 'https://example.com' }),
);
jest.mock('src/integrations/releases', () => ({
  ...jest.requireActual<object>('src/integrations/releases'),
  latestGithubRelease: () => latestGithubRelease(),
}));

let accounts = [
  {
    id: 'c1',
    isActive: true,
    baseUrl: 'http://coolify.test',
    accessToken: 'x',
  },
];
const runUpdatesCronJob = jest.fn(() => Promise.resolve(1));
const openAvailable = jest.fn(() => Promise.resolve([]));

const context = (config: Record<string, unknown>) =>
  ({
    userId: 'u1',
    workflow: { name: 'Teste' },
    node: { id: 'coolify', type: 'coolify', config },
    outputs: {},
    deps: {
      accounts: { findAllByUser: () => Promise.resolve(accounts) },
      connected: { runUpdatesCronJob },
      updateFlow: { openAvailable },
    },
  }) as unknown as NodeContext;

describe('Coolify', () => {
  beforeEach(() => jest.clearAllMocks());

  it('o estado: a versão, os servidores e os recursos de pé', async () => {
    const result = await runCoolify(context({ operation: 'status.get' }));
    expect(result.output).toMatchObject({
      servers: 1,
      resources: 3,
      running: 2,
      downCount: 1,
    });
  });

  it('os recursos: o parado ou doente vai em down, por nome', async () => {
    const result = await runCoolify(context({ operation: 'resources.list' }));
    const output = result.output as {
      items: { name: string }[];
      down: object[];
    };
    expect(output.items.map((item) => item.name)).toEqual([
      'api',
      'chartdb',
      'redis',
    ]);
    expect(output.down).toEqual([
      expect.objectContaining({ key: 'coolify:c1:r1', name: 'api', up: false }),
    ]);
  });

  it('vê a versão nova e abre-a para estudo', async () => {
    const list = await runCoolify(context({ operation: 'updates.list' }));
    expect(list.output).toMatchObject({ pending: 1 });
    await runCoolify(context({ operation: 'updates.open' }));
    expect(runUpdatesCronJob).toHaveBeenCalledWith('c1', 'u1', 'app', {
      board: false,
      projectId: null,
    });
  });

  it('sem Coolify ligado explica', async () => {
    const saved = accounts;
    accounts = [];
    await expect(
      runCoolify(context({ operation: 'status.get' })),
    ).rejects.toThrow('Não há nenhum Coolify ligado');
    accounts = saved;
  });

  it('só abrir atualizações escreve; os modelos têm o ramo e o Atualizar o Coolify', () => {
    expect(
      isWriteNode({ type: 'coolify', config: { operation: 'updates.open' } }),
    ).toBe(true);
    for (const operation of ['status.get', 'resources.list', 'updates.list'])
      expect(isWriteNode({ type: 'coolify', config: { operation } })).toBe(
        false,
      );
    const updates = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'apps-updates',
    )!;
    expect(
      updates.nodes.find((node) => node.id === 'abrirCoolify'),
    ).toMatchObject({
      type: 'coolify',
      y: 3520,
    });
    expect(
      WORKFLOW_TEMPLATES.some((item) => item.key === 'coolify-install'),
    ).toBe(true);
  });
});
