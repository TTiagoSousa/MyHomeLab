import { randomUUID } from 'crypto';
import { StructureService } from 'src/structure/structure.service';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import type { AiClient } from 'src/ai-credential/ai-client';
import type { MessageParam } from '@anthropic-ai/sdk/resources/messages';
import { PrismaService } from 'src/prisma/prisma.service';
import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import { PrismaEmailRuleRepository } from 'src/email-rule/repositories/prisma/prisma-email-rule-repository';
import { PrismaAgentSettingRepository } from 'src/agent/repositories/prisma/prisma-agent-setting-repository';
import { AgentActivityService } from 'src/agent-activity/agent-activity.service';
import { AgentPromptProposalService } from 'src/agent/agent-prompt-proposal.service';
import { ServerConnectionService } from 'src/server-connection/server-connection.service';
import { ServerCommandService } from 'src/server-connection/server-command.service';
import { ServiceMonitorService } from 'src/service-monitor/service-monitor.service';
import { BackupService } from 'src/backup/backup.service';
import { DiskHealthService } from 'src/disk-health/disk-health.service';
import { DiskAlertService } from 'src/disk-alert/disk-alert.service';
import { NotificationService } from 'src/notification/notification.service';
import { AgentContext } from './agents/agent-context';
import { ChatRole, Prisma } from 'src/generated/prisma/client/client';
import { AiCredentialService } from 'src/ai-credential/ai-credential.service';
import { HealthService } from 'src/health/health.service';
import { HeartRateService } from 'src/health/heart-rate.service';
import { SkinTemperatureService } from 'src/health/skin-temperature.service';
import { BloodOxygenService } from 'src/health/blood-oxygen.service';
import { StressService } from 'src/health/stress.service';
import { StepsService } from 'src/health/steps.service';
import { ExerciseService } from 'src/health/exercise.service';
import { WeightService } from 'src/health/weight.service';
import { WaterService } from 'src/health/water.service';
import { LabsService } from 'src/health/labs.service';
import { HealthRecordsService } from 'src/health/health-records.service';
import { NutritionService } from 'src/health/nutrition.service';
import { BodyService } from 'src/health/body.service';
import { WellbeingService } from 'src/health/wellbeing.service';
import { MedicalService } from 'src/health/medical.service';
import { IntakesService } from 'src/health/intakes.service';
import { EmailRuleProposalService } from 'src/email-rule-proposal/email-rule-proposal.service';
import { aiFailure } from 'src/ai-credential/ai-providers';
import { JwtPayload } from 'src/auth/jwt-payload.interface';
import { SUBAGENT_MODEL, runAgent } from './claude-agent.client';
import {
  appendCustomPrompt,
  docsSection,
} from 'src/agent/helpers/composeSystemPrompt';
import { guardTools } from 'src/agent/helpers/assistantToolPermissions';
import { replayedContent } from 'src/agent/helpers/externalData';
import { ChatApprovalService } from 'src/chat-approval/chat-approval.service';
import { trustIntent } from 'src/chat-approval/helpers/trustIntent';
import { CronJobService } from 'src/cron-job/cron-job.service';
import {
  BRIDGE_PREFIX,
  BRIDGE_SERVER,
  openBridge,
} from 'src/claude-code/mcpBridge';
import { buildToolbox } from './toolsets/toolbox';
import { trekDirect } from './agents/trekDirect';
import { PrismaAgentRepository } from 'src/agent/repositories/prisma/prisma-agent-repository';
import { ensureTeam } from 'src/agent/helpers/ensureTeam';
import { templatePrompt } from 'src/agent/agent-templates';
import { Agent, McpServer } from 'src/generated/prisma/client/client';
import { describePendingProposals } from './tools/manageAgentPrompts';
import { runTeamAgent } from './agents/team-agent';
import { DocsService } from 'src/docs/docs.service';
import { ProjectsService } from 'src/docs/projects.service';
import { TodoService } from 'src/todo/todo.service';
import { CalendarService } from 'src/calendar/calendar.service';
import { BoardService } from 'src/board/board.service';
import { AgentAccessService } from 'src/agent/agent-access.service';
import { AiUsageService } from 'src/ai-credential/ai-usage.service';
import { AccessTarget } from 'src/agent/helpers/appAccess';
import { AppUpdateService } from 'src/app-update/app-update.service';
import { AgentScheduleService } from 'src/agent-schedule/agent-schedule.service';
import { WorkflowService } from 'src/workflow/workflow.service';
import { describeWhen } from 'src/agent-schedule/helpers/nextRunAt';
import { AgentSchedule } from 'src/generated/prisma/client/client';
import { targetLabel } from 'src/app-update/helpers/updateFields';
import { watchedInstalls } from 'src/app-update/helpers/installRetry';
import {
  ChatFileInfo,
  ChatFileService,
  UploadedChatFile,
  fileLine,
} from 'src/chat-file/chat-file.service';
import { DriveService } from 'src/google-drive/drive.service';
import {
  MemoryNote,
  UserMemoryService,
} from 'src/user-memory/user-memory.service';
import { TurnBusyError, turnState } from 'src/claude-code/claudeCodeQueue';
import { ClaudeCodeError } from 'src/claude-code/claudeCode.runner';
import { rm } from 'fs/promises';
import {
  ChatSessionMeta,
  claudeTranscriptFile,
  dropSession,
  readSession,
  sessionDir,
  writeSession,
} from './chatSessions';
import type { ChatStep } from './liveTranscript';
import {
  ChatTurn,
  beginTurn,
  finishTurn,
  rememberRequest,
  repeatedRequest,
  runningTurn,
  stopTurn,
} from './chatTurns';
import {
  boundHistory,
  isFailedReply,
  windowStart,
} from './helpers/boundHistory';
import { newInputTokens } from './helpers/newInputTokens';
import { sessionToContinue } from './helpers/sessionToContinue';

export interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: Date;
  /** Os documentos que os agentes usaram nesta resposta. */
  docsUsed?: { id: string; title: string }[];
  /** O que a equipa fez para esta resposta (vai no histórico para o modelo). */
  actions?: string[];
  /** Os ficheiros que ele mandou com esta mensagem. */
  files?: ChatFileInfo[];
  /** O que a memória aprendeu ou esqueceu com a pergunta desta resposta. */
  memoryNote?: MemoryNote;
  /** Os passos da resposta (o texto, cada ferramenta e o resultado), como no Claude Code. */
  steps?: ChatStep[];
}

/** A resposta a uma mensagem do chat. */
export interface AskResult {
  reply: string;
  conversationId: string;
  docsUsed?: { id: string; title: string }[];
  memoryNote?: MemoryNote;
  files?: ChatFileInfo[];
  /** O que a equipa fez (aparece por baixo da resposta). */
  actions?: string[];
  /** Ele carregou em Parar a meio. */
  stopped?: boolean;
  /** A mensagem entrou na volta que já corria (o id dela): a resposta vem com a dessa volta. */
  received?: string;
  /** Houve mensagens a meio: a resposta não é só esta, a página volta a ler a conversa. */
  more?: boolean;
}

/** "Para", "stop": a mensagem a meio que é só isto carrega no Parar. */
const STOP_MESSAGE =
  /^\s*(para|pára|parar|stop|cancela|cancelar|chega|alto)[\s!.]*$/iu;

/** Quantas rondas extra uma volta faz para responder ao que ele escreveu a meio. */
const MAX_FOLLOW_UPS = 3;

/** A mesma mensagem a meio repetida dentro disto conta uma vez. */
const REPEAT_MS = 2 * 60_000;

/** Ao arrancar, as conversas com pergunta sem resposta há menos disto recebem a nota. */
const INTERRUPTED_WINDOW_MS = 2 * 60 * 60_000;

/** Como vai a resposta de uma conversa (a página mostra "na fila" ou o que se faz). */
export type TurnStatus =
  | { running: false }
  | {
      running: true;
      startedAt: Date;
      queued: boolean;
      position: number | null;
      busyWith: string[];
      actions: string[];
      stopping: boolean;
      /** O que ele escreveu a meio e quem da equipa já leu. */
      messages: { id: string; seenBy: string[] }[];
      /** Os passos que mudaram desde o `since` da página (ela junta-os pelos ids). */
      live: { rev: number; steps: ChatStep[] };
      /** O modo das permissões desta conversa. */
      mode: 'ask' | 'auto';
    };

/** O nome de um ficheiro como o browser o mandou (o multer lê-o em latin1). */
const uploadName = (file: UploadedChatFile) =>
  Buffer.from(file.originalname, 'latin1').toString('utf8');

// Quantas falas anteriores vão como contexto para o modelo (pelo menos; a janela anda
// de 10 em 10, ver windowStart). O histórico completo fica na base de dados; isto é só a
// janela que a conversa arrasta consigo, e com teto de tamanho (boundHistory).
const CONTEXT_MESSAGES = 20;

/** Como o histórico marca o que a equipa fez numa resposta (não é para o modelo repetir). */
const ACTIONS_NOTE =
  '[Nota interna do histórico, nunca a escrevas numa resposta — a equipa fez:';

/** Tira de uma resposta as notas do histórico que o modelo tenha copiado. */
export const stripActionsNote = (text: string) =>
  text
    .replace(
      /\n*\[(?:Para esta resposta a equipa fez|Nota interna do histórico)[^\]]*\]\s*/g,
      '',
    )
    .trim();

const DEFAULT_TITLE = 'Nova conversa';

/** Onde vai uma mensagem: uma conversa escolhida, uma nova, ou (omissão) a mais recente. */
export interface ConversationTarget {
  conversationId?: string;
  newConversation?: boolean;
}

/** O título de uma conversa nova: o começo da primeira mensagem, cortado numa palavra. */
function titleFrom(message: string): string {
  const text = message.replace(/\s+/g, ' ').trim();
  if (text.length <= 60) return text || DEFAULT_TITLE;
  const cut = text.slice(0, 60);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 30 ? cut.lastIndexOf(' ') : 60)}…`;
}

/**
 * O assistente propriamente dito: o agente principal, as suas ferramentas e o
 * histórico da conversa. A página do assistente é a porta de entrada.
 *
 * Tudo é de cada utilizador: a conversa, a chave de IA que paga as chamadas, as
 * contas e regras que as ferramentas veem, e as instruções dos subagentes.
 */
/** O pedido de um agendamento: ninguém está a acompanhar, e o aviso vai numa linha "AVISO:". */
const scheduledRequest = (schedule: AgentSchedule) =>
  [
    `[Agendamento "${schedule.title}" · ${describeWhen(schedule)} · criado por ${schedule.createdBy === 'user' ? 'ele' : schedule.createdBy}]`,
    schedule.userMessage
      ? 'Ele acabou de escrever este comentário: são palavras dele, como no chat. O que ele pede ou aprova aqui vale (uma resposta a uma pergunta tua, como "A", é a escolha dele); responde-lhe na tarefa, onde ele lê.'
      : 'Estás a correr sozinho: ele não está a acompanhar e não pode responder agora. Segue os documentos — o "Quando corro sem ti", se existir, diz o que podes fazer sem ele (sem ele, faz só o que não muda nada); o que precisar dele fica para depois e diz-lho no aviso.',
    schedule.linkType && schedule.targetId
      ? `Ligado a: ${schedule.targetLabel ?? schedule.targetId} (${schedule.linkType} ${schedule.targetId}).`
      : null,
    '',
    'O que fazer:',
    schedule.instruction,
    '',
    'No fim, responde com um resumo curto do que fizeste e do que viste. Se houver algo que ele precise de saber ou decidir, acaba com uma linha a começar por "AVISO:" e o essencial numa ou duas frases; sem novidades, não ponhas essa linha.',
  ]
    .filter((line) => line !== null)
    .join('\n');

/** Os documentos usados numa volta, para guardar com a resposta. */
const docsList = (docs: Map<string, string> | undefined) =>
  docs?.size
    ? [...docs.entries()].map(([id, title]) => ({ id, title }))
    : undefined;

/** O terminal: só os documentos e o TREK a ler (o resto fica para o Jarvis). */
const TERMINAL_AGENT = 'terminal';
const TERMINAL_TOOLS = [
  'docs_search',
  'docs_read',
  'docs_projects',
  'docs_propose',
  'trek_overview',
];
const TERMINAL_SESSION_MS = 12 * 60 * 60_000;
const TERMINAL_PROMPT = `És o assistente do MyHomeLab, o painel do home lab do utilizador, a falar com ele no terminal. Respondes em português europeu, direto e conversacional.

COMO TRABALHAS
- Os documentos do MyHomeLab mandam. Antes de responderes sobre a casa, os servidores, as apps, a saúde ou as viagens, procura-os (docs_search) e lê os que o pedido toca (docs_read); segue-os à letra e diz qual usaste.
- Não mudas nada no MyHomeLab nem nas apps. Se uma regra estiver errada ou faltar, propõe a mudança com docs_propose (ele aprova na página Documentos, e a versão anterior fica guardada).
- O TREK: as ferramentas dele chegam diretamente (mcp__trek__<nome>), só as que leem.
- Não tens terminal, ficheiros nem web: só estas ferramentas. Se o pedido precisar de mais (mexer num servidor, numa app, num email), diz que é com o Jarvis no site.`;

@Injectable()
export class AssistantService implements OnModuleInit {
  private readonly logger = new Logger(AssistantService.name);

  /**
   * As voltas do chat só existem em memória: as que corriam quando o MyHomeLab parou
   * ficavam com a pergunta sem resposta e a página à espera. Ao arrancar, uma conversa
   * recente cuja última mensagem é dele recebe a nota do que aconteceu.
   */
  async onModuleInit() {
    const since = new Date(Date.now() - INTERRUPTED_WINDOW_MS);
    const recent = await this.prisma.conversation
      .findMany({
        where: { lastMessageAt: { gte: since } },
        select: { id: true, userId: true },
      })
      .catch(() => []);
    for (const conversation of recent) {
      const last = await this.prisma.chatMessage.findFirst({
        where: { conversationId: conversation.id },
        orderBy: { createdAt: 'desc' },
      });
      if (last?.role !== ChatRole.USER) continue;
      await this.prisma.chatMessage
        .create({
          data: {
            userId: conversation.userId,
            conversationId: conversation.id,
            role: ChatRole.ASSISTANT,
            content:
              '⏹️ O MyHomeLab reiniciou a meio desta resposta e ela perdeu-se. O que a equipa já tinha feito no servidor ficou feito; escreve "continua" e o Jarvis retoma daí.',
          },
        })
        .catch(() => undefined);
    }
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly connectedAccountRepository: PrismaConnectedAccountRepository,
    private readonly emailRuleRepository: PrismaEmailRuleRepository,
    private readonly agentSettingRepository: PrismaAgentSettingRepository,
    private readonly agentRepository: PrismaAgentRepository,
    private readonly activity: AgentActivityService,
    private readonly promptProposals: AgentPromptProposalService,
    private readonly serverConnections: ServerConnectionService,
    private readonly serverCommands: ServerCommandService,
    private readonly serviceMonitors: ServiceMonitorService,
    private readonly diskHealth: DiskHealthService,
    private readonly diskAlerts: DiskAlertService,
    private readonly notifications: NotificationService,
    private readonly backups: BackupService,
    private readonly aiCredentials: AiCredentialService,
    private readonly sleep: HealthService,
    private readonly heartRate: HeartRateService,
    private readonly skinTemperature: SkinTemperatureService,
    private readonly bloodOxygen: BloodOxygenService,
    private readonly stress: StressService,
    private readonly steps: StepsService,
    private readonly exercise: ExerciseService,
    private readonly weight: WeightService,
    private readonly water: WaterService,
    private readonly labs: LabsService,
    private readonly records: HealthRecordsService,
    private readonly nutrition: NutritionService,
    private readonly body: BodyService,
    private readonly wellbeing: WellbeingService,
    private readonly medical: MedicalService,
    private readonly intakes: IntakesService,
    private readonly emailProposals: EmailRuleProposalService,
    private readonly docs: DocsService,
    private readonly updates: AppUpdateService,
    private readonly schedules: AgentScheduleService,
    private readonly workflows: WorkflowService,
    private readonly structure: StructureService,
    private readonly projects: ProjectsService,
    private readonly board: BoardService,
    private readonly todos: TodoService,
    private readonly calendar: CalendarService,
    private readonly agentAccess: AgentAccessService,
    private readonly aiUsage: AiUsageService,
    private readonly chatFiles: ChatFileService,
    private readonly drive: DriveService,
    private readonly approvals: ChatApprovalService,
    private readonly cronJobs: CronJobService,
    private readonly memory: UserMemoryService,
  ) {}

  private buildContext(
    user: JwtPayload,
    ai: AiClient,
    turnId: string,
    deniedPermissions: string[],
    team: Agent[],
    source = 'chat',
  ): AgentContext {
    // Lidas uma vez por volta, quando a primeira ferramenta de uma app as pede.
    let targets: Promise<AccessTarget[]> | null = null;
    let mcpServers: Promise<McpServer[]> | null = null;
    return {
      docsUsed: new Map(),
      actionsDone: [],
      appAccess: () => (targets ??= this.agentAccess.targets(user.id)),
      mcpServers: () =>
        (mcpServers ??= this.prisma.mcpServer.findMany({
          where: { userId: user.id, enabled: true },
        })),
      recordUsage: (agentKey, usage) =>
        void this.aiUsage.record(user.id, agentKey, source, usage),
      userId: user.id,
      isAdmin: user.role === 'ADMIN',
      source,
      deniedPermissions,
      ai,
      connectedAccountRepository: this.connectedAccountRepository,
      emailRuleRepository: this.emailRuleRepository,
      agentRepository: this.agentRepository,
      team,
      activity: this.activity,
      promptProposals: this.promptProposals,
      emailProposals: this.emailProposals,
      serverConnections: this.serverConnections,
      serverCommands: this.serverCommands,
      serviceMonitors: this.serviceMonitors,
      diskHealth: this.diskHealth,
      diskAlerts: this.diskAlerts,
      notifications: this.notifications,
      backups: this.backups,
      docs: this.docs,
      projects: this.projects,
      updates: this.updates,
      schedules: this.schedules,
      workflows: this.workflows,
      structure: this.structure,
      board: this.board,
      todos: this.todos,
      calendar: this.calendar,
      chatFiles: this.chatFiles,
      drive: this.drive,
      approvals: this.approvals,
      cronJobs: this.cronJobs,
      health: {
        sleep: this.sleep,
        heart: this.heartRate,
        skin: this.skinTemperature,
        oxygen: this.bloodOxygen,
        stress: this.stress,
        steps: this.steps,
        exercise: this.exercise,
        weight: this.weight,
        water: this.water,
        labs: this.labs,
        records: this.records,
        nutrition: this.nutrition,
        body: this.body,
        wellbeing: this.wellbeing,
        medical: this.medical,
        intakes: this.intakes,
      },
      turnId,
    };
  }

  // ── Conversas ───────────────────────────────────────────────────────────

  /** As conversas, da mais recente para a mais antiga (a barra lateral), até `take`. */
  async conversations(userId: string, take = 200) {
    const rows = await this.prisma.conversation.findMany({
      where: { userId },
      orderBy: { lastMessageAt: 'desc' },
      take,
      select: {
        id: true,
        title: true,
        createdAt: true,
        lastMessageAt: true,
        structureHouseId: true,
        boardTask: {
          select: {
            id: true,
            number: true,
            project: { select: { identifier: true } },
          },
        },
      },
    });
    return rows.map(({ boardTask, ...conversation }) => ({
      ...conversation,
      taskId: boardTask?.id ?? null,
      taskKey: boardTask
        ? `${boardTask.project.identifier}-${boardTask.number}`
        : null,
    }));
  }

  /** A conversa de uma tarefa ("Falar com o Jarvis"): a que já existe, ou uma nova. */
  async taskConversation(userId: string, taskId: string) {
    const task = await this.board.task(userId, taskId);
    const existing = await this.prisma.conversation.findUnique({
      where: { boardTaskId: taskId },
      select: { id: true, userId: true },
    });
    if (existing?.userId === userId) return { id: existing.id };
    // upsert: dois cliques seguidos em "Falar com o Jarvis" não chocam no boardTaskId único.
    const created = await this.prisma.conversation.upsert({
      where: { boardTaskId: taskId },
      update: {},
      create: {
        userId,
        boardTaskId: taskId,
        title: `${task.key} · ${task.title}`.slice(0, 120),
      },
      select: { id: true, userId: true },
    });
    if (created.userId !== userId) {
      throw new NotFoundException('Esta tarefa já não existe.');
    }
    return { id: created.id };
  }

  /** O chat do diagrama de uma casa (Casa e lab → Estrutura): o que já existe, ou um novo. */
  async structureConversation(userId: string, houseId: string) {
    const house = await this.prisma.house.findFirst({
      where: { id: houseId, userId },
      select: { name: true },
    });
    if (!house) throw new NotFoundException('Casa não encontrada');
    // upsert: dois cliques seguidos na bolha não chocam no structureHouseId único.
    const conversation = await this.prisma.conversation.upsert({
      where: { structureHouseId: houseId },
      update: {},
      create: {
        userId,
        structureHouseId: houseId,
        title: `Estrutura · ${house.name}`.slice(0, 120),
      },
      select: { id: true, title: true },
    });
    return conversation;
  }

  /** A nota do chat do diagrama: o Jarvis fica a saber que é para mudar o diagrama desta casa. */
  private async structureNotice(userId: string, houseId: string) {
    const house = await this.prisma.house.findFirst({
      where: { id: houseId, userId },
      select: { id: true, name: true },
    });
    if (!house) return '';
    return `Esta conversa é o chat do diagrama da casa «${house.name}» (houseId ${house.id}), aberto na página Estrutura: ele está a ver o diagrama ao lado e o que pede é para o mudar. Lê-o com structure_get, grava as mudanças com structure_save (o diagrama todo) e só refaz com structure_generate se ele pedir para refazer. Segue o documento de regras do diagrama e, se ele pedir uma regra nova para o futuro, acrescenta-a lá. Responde curto: o que mudaste.`;
  }

  async conversationMessages(
    userId: string,
    conversationId: string,
    limit = 200,
  ): Promise<ChatEntry[]> {
    await this.findConversation(userId, conversationId);
    return this.messagesOf(conversationId, limit);
  }

  async renameConversation(userId: string, id: string, title: string) {
    await this.findConversation(userId, id);
    return this.prisma.conversation.update({
      where: { id },
      data: { title: title.trim().slice(0, 120) || DEFAULT_TITLE },
      select: { id: true, title: true, createdAt: true, lastMessageAt: true },
    });
  }

  async deleteConversation(userId: string, id: string): Promise<void> {
    await this.findConversation(userId, id);
    // Uma resposta a meio pára: senão continuava, voltava a criar a pasta da sessão e
    // acabava num erro ao gravar numa conversa que já não existe.
    stopTurn(userId, id);
    await this.prisma.conversation.delete({ where: { id } });
    // A sessão do Claude Code desta conversa vai com ela.
    await dropSession(id);
  }

  /** A resposta de um disparo com "para o chat": uma conversa nova com a data no título. */
  async postScheduledReply(schedule: AgentSchedule, reply: string) {
    const day = new Date().toLocaleDateString('pt-PT', {
      timeZone: 'Europe/Lisbon',
      day: '2-digit',
      month: '2-digit',
    });
    const conversation = await this.createConversation(
      schedule.userId,
      `${schedule.title} · ${day}`,
    );
    await this.prisma.chatMessage.create({
      data: {
        userId: schedule.userId,
        conversationId: conversation.id,
        role: ChatRole.ASSISTANT,
        // Na conversa seguinte o Jarvis lê isto como dele: a primeira linha diz que foi
        // um disparo a correr sozinho, não uma volta com ele.
        content: `_Disparo «${schedule.title}» — correu sozinho, sem ti._

${reply.trim()}`,
      },
    });
    return conversation;
  }

  /** Uma conversa nova, com o título tirado da primeira mensagem (a página do chat). */
  async startConversation(userId: string, firstMessage: string) {
    const conversation = await this.createConversation(
      userId,
      titleFrom(firstMessage),
    );
    return { id: conversation.id, title: conversation.title };
  }

  /** Uma conversa nova, já com o título. */
  async createConversation(userId: string, title: string) {
    return this.prisma.conversation.create({
      data: { userId, title: title.trim().slice(0, 120) || DEFAULT_TITLE },
    });
  }

  private async findConversation(userId: string, id: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id, userId },
    });
    if (!conversation) throw new NotFoundException('Conversa não encontrada');
    return conversation;
  }

  /** A conversa onde vai a mensagem: a pedida, uma nova ou a mais recente. */
  private async resolveConversation(
    userId: string,
    message: string,
    target: ConversationTarget,
  ) {
    if (target.conversationId) {
      return this.findConversation(userId, target.conversationId);
    }
    // A "mais recente" nunca é a conversa de uma tarefa do quadro: essa só recebe o que
    // vem com o id dela (falar ali responde à tarefa).
    const latest = target.newConversation
      ? null
      : await this.prisma.conversation.findFirst({
          where: { userId, boardTaskId: null, structureHouseId: null },
          orderBy: { lastMessageAt: 'desc' },
        });
    return latest ?? this.createConversation(userId, titleFrom(message));
  }

  private async messagesOf(
    conversationId: string,
    limit: number,
  ): Promise<ChatEntry[]> {
    const rows = await this.prisma.chatMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        files: {
          select: {
            id: true,
            name: true,
            mimeType: true,
            size: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    return rows.reverse().map((row) => ({
      id: row.id,
      role: row.role === ChatRole.USER ? 'user' : 'assistant',
      content: row.content,
      createdAt: row.createdAt,
      docsUsed:
        (row.docsUsed as { id: string; title: string }[] | null) ?? undefined,
      actions: (row.actions as string[] | null) ?? undefined,
      memoryNote: (row.memoryNote as MemoryNote | null) ?? undefined,
      steps: (row.steps as ChatStep[] | null) ?? undefined,
      ...(row.files.length ? { files: row.files } : {}),
    }));
  }

  /** As últimas mensagens da conversa mais recente, fora as das tarefas (a pré-visualização do estilo). */
  private async history(userId: string, limit: number): Promise<ChatEntry[]> {
    const latest = await this.prisma.conversation.findFirst({
      where: { userId, boardTaskId: null, structureHouseId: null },
      orderBy: { lastMessageAt: 'desc' },
    });
    if (!latest) return [];
    return this.messagesOf(latest.id, limit);
  }

  /** Um ficheiro que ele mandou no chat (para o abrir na página). */
  chatFile(userId: string, id: string) {
    return this.chatFiles.get(userId, id);
  }

  /**
   * Uma mensagem dele no chat. O mesmo envio repetido (a mesma `requestId`: um duplo
   * clique, um reenvio do browser) não corre duas vezes — recebe a mesma resposta.
   */
  ask(
    user: JwtPayload,
    message: string,
    target: ConversationTarget = {},
    uploads: UploadedChatFile[] = [],
    requestId?: string,
  ): Promise<AskResult> {
    const repeated = repeatedRequest(user.id, requestId);
    if (repeated) return repeated as Promise<AskResult>;
    const result = this.answerTurn(user, message, target, uploads, requestId);
    if (requestId) rememberRequest(user.id, requestId, result);
    return result;
  }

  /** O "Parar": cancela a resposta que está a correr nesta conversa (e os subagentes). */
  stop(userId: string, conversationId: string): { stopped: boolean } {
    return { stopped: stopTurn(userId, conversationId) };
  }

  /**
   * Como vai a resposta desta conversa (a página pergunta enquanto espera): na fila do
   * Claude Code (e atrás de quê) ou a trabalhar, com as últimas ações da equipa.
   */
  async turnStatus(
    userId: string,
    conversationId: string,
    since = 0,
  ): Promise<TurnStatus> {
    const turn = runningTurn(conversationId);
    if (!turn || turn.userId !== userId) return { running: false };
    const queued = (turn.queuePosition ?? 0) > 0;
    const mode = await this.approvals.modeOf(conversationId);
    return {
      running: true,
      startedAt: turn.startedAt,
      queued,
      position: queued ? turn.queuePosition : null,
      busyWith: queued ? turnState(userId).busyWith : [],
      actions: turn.actions.slice(-5),
      stopping: turn.controller.signal.aborted,
      messages: turn.inbox.map((entry) => ({
        id: entry.id,
        seenBy: [...entry.seenBy],
      })),
      live: turn.live.since(since),
      mode,
    };
  }

  /** As mensagens que vão como contexto: uma janela que só anda de 10 em 10 (a cache). */
  private async contextMessages(conversationId: string): Promise<ChatEntry[]> {
    const count = await this.prisma.chatMessage.count({
      where: { conversationId },
    });
    const size = count - windowStart(count, CONTEXT_MESSAGES);
    return size > 0 ? this.messagesOf(conversationId, size) : [];
  }

  private async answerTurn(
    user: JwtPayload,
    message: string,
    target: ConversationTarget,
    uploads: UploadedChatFile[],
    requestId?: string,
  ): Promise<AskResult> {
    // A hora da pergunta: gravadas juntas no fim, a pergunta e a resposta ficariam com
    // a mesma hora, e a ordem entre as duas deixava de ser certa.
    const askedAt = new Date();
    // Sem chave não há assistente — não existe chave geral no servidor. O código
    // deixa o frontend mostrar o caminho para Assistente → Definições → IA.
    const ai = await this.aiCredentials.requireClient(user.id);
    this.chatFiles.validate(uploads);
    if (!message.trim() && !uploads.length) {
      throw new BadRequestException(
        'Escreve uma mensagem ou junta um ficheiro.',
      );
    }

    const thread = await this.resolveConversation(
      user.id,
      message.trim() || uploads.map(uploadName).join(', '),
      target,
    );
    // Uma volta de cada vez por conversa: duas equipas a responder por cima uma da outra
    // baralhavam o histórico e as aprovações.
    const turn = beginTurn(user.id, thread.id, requestId);
    if (!turn) {
      // A equipa está a trabalhar nesta conversa: o texto entra na volta que corre (os
      // agentes leem-no no passo seguinte). Ficheiros a meio ainda não: esperam.
      const busy = runningTurn(thread.id);
      if (
        busy &&
        busy.userId === user.id &&
        message.trim() &&
        !uploads.length
      ) {
        return this.addToTurn(user.id, busy, message.trim());
      }
      throw new ConflictException({
        code: 'CHAT_BUSY',
        message:
          'O Jarvis ainda está a responder nesta conversa. Espera pela resposta ou carrega em Parar.',
      });
    }
    return this.withFollowUps(user, ai, thread, turn, () =>
      this.runTurn(user, ai, thread, message, uploads, askedAt, turn),
    );
  }

  /**
   * Ele aprovou um cartão no botão: o Jarvis continua sozinho (diz o que ficou feito e
   * avança para o passo seguinte do plano), sem ele ter de escrever "e agora?". Com a
   * equipa a trabalhar nesta conversa, a notícia entra na volta que corre.
   */
  async continueAfterCard(
    user: JwtPayload,
    conversationId: string,
    approvalId: string,
    requestId?: string,
  ): Promise<AskResult> {
    const repeated = repeatedRequest(user.id, requestId);
    if (repeated) return repeated as Promise<AskResult>;
    const run = (async () => {
      const ai = await this.aiCredentials.requireClient(user.id);
      const thread = await this.findConversation(user.id, conversationId);
      // A ferramenta estava à espera deste sim: a resposta que corre já continuou com ele.
      if (this.approvals.wasAwaited(approvalId)) {
        return { reply: '', conversationId: thread.id };
      }
      const card = await this.approvals.describeDecided(
        user.id,
        conversationId,
        approvalId,
      );
      if (!card) {
        throw new BadRequestException(
          'Este cartão não foi aprovado agora nesta conversa.',
        );
      }
      const turn = beginTurn(user.id, thread.id, requestId);
      if (!turn) {
        const busy = runningTurn(thread.id);
        if (!busy || busy.userId !== user.id) {
          throw new ConflictException({
            code: 'CHAT_BUSY',
            message: 'O Jarvis ainda está a responder nesta conversa.',
          });
        }
        const text = `[Aprovei no cartão: ${card}]`;
        const native = busy.input.send(text);
        busy.inbox.push({
          id: `card-${approvalId}`,
          text,
          at: new Date(),
          seenBy: [],
          seenByTop: false,
          handled: native,
          native,
        });
        return { reply: '', conversationId: thread.id };
      }
      const prompt = `[Aprovei no cartão: ${card}]
Continua sozinho: diz-me em poucas linhas o que ficou feito (ou porque falhou) e, se o plano tem mais passos, avança para o seguinte (com o cartão dele, se escrever). Se acabou, diz que acabou e o que falta de mim, se faltar.`;
      return this.withFollowUps(user, ai, thread, turn, () =>
        this.runTurn(user, ai, thread, '', [], new Date(), turn, prompt),
      );
    })();
    if (requestId) rememberRequest(user.id, requestId, run);
    return run;
  }

  /**
   * Corre a volta e, depois, o que ele escreveu a meio: o que o Jarvis leu já teve
   * resposta; o que chegou depois do último passo dele tem uma ronda a seguir, na mesma
   * volta (até MAX_FOLLOW_UPS).
   */
  private async withFollowUps(
    user: JwtPayload,
    ai: AiClient,
    thread: {
      id: string;
      boardTaskId: string | null;
      structureHouseId: string | null;
    },
    turn: ChatTurn,
    first: () => Promise<AskResult>,
  ): Promise<AskResult> {
    try {
      let result = await first();
      for (let round = 0; round < MAX_FOLLOW_UPS; round++) {
        for (const entry of turn.inbox) {
          if (entry.seenByTop) entry.handled = true;
          // Foi pelo stdin mas o Jarvis acabou sem a ler (chegou no último instante): ronda.
          else if (entry.native) entry.handled = false;
        }
        const unanswered = turn.inbox.filter((entry) => !entry.handled);
        if (!unanswered.length || turn.controller.signal.aborted) break;
        for (const entry of unanswered) {
          entry.handled = true;
          entry.native = false;
        }
        result = await this.runTurn(
          user,
          ai,
          thread,
          unanswered[unanswered.length - 1].text,
          [],
          new Date(),
          turn,
          `Escrevi-te isto enquanto a equipa trabalhava e ainda não me respondeste:
${unanswered.map((entry) => `«${entry.text}»`).join('\n')}
Responde-me agora a isto (o que a equipa já fez está na tua resposta anterior).`,
        );
      }
      return turn.inbox.length ? { ...result, more: true } : result;
    } finally {
      finishTurn(turn);
    }
  }

  /**
   * Uma mensagem dele enquanto a equipa trabalha: grava-se já (aparece no histórico) e
   * entra na volta que corre. "Para" sozinho carrega no Parar.
   */
  private async addToTurn(
    userId: string,
    turn: ChatTurn,
    message: string,
  ): Promise<AskResult> {
    // A mesma mensagem outra vez (ele achou que não tinha ido): não se grava nem se lê duas vezes.
    const repeated = turn.inbox.find(
      (entry) =>
        !entry.handled &&
        entry.text === message &&
        Date.now() - entry.at.getTime() < REPEAT_MS,
    );
    if (repeated) {
      return {
        reply: '',
        conversationId: turn.conversationId,
        received: repeated.id,
      };
    }
    const at = new Date();
    const [saved] = await this.prisma.$transaction([
      this.prisma.chatMessage.create({
        data: {
          userId,
          conversationId: turn.conversationId,
          role: ChatRole.USER,
          content: message,
          createdAt: at,
        },
      }),
      this.prisma.conversation.update({
        where: { id: turn.conversationId },
        data: { lastMessageAt: at },
      }),
    ]);
    if (trustIntent(message)) {
      await this.approvals
        .setMode(userId, turn.conversationId, 'auto')
        .catch(() => undefined);
    }
    if (STOP_MESSAGE.test(message)) {
      stopTurn(userId, turn.conversationId);
      return {
        reply: '',
        conversationId: turn.conversationId,
        received: saved.id,
        stopped: true,
      };
    }
    // Uma ferramenta está à espera do sim dele e ele respondeu "sim" (ou "não") aqui: o
    // cartão decide-se já, e a ferramenta continua — o Jarvis está parado nela.
    const decided = await this.approvals
      .decideWaiting(userId, turn.conversationId, message)
      .catch(() => 0);
    if (decided) {
      turn.inbox.push({
        id: saved.id,
        text: message,
        at,
        seenBy: ['Jarvis'],
        seenByTop: true,
        handled: true,
      });
      return {
        reply: '',
        conversationId: turn.conversationId,
        received: saved.id,
      };
    }
    // Pelo stdin do Claude Code do Jarvis: ele lê-a entre dois passos, como no terminal.
    const native = turn.input.send(message);
    turn.inbox.push({
      id: saved.id,
      text: message,
      at,
      seenBy: [],
      seenByTop: false,
      handled: native,
      native,
    });
    return {
      reply: '',
      conversationId: turn.conversationId,
      received: saved.id,
    };
  }

  private async runTurn(
    user: JwtPayload,
    ai: AiClient,
    thread: {
      id: string;
      boardTaskId: string | null;
      structureHouseId: string | null;
    },
    message: string,
    uploads: UploadedChatFile[],
    askedAt: Date,
    turn: ChatTurn,
    /**
     * Uma ronda sem mensagem nova dele para gravar: responder ao que escreveu a meio (já
     * gravado) ou continuar depois de um cartão aprovado. É o pedido que o Jarvis recebe.
     */
    followUp?: string,
  ): Promise<AskResult> {
    const previous = await this.contextMessages(thread.id);
    // A sessão do Claude Code desta conversa: com ela, o Jarvis continua-a (--resume) e
    // lembra-se do que leu e correu; sem ela (a primeira mensagem, ou perdida), começa uma
    // com o histórico em texto, como antes.
    // Uma sessão com muitas voltas não continua: começa outra (ver sessionToContinue).
    const storedSession: ChatSessionMeta = await readSession(thread.id).catch(
      () => ({}),
    );
    const sessionMeta = sessionToContinue(storedSession);
    if (storedSession.sessionId && !sessionMeta.sessionId) {
      const old = claudeTranscriptFile(thread.id, storedSession.sessionId);
      if (old) void rm(old, { force: true }).catch(() => undefined);
    }
    // A pergunta grava-se já: um pedido longo (o Jarvis a delegar) pode passar o tempo
    // de um proxy à frente do MyHomeLab, e a página volta a buscá-la ao histórico. Se a
    // equipa falhar, fica uma resposta a dizer porquê — nunca uma pergunta sem resposta.
    const [question] = followUp
      ? [null]
      : await this.prisma.$transaction([
          this.prisma.chatMessage.create({
            data: {
              userId: user.id,
              conversationId: thread.id,
              role: ChatRole.USER,
              content: message,
              createdAt: askedAt,
            },
          }),
          this.prisma.conversation.update({
            where: { id: thread.id },
            data: { lastMessageAt: askedAt },
          }),
        ]);
    const answer = (
      content: string,
      extra: {
        docsUsed?: ReturnType<typeof docsList>;
        actions?: string[];
        memoryNote?: MemoryNote | null;
      } = {},
    ) => {
      // Os passos desta resposta (o texto, as ferramentas e os resultados) ficam com ela.
      const steps = turn.live.takeForAnswer();
      return this.prisma.$transaction([
        this.prisma.chatMessage.create({
          data: {
            userId: user.id,
            conversationId: thread.id,
            role: ChatRole.ASSISTANT,
            content,
            createdAt: new Date(Math.max(Date.now(), askedAt.getTime() + 1)),
            ...(extra.docsUsed ? { docsUsed: extra.docsUsed } : {}),
            ...(extra.actions?.length ? { actions: extra.actions } : {}),
            ...(extra.memoryNote
              ? {
                  memoryNote:
                    extra.memoryNote as unknown as Prisma.InputJsonValue,
                }
              : {}),
            ...(steps.length
              ? { steps: steps as unknown as Prisma.InputJsonValue }
              : {}),
          },
        }),
        this.prisma.conversation.update({
          where: { id: thread.id },
          data: { lastMessageAt: new Date() },
        }),
      ]);
    };
    // A sessão fica a saber até onde já tem a conversa (a resposta que se gravou agora).
    const syncSession = (sessionId: string, at: Date) =>
      writeSession(thread.id, {
        sessionId,
        syncedAt: at.toISOString(),
        turns:
          sessionId === sessionMeta.sessionId
            ? (sessionMeta.turns ?? 0) + 1
            : 1,
      }).catch(() => undefined);

    // Daqui para baixo tudo o que falhe deixa uma resposta gravada (o porquê): a
    // pergunta já está no histórico e nunca fica sem resposta.
    let context: AgentContext | null = null;
    let learning: Promise<MemoryNote | null> = Promise.resolve(null);
    let replyText: string;
    try {
      // A conversa de uma tarefa: falar aqui responde à tarefa, e o Jarvis recebe-a.
      const taskNotice = thread.boardTaskId
        ? await this.board.chatContext(user.id, thread.boardTaskId)
        : '';
      const structureNotice = thread.structureHouseId
        ? await this.structureNotice(user.id, thread.structureHouseId)
        : '';
      if (thread.boardTaskId) {
        await this.board
          .answeredInChat(user.id, thread.boardTaskId)
          .catch(() => undefined);
      }

      // Os ficheiros desta mensagem vão inteiros (ou lidos) no pedido; os das mensagens
      // anteriores vão só pelo nome e id, e os agentes voltam a eles pelas chat_file_*.
      const files =
        uploads.length && question
          ? await this.chatFiles.save(user.id, thread.id, question.id, uploads)
          : [];
      // O histórico com teto (por mensagem e no total), sem as respostas falhadas.
      const fresh: MessageParam[] = boundHistory(
        previous.map((entry) => ({
          role: entry.role,
          content:
            entry.role === 'assistant' && entry.actions?.length
              ? `${entry.content}\n\n${ACTIONS_NOTE} ${entry.actions.join('; ')}]`
              : entry.files?.length
                ? `${entry.content}\n\n[Ficheiros desta mensagem (lê-os com chat_file_read, chat_file_query ou chat_file_ask): ${entry.files.map(fileLine).join('; ')}]`
                : replayedContent(entry.role, entry.content),
        })),
      );
      const request: MessageParam = {
        role: 'user',
        content: followUp
          ? followUp
          : files.length
            ? this.chatFiles.turnContent(files, message)
            : message,
      };
      fresh.push(request);
      // Com a sessão, vai só o que ela ainda não tem: o que entrou na conversa por fora
      // dela (uma nota de reinício, uma resposta que falhou) e o pedido desta volta.
      const syncedAt = sessionMeta.syncedAt
        ? new Date(sessionMeta.syncedAt)
        : null;
      const outside = syncedAt
        ? previous.filter(
            (entry) =>
              entry.createdAt > syncedAt &&
              !turn.inbox.some((sent) => sent.id === entry.id),
          )
        : [];
      const resumed: MessageParam[] = [
        ...(outside.length
          ? [
              {
                role: 'system',
                content: `Entretanto, fora desta sessão, a conversa teve isto:\n${outside
                  .map(
                    (entry) =>
                      `[${entry.role === 'user' ? 'Ele' : 'Resposta gravada'}] ${entry.content.slice(0, 2000)}`,
                  )
                  .join('\n')}`,
              } as unknown as MessageParam,
            ]
          : []),
        request,
      ];
      const resume = Boolean(sessionMeta.sessionId);
      const conversation = resume ? resumed : fresh;

      // Uma volta de conversa = uma mensagem dele e a resposta que se lhe segue.
      // As alterações de prompt que o agente proponha ficam presas a este id e não
      // podem ser aplicadas antes de haver uma volta nova — ou seja, antes de uma
      // pessoa ter escrito outra coisa qualquer.
      const turnId = randomUUID();
      const team = await this.team(user.id);
      const ceo = team.find((agent) => !agent.reportsToId)!;
      context = this.buildContext(
        user,
        ai,
        turnId,
        await this.agentSettingRepository.findDeniedPermissions(user.id),
        team,
      );
      context.conversationId = thread.id;
      context.sharedFiles = [];
      context.filesInTurn = files.length > 0;
      context.userMessage = message;
      context.turnMessages = turn.inbox;
      // O "Parar" e o que a página mostra enquanto espera (a fila, as ações).
      context.signal = turn.controller.signal;
      context.actionsDone = turn.actions;
      context.onQueuePosition = (position) => {
        turn.queuePosition = position;
      };
      // Como o Claude Code aberto: os passos ao vivo, as mensagens dele a meio pelo stdin,
      // a sessão contínua e o Jarvis a fazer ele próprio o trabalho de servidores e de rede.
      context.live = turn.live;
      context.liveInput = turn.input;
      context.flat = true;
      const cwd = sessionDir(thread.id);
      context.session = {
        id: sessionMeta.sessionId ?? randomUUID(),
        resume: Boolean(sessionMeta.sessionId),
        cwd,
      };

      // Estado que muda de volta para volta entra aqui, no fim das mensagens — e
      // nunca no system prompt, que tem de ficar byte a byte igual para a cache
      // valer. Vai com papel "system": no Claude Code vira "[Nota do sistema]".
      // A memória dele (o que se sabe de conversas anteriores) e, se ele pediu para lembrar
      // ou esquecer alguma coisa, o tratamento disso em paralelo com a resposta (o resto
      // aprende-se quando a conversa ficar parada). A memória corre fora da fila e no
      // modelo mais barato: a resposta nunca espera por ela.
      const memory = await this.memory.block(user.id).catch(() => '');
      // Depois de um cartão não há palavras dele novas: não há nada para aprender.
      learning = message.trim()
        ? this.memory.learnNow(user.id, {
            conversationId: thread.id,
            message,
            context: previous
              .filter(
                (entry) =>
                  !isFailedReply({ role: entry.role, content: entry.content }),
              )
              .slice(-4)
              .map((entry) => ({ role: entry.role, content: entry.content })),
          })
        : Promise.resolve(null);
      if (!followUp && trustIntent(message)) {
        await this.approvals
          .setMode(user.id, thread.id, 'auto')
          .catch(() => undefined);
      }
      const mode = await this.approvals.modeOf(thread.id);
      const notice = [
        mode === 'auto'
          ? 'Modo Auto (ele escolheu no chat): o que mudaria coisas corre logo, sem cartão (fica registado no chat). Segue o plano até ao fim sem pedir sim nem confirmar passos; para só se algo falhar ou for perigoso de forma que ele não previu (apagar dados, cortar a rede), e aí explica numa frase. Enviar e apagar emails, segredos, SQL e a equipa continuam a pedir o sim dele.'
          : 'Modo Perguntar: o que apaga ou não se desfaz pede o sim dele no sítio da ferramenta — a chamada fica à espera e devolve-te o que ele decidiu. Não peças o sim por texto antes de chamar: chama a ferramenta.',
        memory,
        taskNotice,
        structureNotice,
        describePendingProposals(context).trim(),
        await this.describePendingApprovals(user.id, thread.id),
        await this.describeWaitingUpdates(user.id),
      ]
        .filter(Boolean)
        .join('\n\n');
      if (notice) {
        const note = {
          role: 'system',
          content: notice,
        } as unknown as MessageParam;
        conversation.push(note);
        if (conversation !== fresh) fresh.push(note);
      }

      const running = context;
      try {
        ({ replyText } = await this.activity.track(
          user.id,
          ceo.key,
          'a responder',
          // O CEO corre como qualquer agente da equipa: as instruções, o modelo e
          // as ferramentas vêm da configuração dele, e a equipa entra como ferramentas.
          () => runTeamAgent(ceo, conversation, running),
          { from: 'user', text: message },
        ));
      } catch (error) {
        // A sessão já não existe no disco (apagada, outra máquina): começa outra com o
        // histórico em texto, uma vez.
        if (
          !(error instanceof ClaudeCodeError) ||
          error.code !== 'SESSION_LOST' ||
          !running.session?.resume
        ) {
          throw error;
        }
        running.session = { id: randomUUID(), resume: false, cwd };
        ({ replyText } = await this.activity.track(
          user.id,
          ceo.key,
          'a responder',
          () => runTeamAgent(ceo, fresh, running),
          { from: 'user', text: message },
        ));
      }
    } catch (error) {
      const actions = turn.actions.slice(0, 60);
      // Ele carregou em Parar: fica o que a equipa chegou a fazer, sem erro. A sessão fica
      // (como no Claude Code: parar não apaga o que ele já viu).
      if (turn.controller.signal.aborted) {
        const reply = actions.length
          ? '⏹️ Parei a meio, como pediste. O que a equipa chegou a fazer está por cima.'
          : '⏹️ Parei, como pediste.';
        const stopped = await answer(reply, { actions }).catch(() => null);
        if (stopped && context?.session) {
          await syncSession(context.session.id, stopped[0].createdAt);
        }
        return { reply, conversationId: thread.id, actions, stopped: true };
      }
      // A fila do Claude Code está cheia há demasiado tempo: diz com quê, sem erro.
      if (error instanceof TurnBusyError) {
        const reply = `⏳ ${error.message}`;
        await answer(reply).catch(() => undefined);
        return { reply, conversationId: thread.id };
      }
      // Chave revogada depois de gravada, conta sem crédito, limite de pedidos:
      // são da conta de quem fala, e chegam ao browser com um código traduzível.
      const failure: unknown = aiFailure(error) ?? error;
      const reason =
        failure instanceof HttpException
          ? ((failure.getResponse() as { message?: string }).message ??
            failure.message)
          : failure instanceof Error
            ? failure.message
            : String(failure);
      await answer(
        `⚠️ Não consegui responder: ${reason}\n\nVolta a perguntar quando quiseres.`,
        { actions },
      ).catch(() => undefined);
      throw failure;
    }

    // A nota do que a equipa fez é só para o histórico: se o modelo a imitar, sai da resposta.
    const reply =
      stripActionsNote(replyText) || 'Não consegui gerar uma resposta.';

    // A memória não atrasa a resposta: se já acabou, a nota vai com ela; senão grava-se
    // na mensagem quando acabar (e aparece quando a conversa voltar a carregar).
    const late = Symbol('late');
    const learned = await Promise.race([learning, Promise.resolve(late)]);
    const memoryNote = learned === late ? null : learned;

    const actions = turn.actions.slice(0, 60);
    const [saved] = await answer(reply, {
      docsUsed: docsList(context.docsUsed),
      actions,
      memoryNote,
    });
    if (context.session) await syncSession(context.session.id, saved.createdAt);
    if (learned === late) {
      void learning
        .then((note) => note && this.memory.saveNote(saved.id, note))
        .catch((error: unknown) =>
          this.logger.warn(
            `Memória da resposta ${saved.id}: ${error instanceof Error ? error.message : String(error)}`,
          ),
        );
    }
    // Os anexos que os agentes juntaram (ex.: os PDF de um email) ficam desta resposta.
    const sharedFiles = await this.chatFiles.attachToMessage(
      user.id,
      context.sharedFiles,
      saved.id,
    );

    return {
      reply,
      conversationId: thread.id,
      docsUsed: docsList(context.docsUsed),
      ...(actions.length ? { actions } : {}),
      ...(memoryNote ? { memoryNote } : {}),
      ...(sharedFiles.length ? { files: sharedFiles } : {}),
    };
  }

  /**
   * Pré-visualização do estilo: a última pergunta da conversa, respondida de novo
   * com o rascunho das instruções do Jarvis — sem as gravar e sem ferramentas. A
   * informação é a da resposta original; só a forma muda, que é o que se quer ver.
   */
  async previewStyle(
    user: JwtPayload,
    customPrompt: string | undefined,
  ): Promise<{ question: string; before: string; after: string }> {
    const ai = await this.aiCredentials.requireClient(user.id);

    const recent = await this.history(user.id, CONTEXT_MESSAGES);
    const answerIndex = recent
      .map((entry) => entry.role)
      .lastIndexOf('assistant');
    const question = answerIndex > 0 ? recent[answerIndex - 1] : null;
    if (!question || question.role !== 'user') {
      throw new BadRequestException(
        'Ainda não há nenhuma resposta na conversa para comparar. Fala com o Jarvis e volta aqui.',
      );
    }
    const before = recent[answerIndex].content;

    const ceo = (await this.team(user.id)).find((agent) => !agent.reportsToId)!;
    const systemPrompt = appendCustomPrompt(
      ceo.prompt ?? templatePrompt(ceo.template) ?? '',
      customPrompt,
    );
    const request =
      'Pré-visualização de estilo — não uses ferramentas nem acrescentes informação. ' +
      `O utilizador perguntou: "${question.content}"\n\n` +
      `A resposta, com os dados certos, foi:\n${before}\n\n` +
      'Escreve a resposta que darias agora, seguindo as tuas instruções, com exatamente a ' +
      'mesma informação. Responde só com essa resposta.';

    try {
      const { replyText } = await runAgent(
        ai,
        systemPrompt,
        [],
        [{ role: 'user', content: request }],
      );
      return { question: question.content, before, after: replyText };
    } catch (error) {
      throw aiFailure(error) ?? error;
    }
  }

  /** As atualizações à espera de uma resposta do utilizador ou de verificação (o Jarvis lembra-as). */
  private async describeWaitingUpdates(userId: string): Promise<string> {
    const updates = await this.updates.list(userId);
    const verifying = updates.filter((update) => update.status === 'VERIFYING');
    const waiting = updates.filter(
      (update) => update.status === 'WAITING' && update.question,
    );
    const toVerify = verifying.length
      ? 'Atualizações instaladas por verificar (o "feito quando" da especificação):\n' +
        verifying
          .map(
            (update) =>
              `  · ${update.id} — ${targetLabel(update)} ${update.fromVersion} → ${update.toVersion}`,
          )
          .join('\n') +
        '\nSe ainda não estiverem verificadas, pede ao agente que trata das atualizações (o que tem update_verify) para as verificar com update_verify.\n'
      : '';
    if (!waiting.length) return toVerify;
    return (
      toVerify +
      'Atualizações à espera de uma resposta do utilizador:\n' +
      waiting
        .map(
          (update) =>
            `  · ${update.id} — ${targetLabel(update)} ${update.fromVersion} → ${update.toVersion}` +
            (update.boardTaskKey ? ` (${update.boardTaskKey})` : '') +
            `: ${update.question}`,
        )
        .join('\n') +
      '\nSe ele responder a uma destas, passa a resposta ao agente que trata das atualizações (que a regista com update_set_status ou volta a preparar a atualização).'
    );
  }

  /** Os cartões do chat por decidir nesta conversa (enviar, mudar a equipa, instalar). */
  private async describePendingApprovals(
    userId: string,
    conversationId: string,
  ): Promise<string> {
    const pending = await this.approvals.describePending(
      userId,
      conversationId,
    );
    const recent = await this.approvals.describeRecent(userId, conversationId);
    return [
      pending
        ? `Cartões por decidir nesta conversa (só ele decide: no cartão, ou dizendo-te numa mensagem nova — aí usas approval_decide):
${pending}`
        : '',
      recent
        ? `Cartões desta conversa decididos na última hora (o que aconteceu de facto; se ele diz que já aprovou, vê aqui antes de adivinhar):
${recent}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  /**
   * Verificar uma atualização instalada (o agendador): o agente que tem
   * update_verify confere o "feito quando" da especificação, com prova. Corre
   * em segundo plano e só uma vez por atualização.
   */
  async verifyUpdate(userId: string, updateId: string): Promise<void> {
    const update = await this.updates.get(userId, updateId);
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, username: true, role: true },
    });
    const ai = await this.aiCredentials.requireClient(userId);
    const team = await this.team(userId);
    const agent = team.find(
      (member) => member.isActive && member.tools.includes('update_verify'),
    );
    await this.updates.markVerify(update.id);
    if (!agent) {
      await this.updates.verifyStalled(
        update.id,
        'nenhum agente ativo tem a ferramenta update_verify (Assistente → Equipa)',
      );
      return;
    }
    const context = this.buildContext(
      { id: user.id, username: user.username, role: user.role },
      ai,
      randomUUID(),
      await this.agentSettingRepository.findDeniedPermissions(userId),
      team,
      'verify',
    );
    const request = this.updates.verifyRequest(update);
    void this.activity
      .track(
        userId,
        agent.key,
        `a verificar a atualização ${update.toVersion}`,
        () =>
          runTeamAgent(agent, [{ role: 'user', content: request }], context),
        { from: 'user', text: request },
      )
      // Acabou sem fechar a verificação (ou com erro): não fica em Verifying a parar a fila.
      .then(() =>
        this.updates.verifyStalled(
          update.id,
          'o agente acabou sem gravar a verificação (update_verify)',
        ),
      )
      .catch((error: unknown) =>
        this.updates
          .verifyStalled(
            update.id,
            error instanceof Error ? error.message : String(error),
          )
          .catch(() => undefined),
      );
  }

  /**
   * Instalar uma atualização que está em Ready to update (o agendador, na janela):
   * o agente que tem update_run prepara, valida os pontos das regras, corre e
   * verifica. Espera pelo fim; se ficou por instalar, passa a Waiting for reply.
   */
  async installUpdate(userId: string, updateId: string): Promise<void> {
    const update = await this.updates.get(userId, updateId);
    await this.updates.markInstall(update.id);
    // Tudo o que pode falhar fica dentro do try: um erro aqui passa a Waiting for reply
    // (com o porquê nas notificações), em vez de ficar 20 h à espera calada.
    try {
      const user = await this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { id: true, username: true, role: true },
      });
      const ai = await this.aiCredentials.requireClient(userId);
      const team = await this.team(userId);
      const agent = team.find(
        (member) => member.isActive && member.tools.includes('update_run'),
      );
      if (!agent) {
        await this.updates.afterInstall(
          update.id,
          '',
          'nenhum agente ativo tem a ferramenta update_run (Assistente → Equipa)',
        );
        return;
      }
      const context = this.buildContext(
        { id: user.id, username: user.username, role: user.role },
        ai,
        randomUUID(),
        await this.agentSettingRepository.findDeniedPermissions(userId),
        team,
        'install',
      );
      const request = await this.updates.installRequest(update);
      // Enquanto o agente acompanha, uma corrida que falha fica à espera dele.
      watchedInstalls.add(update.id);
      const result = await this.activity.track(
        userId,
        agent.key,
        `a instalar a atualização ${update.toVersion}`,
        () =>
          runTeamAgent(agent, [{ role: 'user', content: request }], context),
        { from: 'user', text: request },
      );
      watchedInstalls.delete(update.id);
      await this.updates.afterInstall(update.id, result.replyText);
    } catch (error) {
      watchedInstalls.delete(update.id);
      await this.updates.afterInstall(
        update.id,
        '',
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  /**
   * O passo "Esperar pelo estudo" de um workflow pede o estudo de uma atualização: corre
   * como um disparo (o mesmo pedido, o mesmo agente com update_save_study), mas sem
   * criar nenhum. Espera pelo fim; o passo vê o resultado na atualização.
   */
  async studyUpdate(userId: string, updateId: string, label: string) {
    await this.runScheduled({
      id: `workflow-${updateId}`,
      userId,
      updateId,
      title: `Estudar ${label}`,
      agentKey: '',
      instruction: '',
      userMessage: null,
    } as AgentSchedule);
  }

  /**
   * Um agendamento a correr (o utilizador não está a acompanhar). O "rever mais tarde"
   * de uma atualização volta a estudá-la; os outros mandam a instrução ao agente.
   * Espera pelo fim e devolve a resposta e os tokens gastos.
   */
  async runScheduled(schedule: AgentSchedule): Promise<{
    reply: string;
    tokensIn: number;
    tokensOut: number;
    docsUsed?: { id: string; title: string }[];
  }> {
    const userId = schedule.userId;
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, username: true, role: true },
    });
    const ai = await this.aiCredentials
      .requireClient(userId)
      .catch(async (error: unknown) => {
        await this.failStudyStart(schedule.updateId, error);
        throw error;
      });
    const team = await this.team(userId);
    const usage = { input: 0, output: 0 };
    const context: AgentContext = {
      ...this.buildContext(
        { id: user.id, username: user.username, role: user.role },
        ai,
        randomUUID(),
        await this.agentSettingRepository.findDeniedPermissions(userId),
        team,
        // Um comentário dele numa tarefa: são palavras dele, escritas agora, como no chat.
        schedule.updateId
          ? 'study'
          : schedule.userMessage
            ? 'comment'
            : 'schedule',
      ),
      userMessage: schedule.userMessage ?? undefined,
      // "Pode instalar" ligado no disparo: as que estão em Ready to update instalam-se.
      installs: schedule.installs,
      scheduleIds: [
        schedule.id,
        ...(schedule.sourceId ? [schedule.sourceId] : []),
      ],
      onUsage: (used) => {
        usage.input += newInputTokens(used);
        usage.output += used.output;
      },
    };

    let agent: Agent | undefined;
    let request: string;
    let studyId: string | null = null;
    if (schedule.updateId) {
      // O "rever mais tarde" volta a pô-la em estudo; o "Estudar …" já a encontra lá.
      const waiting =
        (await this.updates.recheckNow(schedule.updateId)) ??
        (await this.updates.studyQueued(schedule.updateId));
      if (!waiting) {
        return {
          reply:
            'A atualização já não estava à espera de estudo nem em "Recheck later": não havia nada a estudar.',
          tokensIn: 0,
          tokensOut: 0,
        };
      }
      const update = await this.updates.requestStudy(userId, waiting.id);
      agent = team.find(
        (member) =>
          member.isActive && member.tools.includes('update_save_study'),
      );
      if (!agent) {
        const error = new Error(
          'Nenhum agente tem a ferramenta update_save_study: a atualização voltou ao estudo, mas ninguém a estuda.',
        );
        await this.failStudyStart(update.id, error);
        throw error;
      }
      request = await this.updates
        .studyBrief(update)
        .catch(async (error: unknown) => {
          await this.failStudyStart(update.id, error);
          throw error;
        });
      studyId = update.id;
      await this.updates.markStudy(update.id, true);
    } else {
      agent = team.find((member) => member.key === schedule.agentKey);
      if (!agent?.isActive) {
        throw new Error(
          `O agente "${schedule.agentKey}" ${agent ? 'está desligado' : 'já não existe'} (Assistente → Equipa).`,
        );
      }
      request = scheduledRequest(schedule);
    }

    // Um disparo também fala com ele (o resumo, o aviso): leva a memória, no fim como no
    // chat. Os estudos das atualizações não (o trabalho é técnico).
    const memory = studyId
      ? ''
      : await this.memory.block(userId).catch(() => '');
    const messages = [
      { role: 'user', content: request },
      ...(memory
        ? [{ role: 'system', content: memory } as unknown as MessageParam]
        : []),
    ] as MessageParam[];

    try {
      const result = await this.activity.track(
        userId,
        agent.key,
        `agendamento: ${schedule.title}`,
        () => runTeamAgent(agent, messages, context),
        { from: 'user', text: request },
      );
      if (studyId) await this.updates.afterStudy(studyId);
      return {
        reply: result.replyText.trim(),
        tokensIn: usage.input,
        tokensOut: usage.output,
        docsUsed: docsList(context.docsUsed),
      };
    } catch (error) {
      if (studyId) {
        await this.updates.afterStudy(
          studyId,
          error instanceof Error ? error.message : String(error),
        );
      }
      throw error;
    }
  }

  /**
   * Um passo "Agente" de um workflow em modo "só texto": uma chamada ao modelo rápido, sem
   * ferramentas nem o contexto da equipa (resumir, escrever, decidir sobre o que já veio).
   * Fica muito mais barato do que um agente com ferramentas.
   */
  async runWorkflowText(input: {
    userId: string;
    system: string;
    request: string;
    /** Cancelar a execução do workflow corta o pedido. */
    signal?: AbortSignal;
  }): Promise<{ reply: string; tokensIn: number; tokensOut: number }> {
    const ai = await this.aiCredentials.requireClient(input.userId);
    const response = await ai.messages.create({
      model: SUBAGENT_MODEL,
      output_config: { effort: 'low' },
      system: input.system,
      messages: [{ role: 'user', content: input.request }],
      signal: input.signal,
    });
    const reply = response.content
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('')
      .trim();
    const cacheRead = response.usage.cache_read_input_tokens ?? 0;
    const cacheWrite = response.usage.cache_creation_input_tokens ?? 0;
    const used = {
      input: response.usage.input_tokens + cacheRead + cacheWrite,
      output: response.usage.output_tokens,
      model: response.model,
      fresh: response.usage.input_tokens,
      cacheRead,
      cacheWrite,
    };
    void this.aiUsage.record(input.userId, 'workflow', 'workflow', used);
    return {
      reply,
      tokensIn: newInputTokens(used),
      tokensOut: response.usage.output_tokens,
    };
  }

  /**
   * Um passo "Agente" de um workflow: o agente escolhido recebe o pedido do passo (já com
   * o prompt, os documentos e os dados de trás) e corre sozinho, como num disparo.
   */
  async runWorkflowAgent(input: {
    userId: string;
    agentKey: string;
    title: string;
    request: string;
    /** Só estas ferramentas do agente (o encaixe "Ferramentas" do passo); vazio = todas. */
    tools?: string[];
    /** O modelo do passo ("OPUS" ou "SONNET"); vazio = o do agente. */
    model?: string;
    /** "Pode instalar": o update_run corre as atualizações em Estudo feito. */
    installs?: boolean;
    /** Cancelar a execução do workflow pára o agente. */
    signal?: AbortSignal;
  }): Promise<{
    reply: string;
    tokensIn: number;
    tokensOut: number;
    docsUsed?: { id: string; title: string }[];
  }> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: input.userId },
      select: { id: true, username: true, role: true },
    });
    const ai = await this.aiCredentials.requireClient(input.userId);
    const team = await this.team(input.userId);
    const member = team.find((entry) => entry.key === input.agentKey);
    if (!member?.isActive) {
      throw new Error(
        `O agente "${input.agentKey}" ${member ? 'está desligado' : 'já não existe'} (Assistente → Equipa).`,
      );
    }
    // O passo pode só tirar ferramentas ao agente, nunca dar-lhe outras.
    const allowed = input.tools?.length
      ? member.tools.filter((tool) => input.tools!.includes(tool))
      : member.tools;
    const model =
      input.model === 'OPUS' || input.model === 'SONNET'
        ? input.model
        : member.model;
    const agent = { ...member, tools: allowed, model };
    // Com as ferramentas limitadas não delega: um subagente teria as dele todas.
    const crew = input.tools?.length
      ? team.filter((entry) => entry.reportsToId !== member.id)
      : team;
    const usage = { input: 0, output: 0 };
    const context: AgentContext = {
      ...this.buildContext(
        { id: user.id, username: user.username, role: user.role },
        ai,
        randomUUID(),
        await this.agentSettingRepository.findDeniedPermissions(input.userId),
        crew,
        'workflow',
      ),
      installs: Boolean(input.installs),
      signal: input.signal,
      onUsage: (used) => {
        usage.input += newInputTokens(used);
        usage.output += used.output;
      },
    };
    const memory = await this.memory.block(input.userId).catch(() => '');
    const messages = [
      { role: 'user', content: input.request },
      ...(memory
        ? [{ role: 'system', content: memory } as unknown as MessageParam]
        : []),
    ] as MessageParam[];
    const result = await this.activity.track(
      input.userId,
      agent.key,
      `workflow: ${input.title}`,
      () => runTeamAgent(agent, messages, context),
      { from: 'user', text: input.request },
    );
    return {
      reply: result.replyText.trim(),
      tokensIn: usage.input,
      tokensOut: usage.output,
      docsUsed: docsList(context.docsUsed),
    };
  }

  /**
   * O "Estudar …" (ou o "rever mais tarde") falhou antes de o estudo começar (sem
   * agente, sem IA, o pedido falhou): conta como tentativa falhada e só volta daqui a
   * 3 horas. Sem isto ficava em Espera por estudo sem hora de início e voltava a
   * disparar de minuto a minuto.
   */
  private async failStudyStart(
    updateId: string | null,
    error: unknown,
  ): Promise<void> {
    if (!updateId) return;
    // Um "rever mais tarde" que chegou ao dia também volta a disparar: passa ao estudo.
    const queued = await (async () =>
      (await this.updates.recheckNow(updateId)) ??
      (await this.updates.studyQueued(updateId)))().catch(() => null);
    if (!queued) return;
    await this.updates
      .markStudy(
        updateId,
        false,
        `O estudo não arrancou: ${error instanceof Error ? error.message : String(error)}`,
      )
      .catch(() => undefined);
  }

  /**
   * Uma sessão do terminal (`npm run claude`): o utilizador do terminal
   * (MYHOMELAB_TERMINAL_USER, ou o primeiro administrador), a ponte MCP com as
   * ferramentas do terminal (os documentos e o TREK só a ler) por 12 horas, o MCP
   * do TREK diretamente (só as que leem) e as instruções com o índice dos
   * documentos e os obrigatórios gerais.
   */
  async terminalSession() {
    const wanted = process.env.MYHOMELAB_TERMINAL_USER?.trim();
    const user = await this.prisma.user.findFirstOrThrow({
      where: wanted ? { username: wanted } : { role: 'ADMIN' },
      orderBy: { createdAt: 'asc' },
      select: { id: true, username: true, role: true },
    });
    const ai = await this.aiCredentials.requireClient(user.id);
    const team = await this.team(user.id);
    const denied = await this.agentSettingRepository.findDeniedPermissions(
      user.id,
    );
    const context = {
      ...this.buildContext(user, ai, randomUUID(), denied, team, 'terminal'),
      agentKey: TERMINAL_AGENT,
    };
    const tools = guardTools(
      await buildToolbox(TERMINAL_TOOLS, context),
      denied,
      { agentKey: TERMINAL_AGENT, targets: context.appAccess },
    );
    const bridge = openBridge(tools, TERMINAL_SESSION_MS);
    const trek = await trekDirect(TERMINAL_TOOLS, context, TERMINAL_AGENT);
    const docs = await this.docs.agentContext(user.id);
    return {
      user: user.username,
      model: ai.models.main,
      mcpServers: { [BRIDGE_SERVER]: bridge.server, ...trek?.servers },
      allowedTools: [`${BRIDGE_PREFIX}*`, ...(trek?.allowedTools ?? [])],
      systemPrompt: `${TERMINAL_PROMPT}

${docsSection(docs)}`,
    };
  }

  private team(userId: string): Promise<Agent[]> {
    return ensureTeam(
      this.agentRepository,
      this.agentSettingRepository,
      userId,
    );
  }
}
