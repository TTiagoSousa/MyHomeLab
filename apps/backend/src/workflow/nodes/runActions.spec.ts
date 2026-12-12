import { NodeContext } from './nodeContext';
import { runBoard, runNotify, runTodo } from './runActions';

const openUserSubject = jest.fn(() => Promise.resolve());
const openSubject = jest.fn(() =>
  Promise.resolve({ id: 't1', title: 'X', listId: 'l1', parentId: 'p1' }),
);
const ensureList = jest.fn(() =>
  Promise.resolve({ id: 'l2', name: 'Servidores', parentId: null }),
);
const ensureSubList = jest.fn(() =>
  Promise.resolve({ id: 's2', name: 'Em baixo', parentId: 'l2' }),
);
const create = jest.fn(
  (_user: string, input: { listId: string; parentId: string | null }) =>
    Promise.resolve({ id: 't2', title: 'Y', ...input }),
);

let existing: { id: string; title: string; number?: number } | null = null;
const createTask = jest.fn(() =>
  Promise.resolve({ id: 'b1', number: 7, title: 'X' }),
);
const findFirst = jest.fn(() => Promise.resolve(existing));

const context = (type: string, config: Record<string, unknown>) =>
  ({
    userId: 'u1',
    runId: 'r1',
    workflow: { id: 'w1', name: 'Serviços' },
    node: { id: 'n1', type, config },
    outputs: { cada: { item: { key: 'nc', name: 'Nextcloud' } } },
    deps: {
      prisma: {
        notification: { findFirst },
        todo: { findFirst },
        boardTask: { findFirst },
        todoList: {
          findFirst: () =>
            Promise.resolve({ id: 'l9', name: 'Casa', parentId: null }),
        },
      },
      board: { createTask },
      notifications: { openUserSubject },
      todos: { openSubject, ensureList, ensureSubList, create },
    },
  }) as unknown as NodeContext;

describe('Notificar e Tarefas', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    existing = null;
  });

  it('"Só se não existir": com um aviso, uma tarefa ou uma tarefa do quadro abertos com o mesmo título, não cria', async () => {
    existing = { id: 'e1', title: 'Nextcloud em baixo', number: 3 };
    const notice = await runNotify(
      context('notify', {
        title: '{{cada.item.name}} em baixo',
        skipIfExists: true,
      }),
    );
    const todo = await runTodo(
      context('todo', {
        listId: 'l1',
        title: '{{cada.item.name}} em baixo',
        skipIfExists: true,
      }),
    );
    const task = await runBoard(
      context('board', {
        projectId: 'p1',
        title: '{{cada.item.name}} em baixo',
        skipIfExists: true,
      }),
    );
    expect(notice.output).toMatchObject({ skipped: true });
    expect(todo.output).toMatchObject({ skipped: true, todoId: 'e1' });
    expect(task.output).toMatchObject({ skipped: true, taskId: 'e1' });
    expect(openUserSubject).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(createTask).not.toHaveBeenCalled();
  });

  it('"Só se não existir" sem nada aberto: cria a tarefa no quadro', async () => {
    const task = await runBoard(
      context('board', { projectId: 'p1', title: 'X', skipIfExists: true }),
    );
    expect(findFirst).toHaveBeenCalled();
    expect(createTask).toHaveBeenCalled();
    expect(task.output).toMatchObject({ taskId: 'b1' });
  });

  it('Notificar como "Serviço em baixo", um por serviço', async () => {
    await runNotify(
      context('notify', {
        kind: 'serviceDown',
        title: '{{cada.item.name}} em baixo',
        dedupeKey: '{{cada.item.key}}',
      }),
    );
    expect(openUserSubject).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'SERVICE_DOWN',
        subject: 'workflow:w1:n1:nc',
        title: 'Nextcloud em baixo',
      }),
    );
  });

  it('Tarefas com "Uma tarefa por": abre (ou reabre) a mesma, na lista pelo nome e na sub-lista', async () => {
    await runTodo(
      context('todo', {
        listMode: 'name',
        listName: 'Servidores',
        parent: 'Em baixo',
        title: '{{cada.item.name}} em baixo',
        dedupeKey: '{{cada.item.key}}',
      }),
    );
    expect(openSubject).toHaveBeenCalledWith(
      'u1',
      'workflow:w1:n1:nc',
      expect.objectContaining({
        list: 'Servidores',
        listId: null,
        parent: 'Em baixo',
        title: 'Nextcloud em baixo',
      }),
    );
    expect(create).not.toHaveBeenCalled();
  });

  it('Tarefas sem chave: cria a lista e a sub-lista se faltarem e uma tarefa nova na sub-lista', async () => {
    const result = await runTodo(
      context('todo', {
        listMode: 'name',
        listName: 'Servidores',
        parent: 'Em baixo',
        title: 'X',
      }),
    );
    expect(ensureList).toHaveBeenCalledWith('u1', 'Servidores');
    expect(ensureSubList).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ id: 'l2' }),
      'Em baixo',
    );
    expect(result.output).toMatchObject({ listId: 's2' });
  });

  it('Tarefas na lista escolhida, como antes', async () => {
    await runTodo(context('todo', { listId: 'l9', title: 'X' }));
    expect(ensureList).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ listId: 'l9' }),
      'Workflow Serviços',
    );
  });

  it('Tarefas pelo nome sem nome explica', async () => {
    await expect(
      runTodo(context('todo', { listMode: 'name', listName: '' })),
    ).rejects.toThrow('Põe o nome da lista');
  });
});
