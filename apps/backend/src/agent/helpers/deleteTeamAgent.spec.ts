import type { Agent } from 'src/generated/prisma/client/client';
import { PrismaAgentRepository } from '../repositories/prisma/prisma-agent-repository';
import { deleteTeamAgent } from './deleteTeamAgent';
import { describeAgentReferences } from './describeAgentReferences';

const agent = (fields: Partial<Agent>) =>
  ({ userId: 'u1', reportsToId: null, ...fields }) as Agent;

const ceo = agent({ id: 'ceo-id', key: 'ceo', name: 'Jarvis' });
const infra = agent({ id: 'infra-id', key: 'infra', reportsToId: 'ceo-id' });

/** Um Prisma falso: as leituras das referências e as escritas da transação. */
function fakePrisma() {
  const tx = {
    agent: {
      updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      delete: jest.fn().mockResolvedValue({}),
    },
    agentAppAccess: { deleteMany: jest.fn() },
    docLink: { deleteMany: jest.fn() },
    agentSchedule: { updateMany: jest.fn() },
    workflow: { updateMany: jest.fn() },
    boardTask: { updateMany: jest.fn() },
    diskAlert: { updateMany: jest.fn() },
    agentSetting: { deleteMany: jest.fn() },
    $executeRaw: jest.fn(),
  };
  const prisma = {
    agent: {
      findFirst: jest.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve([ceo, infra].find((item) => item.id === where.id)),
      ),
    },
    agentSchedule: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: 's1', title: 'Discos', enabled: true }]),
    },
    workflow: { findMany: jest.fn().mockResolvedValue([]) },
    $queryRaw: jest.fn().mockResolvedValue([{ id: 'w1', name: 'Backups' }]),
    agentAppAccess: { count: jest.fn().mockResolvedValue(3) },
    docLink: { count: jest.fn().mockResolvedValue(1) },
    project: { findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn((work: (client: typeof tx) => unknown) => work(tx)),
  };
  return { prisma, tx };
}

describe('deleteTeamAgent', () => {
  it('limpa o que apontava para a chave e devolve o que mudou', async () => {
    const { prisma, tx } = fakePrisma();
    const repository = new PrismaAgentRepository(prisma as never);

    const result = await deleteTeamAgent('infra-id', repository, 'u1');

    expect(tx.agent.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', reportsToId: 'infra-id' },
      data: { reportsToId: 'ceo-id' },
    });
    expect(tx.agentAppAccess.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'u1', agentKey: 'infra' },
    });
    expect(tx.docLink.deleteMany).toHaveBeenCalledWith({
      where: { type: 'AGENT', targetId: 'infra', doc: { userId: 'u1' } },
    });
    expect(tx.agentSchedule.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', agentKey: 'infra' },
      data: { agentKey: 'ceo', enabled: false },
    });
    expect(tx.workflow.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', agentKey: 'infra' },
      data: { agentKey: null },
    });
    expect(tx.boardTask.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', assignee: 'infra' },
      data: { assignee: null },
    });
    expect(tx.diskAlert.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', agentKey: 'infra' },
      data: { agentKey: null },
    });
    expect(tx.agentSetting.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'u1', agentKey: 'infra' },
    });
    // Projetos e servidores MCP: tira a chave das listas agentKeys.
    expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
    expect(tx.agent.delete).toHaveBeenCalledWith({ where: { id: 'infra-id' } });
    expect(result).toMatchObject({
      team: 2,
      appAccess: 3,
      docLinks: 1,
      workflowNodes: [{ id: 'w1', name: 'Backups' }],
    });
  });

  it('o CEO não se apaga', async () => {
    const { prisma, tx } = fakePrisma();
    const repository = new PrismaAgentRepository(prisma as never);
    await expect(deleteTeamAgent('ceo-id', repository, 'u1')).rejects.toThrow(
      /CEO/,
    );
    expect(tx.agent.delete).not.toHaveBeenCalled();
  });
});

describe('describeAgentReferences', () => {
  it('só as linhas com alguma coisa, com os nomes', () => {
    const lines = describeAgentReferences(
      {
        schedules: [],
        workflows: [{ id: 'w', name: 'Resumo' }],
        workflowNodes: [],
        appAccess: 0,
        docLinks: 0,
        projects: Array.from({ length: 7 }, (_, index) => ({
          id: `p${index}`,
          name: `P${index}`,
        })),
      },
      'Jarvis',
    );
    expect(lines.map((line) => line.field)).toEqual(['workflows', 'projects']);
    expect(lines[0].text).toMatch(/«Resumo»/);
    expect(lines[1].text).toMatch(/e mais 2/);
  });
});
