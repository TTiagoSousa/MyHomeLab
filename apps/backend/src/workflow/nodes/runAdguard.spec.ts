import { WORKFLOW_TEMPLATES } from '../workflow.templates';
import { isWriteNode } from '../workflow.types';
import { NodeContext } from './nodeContext';
import { runAdguard } from './runAdguard';

const refreshFilters = jest.fn((allowlist: boolean) =>
  Promise.resolve({ updated: allowlist ? 0 : 3 }),
);
jest.mock('src/adguard/adguard.client', () => ({
  ADGUARD_REPOSITORY: 'AdguardTeam/AdGuardHome',
  createAdguardClient: () => ({
    status: () =>
      Promise.resolve({
        version: 'v0.107.50',
        running: true,
        protection_enabled: true,
      }),
    filteringStatus: () =>
      Promise.resolve({
        enabled: true,
        interval: 0,
        filters: [
          {
            id: 1,
            name: 'AdGuard DNS filter',
            url: 'https://example.com/a.txt',
            enabled: true,
            rules_count: 50000,
            last_updated: '2026-12-08T04:00:00Z',
          },
        ],
        whitelist_filters: null,
        user_rules: [],
      }),
    refreshFilters: (allowlist: boolean) => refreshFilters(allowlist),
  }),
}));
jest.mock('src/integrations/releases', () => ({
  ...jest.requireActual<object>('src/integrations/releases'),
  latestGithubRelease: () =>
    Promise.resolve({ version: '0.107.51', url: 'https://example.com' }),
}));

let accounts = [
  {
    id: 'a1',
    isActive: true,
    baseUrl: 'http://adguard.test',
    username: 'admin',
    appPassword: 'x',
  },
];
const runUpdatesCronJob = jest.fn(() => Promise.resolve(1));
const openAvailable = jest.fn(() => Promise.resolve([]));

const context = (config: Record<string, unknown>) =>
  ({
    userId: 'u1',
    workflow: { name: 'Teste' },
    node: { id: 'adguard', type: 'adguard', config },
    outputs: {},
    deps: {
      accounts: { findAllByUser: () => Promise.resolve(accounts) },
      connected: { runUpdatesCronJob },
      updateFlow: { openAvailable },
    },
  }) as unknown as NodeContext;

describe('AdGuard', () => {
  beforeEach(() => jest.clearAllMocks());

  it('atualiza as listas de bloqueio e as de permissão à parte', async () => {
    const block = await runAdguard(
      context({ operation: 'blocklists.refresh' }),
    );
    expect(refreshFilters).toHaveBeenLastCalledWith(false);
    expect(block.output).toEqual({ updated: 3 });
    const allow = await runAdguard(
      context({ operation: 'allowlists.refresh' }),
    );
    expect(refreshFilters).toHaveBeenLastCalledWith(true);
    expect(allow.summary).toBe('listas de permissão já em dia');
  });

  it('as listas com as regras e quando foram atualizadas', async () => {
    const result = await runAdguard(context({ operation: 'filters.list' }));
    expect(result.output).toMatchObject({
      blocklists: [{ name: 'AdGuard DNS filter', rules: 50000 }],
      allowlists: [],
    });
  });

  it('vê a versão nova sem gravar nada e abre-a para estudo', async () => {
    const list = await runAdguard(context({ operation: 'updates.list' }));
    expect(list.output).toMatchObject({
      pending: 1,
      installed: '0.107.50',
      latest: '0.107.51',
    });
    expect(runUpdatesCronJob).not.toHaveBeenCalled();
    await runAdguard(context({ operation: 'updates.open' }));
    expect(openAvailable).toHaveBeenCalledWith(
      'u1',
      { target: 'apps', serverIds: [], accountIds: ['a1'], parts: ['app'] },
      'pelo workflow «Teste»',
    );
  });

  it('sem AdGuard ligado explica', async () => {
    const saved = accounts;
    accounts = [];
    await expect(
      runAdguard(context({ operation: 'status.get' })),
    ).rejects.toThrow('Não há nenhum AdGuard ligado');
    accounts = saved;
  });

  it('atualizar listas e abrir atualizações escrevem; ler não', () => {
    for (const operation of [
      'blocklists.refresh',
      'allowlists.refresh',
      'updates.open',
    ])
      expect(isWriteNode({ type: 'adguard', config: { operation } })).toBe(
        true,
      );
    for (const operation of ['status.get', 'filters.list', 'updates.list'])
      expect(isWriteNode({ type: 'adguard', config: { operation } })).toBe(
        false,
      );
  });

  it('os modelos: o ramo nas atualizações e as listas todos os dias', () => {
    const updates = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'apps-updates',
    )!;
    expect(updates.edges).toContainEqual({ from: 'quando', to: 'verAdguard' });
    for (const [key, operation] of [
      ['adguard-blocklists', 'blocklists.refresh'],
      ['adguard-allowlists', 'allowlists.refresh'],
    ]) {
      const template = WORKFLOW_TEMPLATES.find((item) => item.key === key)!;
      expect(template.nodes[0].config).toMatchObject({
        mode: 'schedule',
        repeat: 'DAILY',
      });
      expect(template.nodes[1]).toMatchObject({
        type: 'adguard',
        config: { operation },
      });
    }
  });
});
