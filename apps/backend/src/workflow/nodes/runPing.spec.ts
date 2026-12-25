import { isWriteNode } from '../workflow.types';
import { pingTitle } from '../helpers/pingTitle';
import { NodeContext } from './nodeContext';
import { runPing } from './runPing';

const down = new Set<string>();
jest.mock('src/service-monitor/helpers/checkTarget', () => ({
  checkTarget: (_kind: string, url: string) =>
    Promise.resolve(
      down.has(url)
        ? { up: false, latencyMs: null, error: 'Não respondeu em 10 s' }
        : { up: true, latencyMs: 40, error: null },
    ),
}));

const accounts = [
  {
    id: 'nc',
    provider: 'NEXTCLOUD',
    isActive: true,
    serverConnectionId: 's1',
    guestVmid: 101,
    baseUrl: 'https://cloud.example.com',
    caldavUrl: null,
    label: 'Nextcloud',
  },
  {
    id: 'ag',
    provider: 'ADGUARD',
    isActive: true,
    serverConnectionId: 's1',
    guestVmid: 100,
    baseUrl: 'http://192.168.1.10',
    caldavUrl: null,
    label: 'AdGuard',
  },
  {
    id: 'zb',
    provider: 'ZIGBEE_DONGLE',
    isActive: true,
    serverConnectionId: null,
    guestVmid: null,
    baseUrl: 'http://192.0.2.10',
    caldavUrl: null,
    displayName: 'Dongle',
    label: 'Dongle',
  },
  {
    id: 'other',
    provider: 'TREK',
    isActive: true,
    serverConnectionId: 's2',
    guestVmid: 118,
    baseUrl: 'https://trek.example.com',
    caldavUrl: null,
    label: 'TREK',
  },
];

let openNotices: {
  id?: string;
  subject: string | null;
  connectedAccountId?: string;
}[] = [];
let openTodos: { subject: string }[] = [];
let graphNodes: { type: string; config?: Record<string, unknown> }[] = [];
let boardTasks: { id: string }[] = [];
let previous: { output: unknown } | null = null;
const openUserSubject = jest.fn(() => Promise.resolve());
const openSubject = jest.fn(() => Promise.resolve({ id: 't1' }));
const saveMonitor = jest.fn(() => Promise.resolve({ count: 1 }));
const savePing = jest.fn(() => Promise.resolve({}));
const prunePing = jest.fn(() => Promise.resolve({ count: 0 }));
const resolveNotices = jest.fn(() => Promise.resolve({ count: 1 }));
const closeSubject = jest.fn(() => Promise.resolve({ id: 't1' }));
const updateTask = jest.fn(() => Promise.resolve({}));
const findBoardTasks = jest.fn(() => Promise.resolve(boardTasks));

const context = (config: Record<string, unknown>) =>
  ({
    userId: 'u1',
    runId: 'r1',
    workflow: { id: 'w1', name: 'Serviços' },
    node: { id: 'ping', type: 'ping', config: { retrySeconds: 1, ...config } },
    graph: { nodes: graphNodes, edges: [] },
    outputs: {},
    deps: {
      prisma: {
        serverConnection: {
          findFirst: () => Promise.resolve({ id: 's1', name: 'Homelab' }),
          findMany: () => Promise.resolve([{ id: 's1', name: 'Homelab' }]),
        },
        notification: {
          findMany: () => Promise.resolve(openNotices),
          updateMany: resolveNotices,
        },
        boardState: { findFirst: () => Promise.resolve({ id: 'done' }) },
        boardTask: { findMany: findBoardTasks },
        todo: { findMany: () => Promise.resolve(openTodos) },
        workflowRunStep: { findFirst: () => Promise.resolve(previous) },
        serviceMonitor: { updateMany: saveMonitor },
        pingResult: { upsert: savePing, deleteMany: prunePing },
      },
      accounts: { findAllByUser: () => Promise.resolve(accounts) },
      notifications: { openUserSubject },
      todos: { openSubject, closeSubject },
      board: { updateTask },
    },
  }) as unknown as NodeContext;

describe('Ping', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    down.clear();
    openNotices = [];
    openTodos = [];
    graphNodes = [];
    boardTasks = [];
    previous = null;
  });

  it('quando volta, fecha a notificação, a tarefa e a do quadro que ainda está na coluna', async () => {
    openNotices = [
      { id: 'n1', subject: 'workflow:w1:avisar:nc' },
      { id: 'n2', subject: null, connectedAccountId: 'nc' },
      { id: 'n3', subject: 'workflow:w1:avisar:ag-outro' },
    ];
    openTodos = [{ subject: 'workflow:w1:tarefa:nc' }];
    graphNodes = [
      { type: 'notify' },
      {
        type: 'board',
        config: { operation: 'task.create', projectId: 'p1', stateId: 'down' },
      },
    ];
    boardTasks = [{ id: 'b1' }];
    const result = await runPing(context({ mode: 'server', serverId: 's1' }));
    expect(result.output).toMatchObject({
      backCount: 1,
      back: [
        {
          key: 'nc',
          title: 'Nextcloud em baixo · Homelab',
          closed: { notifications: 2, tasks: 1, boardTasks: 1 },
        },
      ],
    });
    expect(resolveNotices).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ['n1', 'n2'] }, resolvedAt: null },
      }),
    );
    expect(closeSubject).toHaveBeenCalledWith(
      'u1',
      'workflow:w1:tarefa:nc',
      expect.stringContaining('Voltou a responder'),
    );
    const boardQuery = (
      findBoardTasks.mock.calls as unknown as [
        { where: Record<string, unknown> },
      ][]
    )[0][0].where;
    expect(boardQuery).toMatchObject({
      projectId: 'p1',
      stateId: 'down',
      title: { equals: 'Nextcloud em baixo · Homelab', mode: 'insensitive' },
    });
    expect(updateTask).toHaveBeenCalledWith(
      'u1',
      'b1',
      { stateId: 'done' },
      'MyHomeLab',
      expect.objectContaining({ workflowId: 'w1' }),
    );
  });

  it('no modo apps, pinga as apps dos providers (o dongle, sem servidor) com o id da app', async () => {
    down.add('http://192.0.2.10');
    const result = await runPing(
      context({ mode: 'apps', providers: ['ZIGBEE_DONGLE'], todo: false }),
    );
    expect(result.output).toMatchObject({ total: 1, downCount: 1 });
    const saved = (
      savePing.mock.calls as unknown as [{ create: Record<string, unknown> }][]
    )[0][0].create;
    expect(saved).toMatchObject({ accountId: 'zb', key: 'zb' });
    expect(openUserSubject).toHaveBeenCalledWith(
      expect.objectContaining({ connectedAccountId: 'zb' }),
    );
    await expect(runPing(context({ mode: 'apps' }))).rejects.toThrow(
      'Escolhe as apps',
    );
  });

  it('com "Fechar quando volta" desligado não fecha nada', async () => {
    openNotices = [{ id: 'n1', subject: 'ping:w1:ping:nc' }];
    const result = await runPing(
      context({ mode: 'server', serverId: 's1', closeBack: false }),
    );
    expect(result.output).toMatchObject({ backCount: 1 });
    expect(resolveNotices).not.toHaveBeenCalled();
  });

  it('pinga as apps do servidor e, por cada uma em baixo, abre a notificação e a tarefa na sub-lista', async () => {
    down.add('https://cloud.example.com');
    const result = await runPing(context({ mode: 'server', serverId: 's1' }));
    expect(result.output).toMatchObject({
      total: 2,
      downCount: 1,
      newCount: 1,
    });
    expect(openUserSubject).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: 'ping:w1:ping:nc',
        kind: 'SERVICE_DOWN',
        title: 'Nextcloud em baixo · Homelab',
        connectedAccountId: 'nc',
      }),
    );
    expect(openSubject).toHaveBeenCalledWith(
      'u1',
      'ping:w1:ping:nc',
      expect.objectContaining({
        list: 'Servidores',
        parent: 'Serviços em baixo',
        title: 'Nextcloud em baixo · Homelab',
      }),
    );
  });

  it('guarda o estado de cada app no serviço dela', async () => {
    down.add('https://cloud.example.com');
    await runPing(context({ mode: 'server', serverId: 's1' }));
    const saved = (
      saveMonitor.mock.calls as unknown as [
        { where: { accountId: string }; data: { status: string } },
      ][]
    ).map(([call]) => [call.where.accountId, call.data.status]);
    expect(saved).toEqual(
      expect.arrayContaining([
        ['nc', 'DOWN'],
        ['ag', 'UP'],
      ]),
    );
  });

  it('o que já estava em baixo não se repete, e o que voltou aparece em "back"', async () => {
    down.add('https://cloud.example.com');
    openNotices = [
      { subject: 'ping:w1:ping:nc' },
      { subject: 'ping:w1:ping:ag' },
    ];
    openTodos = [{ subject: 'ping:w1:ping:nc' }];
    const result = await runPing(context({ mode: 'server', serverId: 's1' }));
    expect(result.output).toMatchObject({
      downCount: 1,
      newCount: 0,
      backCount: 1,
    });
    expect(openUserSubject).not.toHaveBeenCalled();
    expect(openSubject).not.toHaveBeenCalled();
  });

  it('só as apps escolhidas, com título, lista e sub-lista dele', async () => {
    down.add('http://192.168.1.10');
    await runPing(
      context({
        mode: 'server',
        serverId: 's1',
        accountIds: ['ag'],
        title: 'Caiu {serviço} (CT {vmid})',
        todoList: 'Casa',
        todoParent: 'Rede',
        notify: false,
      }),
    );
    expect(openUserSubject).not.toHaveBeenCalled();
    expect(openSubject).toHaveBeenCalledWith(
      'u1',
      'ping:w1:ping:ag',
      expect.objectContaining({
        list: 'Casa',
        parent: 'Rede',
        title: 'Caiu AdGuard (CT 100)',
      }),
    );
  });

  it('uma lista de endereços, com host:porta', async () => {
    down.add('192.168.1.20:22');
    const result = await runPing(
      context({
        mode: 'urls',
        urls: 'https://a.example.com\n192.168.1.20:22\nnão é endereço',
        todo: false,
      }),
    );
    expect(result.output).toMatchObject({ total: 2, downCount: 1 });
    expect(openUserSubject).toHaveBeenCalledWith(
      expect.objectContaining({ title: '192.168.1.20:22 em baixo' }),
    );
  });

  it('só testar: compara com a execução anterior (para os passos seguintes notificarem)', async () => {
    down.add('https://cloud.example.com');
    down.add('http://192.168.1.10');
    previous = {
      output: { down: [{ key: 'nc' }, { key: 'other' }] },
    };
    const result = await runPing(
      context({ mode: 'server', serverId: 's1', notify: false, todo: false }),
    );
    expect(result.output).toMatchObject({ downCount: 2, newCount: 1 });
    expect(
      (result.output as { newDown: { key: string }[] }).newDown[0].key,
    ).toBe('ag');
    expect(openUserSubject).not.toHaveBeenCalled();
    expect(openSubject).not.toHaveBeenCalled();
  });

  it('com os passos Notificar/Tarefas: uma tarefa aberta de outro passo ou o aviso de outro workflow contam como já em baixo', async () => {
    down.add('https://cloud.example.com');
    down.add('http://192.168.1.10');
    graphNodes = [{ type: 'ping' }, { type: 'notify' }, { type: 'todo' }];
    openTodos = [{ subject: 'workflow:w1:tarefa:nc' }];
    openNotices = [{ subject: null, connectedAccountId: 'ag' }];
    const result = await runPing(
      context({ mode: 'server', serverId: 's1', notify: false, todo: false }),
    );
    expect(result.output).toMatchObject({ downCount: 2, newCount: 0 });
    expect((result.output as { down: Record<string, unknown>[] }).down).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'nc', taskOpen: true }),
        expect.objectContaining({ key: 'ag', notificationOpen: true }),
      ]),
    );
  });

  it('só cria o que falta: com a tarefa aberta, abre só a notificação', async () => {
    down.add('https://cloud.example.com');
    openTodos = [{ subject: 'ping:w1:ping:nc' }];
    await runPing(context({ mode: 'server', serverId: 's1' }));
    expect(openUserSubject).toHaveBeenCalledTimes(1);
    expect(openSubject).not.toHaveBeenCalled();
  });

  it('guarda o último resultado de cada alvo (com o host) e apaga os que saíram do passo', async () => {
    down.add('192.168.1.1:53');
    await runPing(
      context({
        mode: 'urls',
        urls: 'https://192.168.1.1\n192.168.1.1:53',
        notify: false,
        todo: false,
      }),
    );
    expect(prunePing).toHaveBeenCalledWith({
      where: {
        workflowId: 'w1',
        nodeId: 'ping',
        key: { notIn: ['https://192.168.1.1', '192.168.1.1:53'] },
      },
    });
    const saved = (
      savePing.mock.calls as unknown as [
        { create: { key: string; host: string; up: boolean } },
      ][]
    ).map(([call]) => call.create);
    expect(saved).toEqual([
      expect.objectContaining({
        key: 'https://192.168.1.1',
        host: '192.168.1.1',
        up: true,
      }),
      expect.objectContaining({
        key: '192.168.1.1:53',
        host: '192.168.1.1',
        up: false,
      }),
    ]);
  });

  it('sem endereço explica', async () => {
    await expect(runPing(context({ mode: 'url', url: '' }))).rejects.toThrow(
      'Põe um endereço',
    );
  });

  it('só escreve com notificação ou tarefa ligadas', () => {
    expect(isWriteNode({ type: 'ping', config: {} })).toBe(true);
    expect(
      isWriteNode({ type: 'ping', config: { notify: false, todo: false } }),
    ).toBe(false);
  });

  it('o título: marcadores com e sem acento e separadores que somem quando vazios', () => {
    const values = {
      service: 'Nextcloud',
      server: '',
      url: 'https://x',
      error: 'erro',
      vmid: null,
    };
    expect(pingTitle('', values)).toBe('Nextcloud em baixo');
    expect(pingTitle('{servico} — {servidor} — {erro}', values)).toBe(
      'Nextcloud — erro',
    );
  });
});
