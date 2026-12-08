import { WORKFLOW_TEMPLATES } from '../workflow.templates';
import { isWriteNode } from '../workflow.types';
import { NodeContext } from './nodeContext';
import { runTrek } from './runTrek';

jest.mock('src/trek/trek.client', () => ({
  TREK_REPOSITORY: 'dono/TREK',
  fetchTrekAppConfig: () =>
    Promise.resolve({ version: '3.1.0', allow_registration: false }),
  createTrekAdminClient: () => ({
    listBackups: () =>
      Promise.resolve([
        { filename: 'a.zip', size: 2_097_152, created_at: '2026-12-01' },
        { filename: 'b.zip', size: 1_048_576, created_at: '2026-12-05' },
      ]),
  }),
}));
const trekMcpCall = jest.fn(() =>
  Promise.resolve({ text: 'Lisboa 2027', isError: false }),
);
jest.mock('src/trek/trekMcp.client', () => ({
  trekMcpOf: () => ({
    baseUrl: 'http://trek.test',
    clientId: 'c',
    clientSecret: 's',
  }),
  trekMcpTools: () =>
    Promise.resolve([
      { name: 'list_trips', annotations: { readOnlyHint: true } },
      { name: 'create_trip', annotations: { readOnlyHint: false } },
    ]),
  isReadOnlyTool: (tool: { annotations?: { readOnlyHint?: boolean } }) =>
    Boolean(tool.annotations?.readOnlyHint),
  trekMcpCall: (...args: unknown[]) => trekMcpCall(...(args as [])),
}));
jest.mock('src/integrations/releases', () => ({
  ...jest.requireActual<object>('src/integrations/releases'),
  latestGithubRelease: () =>
    Promise.resolve({ version: '3.2.0', url: 'https://example.com' }),
}));

let accounts = [
  {
    id: 'a1',
    isActive: true,
    baseUrl: 'http://trek.test',
    username: 'admin@example.com',
    appPassword: 'x',
  },
];
const runUpdatesCronJob = jest.fn(() => Promise.resolve(1));
const openAvailable = jest.fn(() => Promise.resolve([]));

const context = (config: Record<string, unknown>) =>
  ({
    userId: 'u1',
    workflow: { name: 'Teste' },
    node: { id: 'trek', type: 'trek', config },
    outputs: {},
    deps: {
      accounts: { findAllByUser: () => Promise.resolve(accounts) },
      connected: { runUpdatesCronJob },
      updateFlow: { openAvailable },
    },
  }) as unknown as NodeContext;

describe('TREK', () => {
  beforeEach(() => jest.clearAllMocks());

  it('lê as viagens pelo MCP e recusa as ferramentas que mudam', async () => {
    const trips = await runTrek(context({ operation: 'trips.list' }));
    expect(trips.output.text).toBe('Lisboa 2027');
    await expect(
      runTrek(context({ operation: 'tool.read', tool: 'create_trip' })),
    ).rejects.toThrow('só se lê');
    expect(trekMcpCall).toHaveBeenCalledTimes(1);
  });

  it('os backups do mais recente para o mais antigo', async () => {
    const result = await runTrek(context({ operation: 'backups.list' }));
    expect(result.output).toMatchObject({
      count: 2,
      last: { file: 'b.zip', sizeMb: 1 },
    });
  });

  it('vê a versão nova sem gravar nada e abre-a para estudo', async () => {
    const list = await runTrek(context({ operation: 'updates.list' }));
    expect(list.output).toMatchObject({
      pending: 1,
      installed: '3.1.0',
      latest: '3.2.0',
    });
    expect(runUpdatesCronJob).not.toHaveBeenCalled();
    await runTrek(context({ operation: 'updates.open' }));
    expect(openAvailable).toHaveBeenCalledWith(
      'u1',
      { target: 'apps', serverIds: [], accountIds: ['a1'], parts: ['app'] },
      'pelo workflow «Teste»',
    );
  });

  it('sem TREK ligado explica', async () => {
    const saved = accounts;
    accounts = [];
    await expect(runTrek(context({ operation: 'health.get' }))).rejects.toThrow(
      'Não há nenhum TREK ligado',
    );
    accounts = saved;
  });

  it('o backup e abrir atualizações escrevem; ler não', () => {
    for (const operation of ['backup.create', 'updates.open'])
      expect(isWriteNode({ type: 'trek', config: { operation } })).toBe(true);
    for (const operation of ['trips.list', 'tool.read', 'updates.list'])
      expect(isWriteNode({ type: 'trek', config: { operation } })).toBe(false);
  });

  it('o modelo "Atualizações das apps" tem um ramo do TREK', () => {
    const template = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'apps-updates',
    )!;
    expect(
      template.nodes
        .filter((node) => node.type === 'trek')
        .map((node) => node.config),
    ).toEqual([
      { operation: 'updates.list', accountId: '' },
      { operation: 'updates.open', accountId: '' },
    ]);
    expect(template.edges).toContainEqual({ from: 'quando', to: 'verTrek' });
  });
});
