import { WORKFLOW_TEMPLATES } from '../workflow.templates';
import { isWriteNode } from '../workflow.types';
import { NodeContext } from './nodeContext';
import { runPbs } from './runPbs';

const GIB = 1024 ** 3;
const latestPbsRelease = jest.fn(() =>
  Promise.resolve({ version: '4.2.9', url: 'https://example.com' }),
);

jest.mock('src/pbs/pbs.client', () => {
  const version = () => Promise.resolve({ version: '4.2', release: '7' });
  return {
    ...jest.requireActual<object>('src/pbs/pbs.client'),
    pbsVersion: () => Promise.resolve('4.2.7'),
    latestPbsRelease: () => latestPbsRelease(),
    createPbsClient: () => ({
      version,
      nodeStatus: () => Promise.resolve({ uptime: 3600 }),
      datastoreUsage: () =>
        Promise.resolve([
          { store: 'nas', total: 100 * GIB, used: 90 * GIB, avail: 10 * GIB },
          { store: 'local', total: 100 * GIB, used: 20 * GIB, avail: 80 * GIB },
          { store: 'usb', error: 'unable to open chunk store' },
        ]),
    }),
  };
});

const accounts = [
  {
    id: 'p1',
    provider: 'PBS',
    isActive: true,
    baseUrl: 'https://pbs.test:8007',
    accessToken: 'segredo',
    username: 'root@pam!myhomelab',
  },
];
const runUpdatesCronJob = jest.fn(() => Promise.resolve(1));
const openAvailable = jest.fn(() => Promise.resolve([]));

const context = (config: Record<string, unknown>) =>
  ({
    userId: 'u1',
    workflow: { name: 'Teste' },
    node: { id: 'pbs', type: 'pbs', config },
    outputs: {},
    deps: {
      accounts: { findAllByUser: () => Promise.resolve(accounts) },
      connected: { runUpdatesCronJob },
      updateFlow: { openAvailable },
    },
  }) as unknown as NodeContext;

describe('PBS', () => {
  beforeEach(() => jest.clearAllMocks());

  it('o estado: a versão completa e os datastores quase cheios', async () => {
    const result = await runPbs(context({ operation: 'status.get' }));
    expect(result.output).toMatchObject({
      version: '4.2.7',
      uptime: 3600,
      datastores: 3,
      fullCount: 2,
    });
  });

  it('os datastores: cheio pelo limite ou com erro, por nome', async () => {
    const result = await runPbs(
      context({ operation: 'datastores.list', fullPercent: 95 }),
    );
    const output = result.output as {
      items: { name: string }[];
      full: object[];
    };
    expect(output.items.map((item) => item.name)).toEqual([
      'local',
      'nas',
      'usb',
    ]);
    expect(output.full).toEqual([
      expect.objectContaining({ key: 'pbs:p1:usb', full: true }),
    ]);
  });

  it('as atualizações: a instalada e a mais recente do apt', async () => {
    const result = await runPbs(context({ operation: 'updates.list' }));
    expect(result.output).toMatchObject({
      pending: 1,
      installed: '4.2.7',
      latest: '4.2.9',
      text: 'PBS: 4.2.7 → 4.2.9',
    });
  });

  it('abrir para estudo é escrita; o resto só lê', async () => {
    const node = (operation: string) => ({
      id: 'x',
      type: 'pbs',
      name: 'PBS',
      config: { operation },
      position: { x: 0, y: 0 },
    });
    expect(isWriteNode(node('updates.open') as never)).toBe(true);
    expect(isWriteNode(node('status.get') as never)).toBe(false);
    await runPbs(context({ operation: 'updates.open' }));
    expect(runUpdatesCronJob).toHaveBeenCalledWith('p1', 'u1', 'app', {
      board: false,
      projectId: null,
    });
  });

  it('o modelo de instalação e o ramo nas atualizações das apps', () => {
    expect(WORKFLOW_TEMPLATES.some((item) => item.key === 'pbs-install')).toBe(
      true,
    );
    const apps = WORKFLOW_TEMPLATES.find((item) =>
      item.nodes.some((node) => node.id === 'verPbs'),
    );
    expect(apps).toBeDefined();
  });
});
