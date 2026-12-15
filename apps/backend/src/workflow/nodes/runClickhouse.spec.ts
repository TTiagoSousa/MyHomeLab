import { WORKFLOW_TEMPLATES } from '../workflow.templates';
import { isWriteNode } from '../workflow.types';
import { NodeContext } from './nodeContext';
import { runClickhouse } from './runClickhouse';

const select = jest.fn((sql: string): Promise<{ data: unknown[] }> => {
  if (sql.includes('FROM system.databases d')) {
    return Promise.resolve({
      data: [
        {
          name: 'analytics',
          engine: 'Atomic',
          tables: '3',
          rows: '10',
          bytes: '2048',
        },
        {
          name: 'logs',
          engine: 'Atomic',
          tables: '1',
          rows: '5',
          bytes: '512',
        },
      ],
    });
  }
  if (sql.includes("name = 'gone'")) {
    return Promise.resolve({ data: [{ found: 0, tables: 0 }] });
  }
  if (sql.includes("name = 'broken'")) {
    return Promise.reject(new Error('Não foi possível falar com o ClickHouse'));
  }
  return Promise.resolve({ data: [{ found: 1, tables: 3 }] });
});
jest.mock('src/clickhouse/clickhouse.client', () => ({
  ...jest.requireActual<object>('src/clickhouse/clickhouse.client'),
  createClickhouseClient: () => ({
    select: (sql: string) => select(sql),
    whoami: () => Promise.resolve({ user: 'admin', version: '26.3.9.8' }),
  }),
}));

let accounts = [
  {
    id: 'c1',
    isActive: true,
    displayName: 'ClickHouse',
    baseUrl: 'http://clickhouse.test',
    username: 'admin',
    accessToken: 'x',
  },
];
const runUpdatesCronJob = jest.fn(() => Promise.resolve(1));
const openAvailable = jest.fn(() => Promise.resolve([]));
const upsertResult = jest.fn(() => Promise.resolve({}));
const pruneResults = jest.fn(() => Promise.resolve({ count: 0 }));
const markDown = jest.fn(() => Promise.resolve({ count: 2 }));
let openNotices: { id: string; subject: string; connectedAccountId: null }[] =
  [];
const resolveNotices = jest.fn(() => Promise.resolve({ count: 1 }));

const context = (config: Record<string, unknown>) =>
  ({
    userId: 'u1',
    workflow: { id: 'w1', name: 'Teste' },
    node: { id: 'clickhouse', type: 'clickhouse', config },
    outputs: {},
    deps: {
      accounts: { findAllByUser: () => Promise.resolve(accounts) },
      connected: { runUpdatesCronJob },
      updateFlow: { openAvailable },
      prisma: {
        pingResult: {
          upsert: upsertResult,
          deleteMany: pruneResults,
          updateMany: markDown,
        },
        notification: {
          findMany: () => Promise.resolve(openNotices),
          updateMany: resolveNotices,
        },
        todo: { findMany: () => Promise.resolve([]) },
      },
      todos: { closeSubject: jest.fn() },
      board: { updateTask: jest.fn() },
    },
    graph: { nodes: [] },
  }) as unknown as NodeContext;

describe('ClickHouse', () => {
  beforeEach(() => jest.clearAllMocks());

  it('o estado: a versão, o utilizador e as bases criadas', async () => {
    const result = await runClickhouse(context({ operation: 'status.get' }));
    expect(result.output).toEqual({
      version: '26.3.9.8',
      user: 'admin',
      databases: 2,
    });
  });

  it('as bases de dados, com os números', async () => {
    const result = await runClickhouse(
      context({ operation: 'databases.list' }),
    );
    expect(result.output).toMatchObject({
      count: 2,
      names: ['analytics', 'logs'],
      databases: [{ name: 'analytics', tables: 3, rows: 10, bytes: 2048 }, {}],
    });
  });

  it('o ping sem escolha testa todas as bases criadas', async () => {
    const result = await runClickhouse(
      context({ operation: 'databases.ping' }),
    );
    expect(result.output).toMatchObject({ total: 2, downCount: 0 });
    expect(result.summary).toBe('2 a responder');
  });

  it('o ping às escolhidas: a que não existe e a que falha vão em down', async () => {
    const result = await runClickhouse(
      context({
        operation: 'databases.ping',
        databases: ['analytics', 'gone', 'broken'],
      }),
    );
    const output = result.output as {
      downCount: number;
      down: { name: string; error: string; key: string; title: string }[];
    };
    expect(output.downCount).toBe(2);
    expect(output.down.map((item) => item.name)).toEqual(['gone', 'broken']);
    expect(output.down[0]).toMatchObject({
      key: 'db:c1:gone',
      error: 'a base de dados não existe',
      title: 'Base de dados gone em baixo · ClickHouse',
    });
  });

  it('o servidor voltou: fecha o aviso «não responde» deste workflow', async () => {
    openNotices = [
      {
        id: 'n1',
        subject: 'workflow:w1:avisar:c1:*',
        connectedAccountId: null,
      },
    ];
    const result = await runClickhouse(
      context({ operation: 'databases.ping' }),
    );
    openNotices = [];
    expect(resolveNotices).toHaveBeenCalledWith({
      where: { id: { in: ['n1'] }, resolvedAt: null },
      data: { resolvedAt: expect.any(Date) as Date },
    });
    expect(result.output).toMatchObject({ backCount: 1, downCount: 0 });
  });

  it('o nome da base vai entre plicas, sem injeção', async () => {
    await runClickhouse(
      context({ operation: 'databases.ping', databases: ["x' OR 1=1 --"] }),
    );
    expect(select.mock.calls[0][0]).toContain("name = 'x\\' OR 1=1 --'");
  });

  it('guarda o resultado de cada base no PingResult, sem app, e apaga as que saíram', async () => {
    await runClickhouse(context({ operation: 'databases.ping' }));
    expect(pruneResults).toHaveBeenCalledWith({
      where: {
        workflowId: 'w1',
        nodeId: 'clickhouse',
        key: { notIn: ['db:c1:analytics', 'db:c1:logs'] },
      },
    });
    const saved = (
      upsertResult.mock.calls as unknown as [
        { create: Record<string, unknown> },
      ][]
    ).map(([call]) => call.create);
    expect(saved[0]).toMatchObject({
      key: 'db:c1:analytics',
      name: 'analytics',
      host: 'clickhouse.test',
      accountId: null,
      up: true,
    });
  });

  it('sem resposta do servidor, as bases já conhecidas ficam em baixo', async () => {
    select.mockImplementationOnce(() =>
      Promise.reject(new Error('Não foi possível falar com o ClickHouse')),
    );
    const result = await runClickhouse(
      context({ operation: 'databases.ping' }),
    );
    expect(result.output).toMatchObject({ downCount: 1 });
    expect(markDown).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { workflowId: 'w1', nodeId: 'clickhouse' },
      }),
    );
    expect(upsertResult).not.toHaveBeenCalled();
  });

  it('sem ClickHouse ligado explica', async () => {
    const saved = accounts;
    accounts = [];
    await expect(
      runClickhouse(context({ operation: 'status.get' })),
    ).rejects.toThrow('Não há nenhum ClickHouse ligado');
    accounts = saved;
  });

  it('só abrir atualizações escreve', () => {
    expect(
      isWriteNode({
        type: 'clickhouse',
        config: { operation: 'updates.open' },
      }),
    ).toBe(true);
    for (const operation of [
      'status.get',
      'databases.list',
      'databases.ping',
      'updates.list',
    ])
      expect(isWriteNode({ type: 'clickhouse', config: { operation } })).toBe(
        false,
      );
  });

  it('abre a atualização para estudo', async () => {
    await runClickhouse(context({ operation: 'updates.open' }));
    expect(runUpdatesCronJob).toHaveBeenCalledWith('c1', 'u1', 'app', {
      board: false,
      projectId: null,
    });
  });

  it('os modelos: o ramo nas atualizações e o Atualizar o ClickHouse', () => {
    const updates = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'apps-updates',
    )!;
    expect(
      updates.nodes.find((node) => node.id === 'abrirClickhouse'),
    ).toMatchObject({
      type: 'clickhouse',
      y: 3080,
      config: { operation: 'updates.open', accountId: '' },
    });
    const install = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'clickhouse-install',
    )!;
    expect(
      install.nodes.find((node) => node.id === 'pegar')?.config,
    ).toMatchObject({ providers: ['CLICKHOUSE'], parts: ['app'] });
  });
});
