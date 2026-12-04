import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { NotificationService } from 'src/notification/notification.service';
import {
  NotificationKind,
  Prisma,
  Workflow,
  WorkflowRunStatus,
} from 'src/generated/prisma/client/client';
import { parseGraph } from './helpers/parseGraph';
import { workflowNextRun } from './helpers/workflowNextRun';
import {
  WorkflowGraph,
  WorkflowNode,
  WorkflowSettings,
} from './workflow.types';

export interface WorkflowInput {
  name?: string;
  description?: string;
  prompt?: string;
  agentKey?: string | null;
  projectId?: string | null;
  docIds?: string[];
  nodes?: unknown;
  edges?: unknown;
  enabled?: boolean;
  maxParallel?: number;
  settings?: unknown;
}

export interface RunsQuery {
  workflowId?: string;
  projectId?: string;
  status?: string;
  q?: string;
}

/** As execuções que ainda contam como "em curso" (ocupam a vez do workflow). */
export const ACTIVE_RUNS: WorkflowRunStatus[] = [
  WorkflowRunStatus.RUNNING,
  WorkflowRunStatus.WAITING,
];
const OPEN_RUNS: WorkflowRunStatus[] = [
  ...ACTIVE_RUNS,
  WorkflowRunStatus.QUEUED,
];
const RUNS_LIMIT = 200;
const STEP_LOGS = 80;

const runSelect = {
  id: true,
  workflowId: true,
  status: true,
  trigger: true,
  waitUntil: true,
  error: true,
  tokensIn: true,
  tokensOut: true,
  startedAt: true,
  finishedAt: true,
  workflow: {
    select: { name: true, project: { select: { id: true, name: true } } },
  },
  steps: {
    orderBy: { startedAt: 'desc' },
    take: 1,
    select: {
      nodeId: true,
      nodeName: true,
      nodeType: true,
      status: true,
      summary: true,
    },
  },
  _count: { select: { steps: true } },
} satisfies Prisma.WorkflowRunSelect;

/**
 * Os workflows (o desenho, guardado inteiro de cada vez) e as execuções. Correr é do
 * WorkflowEngine (no WorkflowRunnerModule); aqui só se põe uma execução na fila.
 */
@Injectable()
export class WorkflowService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
  ) {}

  async list(userId: string, projectId?: string) {
    const workflows = await this.prisma.workflow.findMany({
      where: {
        userId,
        ...(projectId === 'none'
          ? { projectId: null }
          : projectId
            ? { projectId }
            : {}),
      },
      orderBy: [{ enabled: 'desc' }, { name: 'asc' }],
      include: {
        project: { select: { id: true, name: true } },
        runs: {
          orderBy: { startedAt: 'desc' },
          take: 1,
          select: {
            id: true,
            status: true,
            startedAt: true,
            finishedAt: true,
            error: true,
          },
        },
      },
    });
    const active = await this.prisma.workflowRun.groupBy({
      by: ['workflowId'],
      where: { userId, status: { in: OPEN_RUNS } },
      _count: { _all: true },
    });
    return workflows.map(({ runs, ...workflow }) => ({
      ...workflow,
      lastRun: runs[0] ?? null,
      openRuns:
        active.find((entry) => entry.workflowId === workflow.id)?._count._all ??
        0,
    }));
  }

  async get(userId: string, id: string) {
    const workflow = await this.prisma.workflow.findFirst({
      where: { id, userId },
      include: { project: { select: { id: true, name: true } } },
    });
    if (!workflow) throw new NotFoundException('Esse workflow não existe.');
    return workflow;
  }

  /** O id ou o nome (para os agentes). */
  async findForAgent(
    userId: string,
    value: string,
  ): Promise<Workflow | string> {
    const wanted = value.trim();
    const byId = await this.prisma.workflow.findFirst({
      where: { id: wanted, userId },
    });
    if (byId) return byId;
    const byName = await this.prisma.workflow.findMany({
      where: { userId, name: { equals: wanted, mode: 'insensitive' } },
    });
    if (byName.length === 1) return byName[0];
    return byName.length
      ? `Há ${byName.length} workflows com o nome "${wanted}": usa o id (workflow_list).`
      : `Não encontrei o workflow "${wanted}" (workflow_list mostra-os).`;
  }

  async create(userId: string, input: WorkflowInput, createdBy = 'user') {
    const name = input.name?.trim();
    if (!name) throw new BadRequestException('Dá um nome ao workflow.');
    const graph = parseGraph(input.nodes ?? defaultNodes(), input.edges ?? []);
    const enabled = input.enabled ?? false;
    return this.prisma.workflow.create({
      data: {
        userId,
        name: name.slice(0, 120),
        description: (input.description ?? '').slice(0, 4000),
        prompt: (input.prompt ?? '').slice(0, 8000),
        agentKey: input.agentKey?.trim() || null,
        projectId: await this.ownedProject(userId, input.projectId),
        docIds: await this.ownedDocs(userId, input.docIds ?? []),
        nodes: graph.nodes as unknown as Prisma.InputJsonValue,
        edges: graph.edges as unknown as Prisma.InputJsonValue,
        enabled,
        maxParallel: parallel(input.maxParallel),
        settings: cleanSettings(input.settings) as Prisma.InputJsonValue,
        nextRunAt: workflowNextRun(graph.nodes, enabled, new Date()),
        createdBy,
      },
      include: { project: { select: { id: true, name: true } } },
    });
  }

  async update(userId: string, id: string, input: WorkflowInput) {
    const current = await this.get(userId, id);
    const graph =
      input.nodes !== undefined || input.edges !== undefined
        ? parseGraph(input.nodes ?? current.nodes, input.edges ?? current.edges)
        : (current as unknown as WorkflowGraph);
    const enabled = input.enabled ?? current.enabled;
    if (input.name !== undefined && !input.name.trim()) {
      throw new BadRequestException('Dá um nome ao workflow.');
    }
    const triggerChanged =
      triggerConfig(graph.nodes) !==
      triggerConfig(current.nodes as unknown as WorkflowNode[]);
    const switchedOn = enabled && !current.enabled;
    // Guardar outra coisa (o nome, um passo) não adia a próxima volta: só muda quando o
    // gatilho muda, quando se liga, ou quando ainda não havia hora marcada.
    const nextRunAt = !enabled
      ? null
      : triggerChanged || switchedOn || !current.nextRunAt
        ? workflowNextRun(graph.nodes, enabled, new Date())
        : current.nextRunAt;
    if (!enabled && current.enabled) await this.resolveNotices(userId, id);
    return this.prisma.workflow.update({
      where: { id },
      data: {
        ...(input.name !== undefined
          ? { name: input.name.trim().slice(0, 120) }
          : {}),
        ...(input.description !== undefined
          ? { description: input.description.slice(0, 4000) }
          : {}),
        ...(input.prompt !== undefined
          ? { prompt: input.prompt.slice(0, 8000) }
          : {}),
        ...(input.agentKey !== undefined
          ? { agentKey: input.agentKey?.trim() || null }
          : {}),
        ...(input.projectId !== undefined
          ? { projectId: await this.ownedProject(userId, input.projectId) }
          : {}),
        ...(input.docIds !== undefined
          ? { docIds: await this.ownedDocs(userId, input.docIds) }
          : {}),
        ...(input.maxParallel !== undefined
          ? { maxParallel: parallel(input.maxParallel) }
          : {}),
        ...(input.settings !== undefined
          ? { settings: cleanSettings(input.settings) as Prisma.InputJsonValue }
          : {}),
        nodes: graph.nodes as unknown as Prisma.InputJsonValue,
        edges: graph.edges as unknown as Prisma.InputJsonValue,
        enabled,
        nextRunAt,
        // Mudou o "Email novo" ou voltou a ligar: começa de novo, sem disparar pelo passado.
        ...(triggerChanged || switchedOn
          ? { triggerState: Prisma.DbNull }
          : {}),
      },
      include: { project: { select: { id: true, name: true } } },
    });
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.get(userId, id);
    await this.resolveNotices(userId, id);
    await this.prisma.workflow.delete({ where: { id } });
  }

  /** Desligado ou apagado: os avisos de falha e do "Email novo" deixam de fazer sentido. */
  private async resolveNotices(userId: string, id: string) {
    for (const subject of [`workflow-failed:${id}`, `workflow-trigger:${id}`]) {
      await this.notifications
        .resolveUserSubject(userId, subject, NotificationKind.AGENT_NOTICE)
        .catch(() => undefined);
    }
  }

  /** Uma cópia, desligada, com "(cópia)" no nome. */
  async duplicate(userId: string, id: string) {
    const source = await this.get(userId, id);
    return this.create(
      userId,
      {
        name: `${source.name} (cópia)`.slice(0, 120),
        description: source.description,
        prompt: source.prompt,
        agentKey: source.agentKey,
        projectId: source.projectId,
        docIds: source.docIds,
        nodes: source.nodes,
        edges: source.edges,
        maxParallel: source.maxParallel,
        settings: source.settings,
        enabled: false,
      },
      'user',
    );
  }

  /**
   * Voltar a correr: "retry" continua do passo que falhou, com o que os outros já tinham
   * dado; "rerun" começa do início com os mesmos dados do gatilho.
   */
  async restartRun(userId: string, runId: string, mode: 'retry' | 'rerun') {
    const old = await this.run(userId, runId);
    const graph = old.graph as unknown as WorkflowGraph;
    const start = graph.nodes.find((node) => node.type === 'trigger');
    if (!start)
      throw new BadRequestException('A execução não tem o nó "Quando".');
    let pending = [start.id];
    let seed: Record<string, unknown> | undefined;
    if (mode === 'retry') {
      if (old.status !== WorkflowRunStatus.FAILED) {
        throw new BadRequestException(
          'Só uma execução que falhou continua a partir do passo que falhou.',
        );
      }
      const failed = [...old.steps]
        .reverse()
        .find((step) => step.status === 'FAILED');
      if (!failed)
        throw new BadRequestException('Não encontrei o passo que falhou.');
      seed = { ...((old.seed ?? {}) as Record<string, unknown>) };
      for (const step of old.steps) {
        if (step.status === 'DONE') seed[step.nodeId] = step.output ?? {};
      }
      pending = [failed.nodeId];
    }
    return this.prisma.workflowRun.create({
      data: {
        workflowId: old.workflowId,
        userId,
        trigger: mode,
        triggerData: old.triggerData ?? {},
        graph: old.graph as Prisma.InputJsonValue,
        pending,
        ...(seed ? { seed: seed as Prisma.InputJsonValue } : {}),
        parentRunId: old.id,
      },
    });
  }

  /** Põe uma execução na fila; o runner pega nela em segundos (ou quando houver vez). */
  async startRun(
    userId: string,
    id: string,
    trigger: 'schedule' | 'interval' | 'manual' | 'jarvis' | 'gmail',
    triggerData: Record<string, unknown> = {},
  ) {
    const workflow = await this.get(userId, id);
    const nodes = workflow.nodes as unknown as WorkflowNode[];
    const start = nodes.find((node) => node.type === 'trigger');
    if (!start)
      throw new BadRequestException('O workflow não tem o nó "Quando".');
    return this.prisma.workflowRun.create({
      data: {
        workflowId: workflow.id,
        userId,
        trigger,
        triggerData: triggerData as Prisma.InputJsonValue,
        graph: {
          nodes: workflow.nodes,
          edges: workflow.edges,
          workflow: {
            prompt: workflow.prompt,
            agentKey: workflow.agentKey,
            docIds: workflow.docIds,
          },
        },
        pending: [start.id],
      },
    });
  }

  async runs(userId: string, query: RunsQuery = {}) {
    const statuses = (query.status ?? '')
      .split(',')
      .filter((value): value is WorkflowRunStatus =>
        (Object.values(WorkflowRunStatus) as string[]).includes(value),
      );
    const words = query.q?.trim();
    return this.prisma.workflowRun.findMany({
      where: {
        userId,
        ...(query.workflowId ? { workflowId: query.workflowId } : {}),
        ...(query.projectId
          ? {
              workflow: {
                projectId: query.projectId === 'none' ? null : query.projectId,
              },
            }
          : {}),
        ...(statuses.length ? { status: { in: statuses } } : {}),
        ...(words
          ? {
              OR: [
                {
                  workflow: { name: { contains: words, mode: 'insensitive' } },
                },
                {
                  steps: {
                    some: { summary: { contains: words, mode: 'insensitive' } },
                  },
                },
                { error: { contains: words, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { startedAt: 'desc' },
      take: RUNS_LIMIT,
      select: runSelect,
    });
  }

  async run(userId: string, runId: string) {
    const run = await this.prisma.workflowRun.findFirst({
      where: { id: runId, userId },
      include: {
        steps: { orderBy: { startedAt: 'asc' } },
        workflow: {
          select: {
            id: true,
            name: true,
            project: { select: { id: true, name: true } },
          },
        },
      },
    });
    if (!run) throw new NotFoundException('Essa execução não existe.');
    return run;
  }

  /**
   * A execução com os registos dos agentes: num passo "Agente", o que esse agente fez
   * (o registo da Equipa) entre o início e o fim do passo — o "log" que se vê ao vivo.
   */
  async runWithLogs(userId: string, runId: string) {
    const run = await this.run(userId, runId);
    const graph = run.graph as unknown as WorkflowGraph;
    const workflow = await this.prisma.workflow.findUnique({
      where: { id: run.workflowId },
      select: { agentKey: true },
    });
    const steps = await Promise.all(
      run.steps.map(async (step) => {
        if (step.nodeType !== 'agent') return { ...step, logs: [] };
        const node = graph.nodes.find((item) => item.id === step.nodeId);
        const agent =
          (typeof node?.config.agentKey === 'string' && node.config.agentKey) ||
          workflow?.agentKey;
        if (!agent) return { ...step, logs: [] };
        const logs = await this.prisma.agentLog.findMany({
          where: {
            userId,
            agent,
            createdAt: {
              gte: new Date(step.startedAt.getTime() - 1000),
              lte: step.finishedAt ?? new Date(),
            },
          },
          orderBy: { createdAt: 'asc' },
          take: STEP_LOGS,
          select: { id: true, kind: true, text: true, createdAt: true },
        });
        return { ...step, logs };
      }),
    );
    return { ...run, steps };
  }

  async cancelRun(userId: string, runId: string) {
    const run = await this.run(userId, runId);
    if (!OPEN_RUNS.includes(run.status)) {
      throw new BadRequestException('Esta execução já acabou.');
    }
    await this.prisma.workflowRunStep.updateMany({
      where: { runId, status: { in: ['RUNNING', 'WAITING'] } },
      data: {
        status: 'SKIPPED',
        finishedAt: new Date(),
        summary: 'Cancelada.',
      },
    });
    return this.prisma.workflowRun.update({
      where: { id: runId },
      data: {
        status: WorkflowRunStatus.CANCELLED,
        finishedAt: new Date(),
        pending: [],
      },
    });
  }

  /** "Retomar agora": uma execução parada num Esperar continua já. */
  async resumeRun(userId: string, runId: string) {
    const run = await this.run(userId, runId);
    if (run.status !== WorkflowRunStatus.WAITING) {
      throw new BadRequestException(
        'Só uma execução à espera se pode retomar.',
      );
    }
    const now = new Date();
    await this.prisma.workflowRunStep.updateMany({
      where: { runId, status: 'WAITING' },
      data: { waitUntil: now },
    });
    return this.prisma.workflowRun.update({
      where: { id: runId },
      data: { waitUntil: now },
    });
  }

  /**
   * A Agenda: o que corre a uma hora — os gatilhos de hora dos workflows, os disparos dos
   * agentes e as execuções paradas num Esperar —, por ordem.
   */
  async agenda(userId: string) {
    const [workflows, schedules, waiting] = await Promise.all([
      this.prisma.workflow.findMany({
        where: { userId, enabled: true, nextRunAt: { not: null } },
        include: { project: { select: { id: true, name: true } } },
      }),
      this.prisma.agentSchedule.findMany({
        where: { userId, enabled: true, nextRunAt: { not: null } },
      }),
      this.prisma.workflowRun.findMany({
        where: { userId, status: WorkflowRunStatus.WAITING },
        include: {
          workflow: {
            select: {
              name: true,
              project: { select: { id: true, name: true } },
            },
          },
          steps: {
            where: { status: 'WAITING' },
            take: 1,
            select: { nodeName: true },
          },
        },
      }),
    ]);
    const projects = await this.prisma.project.findMany({
      where: { userId },
      select: { id: true, name: true },
    });
    const projectOf = (id: string | null | undefined) =>
      projects.find((project) => project.id === id) ?? null;
    return [
      ...workflows.map((workflow) => ({
        kind: 'workflow' as const,
        id: workflow.id,
        workflowId: workflow.id,
        name: workflow.name,
        project: workflow.project,
        at: workflow.nextRunAt!,
        detail: null as string | null,
        nodes: workflow.nodes,
      })),
      ...schedules.map((schedule) => ({
        kind: 'schedule' as const,
        id: schedule.id,
        workflowId: null,
        name: schedule.title,
        project:
          schedule.linkType === 'PROJECT' ? projectOf(schedule.targetId) : null,
        at: schedule.nextRunAt!,
        detail: schedule.agentKey,
        nodes: null,
        repeat: schedule.repeat,
        time: schedule.time,
        weekday: schedule.weekday,
        monthDay: schedule.monthDay,
      })),
      ...waiting
        .filter((run) => run.waitUntil)
        .map((run) => ({
          kind: 'wait' as const,
          id: run.id,
          workflowId: run.workflowId,
          name: run.workflow.name,
          project: run.workflow.project,
          at: run.waitUntil!,
          detail: run.steps[0]?.nodeName ?? null,
          nodes: null,
        })),
    ].sort((a, b) => a.at.getTime() - b.at.getTime());
  }

  private async ownedProject(
    userId: string,
    projectId: string | null | undefined,
  ) {
    if (!projectId) return null;
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, userId },
      select: { id: true },
    });
    if (!project) throw new BadRequestException('Esse projeto não existe.');
    return project.id;
  }

  private async ownedDocs(userId: string, docIds: string[]) {
    const ids = [
      ...new Set(docIds.filter((id) => typeof id === 'string')),
    ].slice(0, 20);
    if (!ids.length) return [];
    const docs = await this.prisma.doc.findMany({
      where: { userId, id: { in: ids } },
      select: { id: true },
    });
    return ids.filter((id) => docs.some((doc) => doc.id === id));
  }
}

const parallel = (value: number | undefined) =>
  Math.min(10, Math.max(1, Math.round(Number(value) || 1)));

/** Um workflow novo começa só com o "Quando", à mão. */
const defaultNodes = () => [
  {
    id: 'quando',
    type: 'trigger',
    name: 'Quando',
    x: 0,
    y: 0,
    config: { mode: 'manual' },
  },
];

const triggerConfig = (nodes: WorkflowNode[]) =>
  JSON.stringify(nodes.find((node) => node.type === 'trigger')?.config ?? {});

/** As regras do workflow, só com os campos conhecidos e dentro dos limites. */
const cleanSettings = (raw: unknown): WorkflowSettings => {
  const input = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<
    string,
    unknown
  >;
  const settings: WorkflowSettings = {};
  const sends = Number(input.maxSendsPerDay);
  if (
    input.maxSendsPerDay !== undefined &&
    input.maxSendsPerDay !== '' &&
    Number.isFinite(sends)
  ) {
    settings.maxSendsPerDay = Math.min(1000, Math.max(0, Math.round(sends)));
  }
  const days = Number(input.retentionDays);
  if (
    input.retentionDays !== undefined &&
    input.retentionDays !== '' &&
    Number.isFinite(days)
  ) {
    settings.retentionDays = Math.min(365, Math.max(1, Math.round(days)));
  }
  const time = (value: unknown) =>
    typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
      ? value
      : undefined;
  if (time(input.quietFrom) && time(input.quietTo)) {
    settings.quietFrom = time(input.quietFrom);
    settings.quietTo = time(input.quietTo);
  }
  return settings;
};
