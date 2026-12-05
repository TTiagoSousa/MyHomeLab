import { CronJob } from 'src/generated/prisma/client/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { AutomaticBudgetError } from 'src/ai-credential/helpers/automaticBudgetError';
import { CRON_JOBS, cronJob } from '../cron-job.registry';
import { runCronJob } from './runCronJob';
import { AUTO_PAUSE_AFTER } from './cronBackoff';

const row = (key: string, extra: Partial<CronJob> = {}): CronJob =>
  ({
    id: 'job-1',
    userId: 'user-1',
    accountId: 'acc-1',
    key,
    intervalMinutes: 60,
    enabled: true,
    failCount: 0,
    pausedReason: null,
    ...extra,
  }) as CronJob;

const prismaMock = (base: CronJob) => {
  const update = jest.fn(({ data }: { data: Partial<CronJob> }) =>
    Promise.resolve({ ...base, ...data }),
  );
  const create = jest.fn(() => Promise.resolve({}));
  return {
    update,
    create,
    prisma: {
      cronJob: { update },
      cronJobRun: {
        create,
        findMany: () => Promise.resolve([]),
        deleteMany: jest.fn(),
      },
    } as unknown as PrismaService,
  };
};

const context = {
  accountId: 'acc-1',
  serverConnectionId: null,
  userId: 'user-1',
  accounts: {} as never,
  diskAlerts: {} as never,
  connected: {} as never,
  email: {} as never,
};

describe('runCronJob', () => {
  const job = CRON_JOBS[0];
  const original = job.run;
  afterEach(() => (job.run = original));

  it('grava o número devolvido, uma linha no histórico e a próxima vez marcada', async () => {
    job.run = () => Promise.resolve({ count: 3 });
    const base = row(job.key, { failCount: 2 });
    const { prisma, create } = prismaMock(base);
    const next = new Date('2026-12-04T11:00:00Z');
    const { row: saved } = await runCronJob(base, context, prisma, { next });
    expect(saved.lastOk).toBe(true);
    expect(saved.lastCount).toBe(3);
    expect(saved.lastError).toBeNull();
    expect(saved.failCount).toBe(0);
    expect(saved.nextRunAt).toBe(next);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('sem a próxima vez marcada, conta um intervalo a partir de agora', async () => {
    job.run = () => Promise.resolve({ count: 1 });
    const base = row(job.key);
    const { prisma } = prismaMock(base);
    const { row: saved } = await runCronJob(base, context, prisma);
    expect(saved.nextRunAt!.getTime() - saved.lastRunAt!.getTime()).toBe(
      60 * 60_000,
    );
  });

  it('grava o erro, soma a falha e continua a marcar a próxima vez', async () => {
    job.run = () => Promise.reject(new Error('AdGuard em baixo'));
    const base = row(job.key);
    const { prisma } = prismaMock(base);
    const outcome = await runCronJob(base, context, prisma);
    expect(outcome.row.lastOk).toBe(false);
    expect(outcome.row.lastError).toBe('AdGuard em baixo');
    expect(outcome.row.failCount).toBe(1);
    expect(outcome.row.nextRunAt).not.toBeNull();
    expect(outcome.autoPaused).toBe(false);
  });

  it('à 10.ª falha seguida pausa sozinha', async () => {
    job.run = () => Promise.reject(new Error('sempre em baixo'));
    const base = row(job.key, { failCount: AUTO_PAUSE_AFTER - 1 });
    const { prisma } = prismaMock(base);
    const outcome = await runCronJob(base, context, prisma);
    expect(outcome.autoPaused).toBe(true);
    expect(outcome.row.enabled).toBe(false);
    expect(outcome.row.pausedReason).toBe('failures');
    expect(outcome.row.nextRunAt).toBeNull();
  });

  it('passa o tempo limite: fica falhada', async () => {
    job.run = () => new Promise(() => undefined);
    const base = row(job.key);
    const { prisma } = prismaMock(base);
    const outcome = await runCronJob(base, context, prisma, { timeoutMs: 5 });
    expect(outcome.row.lastOk).toBe(false);
    expect(outcome.row.lastError).toContain('tempo limite');
  });

  it('o limite da IA trava as tarefas com IA sem contar como falha', async () => {
    const summary = cronJob('gmail.summary')!;
    const run = jest.fn();
    const originalSummary = summary.run;
    summary.run = run;
    try {
      const base = row(summary.key, { failCount: 0, intervalMinutes: 360 });
      const { prisma } = prismaMock(base);
      const outcome = await runCronJob(base, context, prisma, {
        gate: () => Promise.reject(new AutomaticBudgetError(12, 10)),
      });
      expect(run).not.toHaveBeenCalled();
      expect(outcome.budget).toBe(true);
      expect(outcome.row.lastOk).toBe(false);
      expect(outcome.row.failCount).toBe(0);
      expect(outcome.row.lastError).toContain('Limite da IA');
    } finally {
      summary.run = originalSummary;
    }
  });

  it('uma tarefa que saiu do registo fica com o aviso', async () => {
    const base = row('apagada.tarefa');
    const { prisma } = prismaMock(base);
    const { row: saved } = await runCronJob(base, context, prisma);
    expect(saved.lastOk).toBe(false);
    expect(saved.lastError).toBe('Esta tarefa já não existe.');
  });
});
