/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/require-await */
import { WorkflowEngine } from './engine/workflow.engine';
import { WorkflowService } from './workflow.service';
import { fakePrisma } from './testing/fakePrisma';
import { parseGraph } from './helpers/parseGraph';
import { NODE_RUNNERS } from './nodes/nodeRunners';
import { NodeRunner } from './nodes/nodeContext';
import { missedBy } from './helpers/missedSchedule';
import { isTransientDbError, withDbRetry } from './helpers/transientDbError';
import { isRepeatableWrite } from './helpers/repeatableWrite';
import { retryPlan } from './helpers/retryPlan';

const notifications = {
  openUserSubject: jest.fn(() => Promise.resolve()),
  resolveUserSubject: jest.fn(() => Promise.resolve()),
};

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
    {} as any,
  );
  return { prisma, service, engine };
}

/** Troca o runner de um tipo durante um teste (o "Avisar" faz de passo que falha ou pendura). */
const original = NODE_RUNNERS.notify;
const useNotify = (runner: NodeRunner) => {
  NODE_RUNNERS.notify = runner;
};
afterEach(() => {
  NODE_RUNNERS.notify = original;
  notifications.openUserSubject.mockClear();
});

const addWorkflow = (
  prisma: any,
  graph: ReturnType<typeof parseGraph>,
  extra: Record<string, unknown> = {},
) =>
  prisma.db.workflows.push({
    id: 'wf1',
    userId: 'u1',
    name: 'Apps',
    prompt: '',
    agentKey: null,
    docIds: [],
    settings: {},
    enabled: true,
    nodes: graph.nodes,
    edges: graph.edges,
    ...extra,
  });

const startRunning = (
  prisma: any,
  graph: ReturnType<typeof parseGraph>,
  triggerData: Record<string, unknown> = {},
) =>
  prisma.workflowRun.create({
    data: {
      workflowId: 'wf1',
      userId: 'u1',
      status: 'RUNNING',
      trigger: 'manual',
      triggerData,
      graph,
      pending: ['quando'],
    },
  });

/** Quando → Avisar (falha) → Fim; com `onFail` no Avisar. */
const failingGraph = (onFail?: string) =>
  parseGraph(
    [
      { id: 'quando', type: 'trigger', config: { mode: 'manual' } },
      {
        id: 'app',
        type: 'notify',
        config: { title: 'x', ...(onFail ? { onFail } : {}) },
      },
      {
        id: 'fim',
        type: 'set',
        config: { fields: [{ name: 'ok', value: 'sim' }] },
      },
    ],
    [
      { from: 'quando', to: 'app' },
      { from: 'app', to: 'fim' },
    ],
  );

describe('"Se falhar: continuar"', () => {
  it('o erro fica no passo, a execução segue pela saída normal, acaba bem e avisa', async () => {
    const { prisma, engine } = setup();
    useNotify(async () => {
      throw new Error('Não há nenhum Jellyfin ligado.');
    });
    const graph = failingGraph('continue');
    addWorkflow(prisma, graph);
    const run = await startRunning(prisma, graph);

    await engine.advance(run.id);

    expect(run.status).toBe('DONE');
    const app = prisma.db.steps.find((step: any) => step.nodeId === 'app');
    expect(app).toMatchObject({ status: 'FAILED', port: 'out' });
    const end = prisma.db.steps.find((step: any) => step.nodeId === 'fim');
    expect(end.status).toBe('DONE');
    expect(notifications.openUserSubject).toHaveBeenCalledWith(
      expect.objectContaining({
        title: expect.stringContaining('1 passo(s) falhado(s)'),
      }),
    );
  });

  it('por omissão a execução pára no passo que falhou', async () => {
    const { prisma, engine } = setup();
    useNotify(async () => {
      throw new Error('Token recusado.');
    });
    const graph = failingGraph();
    addWorkflow(prisma, graph);
    const run = await startRunning(prisma, graph);

    await engine.advance(run.id);

    expect(run.status).toBe('FAILED');
    expect(prisma.db.steps.some((step: any) => step.nodeId === 'fim')).toBe(
      false,
    );
  });

  it('uma nova tentativa da execução não volta a correr o passo que continuou', () => {
    const plan = retryPlan(
      [
        {
          nodeId: 'app',
          status: 'FAILED',
          port: 'out',
          output: { error: 'x' },
        },
        { nodeId: 'outra', status: 'FAILED', port: null, output: null },
      ],
      {},
      [],
    );
    expect(plan?.pending).toEqual(['outra']);
    expect(plan?.seed).toHaveProperty('app');
  });
});

describe('cancelar a meio', () => {
  it('aborta o passo que está a correr e ele fica cancelado, não feito', async () => {
    const { prisma, service, engine } = setup();
    let aborted = false;
    useNotify(
      (context) =>
        new Promise((resolve) => {
          context.signal?.addEventListener('abort', () => {
            aborted = true;
            resolve({ output: {}, summary: 'acabou' });
          });
        }),
    );
    const graph = failingGraph();
    addWorkflow(prisma, graph);
    const run = await startRunning(prisma, graph);

    const advancing = engine.advance(run.id);
    await new Promise((resolve) => setTimeout(resolve, 10));
    await service.cancelRun('u1', run.id);
    await advancing;

    expect(aborted).toBe(true);
    expect(run.status).toBe('CANCELLED');
    const app = prisma.db.steps.find((step: any) => step.nodeId === 'app');
    expect(app.status).toBe('SKIPPED');
    expect(prisma.db.steps.some((step: any) => step.nodeId === 'fim')).toBe(
      false,
    );
  });
});

describe('reinício a meio de um passo', () => {
  const graphWith = (operation: string) =>
    parseGraph(
      [
        { id: 'quando', type: 'trigger', config: { mode: 'manual' } },
        { id: 'mail', type: 'gmail', config: { operation } },
      ],
      [{ from: 'quando', to: 'mail' }],
    );

  const interrupted = async (operation: string) => {
    const { prisma, engine } = setup();
    const graph = graphWith(operation);
    addWorkflow(prisma, graph);
    const run = await startRunning(prisma, graph);
    run.pending = ['mail'];
    await prisma.workflowRunStep.create({
      data: { runId: run.id, nodeId: 'mail', nodeName: 'Gmail' },
    });
    await engine.recoverInterrupted();
    return { run, step: prisma.db.steps[0] };
  };

  it('um passo que se pode repetir (arquivar, correr as regras) volta a correr', async () => {
    const { run, step } = await interrupted('message.archive');
    expect(step.status).toBe('FAILED');
    expect(run.status).toBe('RUNNING');
    const rules = await interrupted('rules.run');
    expect(rules.run.status).toBe('RUNNING');
  });

  it('um passo que não se pode repetir (enviar) falha a execução', async () => {
    const { run } = await interrupted('message.send');
    expect(run.status).toBe('FAILED');
  });

  it('um passo que ficou "a correr" de uma volta anterior não fica assim para sempre', async () => {
    const { prisma, engine } = setup();
    const graph = parseGraph(
      [
        { id: 'quando', type: 'trigger', config: { mode: 'manual' } },
        {
          id: 'ler',
          type: 'set',
          config: { fields: [{ name: 'a', value: '1' }] },
        },
      ],
      [{ from: 'quando', to: 'ler' }],
    );
    addWorkflow(prisma, graph);
    const run = await startRunning(prisma, graph);
    run.pending = ['ler'];
    await prisma.workflowRunStep.create({
      data: { runId: run.id, nodeId: 'ler', nodeName: 'Ler' },
    });

    await engine.advance(run.id);

    expect(run.status).toBe('DONE');
    expect(
      prisma.db.steps.filter((step: any) => step.status === 'RUNNING'),
    ).toHaveLength(0);
    expect(
      prisma.db.steps.filter(
        (step: any) => step.nodeId === 'ler' && step.status === 'DONE',
      ),
    ).toHaveLength(1);
  });

  it('marca na lista única quais as escritas que se repetem', () => {
    const node = (type: string, operation: string) =>
      ({ type, config: { operation } }) as any;
    expect(isRepeatableWrite(node('gmail', 'message.addLabel'))).toBe(true);
    expect(isRepeatableWrite(node('gmail', 'message.send'))).toBe(false);
    expect(isRepeatableWrite(node('jellyfin', 'updates.open'))).toBe(true);
    expect(isRepeatableWrite(node('update', 'update.open'))).toBe(true);
    expect(isRepeatableWrite(node('update', 'update.install'))).toBe(false);
  });
});

describe('"Recomeçar o workflow" com o workflow desligado', () => {
  const graph = () =>
    parseGraph(
      [
        { id: 'quando', type: 'trigger', config: { mode: 'manual' } },
        { id: 'recomecar', type: 'stop', config: { status: 'restart' } },
      ],
      [{ from: 'quando', to: 'recomecar' }],
    );

  it('corrido à mão desligado, recomeça até esvaziar (e passa a marca à seguinte)', async () => {
    const { prisma, service, engine } = setup();
    addWorkflow(prisma, graph(), { enabled: false });
    const run = await service.startRun('u1', 'wf1', 'manual');
    expect(run.triggerData).toMatchObject({ manualDrain: true });
    run.status = 'RUNNING';

    await engine.advance(run.id);

    const next = prisma.db.runs.filter((item: any) => item.id !== run.id);
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({
      trigger: 'restart',
      triggerData: { manualDrain: true, restarts: 1 },
    });
  });

  it('desligado a meio de uma cadeia normal: não recomeça e o passo diz porquê', async () => {
    const { prisma, engine } = setup();
    addWorkflow(prisma, graph(), { enabled: false });
    const run = await startRunning(prisma, graph());

    await engine.advance(run.id);

    expect(prisma.db.runs).toHaveLength(1);
    const stop = prisma.db.steps.find(
      (step: any) => step.nodeId === 'recomecar',
    );
    expect(stop.summary).toContain('não recomeçou: o workflow está desligado');
  });
});

describe('falhas passageiras da base', () => {
  it('reconhece os timeouts de transação e as ligações perdidas', () => {
    expect(isTransientDbError({ code: 'P2028' })).toBe(true);
    expect(
      isTransientDbError(
        new Error('Transaction API error: Transaction already closed'),
      ),
    ).toBe(true);
    expect(isTransientDbError(new Error('O workflow já não existe.'))).toBe(
      false,
    );
  });

  it('tenta outra vez numa falha passageira e desiste das outras logo', async () => {
    let calls = 0;
    const value = await withDbRetry(async () => {
      calls += 1;
      if (calls === 1) throw Object.assign(new Error('x'), { code: 'P2028' });
      return 'ok';
    }, [0, 0]);
    expect(value).toBe('ok');
    expect(calls).toBe(2);

    let other = 0;
    await expect(
      withDbRetry(async () => {
        other += 1;
        throw new Error('desenho estragado');
      }, [0, 0]),
    ).rejects.toThrow('desenho estragado');
    expect(other).toBe(1);
  });
});

describe('atraso máximo de "A uma hora"', () => {
  const trigger = (config: Record<string, unknown>) =>
    ({
      id: 'quando',
      type: 'trigger',
      config: { mode: 'schedule', repeat: 'DAILY', time: '02:00', ...config },
    }) as any;
  const at = new Date('2026-12-17T02:00:00Z');
  const minutesLater = (minutes: number) =>
    new Date(at.getTime() + minutes * 60_000);

  it('salta quando passou mais de 30 min (por omissão)', () => {
    expect(missedBy(trigger({}), at, minutesLater(20))).toBeNull();
    expect(missedBy(trigger({}), at, minutesLater(12 * 60))).toBe(720);
  });

  it('respeita o atraso do gatilho; 0 corre sempre; "Uma vez" nunca salta', () => {
    expect(
      missedBy(trigger({ maxLateMinutes: 180 }), at, minutesLater(120)),
    ).toBeNull();
    expect(
      missedBy(trigger({ maxLateMinutes: 0 }), at, minutesLater(600)),
    ).toBeNull();
    expect(
      missedBy(trigger({ repeat: 'ONCE' }), at, minutesLater(600)),
    ).toBeNull();
    expect(
      missedBy(
        { ...trigger({}), config: { mode: 'interval' } },
        at,
        minutesLater(600),
      ),
    ).toBeNull();
  });
});
