import { parseGraph } from '../helpers/parseGraph';
import { withTemplateDocs } from '../helpers/withTemplateDocs';
import { WORKFLOW_TEMPLATES } from '../workflow.templates';
import { isWriteNode } from '../workflow.types';
import { NodeContext } from './nodeContext';
import { runProxmox } from './runProxmox';

const resizeDisk = jest.fn(() => Promise.resolve('UPID:1'));
const waitTask = jest.fn(() => Promise.resolve('OK'));
let storageFree = 100;

jest.mock('src/proxmox/proxmox.client', () => ({
  createProxmoxClient: () => ({
    guestConfig: () =>
      Promise.resolve({ rootfs: 'local-lvm:vm-101-disk-0,size=8G' }),
    clusterResources: () =>
      Promise.resolve([
        {
          type: 'storage',
          storage: 'local-lvm',
          node: 'pve',
          maxdisk: 200 * 1024 ** 3,
          disk: (200 - storageFree) * 1024 ** 3,
        },
      ]),
    resizeDisk,
    waitTask,
  }),
}));

let previousGrowths: { output: unknown; startedAt: Date }[] = [];

const context = (config: Record<string, unknown>) =>
  ({
    userId: 'u1',
    node: { id: 'aumentar', type: 'proxmox', config },
    outputs: {
      cada: {
        item: {
          serverId: 's1',
          server: 'pve',
          node: 'pve',
          kind: 'ct',
          vmid: 101,
          name: 'web',
        },
      },
    },
    deps: {
      prisma: {
        serverConnection: {
          findFirst: () => Promise.resolve({ id: 's1' }),
        },
        workflowRunStep: { findMany: () => Promise.resolve(previousGrowths) },
      },
      servers: { connectionById: () => Promise.resolve({ id: 's1' }) },
    },
  }) as unknown as NodeContext;

describe('Proxmox · Aumentar disco', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    previousGrowths = [];
    storageFree = 100;
  });

  it('aumenta o disco do item escolhido', async () => {
    const result = await runProxmox(
      context({ operation: 'disk.grow', target: '{{cada.item}}', growGb: 20 }),
    );
    expect(resizeDisk).toHaveBeenCalledWith(
      expect.objectContaining({ node: 'pve', kind: 'lxc' }),
      'rootfs',
      '+20G',
    );
    expect(result.output).toMatchObject({ grown: 20, disk: 'rootfs' });
  });

  it('não aumenta se o storage ficava com menos de 5 GB', async () => {
    storageFree = 22;
    await expect(
      runProxmox(
        context({
          operation: 'disk.grow',
          target: '{{cada.item}}',
          growGb: 20,
        }),
      ),
    ).rejects.toThrow('Não aumentei');
    expect(resizeDisk).not.toHaveBeenCalled();
  });

  it('nunca aumenta mais de 50 GB de uma vez', async () => {
    await expect(
      runProxmox(
        context({
          operation: 'disk.grow',
          target: '{{cada.item}}',
          growGb: 500,
        }),
      ),
    ).rejects.toThrow('entre 1 e 50');
    expect(resizeDisk).not.toHaveBeenCalled();
  });

  it('não aumenta o mesmo disco duas vezes na mesma hora', async () => {
    previousGrowths = [
      {
        output: { grown: 20, serverId: 's1', vmid: 101 },
        startedAt: new Date(Date.now() - 20 * 60_000),
      },
    ];
    await expect(
      runProxmox(
        context({
          operation: 'disk.grow',
          target: '{{cada.item}}',
          growGb: 20,
        }),
      ),
    ).rejects.toThrow('há 20 min');
    expect(resizeDisk).not.toHaveBeenCalled();
  });

  it('aumentar escreve, ler não', () => {
    expect(
      isWriteNode({ type: 'proxmox', config: { operation: 'disk.grow' } }),
    ).toBe(true);
    expect(
      isWriteNode({ type: 'proxmox', config: { operation: 'disks.list' } }),
    ).toBe(false);
    expect(isWriteNode({ type: 'doc', config: {} })).toBe(true);
  });
});

describe('Proxmox · Atualizações do host', () => {
  const server = { id: 's1', name: 'Homelab', userId: 'u1' };
  const checkHostNow = jest.fn();
  const openHostForStudy = jest.fn();
  const updatesContext = (operation: string, kinds: string[] = []) =>
    ({
      userId: 'u1',
      workflow: { name: 'Atualizações das apps' },
      node: { id: 'ver', type: 'proxmox', config: { operation, kinds } },
      outputs: {},
      deps: {
        prisma: {
          serverConnection: { findMany: () => Promise.resolve([server]) },
        },
        updates: { checkHostNow, openHostForStudy },
      },
    }) as unknown as NodeContext;
  const available = { statusName: 'Disponível', task: null, available: true };
  const result = {
    total: 3,
    pve: { from: '9.1.2', to: '9.1.4' },
    packages: [
      { name: 'pve-manager', from: '9.1.2', to: '9.1.4' },
      { name: 'openssl', from: '3.5.9', to: '3.5.10' },
      { name: 'proxmox-kernel-6.17', from: '6.17.2', to: '6.17.4' },
    ],
  };

  beforeEach(() => jest.clearAllMocks());

  it('a versão e os pacotes contam à parte (o pve-manager não entra nos pacotes)', async () => {
    checkHostNow.mockResolvedValue({
      result,
      version: available,
      packages: available,
    });
    const both = await runProxmox(updatesContext('updates.list'));
    expect(both.output).toMatchObject({ count: 3, pending: 2 });
    const text = String((both.output as { text: string }).text);
    expect(text).toContain('Proxmox VE 9.1.2 → 9.1.4');
    expect(text).toContain('2 pacotes do sistema');
    expect(text).not.toContain('- pve-manager');
    const onlyPackages = await runProxmox(
      updatesContext('updates.list', ['packages']),
    );
    expect(onlyPackages.output).toMatchObject({ count: 2, pending: 1 });
    expect(
      String((onlyPackages.output as { text: string }).text),
    ).not.toContain('Proxmox VE 9.1.2');
  });

  it('já no projeto: não fica por abrir', async () => {
    checkHostNow.mockResolvedValue({
      result,
      version: {
        statusName: 'Espera por estudo',
        task: 'SRV-4',
        available: false,
      },
      packages: null,
    });
    const read = await runProxmox(updatesContext('updates.list', ['version']));
    expect(read.output).toMatchObject({ count: 1, pending: 0 });
  });

  it('abre para estudo só o grupo do ramo', async () => {
    openHostForStudy.mockResolvedValue([
      {
        id: 'u-1',
        kind: 'packages',
        task: 'SRV-5',
        hostPackages: 18,
        toVersion: '9.3.1',
      },
    ]);
    const opened = await runProxmox(
      updatesContext('updates.open', ['packages']),
    );
    expect(openHostForStudy).toHaveBeenCalledWith('s1', expect.any(String), [
      'packages',
    ]);
    expect(opened.output).toMatchObject({ opened: 1, tasks: ['SRV-5'] });
  });

  it('abrir escreve, ver não', () => {
    expect(
      isWriteNode({ type: 'proxmox', config: { operation: 'updates.open' } }),
    ).toBe(true);
    expect(
      isWriteNode({ type: 'proxmox', config: { operation: 'updates.list' } }),
    ).toBe(false);
  });
});

describe('Modelos', () => {
  it.each(WORKFLOW_TEMPLATES.map((template) => [template.key, template]))(
    '%s passa na validação do desenho',
    (_key, template) => {
      const nodes = withTemplateDocs(template.nodes, { cuidados: 'doc-1' });
      expect(() =>
        parseGraph(
          nodes,
          template.edges.map((edge, index) => ({
            id: `e${index}`,
            port: 'out',
            ...edge,
          })),
        ),
      ).not.toThrow();
    },
  );

  it('o "Disco cheio" liga o guia de cuidados ao agente', () => {
    const template = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'disk-full',
    )!;
    const nodes = withTemplateDocs(template.nodes, { cuidados: 'doc-1' });
    const agent = nodes.find((node) => node.id === 'verificar')!;
    expect((agent.config as Record<string, unknown>).docIds).toEqual(['doc-1']);
  });
});
