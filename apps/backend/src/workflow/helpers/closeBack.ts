import {
  BoardStateGroup,
  NotificationKind,
  TodoStatus,
} from 'src/generated/prisma/client/client';
import { NodeContext } from '../nodes/nodeContext';
import { boardSource } from '../nodes/runActions';
import { PingTarget } from './pingTargets';

/** Um serviço que voltou a responder, com o título que a queda dele teve. */
export interface BackService {
  target: PingTarget;
  title: string;
  ms: number | null;
}

/** O que se fechou de um serviço que voltou. */
export interface ClosedForService {
  notifications: number;
  tasks: number;
  boardTasks: number;
}

/** A chave do serviço num assunto deste workflow (tudo o que vem depois do nó). */
function keyOf(context: NodeContext, subject: string | null) {
  if (!subject) return null;
  const prefix = [
    `ping:${context.workflow.id}:`,
    `workflow:${context.workflow.id}:`,
  ].find((item) => subject.startsWith(item));
  if (!prefix) return null;
  const rest = subject.slice(prefix.length);
  const colon = rest.indexOf(':');
  return colon < 0 ? null : rest.slice(colon + 1);
}

const isFor = (target: PingTarget, key: string | null) =>
  key !== null &&
  (key === target.key || key === target.name || key === target.url);

/**
 * Fecha o que ficou aberto de um serviço que voltou a responder: as notificações de queda
 * (deste workflow, pela chave, ou de queda da mesma app), as tarefas das Tarefas deste
 * workflow (dadas como feitas, com a hora da volta nas notas) e as tarefas do quadro que os
 * passos "Quadro" deste workflow criaram com o título da queda e que ainda estão na coluna
 * onde foram postas (passam para a coluna feita do projeto). O que alguém já mexeu fica.
 */
export async function closeBack(
  context: NodeContext,
  services: BackService[],
  at: string,
): Promise<ClosedForService[]> {
  if (!services.length) return [];
  const { prisma } = context.deps;
  const ours = [
    { subject: { startsWith: `ping:${context.workflow.id}:` } },
    { subject: { startsWith: `workflow:${context.workflow.id}:` } },
  ];
  const accountIds = services
    .map((service) => service.target.accountId)
    .filter((id): id is string => Boolean(id));
  const [notifications, todos] = await Promise.all([
    prisma.notification.findMany({
      where: {
        userId: context.userId,
        // As tiradas com o X também: com o serviço de volta deixam de estar silenciadas.
        AND: [{ OR: [{ resolvedAt: null }, { muted: true }] }],
        OR: [
          ...ours,
          ...(accountIds.length
            ? [
                {
                  kind: NotificationKind.SERVICE_DOWN,
                  connectedAccountId: { in: accountIds },
                },
              ]
            : []),
        ],
      },
      select: { id: true, subject: true, connectedAccountId: true },
    }),
    prisma.todo.findMany({
      where: {
        userId: context.userId,
        status: { in: [TodoStatus.OPEN, TodoStatus.IN_PROGRESS] },
        OR: ours,
      },
      select: { subject: true },
    }),
  ]);
  const boards = context.graph.nodes
    .filter(
      (node) =>
        node.type === 'board' &&
        (node.config.operation ?? 'task.create') === 'task.create' &&
        typeof node.config.projectId === 'string' &&
        typeof node.config.stateId === 'string' &&
        node.config.projectId &&
        node.config.stateId,
    )
    .map((node) => ({
      projectId: String(node.config.projectId),
      stateId: String(node.config.stateId),
    }));
  const doneStates = new Map<string, string>();
  for (const projectId of new Set(boards.map((board) => board.projectId))) {
    const done = await prisma.boardState.findFirst({
      where: { projectId, group: BoardStateGroup.COMPLETED },
      orderBy: { position: 'asc' },
      select: { id: true },
    });
    if (done) doneStates.set(projectId, done.id);
  }

  const note = (service: BackService) =>
    `Voltou a responder às ${at}${service.ms !== null ? ` (${service.ms} ms)` : ''}. Fechada pelo workflow «${context.workflow.name}».`;
  const results: ClosedForService[] = [];
  for (const service of services) {
    const { target } = service;
    const noticeIds = notifications
      .filter(
        (item) =>
          isFor(target, keyOf(context, item.subject)) ||
          (target.accountId && item.connectedAccountId === target.accountId),
      )
      .map((item) => item.id);
    if (noticeIds.length) {
      await prisma.notification.updateMany({
        where: { id: { in: noticeIds }, resolvedAt: null },
        data: { resolvedAt: new Date() },
      });
      await prisma.notification.updateMany({
        where: { id: { in: noticeIds }, muted: true },
        data: { muted: false },
      });
    }
    let tasks = 0;
    for (const todo of todos) {
      if (!todo.subject || !isFor(target, keyOf(context, todo.subject)))
        continue;
      if (
        await context.deps.todos.closeSubject(
          context.userId,
          todo.subject,
          note(service),
        )
      )
        tasks++;
    }
    let boardTasks = 0;
    for (const board of boards) {
      const doneId = doneStates.get(board.projectId);
      if (!doneId) continue;
      const open = await prisma.boardTask.findMany({
        where: {
          userId: context.userId,
          projectId: board.projectId,
          stateId: board.stateId,
          title: { equals: service.title, mode: 'insensitive' },
        },
        select: { id: true },
      });
      for (const task of open) {
        await context.deps.board.updateTask(
          context.userId,
          task.id,
          { stateId: doneId },
          'MyHomeLab',
          boardSource(context),
        );
        boardTasks++;
      }
    }
    results.push({ notifications: noticeIds.length, tasks, boardTasks });
  }
  return results;
}
