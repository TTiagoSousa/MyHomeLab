import { PrismaService } from 'src/prisma/prisma.service';
import { CronJob, Prisma } from 'src/generated/prisma/client/client';
import { isAutomaticBudgetError } from 'src/ai-credential/helpers/automaticBudgetError';
import { CronJobContext, cronJob } from '../cron-job.registry';
import { nextRunAt } from './nextRunAt';
import { AUTO_PAUSE_AFTER, cronBackoffNextRun } from './cronBackoff';

/** Ficam as últimas vezes de cada tarefa. */
export const CRON_RUNS_KEPT = 10;
/** Sem `timeoutMs`: uma tarefa que não acaba em 10 minutos conta como falhada. */
const DEFAULT_TIMEOUT_MS = 10 * 60_000;

const errorText = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, 1000);

export interface RunCronJobOptions {
  /**
   * A próxima vez quando corre bem (já marcada antes de correr); sem isto, um intervalo a
   * contar de agora. null = fica sem próxima (pausada ou desligada).
   */
  next?: Date | null;
  trigger?: 'schedule' | 'manual';
  timeoutMs?: number;
  /** O travão do limite da IA (só nas tarefas com IA); lança para não correr. */
  gate?: () => Promise<void>;
  /** Recebe o trabalho a correr (continua depois de passar o tempo limite). */
  onWork?: (work: Promise<unknown>) => void;
}

export interface CronJobOutcome {
  row: CronJob;
  /** Não correu por causa do limite da IA (não conta como falha). */
  budget: boolean;
  /** Ficou pausada agora por falhar vezes seguidas. */
  autoPaused: boolean;
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error(
            `Passou o tempo limite (${Math.round(ms / 60_000)} min) sem acabar.`,
          ),
        ),
      ms,
    );
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

/**
 * Corre uma tarefa e grava o resultado: a hora, se correu bem, o número e o pormenor que
 * ela devolve ou o erro, uma linha no histórico (as últimas 10) e a próxima vez. Uma
 * falha conta para o backoff e, às 10 seguidas, pausa a tarefa; o limite da IA não conta.
 */
export async function runCronJob(
  row: CronJob,
  context: Omit<CronJobContext, 'options'>,
  prisma: PrismaService,
  options: RunCronJobOptions = {},
): Promise<CronJobOutcome> {
  const definition = cronJob(row.key);
  const startedAt = new Date();
  const planned =
    options.next === undefined
      ? nextRunAt(row.intervalMinutes, startedAt, row.time)
      : options.next;
  let budget = false;
  const failed = (error: unknown) => ({
    ok: false,
    count: null,
    detail: null,
    error: errorText(error),
  });
  const attempt = async () => {
    if (!definition) return failed(new Error('Esta tarefa já não existe.'));
    if (definition.ai && options.gate) {
      try {
        await options.gate();
      } catch (error) {
        budget = isAutomaticBudgetError(error);
        return failed(error);
      }
    }
    try {
      const work = definition.run({ ...context, options: row.options });
      options.onWork?.(work);
      const result = await withTimeout(
        work,
        options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      );
      return {
        ok: true,
        count: result.count ?? null,
        detail: result.detail ?? null,
        error: null,
      };
    } catch (error) {
      return failed(error);
    }
  };
  const outcome = await attempt();
  const finishedAt = new Date();

  const failCount = outcome.ok ? 0 : budget ? row.failCount : row.failCount + 1;
  const autoPaused =
    !outcome.ok &&
    !budget &&
    row.enabled &&
    row.intervalMinutes > 0 &&
    failCount >= AUTO_PAUSE_AFTER;
  const next = autoPaused
    ? null
    : outcome.ok || budget || !planned
      ? planned
      : cronBackoffNextRun(planned, failCount, row.intervalMinutes, finishedAt);

  await prisma.cronJobRun.create({
    data: {
      cronJobId: row.id,
      startedAt,
      finishedAt,
      ok: outcome.ok,
      count: outcome.count,
      error: outcome.error,
      trigger: options.trigger ?? 'schedule',
    },
  });
  const old = await prisma.cronJobRun.findMany({
    where: { cronJobId: row.id },
    orderBy: { startedAt: 'desc' },
    skip: CRON_RUNS_KEPT,
    select: { id: true },
  });
  if (old.length) {
    await prisma.cronJobRun.deleteMany({
      where: { id: { in: old.map((item) => item.id) } },
    });
  }

  const saved = await prisma.cronJob.update({
    where: { id: row.id },
    data: {
      lastRunAt: startedAt,
      lastOk: outcome.ok,
      lastCount: outcome.count,
      lastDetail:
        outcome.detail === null
          ? Prisma.DbNull
          : (outcome.detail as Prisma.InputJsonValue),
      lastError: outcome.error,
      failCount,
      nextRunAt: next,
      ...(autoPaused
        ? { enabled: false, pausedReason: 'failures' }
        : row.enabled
          ? { pausedReason: null }
          : {}),
    },
  });
  return { row: saved, budget, autoPaused };
}
