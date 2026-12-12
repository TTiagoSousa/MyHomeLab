import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import {
  Prisma,
  TodoPriority,
  TodoStatus,
} from 'src/generated/prisma/client/client';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  CreateTodoDto,
  CreateTodoListDto,
  ListTodosQueryDto,
  UpdateTodoDto,
  UpdateTodoListDto,
} from './dto/todo.dto';
import { normalizeName } from './helpers/normalizeName';
import { statusChange } from './helpers/statusChange';
import { TodoSyncService } from 'src/todo-sync/todo-sync.service';

/** A lista que se cria quando ele ainda não tem nenhuma. */
const FIRST_LIST = 'Pessoal';

/** Quantas feitas se mostram (as por fazer vêm todas). */
const MAX_DONE = 200;

const OPEN_STATUSES: TodoStatus[] = [TodoStatus.OPEN, TodoStatus.IN_PROGRESS];

/** Uma tarefa que o código abre e fecha sozinho (ex.: responder a uma atualização). */
export interface SubjectTodo {
  /** O nome da lista (criada se não existir); ignorado quando vem o `listId`. */
  list: string;
  /** Uma lista que já existe (escolhida pelo id). */
  listId?: string | null;
  /** A sub-lista da lista, pelo nome, criada se não existir: a tarefa fica nela. */
  parent?: string | null;
  title: string;
  notes?: string | null;
  dueAt?: Date | null;
  dueAllDay?: boolean;
  priority?: TodoPriority | null;
  links?: string[];
  agentName?: string | null;
}

/** As tarefas do utilizador (os afazeres), com listas, prazos e sub-tarefas. */
@Injectable()
export class TodoService {
  constructor(
    private readonly prisma: PrismaService,
    // A sincronização vem pelo ModuleRef: importar o módulo dela fazia um ciclo de módulos
    // (contas ligadas → atualizações → tarefas).
    private readonly moduleRef: ModuleRef,
  ) {}

  // ── Listas ──────────────────────────────────────────────────────────────

  async lists(userId: string) {
    const existing = await this.prisma.todoList.count({
      where: { userId, hidden: false },
    });
    if (!existing) {
      await this.prisma.todoList.create({
        data: { userId, name: FIRST_LIST },
      });
    }
    // As escondidas (pontes da sincronização entre emails) não aparecem nas Tarefas.
    const lists = await this.prisma.todoList.findMany({
      where: { userId, hidden: false },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      include: {
        _count: {
          select: {
            todos: { where: { status: { in: OPEN_STATUSES } } },
            syncLinks: true,
          },
        },
      },
    });
    return lists.map(({ _count, ...list }) => ({
      ...list,
      openCount: _count.todos,
      // Apagar uma lista sincronizada apaga-a também nas contas ligadas (o aviso diz isso).
      synced: _count.syncLinks > 0,
    }));
  }

  async createList(userId: string, input: CreateTodoListDto) {
    const name = cleanName(input.name);
    await this.assertFreeName(userId, name);
    const parentId = input.parentId
      ? (await this.parentFor(userId, input.parentId)).id
      : null;
    const position = await this.prisma.todoList.count({
      where: { userId, hidden: false, parentId },
    });
    return this.prisma.todoList.create({
      data: { userId, name, color: input.color ?? null, position, parentId },
    });
  }

  async updateList(userId: string, id: string, input: UpdateTodoListDto) {
    await this.ownList(userId, id);
    const name = input.name === undefined ? undefined : cleanName(input.name);
    if (name) await this.assertFreeName(userId, name, id);
    let parentId: string | null | undefined;
    if (input.parentId !== undefined) {
      parentId = input.parentId
        ? (await this.parentFor(userId, input.parentId, id)).id
        : null;
    }
    return this.prisma.todoList.update({
      where: { id },
      data: { name, color: input.color, position: input.position, parentId },
    });
  }

  /**
   * A lista que fica como mãe: tem de ser uma lista solta (um nível só), e a que passa a
   * sub-lista não pode ter sub-listas dela.
   */
  private async parentFor(userId: string, parentId: string, childId?: string) {
    const parent = await this.ownList(userId, parentId);
    if (parent.parentId) {
      throw new BadRequestException(
        'Uma sub-lista não pode ter sub-listas: escolhe uma lista principal.',
      );
    }
    if (childId) {
      if (childId === parentId) {
        throw new BadRequestException(
          'Uma lista não pode ser mãe dela própria.',
        );
      }
      const children = await this.prisma.todoList.count({
        where: { userId, parentId: childId },
      });
      if (children) {
        throw new BadRequestException(
          'Esta lista tem sub-listas: não pode passar a sub-lista.',
        );
      }
    }
    return parent;
  }

  /** Apaga a lista e as tarefas dela; se está sincronizada, apaga-a também nas contas ligadas. */
  async deleteList(userId: string, id: string) {
    await this.ownList(userId, id);
    await this.moduleRef
      .get(TodoSyncService, { strict: false })
      .forgetList(userId, id);
    await this.prisma.todoList.delete({ where: { id } });
  }

  /**
   * A sub-lista de uma lista pelo nome (sem maiúsculas nem acentos), criada se não existir.
   * Os nomes das listas não se repetem: se o nome já é de outra lista, dá erro.
   */
  async ensureSubList(
    userId: string,
    parent: { id: string; name: string; parentId: string | null },
    name: string,
  ) {
    if (parent.parentId) {
      throw new BadRequestException(
        `"${parent.name}" já é uma sub-lista: escolhe uma lista principal.`,
      );
    }
    const wanted = normalizeName(name);
    const lists = await this.prisma.todoList.findMany({
      where: { userId, hidden: false },
    });
    const found = lists.find((list) => normalizeName(list.name) === wanted);
    if (found?.parentId === parent.id) return found;
    if (found) {
      throw new ConflictException(
        `Já existe a lista "${found.name}" fora de "${parent.name}": muda o nome da sub-lista.`,
      );
    }
    return this.prisma.todoList.create({
      data: {
        userId,
        name: cleanName(name),
        parentId: parent.id,
        position: lists.filter((list) => list.parentId === parent.id).length,
      },
    });
  }

  /** A lista pelo nome (sem maiúsculas nem acentos), criada se não existir. */
  async ensureList(userId: string, name: string) {
    const wanted = normalizeName(name);
    const lists = await this.prisma.todoList.findMany({
      where: { userId, hidden: false },
    });
    const found = lists.find((list) => normalizeName(list.name) === wanted);
    if (found) return found;
    return this.prisma.todoList.create({
      data: { userId, name: cleanName(name), position: lists.length },
    });
  }

  // ── Tarefas ─────────────────────────────────────────────────────────────

  async list(userId: string, query: ListTodosQueryDto = {}) {
    const status = query.status ?? 'all';
    const where: Prisma.TodoWhereInput = {
      userId,
      list: { hidden: false },
      ...(query.listId ? { listId: query.listId } : {}),
      ...(query.search?.trim()
        ? {
            OR: [
              { title: { contains: query.search.trim(), mode: 'insensitive' } },
              { notes: { contains: query.search.trim(), mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const open =
      status === 'done'
        ? []
        : await this.prisma.todo.findMany({
            where: { ...where, status: { in: OPEN_STATUSES } },
            orderBy: [
              { dueAt: { sort: 'asc', nulls: 'last' } },
              { createdAt: 'asc' },
            ],
          });
    const done =
      status === 'open'
        ? []
        : await this.prisma.todo.findMany({
            where: { ...where, status: { notIn: OPEN_STATUSES } },
            orderBy: { completedAt: { sort: 'desc', nulls: 'last' } },
            take: MAX_DONE,
          });
    return [...open, ...done];
  }

  async get(userId: string, id: string) {
    const todo = await this.prisma.todo.findFirst({ where: { id, userId } });
    if (!todo) throw new NotFoundException('Tarefa não encontrada.');
    return todo;
  }

  async create(userId: string, input: CreateTodoDto, agentName?: string) {
    await this.ownList(userId, input.listId);
    const parent = input.parentId
      ? await this.get(userId, input.parentId)
      : null;
    return this.prisma.todo.create({
      data: {
        userId,
        listId: parent?.listId ?? input.listId,
        parentId: parent?.id ?? null,
        title: input.title.trim(),
        notes: input.notes?.trim() || null,
        dueAt: input.dueAt ? new Date(input.dueAt) : null,
        dueAllDay: Boolean(input.dueAt && input.dueAllDay),
        priority: input.priority ?? null,
        links: cleanLinks(input.links),
        agentName: agentName ?? null,
      },
    });
  }

  async update(userId: string, id: string, input: UpdateTodoDto) {
    const todo = await this.get(userId, id);
    const movesList = Boolean(input.listId && input.listId !== todo.listId);
    if (movesList) await this.ownList(userId, input.listId!);
    const descendants = movesList ? await this.descendantIds(userId, id) : [];
    // Mudar de lista é a tarefa e as sub-tarefas juntas: tudo ou nada.
    return this.prisma.$transaction(async (tx) => {
      if (movesList) {
        await tx.todo.updateMany({
          where: { userId, id: { in: descendants } },
          data: { listId: input.listId },
        });
      }
      return tx.todo.update({
        where: { id },
        data: {
          listId: input.listId,
          // Uma sub-tarefa que muda de lista deixa de ser sub-tarefa.
          ...(input.listId && input.listId !== todo.listId && todo.parentId
            ? { parentId: null }
            : {}),
          title: input.title?.trim(),
          notes:
            input.notes === undefined ? undefined : input.notes?.trim() || null,
          ...(input.dueAt === undefined
            ? input.dueAllDay === undefined || !todo.dueAt
              ? {}
              : { dueAllDay: input.dueAllDay }
            : {
                dueAt: input.dueAt ? new Date(input.dueAt) : null,
                dueAllDay: Boolean(input.dueAt && input.dueAllDay),
              }),
          priority: input.priority,
          links:
            input.links === undefined ? undefined : cleanLinks(input.links),
          ...statusChange(todo.status, input.status),
        },
      });
    });
  }

  async remove(userId: string, id: string) {
    await this.get(userId, id);
    await this.prisma.todo.delete({ where: { id } });
  }

  // ── As que o código gere sozinho ────────────────────────────────────────

  /**
   * Abre (ou atualiza) a tarefa de um assunto, na lista dita. Se já estava feita,
   * volta a ficar por fazer; se ele a mudou de lista, fica onde ele a pôs.
   */
  async openSubject(userId: string, subject: string, input: SubjectTodo) {
    const main = input.listId
      ? await this.ownList(userId, input.listId)
      : await this.ensureList(userId, input.list);
    const list = input.parent?.trim()
      ? await this.ensureSubList(userId, main, input.parent)
      : main;
    const data = {
      listId: list.id,
      parentId: null,
      title: input.title,
      notes: input.notes ?? null,
      dueAt: input.dueAt ?? null,
      dueAllDay: Boolean(input.dueAt && input.dueAllDay),
      priority: input.priority ?? null,
      links: cleanLinks(input.links),
      agentName: input.agentName ?? null,
      status: TodoStatus.OPEN,
      completedAt: null,
    };
    return this.prisma.todo.upsert({
      where: { userId_subject: { userId, subject } },
      create: { userId, subject, ...data },
      update: data,
    });
  }

  /** Dá como feita a tarefa de um assunto (se houver e ainda estiver por fazer). */
  async closeSubject(userId: string, subject: string, note?: string) {
    const todo = await this.prisma.todo.findUnique({
      where: { userId_subject: { userId, subject } },
    });
    if (!todo || !OPEN_STATUSES.includes(todo.status)) return null;
    return this.prisma.todo.update({
      where: { id: todo.id },
      data: {
        status: TodoStatus.DONE,
        completedAt: new Date(),
        ...(note
          ? { notes: [todo.notes, note].filter(Boolean).join('\n\n') }
          : {}),
      },
    });
  }

  // ── Apoio ───────────────────────────────────────────────────────────────

  /** As sub-tarefas de uma tarefa, a todos os níveis. */
  private async descendantIds(userId: string, id: string) {
    const ids: string[] = [];
    let parents = [id];
    while (parents.length) {
      const children = await this.prisma.todo.findMany({
        where: { userId, parentId: { in: parents } },
        select: { id: true },
      });
      parents = children
        .map((child) => child.id)
        .filter((child) => !ids.includes(child));
      ids.push(...parents);
    }
    return ids;
  }

  private async ownList(userId: string, id: string) {
    const list = await this.prisma.todoList.findFirst({
      where: { id, userId, hidden: false },
    });
    if (!list) throw new NotFoundException('Lista não encontrada.');
    return list;
  }

  private async assertFreeName(
    userId: string,
    name: string,
    exceptId?: string,
  ) {
    const wanted = normalizeName(name);
    const lists = await this.prisma.todoList.findMany({
      where: { userId, hidden: false },
    });
    if (
      lists.some(
        (list) => list.id !== exceptId && normalizeName(list.name) === wanted,
      )
    ) {
      throw new ConflictException(`Já existe a lista "${name}".`);
    }
  }
}

/** Sem espaços à volta, vazios nem repetidos. */
const cleanLinks = (links: string[] = []) => [
  ...new Set(links.map((link) => link.trim()).filter(Boolean)),
];

const cleanName = (name: string) => {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) throw new BadRequestException('Falta o nome da lista.');
  return clean;
};
