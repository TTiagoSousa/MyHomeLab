import { WORKFLOW_TEMPLATES } from '../workflow.templates';
import { isWriteNode } from '../workflow.types';
import { NodeContext } from './nodeContext';
import { runStirling } from './runStirling';

jest.mock('src/stirling/stirling.client', () => ({
  ...jest.requireActual<object>('src/stirling/stirling.client'),
  stirlingVersion: () => Promise.resolve('v3.5.0'),
  createStirlingClient: () => ({
    status: () => Promise.resolve({ status: 'UP', version: '3.5.0' }),
  }),
}));
jest.mock('src/integrations/releases', () => ({
  ...jest.requireActual<object>('src/integrations/releases'),
  latestGithubRelease: (repo: string) =>
    Promise.resolve({
      version: repo === 'Stirling-Tools/Stirling-PDF' ? 'v3.6.1' : '0.0.0',
      url: 'https://example.com',
    }),
}));

let accounts = [
  { id: 's1', isActive: true, baseUrl: 'http://pdf.test', accessToken: 'x' },
];
const runUpdatesCronJob = jest.fn(() => Promise.resolve(1));
const openAvailable = jest.fn(() => Promise.resolve([]));

const context = (config: Record<string, unknown>) =>
  ({
    userId: 'u1',
    workflow: { name: 'Teste' },
    node: { id: 'stirling', type: 'stirling', config },
    outputs: {},
    deps: {
      accounts: { findAllByUser: () => Promise.resolve(accounts) },
      connected: { runUpdatesCronJob },
      updateFlow: { openAvailable },
    },
  }) as unknown as NodeContext;

describe('Stirling-PDF', () => {
  beforeEach(() => jest.clearAllMocks());

  it('o estado: a versão limpa', async () => {
    const result = await runStirling(context({ operation: 'status.get' }));
    expect(result.output).toEqual({ version: '3.5.0', status: 'UP' });
  });

  it('vê a versão nova sem gravar nada', async () => {
    const result = await runStirling(context({ operation: 'updates.list' }));
    expect(result.output).toMatchObject({
      pending: 1,
      installed: '3.5.0',
      latest: '3.6.1',
      text: 'Stirling-PDF: 3.5.0 → 3.6.1',
    });
    expect(openAvailable).not.toHaveBeenCalled();
  });

  it('abre a versão nova para estudo, só nesta conta', async () => {
    await runStirling(context({ operation: 'updates.open' }));
    expect(runUpdatesCronJob).toHaveBeenCalledWith('s1', 'u1', 'app', {
      board: false,
      projectId: null,
    });
    expect(openAvailable).toHaveBeenCalledWith(
      'u1',
      { target: 'apps', serverIds: [], accountIds: ['s1'], parts: ['app'] },
      'pelo workflow «Teste»',
    );
  });

  it('só abrir escreve; sem conta ligada, diz onde se liga', async () => {
    expect(
      isWriteNode({
        type: 'stirling',
        config: { operation: 'updates.list' },
      } as never),
    ).toBe(false);
    expect(
      isWriteNode({
        type: 'stirling',
        config: { operation: 'updates.open' },
      } as never),
    ).toBe(true);
    accounts = [];
    await expect(
      runStirling(context({ operation: 'updates.list' })),
    ).rejects.toThrow('Apps ligadas → Stirling-PDF');
  });

  it('as atualizações das apps têm o ramo do Stirling-PDF', () => {
    const updates = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'apps-updates',
    )!;
    expect(updates.edges).toContainEqual({
      from: 'quando',
      to: 'verStirling',
    });
    expect(
      updates.nodes.find((node) => node.id === 'abrirStirling'),
    ).toMatchObject({
      type: 'stirling',
      config: { operation: 'updates.open', accountId: '' },
    });
  });
});
