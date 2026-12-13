import { WORKFLOW_TEMPLATES } from '../workflow.templates';
import { isWriteNode } from '../workflow.types';
import { NodeContext } from './nodeContext';
import { runNginx } from './runNginx';

const soon = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
const later = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();

jest.mock('src/nginx-proxy-manager/nginx-proxy-manager.client', () => ({
  ...jest.requireActual<object>(
    'src/nginx-proxy-manager/nginx-proxy-manager.client',
  ),
  nginxProxyManagerVersion: () => Promise.resolve('v2.12.3'),
  createNginxProxyManagerClient: () => ({
    me: () =>
      Promise.resolve({
        id: 1,
        name: 'MyHomeLab',
        email: 'npm@example.com',
        roles: ['admin'],
      }),
    proxyHosts: () => Promise.resolve([{ id: 1 }, { id: 2 }, { id: 3 }]),
    certificates: () =>
      Promise.resolve([
        {
          id: 1,
          provider: 'letsencrypt',
          domain_names: ['a.example.com'],
          expires_on: soon,
        },
        {
          id: 2,
          provider: 'letsencrypt',
          nice_name: 'b',
          domain_names: ['b.example.com'],
          expires_on: later,
        },
      ]),
  }),
}));
const latestGithubRelease = jest.fn((repo: string) =>
  Promise.resolve({
    version:
      repo === 'NginxProxyManager/nginx-proxy-manager' ? 'v2.13.0' : '0.0.0',
    url: 'https://example.com',
  }),
);
jest.mock('src/integrations/releases', () => ({
  ...jest.requireActual<object>('src/integrations/releases'),
  latestGithubRelease: (repo: string) => latestGithubRelease(repo),
}));

let accounts = [
  {
    id: 'n1',
    isActive: true,
    baseUrl: 'http://npm.test',
    username: 'npm@example.com',
    appPassword: 'x',
  },
];
const runUpdatesCronJob = jest.fn(() => Promise.resolve(1));
const openAvailable = jest.fn(() => Promise.resolve([]));

const context = (config: Record<string, unknown>) =>
  ({
    userId: 'u1',
    workflow: { name: 'Teste' },
    node: { id: 'nginx', type: 'nginx', config },
    outputs: {},
    deps: {
      accounts: { findAllByUser: () => Promise.resolve(accounts) },
      connected: { runUpdatesCronJob },
      updateFlow: { openAvailable },
    },
  }) as unknown as NodeContext;

describe('Nginx Proxy Manager', () => {
  beforeEach(() => jest.clearAllMocks());

  it('o estado: a versão, os proxy hosts e os certificados a acabar', async () => {
    const result = await runNginx(context({ operation: 'status.get' }));
    expect(result.output).toMatchObject({
      version: '2.12.3',
      user: 'npm@example.com',
      admin: true,
      proxyHosts: 3,
      certificates: 2,
      expiringCertificates: 1,
      expiring: [{ name: 'a.example.com', expiresOn: soon }],
    });
  });

  it('vê a versão nova na mesma fonte da app e abre-a para estudo', async () => {
    const list = await runNginx(context({ operation: 'updates.list' }));
    expect(list.output).toMatchObject({
      pending: 1,
      installed: '2.12.3',
      latest: '2.13.0',
      text: 'Nginx Proxy Manager: 2.12.3 → 2.13.0',
    });
    await runNginx(context({ operation: 'updates.open' }));
    expect(runUpdatesCronJob).toHaveBeenCalledWith('n1', 'u1', 'app', {
      board: false,
      projectId: null,
    });
  });

  it('sem NPM ligado explica', async () => {
    const saved = accounts;
    accounts = [];
    await expect(
      runNginx(context({ operation: 'status.get' })),
    ).rejects.toThrow('Não há nenhum Nginx Proxy Manager ligado');
    accounts = saved;
  });

  it('só abrir atualizações escreve', () => {
    expect(
      isWriteNode({ type: 'nginx', config: { operation: 'updates.open' } }),
    ).toBe(true);
    for (const operation of ['status.get', 'updates.list'])
      expect(isWriteNode({ type: 'nginx', config: { operation } })).toBe(false);
  });

  it('os modelos: o ramo nas atualizações e o Atualizar o Nginx Proxy Manager', () => {
    const updates = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'apps-updates',
    )!;
    expect(
      updates.nodes.find((node) => node.id === 'abrirNginx'),
    ).toMatchObject({
      type: 'nginx',
      y: 3300,
      config: { operation: 'updates.open', accountId: '' },
    });
    const install = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'nginx-install',
    )!;
    expect(
      install.nodes.find((node) => node.id === 'pegar')?.config,
    ).toMatchObject({
      providers: ['NGINX_PROXY_MANAGER'],
    });
  });
});
