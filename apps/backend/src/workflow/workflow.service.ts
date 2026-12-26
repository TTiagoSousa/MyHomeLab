import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { updatesAgentKey } from 'src/agent/helpers/updatesAgentKey';
import { NotificationService } from 'src/notification/notification.service';
import { CronJobService, UpcomingCronJob } from 'src/cron-job/cron-job.service';
import {
  ConnectionProvider,
  NotificationKind,
  Prisma,
  ProjectKind,
  Workflow,
  WorkflowRunStatus,
} from 'src/generated/prisma/client/client';
import { parseGraph } from './helpers/parseGraph';
import { graphWarnings } from './helpers/graphWarnings';
import { retryPlan } from './helpers/retryPlan';
import { cleanSettings } from './helpers/cleanSettings';
import { abortRuns } from './engine/runAborts';
import { workflowNextRun } from './helpers/workflowNextRun';
import type { SimulationResult } from './helpers/simulationTypes';
import {
  CHILD_TRIGGERS,
  COLUMN_TRIGGER,
  FOR_EACH_TRIGGER,
  WorkflowGraph,
  WorkflowNode,
  WorkflowSettings,
} from './workflow.types';
import { WORKFLOW_TEMPLATES } from './workflow.templates';
import { ensureTemplateDocs } from './helpers/ensureTemplateDocs';
import { withTemplateDocs } from './helpers/withTemplateDocs';
import { withTemplateColumns } from './helpers/withTemplateColumns';
import {
  ensureTemplateColumns,
  templateColumnKeys,
} from './helpers/ensureTemplateColumns';

export interface WorkflowInput {
  name?: string;
  description?: string;
  prompt?: string;
  agentKey?: string | null;
  projectId?: string | null;
  docIds?: string[];
  tagIds?: string[];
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

export type RunTrigger =
  | 'schedule'
  | 'interval'
  | 'manual'
  | 'jarvis'
  | 'gmail'
  | 'github'
  | 'error'
  | 'subworkflow'
  | 'column';

type Simulator = (
  userId: string,
  workflow: Workflow,
  graph: WorkflowGraph,
  data: Record<string, unknown>,
) => Promise<SimulationResult>;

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
const VERSIONS_KEPT = 30;
/** Onde a versão guarda as instruções, o agente e os documentos (dentro das regras). */
const VERSION_DEFINITION = 'definition';
/** No máximo tantos workflows de coluna encadeados (um move, o seguinte dispara…). */
const MAX_COLUMN_CHAIN = 5;

/** Uma tarefa que entrou numa coluna (o aviso do quadro). */
interface ColumnEntry {
  userId: string;
  taskId: string;
  projectId: string;
  stateId: string;
  workflowId?: string;
  columnChain?: string[];
}
/** As voltas de um "Para cada" ficam dentro da execução-mãe: nunca nas listas. */
const TOP_LEVEL = { NOT: { trigger: FOR_EACH_TRIGGER } };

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
  parentRunId: true,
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

const asRecord = (value: unknown) =>
  (typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value
    : {}) as Record<string, unknown>;

/**
 * Os workflows (o desenho, guardado inteiro de cada vez, com as versões), as execuções,
 * os modelos e a Agenda. Correr é do WorkflowEngine (no WorkflowRunnerModule); aqui só se
 * põe uma execução na fila. A simulação é do motor, que se regista aqui no arranque.
 */
@Injectable()
export class WorkflowService {
  private simulator: Simulator | null = null;
  /** Os avisos de "tarefa entrou na coluna", um de cada vez. */
  private columnTurn: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
    private readonly cronJobs: CronJobService,
  ) {}

  useSimulator(simulator: Simulator) {
    this.simulator = simulator;
  }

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
          where: TOP_LEVEL,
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
      where: { userId, status: { in: OPEN_RUNS }, ...TOP_LEVEL },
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
    const settings = await this.ownedSettings(
      userId,
      null,
      cleanSettings(input.settings),
    );
    const workflow = await this.prisma.workflow.create({
      data: {
        userId,
        name: name.slice(0, 120),
        description: (input.description ?? '').slice(0, 4000),
        prompt: (input.prompt ?? '').slice(0, 8000),
        agentKey: input.agentKey?.trim() || null,
        projectId: await this.ownedProject(userId, input.projectId),
        docIds: await this.ownedDocs(userId, input.docIds ?? []),
        tagIds: await this.ownedTags(userId, input.tagIds ?? []),
        nodes: graph.nodes as unknown as Prisma.InputJsonValue,
        edges: graph.edges as unknown as Prisma.InputJsonValue,
        enabled,
        maxParallel: parallel(input.maxParallel),
        settings: settings as Prisma.InputJsonValue,
        nextRunAt: workflowNextRun(graph.nodes, enabled, new Date()),
        createdBy,
      },
      include: { project: { select: { id: true, name: true } } },
    });
    await this.saveVersion(workflow, createdBy);
    return workflow;
  }

  /**
   * Guarda o que vier (as regras juntam-se às que havia: um campo a null apaga-se). Se o
   * desenho ou as regras mudaram, fica uma versão nova.
   */
  async update(
    userId: string,
    id: string,
    input: WorkflowInput,
    changedBy = 'user',
  ) {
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
    const settings =
      input.settings !== undefined
        ? await this.ownedSettings(
            userId,
            id,
            cleanSettings(input.settings, current.settings),
          )
        : undefined;
    if (!enabled && current.enabled) await this.resolveNotices(userId, id);
    const workflow = await this.prisma.workflow.update({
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
        ...(input.tagIds !== undefined
          ? { tagIds: await this.ownedTags(userId, input.tagIds) }
          : {}),
        ...(input.maxParallel !== undefined
          ? { maxParallel: parallel(input.maxParallel) }
          : {}),
        ...(settings ? { settings: settings as Prisma.InputJsonValue } : {}),
        nodes: graph.nodes as unknown as Prisma.InputJsonValue,
        edges: graph.edges as unknown as Prisma.InputJsonValue,
        enabled,
        nextRunAt,
        // Mudou o "Email novo" ou voltou a ligar: começa de novo, sem disparar pelo passado
        // (e uma volta do Gmail que ainda corria já não escreve por cima).
        ...(triggerChanged || switchedOn
          ? { triggerState: Prisma.DbNull, triggerVersion: { increment: 1 } }
          : {}),
      },
      include: { project: { select: { id: true, name: true } } },
    });
    await this.saveVersion(workflow, changedBy);
    // Ligado agora (ou com o gatilho mudado): o que já está na coluna também conta.
    if (enabled && (switchedOn || triggerChanged)) {
      await this.catchUpColumnRuns(userId, workflow.id);
    }
    return workflow;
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
        tagIds: source.tagIds,
        nodes: source.nodes,
        edges: source.edges,
        maxParallel: source.maxParallel,
        settings: source.settings,
        enabled: false,
      },
      'user',
    );
  }

  /** As versões guardadas do desenho (as 30 últimas), da mais recente para a mais antiga. */
  async versions(userId: string, id: string) {
    await this.get(userId, id);
    const versions = await this.prisma.workflowVersion.findMany({
      where: { workflowId: id },
      orderBy: { createdAt: 'desc' },
      take: VERSIONS_KEPT,
    });
    return versions.map((version) => ({
      ...version,
      nodeCount: Array.isArray(version.nodes) ? version.nodes.length : 0,
    }));
  }

  /**
   * Volta a uma versão: o desenho, as regras e (nas versões que o guardaram) as instruções,
   * o agente e os documentos dessa altura — fica como uma versão nova. Um documento que já
   * não existe fica de fora.
   */
  async restoreVersion(userId: string, id: string, versionId: string) {
    await this.get(userId, id);
    const version = await this.prisma.workflowVersion.findFirst({
      where: { id: versionId, workflowId: id },
    });
    if (!version) throw new NotFoundException('Essa versão não existe.');
    const { [VERSION_DEFINITION]: saved, ...settings } = asRecord(
      version.settings,
    );
    const definition = asRecord(saved);
    return this.update(userId, id, {
      nodes: version.nodes,
      edges: version.edges,
      settings: { ...nullSettings(), ...settings },
      ...(typeof definition.prompt === 'string'
        ? { prompt: definition.prompt }
        : {}),
      ...('agentKey' in definition
        ? {
            agentKey:
              typeof definition.agentKey === 'string'
                ? definition.agentKey
                : null,
          }
        : {}),
      ...(Array.isArray(definition.docIds)
        ? {
            docIds: definition.docIds.filter(
              (docId): docId is string => typeof docId === 'string',
            ),
          }
        : {}),
    });
  }

  /** Uma versão nova se o desenho ou as regras mudaram desde a última; ficam as 30 últimas. */
  private async saveVersion(workflow: Workflow, createdBy: string) {
    const latest = await this.prisma.workflowVersion.findFirst({
      where: { workflowId: workflow.id },
      orderBy: { createdAt: 'desc' },
    });
    // As instruções, o agente e os documentos vão junto das regras (a versão não tem colunas
    // próprias para eles).
    const settings = {
      ...asRecord(workflow.settings),
      [VERSION_DEFINITION]: {
        prompt: workflow.prompt,
        agentKey: workflow.agentKey,
        docIds: workflow.docIds,
      },
    };
    const same =
      latest &&
      JSON.stringify([latest.nodes, latest.edges, latest.settings]) ===
        JSON.stringify([workflow.nodes, workflow.edges, settings]);
    if (same) return;
    await this.prisma.workflowVersion.create({
      data: {
        workflowId: workflow.id,
        nodes: workflow.nodes as Prisma.InputJsonValue,
        edges: workflow.edges as Prisma.InputJsonValue,
        settings: settings,
        createdBy: createdBy.slice(0, 60),
      },
    });
    const old = await this.prisma.workflowVersion.findMany({
      where: { workflowId: workflow.id },
      orderBy: { createdAt: 'desc' },
      skip: VERSIONS_KEPT,
      select: { id: true },
    });
    if (old.length) {
      await this.prisma.workflowVersion.deleteMany({
        where: { id: { in: old.map((version) => version.id) } },
      });
    }
  }

  /**
   * Um workflow exportado (o JSON do "Exportar"): valida o desenho e cria-o desligado. O
   * projeto, os documentos e o workflow de erro não vêm (são de quem exportou).
   */
  async importWorkflow(userId: string, raw: unknown) {
    const data = asRecord(raw);
    const settings = { ...asRecord(data.settings) };
    delete settings.onError;
    const graph = parseGraph(data.nodes, data.edges);
    const workflow = await this.create(userId, {
      name:
        typeof data.name === 'string' && data.name.trim()
          ? data.name
          : 'Workflow importado',
      description: typeof data.description === 'string' ? data.description : '',
      prompt: typeof data.prompt === 'string' ? data.prompt : '',
      agentKey: typeof data.agentKey === 'string' ? data.agentKey : null,
      nodes: graph.nodes,
      edges: graph.edges,
      maxParallel: Number(data.maxParallel) || 1,
      settings,
      enabled: false,
    });
    return { ...workflow, warnings: graphWarnings(graph) };
  }

  /** Os modelos para começar (sem o desenho inteiro: só o que se mostra na galeria). */
  templates() {
    return WORKFLOW_TEMPLATES.map((template) => ({
      key: template.key,
      name: template.name,
      description: template.description,
      nodes: template.nodes.map((node) => ({
        id: node.id,
        type: node.type,
        config: node.config,
      })),
    }));
  }

  /** Um workflow novo, desligado, a partir de um modelo. */
  async createFromTemplate(
    userId: string,
    key: string,
    options: { name?: string; projectId?: string | null } = {},
    createdBy = 'user',
  ) {
    const template = WORKFLOW_TEMPLATES.find((item) => item.key === key);
    if (!template) throw new NotFoundException('Esse modelo não existe.');
    const docIds = await ensureTemplateDocs(
      this.prisma,
      userId,
      template.docs ?? [],
    );
    const projectId =
      options.projectId ??
      (template.serverProject ? await this.serverProjectId(userId) : null);
    if (projectId) {
      await ensureTemplateColumns(this.prisma, projectId, [
        ...templateColumnKeys(template.nodes),
        ...(template.columns ?? []),
      ]);
    }
    const project = projectId
      ? await this.prisma.project.findFirst({
          where: { id: projectId, userId },
          select: { id: true, states: { select: { id: true, key: true } } },
        })
      : null;
    const nodes = withTemplateColumns(
      withTemplateDocs(structuredClone(template.nodes), docIds),
      project,
    );
    // Nos modelos do servidor, um passo de agente sem agente fica com o das atualizações.
    if (template.serverProject) {
      const agentKey = await updatesAgentKey(this.prisma, userId);
      for (const node of nodes) {
        const config = node.config as Record<string, unknown> | undefined;
        if (node.type === 'agent' && config && !config.agentKey) {
          config.agentKey = agentKey;
        }
      }
    }
    return this.create(
      userId,
      {
        name: options.name?.trim() || template.name,
        description: template.description,
        projectId,
        nodes,
        edges: structuredClone(template.edges),
        settings: template.settings ?? {},
        enabled: false,
      },
      createdBy,
    );
  }

  /** O projeto do servidor (o das atualizações), se já existir. */
  private async serverProjectId(userId: string) {
    const project = await this.prisma.project.findFirst({
      where: { userId, kind: ProjectKind.UPDATES },
      select: { id: true },
    });
    return project?.id ?? null;
  }

  /**
   * "Simular tudo": o desenho (o que vem do editor, ou o guardado) corre em simulação no
   * motor. Nada fica guardado.
   */
  async simulate(
    userId: string,
    id: string,
    input: { nodes?: unknown; edges?: unknown; data?: unknown } = {},
  ): Promise<SimulationResult> {
    const workflow = await this.get(userId, id);
    const graph = parseGraph(
      input.nodes ?? workflow.nodes,
      input.edges ?? workflow.edges,
    );
    if (!this.simulator)
      throw new BadRequestException(
        'O motor dos workflows ainda não arrancou.',
      );
    return this.simulator(userId, workflow, graph, asRecord(input.data));
  }

  /**
   * Os avisos de um desenho (fichas de passos que não vêm antes, "Para cada" sem voltas) e,
   * com `enabled`/`nextRunAt`, um gatilho marcado que está ligado mas nunca vai correr
   * (sem hora, ou "Uma vez" já passado).
   */
  warnings(
    workflow: Pick<Workflow, 'nodes' | 'edges'> &
      Partial<Pick<Workflow, 'enabled' | 'nextRunAt'>>,
  ) {
    const nodes = workflow.nodes as unknown as WorkflowNode[];
    const warnings = graphWarnings({
      nodes,
      edges: workflow.edges as unknown as WorkflowGraph['edges'],
    });
    const mode = nodes.find((node) => node.type === 'trigger')?.config.mode;
    if (
      workflow.enabled &&
      workflow.nextRunAt === null &&
      ['schedule', 'interval', 'gmail', 'github'].includes(String(mode))
    ) {
      warnings.push(
        'Está ligado mas não tem próxima vez marcada: o "Quando" não tem hora, ou a data de "Uma vez" já passou. Não vai correr sozinho.',
      );
    }
    return warnings;
  }

  /**
   * Voltar a correr: "retry" continua do passo que falhou, com o que os outros já tinham
   * dado (também os que seguiram pela saída "erro") e os outros ramos que faltavam; "rerun"
   * começa do início com os mesmos dados do gatilho. Uma volta de um "Para cada" não se
   * corre sozinha: corre-se a execução de origem.
   */
  async restartRun(userId: string, runId: string, mode: 'retry' | 'rerun') {
    const old = await this.run(userId, runId);
    if (old.trigger === FOR_EACH_TRIGGER) {
      throw new BadRequestException(
        'Esta é uma volta de um «Para cada»: corre de novo a execução de origem.',
      );
    }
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
      const plan = retryPlan(old.steps, asRecord(old.seed), old.pending);
      if (!plan) {
        throw new BadRequestException(
          'Nenhum passo falhou nesta execução (parou num «Parar» com falha ou antes de começar): usa «Correr de novo».',
        );
      }
      ({ pending, seed } = plan);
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

  /** O que se grava para começar uma execução: a fotografia do desenho e o "Quando" na fila. */
  runData(
    workflow: Workflow,
    trigger: string,
    triggerData: Record<string, unknown> = {},
  ): Prisma.WorkflowRunUncheckedCreateInput {
    const nodes = workflow.nodes as unknown as WorkflowNode[];
    const start = nodes.find((node) => node.type === 'trigger');
    if (!start)
      throw new BadRequestException('O workflow não tem o nó "Quando".');
    return {
      workflowId: workflow.id,
      userId: workflow.userId,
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
    };
  }

  /**
   * Põe uma execução na fila; o runner pega nela em segundos (ou quando houver vez). Corrida
   * à mão com o workflow desligado, um "Recomeçar o workflow" dela segue na mesma
   * (`manualDrain`): é assim que se esvazia uma coluna sem ligar o workflow.
   */
  async startRun(
    userId: string,
    id: string,
    trigger: RunTrigger,
    triggerData: Record<string, unknown> = {},
  ) {
    const workflow = await this.get(userId, id);
    const manual = trigger === 'manual' || trigger === 'jarvis';
    return this.prisma.workflowRun.create({
      data: this.runData(
        workflow,
        trigger,
        manual && !workflow.enabled
          ? { ...triggerData, manualDrain: true }
          : triggerData,
      ),
    });
  }

  /** Há uma execução de topo deste workflow, com este gatilho, ainda por acabar? */
  async hasOpenRun(workflowId: string, trigger: string): Promise<boolean> {
    const open = await this.prisma.workflowRun.count({
      where: {
        workflowId,
        trigger,
        parentRunId: null,
        status: { in: OPEN_RUNS },
      },
    });
    return open > 0;
  }

  /**
   * Uma execução do "Email novo" ou do "Issue nova no GitHub" e o estado do gatilho (os ids
   * já vistos) na mesma transação: cada email ou issue começa uma execução, uma só vez. Se o
   * gatilho recomeçou entretanto (ligar de novo, mudar a pesquisa ou o repositório), não
   * cria nada e devolve false.
   */
  async startPolledRun(
    workflow: Workflow,
    trigger: 'gmail' | 'github',
    triggerData: Record<string, unknown>,
    state: Record<string, string[]>,
    version: number,
  ): Promise<boolean> {
    const data = this.runData(workflow, trigger, triggerData);
    return this.prisma.$transaction(async (tx) => {
      const saved = await tx.workflow.updateMany({
        where: { id: workflow.id, triggerVersion: version },
        data: { triggerState: state },
      });
      if (!saved.count) return false;
      await tx.workflowRun.create({ data });
      return true;
    });
  }

  /**
   * "Quando uma tarefa entra numa coluna": começa os workflows ligados com o "Quando" nessa
   * coluna, com a tarefa nos dados. Nunca o workflow que a pôs lá (não se dispara a si
   * próprio), e se já há uma execução dele em fila não cria outra: essa, ao correr, já vê a
   * coluna como está (várias tarefas a entrar de uma vez dão uma execução, não dez). Os
   * avisos tratam-se um de cada vez (duas tarefas ao mesmo tempo não criam duas execuções)
   * e nunca dispara um workflow que já está na cadeia que levou a esta mudança (dois
   * workflows de coluna não se disparam um ao outro sem fim), nem com mais de
   * `MAX_COLUMN_CHAIN` workflows na cadeia.
   */
  startColumnRuns(entry: ColumnEntry): Promise<void> {
    const turn = this.columnTurn.then(() => this.startColumnRunsNow(entry));
    this.columnTurn = turn.catch(() => undefined);
    return turn;
  }

  private async startColumnRunsNow(entry: ColumnEntry) {
    const chain = entry.columnChain ?? [];
    if (chain.length >= MAX_COLUMN_CHAIN) return;
    const workflows = await this.prisma.workflow.findMany({
      where: { userId: entry.userId, enabled: true },
    });
    for (const workflow of workflows) {
      if (workflow.id === entry.workflowId || chain.includes(workflow.id))
        continue;
      const trigger = (workflow.nodes as unknown as WorkflowNode[]).find(
        (node) => node.type === 'trigger',
      );
      if (
        trigger?.config.mode !== COLUMN_TRIGGER ||
        trigger.config.stateId !== entry.stateId
      )
        continue;
      const queued = await this.prisma.workflowRun.count({
        where: {
          workflowId: workflow.id,
          status: WorkflowRunStatus.QUEUED,
          parentRunId: null,
        },
      });
      if (queued) continue;
      await this.prisma.workflowRun.create({
        data: this.runData(workflow, COLUMN_TRIGGER, {
          data: {
            taskId: entry.taskId,
            projectId: entry.projectId,
            stateId: entry.stateId,
          },
          ...(chain.length ? { columnChain: chain } : {}),
        }),
      });
    }
  }

  /**
   * "Quando uma tarefa entra numa coluna" só dispara no momento em que ela entra: as que
   * já lá estavam quando o MyHomeLab arrancou (ou quando o workflow se ligou) ficavam
   * esquecidas. Aqui, cada workflow ligado com esse gatilho, sem nenhuma execução em
   * aberto e com tarefas na coluna, ganha uma execução (que pega nelas uma a uma).
   */
  async catchUpColumnRuns(userId?: string, workflowId?: string) {
    const workflows = await this.prisma.workflow.findMany({
      where: {
        enabled: true,
        ...(userId ? { userId } : {}),
        ...(workflowId ? { id: workflowId } : {}),
      },
    });
    let started = 0;
    for (const workflow of workflows) {
      const trigger = (workflow.nodes as unknown as WorkflowNode[]).find(
        (node) => node.type === 'trigger',
      );
      const stateId = trigger?.config.stateId;
      if (
        trigger?.config.mode !== COLUMN_TRIGGER ||
        typeof stateId !== 'string' ||
        !stateId
      )
        continue;
      // Só as que entraram (ou mudaram) depois da última execução: as já tratadas que
      // ficaram na coluna não disparam outra vez a cada arranque.
      const last = await this.prisma.workflowRun.findFirst({
        where: { workflowId: workflow.id },
        orderBy: { startedAt: 'desc' },
        select: { startedAt: true },
      });
      const [open, waiting] = await Promise.all([
        this.prisma.workflowRun.count({
          where: {
            workflowId: workflow.id,
            status: {
              in: [
                WorkflowRunStatus.QUEUED,
                WorkflowRunStatus.RUNNING,
                WorkflowRunStatus.WAITING,
              ],
            },
          },
        }),
        this.prisma.boardTask.findFirst({
          where: {
            stateId,
            project: { userId: workflow.userId },
            ...(last?.startedAt ? { updatedAt: { gt: last.startedAt } } : {}),
          },
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
          select: { id: true, projectId: true },
        }),
      ]);
      if (open || !waiting) continue;
      await this.prisma.workflowRun.create({
        data: this.runData(workflow, COLUMN_TRIGGER, {
          data: {
            taskId: waiting.id,
            projectId: waiting.projectId,
            stateId,
            catchUp: true,
          },
        }),
      });
      started += 1;
    }
    return started;
  }

  /** O estado do "Email novo" ou do GitHub (só se o gatilho não recomeçou entretanto). */
  async saveTriggerState(
    workflowId: string,
    state: Record<string, string[]>,
    version: number,
  ) {
    const saved = await this.prisma.workflow.updateMany({
      where: { id: workflowId, triggerVersion: version },
      data: { triggerState: state },
    });
    return saved.count > 0;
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
        ...TOP_LEVEL,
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
   * A execução com os registos dos agentes (num passo "Agente", o que esse agente fez entre
   * o início e o fim do passo — o "log" que se vê ao vivo) e as filhas: as voltas de um
   * "Para cada" e as execuções de um "Correr workflow", com o estado e o item de cada uma.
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
    const children = await this.prisma.workflowRun.findMany({
      where: { parentRunId: run.id, trigger: { in: CHILD_TRIGGERS } },
      orderBy: { startedAt: 'asc' },
      take: 200,
      select: {
        id: true,
        workflowId: true,
        status: true,
        trigger: true,
        triggerData: true,
        error: true,
        startedAt: true,
        finishedAt: true,
        workflow: { select: { name: true } },
      },
    });
    return {
      ...run,
      steps,
      children: children.map(({ triggerData, ...child }) => {
        const data = asRecord(triggerData);
        return {
          ...child,
          nodeId:
            typeof data.parentNodeId === 'string' ? data.parentNodeId : null,
          index: typeof data.index === 'number' ? data.index : null,
          itemPreview:
            typeof data.itemPreview === 'string' ? data.itemPreview : null,
        };
      }),
    };
  }

  /** Cancela a execução e as filhas que ainda corriam (as voltas e os workflows chamados). */
  async cancelRun(userId: string, runId: string) {
    const run = await this.run(userId, runId);
    if (!OPEN_RUNS.includes(run.status)) {
      throw new BadRequestException('Esta execução já acabou.');
    }
    const ids = [run.id];
    for (let index = 0; index < ids.length; index += 1) {
      const children = await this.prisma.workflowRun.findMany({
        where: {
          parentRunId: ids[index],
          trigger: { in: CHILD_TRIGGERS },
          status: { in: OPEN_RUNS },
        },
        select: { id: true },
      });
      ids.push(...children.map((child) => child.id));
    }
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.workflowRunStep.updateMany({
        where: { runId: { in: ids }, status: { in: ['RUNNING', 'WAITING'] } },
        data: { status: 'SKIPPED', finishedAt: now, summary: 'Cancelada.' },
      }),
      this.prisma.workflowRun.updateMany({
        where: { id: { in: ids }, status: { in: OPEN_RUNS } },
        data: {
          status: WorkflowRunStatus.CANCELLED,
          finishedAt: now,
          pending: [],
        },
      }),
    ]);
    // O passo que estava a correr pára já (um agente, um pedido à IA).
    abortRuns(ids);
    return this.run(userId, runId);
  }

  /** "Retomar agora": uma execução parada num Esperar continua já (não a que espera por filhas). */
  async resumeRun(userId: string, runId: string) {
    const run = await this.run(userId, runId);
    if (run.status !== WorkflowRunStatus.WAITING) {
      throw new BadRequestException(
        'Só uma execução à espera se pode retomar.',
      );
    }
    if (!run.waitUntil) {
      throw new BadRequestException(
        'Esta execução está à espera das voltas do «Para cada» ou do workflow que chamou: continua sozinha quando acabarem.',
      );
    }
    const now = new Date();
    await this.prisma.workflowRunStep.updateMany({
      where: { runId, status: 'WAITING', waitUntil: { not: null } },
      data: { waitUntil: now },
    });
    return this.prisma.workflowRun.update({
      where: { id: runId },
      data: { waitUntil: now },
    });
  }

  /**
   * A Agenda: o que corre a uma hora — os gatilhos de hora dos workflows, os disparos dos
   * agentes, os cron jobs das apps e as execuções paradas num Esperar —, por ordem.
   */
  async agenda(userId: string) {
    const [workflows, schedules, waiting, cronJobs] = await Promise.all([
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
      this.cronJobs.upcoming(userId).catch((): UpcomingCronJob[] => []),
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
      ...cronJobs.map((job) => ({
        kind: 'cron' as const,
        id: job.id,
        workflowId: null,
        name: job.label,
        project: null,
        at: job.nextRunAt,
        detail: job.account,
        nodes: null,
      })),
    ].sort((a, b) => a.at.getTime() - b.at.getTime());
  }

  /** As contas Gmail ligadas (id e email), para o Jarvis escolher `accountIds`. */
  async gmailAccounts(userId: string) {
    return this.prisma.connectedAccount.findMany({
      where: {
        userId,
        provider: ConnectionProvider.GMAIL,
        isActive: true,
        disconnectedAt: null,
      },
      select: { id: true, emailAddress: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** Os projetos do quadro com as colunas (ids), para o passo "Criar tarefa (quadro)". */
  async boardTargets(userId: string) {
    return this.prisma.project.findMany({
      where: { userId },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        states: {
          orderBy: { position: 'asc' },
          select: { id: true, name: true },
        },
      },
    });
  }

  /** As etiquetas dos workflows (para os agentes porem tag_ids). */
  tagTargets(userId: string) {
    return this.prisma.workflowTag.findMany({
      where: { userId },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    });
  }

  /** O workflow de erro tem de ser deste utilizador e não o próprio workflow. */
  private async ownedSettings(
    userId: string,
    id: string | null,
    settings: WorkflowSettings,
  ): Promise<WorkflowSettings> {
    const target = settings.onError?.workflowId;
    if (!target) return settings;
    if (target === id) {
      throw new BadRequestException(
        'O workflow de erro não pode ser o próprio workflow.',
      );
    }
    const owned = await this.prisma.workflow.findFirst({
      where: { id: target, userId },
      select: { id: true },
    });
    if (!owned) throw new BadRequestException('O workflow de erro não existe.');
    return settings;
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

  private async ownedTags(userId: string, tagIds: string[]) {
    const ids = [
      ...new Set(tagIds.filter((id) => typeof id === 'string')),
    ].slice(0, 20);
    if (!ids.length) return [];
    const tags = await this.prisma.workflowTag.findMany({
      where: { userId, id: { in: ids } },
      select: { id: true },
    });
    return ids.filter((id) => tags.some((tag) => tag.id === id));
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

/** Restaurar uma versão substitui as regras todas (as que a versão não tinha apagam-se). */
const nullSettings = () => ({
  maxSendsPerDay: null,
  maxTokensPerDay: null,
  quietFrom: null,
  quietTo: null,
  retentionDays: null,
  onError: null,
  serial: null,
});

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
