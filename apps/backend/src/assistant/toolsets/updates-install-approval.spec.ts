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
