import {
  BoardStateGroup,
  ChatRole,
  NotificationKind,
  TodoStatus,
} from 'src/generated/prisma/client/client';
import { renderTemplate } from '../helpers/renderTemplate';
import { lisbonInstant, parseLisbonDate } from 'src/utils/lisbonTime';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';

const render = (context: Parameters<NodeRunner>[0], key: string) =>
  renderTemplate(configText(context, key), context.outputs).trim();

/** "Só se não existir": compara o título sem maiúsculas. */
const sameTitle = (title: string) => ({
  equals: title,
  mode: 'insensitive' as const,
});

const skipIfExists = (context: NodeContext) =>
  context.node.config.skipIfExists === true;

/** "Notificar": um aviso nas Notificações (um por execução e por nó), ou fechá-lo. */
export const runNotify: NodeRunner = async (context) => {
  if (configText(context, 'action') === 'close') return closeNotice(context);
  // "Serviço em baixo" aparece como queda de serviço (na app Android e nas Notificações).
  const kind =
    configText(context, 'kind') === 'serviceDown'
      ? NotificationKind.SERVICE_DOWN
      : NotificationKind.AGENT_NOTICE;
  const title = render(context, 'title') || context.workflow.name;
  const message = render(context, 'message') || '(sem mensagem)';
  // Com "Um aviso por", a mesma chave atualiza o mesmo aviso (ex.: um por disco) em vez de
  // criar um novo a cada execução.
  const key = render(context, 'dedupeKey').slice(0, 120);
  if (skipIfExists(context)) {
    const existing = await context.deps.prisma.notification.findFirst({
      where: {
        userId: context.userId,
        resolvedAt: null,
        title: sameTitle(title.slice(0, 200)),
      },
      select: { id: true },
    });
    if (existing) {
      return {
        output: { title, message, skipped: true, notificationId: existing.id },
        summary: `já existe o aviso "${title.slice(0, 80)}"`,
      };
    }
  }
  await context.deps.notifications.openUserSubject({
    userId: context.userId,
    subject: key
      ? `workflow:${context.workflow.id}:${context.node.id}:${key}`
      : `workflow:${context.runId}:${context.node.id}`,
    kind,
    title: title.slice(0, 200),
    message: message.slice(0, 4000),
    workflowId: context.workflow.id,
  });
  return {
    output: { title, message },
    summary: `aviso "${title.slice(0, 80)}"`,
  };
};

/**
 * "Notificar" → "Fechar": fecha o aviso que um Notificar deste workflow abriu com
 * a mesma chave ("Um aviso por"), por exemplo quando o problema passou.
 */
async function closeNotice(context: NodeContext): Promise<NodeResult> {
  const key = render(context, 'dedupeKey').slice(0, 120);
  if (!key)
    throw new Error(
      'Põe em "Um aviso por" a mesma chave do passo Notificar que abre o aviso.',
    );
  const closed = await context.deps.notifications.resolveWorkflowKey(
    context.userId,
    context.workflow.id,
    key,
  );
  return {
    output: { closed, key },
    summary: closed ? `fechou ${closed} aviso(s)` : 'nada para fechar',
  };
}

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

/**
 * "Criar tarefa (Tarefas)": uma tarefa pessoal na lista escolhida ou com o nome dado (criada
 * se não existir), opcionalmente numa sub-lista dela (também criada se não existir).
 * Com "Uma tarefa por", a mesma chave atualiza a mesma tarefa em vez de criar outra, e
 * reabre-a se já estava feita.
 */
export const runTodo: NodeRunner = async (context) => {
  const byName = configText(context, 'listMode') === 'name';
  const listName = byName ? render(context, 'listName') : '';
  const listId = byName ? '' : configText(context, 'listId');
  if (byName && !listName) throw new Error('Põe o nome da lista das Tarefas.');
  if (!byName && !listId) throw new Error('Escolhe a lista das Tarefas.');
  const title = (render(context, 'title') || context.workflow.name).slice(
    0,
    300,
  );
  const notes = render(context, 'notes').slice(0, 20_000) || null;
  const parent = render(context, 'parent').slice(0, 300);
  const key = render(context, 'dedupeKey').slice(0, 120);
  const agentName = `Workflow ${context.workflow.name}`.slice(0, 60);
  if (skipIfExists(context)) {
    const existing = await context.deps.prisma.todo.findFirst({
      where: {
        userId: context.userId,
        status: { in: [TodoStatus.OPEN, TodoStatus.IN_PROGRESS] },
        title: sameTitle(title),
      },
      select: { id: true, title: true, listId: true, parentId: true },
    });
    if (existing) {
      return {
        output: {
          todoId: existing.id,
          title: existing.title,
          listId: existing.listId,
          parentId: existing.parentId,
          skipped: true,
        },
        summary: `já existe a tarefa "${existing.title.slice(0, 80)}"`,
      };
    }
  }
  const todos = context.deps.todos;
  const todo = key
    ? await todos.openSubject(
        context.userId,
        `workflow:${context.workflow.id}:${context.node.id}:${key}`,
        {
          list: listName,
          listId: listId || null,
          parent,
          title,
          notes,
          agentName,
        },
      )
    : await (async () => {
        const main = listId
          ? await context.deps.prisma.todoList.findFirst({
              where: { id: listId, userId: context.userId, hidden: false },
            })
          : await todos.ensureList(context.userId, listName);
        if (!main) throw new Error('A lista escolhida já não existe.');
        const list = parent
          ? await todos.ensureSubList(context.userId, main, parent)
          : main;
        return todos.create(
          context.userId,
          { listId: list.id, title, notes },
          agentName,
        );
      })();
  return {
    output: {
      todoId: todo.id,
      title: todo.title,
      listId: todo.listId,
      parentId: todo.parentId,
    },
    summary: `tarefa "${todo.title.slice(0, 80)}"`,
  };
};

/**
 * Quem mexe no quadro: este workflow e a cadeia de workflows de coluna que o trouxeram
 * até aqui (um workflow de coluna que dispara outro não volta a disparar o primeiro).
 */
export const boardSource = (context: NodeContext) => {
  const chain = context.triggerData?.columnChain;
  return {
    workflowId: context.workflow.id,
    columnChain: [
      ...(Array.isArray(chain)
        ? chain.filter((id): id is string => typeof id === 'string')
        : []),
      context.workflow.id,
    ],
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
    boardSource(context),
  );
  return {
    output: { taskId: task.id, from: before.state.name, to: task.state.name },
    summary: `${before.state.name} → ${task.state.name}`,
  };
}

/** Quando dispara o timer: daqui a N minutos/horas/dias, ou numa data (com templates). */
function timerMoment(context: NodeContext): Date {
  if (configText(context, 'timerMode') === 'at') {
    const text = render(context, 'at').trim();
    if (!text)
      throw new Error('Diz quando (ex.: {{ver.date}} ou 2026-12-17 09:00).');
    const date = /^\d{4}-\d{2}-\d{2}$/.test(text)
      ? lisbonInstant(text, '09:00')
      : parseLisbonDate(text);
    if (!date) throw new Error(`"${text}" não é uma data.`);
    return date;
  }
  const unit = TIMER_UNIT_MS[configText(context, 'unit')]
    ? configText(context, 'unit')
    : 'days';
  const amount = Math.min(
    10_000,
    Math.max(1, Number(context.node.config.amount) || 7),
  );
  return new Date(Date.now() + amount * TIMER_UNIT_MS[unit]);
}

const TIMER_UNIT_MS: Record<string, number> = {
  minutes: 60_000,
  hours: 60 * 60_000,
  days: 24 * 60 * 60_000,
};

/** "Pôr timer": a tarefa passa sozinha para a coluna escolhida na data (como se alguém a mudasse). */
async function timerTask(context: NodeContext): Promise<NodeResult> {
  const stateId = configText(context, 'stateId');
  if (!stateId) throw new Error('Escolhe a coluna para onde vai a tarefa.');
  const taskId = render(context, 'taskId').trim();
  if (!taskId) {
    throw new Error('Diz qual é a tarefa (ex.: {{pegar.taskId}}).');
  }
  const at = timerMoment(context);
  const task = await context.deps.board.setTimer(
    context.userId,
    taskId,
    { at, stateId },
    'MyHomeLab',
  );
  const to = await context.deps.prisma.boardState.findUnique({
    where: { id: stateId },
    select: { name: true },
  });
  const when = at.toLocaleString('pt-PT', {
    timeZone: 'Europe/Lisbon',
    dateStyle: 'short',
    timeStyle: 'short',
  });
  return {
    output: { taskId: task.id, at: at.toISOString(), to: to?.name ?? '' },
    summary: `⏱ vai para ${to?.name ?? 'a coluna escolhida'} a ${when}`,
  };
}

/** "Quadro": criar uma tarefa num projeto (na coluna escolhida ou na primeira), mover uma ou pôr-lhe um timer. */
export const runBoard: NodeRunner = async (context) => {
  if (configText(context, 'operation') === 'task.move')
    return moveTask(context);
  if (configText(context, 'operation') === 'task.timer')
    return timerTask(context);
  const projectId = configText(context, 'projectId');
  if (!projectId) throw new Error('Escolhe o projeto.');
  const stateId = configText(context, 'stateId');
  const title = render(context, 'title') || context.workflow.name;
  if (skipIfExists(context)) {
    const existing = await context.deps.prisma.boardTask.findFirst({
      where: {
        projectId,
        project: { userId: context.userId },
        title: sameTitle(title),
        state: {
          group: {
            notIn: [BoardStateGroup.COMPLETED, BoardStateGroup.CANCELLED],
          },
        },
      },
      select: { id: true, number: true, title: true },
    });
    if (existing) {
      return {
        output: {
          taskId: existing.id,
          number: existing.number,
          title: existing.title,
          skipped: true,
        },
        summary: `já existe a tarefa "${existing.title.slice(0, 80)}" no quadro`,
      };
    }
  }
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
    boardSource(context),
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
