import { Injectable } from '@nestjs/common';
import {
  AgentScheduleRunStatus,
  AppUpdateStatus,
  WorkflowRunStatus,
} from 'src/generated/prisma/client/client';
import { PrismaService } from 'src/prisma/prisma.service';

/** O que o "Repor tudo" vai apagar, contado para a janela de confirmação. */
export interface ResetSummary {
  accounts: number;
  servers: number;
  mcpServers: number;
  workflows: number;
  schedules: number;
  emailRules: number;
  todos: number;
  projects: number;
  tasks: number;
  docs: number;
  events: number;
  conversations: number;
  agents: number;
  health: number;
}

/** Um disparo a correr há mais do que isto já não conta (como no findRunningWork). */
const RUN_LIMIT_MS = 60 * 60_000;

@Injectable()
export class PrismaUserResetRepository {
  constructor(private readonly prisma: PrismaService) {}

  async passwordHash(userId: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { hashedPassword: true },
    });
    return user?.hashedPassword ?? null;
  }

  async backupJobIds(userId: string): Promise<string[]> {
    const jobs = await this.prisma.backupJob.findMany({
      where: { userId },
      select: { id: true },
    });
    return jobs.map((job) => job.id);
  }

  /** O que um reset cortava a meio: instalações, disparos e execuções de workflows dele. */
  async runningWork(userId: string): Promise<string[]> {
    const [updates, runs, workflowRuns] = await Promise.all([
      this.prisma.appUpdate.findMany({
        where: {
          userId,
          status: {
            in: [AppUpdateStatus.IN_PROGRESS, AppUpdateStatus.VERIFYING],
          },
        },
        select: {
          toVersion: true,
          component: true,
          account: { select: { displayName: true } },
        },
      }),
      this.prisma.agentScheduleRun.findMany({
        where: {
          schedule: { userId },
          status: AgentScheduleRunStatus.RUNNING,
          startedAt: { gt: new Date(Date.now() - RUN_LIMIT_MS) },
        },
        select: { schedule: { select: { title: true } } },
      }),
      this.prisma.workflowRun.findMany({
        where: { userId, status: WorkflowRunStatus.RUNNING },
        select: { workflow: { select: { name: true } } },
      }),
    ]);
    return [
      ...updates.map(
        (update) =>
          `a atualização ${update.component ?? update.account?.displayName ?? 'de uma app'} ${update.toVersion}`,
      ),
      ...runs.map((run) => `o disparo "${run.schedule.title}"`),
      ...[...new Set(workflowRuns.map((run) => run.workflow.name))].map(
        (name) => `o workflow "${name}"`,
      ),
    ];
  }

  async summary(userId: string): Promise<ResetSummary> {
    const where = { userId };
    const [
      accounts,
      servers,
      mcpServers,
      workflows,
      schedules,
      emailRules,
      todos,
      projects,
      tasks,
      docs,
      events,
      conversations,
      agents,
      weights,
      workouts,
      sleeps,
      measurements,
    ] = await Promise.all([
      this.prisma.connectedAccount.count({
        where: { userId, disconnectedAt: null },
      }),
      this.prisma.serverConnection.count({ where }),
      this.prisma.mcpServer.count({ where }),
      this.prisma.workflow.count({ where }),
      this.prisma.agentSchedule.count({ where }),
      this.prisma.emailRule.count({ where: { account: { userId } } }),
      this.prisma.todo.count({ where }),
      this.prisma.project.count({ where }),
      this.prisma.boardTask.count({ where }),
      this.prisma.doc.count({ where }),
      this.prisma.calendarEvent.count({ where }),
      this.prisma.conversation.count({ where }),
      this.prisma.agent.count({ where }),
      this.prisma.weightEntry.count({ where }),
      this.prisma.workout.count({ where }),
      this.prisma.sleepSession.count({ where }),
      this.prisma.bodyMeasurement.count({ where }),
    ]);
    return {
      accounts,
      servers,
      mcpServers,
      workflows,
      schedules,
      emailRules,
      todos,
      projects,
      tasks,
      docs,
      events,
      conversations,
      agents,
      health: weights + workouts + sleeps + measurements,
    };
  }

  async conversationIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.conversation.findMany({
      where: { userId },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  /**
   * Apaga tudo o que é dele numa transação: guarda a linha do User tal e qual, apaga-a
   * (todas as relações ao User são onDelete: Cascade) e volta a pô-la igual — o mesmo id,
   * a password e o tokenVersion, por isso a sessão continua válida. Antes, as tabelas com
   * chaves estrangeiras RESTRICT/NO ACTION entre coisas dele (treinos → tipos de exercício,
   * backups → destinos, cartões → colunas, serviços → categorias), para a cascata não parar.
   */
  async wipe(userId: string): Promise<void> {
    await this.prisma.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<{ row: unknown }[]>`
          SELECT row_to_json(u) AS row FROM "User" u WHERE u.id = ${userId}`;
        if (!rows.length) throw new Error('Utilizador não encontrado.');
        const row = JSON.stringify(rows[0].row);
        await tx.workout.deleteMany({ where: { userId } });
        await tx.backupJob.deleteMany({ where: { userId } });
        await tx.boardTask.deleteMany({ where: { userId } });
        await tx.service.deleteMany({ where: { userId } });
        await tx.$executeRaw`DELETE FROM "User" WHERE id = ${userId}`;
        await tx.$executeRaw`
          INSERT INTO "User" SELECT * FROM json_populate_record(NULL::"User", ${row}::json)`;
      },
      { timeout: 300_000, maxWait: 10_000 },
    );
  }
}
