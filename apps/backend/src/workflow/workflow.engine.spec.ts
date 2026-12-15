/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */
import { WorkflowEngine } from './engine/workflow.engine';
import { WorkflowService } from './workflow.service';
import { fakePrisma } from './testing/fakePrisma';
import { parseGraph } from './helpers/parseGraph';
import { runSubworkflow } from './nodes/runSubworkflow';
import { NodeContext } from './nodes/nodeContext';

const notifications = {
  openUserSubject: jest.fn(() => Promise.resolve()),
  resolveUserSubject: jest.fn(() => Promise.resolve()),
};

/** O motor com a base em memória; o resto das dependências não é usado por estes nós. */
function setup() {
  const prisma = fakePrisma();
  const service = new WorkflowService(prisma, notifications as any, {} as any);
  const engine = new WorkflowEngine(
    prisma,
    {} as any,
    notifications as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    service,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
  );
  return { prisma, service, engine };
}

/** "Quando" com uma lista → "Para cada" (cada volta dobra o item) → no fim conta os resultados. */
const loopGraph = () =>
  parseGraph(
    [
      { id: 'quando', type: 'trigger', config: { mode: 'manual' } },
      {
        id: 'cada',
        type: 'forEach',
        config: { items: '{{quando.list}}', concurrency: 2 },
      },
      {
        id: 'dobro',
        type: 'set',
        config: { fields: [{ name: 'valor', value: '{{cada.item}}' }] },
      },
      {
        id: 'fim',
        type: 'set',
        config: {
          fields: [
            { name: 'total', value: '{{cada.results | count}}' },
            { name: 'falhadas', value: '{{cada.failed}}' },
          ],
        },
      },
    ],
    [
      { from: 'quando', to: 'cada' },
      { from: 'cada', port: 'item', to: 'dobro' },
      { from: 'cada', port: 'out', to: 'fim' },
    ],
  );

describe('motor: "Para cada" com voltas e a mãe à espera', () => {
  it('cria as voltas na fila sem a lista inteira, espera por elas e segue com os results', async () => {
    const { prisma, engine } = setup();
    const graph = loopGraph();
    prisma.db.workflows.push({
      id: 'wf1',
      userId: 'u1',
      name: 'Voltas',
      prompt: '',
      agentKey: null,
      docIds: [],
      settings: {},
      nodes: graph.nodes,
      edges: graph.edges,
    });
    const parent = await prisma.workflowRun.create({
      data: {
        workflowId: 'wf1',
        userId: 'u1',
        status: 'RUNNING',
        trigger: 'manual',
        triggerData: { data: { list: ['a', 'b', 'c'] } },
        graph,
        pending: ['quando'],
      },
    });

    await engine.advance(parent.id);
    expect(parent.status).toBe('WAITING');
    expect(parent.waitUntil).toBeNull();
    const children = prisma.db.runs.filter(
      (run: any) => run.parentRunId === parent.id,
    );
    expect(children).toHaveLength(3);
    expect(children.every((run: any) => run.status === 'QUEUED')).toBe(true);
    expect(children[1].seed.cada).toEqual({ item: 'b', index: 1, count: 3 });
    expect(JSON.stringify(children[1].seed)).not.toContain('"items"');
    expect(children[0].triggerData).toMatchObject({
      parentNodeId: 'cada',
      concurrency: 2,
    });

    // Com voltas por acabar, a mãe não acorda.
    await engine.wakeFinishedParents();
    expect(parent.status).toBe('WAITING');

    for (const child of children) {
      child.status = 'RUNNING';
      await engine.advance(child.id);
      expect(child.status).toBe('DONE');
    }
    await engine.wakeFinishedParents();
    expect(parent.status).toBe('RUNNING');

    await engine.advance(parent.id);
    expect(parent.status).toBe('DONE');
    const loop = prisma.db.steps.find(
      (step: any) => step.runId === parent.id && step.nodeId === 'cada',
    );
    expect(loop.status).toBe('DONE');
    expect(loop.output.results).toEqual([
      { valor: 'a' },
      { valor: 'b' },
      { valor: 'c' },
    ]);
    const end = prisma.db.steps.find(
      (step: any) => step.runId === parent.id && step.nodeId === 'fim',
    );
    expect(end.output).toEqual({ total: 3, falhadas: 0 });
    // Os passos de dentro da volta nunca correm na mãe.
    expect(
      prisma.db.steps.some(
        (step: any) => step.runId === parent.id && step.nodeId === 'dobro',
      ),
    ).toBe(false);
  });

  it('um passo já feito cuja fila não chegou a ser guardada segue pela saída que deu', async () => {
    const { prisma, engine } = setup();
    const graph = loopGraph();
    prisma.db.workflows.push({
      id: 'wf1',
      userId: 'u1',
      name: 'Voltas',
      prompt: '',
      agentKey: null,
      docIds: [],
      settings: {},
    });
    const run = await prisma.workflowRun.create({
      data: {
        workflowId: 'wf1',
        userId: 'u1',
        status: 'RUNNING',
        trigger: 'manual',
        triggerData: { data: { list: [] } },
        graph,
        pending: ['quando'],
      },
    });
    // O "Quando" ficou feito, mas o reinício apanhou a fila ainda com ele.
    await prisma.workflowRunStep.create({
      data: {
        runId: run.id,
        nodeId: 'quando',
        nodeName: 'Quando',
        nodeType: 'trigger',
        status: 'DONE',
        port: 'out',
        output: { list: [] },
      },
    });
    await engine.advance(run.id);
    expect(
      prisma.db.steps.filter(
        (step: any) => step.runId === run.id && step.nodeId === 'quando',
      ),
    ).toHaveLength(1);
    const loop = prisma.db.steps.find(
      (step: any) => step.runId === run.id && step.nodeId === 'cada',
    );
    expect(loop.output).toMatchObject({ count: 0, results: [] });
    expect(run.status).toBe('DONE');
  });
});

describe('motor: "Correr workflow" à espera do outro', () => {
  it('cria a execução do outro com os dados e a cadeia, espera e segue com o que ele deu', async () => {
    const { prisma, engine } = setup();
    const caller = parseGraph(
      [
        { id: 'quando', type: 'trigger', config: { mode: 'manual' } },
        {
          id: 'chamar',
          type: 'subworkflow',
          config: { workflowId: 'wfB', input: '{"n": 7}' },
        },
        {
          id: 'fim',
          type: 'set',
          config: { fields: [{ name: 'veio', value: '{{chamar.dobro}}' }] },
        },
      ],
      [
        { from: 'quando', to: 'chamar' },
        { from: 'chamar', to: 'fim' },
      ],
    );
    const called = parseGraph(
      [
        { id: 'quando', type: 'trigger', config: { mode: 'called' } },
        {
          id: 'calc',
          type: 'set',
          config: { fields: [{ name: 'dobro', value: '{{quando.n}}' }] },
        },
      ],
      [{ from: 'quando', to: 'calc' }],
    );
    const base = { userId: 'u1', prompt: '', agentKey: null, docIds: [] };
    prisma.db.workflows.push(
      { ...base, id: 'wfA', name: 'A', settings: {}, ...caller },
      { ...base, id: 'wfB', name: 'B', settings: {}, ...called },
    );
    const run = await prisma.workflowRun.create({
      data: {
        workflowId: 'wfA',
        userId: 'u1',
        status: 'RUNNING',
        trigger: 'manual',
        triggerData: {},
        graph: caller,
        pending: ['quando'],
      },
    });
    await engine.advance(run.id);
    expect(run.status).toBe('WAITING');
    const sub = prisma.db.runs.find((item: any) => item.parentRunId === run.id);
    expect(sub).toMatchObject({
      workflowId: 'wfB',
      trigger: 'subworkflow',
      status: 'QUEUED',
      triggerData: {
        data: { n: 7 },
        callChain: ['wfA'],
        parentNodeId: 'chamar',
      },
    });
    sub.status = 'RUNNING';
    await engine.advance(sub.id);
    expect(sub.status).toBe('DONE');
    await engine.wakeFinishedParents();
    await engine.advance(run.id);
    expect(run.status).toBe('DONE');
    const end = prisma.db.steps.find(
      (step: any) => step.runId === run.id && step.nodeId === 'fim',
    );
    expect(end.output).toEqual({ veio: 7 });
  });
});

describe('serviço: repetir e cancelar', () => {
  it('"retry" guarda os outros ramos por correr e o que seguiu pela saída "erro"', async () => {
    const { prisma, service } = setup();
    prisma.db.workflows.push({ id: 'wf1', userId: 'u1', name: 'W' });
    const old = await prisma.workflowRun.create({
      data: {
        workflowId: 'wf1',
        userId: 'u1',
        status: 'FAILED',
        trigger: 'manual',
        triggerData: {},
        graph: {
          nodes: [{ id: 'quando', type: 'trigger', config: {} }],
          edges: [],
        },
        pending: ['b', 'c', 'quando'],
      },
    });
    const step = (data: Record<string, unknown>) =>
      prisma.workflowRunStep.create({ data: { runId: old.id, ...data } });
    await step({ nodeId: 'quando', status: 'DONE', output: { x: 1 } });
    await step({
      nodeId: 'a',
      status: 'FAILED',
      port: 'erro',
      output: { error: 'falhou mas seguiu' },
    });
    await step({ nodeId: 'b', status: 'FAILED', error: 'rebentou' });

    const retry = await service.restartRun('u1', old.id, 'retry');
    expect(retry.pending).toEqual(['b', 'c']);
    expect(retry.seed).toEqual({
      quando: { x: 1 },
      a: { error: 'falhou mas seguiu' },
    });
    expect(retry.trigger).toBe('retry');
  });

  it('sem passo falhado (um "Parar" com falha) explica em vez de repetir', async () => {
    const { prisma, service } = setup();
    const old = await prisma.workflowRun.create({
      data: {
        workflowId: 'wf1',
        userId: 'u1',
        status: 'FAILED',
        trigger: 'manual',
        graph: {
          nodes: [{ id: 'quando', type: 'trigger', config: {} }],
          edges: [],
        },
      },
    });
    await expect(service.restartRun('u1', old.id, 'retry')).rejects.toThrow(
      /Correr de novo/,
    );
  });

  it('uma volta de um "Para cada" não se corre sozinha', async () => {
    const { prisma, service } = setup();
    const child = await prisma.workflowRun.create({
      data: {
        workflowId: 'wf1',
        userId: 'u1',
        status: 'DONE',
        trigger: 'forEach',
        graph: { nodes: [], edges: [] },
      },
    });
    await expect(service.restartRun('u1', child.id, 'rerun')).rejects.toThrow(
      /execução de origem/,
    );
  });

  it('cancelar a mãe cancela as voltas e os workflows chamados que ainda corriam', async () => {
    const { prisma, service } = setup();
    prisma.db.workflows.push({ id: 'wf1', userId: 'u1', name: 'W' });
    const run = (data: Record<string, unknown>) =>
      prisma.workflowRun.create({
        data: {
          workflowId: 'wf1',
          userId: 'u1',
          graph: { nodes: [], edges: [] },
          ...data,
        },
      });
    const parent = await run({ status: 'WAITING', trigger: 'manual' });
    const loop = await run({
      status: 'RUNNING',
      trigger: 'forEach',
      parentRunId: parent.id,
    });
    const queued = await run({
      status: 'QUEUED',
      trigger: 'forEach',
      parentRunId: parent.id,
    });
    const finished = await run({
      status: 'DONE',
      trigger: 'forEach',
      parentRunId: parent.id,
    });
    const called = await run({
      status: 'RUNNING',
      trigger: 'subworkflow',
      parentRunId: loop.id,
    });
    const retry = await run({
      status: 'RUNNING',
      trigger: 'retry',
      parentRunId: parent.id,
    });
    await prisma.workflowRunStep.create({
      data: { runId: called.id, nodeId: 'x', status: 'RUNNING' },
    });

    await service.cancelRun('u1', parent.id);
    expect(
      [parent, loop, queued, called].map((item: any) => item.status),
    ).toEqual(['CANCELLED', 'CANCELLED', 'CANCELLED', 'CANCELLED']);
    expect(finished.status).toBe('DONE');
    // Uma repetição é uma execução à parte: não é cancelada com a de origem.
    expect(retry.status).toBe('RUNNING');
    expect(prisma.db.steps[0].status).toBe('SKIPPED');
  });
});

describe('"Correr workflow": sem ciclos nem fundo demais', () => {
  const context = (triggerData: Record<string, unknown>, target: string) =>
    ({
      userId: 'u1',
      runId: 'r1',
      workflow: { id: 'a', name: 'A', settings: {} },
      node: {
        id: 'chamar',
        type: 'subworkflow',
        config: { workflowId: target },
      },
      graph: { nodes: [], edges: [] },
      outputs: {},
      names: {},
      triggerData,
      deps: {
        prisma: {
          workflow: {
            findFirst: () => Promise.resolve({ id: target, name: 'B' }),
          },
        },
      },
    }) as unknown as NodeContext;

  it('recusa chamar-se a si próprio ou um que já está na cadeia', async () => {
    await expect(runSubworkflow(context({}, 'a'))).rejects.toThrow(/cadeia/);
    await expect(
      runSubworkflow(context({ callChain: ['b'] }, 'b')),
    ).rejects.toThrow(/cadeia/);
  });

  it('recusa passar de 3 níveis e aceita até lá', async () => {
    await expect(
      runSubworkflow(context({ callChain: ['x', 'y', 'z'] }, 'b')),
    ).rejects.toThrow(/No máximo 3/);
    const result = await runSubworkflow(
      context({ callChain: ['x', 'y'] }, 'b'),
    );
    expect(result.subworkflow).toEqual({
      workflowId: 'b',
      data: {},
      wait: true,
    });
  });
});

describe('"Recomeçar o workflow" e "Quando uma tarefa entra numa coluna"', () => {
  const graph = () =>
    parseGraph(
      [
        {
          id: 'quando',
          type: 'trigger',
          config: { mode: 'column', stateId: 'col-1' },
        },
        { id: 'recomecar', type: 'stop', config: { status: 'restart' } },
      ],
      [{ from: 'quando', to: 'recomecar' }],
    );
  const workflow = (enabled = true) => ({
    id: 'wf1',
    userId: 'u1',
    name: 'Estudar',
    prompt: '',
    agentKey: null,
    docIds: [],
    settings: {},
    enabled,
    nodes: graph().nodes,
    edges: graph().edges,
  });
  const running = (prisma: any, triggerData: Record<string, unknown> = {}) =>
    prisma.workflowRun.create({
      data: {
        workflowId: 'wf1',
        userId: 'u1',
        status: 'RUNNING',
        trigger: 'manual',
        triggerData,
        graph: graph(),
        pending: ['quando'],
      },
    });

  it('acaba bem e põe outra execução igual na fila, a contar as vezes', async () => {
    const { prisma, engine } = setup();
    prisma.db.workflows.push(workflow());
    const run = await running(prisma);
    await engine.advance(run.id);
    expect(run.status).toBe('DONE');
    const next = prisma.db.runs.filter((item: any) => item.id !== run.id);
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({
      status: 'QUEUED',
      trigger: 'restart',
      triggerData: { restarts: 1, restartedFrom: run.id },
    });
  });

  it('se já há uma execução dele em fila, não cria outra', async () => {
    const { prisma, engine } = setup();
    prisma.db.workflows.push(workflow());
    await prisma.workflowRun.create({
      data: {
        workflowId: 'wf1',
        userId: 'u1',
        status: 'QUEUED',
        trigger: 'column',
        triggerData: {},
        graph: graph(),
        pending: ['quando'],
      },
    });
    const run = await running(prisma);
    await engine.advance(run.id);
    expect(
      prisma.db.runs.filter((item: any) => item.status === 'QUEUED'),
    ).toHaveLength(1);
  });

  it('uma tarefa a entrar na coluna começa o workflow ligado, uma vez e nunca o que a moveu', async () => {
    const { prisma, service } = setup();
    prisma.db.workflows.push(workflow());
    const entry = {
      userId: 'u1',
      taskId: 't1',
      projectId: 'p1',
      stateId: 'col-1',
    };
    await service.startColumnRuns({ ...entry, workflowId: 'wf1' });
    expect(prisma.db.runs).toHaveLength(0);
    await service.startColumnRuns({ ...entry, stateId: 'col-2' });
    expect(prisma.db.runs).toHaveLength(0);
    await service.startColumnRuns(entry);
    await service.startColumnRuns({ ...entry, taskId: 't2' });
    expect(prisma.db.runs).toHaveLength(1);
    expect(prisma.db.runs[0]).toMatchObject({
      trigger: 'column',
      triggerData: { data: { taskId: 't1', stateId: 'col-1' } },
    });
  });

  it('desligado a meio: o "Recomeçar o workflow" não cria outra execução', async () => {
    const { prisma, engine } = setup();
    prisma.db.workflows.push(workflow(false));
    const run = await running(prisma);
    await engine.advance(run.id);
    expect(run.status).toBe('DONE');
    expect(prisma.db.runs).toHaveLength(1);
  });

  it('duas tarefas ao mesmo tempo dão uma execução; um workflow já na cadeia não volta a disparar', async () => {
    const { prisma, service } = setup();
    prisma.db.workflows.push(workflow());
    const entry = {
      userId: 'u1',
      taskId: 't1',
      projectId: 'p1',
      stateId: 'col-1',
    };
    await service.startColumnRuns({ ...entry, columnChain: ['wf1'] });
    expect(prisma.db.runs).toHaveLength(0);
    await Promise.all([
      service.startColumnRuns({ ...entry, columnChain: ['wf9'] }),
      service.startColumnRuns({ ...entry, taskId: 't2' }),
    ]);
    expect(prisma.db.runs).toHaveLength(1);
    expect(prisma.db.runs[0].triggerData).toMatchObject({
      columnChain: ['wf9'],
    });
  });
});

describe('workflow de erro sem ciclos', () => {
  const failing = () =>
    parseGraph(
      [
        { id: 'quando', type: 'trigger', config: { mode: 'manual' } },
        { id: 'parar', type: 'stop', config: { status: 'failed' } },
      ],
      [{ from: 'quando', to: 'parar' }],
    );
  const add = (prisma: any, id: string, onError: string) =>
    prisma.db.workflows.push({
      id,
      userId: 'u1',
      name: id,
      prompt: '',
      agentKey: null,
      docIds: [],
      settings: { onError: { notify: false, workflowId: onError } },
      enabled: true,
      nodes: failing().nodes,
      edges: failing().edges,
    });
  const run = (prisma: any, triggerData: Record<string, unknown>) =>
    prisma.workflowRun.create({
      data: {
        workflowId: 'a',
        userId: 'u1',
        status: 'RUNNING',
        trigger: 'subworkflow',
        triggerData,
        graph: failing(),
        pending: ['quando'],
      },
    });

  it('corre o de erro com a cadeia, mas nunca um que já está na cadeia', async () => {
    const { prisma, engine } = setup();
    add(prisma, 'a', 'b');
    add(prisma, 'b', 'a');
    const first = await run(prisma, {});
    await engine.advance(first.id);
    expect(first.status).toBe('FAILED');
    const errorRun = prisma.db.runs.find(
      (item: any) => item.workflowId === 'b',
    );
    expect(errorRun).toMatchObject({
      trigger: 'error',
      triggerData: { callChain: ['a'] },
    });

    const again = await run(prisma, { callChain: ['b'] });
    await engine.advance(again.id);
    expect(again.status).toBe('FAILED');
    expect(
      prisma.db.runs.filter((item: any) => item.workflowId === 'b'),
    ).toHaveLength(1);
  });

  it('uma falha fora de um passo também falha a execução e corre o de erro', async () => {
    const { prisma, engine } = setup();
    add(prisma, 'a', 'b');
    add(prisma, 'b', 'a');
    const first = await run(prisma, {});
    await engine.failOutside(first.id, 'desenho estragado');
    expect(first).toMatchObject({
      status: 'FAILED',
      error: 'desenho estragado',
    });
    expect(
      prisma.db.runs.filter((item: any) => item.workflowId === 'b'),
    ).toHaveLength(1);
  });
});

describe('teto de tokens por dia', () => {
  it('um passo de IA não corre quando o workflow já gastou o teto de hoje', async () => {
    const { prisma, engine } = setup();
    const graph = parseGraph(
      [
        { id: 'quando', type: 'trigger', config: { mode: 'manual' } },
        { id: 'ia', type: 'ai', config: { task: 'text', retries: 3 } },
      ],
      [{ from: 'quando', to: 'ia' }],
    );
    prisma.db.workflows.push({
      id: 'wf1',
      userId: 'u1',
      name: 'Caro',
      prompt: '',
      agentKey: null,
      docIds: [],
      settings: { maxTokensPerDay: 100, onError: { notify: false } },
      nodes: graph.nodes,
      edges: graph.edges,
    });
    await prisma.workflowRun.create({
      data: {
        workflowId: 'wf1',
        userId: 'u1',
        status: 'DONE',
        trigger: 'manual',
        tokensIn: 80,
        tokensOut: 40,
        startedAt: new Date(),
      },
    });
    const run = await prisma.workflowRun.create({
      data: {
        workflowId: 'wf1',
        userId: 'u1',
        status: 'RUNNING',
        trigger: 'manual',
        triggerData: {},
        graph,
        pending: ['quando'],
      },
    });
    await engine.advance(run.id);
    expect(run.status).toBe('FAILED');
    expect(run.error).toMatch(/teto é 100/);
  });
});

describe('aviso de ligado sem próxima vez', () => {
  it('avisa um gatilho marcado ligado sem nextRunAt e não os manuais', () => {
    const { service } = setup();
    const nodes = (mode: string) => [
      { id: 'quando', type: 'trigger', name: 'Quando', config: { mode } },
    ];
    const base = { edges: [], enabled: true, nextRunAt: null };
    expect(
      service.warnings({ ...base, nodes: nodes('schedule') } as any),
    ).toHaveLength(1);
    expect(
      service.warnings({ ...base, nodes: nodes('manual') } as any),
    ).toHaveLength(0);
    expect(
      service.warnings({
        ...base,
        nodes: nodes('schedule'),
        nextRunAt: new Date(),
      } as any),
    ).toHaveLength(0);
  });
});

describe('nova tentativa de um "Correr workflow" que falhou', () => {
  it('continua a execução chamada do passo que falhou, sem repetir os feitos', async () => {
    const { prisma, engine } = setup();
    const caller = parseGraph(
      [
        { id: 'quando', type: 'trigger', config: { mode: 'manual' } },
        {
          id: 'chamar',
          type: 'subworkflow',
          config: { workflowId: 'wfB', retries: 1 },
        },
      ],
      [{ from: 'quando', to: 'chamar' }],
    );
    const called = parseGraph(
      [
        { id: 'quando', type: 'trigger', config: { mode: 'called' } },
        {
          id: 'feito',
          type: 'set',
          config: { fields: [{ name: 'ok', value: 'sim' }] },
        },
        { id: 'falha', type: 'subworkflow', config: {} },
      ],
      [
        { from: 'quando', to: 'feito' },
        { from: 'feito', to: 'falha' },
      ],
    );
    const base = { userId: 'u1', prompt: '', agentKey: null, docIds: [] };
    prisma.db.workflows.push(
      { ...base, id: 'wfA', name: 'A', settings: {}, ...caller },
      { ...base, id: 'wfB', name: 'B', settings: {}, ...called },
    );
    const run = await prisma.workflowRun.create({
      data: {
        workflowId: 'wfA',
        userId: 'u1',
        status: 'RUNNING',
        trigger: 'manual',
        triggerData: {},
        graph: caller,
        pending: ['quando'],
      },
    });
    await engine.advance(run.id);
    const first = prisma.db.runs.find(
      (item: any) => item.parentRunId === run.id,
    );
    first.status = 'RUNNING';
    await engine.advance(first.id);
    expect(first.status).toBe('FAILED');
    await engine.wakeFinishedParents();
    await engine.advance(run.id);
    expect(run).toMatchObject({ status: 'WAITING', waitUntil: null });
    const retry = prisma.db.runs.find(
      (item: any) => item.parentRunId === run.id && item.id !== first.id,
    );
    expect(retry).toMatchObject({
      status: 'WAITING',
      trigger: 'subworkflow',
      pending: ['falha'],
      triggerData: { parentNodeId: 'chamar' },
    });
    expect(retry.seed.feito).toEqual({ ok: 'sim' });
    expect(retry.waitUntil).toBeInstanceOf(Date);
  });
});
