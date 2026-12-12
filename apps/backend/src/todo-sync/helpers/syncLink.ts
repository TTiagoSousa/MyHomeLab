import { PrismaService } from 'src/prisma/prisma.service';
import {
  Todo,
  TodoStatus,
  TodoSyncItem,
  TodoSyncLink,
} from 'src/generated/prisma/client/client';
import { RemoteTask, TaskRemote } from '../remote/taskRemote';
import { remoteToTodo, todoToRemote } from './taskFields';

/** O que a volta do grupo sabe das outras listas (as mesmas contas, a mesma volta). */
export interface SyncLinkOptions {
  /** As tarefas desta lista lá, se já foram lidas (senão lê-se agora). */
  tasks?: RemoteTask[];
  /**
   * Quando cada tarefa daqui mudou de facto, se nesta volta veio de outra conta: a data
   * de lá, e não a da escrita cá. Com 3+ contas, a escrita cá era sempre "a mais recente"
   * e ganhava a conta tratada primeiro, não a alteração mais recente.
   */
  changedAt?: Map<string, Date>;
  /** A tarefa de lá está noutra lista ligada da mesma conta (mudou de lista lá). */
  elsewhere?: (remoteId: string) => boolean;
  /** O par, noutra lista da mesma conta, de uma tarefa que mudou para esta lista lá. */
  adopt?: (remoteId: string) => Promise<TodoSyncItem | null>;
}

const isClosed = (status: TodoStatus) =>
  status === TodoStatus.DONE || status === TodoStatus.CANCELLED;

export interface SyncCounts {
  created: number;
  updated: number;
  deleted: number;
}

/** Por níveis: cada mãe antes das filhas, a qualquer profundidade (dentro das novas). */
const parentsFirst = <T extends { id: string }>(
  items: T[],
  parentOf: (item: T) => string | null,
) => {
  const byId = new Map(items.map((item) => [item.id, item]));
  const depth = (item: T) => {
    let level = 0;
    const seen = new Set<string>();
    for (
      let parent = parentOf(item);
      parent && byId.has(parent) && !seen.has(parent);
      parent = parentOf(byId.get(parent)!)
    ) {
      seen.add(parent);
      level++;
    }
    return level;
  };
  return [...items].sort((a, b) => depth(a) - depth(b));
};

const sameTask = (todo: Todo, task: RemoteTask) =>
  todo.title.trim().toLowerCase() === task.title.trim().toLowerCase();

/**
 * Uma volta de sincronização de uma lista com a sua lista lá (Google Tasks, Nextcloud),
 * nos dois sentidos. Quem mudou desde a última volta vê-se pelas datas guardadas em cada par;
 * se mudaram os dois lados, ganha a alteração mais recente. Apagar de um lado apaga do
 * outro; uma tarefa que muda de lista sai da lista de lá desta e entra na da outra.
 */
export async function syncLink(
  prisma: PrismaService,
  link: TodoSyncLink,
  remoteTasks: TaskRemote,
  options: SyncLinkOptions = {},
): Promise<SyncCounts> {
  const counts: SyncCounts = { created: 0, updated: 0, deleted: 0 };
  const remote =
    options.tasks ?? (await remoteTasks.listTasks(link.remoteListId));
  const remoteById = new Map(remote.map((task) => [task.id, task]));
  const items = await prisma.todoSyncItem.findMany({
    where: { linkId: link.id },
    include: { todo: true },
  });
  const goneHere = new Set<string>();
  // Os pares do início da volta, para acertar as mães das sub-tarefas dos dois lados.
  const remoteIdOfTodo = new Map(
    items.flatMap((item) =>
      item.todoId ? [[item.todoId, item.remoteId]] : [],
    ),
  );
  const todoIdOfRemote = new Map(
    items.flatMap((item) =>
      item.todoId ? [[item.remoteId, item.todoId]] : [],
    ),
  );

  // ── Os pares que já existem ──
  for (const item of items) {
    const task = remoteById.get(item.remoteId);
    // Uma sub-tarefa de uma que acabou de ser apagada aqui já não existe (cascata).
    const todo =
      item.todo && goneHere.size
        ? await prisma.todo.findUnique({ where: { id: item.todo.id } })
        : item.todo;
    if (!todo || todo.listId !== link.listId) {
      if (task) await remoteTasks.deleteTask(link.remoteListId, item.remoteId);
      // Já não está lá: não pode voltar a entrar mais abaixo como "nova de lá".
      remoteById.delete(item.remoteId);
      await prisma.todoSyncItem.delete({ where: { id: item.id } });
      counts.deleted++;
      continue;
    }
    if (!task && options.elsewhere?.(item.remoteId)) {
      // Mudou de lista lá: a lista para onde foi fica com a tarefa (e com o par), em vez
      // de a apagar cá e criar outra nova sem a prioridade, os links e o resto.
      continue;
    }
    if (!task) {
      // Apagada lá. As sub-tarefas vão com ela (cascata) e os pares delas ficam
      // sem tarefa daqui: na volta seguinte saem de lá, se ainda lá estiverem.
      goneHere.add(todo.id);
      await prisma.todo.deleteMany({ where: { id: todo.id } });
      await prisma.todoSyncItem.deleteMany({ where: { id: item.id } });
      counts.deleted++;
      continue;
    }
    const changedHere = todo.updatedAt > item.localUpdatedAt;
    const changedThere = task.updated > item.remoteUpdatedAt;
    if (!changedHere && !changedThere) continue;
    const hereAt = options.changedAt?.get(todo.id) ?? todo.updatedAt;
    const hereWins = changedHere && (!changedThere || hereAt >= task.updated);
    // Mudou dos dois lados: ganha a mais recente, mas concluir de um lado não se perde por
    // uma edição do outro (concluída cá e o texto mudado lá não volta a ficar por fazer).
    const completedHere =
      changedHere &&
      isClosed(todo.status) &&
      !!todo.completedAt &&
      todo.completedAt > item.localUpdatedAt;
    const completedThere =
      changedThere &&
      task.completed &&
      !!task.completedAt &&
      task.completedAt > item.remoteUpdatedAt;
    if (hereWins) {
      let source = todo;
      if (changedThere && completedThere && !isClosed(todo.status)) {
        source = await prisma.todo.update({
          where: { id: todo.id },
          data: {
            status: TodoStatus.DONE,
            completedAt: task.completedAt ?? new Date(),
          },
        });
      }
      let saved = await remoteTasks.patchTask(
        link.remoteListId,
        task.id,
        todoToRemote(source),
      );
      // A sub-tarefa mudou de mãe cá (ou deixou de ser sub-tarefa): muda lá também.
      const parentThere = source.parentId
        ? remoteIdOfTodo.get(source.parentId)
        : null;
      if (parentThere !== undefined && parentThere !== (task.parent ?? null)) {
        saved = await remoteTasks.moveTask(
          link.remoteListId,
          task.id,
          parentThere,
        );
      }
      await prisma.todoSyncItem.update({
        where: { id: item.id },
        data: {
          localUpdatedAt: source.updatedAt,
          remoteUpdatedAt: saved.updated,
        },
      });
    } else {
      const exists = await prisma.todo.findUnique({ where: { id: todo.id } });
      if (!exists) continue;
      const keepDone = changedHere && completedHere && !task.completed;
      // E a mãe que tem lá (se a de lá já tem par cá).
      const parentHere = task.parent ? todoIdOfRemote.get(task.parent) : null;
      const saved = await prisma.todo.update({
        where: { id: todo.id },
        data: {
          ...remoteToTodo(
            keepDone ? { ...task, completed: true } : task,
            exists,
          ),
          ...(parentHere !== undefined && parentHere !== exists.parentId
            ? { parentId: parentHere }
            : {}),
        },
      });
      options.changedAt?.set(todo.id, task.updated);
      let remoteUpdatedAt = task.updated;
      if (keepDone) {
        remoteUpdatedAt = (
          await remoteTasks.patchTask(
            link.remoteListId,
            task.id,
            todoToRemote(saved),
          )
        ).updated;
      }
      await prisma.todoSyncItem.update({
        where: { id: item.id },
        data: {
          localUpdatedAt: saved.updatedAt,
          remoteUpdatedAt,
        },
      });
    }
    counts.updated++;
  }

  const paired = await prisma.todoSyncItem.findMany({
    where: { linkId: link.id },
  });
  const remoteOfTodo = new Map(
    paired
      .filter((item) => item.todoId)
      .map((item) => [item.todoId!, item.remoteId]),
  );
  const todoOfRemote = new Map(
    paired
      .filter((item) => item.todoId)
      .map((item) => [item.remoteId, item.todoId!]),
  );

  const localNew = (
    await prisma.todo.findMany({
      where: { listId: link.listId },
      orderBy: { createdAt: 'asc' },
    })
  ).filter((todo) => !remoteOfTodo.has(todo.id) && !goneHere.has(todo.id));
  const remoteNew = [...remoteById.values()].filter(
    (task) => !todoOfRemote.has(task.id),
  );

  // Na primeira volta, a mesma tarefa pode já existir dos dois lados: junta-as pelo
  // título em vez de as duplicar.
  if (!link.lastSyncAt) {
    for (const todo of [...localNew]) {
      const match = remoteNew.find((task) => sameTask(todo, task));
      if (!match) continue;
      await prisma.todoSyncItem.create({
        data: {
          linkId: link.id,
          todoId: todo.id,
          remoteId: match.id,
          localUpdatedAt: todo.updatedAt,
          remoteUpdatedAt: match.updated,
        },
      });
      remoteOfTodo.set(todo.id, match.id);
      todoOfRemote.set(match.id, todo.id);
      localNew.splice(localNew.indexOf(todo), 1);
      remoteNew.splice(remoteNew.indexOf(match), 1);
    }
  }

  // ── As novas daqui vão para lá (as mães primeiro, para as filhas terem onde ficar) ──
  for (const todo of parentsFirst(localNew, (item) => item.parentId)) {
    const parent = todo.parentId ? remoteOfTodo.get(todo.parentId) : undefined;
    const saved = await remoteTasks.insertTask(
      link.remoteListId,
      todoToRemote(todo),
      parent,
    );
    await prisma.todoSyncItem.create({
      data: {
        linkId: link.id,
        todoId: todo.id,
        remoteId: saved.id,
        localUpdatedAt: todo.updatedAt,
        remoteUpdatedAt: saved.updated,
      },
    });
    remoteOfTodo.set(todo.id, saved.id);
    counts.created++;
  }

  // ── As novas de lá vêm para aqui ──
  for (const task of parentsFirst(remoteNew, (item) => item.parent)) {
    const parentId = task.parent
      ? (todoOfRemote.get(task.parent) ?? null)
      : null;
    const moved = await options.adopt?.(task.id);
    const movedTodo = moved?.todoId
      ? await prisma.todo.findUnique({ where: { id: moved.todoId } })
      : null;
    if (moved && movedTodo) {
      // Veio de outra lista da mesma conta: é a mesma tarefa, muda de lista cá também.
      const saved = await prisma.todo.update({
        where: { id: movedTodo.id },
        data: {
          listId: link.listId,
          parentId,
          ...remoteToTodo(task, movedTodo),
        },
      });
      await prisma.todoSyncItem.update({
        where: { id: moved.id },
        data: {
          linkId: link.id,
          localUpdatedAt: saved.updatedAt,
          remoteUpdatedAt: task.updated,
        },
      });
      todoOfRemote.set(task.id, saved.id);
      counts.updated++;
      continue;
    }
    const created = await prisma.todo.create({
      data: {
        userId: link.userId,
        listId: link.listId,
        parentId,
        ...remoteToTodo(task),
      },
    });
    await prisma.todoSyncItem.create({
      data: {
        linkId: link.id,
        todoId: created.id,
        remoteId: task.id,
        localUpdatedAt: created.updatedAt,
        remoteUpdatedAt: task.updated,
      },
    });
    todoOfRemote.set(task.id, created.id);
    counts.created++;
  }

  return counts;
}
