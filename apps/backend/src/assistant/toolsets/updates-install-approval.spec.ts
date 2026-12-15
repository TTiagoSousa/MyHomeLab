import { buildUpdatesTools } from './updates-tools';
import { AgentContext } from '../agents/agent-context';

const update = { id: 'u1', status: 'WAITING' };

function setStatusTool(source: string) {
  const setStatus = jest.fn().mockResolvedValue('passou a READY');
  const approvals = { create: jest.fn().mockResolvedValue({ id: 'a1' }) };
  const context = {
    userId: 'user-1',
    source,
    conversationId: source === 'chat' ? 'c1' : undefined,
    updates: {
      findForAgent: jest.fn().mockResolvedValue(update),
      setStatus,
    },
    approvals,
  } as unknown as AgentContext;
  const tool = buildUpdatesTools(context).find(
    (item) => item.name === 'update_set_status',
  )!;
  return { tool, setStatus, approvals };
}

describe('aprovar uma instalação', () => {
  it('a resposta dele num comentário vale como o "Sim, instalar"', async () => {
    const { tool, setStatus, approvals } = setStatusTool('comment');
    await tool.handler({
      update: 'u1',
      status: 'install',
      comment: 'Respondeu A',
    });
    expect(setStatus).toHaveBeenCalledWith(
      update,
      'todo',
      expect.stringContaining('comentário'),
    );
    expect(approvals.create).not.toHaveBeenCalled();
  });

  it('no chat pede o cartão de aprovação', async () => {
    const { tool, setStatus, approvals } = setStatusTool('chat');
    await tool.handler({ update: 'u1', status: 'install', comment: 'x' });
    expect(approvals.create).toHaveBeenCalled();
    expect(setStatus).not.toHaveBeenCalled();
  });

  it('num disparo agendado é recusado', async () => {
    const { tool, setStatus } = setStatusTool('schedule');
    const result = await tool.handler({
      update: 'u1',
      status: 'install',
      comment: 'x',
    });
    expect(result).toMatch(/Recusado/);
    expect(setStatus).not.toHaveBeenCalled();
  });
});

function runTool(context: Partial<AgentContext>, status: string) {
  const run = jest.fn().mockResolvedValue('a correr');
  const tools = buildUpdatesTools({
    userId: 'user-1',
    turnId: 't1',
    updates: {
      findForAgent: jest.fn().mockResolvedValue({ id: 'u1', status }),
      run,
    },
    ...context,
  } as unknown as AgentContext);
  const tool = tools.find((item) => item.name === 'update_run')!;
  return { tool, run };
}

describe('correr uma instalação num workflow', () => {
  it('com "Pode instalar" corre as que estão em Estudo feito', async () => {
    const { tool, run } = runTool(
      { source: 'workflow', workflowInstalls: true },
      'STUDIED',
    );
    await tool.handler({ update: 'u1' });
    expect(run).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ direct: true }),
    );
  });

  it('sem "Pode instalar", ou fora de Estudo feito, fica à espera do Ready to update', async () => {
    for (const [installs, status] of [
      [false, 'STUDIED'],
      [true, 'WAITING'],
    ] as const) {
      const { tool, run } = runTool(
        { source: 'workflow', workflowInstalls: installs },
        status,
      );
      await tool.handler({ update: 'u1' });
      expect(run).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ direct: false }),
      );
    }
  });
});
