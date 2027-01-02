import { PrismaService } from 'src/prisma/prisma.service';
import { AssistantService } from 'src/assistant/assistant.service';
import { NotificationService } from 'src/notification/notification.service';
import { EmailCronService } from 'src/email-rule-proposal/email-cron.service';
import { TodoService } from 'src/todo/todo.service';
import { CalendarService } from 'src/calendar/calendar.service';
import { BoardService } from 'src/board/board.service';
import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import { ConnectedAccountService } from 'src/connected-account/connected-account.service';
import { DiskHealthService } from 'src/disk-health/disk-health.service';
import { ServerConnectionService } from 'src/server-connection/server-connection.service';
import { AppUpdateService } from 'src/app-update/app-update.service';
import { UpdateWorkflowService } from 'src/app-update/update-workflow.service';
import { RunOutputs } from '../helpers/renderTemplate';
import {
  NodeResult,
  WorkflowGraph,
  WorkflowNode,
  WorkflowSettings,
} from '../workflow.types';

/** Onde um passo vai (o nó escreve; o erro de tempo máximo mostra-o). */
export interface StepProgress {
  at?: string;
}

/** O que o motor dá a cada nó quando o corre. */
export interface NodeContext {
  userId: string;
  runId: string;
  workflow: {
    id: string;
    name: string;
    prompt: string;
    agentKey: string | null;
    docIds: string[];
    settings: WorkflowSettings;
  };
  node: WorkflowNode;
  /** O desenho da execução (o "Juntar" vê os ramos que ligam a ele). */
  graph: WorkflowGraph;
  outputs: RunOutputs;
  /** Os nomes dos nós que já correram, por id (para o pedido ao agente). */
  names: Record<string, string>;
  triggerData: Record<string, unknown>;
  /** Abortado quando o passo passa do tempo máximo (os nós que o usam param a meio). */
  signal?: AbortSignal;
  progress?: StepProgress;
  deps: {
    prisma: PrismaService;
    assistant: AssistantService;
    notifications: NotificationService;
    emailCron: EmailCronService;
    todos: TodoService;
    calendar: CalendarService;
    board: BoardService;
    accounts: PrismaConnectedAccountRepository;
    servers: ServerConnectionService;
    updates: AppUpdateService;
    updateFlow: UpdateWorkflowService;
    connected: ConnectedAccountService;
    diskHealth: DiskHealthService;
  };
}

export type NodeRunner = (context: NodeContext) => Promise<NodeResult>;

export const configText = (context: NodeContext, key: string) => {
  const value = context.node.config[key];
  return typeof value === 'string' ? value : '';
};

export const configList = (context: NodeContext, key: string) => {
  const value = context.node.config[key];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
};
