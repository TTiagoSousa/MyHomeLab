/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call */
import { WorkflowRunner } from './workflow.runner';
import { WorkflowService } from '../workflow.service';
import { fakePrisma } from '../testing/fakePrisma';
import { parseGraph } from '../helpers/parseGraph';

const notifications = {
  openUserSubject: jest.fn(() => Promise.resolve()),
  resolveUserSubject: jest.fn(() => Promise.resolve()),
};

/** O runner com a base em memória e um motor de mentira (só conta o que lhe pedem). */
function setup() {
  const prisma = fakePrisma();
  const service = new WorkflowService(prisma, notifications as any, {} as any);
  const engine = {
    advance: jest.fn(() => Promise.resolve()),
    failOutside: jest.fn(() => Promise.resolve()),
  };
  const runner = new WorkflowRunner(
    prisma,
    service,
    engine as any,
    {} as any,
    notifications as any,
    {} as any,
  ) as any;
  return { prisma, engine, runner };
}

const scheduleGraph = (config: Record<string, unknown> = {}) =>
  parseGraph(
    [
      {
        id: 'quando',
        type: 'trigger',
        config: { mode: 'schedule', repeat: 'DAILY', time: '02:00', ...config },
      },
    ],
    [],
  );

const addWorkflow = (prisma: any, extra: Record<string, unknown> = {}) => {
  const graph = scheduleGraph();
  const workflow = {
    id: 'wf1',
    userId: 'u1',
    name: 'Instalar',
    prompt: '',
    agentKey: null,
    docIds: [],
    settings: {},
    enabled: true,
    maxParallel: 1,
    nodes: graph.nodes,
    edges: graph.edges,
    nextRunAt: null as Date | null,
    ...extra,
  };
  prisma.db.workflows.push(workflow);
  return workflow;
};

describe('runner: gatilho "A uma hora"', () => {
  it('corre a hora marcada que passou há pouco e marca a próxima', async () => {
    const { prisma, runner } = setup();
    const workflow = addWorkflow(prisma, {
      nextRunAt: new Date(Date.now() - 5 * 60_000),
    });
    await runner.launchDue();
    expect(prisma.db.runs).toHaveLength(1);
    expect(prisma.db.runs[0].trigger).toBe('schedule');
    expect(workflow.nextRunAt!.getTime()).toBeGreaterThan(Date.now());
  });

  it('salta a hora que passou há horas (o MyHomeLab estava parado) e marca a próxima', async () => {
    const { prisma, runner } = setup();
    const workflow = addWorkflow(prisma, {
      nextRunAt: new Date(Date.now() - 6 * 60 * 60_000),
    });
    await runner.launchDue();
    expect(prisma.db.runs).toHaveLength(0);
    expect(workflow.nextRunAt!.getTime()).toBeGreaterThan(Date.now());
  });

  it('com "corre sempre" (0) corre mesmo atrasado', async () => {
    const { prisma, runner } = setup();
    const graph = scheduleGraph({ maxLateMinutes: 0 });
    addWorkflow(prisma, {
      nodes: graph.nodes,
      nextRunAt: new Date(Date.now() - 6 * 60 * 60_000),
    });
    await runner.launchDue();
    expect(prisma.db.runs).toHaveLength(1);
  });
});

describe('runner: dar a vez às execuções em fila', () => {
  const run = (status: string) => ({
    data: {
      workflowId: 'wf1',
      userId: 'u1',
      status,
      trigger: 'column',
      triggerData: {},
      graph: {},
      pending: [],
    },
  });

  it('sem "uma de cada vez", uma execução à espera não ocupa a vez', async () => {
    const { prisma, runner } = setup();
    addWorkflow(prisma);
    await prisma.workflowRun.create(run('WAITING'));
    const queued = await prisma.workflowRun.create(run('QUEUED'));
    await runner.promoteQueued();
    expect(queued.status).toBe('RUNNING');
  });

  it('com "uma de cada vez, mesmo à espera", a seguinte espera que a anterior acabe', async () => {
    const { prisma, runner } = setup();
    addWorkflow(prisma, { settings: { serial: true }, maxParallel: 3 });
    const waiting = await prisma.workflowRun.create(run('WAITING'));
    const queued = await prisma.workflowRun.create(run('QUEUED'));
    await runner.promoteQueued();
    expect(queued.status).toBe('QUEUED');
    waiting.status = 'DONE';
    await runner.promoteQueued();
    expect(queued.status).toBe('RUNNING');
  });
});

describe('runner: erros fora de um passo', () => {
  it('uma falha passageira da base não falha a execução; à 3.ª seguida falha', async () => {
    const { engine, runner } = setup();
    const error = Object.assign(new Error('Transaction API error'), {
      code: 'P2028',
    });
    await runner.onAdvanceError('run1', error);
    await runner.onAdvanceError('run1', error);
    expect(engine.failOutside).not.toHaveBeenCalled();
    await runner.onAdvanceError('run1', error);
    expect(engine.failOutside).toHaveBeenCalledWith(
      'run1',
      'Transaction API error',
    );
  });

  it('um erro que não passa sozinho falha logo', async () => {
    const { engine, runner } = setup();
    await runner.onAdvanceError('run2', new Error('desenho estragado'));
    expect(engine.failOutside).toHaveBeenCalledWith(
      'run2',
      'desenho estragado',
    );
  });
});
