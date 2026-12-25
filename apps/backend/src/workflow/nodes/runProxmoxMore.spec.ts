import { WORKFLOW_TEMPLATES } from '../workflow.templates';
import { isWriteNode } from '../workflow.types';
import { NodeContext } from './nodeContext';
import { runProxmox } from './runProxmox';

const web = {
  node: 'pve',
  kind: 'lxc',
  guest: { vmid: 101, name: 'web', status: 'running' },
};
const guestPower = jest.fn(() => Promise.resolve('UPID:2'));
const createSnapshot = jest.fn(() => Promise.resolve('UPID:3'));

jest.mock('src/proxmox/proxmox.client', () => ({
  createProxmoxClient: () => ({
    listGuests: () => Promise.resolve([web]),
    findGuest: (name: string) => Promise.resolve(name === 'web' ? web : null),
    clusterResources: () =>
      Promise.resolve([
        {
          type: 'lxc',
          vmid: 101,
          name: 'web',
          node: 'pve',
          status: 'running',
          cpu: 0.05,
          mem: 1024 ** 3,
          maxmem: 2 * 1024 ** 3,
        },
        {
          type: 'qemu',
          vmid: 200,
          name: 'casa',
          node: 'pve',
          status: 'stopped',
        },
        { type: 'qemu', vmid: 9000, name: 'modelo', node: 'pve', template: 1 },
        {
          type: 'storage',
          storage: 'local-lvm',
          node: 'pve',
          disk: 50 * 1024 ** 3,
          maxdisk: 200 * 1024 ** 3,
        },
      ]),
    guestPower,
    createSnapshot,
    waitTask: () => Promise.resolve('OK'),
    getGuestStatus: () => Promise.resolve({ status: 'stopped' }),
    guestTasks: () =>
      Promise.resolve([
        { type: 'vzshutdown', upid: 'UPID:9', user: 'root@pam', starttime: 9 },
      ]),
  }),
}));

let servers = [{ id: 's1', name: 'Homelab' }];

const context = (config: Record<string, unknown>) =>
  ({
    userId: 'u1',
    workflow: { name: 'Teste' },
    node: { id: 'px', type: 'proxmox', config },
    outputs: { cada: { item: { vmid: 101 } } },
    deps: {
      prisma: {
        serverConnection: { findMany: () => Promise.resolve(servers) },
      },
      servers: { connectionById: () => Promise.resolve({ id: 's1' }) },
    },
  }) as unknown as NodeContext;

describe('Proxmox · CTs, VMs, storage e snapshots', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    servers = [{ id: 's1', name: 'Homelab' }];
  });

  it('lista os CTs e VMs sem os modelos, com filtro por estado', async () => {
    const all = await runProxmox(context({ operation: 'guests.list' }));
    expect(all.output).toMatchObject({ count: 2, running: 1 });
    const stopped = await runProxmox(
      context({ operation: 'guests.list', status: 'stopped' }),
    );
    expect(stopped.output).toMatchObject({ count: 1 });
  });

  it('liga e desliga pelo número ou pelo nome', async () => {
    await runProxmox(
      context({ operation: 'guest.shutdown', target: '{{cada.item.vmid}}' }),
    );
    expect(guestPower).toHaveBeenCalledWith(web, 'shutdown');
    await runProxmox(context({ operation: 'guest.start', target: 'web' }));
    expect(guestPower).toHaveBeenCalledWith(web, 'start');
    await expect(
      runProxmox(context({ operation: 'guest.start', target: 'nada' })),
    ).rejects.toThrow('Não há nenhum CT ou VM');
  });

  it('desligado manualmente? segue por sim ou não', async () => {
    const manual = await runProxmox(
      context({ operation: 'guest.manualStop', target: '{{cada.item.vmid}}' }),
    );
    expect(manual.port).toBe('sim');
    expect(manual.output).toMatchObject({ manual: true, user: 'root@pam' });
    const empty = await runProxmox(
      context({ operation: 'guest.manualStop', target: '' }),
    );
    expect(empty.port).toBe('nao');
    const missing = await runProxmox(
      context({ operation: 'guest.manualStop', target: 'nada' }),
    );
    expect(missing.port).toBe('nao');
    expect(
      isWriteNode({
        type: 'proxmox',
        config: { operation: 'guest.manualStop' },
      }),
    ).toBe(false);
  });

  it('o snapshot precisa de um nome que o Proxmox aceite', async () => {
    await expect(
      runProxmox(
        context({
          operation: 'snapshot.create',
          target: '101',
          snapshot: '1 mau',
        }),
      ),
    ).rejects.toThrow('começa por uma letra');
    await runProxmox(
      context({
        operation: 'snapshot.create',
        target: '101',
        snapshot: 'antes_update',
      }),
    );
    expect(createSnapshot).toHaveBeenCalledWith(
      web,
      'antes_update',
      'Pelo workflow «Teste»',
    );
  });

  it('o storage dá o espaço livre', async () => {
    const result = await runProxmox(context({ operation: 'storage.list' }));
    expect(result.output).toMatchObject({ count: 1, maxUsage: 25 });
  });

  it('com mais do que um servidor, pede para escolher', async () => {
    servers = [
      { id: 's1', name: 'Homelab' },
      { id: 's2', name: 'Outro' },
    ];
    await expect(
      runProxmox(context({ operation: 'guests.list' })),
    ).rejects.toThrow('escolhe qual');
  });

  it('ligar, desligar, snapshots e backups escrevem; ler não', () => {
    for (const operation of [
      'guest.start',
      'guest.stop',
      'snapshot.create',
      'snapshot.delete',
      'guest.backup',
    ]) {
      expect(isWriteNode({ type: 'proxmox', config: { operation } })).toBe(
        true,
      );
    }
    for (const operation of [
      'guests.list',
      'guest.status',
      'storage.list',
      'nodes.list',
    ]) {
      expect(isWriteNode({ type: 'proxmox', config: { operation } })).toBe(
        false,
      );
    }
  });
});

describe('modelo "Atualizações das apps"', () => {
  it('abre as novas de todas as apps num só passo e depois vê o Proxmox', () => {
    const template = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'apps-updates',
    )!;
    const node = (id: string) => template.nodes.find((item) => item.id === id)!;
    expect(template.nodes).toHaveLength(5);
    expect(node('abrirApps')).toMatchObject({
      type: 'update',
      config: { operation: 'update.open', target: 'apps', providers: [] },
    });
    expect((node('abrirApps').config as { parts: string[] }).parts).toEqual(
      expect.arrayContaining(['app', 'system', 'addons', 'hacs', 'apps']),
    );
    expect(
      template.nodes
        .filter((item) => item.type === 'proxmox')
        .map((item) => item.config),
    ).toEqual([
      {
        operation: 'updates.list',
        serverIds: [],
        kinds: [],
        onFail: 'continue',
      },
      { operation: 'updates.open', serverIds: [], kinds: [] },
    ]);
    expect(template.edges).toEqual([
      { from: 'quando', to: 'abrirApps' },
      { from: 'abrirApps', to: 'verProxmox' },
      { from: 'verProxmox', to: 'novasProxmox' },
      { from: 'novasProxmox', port: 'sim', to: 'abrirProxmox' },
    ]);
  });
});
