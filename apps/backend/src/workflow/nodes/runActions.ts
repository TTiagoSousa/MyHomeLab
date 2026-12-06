import { ChatRole, NotificationKind } from 'src/generated/prisma/client/client';
import { renderTemplate } from '../helpers/renderTemplate';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';

const render = (context: Parameters<NodeRunner>[0], key: string) =>
  renderTemplate(configText(context, key), context.outputs).trim();

/** "Notificar": um aviso nas Notificações (um por execução e por nó). */
export const runNotify: NodeRunner = async (context) => {
  const title = render(context, 'title') || context.workflow.name;
  const message = render(context, 'message') || '(sem mensagem)';
  // Com "Um aviso por", a mesma chave atualiza o mesmo aviso (ex.: um por disco) em vez de
  // criar um novo a cada execução.
  const key = render(context, 'dedupeKey').slice(0, 120);
  await context.deps.notifications.openUserSubject({
    userId: context.userId,
    subject: key
      ? `workflow:${context.workflow.id}:${context.node.id}:${key}`
      : `workflow:${context.runId}:${context.node.id}`,
    kind: NotificationKind.AGENT_NOTICE,
    title: title.slice(0, 200),
    message: message.slice(0, 4000),
  });
  return {
    output: { title, message },
    summary: `aviso "${title.slice(0, 80)}"`,
  };
};

/** "Pôr no chat": uma conversa nova do Jarvis com a mensagem. */
export const runChat: NodeRunner = async (context) => {
  const same = configText(context, 'conversation') === 'same';
  const message = render(context, 'message') || '(sem mensagem)';
  // "Sempre a mesma": uma conversa por passo, com nome fixo (criada na primeira vez).
  const title = same
    ? `${context.workflow.name} · ${context.node.name}`.slice(0, 120)
    : render(context, 'title') || context.workflow.name;
  const existing = same
    ? await context.deps.prisma.conversation.findFirst({
        where: { userId: context.userId, title },
        orderBy: { createdAt: 'desc' },
      })
    : null;
  const conversation =
    existing ??
    (await context.deps.assistant.createConversation(context.userId, title));
  await context.deps.prisma.chatMessage.create({
    data: {
      userId: context.userId,
      conversationId: conversation.id,
      role: ChatRole.ASSISTANT,
      content: `_Workflow «${context.workflow.name}» — correu sozinho, sem ti._\n\n${message}`,
    },
  });
  return {
    output: { conversationId: conversation.id, title },
    summary: `conversa "${conversation.title}"`,
  };
};

/** "Criar tarefa (Tarefas)": uma tarefa pessoal na lista escolhida. */
export const runTodo: NodeRunner = async (context) => {
  const listId = configText(context, 'listId');
  if (!listId) throw new Error('Escolhe a lista das Tarefas.');
  const title = render(context, 'title') || context.workflow.name;
  const todo = await context.deps.todos.create(
    context.userId,
    {
      listId,
      title: title.slice(0, 300),
      notes: render(context, 'notes').slice(0, 20_000) || null,
    },
    `Workflow ${context.workflow.name}`.slice(0, 60),
  );
  return {
    output: { todoId: todo.id, title: todo.title },
    summary: `tarefa "${todo.title.slice(0, 80)}"`,
  };
};

/**
 * "Mover tarefa para coluna": a tarefa (o id, ex.: {{pegar.taskId}}) passa para a coluna
 * escolhida. Move como "MyHomeLab": a ligação da coluna às atualizações não corre (isso
 * é só quando ele arrasta).
 */
async function moveTask(context: NodeContext): Promise<NodeResult> {
  const stateId = configText(context, 'stateId');
  if (!stateId) throw new Error('Escolhe a coluna para onde vai a tarefa.');
  const taskId = render(context, 'taskId').trim();
  if (!taskId) {
    throw new Error('Diz qual é a tarefa (ex.: {{pegar.taskId}}).');
  }
  const before = await context.deps.board.task(context.userId, taskId);
  const task = await context.deps.board.updateTask(
    context.userId,
    taskId,
    { stateId },
    'MyHomeLab',
    { workflowId: context.workflow.id },
  );
  return {
    output: { taskId: task.id, from: before.state.name, to: task.state.name },
    summary: `${before.state.name} → ${task.state.name}`,
  };
}

/** "Quadro": criar uma tarefa num projeto (na coluna escolhida ou na primeira), ou mover uma. */
export const runBoard: NodeRunner = async (context) => {
  if (configText(context, 'operation') === 'task.move')
    return moveTask(context);
  const projectId = configText(context, 'projectId');
  if (!projectId) throw new Error('Escolhe o projeto.');
  const stateId = configText(context, 'stateId');
  const title = render(context, 'title') || context.workflow.name;
  const task = await context.deps.board.createTask(
    context.userId,
    {
      projectId,
      title,
      description: render(context, 'description'),
      ...(stateId ? { stateId } : {}),
      ...(configText(context, 'assignee')
        ? { assignee: configText(context, 'assignee') }
        : {}),
    },
    'MyHomeLab',
    { workflowId: context.workflow.id },
  );
  return {
    output: { taskId: task.id, number: task.number, title: task.title },
    summary: `tarefa "${task.title.slice(0, 80)}"`,
  };
};

const UNIT_MS: Record<string, number> = {
  minutes: 60_000,
  hours: 60 * 60_000,
  days: 24 * 60 * 60_000,
};

/** "Esperar": a execução pára e continua sozinha à hora certa (mesmo depois de um reinício). */
export const runWait: NodeRunner = (context) => {
  const unit = UNIT_MS[configText(context, 'unit')]
    ? configText(context, 'unit')
    : 'minutes';
  const amount = Math.min(
    10_000,
    Math.max(1, Number(context.node.config.amount) || 10),
  );
  const until = new Date(Date.now() + amount * UNIT_MS[unit]);
  return Promise.resolve({
    output: { until: until.toISOString() },
    waitUntil: until,
    summary: `espera até ${until.toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon', dateStyle: 'short', timeStyle: 'short' })}`,
  });
};
