import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { Agent } from 'src/generated/prisma/client/client';
import {
  AgentData,
  AgentDeletion,
  AgentReferences,
  AgentRepository,
  NewAgent,
} from '../agent-repository';

/** A equipa de agentes é de cada utilizador. */
@Injectable()
export class PrismaAgentRepository implements AgentRepository {
  constructor(private readonly prisma: PrismaService) {}

  findTeam(userId: string): Promise<Agent[]> {
    return this.prisma.agent.findMany({
      where: { userId },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
  }

  findById(userId: string, id: string): Promise<Agent | null> {
    return this.prisma.agent.findFirst({ where: { id, userId } });
  }

  async createTeam(userId: string, agents: NewAgent[]): Promise<void> {
    await this.prisma.agent.createMany({
      data: agents.map((agent) => ({ ...agent, userId })),
      skipDuplicates: true,
    });
  }

  create(userId: string, agent: NewAgent): Promise<Agent> {
    return this.prisma.agent.create({ data: { ...agent, userId } });
  }

  update(id: string, data: Partial<AgentData>): Promise<Agent> {
    return this.prisma.agent.update({ where: { id }, data });
  }

  async findReferences(userId: string, key: string): Promise<AgentReferences> {
    const [schedules, workflows, workflowNodes, appAccess, docLinks, projects] =
      await Promise.all([
        this.prisma.agentSchedule.findMany({
          where: { userId, agentKey: key },
          select: { id: true, title: true, enabled: true },
          orderBy: { createdAt: 'asc' },
        }),
        this.prisma.workflow.findMany({
          where: { userId, agentKey: key },
          select: { id: true, name: true },
          orderBy: { createdAt: 'asc' },
        }),
        // Os passos ficam no JSON dos nós (config.agentKey); não há coluna por onde filtrar.
        this.prisma.$queryRaw<{ id: string; name: string }[]>`
          SELECT w."id", w."name" FROM "Workflow" w
          WHERE w."userId" = ${userId}
            AND jsonb_typeof(w."nodes") = 'array'
            AND EXISTS (
              SELECT 1 FROM jsonb_array_elements(w."nodes") node
              WHERE node->'config'->>'agentKey' = ${key}
            )
          ORDER BY w."createdAt"`,
        this.prisma.agentAppAccess.count({ where: { userId, agentKey: key } }),
        this.prisma.docLink.count({
          where: { type: 'AGENT', targetId: key, doc: { userId } },
        }),
        this.prisma.project.findMany({
          where: { userId, agentKeys: { has: key } },
          select: { id: true, name: true },
          orderBy: { position: 'asc' },
        }),
      ]);
    return {
      schedules,
      workflows,
      workflowNodes,
      appAccess,
      docLinks,
      projects,
    };
  }

  /**
   * Antes ficavam disparos, workflows, permissões, ligações de documentos e projetos a
   * apontar para uma chave que já não existia: um disparo corria um agente fantasma e
   * um agente novo com a mesma chave herdava permissões e documentos que não eram dele.
   * Os passos de agente dos workflows não se reescrevem (o desenho é dele): ficam na
   * lista para ele os rever.
   */
  async delete(agent: Agent, bossKey: string): Promise<AgentDeletion> {
    const { userId, key } = agent;
    const references = await this.findReferences(userId, key);
    const team = await this.prisma.$transaction(async (tx) => {
      const moved = await tx.agent.updateMany({
        where: { userId, reportsToId: agent.id },
        data: { reportsToId: agent.reportsToId },
      });
      await tx.agentAppAccess.deleteMany({ where: { userId, agentKey: key } });
      await tx.docLink.deleteMany({
        where: { type: 'AGENT', targetId: key, doc: { userId } },
      });
      await tx.agentSchedule.updateMany({
        where: { userId, agentKey: key },
        data: { agentKey: bossKey, enabled: false },
      });
      await tx.workflow.updateMany({
        where: { userId, agentKey: key },
        data: { agentKey: null },
      });
      await tx.$executeRaw`
        UPDATE "Project" SET "agentKeys" = array_remove("agentKeys", ${key}), "updatedAt" = NOW()
        WHERE "userId" = ${userId} AND ${key} = ANY("agentKeys")`;
      // Servidores MCP, tarefas do quadro e avisos de disco também guardam a chave:
      // sem isto um agente novo com a mesma chave herdava-os.
      await tx.$executeRaw`
        UPDATE "McpServer" SET "agentKeys" = array_remove("agentKeys", ${key}), "updatedAt" = NOW()
        WHERE "userId" = ${userId} AND ${key} = ANY("agentKeys")`;
      await tx.boardTask.updateMany({
        where: { userId, assignee: key },
        data: { assignee: null },
      });
      await tx.diskAlert.updateMany({
        where: { userId, agentKey: key },
        data: { agentKey: null },
      });
      await tx.agentSetting.deleteMany({ where: { userId, agentKey: key } });
      await tx.agent.delete({ where: { id: agent.id } });
      return moved.count;
    });
    return { ...references, team };
  }

  async findOwnerOfTool(userId: string, tool: string): Promise<string | null> {
    const owner = await this.prisma.agent.findFirst({
      where: { userId, isActive: true, tools: { has: tool } },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      select: { key: true },
    });
    return owner?.key ?? null;
  }
}
