import type { TurnMessage } from '../chatTurns';
import type { StructureService } from 'src/structure/structure.service';
import type { LiveTranscript } from '../liveTranscript';
import type { LiveInput } from 'src/claude-code/liveInput';
import type { AiClient } from 'src/ai-credential/ai-client';
import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import { PrismaEmailRuleRepository } from 'src/email-rule/repositories/prisma/prisma-email-rule-repository';
import { PrismaAgentRepository } from 'src/agent/repositories/prisma/prisma-agent-repository';
import { Agent, McpServer } from 'src/generated/prisma/client/client';
import { AgentActivityService } from 'src/agent-activity/agent-activity.service';
import { AgentPromptProposalService } from 'src/agent/agent-prompt-proposal.service';
import { ServerConnectionService } from 'src/server-connection/server-connection.service';
import { ServerCommandService } from 'src/server-connection/server-command.service';
import { ServiceMonitorService } from 'src/service-monitor/service-monitor.service';
import { DiskHealthService } from 'src/disk-health/disk-health.service';
import { DiskAlertService } from 'src/disk-alert/disk-alert.service';
import { NotificationService } from 'src/notification/notification.service';
import { BackupService } from 'src/backup/backup.service';
import { HealthServices } from '../tools/healthTools';
import { EmailRuleProposalService } from 'src/email-rule-proposal/email-rule-proposal.service';
import { DocsService } from 'src/docs/docs.service';
import { ProjectsService } from 'src/docs/projects.service';
import { BoardService } from 'src/board/board.service';
import { AccessTarget } from 'src/agent/helpers/appAccess';
import type { ModelUsage } from 'src/ai-credential/ai-usage.service';
import { AppUpdateService } from 'src/app-update/app-update.service';
import { AgentScheduleService } from 'src/agent-schedule/agent-schedule.service';
import { WorkflowService } from 'src/workflow/workflow.service';
import { TodoService } from 'src/todo/todo.service';
import { CalendarService } from 'src/calendar/calendar.service';
import { ChatFileService } from 'src/chat-file/chat-file.service';
import { DriveService } from 'src/google-drive/drive.service';
import { ChatApprovalService } from 'src/chat-approval/chat-approval.service';
import { CronJobService } from 'src/cron-job/cron-job.service';

/**
 * O que qualquer agente precisa de ter à mão. Passa-se um objeto só em vez de uma lista
 * de argumentos que cresce sempre que um agente ganha uma capacidade nova.
 */
export interface AgentContext {
  /** Quem está a falar. As ferramentas só veem as contas e as regras desta pessoa. */
  userId: string;

  /** Testar URLs da rede de casa (check_service_status) é só para administradores. */
  isAdmin: boolean;

  /** O que o utilizador não deixa o Jarvis fazer ("health.write", …). */
  deniedPermissions: string[];

  /** Cliente com a chave de IA deste utilizador. */
  ai: AiClient;

  connectedAccountRepository: PrismaConnectedAccountRepository;
  emailRuleRepository: PrismaEmailRuleRepository;
  agentRepository: PrismaAgentRepository;

  /** A equipa de agentes do utilizador, lida uma vez por volta de conversa. */
  team: Agent[];

  activity: AgentActivityService;
  promptProposals: AgentPromptProposalService;

  /** As regras propostas do Gmail (análise, aceitar, recusar). */
  emailProposals: EmailRuleProposalService;

  /** Os servidores Proxmox deste utilizador (Apps ligadas → Proxmox). */
  serverConnections: ServerConnectionService;
  /** Os comandos por SSH (nível 2). */
  serverCommands: ServerCommandService;

  /** Os serviços vigiados e as notificações. */
  serviceMonitors: ServiceMonitorService;
  /** A saúde dos discos dos servidores Proxmox. */
  diskHealth: DiskHealthService;
  /** Os avisos de disco quase cheio dos CTs e VMs (cron job do servidor). */
  diskAlerts: DiskAlertService;
  notifications: NotificationService;
  /** Os backups automáticos das apps ligadas e os destinos. */
  backups: BackupService;

  /** Os documentos do utilizador (regras, checklists, notas, aprendizagens, guias). */
  docs: DocsService;
  /** Os projetos (a empresa, uma página…) a que se ligam documentos. */
  projects: ProjectsService;
  /** As atualizações das apps ligadas (estudo, checklist, aprovação). */
  updates: AppUpdateService;
  /** Os trabalhos agendados dos agentes (Projetos → Disparos). */
  schedules: AgentScheduleService;
  /** O diagrama da estrutura de cada casa (Casa e lab → Estrutura). */
  structure: StructureService;
  /** Os workflows (Workflows): o desenho, correr e as execuções. */
  workflows: WorkflowService;
  /** O quadro de tarefas (Projetos). */
  board: BoardService;
  /** As tarefas do utilizador (os afazeres, em Tarefas). */
  todos: TodoService;
  /** O Calendário do utilizador (calendários e eventos). */
  calendar: CalendarService;
  /** Os ficheiros que ele manda no chat (PDF, Word, Excel…). */
  chatFiles: ChatFileService;
  /** O Google Drive (a conta, as ligações a projetos e a regra de só mudar o que está ligado). */
  drive: DriveService;
  /** O que só acontece com o sim dele: enviar um email, mudar a equipa, instalar (os cartões do chat). */
  approvals: ChatApprovalService;
  /** Os cron jobs das apps (o das atualizações liga-se quando ele pede). */
  cronJobs: CronJobService;
  /** A conversa desta volta (as ferramentas chat_file_* veem os ficheiros dela). */
  conversationId?: string;
  /**
   * Os ficheiros que os agentes juntaram à resposta desta volta (ids de ChatFile). Uma
   * lista só para a volta inteira (os subagentes recebem cópias do contexto, não dela).
   */
  sharedFiles?: string[];
  /** Ele mandou ficheiros nesta mensagem: o Jarvis pensa mais para os analisar. */
  filesInTurn?: boolean;
  /** As apps e servidores com o que cada agente pode (a página da app → Agentes). */
  appAccess: () => Promise<AccessTarget[]>;
  /** Os MCP do MyHomeLab que não são de apps (Apps ligadas → MCP do MyHomeLab). */
  mcpServers?: () => Promise<McpServer[]>;

  /** Quem quer saber os tokens gastos (um agendamento); passa para os subagentes. */
  onUsage?: (usage: ModelUsage) => void;
  /** Os documentos que os agentes usaram nesta volta (os obrigatórios do pedido e os lidos). */
  docsUsed?: Map<string, string>;
  /**
   * O que a equipa fez nesta volta (agente: ação e o pormenor). Fica gravado com a
   * resposta e volta no histórico, para o Jarvis saber na volta seguinte o que já
   * foi lido ou feito (ele só vê o texto das respostas, não as ferramentas).
   */
  actionsDone?: string[];
  /** Fica no consumo da IA (por agente e origem: conversa, disparo, estudo…). */
  recordUsage?: (agentKey: string, usage: ModelUsage) => void;

  /** O "Parar" desta volta (ou o fim do chefe): o agente e os subagentes param com ele. */
  signal?: AbortSignal;
  /** A posição na fila do Claude Code, quando muda (o chat mostra "na fila"); 0 = a correr. */
  onQueuePosition?: (position: number) => void;
  /** As delegações (ask_*) que ainda pode haver nesta volta — partilhado pela cadeia toda. */
  delegations?: { left: number };

  /** Num disparo: ele e o modelo de onde nasceu (os documentos ligados leem-se sempre). */
  scheduleIds?: string[];
  /** O agente que está a correr (cada um recebe a sua cópia do contexto). */
  agentKey?: string;
  /** 0 = o agente de topo (o que fala com ele); um subagente recebe o pedido do chefe. */
  depth?: number;
  /** No chat, o que ele escreveu nesta volta, tal e qual (os subagentes também o veem). */
  userMessage?: string;
  /** No chat, o que ele escreve enquanto a equipa trabalha (cada agente lê no passo seguinte). */
  turnMessages?: TurnMessage[];

  /** O chat ao vivo: os passos de cada agente (texto, ferramentas, resultados) entram aqui. */
  live?: LiveTranscript;
  /** As mensagens dele a meio, pelo stdin do Claude Code do Jarvis (os subagentes leem a inbox). */
  liveInput?: LiveInput;
  /** A sessão contínua do Jarvis nesta conversa (o --resume do Claude Code). */
  session?: { id: string; resume: boolean; cwd: string };
  /**
   * O Jarvis faz ele próprio o trabalho de servidores e de rede (as ferramentas e as
   * regras da Infra e da Rede), em vez de o delegar: como o Claude Code aberto.
   */
  flat?: boolean;

  /**
   * De onde vem esta volta: "chat" (ele escreveu agora) ou um disparo (study,
   * install, verify, schedule). Só no chat é ele a falar.
   */
  source?: string;

  /**
   * "Pode instalar" ligado (num passo "Agente" de um workflow ou num disparo): as
   * ferramentas de instalar correm sem outro sim. Num workflow, o update_run corre também
   * as estudadas (Estudo feito); num disparo, só as de Ready to update.
   */
  installs?: boolean;

  /** Os dados de saúde importados do Huawei Health (só leitura). */
  health: HealthServices;

  /**
   * Identifica esta volta de conversa — uma mensagem do utilizador e a resposta que
   * lhe corresponde. É o que impede o agente de propor uma alteração de prompt
   * e aplicá-la a si próprio sem passar por ele: as duas coisas não podem
   * acontecer com o mesmo turnId.
   */
  turnId: string;
}
