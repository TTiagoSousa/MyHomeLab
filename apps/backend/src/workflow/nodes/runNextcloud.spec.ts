import { WORKFLOW_TEMPLATES } from '../workflow.templates';
import { isWriteNode } from '../workflow.types';
import { NodeContext } from './nodeContext';
import { runNextcloud } from './runNextcloud';

let isAdmin: boolean | null = true;
jest.mock('src/nextcloud/nextcloud.client', () => ({
  ...jest.requireActual<object>('src/nextcloud/nextcloud.client'),
  nextcloudForAccount: () => ({
    status: () =>
      Promise.resolve({
        version: '31.0.5',
        maintenance: false,
        needsDbUpgrade: false,
      }),
    me: () => Promise.resolve({ id: 'admin', displayName: null, isAdmin }),
    apps: () =>
      Promise.resolve([
        { id: 'calendar', name: 'Calendar', version: '5.0.9' },
        { id: 'tasks', name: 'Tasks', version: '0.16.1' },
      ]),
  }),
  nextcloudStoreApps: () =>
    Promise.resolve(
      new Map([
        [
          'calendar',
          {
            id: 'calendar',
            name: 'Calendar',
            latest: '5.1.0',
            website: null,
            issueTracker: null,
            releases: [],
          },
        ],
        [
          'tasks',
          {
            id: 'tasks',
            name: 'Tasks',
            latest: '0.16.1',
            website: null,
            issueTracker: null,
            releases: [],
          },
        ],
      ]),
    ),
}));
jest.mock('src/integrations/releases', () => ({
  ...jest.requireActual<object>('src/integrations/releases'),
  latestGithubRelease: () =>
    Promise.resolve({ version: '31.0.6', url: 'https://example.com' }),
}));

let accounts = [
  {
    id: 'n1',
    isActive: true,
    baseUrl: 'https://cloud.example.test',
    caldavUrl: null,
    caldavUsername: 'admin',
    caldavPassword: 'x',
  },
];
const runUpdatesCronJob = jest.fn(() => Promise.resolve(1));
const openAvailable = jest.fn(() => Promise.resolve([]));

const context = (config: Record<string, unknown>) =>
  ({
    userId: 'u1',
    workflow: { name: 'Teste' },
    node: { id: 'nextcloud', type: 'nextcloud', config },
    outputs: {},
    deps: {
      accounts: { findAllByUser: () => Promise.resolve(accounts) },
      connected: { runUpdatesCronJob },
      updateFlow: { openAvailable },
    },
  }) as unknown as NodeContext;

describe('Nextcloud', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    isAdmin = true;
  });

  it('o estado e a versão', async () => {
    const result = await runNextcloud(context({ operation: 'status.get' }));
    expect(result.output).toMatchObject({ version: '31.0.5', admin: true });
    expect(result.summary).toBe('versão 31.0.5');
  });

  it('as apps com a versão instalada e a da App Store', async () => {
    const result = await runNextcloud(context({ operation: 'apps.list' }));
    expect(result.output).toMatchObject({
      count: 2,
      withUpdates: 1,
      apps: [
        { id: 'calendar', installed: '5.0.9', latest: '5.1.0', update: true },
        { id: 'tasks', installed: '0.16.1', latest: '0.16.1', update: false },
      ],
    });
  });

  it('sem administrador as apps não se veem', async () => {
    isAdmin = false;
    await expect(
      runNextcloud(context({ operation: 'apps.list' })),
    ).rejects.toThrow('não é administradora');
    const list = await runNextcloud(context({ operation: 'updates.list' }));
    expect(list.output).toMatchObject({ pending: 1 });
    expect(list.summary).toContain('as apps ficaram por ver');
  });

  it('o servidor e cada app são atualizações à parte, sem gravar nada', async () => {
    const list = await runNextcloud(context({ operation: 'updates.list' }));
    expect(list.output).toMatchObject({
      pending: 2,
      installed: '31.0.5',
      latest: '31.0.6',
      updates: [
        { group: 'server', title: 'Nextcloud', latest: '31.0.6' },
        { group: 'apps', id: 'calendar', latest: '5.1.0' },
      ],
    });
    expect(runUpdatesCronJob).not.toHaveBeenCalled();
    const apps = await runNextcloud(
      context({ operation: 'updates.list', groups: ['apps'] }),
    );
    expect(apps.output).toMatchObject({ pending: 1, latest: null });
  });

  it('abre para estudo só as partes escolhidas', async () => {
    await runNextcloud(
      context({ operation: 'updates.open', groups: ['server'] }),
    );
    expect(runUpdatesCronJob).toHaveBeenCalledTimes(1);
    expect(runUpdatesCronJob).toHaveBeenCalledWith('n1', 'u1', 'app', {
      board: false,
      projectId: null,
    });
    expect(openAvailable).toHaveBeenLastCalledWith(
      'u1',
      { target: 'apps', serverIds: [], accountIds: ['n1'], parts: ['app'] },
      'pelo workflow «Teste»',
    );
    jest.clearAllMocks();
    await runNextcloud(
      context({ operation: 'updates.open', groups: ['apps'] }),
    );
    expect(runUpdatesCronJob).toHaveBeenCalledWith('n1', 'u1', 'components', {
      board: false,
      projectId: null,
    });
    expect(openAvailable).toHaveBeenLastCalledWith(
      'u1',
      { target: 'apps', serverIds: [], accountIds: ['n1'], parts: ['apps'] },
      'pelo workflow «Teste»',
    );
  });

  it('sem Nextcloud ligado explica', async () => {
    const saved = accounts;
    accounts = [];
    await expect(
      runNextcloud(context({ operation: 'status.get' })),
    ).rejects.toThrow('Não há nenhum Nextcloud ligado');
    accounts = saved;
  });

  it('abrir atualizações escreve; ler não', () => {
    expect(
      isWriteNode({ type: 'nextcloud', config: { operation: 'updates.open' } }),
    ).toBe(true);
    for (const operation of ['status.get', 'apps.list', 'updates.list'])
      expect(isWriteNode({ type: 'nextcloud', config: { operation } })).toBe(
        false,
      );
  });

  it('os modelos: o servidor e as apps em ramos à parte, e a instalação de cada parte', () => {
    const updates = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'apps-updates',
    )!;
    const node = (id: string) => updates.nodes.find((item) => item.id === id)!;
    expect(updates.edges).toContainEqual({
      from: 'quando',
      to: 'verNextcloud',
    });
    expect(node('abrirNextcloud')).toMatchObject({
      type: 'nextcloud',
      config: { operation: 'updates.open', groups: ['server'] },
    });
    expect(node('abrirNextcloudApps')).toMatchObject({
      type: 'nextcloud',
      config: { operation: 'updates.open', groups: ['apps'] },
    });
    for (const [key, parts] of [
      ['nextcloud-install', ['app']],
      ['nextcloud-apps-install', ['apps']],
    ] as const) {
      const template = WORKFLOW_TEMPLATES.find((item) => item.key === key)!;
      expect(template.nodes.find((item) => item.id === 'ver')).toMatchObject({
        type: 'nextcloud',
        config: { operation: 'updates.list' },
      });
      expect(
        template.nodes.find((item) => item.id === 'pegar')!.config,
      ).toMatchObject({ providers: ['NEXTCLOUD'], parts });
      expect(
        template.nodes.find((item) => item.id === 'instalar'),
      ).toMatchObject({ type: 'update' });
    }
  });
});
