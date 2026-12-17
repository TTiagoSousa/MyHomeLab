import { buildUpdatesTools } from './updates-tools';
import { AgentContext } from '../agents/agent-context';
import { guestBackupJobs } from 'src/proxmox/helpers/guestBackupJobs';

jest.mock('src/proxmox/proxmox.client', () => ({
  createProxmoxClient: (connection: { id: string }) => connection,
}));
jest.mock('src/proxmox/helpers/guestBackupJobs', () => ({
  guestBackupJobs: jest.fn(),
}));

const recent = new Date(Date.now() - 2 * 3_600_000);
const servers = [
  { id: 'pve-a', name: 'Casa' },
  { id: 'pve-b', name: 'Escritório' },
];

function pbsTool(update: unknown) {
  (guestBackupJobs as jest.Mock).mockImplementation((client: { id: string }) =>
    Promise.resolve({
      type: 'CT',
      jobs: [],
      latest: { at: recent, storage: `pbs-${client.id}` },
    }),
  );
  const context = {
    userId: 'user-1',
    connectedAccountRepository: {
      findAllByUser: jest.fn().mockResolvedValue([]),
    },
    serverConnections: { connectionsFor: jest.fn().mockResolvedValue(servers) },
    updates: { findForAgent: jest.fn().mockResolvedValue(update) },
  } as unknown as AgentContext;
  return buildUpdatesTools(context).find(
    (tool) => tool.name === 'pbs_backups',
  )!;
}

describe('pbs_backups no Proxmox', () => {
  beforeEach(() => (guestBackupJobs as jest.Mock).mockReset());

  it('com a atualização, só vê o servidor da máquina', async () => {
    const tool = pbsTool({
      id: 'u1',
      guestVmid: null,
      hostServerId: null,
      account: { serverConnectionId: 'pve-b', guestVmid: 114 },
    });
    const result = await tool.handler({ update: 'u1' });
    expect(result).toContain('Proxmox «Escritório»');
    expect(result).not.toContain('Proxmox «Casa»');
    expect(result).toContain('CT 114');
    expect(result).toContain('recente');
    expect(guestBackupJobs).toHaveBeenCalledTimes(1);
  });

  it('sem saber o servidor, com vários, não dá o backup como confirmado', async () => {
    const tool = pbsTool(null);
    const result = await tool.handler({ guest: '114' });
    expect(result).toContain('não sei em qual está a máquina 114');
    expect(result).toContain('não confirmado');
    expect(result).not.toContain(', recente)');
  });
});
