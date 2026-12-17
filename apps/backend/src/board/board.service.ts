import {
  chosenOption,
  markChosen,
} from 'src/app-update/helpers/questionOptions';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Observable, Subject, filter, map } from 'rxjs';
import { PrismaService } from 'src/prisma/prisma.service';
import { TodoService } from 'src/todo/todo.service';
import { NotificationService } from 'src/notification/notification.service';
import {
  AgentScheduleRepeat,
  AppUpdateStatus,
  BoardStateGroup,
  DocLinkType,
  NotificationKind,
  Prisma,
  ProjectKind,
  TaskPriority,
} from 'src/generated/prisma/client/client';
import {
  CLOSED_GROUPS,
  GENERAL_STATES,
  STATE_ROLES,
  UPDATE_STATES,
} from './helpers/defaultStates';
import { projectIdentifier, taskKey } from './helpers/projectIdentifier';
import { isInstallApproval } from './helpers/isInstallApproval';
import { placeTask, type TaskAnchor } from './helpers/placeTask';
import { effectiveTimer, timerOnEntry } from './helpers/columnTimer';
import { dueDateTimerLoop } from './helpers/dueDateTimerLoop';
import { updatesAgentKey } from 'src/agent/helpers/updatesAgentKey';

export interface ProjectInput {
  name?: string;
  identifier?: string;
  description?: string;
  agentKeys?: string[];
  color?: number;
  serverConnectionId?: string | null;
}

export interface TaskInput {
  projectId?: string;
  title?: string;
  description?: string;
  stateId?: string;
  /** Em vez de stateId: a coluna pela chave (só no projeto das atualizações). */
  stateKey?: string;
  priority?: TaskPriority;
  assignee?: string | null;
  labels?: string[];
  startDate?: Date | null;
  dueDate?: Date | null;
  parentId?: string | null;
  moduleIds?: string[];
  /** Em vez de moduleIds: os nomes (criam-se se faltarem). */
  moduleNames?: string[];
  position?: number;
  /** Arrastar no quadro: a posição sai dos vizinhos de toda a coluna, não da vista filtrada. */
  beforeId?: string | null;
  afterId?: string | null;
  updateId?: string | null;
  cycleId?: string | null;
}

export interface TaskFilter {
  projectId?: string;
  stateId?: string;
  search?: string;
  priority?: TaskPriority;
  assignee?: string;
  label?: string;
  moduleId?: string;
  cycleId?: string;
  open?: boolean;
}

/** Quem mexeu: o utilizador, um agente (a chave) ou o próprio MyHomeLab. */
export type BoardActor = string;

/** Quem é avisado quando uma tarefa muda de coluna (as atualizações seguem o quadro). */
export type StateListener = (change: {
  taskId: string;
  updateId: string | null;
  fromKey: string | null;
  fromStateId: string;
  toKey: string | null;
  dueDate: Date | null;
  actor: BoardActor;
}) => Promise<void>;

/**
 * Uma tarefa que entrou numa coluna (criada lá ou movida para lá): os workflows com o
 * "Quando" nessa coluna começam. `workflowId` é o workflow que a pôs lá (esse não recomeça).
 */
export interface TaskEntry {
  userId: string;
  taskId: string;
  projectId: string;
  stateId: string;
  workflowId?: string;
  /** Os workflows de coluna que levaram a esta mudança (para não se dispararem em ciclo). */
  columnChain?: string[];
}

/** Quem mexeu, quando foi um workflow (para ele não se disparar a si próprio). */
export interface BoardSource {
  workflowId?: string;
  columnChain?: string[];
}

const PRIORITY_NAMES: Record<TaskPriority, string> = {
  NONE: 'sem prioridade',
  LOW: 'baixa',
  MEDIUM: 'média',
  HIGH: 'alta',
  URGENT: 'urgente',
};

/** O nome do projeto das atualizações quando ainda não há um servidor só para lhe dar. */
const DEFAULT_UPDATES_PROJECT = 'Servidor - 1';
const TITLE_MAX = 250;
const DESCRIPTION_MAX = 50_000;
const COMMENT_MAX = 20_000;
/** A conversa de uma tarefa leva os últimos comentários e a descrição cortada. */
/** A lista das Tarefas onde ficam as perguntas dos agentes nas tarefas dos projetos. */

/** A tarefa "Responder: …" de uma pergunta (uma por tarefa do quadro). */
const questionSubject = (taskId: string) => `board-question:${taskId}`;

/** O dia de hoje (meia-noite UTC do dia em Portugal): o prazo de uma resposta. */

const CHAT_COMMENTS = 10;
const CHAT_TEXT_MAX = 3000;

const withState = {
  state: true,
  modules: { include: { module: true } },
  project: { select: { id: true, name: true, identifier: true, kind: true } },
  _count: { select: { comments: true, children: true } },
} satisfies Prisma.BoardTaskInclude;

type TaskRow = Prisma.BoardTaskGetPayload<{ include: typeof withState }>;

/** "17/12/2026, 09:00" na hora de Portugal. */
const moment = (date: Date) =>
  date.toLocaleString('pt-PT', {
    timeZone: 'Europe/Lisbon',
    dateStyle: 'short',
    timeStyle: 'short',
  });

/** Quantas tarefas o verificador dos timers move de cada vez (o resto fica para o minuto seguinte). */
const TIMER_BATCH = 50;
const TIMER_MOVED_TEXT = '⏱ Chegou a hora do timer.';
/** Uma tarefa movida por um timer há menos disto não volta a ser movida por outro. */
const TIMER_REST_MS = 10 * 60_000;

const day = (date: Date | null) =>
  date
    ? date.toLocaleDateString('pt-PT', { timeZone: 'Europe/Lisbon' })
    : 'sem data';

/**
 * Os métodos que mudam o quadro: no fim de cada um a página dos Projetos é avisada ao vivo.
 * Todos recebem o userId primeiro. Os timers não estão aqui: movem pelo updateTask.
 */
const LIVE_METHODS = [
  'clearClosed',
  'createProject',
  'updateProject',
  'removeProject',
  'createState',
  'updateState',
  'removeState',
  'createModule',
  'updateModule',
  'removeModule',
  'createTask',
  'updateTask',
  'setTimer',
  'removeTask',
  'comment',
  'answeredInChat',
  'askUser',
  'addLink',
  'removeLink',
  'linkDoc',
  'unlinkDoc',
] as const;

/** Uma mudança no quadro de um utilizador. */
interface BoardChange {
  userId: string;
}

/**
 * O quadro de tarefas do MyHomeLab (Projetos): projetos com colunas e módulos,
 * tarefas com comentários, links, documentos e disparos. Um comentário do
 * utilizador põe o agente responsável a trabalhar (um disparo agora).
 */
@Injectable()
export class BoardService {
  private readonly logger = new Logger(BoardService.name);
  private readonly changes = new Subject<BoardChange>();
  private listeners: StateListener[] = [];
  private commentListeners: ((taskId: string) => Promise<unknown>)[] = [];
  private entryListeners: ((entry: TaskEntry) => Promise<unknown>)[] = [];
  private purgeUpdates:
    ((userId: string, updateIds: string[]) => Promise<unknown>) | null = null;

  /** A chave do agente que trata das atualizações (fica nas tarefas dele). */
  updatesAgentKey(userId: string): Promise<string> {
    return updatesAgentKey(this.prisma, userId);
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly todos: TodoService,
    private readonly notifications: NotificationService,
  ) {
    // Embrulha-se cada método em vez de avisar à mão em cada um: assim nenhum caminho
    // (a página, os agentes, os workflows, os timers) fica sem aviso.
    for (const name of LIVE_METHODS) {
      const original = this[name].bind(this) as (
        ...args: unknown[]
      ) => Promise<unknown>;
      Object.assign(this, {
        [name]: async (...args: unknown[]) => {
          const result = await original(...args);
          if (typeof args[0] === 'string') this.changed(args[0]);
          return result;
        },
      });
    }
  }

  /** Avisa as páginas abertas de que o quadro mudou (elas voltam a ler). */
  changed(userId: string) {
    this.changes.next({ userId });
  }

  /** As mudanças no quadro deste utilizador, para o SSE da página dos Projetos. */
  changesOf(userId: string): Observable<{ at: string }> {
    return this.changes.pipe(
      filter((change) => change.userId === userId),
      map(() => ({ at: new Date().toISOString() })),
    );
  }

  onStateChange(listener: StateListener) {
    this.listeners.push(listener);
  }

  /** Uma tarefa entrou numa coluna (criada ou movida): os gatilhos dos workflows. */
  onTaskEntered(listener: (entry: TaskEntry) => Promise<unknown>) {
    this.entryListeners.push(listener);
  }

  private async entered(entry: TaskEntry) {
    for (const listener of this.entryListeners) {
      await listener(entry).catch((error: unknown) =>
        this.logger.warn(
          `Tarefa entrou na coluna (${entry.taskId}): ${error instanceof Error ? error.message : String(error)}`,
        ),
      );
    }
  }

  /** Um comentário novo (dele ou de um agente): o registo de uma atualização junta-o à conversa. */
  onComment(listener: (taskId: string) => Promise<unknown>) {
    this.commentListeners.push(listener);
  }

  /** As atualizações registam aqui como apagam as suas (o quadro não as conhece). */
  onPurgeUpdates(
    purger: (userId: string, updateIds: string[]) => Promise<unknown>,
  ) {
    this.purgeUpdates = purger;
  }

  /**
   * Apaga as tarefas fechadas (Done e Cancelled) de um projeto, com os comentários e o
   * histórico. As de uma atualização acabada apagam-se com a atualização (o registo, as
   * tentativas e os avisos dela). Devolve quantas se apagaram.
   */
  async clearClosed(userId: string, projectId: string) {
    await this.project(userId, projectId);
    const closed = await this.prisma.boardTask.findMany({
      where: { userId, projectId, state: { group: { in: CLOSED_GROUPS } } },
      select: { id: true, updateId: true },
    });
    const updateIds = closed
      .map((task) => task.updateId)
      .filter(Boolean) as string[];
    if (updateIds.length && this.purgeUpdates)
      await this.purgeUpdates(userId, updateIds);
    let removed = 0;
    for (const task of closed) {
      const still = await this.prisma.boardTask.findUnique({
        where: { id: task.id },
        select: { id: true },
      });
      if (!still) {
        removed += 1;
        continue;
      }
      try {
        await this.removeTask(userId, task.id);
        removed += 1;
      } catch (error) {
        this.logger.warn(
          `Tarefa ${task.id} por apagar: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    return { removed, kept: closed.length - removed };
  }

  // ── Projetos ────────────────────────────────────────────────────────────

  async projects(userId: string) {
    await this.ensureUpdatesProject(userId);
    const projects = await this.prisma.project.findMany({
      where: { userId },
      include: {
        states: { orderBy: { position: 'asc' } },
        modules: { orderBy: { position: 'asc' } },
        cycles: { orderBy: { startDate: 'desc' } },
      },
      orderBy: [{ kind: 'desc' }, { position: 'asc' }, { name: 'asc' }],
    });
    const counts = await this.prisma.boardTask.groupBy({
      by: ['projectId', 'stateId'],
      where: { userId },
      _count: { _all: true },
    });
    const docs = await this.prisma.docLink.groupBy({
      by: ['targetId'],
      where: { type: DocLinkType.PROJECT, doc: { userId } },
      _count: { _all: true },
    });
    const docCount = new Map(
      docs.map((row) => [row.targetId, row._count._all]),
    );
    return projects.map((project) => {
      const closed = new Set(
        project.states
          .filter((state) => CLOSED_GROUPS.includes(state.group))
          .map((state) => state.id),
      );
      const rows = counts.filter((row) => row.projectId === project.id);
      return {
        ...project,
        docCount: docCount.get(project.id) ?? 0,
        taskCount: rows.reduce((sum, row) => sum + row._count._all, 0),
        openCount: rows
          .filter((row) => !closed.has(row.stateId))
          .reduce((sum, row) => sum + row._count._all, 0),
      };
    });
  }

  async project(userId: string, id: string) {
    const project = await this.prisma.project.findFirst({
      where: { id, userId },
      include: {
        states: { orderBy: { position: 'asc' } },
        modules: { orderBy: { position: 'asc' } },
      },
    });
    if (!project) throw new NotFoundException('Este projeto já não existe.');
    return project;
  }

  async createProject(userId: string, input: ProjectInput) {
    const data = await this.validProject(userId, input, null);
    const count = await this.prisma.project.count({ where: { userId } });
    return this.prisma.project.create({
      data: {
        userId,
        ...data,
        position: count,
        states: {
          create: GENERAL_STATES.map((state, position) => ({
            ...state,
            position,
          })),
        },
      },
      include: { states: true, modules: true },
    });
  }

  async updateProject(userId: string, id: string, input: ProjectInput) {
    const current = await this.project(userId, id);
    const data = await this.validProject(userId, input, current);
    const project = await this.prisma.project.update({
      where: { id },
      data,
      include: { states: { orderBy: { position: 'asc' } }, modules: true },
    });
    if (project.name !== current.name) {
      // O nome que os documentos mostram (e que os agentes procuram nos pedidos).
      await this.prisma.docLink.updateMany({
        where: { type: DocLinkType.PROJECT, targetId: id, doc: { userId } },
        data: { label: project.name },
      });
    }
    return project;
  }

  /** As tarefas vão com o projeto; os documentos ficam, só deixam de estar ligados. */
  async removeProject(userId: string, id: string) {
    const project = await this.project(userId, id);
    if (project.kind === ProjectKind.UPDATES) {
      throw new BadRequestException(
        'O projeto das atualizações não se apaga (é onde entram as versões novas das apps).',
      );
    }
    const tasks = await this.prisma.boardTask.findMany({
      where: { projectId: id },
      select: { id: true },
    });
    const taskIds = tasks.map((task) => task.id);
    await this.prisma.$transaction([
      this.prisma.docLink.deleteMany({
        where: {
          doc: { userId },
          OR: [
            { type: DocLinkType.PROJECT, targetId: id },
            { type: DocLinkType.TASK, targetId: { in: taskIds } },
          ],
        },
      }),
      this.prisma.agentSchedule.updateMany({
        where: {
          userId,
          OR: [
            { linkType: DocLinkType.PROJECT, targetId: id },
            { linkType: DocLinkType.TASK, targetId: { in: taskIds } },
          ],
        },
        data: {
          linkType: null,
          targetId: null,
          targetLabel: null,
          enabled: false,
        },
      }),
      this.prisma.project.delete({ where: { id } }),
    ]);
  }

  /**
   * Um projeto de atualizações criado antes de haver servidor fica sem ele e com o nome
   * por omissão. Quando só há um servidor, liga-se a ele e passa a ter o nome dele
   * (um nome que ele tenha mudado à mão fica).
   */
  private async linkUpdatesProjectToServer(
    userId: string,
    project: { id: string; name: string; serverConnectionId: string | null },
  ) {
    if (project.serverConnectionId) return;
    const servers = await this.prisma.serverConnection.findMany({
      where: { userId },
      select: { id: true, name: true },
    });
    if (servers.length !== 1) return;
    const [server] = servers;
    project.serverConnectionId = server.id;
    if (project.name === DEFAULT_UPDATES_PROJECT) project.name = server.name;
    await this.prisma.project.update({
      where: { id: project.id },
      data: { serverConnectionId: server.id, name: project.name },
    });
  }

  /** O projeto onde entram as atualizações das apps (criado na primeira vez). */
  async ensureUpdatesProject(userId: string) {
    const existing = await this.prisma.project.findFirst({
      where: { userId, kind: ProjectKind.UPDATES },
      include: { states: true, modules: true },
    });
    // As colunas são dele: só se criam com o projeto, e nunca se repõem as que tirou.
    if (existing) {
      await this.linkUpdatesProjectToServer(userId, existing);
      return existing;
    }
    const servers = await this.prisma.serverConnection.findMany({
      where: { userId },
      select: { id: true, name: true },
    });
    const only = servers.length === 1 ? servers[0] : null;
    return this.prisma.project.create({
      data: {
        userId,
        name: only?.name ?? DEFAULT_UPDATES_PROJECT,
        serverConnectionId: only?.id ?? null,
        identifier: 'ATU',
        kind: ProjectKind.UPDATES,
        description:
          'As versões novas das apps deste servidor. Cada uma é uma tarefa: é estudada (uma de cada vez) e fica em Waiting for reply com a recomendação, ou em Recheck later. Quando a pões em Ready to update, instala-se logo (uma de cada vez).',
        agentKeys: [await updatesAgentKey(this.prisma, userId)],
        states: {
          create: UPDATE_STATES.map((state, position) => ({
            ...state,
            position,
          })),
        },
      },
      include: { states: true, modules: true },
    });
  }

  // ── Colunas e módulos ───────────────────────────────────────────────────

  async createState(
    userId: string,
    projectId: string,
    input: {
      name: string;
      group?: BoardStateGroup;
      color?: string;
      phase?: string;
    },
  ) {
    const project = await this.project(userId, projectId);
    const name = input.name?.trim().slice(0, 60);
    if (!name) throw new BadRequestException('Dá um nome à coluna.');
    return this.prisma.boardState.create({
      data: {
        projectId,
        name,
        group: input.group ?? BoardStateGroup.UNSTARTED,
        color: input.color ?? '#8a94a6',
        phase: input.phase?.trim().slice(0, 40) || null,
        position: project.states.length,
      },
    });
  }

  async updateState(
    userId: string,
    stateId: string,
    input: {
      name?: string;
      group?: BoardStateGroup;
      color?: string;
      position?: number;
      phase?: string;
      key?: string;
      timerStateId?: string | null;
      timerDays?: number | null;
    },
  ) {
    const state = await this.ownedState(userId, stateId);
    const data: Prisma.BoardStateUpdateInput = {};
    if (input.name !== undefined) {
      const name = input.name.trim().slice(0, 60);
      if (!name) throw new BadRequestException('Dá um nome à coluna.');
      data.name = name;
    }
    if (input.color) data.color = input.color;
    if (input.phase !== undefined)
      data.phase = input.phase.trim().slice(0, 40) || null;
    if (input.group) data.group = input.group;
    if (input.timerStateId !== undefined) {
      const target = input.timerStateId || null;
      if (target) {
        if (target === stateId) {
          throw new BadRequestException(
            'O timer manda a tarefa para outra coluna, não para esta.',
          );
        }
        const exists = await this.prisma.boardState.count({
          where: { id: target, projectId: state.projectId },
        });
        if (!exists)
          throw new BadRequestException('Essa coluna não é deste projeto.');
      }
      data.timerStateId = target;
      if (!target) data.timerDays = null;
    }
    if (input.timerDays !== undefined) {
      const days =
        input.timerDays === null ? null : Math.round(input.timerDays);
      if (days !== null && (days < 1 || days > 365)) {
        throw new BadRequestException('O timer da coluna é de 1 a 365 dias.');
      }
      data.timerDays = days;
    }
    if (input.timerStateId !== undefined || input.timerDays !== undefined) {
      await this.refuseTimerLoop(stateId, state.projectId, {
        timerStateId:
          input.timerStateId !== undefined
            ? input.timerStateId || null
            : undefined,
        timerDays:
          input.timerDays !== undefined
            ? (data.timerDays as number | null)
            : input.timerStateId === null || input.timerStateId === ''
              ? null
              : undefined,
      });
    }
    // A ligação às atualizações: é ele que a escolhe, e cada uma fica numa só coluna.
    if (input.key !== undefined && (input.key || null) !== state.key) {
      const key = input.key.trim() || null;
      if (key && !STATE_ROLES.includes(key)) {
        throw new BadRequestException('Essa ligação não existe.');
      }
      if (key) {
        await this.prisma.boardState.updateMany({
          where: { projectId: state.projectId, key, id: { not: stateId } },
          data: { key: null },
        });
      }
      data.key = key;
    }
    if (input.position !== undefined) {
      const states = await this.prisma.boardState.findMany({
        where: { projectId: state.projectId },
        orderBy: { position: 'asc' },
      });
      const order = states.filter((item) => item.id !== stateId);
      order.splice(
        Math.max(0, Math.min(input.position, order.length)),
        0,
        state,
      );
      await this.prisma.$transaction(
        order.map((item, position) =>
          this.prisma.boardState.update({
            where: { id: item.id },
            data: { position },
          }),
        ),
      );
    }
    const saved = await this.prisma.boardState.update({
      where: { id: stateId },
      data,
    });
    // A coluna passou a ser (ou deixou de ser) de fechadas: as tarefas dela acompanham.
    const wasClosed = CLOSED_GROUPS.includes(state.group);
    const isClosed = CLOSED_GROUPS.includes(saved.group);
    if (wasClosed !== isClosed) {
      await this.prisma.boardTask.updateMany({
        where: { stateId, ...(isClosed ? { completedAt: null } : {}) },
        data: { completedAt: isClosed ? new Date() : null },
      });
    }
    return saved;
  }

  async removeState(userId: string, stateId: string) {
    const state = await this.ownedState(userId, stateId);
    const columns = await this.prisma.boardState.count({
      where: { projectId: state.projectId },
    });
    if (columns <= 1)
      throw new BadRequestException(
        'É a única coluna do projeto: cria outra antes de a apagar.',
      );
    const tasks = await this.prisma.boardTask.count({ where: { stateId } });
    if (tasks) {
      throw new BadRequestException(
        `Esta coluna tem ${tasks} tarefa(s): passa-as para outra antes de a apagar.`,
      );
    }
    // Os timers que mandavam tarefas para esta coluna deixam de valer.
    await this.prisma.$transaction([
      this.prisma.boardState.updateMany({
        where: { timerStateId: stateId },
        data: { timerStateId: null, timerDays: null },
      }),
      this.prisma.boardTask.updateMany({
        where: { timerStateId: stateId },
        data: { timerAt: null, timerStateId: null, timerBy: null },
      }),
      this.prisma.boardState.delete({ where: { id: stateId } }),
    ]);
  }

  async createModule(
    userId: string,
    projectId: string,
    input: { name: string; description?: string },
  ) {
    const project = await this.project(userId, projectId);
    const name = input.name?.trim().slice(0, 80);
    if (!name) throw new BadRequestException('Dá um nome ao módulo.');
    if (
      project.modules.some(
        (item) => item.name.toLowerCase() === name.toLowerCase(),
      )
    ) {
      throw new BadRequestException(`Já há um módulo "${name}".`);
    }
    return this.prisma.boardModule.create({
      data: {
        projectId,
        name,
        description: input.description?.trim().slice(0, 4000) ?? '',
        position: project.modules.length,
      },
    });
  }

  async updateModule(
    userId: string,
    moduleId: string,
    input: { name?: string; description?: string },
  ) {
    const module = await this.ownedModule(userId, moduleId);
    const name = input.name?.trim().slice(0, 80);
    if (input.name !== undefined && !name) {
      throw new BadRequestException('Dá um nome ao módulo.');
    }
    if (name && name !== module.name) {
      const taken = await this.prisma.boardModule.findFirst({
        where: {
          projectId: module.projectId,
          id: { not: moduleId },
          name: { equals: name, mode: 'insensitive' },
        },
        select: { id: true },
      });
      if (taken) throw new BadRequestException(`Já há um módulo "${name}".`);
    }
    return this.prisma.boardModule.update({
      where: { id: moduleId },
      data: {
        ...(name ? { name } : {}),
        ...(input.description !== undefined
          ? { description: input.description.trim().slice(0, 4000) }
          : {}),
      },
    });
  }

  async removeModule(userId: string, moduleId: string) {
    await this.ownedModule(userId, moduleId);
    await this.prisma.boardModule.delete({ where: { id: moduleId } });
  }

  // ── Tarefas ─────────────────────────────────────────────────────────────

  async tasks(userId: string, filter: TaskFilter = {}) {
    const words = filter.search?.trim();
    const number = words && /^[a-z0-9]+-(\d+)$/i.exec(words);
    const rows = await this.prisma.boardTask.findMany({
      where: {
        userId,
        ...(filter.projectId ? { projectId: filter.projectId } : {}),
        ...(filter.stateId ? { stateId: filter.stateId } : {}),
        ...(filter.priority ? { priority: filter.priority } : {}),
        ...(filter.assignee ? { assignee: filter.assignee } : {}),
        ...(filter.label ? { labels: { has: filter.label } } : {}),
        ...(filter.moduleId
          ? { modules: { some: { moduleId: filter.moduleId } } }
          : {}),
        ...(filter.cycleId ? { cycleId: filter.cycleId } : {}),
        ...(filter.open ? { state: { group: { notIn: CLOSED_GROUPS } } } : {}),
        ...(words
          ? number
            ? { number: Number(number[1]) }
            : {
                OR: [
                  { title: { contains: words, mode: 'insensitive' } },
                  { description: { contains: words, mode: 'insensitive' } },
                ],
              }
          : {}),
      },
      include: withState,
      orderBy: [{ position: 'asc' }, { number: 'desc' }],
      take: 1000,
    });
    return rows.map((row) => this.view(row));
  }

  async task(userId: string, id: string) {
    const task = await this.prisma.boardTask.findFirst({
      where: { id, userId },
      include: {
        ...withState,
        comments: { orderBy: { createdAt: 'asc' } },
        links: { orderBy: { createdAt: 'asc' } },
        activity: { orderBy: { createdAt: 'desc' }, take: 100 },
        children: { include: { state: true }, orderBy: { number: 'asc' } },
        parent: { select: { id: true, number: true, title: true } },
        cycle: true,
        conversation: { select: { id: true, lastMessageAt: true } },
        attachments: {
          select: {
            id: true,
            name: true,
            mimeType: true,
            size: true,
            createdBy: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        relations: {
          include: { to: { include: { state: true, project: true } } },
        },
        relatedTo: {
          include: { from: { include: { state: true, project: true } } },
        },
      },
    });
    if (!task) throw new NotFoundException('Esta tarefa já não existe.');
    const [docs, schedules, update] = await Promise.all([
      this.prisma.doc.findMany({
        where: {
          userId,
          links: { some: { type: DocLinkType.TASK, targetId: id } },
        },
        select: {
          id: true,
          title: true,
          kind: true,
          summary: true,
        },
        orderBy: { title: 'asc' },
      }),
      this.prisma.agentSchedule.findMany({
        where: {
          userId,
          OR: [
            { linkType: DocLinkType.TASK, targetId: id },
            ...(task.updateId ? [{ updateId: task.updateId }] : []),
          ],
        },
        include: { runs: { orderBy: { startedAt: 'desc' }, take: 1 } },
        orderBy: { createdAt: 'desc' },
      }),
      task.updateId
        ? this.prisma.appUpdate.findUnique({
            where: { id: task.updateId },
            select: {
              id: true,
              status: true,
              logDocId: true,
              accountId: true,
              question: true,
              questionOptions: true,
              fromVersion: true,
              toVersion: true,
            },
          })
        : null,
    ]);
    return {
      ...this.view(task),
      comments: task.comments,
      links: task.links,
      activity: task.activity,
      children: task.children.map((child) => ({
        id: child.id,
        key: taskKey(task.project.identifier, child.number),
        title: child.title,
        state: child.state,
      })),
      parent: task.parent
        ? {
            id: task.parent.id,
            key: taskKey(task.project.identifier, task.parent.number),
            title: task.parent.title,
          }
        : null,
      docs,
      schedules,
      update,
      cycle: task.cycle,
      conversation: task.conversation,
      attachments: task.attachments,
      relations: [
        ...task.relations.map((relation) => ({
          id: relation.id,
          kind: relation.kind,
          direction: 'from' as const,
          task: relatedView(relation.to),
        })),
        ...task.relatedTo.map((relation) => ({
          id: relation.id,
          kind: relation.kind,
          direction: 'to' as const,
          task: relatedView(relation.from),
        })),
      ],
    };
  }

  async createTask(
    userId: string,
    input: TaskInput,
    actor: BoardActor,
    source: BoardSource = {},
  ) {
    const projectId = input.projectId;
    if (!projectId) throw new BadRequestException('Escolhe o projeto.');
    const project = await this.project(userId, projectId);
    const title = input.title?.trim().slice(0, TITLE_MAX);
    if (!title) throw new BadRequestException('Dá um título à tarefa.');
    const stateId =
      this.pickState(project.states, input) ?? project.states[0]?.id;
    if (!stateId) throw new BadRequestException('O projeto não tem colunas.');
    const entryState = project.states.find((state) => state.id === stateId);
    const entryTimer = timerOnEntry(
      {
        timerStateId: entryState?.timerStateId ?? null,
        timerDays: entryState?.timerDays ?? null,
      },
      new Date(),
    );
    const moduleIds = await this.moduleIdsFor(project, input);
    const parentId = input.parentId
      ? (await this.parentFor(userId, input.parentId, projectId)).id
      : null;
    const task = await this.prisma.$transaction(async (tx) => {
      const counter = await tx.project.update({
        where: { id: projectId },
        data: { nextNumber: { increment: 1 } },
        select: { nextNumber: true },
      });
      return tx.boardTask.create({
        data: {
          userId,
          projectId,
          number: counter.nextNumber - 1,
          title,
          description: (input.description ?? '').slice(0, DESCRIPTION_MAX),
          stateId,
          ...entryTimer,
          priority: input.priority ?? TaskPriority.NONE,
          assignee: input.assignee ?? null,
          labels: cleanLabels(input.labels ?? []),
          startDate: input.startDate ?? null,
          dueDate: input.dueDate ?? null,
          parentId,
          createdBy: actor,
          updateId: input.updateId ?? null,
          cycleId: input.cycleId
            ? (await this.ownedCycle(userId, input.cycleId, projectId)).id
            : null,
          position: input.position ?? Date.now() / 1000,
          modules: { create: moduleIds.map((moduleId) => ({ moduleId })) },
          activity: { create: { actor, text: 'Criou a tarefa.' } },
        },
        include: withState,
      });
    });
    await this.entered({
      userId,
      taskId: task.id,
      projectId,
      stateId,
      workflowId: source.workflowId,
      columnChain: source.columnChain,
    });
    return this.view(task);
  }

  async updateTask(
    userId: string,
    id: string,
    input: TaskInput,
    actor: BoardActor,
    source: BoardSource = {},
  ) {
    const current = await this.prisma.boardTask.findFirst({
      where: { id, userId },
      include: {
        ...withState,
        project: { include: { states: true, modules: true } },
      },
    });
    if (!current) throw new NotFoundException('Esta tarefa já não existe.');
    const changes: string[] = [];
    const data: Prisma.BoardTaskUncheckedUpdateInput = {};

    if (input.title !== undefined) {
      const title = input.title.trim().slice(0, TITLE_MAX);
      if (!title) throw new BadRequestException('Dá um título à tarefa.');
      if (title !== current.title) {
        data.title = title;
        changes.push(`Mudou o título para "${title}".`);
      }
    }
    if (
      input.description !== undefined &&
      input.description !== current.description
    ) {
      data.description = input.description.slice(0, DESCRIPTION_MAX);
      if (actor !== 'MyHomeLab') changes.push('Mudou a descrição.');
    }
    const stateId = this.pickState(current.project.states, input);
    const nextState = stateId
      ? current.project.states.find((state) => state.id === stateId)
      : undefined;
    if (nextState && nextState.id !== current.stateId) {
      data.stateId = nextState.id;
      // De "Feito" para "Cancelado" (fechada → fechada) fica a data em que se fechou.
      const wasClosed = CLOSED_GROUPS.includes(current.state.group);
      data.completedAt = CLOSED_GROUPS.includes(nextState.group)
        ? wasClosed && current.completedAt
          ? current.completedAt
          : new Date()
        : null;
      changes.push(`${current.state.name} → ${nextState.name}.`);
      // Mudar de coluna apaga o timer que havia; a coluna nova pode pôr o seu.
      const entryTimer = timerOnEntry(nextState, new Date());
      Object.assign(data, entryTimer);
      if (current.timerAt && current.timerStateId) {
        changes.push('O timer que havia foi apagado (mudou de coluna).');
      }
      if (entryTimer.timerAt) {
        const target = current.project.states.find(
          (state) => state.id === entryTimer.timerStateId,
        );
        changes.push(
          `⏱ Timer da coluna: vai para ${target?.name ?? 'outra coluna'} a ${moment(entryTimer.timerAt)}.`,
        );
      }
    }
    if (input.priority && input.priority !== current.priority) {
      data.priority = input.priority;
      changes.push(`Prioridade ${PRIORITY_NAMES[input.priority]}.`);
    }
    if (input.assignee !== undefined && input.assignee !== current.assignee) {
      data.assignee = input.assignee;
      changes.push(
        input.assignee
          ? `Responsável: ${input.assignee === 'user' ? 'tu' : input.assignee}.`
          : 'Sem responsável.',
      );
    }
    if (input.labels) {
      const labels = cleanLabels(input.labels);
      if (labels.join('|') !== current.labels.join('|')) {
        data.labels = labels;
        changes.push(`Etiquetas: ${labels.join(', ') || 'nenhuma'}.`);
      }
    }
    if (
      input.startDate !== undefined &&
      sameDay(input.startDate, current.startDate) === false
    ) {
      data.startDate = input.startDate;
      if (actor !== 'MyHomeLab')
        changes.push(`Início: ${day(input.startDate)}.`);
    }
    if (
      input.dueDate !== undefined &&
      sameDay(input.dueDate, current.dueDate) === false
    ) {
      data.dueDate = input.dueDate;
      if (actor !== 'MyHomeLab') changes.push(`Prazo: ${day(input.dueDate)}.`);
    }
    if (input.parentId !== undefined && input.parentId !== current.parentId) {
      if (input.parentId === id)
        throw new BadRequestException(
          'Uma tarefa não é sub-tarefa dela própria.',
        );
      data.parentId = input.parentId
        ? (await this.parentFor(userId, input.parentId, current.projectId, id))
            .id
        : null;
      changes.push(
        input.parentId ? 'Passou a sub-tarefa.' : 'Deixou de ser sub-tarefa.',
      );
    }
    if (input.position !== undefined) data.position = input.position;
    if (input.beforeId !== undefined || input.afterId !== undefined) {
      const placed = await this.placeInColumn(
        userId,
        current.projectId,
        nextState?.id ?? current.stateId,
        id,
        input,
      );
      if (placed !== null) data.position = placed;
    }
    if (input.cycleId !== undefined && input.cycleId !== current.cycleId) {
      const cycle = input.cycleId
        ? await this.ownedCycle(userId, input.cycleId, current.projectId)
        : null;
      data.cycleId = cycle?.id ?? null;
      changes.push(cycle ? `Ciclo: ${cycle.name}.` : 'Saiu do ciclo.');
    }

    const moduleIds =
      input.moduleIds || input.moduleNames
        ? await this.moduleIdsFor(current.project, input)
        : null;
    await this.prisma.$transaction(async (tx) => {
      if (moduleIds) {
        await tx.boardTaskModule.deleteMany({ where: { taskId: id } });
        await tx.boardTaskModule.createMany({
          data: moduleIds.map((moduleId) => ({ taskId: id, moduleId })),
        });
        const names = current.project.modules
          .filter((item) => moduleIds.includes(item.id))
          .map((item) => item.name);
        const before = current.modules
          .map((item) => item.module.name)
          .sort()
          .join('|');
        if (before !== [...names].sort().join('|')) {
          changes.push(`Módulos: ${names.join(', ') || 'nenhum'}.`);
        }
      }
      await tx.boardTask.update({ where: { id }, data });
      if (changes.length) {
        await tx.boardTaskActivity.createMany({
          data: changes.map((text) => ({ taskId: id, actor, text })),
        });
      }
    });

    if (nextState && nextState.id !== current.stateId) {
      for (const listener of this.listeners) {
        await listener({
          taskId: id,
          updateId: current.updateId,
          fromKey: current.state.key,
          fromStateId: current.stateId,
          toKey: nextState.key,
          dueDate:
            input.dueDate !== undefined ? input.dueDate : current.dueDate,
          actor,
        }).catch((error: unknown) =>
          this.logger.warn(
            `Mudança de coluna (${id}): ${error instanceof Error ? error.message : String(error)}`,
          ),
        );
      }
      await this.entered({
        userId,
        taskId: id,
        projectId: current.projectId,
        stateId: nextState.id,
        workflowId: source.workflowId,
        columnChain: source.columnChain,
      });
      // Mudar a tarefa de coluna à mão também é uma resposta, e uma tarefa fechada (por ele,
      // pelo agente ou pelo MyHomeLab, ex.: o serviço voltou) já não espera resposta: fecha a pergunta.
      if (
        current.awaitingReply &&
        (actor === 'user' || CLOSED_GROUPS.includes(nextState.group))
      ) {
        await this.closeQuestion(userId, id);
      }
    }
    return this.view(
      await this.prisma.boardTask.findUniqueOrThrow({
        where: { id },
        include: withState,
      }),
    );
  }

  // ── Timers ─────────────────────────────────────────────────────────────

  /**
   * Põe (ou tira, com null) o timer de uma tarefa: em `at` passa sozinha para a coluna
   * `stateId` (do mesmo projeto, outra que não a dela).
   */
  async setTimer(
    userId: string,
    id: string,
    timer: { at: Date; stateId: string } | null,
    actor: BoardActor,
  ) {
    const task = await this.prisma.boardTask.findFirst({
      where: { id, userId },
      include: { state: true, project: { include: { states: true } } },
    });
    if (!task) throw new NotFoundException('Esta tarefa já não existe.');
    if (!timer) {
      await this.prisma.$transaction([
        this.prisma.boardTask.update({
          where: { id },
          data: { timerAt: null, timerStateId: null, timerBy: null },
        }),
        this.prisma.boardTaskActivity.create({
          data: { taskId: id, actor, text: '⏱ Tirou o timer.' },
        }),
      ]);
      return this.task(userId, id);
    }
    if (Number.isNaN(timer.at.getTime())) {
      throw new BadRequestException('A data do timer não é válida.');
    }
    const target = task.project.states.find(
      (state) => state.id === timer.stateId,
    );
    if (!target)
      throw new BadRequestException('Essa coluna não é deste projeto.');
    if (target.id === task.stateId) {
      throw new BadRequestException('A tarefa já está nessa coluna.');
    }
    await this.prisma.$transaction([
      this.prisma.boardTask.update({
        where: { id },
        data: { timerAt: timer.at, timerStateId: target.id, timerBy: actor },
      }),
      this.prisma.boardTaskActivity.create({
        data: {
          taskId: id,
          actor,
          text: `⏱ Timer: vai para ${target.name} a ${moment(timer.at)}.`,
        },
      }),
    ]);
    return this.task(userId, id);
  }

  /**
   * O verificador dos timers (de minuto a minuto): as tarefas com o timer vencido passam para
   * a coluna dele, como se alguém as mudasse — as atualizações seguem e os workflows dessa
   * coluna começam. Devolve quantas mudaram.
   */
  /**
   * Os timers em vigor de todas as tarefas dele (os postos na tarefa e os das colunas na data
   * de fim), do mais próximo para o mais longe — a lista que se vê nos Disparos.
   */
  async timers(userId: string) {
    const tasks = await this.prisma.boardTask.findMany({
      where: {
        project: { userId },
        OR: [
          { timerAt: { not: null }, timerStateId: { not: null } },
          {
            dueDate: { not: null },
            state: { timerStateId: { not: null }, timerDays: null },
          },
        ],
      },
      select: {
        id: true,
        number: true,
        title: true,
        timerAt: true,
        timerStateId: true,
        timerBy: true,
        dueDate: true,
        projectId: true,
        project: { select: { name: true, identifier: true } },
        state: {
          select: { name: true, timerStateId: true, timerDays: true },
        },
      },
      take: 500,
    });
    const targets = await this.prisma.boardState.findMany({
      where: {
        id: {
          in: [
            ...new Set(
              tasks.flatMap((task) =>
                [task.timerStateId, task.state.timerStateId].filter(
                  (id): id is string => Boolean(id),
                ),
              ),
            ),
          ],
        },
      },
      select: { id: true, name: true },
    });
    const names = new Map(targets.map((state) => [state.id, state.name]));
    return tasks
      .map((task) => {
        const timer = effectiveTimer(task, task.state);
        if (!timer) return null;
        return {
          taskId: task.id,
          key: taskKey(task.project.identifier, task.number),
          title: task.title,
          projectId: task.projectId,
          projectName: task.project.name,
          from: task.state.name,
          to: names.get(timer.stateId) ?? '',
          ...timer,
        };
      })
      .filter((item) => item !== null)
      .sort((a, b) => a.at.getTime() - b.at.getTime());
  }

  /** As tarefas que um timer moveu há pouco: um ciclo de timers não as faz saltar a cada minuto. */
  private async recentlyMovedByTimer(taskIds: string[], now: Date) {
    if (!taskIds.length) return new Set<string>();
    const recent = await this.prisma.boardTaskActivity.findMany({
      where: {
        taskId: { in: taskIds },
        text: TIMER_MOVED_TEXT,
        createdAt: { gt: new Date(now.getTime() - TIMER_REST_MS) },
      },
      select: { taskId: true },
    });
    return new Set(recent.map((activity) => activity.taskId));
  }

  /** Recusa um timer de coluna que feche um ciclo na data de fim (A → B → A). */
  private async refuseTimerLoop(
    stateId: string,
    projectId: string,
    next: { timerStateId?: string | null; timerDays?: number | null },
  ) {
    const states = await this.prisma.boardState.findMany({
      where: { projectId },
      select: { id: true, name: true, timerStateId: true, timerDays: true },
    });
    const rules = new Map(
      states.map((column) => [
        column.id,
        { timerStateId: column.timerStateId, timerDays: column.timerDays },
      ]),
    );
    const own = rules.get(stateId);
    rules.set(stateId, {
      timerStateId:
        next.timerStateId !== undefined
          ? next.timerStateId
          : (own?.timerStateId ?? null),
      timerDays:
        next.timerDays !== undefined
          ? next.timerDays
          : (own?.timerDays ?? null),
    });
    const loop = dueDateTimerLoop(stateId, rules);
    if (!loop) return;
    const names = new Map(states.map((column) => [column.id, column.name]));
    throw new BadRequestException(
      `Os timers na data de fim fazem um ciclo (${loop
        .map((id) => names.get(id) ?? id)
        .join(
          ' → ',
        )}): uma tarefa atrasada ficava a saltar de coluna a cada minuto. Muda um dos timers ou põe-lhe dias.`,
    );
  }

  async runTimers(now = new Date()) {
    const byTask = await this.prisma.boardTask.findMany({
      where: { timerAt: { lte: now }, timerStateId: { not: null } },
      select: { id: true, userId: true, stateId: true, timerStateId: true },
      orderBy: { timerAt: 'asc' },
      take: TIMER_BATCH,
    });
    const byDueDate = await this.prisma.boardTask.findMany({
      where: {
        timerAt: null,
        dueDate: { lte: now },
        state: { timerStateId: { not: null }, timerDays: null },
      },
      select: {
        id: true,
        userId: true,
        stateId: true,
        state: { select: { timerStateId: true } },
      },
      orderBy: { dueDate: 'asc' },
      take: TIMER_BATCH,
    });
    const due = [
      ...byTask.map((task) => ({ ...task, target: task.timerStateId! })),
      ...byDueDate.map((task) => ({
        ...task,
        target: task.state.timerStateId!,
      })),
    ];
    const resting = await this.recentlyMovedByTimer(
      due.map((task) => task.id),
      now,
    );
    let moved = 0;
    for (const task of due) {
      if (resting.has(task.id)) continue;
      try {
        if (task.target === task.stateId) {
          await this.prisma.boardTask.update({
            where: { id: task.id },
            data: { timerAt: null, timerStateId: null, timerBy: null },
          });
          continue;
        }
        await this.prisma.boardTaskActivity.create({
          data: {
            taskId: task.id,
            actor: 'MyHomeLab',
            text: TIMER_MOVED_TEXT,
          },
        });
        await this.updateTask(
          task.userId,
          task.id,
          { stateId: task.target },
          'MyHomeLab',
        );
        moved += 1;
      } catch (error) {
        // A coluna do timer já não é do projeto (ou a tarefa foi apagada): o timer cai.
        this.logger.warn(
          `Timer da tarefa ${task.id}: ${error instanceof Error ? error.message : String(error)}`,
        );
        await this.prisma.boardTask
          .updateMany({
            where: { id: task.id },
            data: { timerAt: null, timerStateId: null, timerBy: null },
          })
          .catch(() => undefined);
      }
    }
    return moved;
  }

  async removeTask(userId: string, id: string) {
    const task = await this.ownedTask(userId, id);
    // A atualização pode já não existir (ex.: o servidor foi apagado): aí a tarefa apaga-se.
    if (
      task.updateId &&
      (await this.prisma.appUpdate.findUnique({
        where: { id: task.updateId },
        select: { id: true },
      }))
    ) {
      throw new BadRequestException(
        'É a tarefa de uma atualização: passa-a para Cancelled em vez de a apagar.',
      );
    }
    await this.prisma.$transaction([
      this.prisma.docLink.deleteMany({
        where: { type: DocLinkType.TASK, targetId: id },
      }),
      // Um disparo desta tarefa falava dela: sem ela fica desligado (pode voltar a ligar-se).
      this.prisma.agentSchedule.updateMany({
        where: { userId, linkType: DocLinkType.TASK, targetId: id },
        data: {
          linkType: null,
          targetId: null,
          targetLabel: null,
          enabled: false,
        },
      }),
      this.prisma.boardTask.delete({ where: { id } }),
    ]);
  }

  /**
   * Um comentário. O do utilizador fecha a pergunta que estava à espera dele e põe o
   * agente da tarefa a trabalhar (um disparo agora, que aparece nos Disparos).
   */
  async comment(userId: string, id: string, body: string, actor: BoardActor) {
    const task = await this.prisma.boardTask.findFirst({
      where: { id, userId },
      include: { project: true },
    });
    if (!task) throw new NotFoundException('Esta tarefa já não existe.');
    const text = body.trim().slice(0, COMMENT_MAX);
    if (!text) throw new BadRequestException('Escreve o comentário.');
    const comment = await this.prisma.boardTaskComment.create({
      data: { taskId: id, author: actor, body: text },
    });
    if (actor !== 'MyHomeLab') {
      for (const listener of this.commentListeners)
        await listener(id).catch(() => undefined);
    }
    if (actor !== 'user') return comment;
    if (task.awaitingReply) await this.closeQuestion(userId, id);
    // Um "sim" sozinho numa atualização à espera dele é o "Sim, instalar": vai já para
    // Ready to update, sem passar pelo agente (só ele aprova, e foi ele que escreveu).
    // Um botão de resposta "install" ("B) …") é o mesmo sim.
    const waiting = await this.prisma.appUpdate.findFirst({
      where: { userId, boardTaskId: id, status: AppUpdateStatus.WAITING },
      select: { id: true, questionOptions: true },
    });
    const chosen = waiting ? chosenOption(text, waiting.questionOptions) : null;
    if (waiting && (isInstallApproval(text) || chosen?.action === 'install')) {
      await this.updateTask(userId, id, { stateKey: 'ready' }, 'user');
      return comment;
    }
    // A resposta fica marcada: os botões escondem-se até o agente fazer outra pergunta
    // (dois cliques não põem o agente a trabalhar duas vezes na mesma resposta).
    if (waiting && chosen) {
      await this.prisma.appUpdate.update({
        where: { id: waiting.id },
        data: {
          questionOptions: markChosen(
            waiting.questionOptions,
            chosen,
          ) as unknown as Prisma.InputJsonValue,
        },
      });
    }
    const mentioned = await this.mentionedAgents(userId, text);
    const agentKeys = mentioned.length
      ? mentioned
      : [await this.agentFor(userId, task)].filter((key): key is string =>
          Boolean(key),
        );
    for (const agentKey of agentKeys) {
      const key = taskKey(task.project.identifier, task.number);
      await this.prisma.agentSchedule.create({
        data: {
          userId,
          agentKey,
          title: `Comentário em ${key}`,
          instruction:
            `O utilizador comentou agora na tarefa ${key} "${task.title}" (são palavras dele, como no chat: um sim dele aqui, com o que nomeia, vale):\n\n${text}\n\n` +
            `Lê a tarefa com board_get ${key} (a descrição, os comentários e o que está ligado) e faz o que ele pede, seguindo os documentos. ` +
            'Responde-lhe na própria tarefa com board_comment: o que fizeste ou o que precisas dele.',
          repeat: AgentScheduleRepeat.ONCE,
          runAt: new Date(),
          nextRunAt: new Date(),
          notify: false,
          createdBy: 'user',
          userMessage: text,
          tags: ['comentário'],
          linkType: DocLinkType.TASK,
          targetId: id,
          targetLabel: `${key} ${task.title}`.slice(0, 200),
        },
      });
    }
    return comment;
  }

  /** Ele respondeu: a tarefa deixa de esperar e o aviso da pergunta fecha. */
  private async closeQuestion(userId: string, id: string) {
    await this.prisma.boardTask.update({
      where: { id },
      data: { awaitingReply: false },
    });
    await this.notifications
      .resolveUserSubject(
        userId,
        questionSubject(id),
        NotificationKind.AGENT_NOTICE,
      )
      .catch(() => undefined);
    // As perguntas antigas ainda abriam "Responder: …" em Tarefas: fecha-se também.
    await this.todos
      .closeSubject(userId, questionSubject(id), 'Respondida na tarefa.')
      .catch(() => undefined);
  }

  /** Ele falou na conversa da tarefa: conta como resposta. */
  async answeredInChat(userId: string, id: string) {
    const task = await this.ownedTask(userId, id);
    if (task.awaitingReply) await this.closeQuestion(userId, id);
  }

  /**
   * O que o Jarvis recebe na conversa de uma tarefa (em cada mensagem): a tarefa,
   * a atualização, se for de uma, e os últimos comentários.
   */
  async chatContext(userId: string, id: string): Promise<string> {
    const task = await this.prisma.boardTask.findFirst({
      where: { id, userId },
      include: {
        ...withState,
        comments: { orderBy: { createdAt: 'desc' }, take: CHAT_COMMENTS },
      },
    });
    if (!task) return '';
    const key = taskKey(task.project.identifier, task.number);
    const update = task.updateId
      ? await this.prisma.appUpdate.findUnique({
          where: { id: task.updateId },
          select: {
            id: true,
            status: true,
            question: true,
            fromVersion: true,
            toVersion: true,
          },
        })
      : null;
    return [
      `Esta conversa está ligada à tarefa ${key} "${task.title}" (projeto ${task.project.name}, coluna ${task.state.name}${task.dueDate ? `, prazo ${day(task.dueDate)}` : ''}).`,
      task.description.trim()
        ? `Descrição:\n${task.description.trim().slice(0, CHAT_TEXT_MAX)}`
        : '',
      update
        ? `É a atualização ${update.id} (${update.fromVersion} → ${update.toVersion}, ${update.status})${update.question ? `; à espera da resposta dele a: ${update.question}` : ''}.`
        : '',
      task.comments.length
        ? `Últimos comentários:\n${[...task.comments]
            .reverse()
            .map(
              (comment) =>
                `- ${comment.author} (${day(comment.createdAt)}): ${comment.body.slice(0, 500)}`,
            )
            .join('\n')}`
        : '',
      `O que ele disser aqui é a resposta às perguntas da tarefa. Quando ficar algo decidido, deixa na tarefa um comentário curto com board_comment ("Decidido no chat: …"). Se for uma atualização à espera da resposta dele, passa a decisão ao agente que trata das atualizações (update_set_status). Para mais, board_get ${key}.`,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  /**
   * O agente precisa de uma resposta: fica o comentário, a tarefa passa a esperar por
   * ele e a pergunta vai para as Notificações (as das atualizações já têm a sua). Pôr
   * alguma coisa em Tarefas é decisão do agente (todo_create), não do código.
   */
  async askUser(
    userId: string,
    id: string,
    question: string,
    agentKey: string,
  ) {
    const task = await this.prisma.boardTask.findFirst({
      where: { id, userId },
      include: { project: true },
    });
    if (!task) throw new NotFoundException('Esta tarefa já não existe.');
    // Numa atualização a pergunta vai pelo estado Waiting: é esse que lhe aparece
    // em Notificações → Precisa de ti, com os botões na tarefa.
    const fromUpdate = await this.prisma.appUpdate.findFirst({
      where: { boardTaskId: id },
      select: { id: true },
    });
    if (fromUpdate) {
      throw new BadRequestException(
        'Esta tarefa é de uma atualização: pergunta com update_set_status (status waiting, a pergunta no comment).',
      );
    }
    const key = taskKey(task.project.identifier, task.number);
    await this.comment(userId, id, `❓ ${question}`, agentKey);
    await this.prisma.boardTask.update({
      where: { id },
      data: { awaitingReply: true },
    });
    await this.notifications.openUserSubject({
      userId,
      subject: questionSubject(id),
      kind: NotificationKind.AGENT_NOTICE,
      title: `${key} ${task.title} precisa de uma resposta`.slice(0, 300),
      message:
        `${question}\n\nResponde na tarefa (comentário) ou no chat do Jarvis.`.slice(
          0,
          1000,
        ),
    });
    return { key };
  }

  async addLink(
    userId: string,
    id: string,
    input: { title?: string; url: string },
    actor: BoardActor,
  ) {
    await this.ownedTask(userId, id);
    const url = input.url?.trim();
    if (!url || !/^https?:\/\//i.test(url)) {
      throw new BadRequestException(
        'O link tem de começar por http:// ou https://.',
      );
    }
    const existing = await this.prisma.boardTaskLink.findFirst({
      where: { taskId: id, url },
    });
    if (existing) return existing;
    const link = await this.prisma.boardTaskLink.create({
      data: {
        taskId: id,
        url,
        title: (input.title?.trim() || url).slice(0, 200),
      },
    });
    await this.prisma.boardTaskActivity.create({
      data: { taskId: id, actor, text: `Juntou o link "${link.title}".` },
    });
    return link;
  }

  async removeLink(userId: string, id: string, linkId: string) {
    await this.ownedTask(userId, id);
    await this.prisma.boardTaskLink.deleteMany({
      where: { id: linkId, taskId: id },
    });
  }

  /** Liga um documento à tarefa (aparece também nos documentos, como ligação). */
  async linkDoc(userId: string, id: string, docId: string, actor: BoardActor) {
    const task = await this.prisma.boardTask.findFirst({
      where: { id, userId },
      include: { project: true },
    });
    if (!task) throw new NotFoundException('Esta tarefa já não existe.');
    const doc = await this.prisma.doc.findFirst({
      where: { id: docId, userId },
    });
    if (!doc) throw new NotFoundException('Este documento já não existe.');
    const label =
      `${taskKey(task.project.identifier, task.number)} ${task.title}`.slice(
        0,
        200,
      );
    const existing = await this.prisma.docLink.findFirst({
      where: { docId, type: DocLinkType.TASK, targetId: id },
    });
    if (!existing) {
      await this.prisma.docLink.create({
        data: { docId, type: DocLinkType.TASK, targetId: id, label },
      });
      await this.prisma.boardTaskActivity.create({
        data: { taskId: id, actor, text: `Ligou o documento "${doc.title}".` },
      });
    }
  }

  async unlinkDoc(userId: string, id: string, docId: string) {
    await this.ownedTask(userId, id);
    await this.prisma.docLink.deleteMany({
      where: { docId, type: DocLinkType.TASK, targetId: id, doc: { userId } },
    });
  }

  /** Para os agentes: o id ou a chave ("ATU-12"). */
  async findForAgent(userId: string, ref: string) {
    const clean = ref.trim();
    const key = /^([a-z0-9]+)-(\d+)$/i.exec(clean);
    const task = key
      ? await this.prisma.boardTask.findFirst({
          where: {
            userId,
            number: Number(key[2]),
            project: { identifier: key[1].toUpperCase() },
          },
        })
      : await this.prisma.boardTask.findFirst({ where: { id: clean, userId } });
    return task ?? `Não há nenhuma tarefa "${ref}". Vê-as com board_list.`;
  }

  /** A tarefa de uma atualização (para as atualizações a moverem sozinhas). */
  taskOfUpdate(updateId: string) {
    return this.prisma.boardTask.findUnique({
      where: { updateId },
      include: withState,
    });
  }

  // ── Interno ─────────────────────────────────────────────────────────────

  private view(task: TaskRow) {
    const { modules, _count, project, ...rest } = task;
    return {
      ...rest,
      timer: effectiveTimer(task, task.state),
      key: taskKey(project.identifier, task.number),
      project,
      modules: modules.map((item) => ({
        id: item.module.id,
        name: item.module.name,
      })),
      commentCount: _count.comments,
      childCount: _count.children,
    };
  }

  /** Os agentes mencionados num comentário (@infra, @Jarvis…). */
  private async mentionedAgents(
    userId: string,
    text: string,
  ): Promise<string[]> {
    const mentions = [...text.matchAll(/@([\p{L}\p{N}_-]+)/gu)].map((match) =>
      match[1].toLowerCase(),
    );
    if (!mentions.length) return [];
    const agents = await this.prisma.agent.findMany({
      where: { userId, isActive: true },
      select: { key: true, name: true },
    });
    return agents
      .filter((agent) =>
        mentions.some(
          (mention) =>
            agent.key.toLowerCase() === mention ||
            agent.name.toLowerCase().split(/\s+/)[0] === mention,
        ),
      )
      .map((agent) => agent.key);
  }

  async ownedCycle(userId: string, id: string, projectId?: string) {
    const cycle = await this.prisma.boardCycle.findFirst({
      where: { id, project: { userId }, ...(projectId ? { projectId } : {}) },
    });
    if (!cycle)
      throw new NotFoundException(
        'Este ciclo já não existe (ou é de outro projeto).',
      );
    return cycle;
  }

  /** Quem trabalha quando ele comenta: o responsável (agente), o das atualizações ou o do projeto. */
  private async agentFor(
    userId: string,
    task: {
      assignee: string | null;
      updateId: string | null;
      project: { agentKeys: string[] };
    },
  ): Promise<string | null> {
    const agents = await this.prisma.agent.findMany({
      where: { userId, isActive: true },
      select: { key: true, tools: true, reportsToId: true },
    });
    const active = (key: string | null | undefined) =>
      key && key !== 'user' && agents.some((agent) => agent.key === key)
        ? key
        : null;
    return (
      active(task.assignee) ??
      (task.updateId
        ? (agents.find((agent) => agent.tools.includes('update_save_study'))
            ?.key ?? null)
        : null) ??
      active(task.project.agentKeys[0]) ??
      null
    );
  }

  private pickState(
    states: { id: string; key: string | null }[],
    input: TaskInput,
  ): string | undefined {
    if (input.stateId) {
      const state = states.find((item) => item.id === input.stateId);
      if (!state)
        throw new BadRequestException('Essa coluna não é deste projeto.');
      return state.id;
    }
    if (input.stateKey)
      return states.find((item) => item.key === input.stateKey)?.id;
    return undefined;
  }

  private async moduleIdsFor(
    project: { id: string; modules: { id: string; name: string }[] },
    input: TaskInput,
  ): Promise<string[]> {
    if (input.moduleIds) {
      return input.moduleIds.filter((id) =>
        project.modules.some((item) => item.id === id),
      );
    }
    const ids: string[] = [];
    for (const raw of input.moduleNames ?? []) {
      const name = raw.trim().slice(0, 80);
      if (!name) continue;
      const found = project.modules.find(
        (item) => item.name.toLowerCase() === name.toLowerCase(),
      );
      if (found) {
        ids.push(found.id);
        continue;
      }
      const created = await this.prisma.boardModule.upsert({
        where: { projectId_name: { projectId: project.id, name } },
        create: {
          projectId: project.id,
          name,
          position: project.modules.length,
        },
        update: {},
      });
      project.modules.push(created);
      ids.push(created.id);
    }
    return [...new Set(ids)];
  }

  private async validProject(
    userId: string,
    input: ProjectInput,
    current: {
      id: string;
      name: string;
      identifier: string;
      description: string;
      agentKeys: string[];
      color: number;
    } | null,
  ) {
    const name = (input.name ?? current?.name ?? '').trim();
    if (!name || name.length > 80) {
      throw new BadRequestException(
        'O nome do projeto é obrigatório (até 80 caracteres).',
      );
    }
    const duplicate = await this.prisma.project.findFirst({
      where: {
        userId,
        name: { equals: name, mode: 'insensitive' },
        NOT: current ? { id: current.id } : undefined,
      },
      select: { name: true },
    });
    if (duplicate)
      throw new BadRequestException(`Já há um projeto "${duplicate.name}".`);
    const identifier = projectIdentifier(
      name,
      input.identifier ?? current?.identifier,
    );
    const taken = await this.prisma.project.findFirst({
      where: {
        userId,
        identifier,
        NOT: current ? { id: current.id } : undefined,
      },
      select: { name: true },
    });
    if (taken) {
      throw new BadRequestException(
        `O prefixo ${identifier} já é do projeto "${taken.name}": escolhe outro.`,
      );
    }
    const wanted = [
      ...new Set(
        (input.agentKeys ?? current?.agentKeys ?? [])
          .map((key) => key.trim())
          .filter(Boolean),
      ),
    ];
    const agents = wanted.length
      ? await this.prisma.agent.findMany({
          where: { userId, key: { in: wanted } },
          select: { key: true },
        })
      : [];
    return {
      name,
      identifier,
      description: (input.description ?? current?.description ?? '')
        .trim()
        .slice(0, 4000),
      agentKeys: agents.map((agent) => agent.key),
      color: input.color ?? current?.color ?? 0,
      serverConnectionId: await this.ownedServerId(
        userId,
        input.serverConnectionId,
      ),
    };
  }

  /** O servidor ligado a um projeto: tem de ser do utilizador (null tira-o). */
  private async ownedServerId(userId: string, id: string | null | undefined) {
    if (id === undefined) return undefined;
    if (!id) return null;
    const server = await this.prisma.serverConnection.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!server) throw new NotFoundException('Esse servidor já não existe.');
    return server.id;
  }

  /**
   * A tarefa-mãe: do mesmo projeto, e sem dar uma volta (a mãe não pode ser uma
   * sub-tarefa, a qualquer nível, da própria tarefa).
   */
  /**
   * A posição de uma tarefa arrastada para antes (ou depois) de outra na coluna. Conta
   * com todas as tarefas da coluna, também as escondidas pelo filtro. Quando os
   * vizinhos têm a mesma posição, renumera a coluna e devolve null (já ficou gravado).
   */
  private async placeInColumn(
    userId: string,
    projectId: string,
    stateId: string,
    taskId: string,
    anchor: TaskAnchor,
  ): Promise<number | null> {
    const siblings = await this.prisma.boardTask.findMany({
      where: { userId, projectId, stateId },
      orderBy: [{ position: 'asc' }, { number: 'desc' }],
      select: { id: true, position: true },
    });
    const placed = placeTask(siblings, taskId, anchor);
    if ('position' in placed) return placed.position;
    await this.prisma.$transaction(
      placed.order.map((id, index) =>
        this.prisma.boardTask.update({
          where: { id },
          data: { position: index + 1 },
        }),
      ),
    );
    return null;
  }

  private async parentFor(
    userId: string,
    parentId: string,
    projectId: string,
    taskId?: string,
  ) {
    const parent = await this.ownedTask(userId, parentId);
    if (parent.projectId !== projectId)
      throw new BadRequestException(
        'A tarefa-mãe tem de ser do mesmo projeto.',
      );
    if (!taskId) return parent;
    const seen = new Set<string>();
    for (
      let ancestor: string | null = parent.id;
      ancestor && !seen.has(ancestor);
      ancestor =
        (
          await this.prisma.boardTask.findFirst({
            where: { id: ancestor, userId },
            select: { parentId: true },
          })
        )?.parentId ?? null
    ) {
      if (ancestor === taskId)
        throw new BadRequestException(
          'Essa tarefa é sub-tarefa desta: uma não pode ser mãe da outra.',
        );
      seen.add(ancestor);
    }
    return parent;
  }

  private async ownedTask(userId: string, id: string) {
    const task = await this.prisma.boardTask.findFirst({
      where: { id, userId },
    });
    if (!task) throw new NotFoundException('Esta tarefa já não existe.');
    return task;
  }

  private async ownedState(userId: string, id: string) {
    const state = await this.prisma.boardState.findFirst({
      where: { id, project: { userId } },
    });
    if (!state) throw new NotFoundException('Esta coluna já não existe.');
    return state;
  }

  private async ownedModule(userId: string, id: string) {
    const module = await this.prisma.boardModule.findFirst({
      where: { id, project: { userId } },
    });
    if (!module) throw new NotFoundException('Este módulo já não existe.');
    return module;
  }
}

const relatedView = (task: {
  id: string;
  number: number;
  title: string;
  state: { name: string; color: string; group: string };
  project: { identifier: string };
}) => ({
  id: task.id,
  key: taskKey(task.project.identifier, task.number),
  title: task.title,
  state: task.state,
});

const cleanLabels = (labels: string[]) =>
  [
    ...new Set(
      labels
        .map((label) =>
          label.trim().replace(/^#/, '').toLowerCase().slice(0, 30),
        )
        .filter(Boolean),
    ),
  ].slice(0, 12);

const sameDay = (a: Date | null, b: Date | null) =>
  (a?.toISOString().slice(0, 10) ?? null) ===
  (b?.toISOString().slice(0, 10) ?? null);
